import {
  FIXED_SIMULATION_DT,
  checksumSimulationState,
  createSimulationState,
  normalizeSimulationConfig,
  normalizeSimulationState,
  resetSimulationState,
  stepSimulationState,
} from './simulation-core.js';

function createDefaultWorker() {
  if (typeof Worker !== 'function') return null;
  return new Worker(new URL('./simulation-worker.js', import.meta.url), { type: 'module' });
}

function inputKey(input) {
  if (!input) return 'none';
  try {
    return JSON.stringify(input);
  } catch {
    return String(Math.random());
  }
}

function createSimulationWorkerClient({
  config = {},
  fixedDt = FIXED_SIMULATION_DT,
  initialState = null,
  onSnapshot,
  workerFactory = createDefaultWorker,
} = {}) {
  let currentConfig = normalizeSimulationConfig(config);
  let enabled = true;
  let input = null;
  let latest = initialState
    ? normalizeSimulationState(initialState, currentConfig)
    : createSimulationState(currentConfig);
  let frame = 0;
  let worker = null;
  let paused = false;
  // The worker script can finish loading well after the session starts (it
  // arrives late on a cold or busy load). Messages posted meanwhile queue up,
  // and when the worker finally starts it answers each one with a snapshot, in
  // order. Those answers describe older states: applying them rewound the walk
  // sim to an earlier reset (a seamless Meadow restore jumped back to the
  // zone-local spawn, and a later CONFIG clamped it). Every state-setting
  // message carries a seq; a snapshot older than the newest one is dropped.
  let seq = 0;
  // Last values actually posted, so the per-frame setEnabled/setInput calls
  // only cross the thread boundary when something changed.
  let postedEnabled;
  let postedInputKey;

  try {
    worker = workerFactory?.() ?? null;
  } catch (error) {
    console.warn('[GOS] Simulation worker unavailable:', error?.message ?? error);
    worker = null;
  }

  function post(message) {
    worker?.postMessage?.(message);
  }

  function postState(message) {
    seq += 1;
    post({ ...message, seq });
  }

  function disableWorker(error) {
    console.warn('[GOS] Simulation worker failed:', error?.message ?? error);
    worker?.terminate?.();
    worker = null;
  }

  if (worker) {
    worker.onmessage = (event) => {
      const message = event?.data;
      if (message?.type !== 'SIMULATION_SNAPSHOT') return;
      if (typeof message.seq === 'number' && message.seq < seq) return;
      latest = normalizeSimulationState(message.state, currentConfig);
      frame = message.frame ?? frame;
      onSnapshot?.({ ...message, state: latest });
    };
    worker.onerror = disableWorker;
    worker.onmessageerror = disableWorker;
    postState({
      config: currentConfig,
      enabled,
      fixedDt,
      frame,
      input,
      state: latest,
      type: 'INIT',
    });
    post({ type: 'START' });
  }

  return {
    get available() {
      return Boolean(worker);
    },
    configure(nextConfig = {}) {
      currentConfig = normalizeSimulationConfig(nextConfig);
      latest = normalizeSimulationState(latest, currentConfig);
      postState({ config: currentConfig, type: 'CONFIG' });
    },
    dispose() {
      post({ type: 'STOP' });
      worker?.terminate?.();
      worker = null;
    },
    getSnapshot() {
      return latest;
    },
    reset(nextStateOrPosition) {
      if (nextStateOrPosition?.position) {
        latest = normalizeSimulationState(nextStateOrPosition, currentConfig);
      } else {
        latest = resetSimulationState(latest, nextStateOrPosition, currentConfig);
      }
      frame = 0;
      postState({ frame, state: latest, type: 'RESET' });
      return latest;
    },
    setEnabled(nextEnabled) {
      enabled = Boolean(nextEnabled);
      if (enabled === postedEnabled) return;
      postedEnabled = enabled;
      post({ enabled, type: 'ENABLED' });
    },
    setInput(nextInput) {
      input = nextInput ?? null;
      const key = inputKey(input);
      if (key === postedInputKey) return;
      postedInputKey = key;
      post({ input, type: 'INPUT' });
    },
    // Stop the worker's 60 Hz tick (tab hidden, pause menu open). Snapshots
    // stop too, so the main thread keeps the last known state.
    pause() {
      if (paused) return;
      paused = true;
      post({ type: 'STOP' });
    },
    resume() {
      if (!paused) return;
      paused = false;
      post({ type: 'START' });
    },
    get paused() {
      return paused;
    },
    stepLocal(dt = fixedDt, nextInput = input, nextEnabled = enabled) {
      latest = stepSimulationState(latest, {
        config: currentConfig,
        dt,
        enabled: nextEnabled,
        input: nextInput,
      });
      frame += 1;
      post({ frame, state: latest, type: 'RESET' });
      return latest;
    },
    checksum() {
      return checksumSimulationState(latest);
    },
  };
}

export { createSimulationWorkerClient };
