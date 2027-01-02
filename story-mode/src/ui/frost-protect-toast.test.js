// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Frost Protect (Dec 29 2026): the "Protect · R4 · C3" confirmation toast was
// painted under the Garden Gurl field note that opens at the same moment
// (#cutscene-layer z-index 100 vs #toast-container z-index 25), so only a
// sliver showed under the note. While a field note is visible the toast must
// stack above the cutscene layer and move out of the note's area.
const cssDir = join(dirname(fileURLToPath(import.meta.url)), '../../assets/css');
const layoutCss = readFileSync(join(cssDir, 'layout.css'), 'utf8');
const themeCss = readFileSync(join(cssDir, 'theme.css'), 'utf8');

function rules(css) {
  const out = [];
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(stripped))) out.push({ selector: m[1].trim(), body: m[2] });
  return out;
}

function zIndexOf(css, selectorTest) {
  const hit = rules(css).find((r) => selectorTest(r.selector) && /z-index\s*:/.test(r.body));
  return hit ? Number(/z-index\s*:\s*(-?\d+)/.exec(hit.body)[1]) : null;
}

describe('Frost Protect confirmation toast stays readable over the field note', () => {
  const layerZ = zIndexOf(themeCss, (s) => s === '#cutscene-layer');
  const lift = rules(layoutCss).filter(
    (r) => /#toast-container/.test(r.selector) && /#cutscene-layer\s+\.dp-panel--visible/.test(r.selector),
  );

  it('knows the field-note layer stacks at z-index 100', () => {
    expect(layerZ).toBe(100);
  });

  it('raises the toast above the field-note layer while a note is visible', () => {
    expect(lift.length).toBeGreaterThan(0);
    for (const r of lift) {
      const z = /z-index\s*:\s*(-?\d+)/.exec(r.body);
      expect(z, r.selector).not.toBeNull();
      expect(Number(z[1]), r.selector).toBeGreaterThan(layerZ);
    }
  });

  it('moves the toast out of the bottom band the field note covers', () => {
    expect(lift.length).toBeGreaterThan(0);
    for (const r of lift) {
      expect(r.body, r.selector).toMatch(/top\s*:/);
      expect(r.body, r.selector).toMatch(/bottom\s*:\s*auto/);
    }
  });

  it('also covers the field-kit play rules that reposition toasts on phones', () => {
    const selectors = lift.map((r) => r.selector).join(',');
    expect(selectors).toMatch(/data-design-language="field-kit"/);
    expect(selectors).toMatch(/touch-stick/);
  });
});
