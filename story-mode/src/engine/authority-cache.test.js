import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createGameState } from '../game/state.js';
import { Actions, Store } from '../game/store.js';
import {
  IndexedDbAuthorityJournal,
  AUTHORITY_URL_KEY,
  authorityAckToStoreAction,
  buildAuthorityEnvelope,
  createAuthoritySession,
  createStoryAuthorityPersistence,
  drainAuthorityQueue,
  isAuthorityRoutedAction,
  resolveAuthorityUrl,
  verifyAuthorityAck,
} from './authority-cache.js';

const NOW = Date.parse('2026-07-06T15:00:00.000Z');

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function createLocalStorage() {
  let store = {};
  return {
    clear() {
      store = {};
    },
    getItem(key) {
      return store[key] ?? null;
    },
    removeItem(key) {
      delete store[key];
    },
    setItem(key, value) {
      store[key] = String(value);
    },
  };
}

function createSuccessRequest(value) {
  const request = { error: null, result: undefined };
  queueMicrotask(() => {
    request.result = clone(value);
    request.onsuccess?.({ target: request });
  });
  return request;
}

function createFakeIndexedDB() {
  const databases = new Map();

  class FakeObjectStore {
    constructor(store) {
      this.store = store;
    }

    createIndex() {
      return {};
    }

    delete(key) {
      this.store.records.delete(key);
      return createSuccessRequest(undefined);
    }

    get(key) {
      return createSuccessRequest(this.store.records.get(key));
    }

    getAll() {
      return createSuccessRequest([...this.store.records.values()]);
    }

    put(record) {
      const key = record[this.store.keyPath];
      this.store.records.set(key, clone(record));
      return createSuccessRequest(key);
    }
  }

  class FakeTransaction {
    constructor(entry) {
      this.entry = entry;
    }

    objectStore(storeName) {
      const store = this.entry.stores.get(storeName);
      if (!store) throw new Error(`Missing object store: ${storeName}`);
      return new FakeObjectStore(store);
    }
  }

  class FakeDatabase {
    constructor(entry) {
      this.entry = entry;
      this.objectStoreNames = {
        contains: (storeName) => this.entry.stores.has(storeName),
      };
    }

    close() {}

    createObjectStore(storeName, { keyPath }) {
      const store = { keyPath, records: new Map() };
      this.entry.stores.set(storeName, store);
      return new FakeObjectStore(store);
    }

    transaction(storeName) {
      return new FakeTransaction(this.entry, storeName);
    }
  }

  return {
    getRaw(databaseName, storeName, key) {
      return databases.get(databaseName)?.stores.get(storeName)?.records.get(key);
    },
    open(databaseName, version) {
      const request = { error: null, result: undefined };
      queueMicrotask(() => {
        let entry = databases.get(databaseName);
        const oldVersion = entry?.version ?? 0;
        const needsUpgrade = !entry || oldVersion < version;
        if (!entry) {
          entry = { stores: new Map(), version };
          databases.set(databaseName, entry);
        }
        entry.version = version;
        request.result = new FakeDatabase(entry);
        if (needsUpgrade) request.onupgradeneeded?.({ oldVersion, target: request });
        request.onsuccess?.({ target: request });
      });
      return request;
    },
    putRaw(databaseName, storeName, key, value) {
      const store = databases.get(databaseName)?.stores.get(storeName);
      if (!store) throw new Error(`Missing raw object store: ${storeName}`);
      store.records.set(key, clone(value));
    },
  };
}

function ackFor(envelope) {
  return {
    accepted: true,
    actionId: envelope.id,
    checksum: 'checksum-after-action',
    serverTime: '2026-07-06T15:00:01.000Z',
    sessionId: envelope.sessionId,
    signature: 'hmac-sha256:test',
    stateVersion: 1,
    tick: 1,
  };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authority IndexedDB cache', () => {
  it('resolves authority URL from operator settings, runtime globals, and meta tags', () => {
    const storage = createLocalStorage();
    const document = {
      querySelector: (selector) => (
        selector === 'meta[name="garden-os-authority-url"]'
          ? { getAttribute: () => 'https://meta-authority.example.test/' }
          : null
      ),
    };
    const globalScope = { GARDEN_OS_AUTHORITY_URL: 'https://runtime-authority.example.test/' };

    expect(resolveAuthorityUrl({
      authorityUrl: 'https://explicit-authority.example.test/',
      document,
      globalScope,
      storage,
    })).toBe('https://explicit-authority.example.test');

    storage.setItem(AUTHORITY_URL_KEY, 'https://stored-authority.example.test/');
    expect(resolveAuthorityUrl({ document, globalScope, storage })).toBe('https://stored-authority.example.test');

    storage.clear();
    expect(resolveAuthorityUrl({ document, globalScope, storage })).toBe('https://runtime-authority.example.test');

    expect(resolveAuthorityUrl({ document, globalScope: {}, storage })).toBe('https://meta-authority.example.test');
  });

  it('maps accepted authority patches back into safe store actions', () => {
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.PLANT_CROP,
      authoritativePatch: {
        data: {
          lastPlanting: { cellIndex: 2, cropId: 'basil' },
        },
      },
    }, createGameState())).toEqual({
      meta: { authorityAck: true },
      payload: { cellIndex: 2, cropId: 'basil' },
      type: Actions.PLANT_CROP,
    });

    const alreadyPlanted = createGameState();
    alreadyPlanted.season.grid[2].cropId = 'basil';
    alreadyPlanted.season.grid[2].damageState = null;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.PLANT_CROP,
      authoritativePatch: {
        data: {
          lastPlanting: { cellIndex: 2, cropId: 'basil' },
        },
      },
    }, alreadyPlanted)).toBeNull();

    const removeReady = createGameState();
    removeReady.season.grid[2].cropId = 'basil';
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.REMOVE_CROP,
      authoritativePatch: {
        data: {
          lastRemoval: {
            cellIndex: 2,
            cropId: 'basil',
            removedAt: NOW,
          },
        },
      },
    }, removeReady)).toEqual({
      meta: { authorityAck: true },
      payload: { cellIndex: 2, cropId: 'basil', removedAt: NOW },
      type: Actions.REMOVE_CROP,
    });

    const alreadyRemoved = createGameState();
    alreadyRemoved.season.grid[2].cropId = null;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.REMOVE_CROP,
      authoritativePatch: {
        data: {
          lastRemoval: {
            cellIndex: 2,
            cropId: 'basil',
            removedAt: NOW,
          },
        },
      },
    }, alreadyRemoved)).toBeNull();

    const mismatchedRemoval = createGameState();
    mismatchedRemoval.season.grid[2].cropId = 'radish';
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.REMOVE_CROP,
      authoritativePatch: {
        data: {
          lastRemoval: {
            cellIndex: 2,
            cropId: 'basil',
            removedAt: NOW,
          },
        },
      },
    }, mismatchedRemoval)).toBeNull();

    const unprotected = createGameState();
    unprotected.season.grid[2].cropId = 'basil';
    unprotected.season.grid[2].protected = false;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.SET_PROTECTION,
      authoritativePatch: {
        data: {
          lastProtection: {
            cellIndex: 2,
            protected: true,
          },
        },
      },
    }, unprotected)).toEqual({
      meta: { authorityAck: true },
      payload: { cellIndex: 2, protected: true },
      type: Actions.SET_PROTECTION,
    });

    const alreadyProtected = createGameState();
    alreadyProtected.season.grid[2].protected = true;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.SET_PROTECTION,
      authoritativePatch: {
        data: {
          lastProtection: {
            cellIndex: 2,
            protected: true,
          },
        },
      },
    }, alreadyProtected)).toBeNull();

    expect(isAuthorityRoutedAction({ type: Actions.SET_DAMAGE })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.UPDATE_SOIL })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.CARRY_FORWARD })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.USE_TOOL })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.REPAIR_TOOL })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.ADD_ITEM, payload: { itemId: 'plant_matter' } })).toBe(false);
    expect(isAuthorityRoutedAction({ type: Actions.FORAGE, payload: { spotId: 'meadow_herbs' } })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.REMOVE_ITEM, payload: { itemId: 'pest_spray' } })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.REMOVE_ITEM, payload: { itemId: 'scrap_metal' } })).toBe(false);

    const itemRemovalState = createGameState();
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.REMOVE_ITEM,
      authoritativePatch: {
        data: {
          lastItemRemoval: { count: 1, itemId: 'pest_spray', remainingCount: 1 },
        },
      },
    }, itemRemovalState)).toEqual({
      meta: { authorityAck: true },
      payload: { count: 2, itemId: 'pest_spray' },
      type: Actions.REMOVE_ITEM,
    });
    itemRemovalState.campaign.inventory.slots[3].count = 1;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.REMOVE_ITEM,
      authoritativePatch: {
        data: {
          lastItemRemoval: { count: 1, itemId: 'pest_spray', remainingCount: 1 },
        },
      },
    }, itemRemovalState)).toBeNull();

    const itemAdditionState = createGameState();
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.ADD_ITEM,
      authoritativePatch: {
        data: {
          lastItemAddition: { addedCount: 2, count: 2, itemId: 'plant_matter', slotIndex: 5, totalCount: 2 },
        },
      },
    }, itemAdditionState)).toEqual({
      meta: { authorityAck: true },
      payload: {
        count: 2,
        durability: undefined,
        itemId: 'plant_matter',
        maxDurability: undefined,
        metadata: undefined,
      },
      type: Actions.ADD_ITEM,
    });
    itemAdditionState.campaign.inventory.slots[5] = {
      category: 'materials',
      count: 2,
      durability: null,
      itemId: 'plant_matter',
      maxDurability: null,
      metadata: {},
    };
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.ADD_ITEM,
      authoritativePatch: {
        data: {
          lastItemAddition: { addedCount: 2, count: 2, itemId: 'plant_matter', slotIndex: 5, totalCount: 2 },
        },
      },
    }, itemAdditionState)).toBeNull();

    const toolRepairState = createGameState();
    toolRepairState.campaign.inventory.slots[0].durability = 40;
    toolRepairState.campaign.inventory.slots[5] = {
      category: 'materials',
      count: 2,
      durability: null,
      itemId: 'plant_matter',
      maxDurability: null,
      metadata: {},
    };
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.REPAIR_TOOL,
      authoritativePatch: {
        data: {
          lastToolRepair: {
            durability: 100,
            itemId: 'watering_can',
            materialsConsumed: [{ count: 2, itemId: 'plant_matter' }],
            maxDurability: 100,
            remainingMaterials: { plant_matter: 0 },
            slotIndex: 0,
          },
        },
      },
    }, toolRepairState)).toEqual({
      meta: { authorityAck: true },
      payload: {
        itemId: 'watering_can',
        materialsConsumed: [{ count: 2, itemId: 'plant_matter' }],
        restoredTo: 100,
        slotIndex: 0,
      },
      type: Actions.REPAIR_TOOL,
    });
    toolRepairState.campaign.inventory.slots[0].durability = 100;
    toolRepairState.campaign.inventory.slots[5] = null;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.REPAIR_TOOL,
      authoritativePatch: {
        data: {
          lastToolRepair: {
            durability: 100,
            itemId: 'watering_can',
            materialsConsumed: [{ count: 2, itemId: 'plant_matter' }],
            maxDurability: 100,
            remainingMaterials: { plant_matter: 0 },
            slotIndex: 0,
          },
        },
      },
    }, toolRepairState)).toBeNull();

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.SET_DAMAGE,
      authoritativePatch: {
        data: {
          lastDamage: { cellIndex: 2, damageState: 'frost' },
        },
      },
    }, createGameState())).toEqual({
      meta: { authorityAck: true },
      payload: { cellIndex: 2, damageState: 'frost' },
      type: Actions.SET_DAMAGE,
    });

    const alreadyDamaged = createGameState();
    alreadyDamaged.season.grid[2].damageState = 'frost';
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.SET_DAMAGE,
      authoritativePatch: {
        data: {
          lastDamage: { cellIndex: 2, damageState: 'frost' },
        },
      },
    }, alreadyDamaged)).toBeNull();

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.UPDATE_SOIL,
      authoritativePatch: {
        data: {
          lastSoil: { cellIndex: 2, soilFatigue: 0.3 },
        },
      },
    }, createGameState())).toEqual({
      meta: { authorityAck: true },
      payload: { cellIndex: 2, soilFatigue: 0.3 },
      type: Actions.UPDATE_SOIL,
    });

    const alreadySoiled = createGameState();
    alreadySoiled.season.grid[2].soilFatigue = 0.3;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.UPDATE_SOIL,
      authoritativePatch: {
        data: {
          lastSoil: { cellIndex: 2, soilFatigue: 0.3 },
        },
      },
    }, alreadySoiled)).toBeNull();

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.CARRY_FORWARD,
      authoritativePatch: {
        data: {
          lastCarryForward: {
            carryForwardType: 'enriched',
            cellIndex: 2,
            mulched: true,
          },
        },
      },
    }, createGameState())).toEqual({
      meta: { authorityAck: true },
      payload: { carryForwardType: 'enriched', cellIndex: 2, mulched: true },
      type: Actions.CARRY_FORWARD,
    });

    const alreadyCarried = createGameState();
    alreadyCarried.season.grid[2].carryForwardType = 'enriched';
    alreadyCarried.season.grid[2].mulched = true;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.CARRY_FORWARD,
      authoritativePatch: {
        data: {
          lastCarryForward: {
            carryForwardType: 'enriched',
            cellIndex: 2,
            mulched: true,
          },
        },
      },
    }, alreadyCarried)).toBeNull();

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.WATER_CELL,
      authoritativePatch: {
        data: {
          lastWatering: {
            cellIndex: 2,
            interventionBonus: 0.3,
            wateredAt: NOW,
          },
        },
      },
    }, createGameState())).toEqual({
      meta: { authorityAck: true },
      payload: { bonus: 0.3, cellIndex: 2, wateredAt: NOW },
      type: Actions.WATER_CELL,
    });

    const alreadyWatered = createGameState();
    alreadyWatered.season.grid[2].interventionBonus = 0.3;
    alreadyWatered.season.grid[2].lastWateredAt = NOW;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.WATER_CELL,
      authoritativePatch: {
        data: {
          lastWatering: {
            cellIndex: 2,
            interventionBonus: 0.3,
            wateredAt: NOW,
          },
        },
      },
    }, alreadyWatered)).toBeNull();

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.APPLY_TOOL_INTERVENTION,
      authoritativePatch: {
        data: {
          lastToolIntervention: {
            appliedAt: NOW,
            bonus: 0.3,
            cellIndex: 2,
            cooldown: {
              cellIndex: 2,
              key: 'water_2',
              toolId: 'water',
              until: NOW + 30_000,
            },
            interventionBonus: 0.3,
            itemCount: 0,
            itemId: null,
            remainingCount: null,
            toolDurability: 99,
            toolDurabilityCost: 1,
            toolId: 'water',
            toolItemId: 'watering_can',
            toolSlotIndex: 0,
            wateredAt: NOW,
          },
        },
      },
    }, createGameState())).toMatchObject({
      meta: { authorityAck: true },
      payload: {
        appliedAt: NOW,
        bonus: 0.3,
        cellIndex: 2,
        cooldown: {
          cellIndex: 2,
          key: 'water_2',
          toolId: 'water',
          until: NOW + 30_000,
        },
        cooldownUntil: NOW + 30_000,
        interventionBonus: 0.3,
        itemCount: 0,
        itemId: null,
        toolDurability: 99,
        toolDurabilityCost: 1,
        toolId: 'water',
        toolItemId: 'watering_can',
        toolSlotIndex: 0,
        wateredAt: NOW,
      },
      type: Actions.APPLY_TOOL_INTERVENTION,
    });

    const alreadyWaterIntervened = createGameState();
    alreadyWaterIntervened.season.grid[2].interventionBonus = 0.3;
    alreadyWaterIntervened.season.grid[2].lastWateredAt = NOW;
    alreadyWaterIntervened.season.toolCooldowns.water_2 = NOW + 30_000;
    alreadyWaterIntervened.campaign.inventory.slots[0].durability = 99;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.APPLY_TOOL_INTERVENTION,
      authoritativePatch: {
        data: {
          lastToolIntervention: {
            appliedAt: NOW,
            bonus: 0.3,
            cellIndex: 2,
            cooldown: {
              cellIndex: 2,
              key: 'water_2',
              toolId: 'water',
              until: NOW + 30_000,
            },
            interventionBonus: 0.3,
            itemCount: 0,
            itemId: null,
            remainingCount: null,
            toolDurability: 99,
            toolDurabilityCost: 1,
            toolId: 'water',
            toolItemId: 'watering_can',
            toolSlotIndex: 0,
            wateredAt: NOW,
          },
        },
      },
    }, alreadyWaterIntervened)).toBeNull();

    const harvestReady = createGameState();
    harvestReady.season.grid[2].cropId = 'basil';
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.HARVEST_CELL,
      authoritativePatch: {
        data: {
          lastHarvesting: {
            cellIndex: 2,
            cropId: 'basil',
            harvestedAt: NOW,
            yieldCount: 1,
          },
        },
      },
    }, harvestReady)).toEqual({
      meta: { authorityAck: true },
      payload: {
        cellIndex: 2,
        cropId: 'basil',
        harvestedAt: NOW,
        yieldCount: 1,
      },
      type: Actions.HARVEST_CELL,
    });

    const alreadyHarvested = createGameState();
    alreadyHarvested.season.grid[2].cropId = null;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.HARVEST_CELL,
      authoritativePatch: {
        data: {
          lastHarvesting: {
            cellIndex: 2,
            cropId: 'basil',
            harvestedAt: NOW,
            yieldCount: 1,
          },
        },
      },
    }, alreadyHarvested)).toBeNull();

    const mismatchedHarvest = createGameState();
    mismatchedHarvest.season.grid[2].cropId = 'radish';
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.HARVEST_CELL,
      authoritativePatch: {
        data: {
          lastHarvesting: {
            cellIndex: 2,
            cropId: 'basil',
            harvestedAt: NOW,
            yieldCount: 1,
          },
        },
      },
    }, mismatchedHarvest)).toBeNull();

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.SET_SELECTED_CROP,
      authoritativePatch: { data: { selectedCropId: 'basil' } },
    })).toEqual({
      meta: { authorityAck: true },
      payload: { cropId: 'basil' },
      type: Actions.SET_SELECTED_CROP,
    });

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.SET_ACTIVE_TOOL,
      authoritativePatch: { data: { activeTool: 'water' } },
    })).toEqual({
      meta: { authorityAck: true },
      payload: { toolId: 'water' },
      type: Actions.SET_ACTIVE_TOOL,
    });

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.SET_COOLDOWN,
      authoritativePatch: {
        data: {
          lastCooldown: {
            cellIndex: 2,
            key: 'water_2',
            toolId: 'water',
            until: NOW + 5_000,
          },
        },
      },
    }, createGameState())).toEqual({
      meta: { authorityAck: true },
      payload: {
        cellIndex: 2,
        key: 'water_2',
        toolId: 'water',
        until: NOW + 5_000,
      },
      type: Actions.SET_COOLDOWN,
    });

    const alreadyCooledDown = createGameState();
    alreadyCooledDown.season.toolCooldowns.water_2 = NOW + 5_000;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.SET_COOLDOWN,
      authoritativePatch: {
        data: {
          lastCooldown: {
            cellIndex: 2,
            key: 'water_2',
            toolId: 'water',
            until: NOW + 5_000,
          },
        },
      },
    }, alreadyCooledDown)).toBeNull();

    const toolReady = createGameState();
    toolReady.campaign.inventory.slots[0].durability = 100;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.USE_TOOL,
      authoritativePatch: {
        data: {
          lastToolUse: {
            durability: 95,
            durabilityCost: 5,
            itemId: 'watering_can',
            slotIndex: 0,
          },
        },
      },
    }, toolReady)).toEqual({
      meta: { authorityAck: true },
      payload: {
        durabilityCost: 5,
        itemId: 'watering_can',
        slotIndex: 0,
      },
      type: Actions.USE_TOOL,
    });

    const alreadyUsedTool = createGameState();
    alreadyUsedTool.campaign.inventory.slots[0].durability = 95;
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.USE_TOOL,
      authoritativePatch: {
        data: {
          lastToolUse: {
            durability: 95,
            durabilityCost: 5,
            itemId: 'watering_can',
            slotIndex: 0,
          },
        },
      },
    }, alreadyUsedTool)).toBeNull();

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.SET_ACTIVE_TOOL,
      authoritativePatch: {
        data: {
          activeTool: 'water',
          currentZone: 'player_plot',
          selectedCropId: null,
          visitedZones: ['player_plot'],
        },
      },
    })).toEqual({
      meta: { authorityAck: true },
      payload: { toolId: 'water' },
      type: Actions.SET_ACTIVE_TOOL,
    });

    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.ZONE_CHANGED,
      authoritativePatch: {
        data: {
          currentZone: 'meadow',
          lastSpawnPoint: { x: -6, z: 0 },
          visitedZones: ['player_plot', 'meadow'],
        },
      },
    }, createGameState())).toEqual({
      meta: { authorityAck: true },
      payload: { spawnPoint: { x: -6, z: 0 }, toZone: 'meadow' },
      type: Actions.ZONE_CHANGED,
    });

    const alreadyInMeadow = createGameState();
    alreadyInMeadow.campaign.worldState.currentZone = 'meadow';
    alreadyInMeadow.campaign.worldState.visitedZones = ['player_plot', 'meadow'];
    alreadyInMeadow.campaign.worldState.lastSpawnPoint = { x: -6, z: 0 };
    expect(authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.ZONE_CHANGED,
      authoritativePatch: {
        data: {
          currentZone: 'meadow',
          lastSpawnPoint: { x: -6, z: 0 },
          visitedZones: ['player_plot', 'meadow'],
        },
      },
    }, alreadyInMeadow)).toBeNull();

    // A seamless crossing's ack carries the flag, so it can't reset the player either.
    const seamlessAck = authorityAckToStoreAction({
      accepted: true,
      actionType: Actions.ZONE_CHANGED,
      authoritativePatch: {
        data: { currentZone: 'meadow', lastSpawnPoint: { x: 45, z: -1 }, visitedZones: ['player_plot', 'meadow'] },
      },
    }, createGameState(), { envelope: { payload: { toZone: 'meadow', seamless: true } } });
    expect(seamlessAck).toEqual({
      meta: { authorityAck: true },
      payload: { spawnPoint: { x: 45, z: -1 }, toZone: 'meadow', seamless: true },
      type: Actions.ZONE_CHANGED,
    });

    // The player travelled meadow -> forest_edge before the meadow ack came
    // back. The late ack must not pull them back to the meadow.
    const movedOn = createGameState();
    movedOn.campaign.worldState.currentZone = 'forest_edge';
    movedOn.campaign.worldState.visitedZones = ['player_plot', 'meadow', 'forest_edge'];
    const lateMeadowAck = {
      accepted: true,
      actionType: Actions.ZONE_CHANGED,
      authoritativePatch: {
        data: {
          currentZone: 'meadow',
          lastSpawnPoint: { x: -6, z: 0 },
          visitedZones: ['player_plot', 'meadow'],
        },
      },
    };
    expect(authorityAckToStoreAction(lateMeadowAck, movedOn, {
      envelope: { payload: { toZone: 'meadow' } },
    })).toBeNull();
    expect(authorityAckToStoreAction(lateMeadowAck, movedOn)).toBeNull();

    expect(authorityAckToStoreAction({
      accepted: false,
      authoritativePatch: { data: { selectedCropId: 'basil' } },
    })).toBeNull();
  });

  it('maps crafting acks back into one atomic craft action', () => {
    expect(isAuthorityRoutedAction({ type: Actions.CRAFT_ITEM, payload: { recipeId: 'basic_fertilizer' } })).toBe(true);

    const craftingAck = {
      accepted: true,
      actionType: Actions.CRAFT_ITEM,
      authoritativePatch: {
        data: {
          lastCrafting: {
            count: 1,
            durability: null,
            itemId: 'fertilizer_bag',
            materialsConsumed: [{ count: 2, itemId: 'compost' }, { count: 3, itemId: 'plant_matter' }],
            maxDurability: null,
            recipeId: 'basic_fertilizer',
            remainingMaterials: { compost: 0, plant_matter: 0 },
            slotIndex: 2,
            totalCount: 4,
          },
        },
      },
    };

    const behindState = createGameState();
    behindState.campaign.inventory.slots[5] = {
      category: 'materials',
      count: 2,
      durability: null,
      itemId: 'compost',
      maxDurability: null,
      metadata: {},
    };
    behindState.campaign.inventory.slots[6] = {
      category: 'materials',
      count: 3,
      durability: null,
      itemId: 'plant_matter',
      maxDurability: null,
      metadata: {},
    };
    expect(authorityAckToStoreAction(craftingAck, behindState)).toEqual({
      meta: { authorityAck: true },
      payload: {
        itemProduced: {
          count: 1,
          durability: null,
          itemId: 'fertilizer_bag',
          masterwork: false,
          maxDurability: null,
        },
        materialsConsumed: [{ count: 2, itemId: 'compost' }, { count: 3, itemId: 'plant_matter' }],
        recipeId: 'basic_fertilizer',
        xpGained: 0,
      },
      type: Actions.CRAFT_ITEM,
    });

    const appliedState = createGameState();
    appliedState.campaign.inventory.slots[2].count = 4;
    expect(authorityAckToStoreAction(craftingAck, appliedState)).toBeNull();
  });

  it('maps quest and festival reward acks back into claim-once store actions', () => {
    expect(isAuthorityRoutedAction({ type: Actions.COMPLETE_QUEST, payload: { questId: 'pat_watering' } })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.FESTIVAL_START, payload: { festivalId: 'growth_surge' } })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.FESTIVAL_ACTIVITY, payload: { activityId: 'shade_building' } })).toBe(true);
    expect(isAuthorityRoutedAction({ type: Actions.FESTIVAL_END, payload: {} })).toBe(true);

    const questAck = {
      accepted: true,
      actionType: Actions.COMPLETE_QUEST,
      authoritativePatch: {
        data: {
          lastQuestReward: {
            choiceId: 'water_whole_row',
            completedAt: 1_783_368_000_000,
            itemTotals: { plant_matter: 5 },
            questId: 'pat_watering',
            rewards: [{ amount: 5, id: 'plant_matter', type: 'item' }],
          },
        },
      },
    };
    expect(authorityAckToStoreAction(questAck, createGameState())).toEqual({
      meta: { authorityAck: true },
      payload: {
        choiceId: 'water_whole_row',
        completedAt: 1_783_368_000_000,
        questId: 'pat_watering',
        rewards: [{ amount: 5, id: 'plant_matter', type: 'item' }],
      },
      type: Actions.COMPLETE_QUEST,
    });
    const claimedState = createGameState();
    claimedState.campaign.questLog = { pat_watering: { state: 'COMPLETED' } };
    expect(authorityAckToStoreAction(questAck, claimedState)).toBeNull();

    const startAck = {
      accepted: true,
      actionType: Actions.FESTIVAL_START,
      authoritativePatch: {
        data: {
          activeFestival: { activitiesCompleted: [], id: 'growth_surge' },
          lastFestivalStart: { festivalId: 'growth_surge' },
        },
      },
    };
    expect(authorityAckToStoreAction(startAck, createGameState())).toEqual({
      meta: { authorityAck: true },
      payload: { festivalId: 'growth_surge' },
      type: Actions.FESTIVAL_START,
    });
    const startedState = createGameState();
    startedState.campaign.activeFestival = { activitiesCompleted: [], id: 'growth_surge' };
    expect(authorityAckToStoreAction(startAck, startedState)).toBeNull();

    const activityAck = {
      accepted: true,
      actionType: Actions.FESTIVAL_ACTIVITY,
      authoritativePatch: {
        data: {
          lastFestivalReward: {
            activityId: 'shade_building',
            festivalId: 'growth_surge',
            itemTotals: { festival_token: 1 },
            rewards: [{ amount: 1, id: 'festival_token', type: 'item' }],
          },
        },
      },
    };
    expect(authorityAckToStoreAction(activityAck, startedState)).toEqual({
      meta: { authorityAck: true },
      payload: {
        activityId: 'shade_building',
        festivalId: 'growth_surge',
        rewards: [{ amount: 1, id: 'festival_token', type: 'item' }],
      },
      type: Actions.FESTIVAL_ACTIVITY,
    });
    const claimedActivityState = createGameState();
    claimedActivityState.campaign.activeFestival = { activitiesCompleted: ['shade_building'], id: 'growth_surge' };
    expect(authorityAckToStoreAction(activityAck, claimedActivityState)).toBeNull();

    const endAck = {
      accepted: true,
      actionType: Actions.FESTIVAL_END,
      authoritativePatch: {
        data: {
          activeFestival: null,
          lastFestivalEnd: { festivalId: 'growth_surge' },
        },
      },
    };
    expect(authorityAckToStoreAction(endAck, startedState)).toEqual({
      meta: { authorityAck: true },
      payload: { festivalId: 'growth_surge' },
      type: Actions.FESTIVAL_END,
    });
    expect(authorityAckToStoreAction(endAck, createGameState())).toBeNull();
  });

  it('persists snapshots and deletes corrupt cached snapshots', async () => {
    const indexedDB = createFakeIndexedDB();
    const journal = new IndexedDbAuthorityJournal({ databaseName: 'snapshot-test', indexedDB });

    await journal.putSnapshot({
      ledgerCursor: '4',
      savedAt: '2026-07-06T15:00:00.000Z',
      sessionId: 'session-1',
      slot: 0,
      state: { selectedCropId: 'basil' },
    });

    const loaded = await journal.readSnapshot('session-1');
    expect(loaded).toMatchObject({
      ledgerCursor: '4',
      sessionId: 'session-1',
      state: { selectedCropId: 'basil' },
    });

    indexedDB.putRaw('snapshot-test', 'snapshots', 'session-1', {
      key: 'session-1',
      sessionId: 'session-1',
      state: null,
    });

    await expect(journal.readSnapshot('session-1')).resolves.toBeNull();
    expect(indexedDB.getRaw('snapshot-test', 'snapshots', 'session-1')).toBeUndefined();
  });

  it('keeps offline outbound actions pending, then drains each action once', async () => {
    const indexedDB = createFakeIndexedDB();
    const journal = new IndexedDbAuthorityJournal({ databaseName: 'drain-test', indexedDB });
    const envelope = buildAuthorityEnvelope(
      { payload: { cropId: 'basil' }, type: Actions.SET_SELECTED_CROP },
      {},
      { clientSeq: 1, now: () => NOW, sessionId: 'session-2' },
    );

    await journal.enqueueAction(envelope);
    await journal.enqueueAction(envelope);
    expect(await journal.listPendingActions('session-2')).toHaveLength(1);

    const offline = await drainAuthorityQueue({
      authorityUrl: 'https://authority.example.test',
      fetchFn: async () => {
        throw new Error('offline');
      },
      journal,
      now: () => NOW,
      sessionId: 'session-2',
    });
    expect(offline).toMatchObject({ acked: 0, online: false, sent: 0 });
    expect(await journal.listPendingActions('session-2')).toHaveLength(1);

    let actionCalls = 0;
    let verifyCalls = 0;
    const fetchFn = async (url) => {
      if (url.endsWith('/ack/verify')) {
        verifyCalls += 1;
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({ ack: ackFor(envelope), ok: true }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };

    const drained = await drainAuthorityQueue({
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      journal,
      now: () => NOW,
      sessionId: 'session-2',
    });
    expect(drained).toMatchObject({ acked: 1, online: true, sent: 1 });
    expect(await journal.listPendingActions('session-2')).toHaveLength(0);
    expect(await journal.listAcks('session-2')).toHaveLength(1);
    expect(actionCalls).toBe(1);
    expect(verifyCalls).toBe(1);

    await drainAuthorityQueue({
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      journal,
      now: () => NOW,
      sessionId: 'session-2',
    });
    expect(actionCalls).toBe(1);
    expect(verifyCalls).toBe(1);
  });

  it('replays a persisted offline queue after restart exactly once', async () => {
    const indexedDB = createFakeIndexedDB();
    const databaseName = 'restart-drain-test';
    const sessionId = 'session-restart';
    const envelope = buildAuthorityEnvelope(
      { payload: { toolId: 'water' }, type: Actions.SET_ACTIVE_TOOL },
      {},
      { clientSeq: 1, now: () => NOW, sessionId },
    );
    const firstJournal = new IndexedDbAuthorityJournal({ databaseName, indexedDB });
    await firstJournal.enqueueAction(envelope);
    await firstJournal.close();

    let actionCalls = 0;
    let verifyCalls = 0;
    const fetchFn = async (url) => {
      if (url.endsWith('/ack/verify')) {
        verifyCalls += 1;
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({ ack: ackFor(envelope), ok: true }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };

    const restartedJournal = new IndexedDbAuthorityJournal({ databaseName, indexedDB });
    const drained = await drainAuthorityQueue({
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      journal: restartedJournal,
      now: () => NOW,
      sessionId,
    });
    expect(drained).toMatchObject({ acked: 1, online: true, sent: 1 });
    expect(await restartedJournal.listPendingActions(sessionId)).toHaveLength(0);
    expect(await restartedJournal.listAcks(sessionId)).toHaveLength(1);
    await restartedJournal.close();

    const secondRestartJournal = new IndexedDbAuthorityJournal({ databaseName, indexedDB });
    const secondDrain = await drainAuthorityQueue({
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      journal: secondRestartJournal,
      now: () => NOW,
      sessionId,
    });

    expect(secondDrain).toMatchObject({ acked: 0, online: true, sent: 0 });
    expect(actionCalls).toBe(1);
    expect(verifyCalls).toBe(1);
    expect(await secondRestartJournal.listPendingActions(sessionId)).toHaveLength(0);
    expect(await secondRestartJournal.listAcks(sessionId)).toHaveLength(1);
    await secondRestartJournal.close();
  });

  it('leaves actions pending when server ack verification fails', async () => {
    const indexedDB = createFakeIndexedDB();
    const journal = new IndexedDbAuthorityJournal({ databaseName: 'verify-fail-test', indexedDB });
    const envelope = buildAuthorityEnvelope(
      { payload: { toolId: 'water' }, type: Actions.SET_ACTIVE_TOOL },
      {},
      { clientSeq: 1, now: () => NOW, sessionId: 'session-verify-fail' },
    );

    await journal.enqueueAction(envelope);

    const drained = await drainAuthorityQueue({
      authorityUrl: 'https://authority.example.test',
      fetchFn: async (url) => {
        if (url.endsWith('/ack/verify')) {
          return new Response(JSON.stringify({ ok: false, verified: false }), {
            headers: { 'Content-Type': 'application/json' },
            status: 422,
          });
        }
        return new Response(JSON.stringify({ ack: ackFor(envelope), ok: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      },
      journal,
      now: () => NOW,
      sessionId: 'session-verify-fail',
    });

    expect(drained).toMatchObject({ acked: 0, sent: 1, verificationFailed: true });
    expect(await journal.listPendingActions('session-verify-fail')).toHaveLength(1);
    expect(await journal.listAcks('session-verify-fail')).toHaveLength(0);
  });

  it('supports injected ack verification for local authority tests', async () => {
    const ack = ackFor({ id: 'action-injected', sessionId: 'session-injected' });

    await expect(verifyAuthorityAck(ack, {
      verifyAck: async (candidate) => candidate.actionId === 'action-injected',
    })).resolves.toBe(true);
    await expect(verifyAuthorityAck({ ...ack, signature: 'local-test' }, {
      verifyAck: async () => true,
    })).resolves.toBe(false);
  });

  it('creates a configured authority session before draining queued actions', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    const calls = [];
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ body, url });
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          authoritativePatch: { data: { activeTool: 'water' } },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.SET_ACTIVE_TOOL,
      payload: { toolId: 'water' },
    });
    await persistence.flush();

    expect(calls.map((call) => new URL(call.url).pathname)).toEqual(['/session', '/action', '/ack/verify']);
    expect(calls[0].body).toEqual({ sessionId: persistence.sessionId });
    expect(store.getState().season.activeTool).toBe('water');

    persistence.cleanup();
  });

  it('surfaces configured authority session failures and leaves queued actions pending', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({
      error: 'AUTHORITY_STORE_UNCONFIGURED',
      ok: false,
    }), {
      headers: { 'Content-Type': 'application/json' },
      status: 503,
    }));
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.SET_SELECTED_CROP,
      payload: { cropId: 'basil' },
    });
    await persistence.flush();

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).toBe('https://authority.example.test/session');
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(1);

    persistence.cleanup();
  });

  it('posts authority session requests and validates the returned session id', async () => {
    const fetchFn = vi.fn(async (url, init) => {
      expect(url).toBe('https://authority.example.test/session');
      expect(JSON.parse(init.body)).toEqual({ sessionId: 'session-post' });
      return new Response(JSON.stringify({
        ok: true,
        session: { sessionId: 'session-post', tick: 0 },
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    });

    await expect(createAuthoritySession({
      authorityUrl: 'https://authority.example.test/',
      fetchFn,
      sessionId: 'session-post',
    })).resolves.toMatchObject({ sessionId: 'session-post' });
  });

  it('mirrors live store snapshots and queues routed actions without blocking render', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    const persistence = createStoryAuthorityPersistence(store, {
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    expect(persistence.sessionId).toBe(storage.getItem('gos-story-authority-session-0'));

    store.dispatch({
      type: Actions.SET_SELECTED_CROP,
      payload: { cropId: 'basil' },
    });

    await persistence.flush();
    const snapshot = await persistence.journal.readSnapshot(persistence.sessionId);
    const pending = await persistence.journal.listPendingActions(persistence.sessionId);

    expect(snapshot.state.selectedCropId).toBe('basil');
    expect(pending).toHaveLength(1);
    expect(pending[0].envelope.payload).toEqual({ cropId: 'basil' });

    persistence.cleanup();
  });

  it('flushes an explicit snapshot even when cleanup follows immediately', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    const persistence = createStoryAuthorityPersistence(store, {
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    const nextState = {
      ...store.getState(),
      selectedCropId: 'shutdown-basil',
    };

    const savePromise = persistence.saveSnapshot(nextState);
    persistence.cleanup();
    await savePromise;

    const snapshot = await persistence.journal.readSnapshot(persistence.sessionId);
    expect(snapshot.state.selectedCropId).toBe('shutdown-basil');
  });

  it('coalesces queued snapshot writes so a backlog cannot leave the slot chapters behind', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    const persistence = createStoryAuthorityPersistence(store, {
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });
    await persistence.flush();
    const putSpy = vi.spyOn(persistence.journal, 'putSnapshot');

    for (let index = 0; index < 40; index += 1) {
      persistence.saveSnapshot({ ...store.getState(), selectedCropId: `crop-${index}` });
    }
    await persistence.flush();

    expect(putSpy.mock.calls.length).toBeLessThan(5);
    const snapshot = await persistence.journal.readSnapshot(persistence.sessionId);
    expect(snapshot.state.selectedCropId).toBe('crop-39');
    putSpy.mockRestore();
    persistence.cleanup();
  });

  it('cleanup resolves only after the last snapshot is written', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    const persistence = createStoryAuthorityPersistence(store, {
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });
    await persistence.flush();
    const { journal, sessionId } = persistence;
    void persistence.saveSnapshot({ ...store.getState(), selectedCropId: 'last-before-title' });
    const done = persistence.cleanup();
    expect(done).toBeInstanceOf(Promise);
    await done;

    const reader = new IndexedDbAuthorityJournal({ indexedDB });
    const snapshot = await reader.readSnapshot(sessionId);
    expect(snapshot.state.selectedCropId).toBe('last-before-title');
    expect(journal).toBeTruthy();
  });

  it('reconciles configured authority acks back into the live store once', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let fetchCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      fetchCalls += 1;
      const envelope = body;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(envelope),
          actionType: envelope.type,
          authoritativePatch: { data: { selectedCropId: 'server-basil' } },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.SET_SELECTED_CROP,
      payload: { cropId: 'optimistic-basil' },
    });
    await persistence.flush();
    await persistence.flush();

    expect(fetchCalls).toBe(1);
    expect(store.getState().selectedCropId).toBe('server-basil');
    expect(store.getState().authorityTick).toBe(1);
    expect(store.getState().authorityChecksum).toBe('checksum-after-action');
    expect(store.getState().authorityLastActionId).toContain(Actions.SET_SELECTED_CROP);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);
    expect(await persistence.journal.listAcks(persistence.sessionId)).toHaveLength(1);

    persistence.cleanup();
  });

  it('records ack cursors in snapshots and sends the next expected tick', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    const actionBodies = [];
    let serverTick = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }

      actionBodies.push(body);
      serverTick += 1;
      const patchData = body.type === Actions.SET_SELECTED_CROP
        ? { selectedCropId: body.payload.cropId }
        : { activeTool: body.payload.toolId };
      return new Response(JSON.stringify({
        ack: {
          accepted: true,
          actionId: body.id,
          actionType: body.type,
          authoritativePatch: { data: patchData },
          checksum: `checksum-${serverTick}`,
          serverTime: `2026-07-06T15:00:0${serverTick}.000Z`,
          sessionId: body.sessionId,
          signature: `hmac-sha256:test-${serverTick}`,
          stateVersion: 1,
          tick: serverTick,
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.SET_SELECTED_CROP,
      payload: { cropId: 'basil' },
    });
    await persistence.flush();
    store.dispatch({
      type: Actions.SET_ACTIVE_TOOL,
      payload: { toolId: 'water' },
    });
    await persistence.flush();

    expect(actionBodies).toHaveLength(2);
    expect(actionBodies[0].expectedTick).toBe(0);
    expect(actionBodies[1].expectedTick).toBe(1);
    expect(store.getState()).toMatchObject({
      authorityChecksum: 'checksum-2',
      authorityLastActionId: actionBodies[1].id,
      authoritySessionId: persistence.sessionId,
      authorityTick: 2,
    });

    const snapshot = await persistence.journal.readSnapshot(persistence.sessionId);
    expect(snapshot.ledgerCursor).toBe('2');
    expect(snapshot.state.authorityTick).toBe(2);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues zone changes and skips duplicate server zone reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              currentZone: body.payload.toZone,
              lastSpawnPoint: body.payload.spawnPoint,
              visitedZones: ['player_plot', body.payload.toZone],
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.ZONE_CHANGED,
      payload: { spawnPoint: { x: -6, z: 0 }, toZone: 'meadow' },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().campaign.worldState.currentZone).toBe('meadow');
    expect(store.getState().campaign.worldState.visitedZones).toEqual(['player_plot', 'meadow']);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues plant crop gameplay actions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastPlanting: {
                cellIndex: body.payload.cellIndex,
                cropId: body.payload.cropId,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.PLANT_CROP,
      payload: { cellIndex: 2, cropId: 'basil' },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().season.grid[2].cropId).toBe('basil');
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues remove crop gameplay actions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const initialState = createGameState();
    initialState.season.grid[2].cropId = 'basil';
    const store = new Store(initialState);
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastRemoval: {
                cellIndex: body.payload.cellIndex,
                cropId: body.payload.cropId,
                removedAt: body.payload.removedAt,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.REMOVE_CROP,
      payload: { cellIndex: 2, cropId: 'basil', removedAt: NOW },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().season.grid[2].cropId).toBeNull();
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues protection gameplay actions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const initialState = createGameState();
    initialState.season.grid[2].cropId = 'basil';
    const store = new Store(initialState);
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastProtection: {
                cellIndex: body.payload.cellIndex,
                protected: body.payload.protected,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.SET_PROTECTION,
      payload: { cellIndex: 2, protected: true },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().season.grid[2].protected).toBe(true);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues cell condition gameplay actions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      const data = {};
      if (body.type === Actions.SET_DAMAGE) {
        data.lastDamage = {
          cellIndex: body.payload.cellIndex,
          damageState: body.payload.damageState,
        };
      }
      if (body.type === Actions.UPDATE_SOIL) {
        data.lastSoil = {
          cellIndex: body.payload.cellIndex,
          soilFatigue: body.payload.soilFatigue,
        };
      }
      if (body.type === Actions.CARRY_FORWARD) {
        data.lastCarryForward = {
          carryForwardType: body.payload.carryForwardType,
          cellIndex: body.payload.cellIndex,
          mulched: body.payload.mulched,
        };
      }
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: { data },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.SET_DAMAGE,
      payload: { cellIndex: 2, damageState: 'frost' },
    });
    store.dispatch({
      type: Actions.UPDATE_SOIL,
      payload: { cellIndex: 2, soilFatigue: 0.3 },
    });
    store.dispatch({
      type: Actions.CARRY_FORWARD,
      payload: { carryForwardType: 'enriched', cellIndex: 2, mulched: true },
    });
    await persistence.flush();

    expect(actionCalls).toBe(3);
    expect(store.getState().season.grid[2]).toMatchObject({
      carryForwardType: 'enriched',
      damageState: 'frost',
      mulched: true,
      soilFatigue: 0.3,
    });
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues water cell gameplay actions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const initialState = createGameState();
    initialState.season.grid[2].cropId = 'basil';
    const store = new Store(initialState);
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastWatering: {
                cellIndex: body.payload.cellIndex,
                interventionBonus: body.payload.bonus,
                wateredAt: body.payload.wateredAt,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.WATER_CELL,
      payload: { bonus: 0.3, cellIndex: 2, wateredAt: NOW },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().season.grid[2].interventionBonus).toBe(0.3);
    expect(store.getState().season.grid[2].lastWateredAt).toBe(NOW);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues water tool intervention transactions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const initialState = createGameState();
    initialState.season.grid[2].cropId = 'basil';
    const store = new Store(initialState);
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastToolIntervention: {
                appliedAt: body.payload.appliedAt,
                bonus: body.payload.bonus,
                cellIndex: body.payload.cellIndex,
                cooldown: {
                  cellIndex: body.payload.cellIndex,
                  key: 'water_2',
                  toolId: body.payload.toolId,
                  until: body.payload.cooldownUntil,
                },
                interventionBonus: body.payload.bonus,
                itemCount: 0,
                itemId: null,
                remainingCount: null,
                toolDurability: 99,
                toolDurabilityCost: body.payload.toolDurabilityCost,
                toolId: body.payload.toolId,
                toolItemId: body.payload.toolItemId,
                toolSlotIndex: body.payload.toolSlotIndex,
                wateredAt: body.payload.wateredAt,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.APPLY_TOOL_INTERVENTION,
      payload: {
        appliedAt: NOW,
        bonus: 0.3,
        cellIndex: 2,
        cooldownUntil: NOW + 30_000,
        toolId: 'water',
        toolDurabilityCost: 1,
        toolItemId: 'watering_can',
        toolSlotIndex: 0,
        wateredAt: NOW,
      },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().season.grid[2].interventionBonus).toBe(0.3);
    expect(store.getState().season.grid[2].lastWateredAt).toBe(NOW);
    expect(store.getState().season.toolCooldowns.water_2).toBe(NOW + 30_000);
    expect(store.getState().campaign.inventory.slots[0].durability).toBe(99);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues harvest cell gameplay actions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const initialState = createGameState();
    initialState.season.grid[2].cropId = 'basil';
    const store = new Store(initialState);
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastHarvesting: {
                cellIndex: body.payload.cellIndex,
                cropId: 'basil',
                harvestedAt: body.payload.harvestedAt,
                yieldCount: 1,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.HARVEST_CELL,
      payload: { cellIndex: 2, cropId: 'basil', harvestedAt: NOW },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().season.grid[2].cropId).toBeNull();
    expect(store.getState().campaign.inventory.slots.some((slot) => slot?.itemId === 'basil')).toBe(true);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues cooldown gameplay actions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastCooldown: {
                cellIndex: body.payload.cellIndex,
                key: body.payload.key,
                toolId: body.payload.toolId,
                until: body.payload.until,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.SET_COOLDOWN,
      payload: {
        cellIndex: 2,
        key: 'water_2',
        toolId: 'water',
        until: NOW + 5_000,
      },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().season.toolCooldowns.water_2).toBe(NOW + 5_000);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues tool durability actions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastToolUse: {
                durability: 95,
                durabilityCost: body.payload.durabilityCost,
                itemId: body.payload.itemId,
                slotIndex: body.payload.slotIndex,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.USE_TOOL,
      payload: {
        durabilityCost: 5,
        itemId: 'watering_can',
        slotIndex: 0,
      },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().campaign.inventory.slots[0].durability).toBe(95);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues consumable item removal actions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastItemRemoval: {
                count: body.payload.count,
                itemId: body.payload.itemId,
                remainingCount: 2,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.REMOVE_ITEM,
      payload: {
        count: 1,
        itemId: 'pest_spray',
      },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().campaign.inventory.slots[3].count).toBe(2);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('keeps item addition actions local and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastItemAddition: {
                addedCount: body.payload.count,
                count: body.payload.count,
                itemId: body.payload.itemId,
                slotIndex: 5,
                totalCount: body.payload.count,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.ADD_ITEM,
      payload: {
        count: 2,
        itemId: 'plant_matter',
      },
    });
    await persistence.flush();

    // ADD_ITEM is no longer sent: the authority grants items only through
    // its own checked actions.
    expect(actionCalls).toBe(0);
    expect(store.getState().campaign.inventory.slots[5]).toMatchObject({
      count: 2,
      itemId: 'plant_matter',
    });
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues tool repair transactions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    store.dispatch({
      type: Actions.ADD_ITEM,
      payload: {
        count: 2,
        itemId: 'plant_matter',
      },
    });
    store.dispatch({
      type: Actions.USE_TOOL,
      payload: {
        durabilityCost: 60,
        itemId: 'watering_can',
        slotIndex: 0,
      },
    });
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastToolRepair: {
                durability: 100,
                itemId: body.payload.itemId,
                materialsConsumed: body.payload.materialsConsumed,
                maxDurability: 100,
                remainingMaterials: { plant_matter: 0 },
                slotIndex: body.payload.slotIndex,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.REPAIR_TOOL,
      payload: {
        itemId: 'watering_can',
        materialsConsumed: [{ count: 2, itemId: 'plant_matter' }],
        slotIndex: 0,
      },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().campaign.inventory.slots[0]).toMatchObject({
      durability: 100,
      itemId: 'watering_can',
      maxDurability: 100,
    });
    expect(store.getState().campaign.inventory.slots[5]).toBeNull();
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues crafting transactions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    store.dispatch({
      type: Actions.ADD_ITEM,
      payload: {
        count: 2,
        itemId: 'compost',
      },
    });
    store.dispatch({
      type: Actions.ADD_ITEM,
      payload: {
        count: 3,
        itemId: 'plant_matter',
      },
    });
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastCrafting: {
                count: 1,
                durability: null,
                itemId: 'fertilizer_bag',
                materialsConsumed: body.payload.materialsConsumed,
                maxDurability: null,
                recipeId: body.payload.recipeId,
                remainingMaterials: { compost: 0, plant_matter: 0 },
                slotIndex: 2,
                totalCount: 4,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.CRAFT_ITEM,
      payload: {
        materialsConsumed: [{ count: 2, itemId: 'compost' }, { count: 3, itemId: 'plant_matter' }],
        recipeId: 'basic_fertilizer',
        xpGained: 15,
      },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().campaign.inventory.slots[2]).toMatchObject({
      count: 4,
      itemId: 'fertilizer_bag',
    });
    expect(store.getState().campaign.inventory.slots[5]).toBeNull();
    expect(store.getState().campaign.inventory.slots[6]).toBeNull();
    expect(store.getState().campaign.craftedItems?.fertilizer_bag).toBe(1);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues quest reward claims and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastQuestReward: {
                choiceId: body.payload.choiceId,
                completedAt: body.payload.completedAt ?? null,
                itemTotals: { plant_matter: 5 },
                questId: body.payload.questId,
                rewards: [
                  { amount: 5, id: 'plant_matter', type: 'item' },
                  { amount: 10, id: 'neighbor_pat', type: 'reputation' },
                ],
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.ACCEPT_QUEST,
      payload: { questId: 'pat_watering', acceptedAt: NOW },
    });
    store.dispatch({
      type: Actions.COMPLETE_QUEST,
      payload: { choiceId: 'water_whole_row', completedAt: NOW, questId: 'pat_watering' },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().campaign.questLog.pat_watering.state).toBe('COMPLETED');
    const plantMatter = (store.getState().campaign.inventory.slots ?? []).reduce((total, slot) => (
      slot?.itemId === 'plant_matter' ? total + slot.count : total
    ), 0);
    expect(plantMatter).toBe(5);
    expect(store.getState().campaign.reputation.neighbor_pat).toBe(13);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });

  it('queues tool intervention transactions and skips duplicate server reconciliation', async () => {
    const indexedDB = createFakeIndexedDB();
    const storage = createLocalStorage();
    const store = new Store(createGameState());
    let actionCalls = 0;
    const fetchFn = async (url, init) => {
      const body = JSON.parse(init.body);
      if (url.endsWith('/session')) {
        return new Response(JSON.stringify({
          ok: true,
          session: { ledgerCursor: '0', sessionId: body.sessionId, tick: 0 },
        }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      if (url.endsWith('/ack/verify')) {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200,
        });
      }
      actionCalls += 1;
      return new Response(JSON.stringify({
        ack: {
          ...ackFor(body),
          actionType: body.type,
          authoritativePatch: {
            data: {
              lastToolIntervention: {
                appliedAt: body.payload.appliedAt,
                cellIndex: body.payload.cellIndex,
                cooldown: {
                  cellIndex: body.payload.cellIndex,
                  key: 'protect_2',
                  toolId: body.payload.toolId,
                  until: body.payload.cooldownUntil,
                },
                itemCount: body.payload.itemCount,
                itemId: body.payload.itemId,
                protected: true,
                remainingCount: 2,
                toolId: body.payload.toolId,
              },
            },
          },
        },
        ok: true,
      }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    };
    const persistence = createStoryAuthorityPersistence(store, {
      authorityUrl: 'https://authority.example.test',
      fetchFn,
      indexedDB,
      now: () => NOW,
      slot: 0,
      storage,
    });

    await persistence.flush();
    store.dispatch({
      type: Actions.APPLY_TOOL_INTERVENTION,
      payload: {
        appliedAt: NOW,
        cellIndex: 2,
        cooldownUntil: NOW + 30_000,
        itemCount: 1,
        itemId: 'pest_spray',
        protected: true,
        toolId: 'protect',
      },
    });
    await persistence.flush();

    expect(actionCalls).toBe(1);
    expect(store.getState().season.grid[2].protected).toBe(true);
    expect(store.getState().season.toolCooldowns.protect_2).toBe(NOW + 30_000);
    expect(store.getState().campaign.inventory.slots[3].count).toBe(2);
    expect(await persistence.journal.listPendingActions(persistence.sessionId)).toHaveLength(0);

    persistence.cleanup();
  });
});
