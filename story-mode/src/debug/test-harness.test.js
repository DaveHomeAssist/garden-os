// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createTestHarness, isTestHarnessEnabled } from './test-harness.js';

describe('reusable UI test harness', () => {
  it('enables in dev mode or via ?debug=harness / ?test=1 and respects ?debug=noharness', () => {
    expect(isTestHarnessEnabled('', true)).toBe(true);
    expect(isTestHarnessEnabled('', false)).toBe(false);
    expect(isTestHarnessEnabled('?debug=harness', false)).toBe(true);
    expect(isTestHarnessEnabled('?test=1', false)).toBe(true);
    expect(isTestHarnessEnabled('?debug=noharness', true)).toBe(false);
  });

  it('mounts overlay, applies presets & controls, records verdicts, and formats markdown report', () => {
    let gain = 2.5;
    const harness = createTestHarness({
      mount: document.body,
      initiallyOpen: true,
      suites: [
        {
          id: 'sample-suite',
          title: 'Sample Camera Suite',
          presets: [
            { id: 'balanced', label: 'Balanced', apply: () => { gain = 2.0; } },
          ],
          controls: [
            {
              id: 'yawGain',
              label: 'yawGain',
              type: 'range',
              min: 0.5,
              max: 5,
              step: 0.1,
              get: () => gain,
              set: (v) => { gain = v; },
            },
          ],
          telemetry: () => ({ gain }),
          steps: [
            { id: 's1', label: '90 deg turn', hint: 'Walk east' },
          ],
        },
      ],
    });

    const panel = document.querySelector('[data-test-harness-panel]');
    expect(panel).toBeTruthy();
    expect(panel.hidden).toBe(false);

    // Click preset button
    const presetBtn = [...panel.querySelectorAll('.gos-th-btn')].find((b) => b.textContent === 'Balanced');
    presetBtn.click();
    expect(gain).toBe(2.0);

    // Mark step pass and add note
    const passBtn = panel.querySelector('.gos-th-mark[title="Mark Good"]');
    passBtn.click();
    const noteInput = panel.querySelector('.gos-th-note');
    noteInput.value = 'Smooth turn';
    noteInput.dispatchEvent(new Event('input'));

    const md = harness.formatMarkdownReport();
    expect(md).toContain('## Test Lab Report — Sample Camera Suite');
    expect(md).toContain('`balanced`');
    expect(md).toContain('`yawGain=2`');
    expect(md).toContain('- [x] 90 deg turn — Smooth turn');

    harness.dispose();
    expect(document.querySelector('[data-test-harness-panel]')).toBeNull();
  });
});
