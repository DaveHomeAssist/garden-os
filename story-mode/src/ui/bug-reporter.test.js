// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUGS_STORAGE_KEY,
  MAX_RECENT_ERRORS,
  clearRecentErrors,
  collectBugContext,
  getRecentErrors,
  installErrorCollector,
  loadSavedBugReports,
  submitBugReport,
} from './bug-reporter.js';
import { createPauseController } from './pause-controller.js';
import { createSandboxState } from '../game/state.js';
import { FREEPLAY_SAVE_TARGET } from '../game/save-target.js';
import { handleRequest as handleWorkerRequest } from '../../../workers/bug-reporter/src/index.js';

let uninstallErrors = null;

beforeEach(() => {
  localStorage.clear();
  clearRecentErrors();
  document.body.innerHTML = '';
});

afterEach(() => {
  uninstallErrors?.();
  uninstallErrors = null;
  vi.restoreAllMocks();
  delete window.render_game_to_text;
  delete window.gardenOS;
  delete window.__GARDEN_OS_BUILD__;
  delete window.__GARDEN_OS_BUG_ENDPOINT__;
});

describe('error collector ring buffer', () => {
  it('captures console.error and window error events up to the 10-item cap', () => {
    const fakeConsole = { error: vi.fn() };
    uninstallErrors = installErrorCollector(window, fakeConsole);

    for (let i = 0; i < MAX_RECENT_ERRORS + 3; i += 1) {
      fakeConsole.error(`boom-${i}`);
    }

    const errors = getRecentErrors();
    expect(errors).toHaveLength(MAX_RECENT_ERRORS);
    expect(errors[0].message).toBe('boom-3');
    expect(errors[errors.length - 1].message).toBe(`boom-${MAX_RECENT_ERRORS + 2}`);
  });
});

describe('collectBugContext', () => {
  it('captures legacy fields plus zone, playerPose, viewport, safe url, buildVersion, and errors', () => {
    const fakeConsole = { error: vi.fn() };
    uninstallErrors = installErrorCollector(window, fakeConsole);
    fakeConsole.error('Village tap error');

    window.render_game_to_text = () => JSON.stringify({
      currentZone: 'village',
      player: { position: { x: 14.256, y: 0, z: -7.891 }, facing: 1.234 },
    });
    window.gardenOS = {
      village: {
        getDebugState: () => ({ zone: 'village', insidePlot: false }),
      },
    };
    window.__GARDEN_OS_BUILD__ = '20261218-testsha';

    const fakeWin = {
      ...window,
      render_game_to_text: window.render_game_to_text,
      gardenOS: window.gardenOS,
      __GARDEN_OS_BUILD__: '20261218-testsha',
      innerWidth: 390,
      innerHeight: 844,
      devicePixelRatio: 3,
      self: {},
      top: {},
      location: { href: 'https://davehomeassist.github.io/garden-os/story-mode/?mode=sandbox&token=secret123' },
    };

    const state = createSandboxState();
    const report = collectBugContext({
      text: 'Tapped sidewalk and bounced home',
      state,
      hudScore: { textContent: '55' },
      slot: FREEPLAY_SAVE_TARGET,
      win: fakeWin,
      nav: { userAgent: 'TestPhone/1.0', maxTouchPoints: 5 },
      now: new Date('2026-12-18T09:15:00.000Z'),
    });

    expect(report.text).toBe('Tapped sidewalk and bounced home');
    expect(report.chapter).toBe(state.campaign.currentChapter);
    expect(report.phase).toBe(state.season.phase);
    expect(report.season).toBe(state.season.season);
    expect(report.score).toBe('55');
    expect(report.zone).toBe('village');
    expect(report.playerPose).toEqual({ x: 14.26, z: -7.89, facingY: 1.23 });
    expect(report.viewport).toEqual({ width: 390, height: 844, dpr: 3, hasTouch: true });
    expect(report.inIframe).toBe(true);
    expect(report.url).toBe('https://davehomeassist.github.io/garden-os/story-mode/?mode=sandbox');
    expect(report.mode).toBe('sandbox');
    expect(report.slot).toBe(FREEPLAY_SAVE_TARGET);
    expect(report.buildVersion).toBe('20261218-testsha');
    expect(report.recentErrors).toHaveLength(1);
    expect(report.recentErrors[0].message).toContain('Village tap error');
    expect(report.synced).toBe(false);
    expect(report.issueNumber).toBeNull();
  });
});

describe('submitBugReport', () => {
  it('skips cleanly when no endpoint is configured', async () => {
    const res = await submitBugReport({ text: 'Offline test' }, { endpoint: null });
    expect(res.ok).toBe(false);
    expect(res.skipped).toBe(true);
  });

  it('posts JSON to /report and returns issueNumber and issueUrl', async () => {
    const mockFetch = vi.fn(async (url, init) => {
      expect(url).toBe('https://garden-os-bug-reporter.example.workers.dev/report');
      expect(init.method).toBe('POST');
      return new Response(
        JSON.stringify({ ok: true, issueNumber: 77, issueUrl: 'https://github.com/DaveHomeAssist/garden-os/issues/77' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const res = await submitBugReport(
      { text: 'Planting prompt missing' },
      { endpoint: 'https://garden-os-bug-reporter.example.workers.dev', fetchImpl: mockFetch },
    );

    expect(res).toEqual({
      ok: true,
      issueNumber: 77,
      issueUrl: 'https://github.com/DaveHomeAssist/garden-os/issues/77',
      ignored: false,
    });
  });

  it('returns error result when fetch fails', async () => {
    const mockFetch = vi.fn(async () => {
      throw new Error('Failed to fetch');
    });
    const res = await submitBugReport(
      { text: 'Offline report' },
      { endpoint: 'https://garden-os-bug-reporter.example.workers.dev', fetchImpl: mockFetch },
    );
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Failed to fetch');
  });
});

describe('pause-controller bug submission flow', () => {
  function mountBugDom() {
    document.body.innerHTML = `
      <div id="pause-menu"></div>
      <div id="pause-status"></div>
      <div id="panel-container"></div>
      <button id="fab-bug"></button>
      <div id="bug-panel">
        <textarea id="bug-text"></textarea>
        <input id="bug-website" value="" />
        <button id="bug-cancel"></button>
        <button id="bug-send"></button>
        <div id="bug-meta"></div>
      </div>
      <div id="hud-score">12</div>
    `;
  }

  function createController({ endpoint = null, fetchImpl = vi.fn(), showToast = vi.fn() } = {}) {
    const state = createSandboxState();
    return {
      showToast,
      controller: createPauseController({
        getState: () => state,
        dispatch: vi.fn(),
        persistState: vi.fn(),
        showToast,
        closePalette: vi.fn(),
        closePanelSheets: vi.fn(),
        syncToolHUDVisibility: vi.fn(),
        updateHUD: vi.fn(),
        stopLoop: vi.fn(),
        cleanupGame: vi.fn(),
        remount: vi.fn(),
        slot: 'slot-1',
        isInterventionTargeting: () => false,
        isCropPaletteOpen: () => false,
        bugReportEndpoint: endpoint,
        fetchImpl,
      }),
    };
  }

  it('saves locally and updates the saved entry when remote submit succeeds', async () => {
    mountBugDom();
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ ok: true, issueNumber: 88, issueUrl: 'https://github.com/DaveHomeAssist/garden-os/issues/88' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const { controller, showToast } = createController({
      endpoint: 'https://garden-os-bug-reporter.example.workers.dev',
      fetchImpl: mockFetch,
    });

    document.getElementById('bug-text').value = 'Village gate bounced me back';
    document.getElementById('bug-send').click();

    await vi.waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Bug report sent (#88) and saved on this device.', 3600);
    });

    const saved = loadSavedBugReports();
    expect(saved).toHaveLength(1);
    expect(saved[0].synced).toBe(true);
    expect(saved[0].issueNumber).toBe(88);
    expect(saved[0].issueUrl).toBe('https://github.com/DaveHomeAssist/garden-os/issues/88');
    controller.dispose();
  });

  it('keeps local copy and shows offline toast when remote submit fails', async () => {
    mountBugDom();
    const mockFetch = vi.fn(async () => {
      throw new Error('offline');
    });
    const { controller, showToast } = createController({
      endpoint: 'https://garden-os-bug-reporter.example.workers.dev',
      fetchImpl: mockFetch,
    });

    document.getElementById('bug-text').value = 'No signal in backyard';
    document.getElementById('bug-send').click();

    await vi.waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        "Saved on this device — couldn't send right now. Export from Pause → Bug Reports.",
        3600,
      );
    });

    const saved = JSON.parse(localStorage.getItem(BUGS_STORAGE_KEY) || '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].synced).toBe(false);
    controller.dispose();
  });
});

describe('worker handleRequest integration under Vitest', () => {
  it('accepts a real client-shaped payload and formats a GitHub issue', async () => {
    const fakeGitHubFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ number: 123, html_url: 'https://github.com/DaveHomeAssist/garden-os/issues/123' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const req = new Request('https://garden-os-bug-reporter.example.workers.dev/report', {
      method: 'POST',
      headers: {
        Origin: 'https://mixmash.games',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '192.0.2.55',
      },
      body: JSON.stringify({
        text: 'Phone HUD overlaps minimap',
        zone: 'village',
        playerPose: { x: 1.5, z: -2.5, facingY: 0 },
        viewport: { width: 390, height: 844, dpr: 3, hasTouch: true },
        inIframe: true,
        timestamp: '2026-12-18T09:20:00.000Z',
      }),
    });

    const res = await handleWorkerRequest(
      req,
      { GITHUB_TOKEN: 'ghp_test_only' },
      null,
      { fetchImpl: fakeGitHubFetch, rateLimitStore: new Map() },
    );

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      ok: true,
      issueNumber: 123,
      issueUrl: 'https://github.com/DaveHomeAssist/garden-os/issues/123',
    });
  });
});
