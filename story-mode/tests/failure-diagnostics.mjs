// Failure diagnostics for the Village e2e scripts (Dec 16 2026).
// The Windows self-hosted runners failed the phone card-tap step ("walks (0.18 m)")
// and the seamless start ("waitZone('village')" 90 s timeout) without saying why.
// These helpers only observe: they record pointer events, walk-tap events and frame
// times in the page, and print the game state when one of those steps fails.
// They never change an assertion, threshold or timeout.

/** Install recorders in the page (safe to call more than once). */
export async function installDiagnostics(page) {
  await page.evaluate(() => {
    if (window.__gosDiag) return;
    const diag = { events: [], walkTaps: [], frames: [], t0: performance.now() };
    window.__gosDiag = diag;
    for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
      window.addEventListener(type, (e) => {
        diag.events.push({
          type,
          t: +performance.now().toFixed(1),
          eventTimeStamp: +Number(e.timeStamp ?? 0).toFixed(1),
          target: e.target?.id || e.target?.tagName || null,
          pointerType: e.pointerType ?? null,
          x: Math.round(e.clientX ?? 0),
          y: Math.round(e.clientY ?? 0),
        });
        if (diag.events.length > 200) diag.events.shift();
      }, true);
    }
    window.addEventListener('garden-os:village-walk-tap', () => {
      diag.walkTaps.push(+performance.now().toFixed(1));
    });
    let last = performance.now();
    const tick = (now) => {
      diag.frames.push(now - last);
      last = now;
      if (diag.frames.length > 600) diag.frames.shift();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** Clear recorded pointer and walk-tap events before the step being diagnosed. */
export async function resetDiagnostics(page) {
  await page.evaluate(() => {
    if (!window.__gosDiag) return;
    window.__gosDiag.events = [];
    window.__gosDiag.walkTaps = [];
    window.__gosDiag.frames = [];
  }).catch(() => {});
}

function frameStats(frames) {
  const dts = frames.slice(1).sort((a, b) => a - b);
  if (!dts.length) return { frames: 0, median: null, max: null };
  return {
    frames: dts.length,
    median: +dts[Math.floor(dts.length / 2)].toFixed(1),
    max: +dts[dts.length - 1].toFixed(1),
  };
}

/** Press durations: each pointerdown paired with the next pointerup or pointercancel. */
function presses(events) {
  const out = [];
  let down = null;
  for (const e of events) {
    if (e.type === 'pointerdown') down = e;
    else if (down) {
      out.push({ end: e.type, pressMs: +(e.t - down.t).toFixed(1), target: down.target, x: down.x, y: down.y });
      down = null;
    }
  }
  if (down) out.push({ end: 'none (no pointerup seen)', target: down.target, x: down.x, y: down.y });
  return out;
}

/** Snapshot of the game state used in the failure printout. */
export async function collectDiagnostics(page, extra = {}) {
  const snap = await page.evaluate(() => {
    const v = window.gardenOS?.village;
    const d = v?.getDebugState?.() ?? null;
    const z = v?.getZoneDebug?.() ?? null;
    const diag = window.__gosDiag ?? { events: [], walkTaps: [], frames: [] };
    return {
      state: d && {
        zone: d.zone,
        travelling: d.travelling,
        bound: d.bound,
        insidePlot: d.insidePlot,
        activeTrigger: d.activeTrigger,
        openPanel: d.openPanel,
        pose: d.pose,
      savedVillagePose: d.village?.position ?? null,
      },
      walkRing: z?.walkRing ?? null,
      // The walker path itself is not exposed by the debug hooks; the ring's target
      // and serial show whether a walk was started and where it was headed.
      path: z?.walkRing ? { exposed: false, walkTarget: z.walkRing.target ?? null, walkRingActive: z.walkRing.active ?? null } : null,
      scenePlayer: z?.player ?? null,
      events: diag.events,
      walkTapEvents: diag.walkTaps.length,
      frames: diag.frames,
      visibility: document.visibilityState,
    };
  }).catch((e) => ({ evaluateError: String(e) }));
  const { frames = [], events = [], ...rest } = snap;
  return {
    ...extra,
    ...rest,
    presses: presses(events),
    pointerEvents: events.map((e) => `${e.type}@${e.t}:${e.target}`),
    frameMs: frameStats(frames),
  };
}

/** Print diagnostics to the script's own output and attach them to the error. */
export async function reportFailure(page, label, err, extra = {}) {
  let diag;
  try {
    diag = await collectDiagnostics(page, extra);
  } catch (e) {
    diag = { diagnosticsError: String(e) };
  }
  const text = `${label} diagnostics: ${JSON.stringify(diag, null, 2)}`;
  console.log(text);
  if (err && typeof err.message === 'string') err.message = `${err.message}\n${text}`;
}
