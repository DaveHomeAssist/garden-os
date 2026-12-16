import { existsSync } from 'node:fs';

// Headless Chromium on Linux loses WebGL entirely when DISPLAY names an X
// server that is not running (the box runner inherits DISPLAY=:9 from the
// desktop session that started it, and that display only exists while that
// desktop is up). The game then stops at "WebGL not available" and browser
// gates time out waiting for the canvas. Headless Chromium does not need an X
// display, so when DISPLAY points at a missing socket, launch it without
// DISPLAY. A live display, an unset DISPLAY, headed runs, and other platforms
// are left exactly as they are.
export function displaySocketMissing(display = process.env.DISPLAY, platform = process.platform, exists = existsSync) {
  if (platform !== 'linux') return false;
  const match = /^unix:(?:\d+(?:\.\d+)?)?$|^:\d+(?:\.\d+)?$/.exec(String(display ?? '').trim());
  if (!match) return false;
  const number = String(display).trim().replace(/^unix:/, '').slice(1).split('.')[0];
  return !exists(`/tmp/.X11-unix/X${number}`);
}

function headlessEnvWithoutDeadDisplay(options) {
  const headless = options.headless !== false;
  if (!headless || options.env || !displaySocketMissing()) return null;
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key !== 'DISPLAY' && value !== undefined) env[key] = value;
  }
  return env;
}

export function chromiumLaunchOptions(options = {}) {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const env = headlessEnvWithoutDeadDisplay(options);
  return {
    ...options,
    ...(executablePath ? { executablePath } : {}),
    ...(env ? { env } : {}),
  };
}
