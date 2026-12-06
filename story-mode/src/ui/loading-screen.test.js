// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { LOADING_STAGES, showLoadingScreen, stageProgress } from './loading-screen.js';

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('loading screen', () => {
  it('mounts on the body with the logo, a stage label and a progress bar', () => {
    const loading = showLoadingScreen();
    const root = document.getElementById('gos-loading');
    expect(root).toBeTruthy();
    expect(root.getAttribute('role')).toBe('status');
    expect(root.querySelector('img.gos-loading__mark')).toBeTruthy();
    expect(root.querySelector('.gos-loading__label').textContent).toMatch(/Loading the game/);
    expect(loading.getStage()).toBe('code');
  });

  it('survives the viewport being cleared, since it is not inside it', () => {
    const viewport = document.createElement('div');
    document.body.appendChild(viewport);
    showLoadingScreen();
    viewport.innerHTML = '';
    expect(document.getElementById('gos-loading')).toBeTruthy();
  });

  it('advances the bar through every stage in order', () => {
    const loading = showLoadingScreen();
    const values = LOADING_STAGES.map(({ id }) => {
      loading.setStage(id);
      return Number(document.querySelector('.gos-loading__bar').getAttribute('aria-valuenow'));
    });
    expect(values).toEqual(LOADING_STAGES.map(({ id }) => stageProgress(id)));
    expect([...values].sort((a, b) => a - b)).toEqual(values);
    expect(values.at(-1)).toBeLessThan(100);
  });

  it('offers a reload when a start runs long', () => {
    vi.useFakeTimers();
    showLoadingScreen({ slowAfterMs: 1000 });
    const slow = document.querySelector('.gos-loading__slow');
    expect(slow.hidden).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(slow.hidden).toBe(false);
    expect(slow.querySelector('button').textContent).toBe('Reload');
  });

  it('dismiss removes it at once (the session error screen takes over)', () => {
    const loading = showLoadingScreen();
    loading.dismiss();
    expect(document.getElementById('gos-loading')).toBeNull();
  });

  it('finish fills the bar and fades out after the first frame', () => {
    vi.useFakeTimers();
    const raf = vi.fn((cb) => setTimeout(cb, 16));
    vi.stubGlobal('requestAnimationFrame', raf);
    const loading = showLoadingScreen();
    loading.finish();
    expect(document.querySelector('.gos-loading__bar').getAttribute('aria-valuenow')).toBe('100');
    vi.advanceTimersByTime(40);
    expect(document.getElementById('gos-loading').classList.contains('is-done')).toBe(true);
    vi.advanceTimersByTime(400);
    expect(document.getElementById('gos-loading')).toBeNull();
    vi.unstubAllGlobals();
  });

  it('is wired into the session start in main.js', () => {
    const main = readFileSync(resolve(__dirname, '../main.js'), 'utf8');
    expect(main).toMatch(/showLoadingScreen\(\)/);
    expect(main).toMatch(/loading\.finish\(\)/);
    expect(main).toMatch(/loading\.dismiss\(\)/);
  });
});
