import { describe, expect, it } from 'vitest';

import { createSimulationWorkerClient } from './simulation-worker-client.js';
import { createSimulationWorkerRuntime } from './simulation-worker.js';

// A worker whose script loads late: messages posted before it starts queue up,
// then run in order once it starts, and its snapshots queue back to the client,
// which handles them one main-thread task at a time.
function lateWorker() {
  const toWorker = [];
  const toClient = [];
  const clientSide = {
    onmessage: null,
    postMessage: (m) => toWorker.push(m),
    terminate: () => {},
  };
  const runtime = createSimulationWorkerRuntime({
    addEventListener: () => {},
    clearInterval: () => {},
    setInterval: () => 1,
    postMessage: (m) => toClient.push(m),
  });
  return {
    clientSide,
    /** The worker starts: it answers every queued message, in order. */
    runWorker() {
      while (toWorker.length) runtime.handleMessage({ data: toWorker.shift() });
    },
    /** The main thread handles the next queued snapshot. Returns false when none is left. */
    deliverOne() {
      if (!toClient.length) return false;
      clientSide.onmessage?.({ data: toClient.shift() });
      return true;
    },
    deliverAll() {
      while (this.deliverOne()) { /* drain */ }
    },
  };
}

const WORLD = { blockers: [], bounds: { minX: -50, maxX: 61, minZ: -29, maxZ: 41 } };
const MEADOW_LOCAL = { blockers: [], bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 } };

describe('simulation worker client with a late-starting worker', () => {
  it('seamless reload: restoring x 48 in the Meadow before its chunk is hosted keeps x at 48', () => {
    const worker = lateWorker();
    // bindUI creates the client with the default config, before any zone bounds.
    const client = createSimulationWorkerClient({ workerFactory: () => worker.clientSide });
    // bindUI start: the save is in the Meadow and its chunk is not hosted yet, so the
    // walk sim gets the Meadow's local bounds and the zone-local saved spawn.
    client.configure(MEADOW_LOCAL);
    client.reset({ x: -3.1, z: 1.5 });
    // The Village finishes its fade-in at the saved world spot; the chunk is loaded.
    client.configure(WORLD);
    client.reset({ position: { x: 47.9, y: 0, z: 1.5 }, facing: Math.PI });
    expect(client.getSnapshot().position.x).toBeCloseTo(47.9, 5);

    // The worker script finishes loading now and answers its queued messages.
    worker.runWorker();
    // The main thread takes the answers one task at a time. Stand in for the frame
    // loop and the chunk streamer between them: a position outside the Meadow
    // unloads the chunk, and the next sync gives the sim the Meadow's local bounds.
    let hosted = true;
    for (let guard = 0; guard < 50; guard += 1) {
      if (!hosted) {
        client.configure(MEADOW_LOCAL);
        hosted = true; // sync runs once per loaded-set change
      }
      if (!worker.deliverOne()) break;
      if (client.getSnapshot().position.x < 41) hosted = false;
    }
    expect(client.getSnapshot().position.x).toBeCloseTo(47.9, 5);
  });

  it('still applies the newest worker snapshot', () => {
    const worker = lateWorker();
    const client = createSimulationWorkerClient({ workerFactory: () => worker.clientSide, config: WORLD });
    client.reset({ x: 3, z: 1 });
    worker.runWorker();
    worker.deliverAll();
    expect(client.getSnapshot().position.x).toBeCloseTo(3, 5);
    client.reset({ x: 20, z: 1 });
    worker.runWorker();
    worker.deliverAll();
    expect(client.getSnapshot().position.x).toBeCloseTo(20, 5);
  });
});
