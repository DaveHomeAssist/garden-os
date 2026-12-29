// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Portrait phones: the long "Entered The Village." arrival toast, stacked above
// the minimap in the column right of the Move stick, grew up over the gardener
// in the middle of the screen (live 390x844, Dec 29). On portrait phones the
// toast container must be anchored to the top band under the objective line,
// not to the bottom, and must sit below the hint banner while it shows.
const here = dirname(fileURLToPath(import.meta.url));
const files = ['layout.css', 'hud-foundation.css', 'hud-controls.css', 'hud-interactions.css', 'village-overlays.css', 'mobile-a11y.css', 'phone-controls.css', 'phone-hud.css', 'hud-declutter.css'];
const css = files.map((f) => readFileSync(join(here, '../../assets/css', f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');

// Rules inside a portrait-phone media query, in cascade order.
function portraitPhoneRules() {
  const out = [];
  const re = /@media([^{]+)\{((?:[^{}]*\{[^{}]*\}\s*)*)\}/g;
  for (const [, cond, body] of css.matchAll(re)) {
    if (!/max-width:\s*(430|600)px/.test(cond) || !/orientation:\s*portrait/.test(cond)) continue;
    for (const [, sel, decls] of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push({ sel: sel.trim(), decls });
  }
  return out;
}

const targetsToast = (sel) => sel.split(',').some((s) => /#toast-container\s*$/.test(s.trim()));

describe('portrait phone arrival toast', () => {
  it('anchors the toast container to the top band, clear of the gardener', () => {
    const rules = portraitPhoneRules().filter((r) => targetsToast(r.sel));
    const last = [...rules].reverse().find((r) => /(^|;)\s*(top|bottom)\s*:/.test(r.decls) && !/:has\(#phase-helper/.test(r.sel));
    expect(last, 'no portrait phone toast rule').toBeTruthy();
    expect(last.decls, 'last portrait phone toast placement must set top').toMatch(/(^|;)\s*top\s*:\s*calc\(var\(--hud-objective-bottom/);
    expect(last.decls, 'last portrait phone toast placement must release bottom').toMatch(/bottom\s*:\s*auto/);
  });

  it('drops the toast below the hint banner while the hint is showing', () => {
    const rules = portraitPhoneRules().filter((r) => targetsToast(r.sel) && /:has\(#phase-helper\.is-visible:not\(\.is-dismissed\)\)/.test(r.sel));
    expect(rules.length, 'no rule moves phone toasts below the visible hint').toBeGreaterThan(0);
    expect(rules[rules.length - 1].decls).toMatch(/top\s*:\s*calc\(var\(--hud-objective-bottom[^;]*\+\s*7\dpx\)/);
  });
});
