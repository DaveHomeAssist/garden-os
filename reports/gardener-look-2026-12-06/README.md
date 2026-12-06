# Gardener look: evidence (Dec 6, 2026)

Evidence for commit e2b547f (on main) "Show the gardener's face and shirt, and draw her in 8 meshes".
Engine/model lane (Scaler). Garden OS scope, story and playtest stay with Grow Light.
This folder lives on the candidate branch `scaler/gardener-look` only.

## Sheets
- `parity-sheet.png`: old 46-mesh model vs the new 8-mesh model, both with the old flat hat and sage shirt, so only the merge differs. Close-up, 72 px and 35 px, idle and walking. Pixel diffs are in `parity/metrics.json` (close-up idle: max 43/255 on 0.002% of pixels; 72 px idle: 0.005%; walking and 35 px: identical or within 1/255).
- `before-after-sheet.png`: main 42300e4 vs all four fixes.
- `brim-sheet.png`: gardener facing the camera at 50 and 55 degree pitch.
- `shots/`: the game at 390x844 and 1280x720, before (42300e4) and after: the yard, walking toward the camera, the Village, and walking toward the camera there. `cmp-390-*.jpg` pair them.

## Numbers
| | before | after |
|---|---|---|
| Gardener meshes / materials | 46 / 17 | 8 / 1 |
| Gardener triangles | 9,724 | 9,724 |
| Gardener draws per frame, main + shadow pass | 46 + 44 = 90 | 8 + 8 = 16 |
| Village low, phone frame calls (16:9) | 100 (96) | 62 (58) |
| Village high, phone frame calls incl. shadow pass (16:9) | 163 (159), shadow 63 | 87 (83), shadow 25 |
| Village triangles low / high (high incl. 47,658 shadow) | 54,158 / 111,256 | unchanged |
| Shirt vs spring grassMid #76a046, WCAG by palette | 1.03:1 | 3.39:1 |
| Shirt vs grass, rendered pixels, Neutral rig (Village, yard art) | 1.38:1 | 3.73:1 |
| Shirt vs grass, rendered pixels, ACES 1.18 (legacy garden scene) | 1.27:1 | 4.62:1 |
| Eye surface visible past the brim at 50 / 55 / 60 deg pitch | 13% / 0% / 0% | 100% / 63% / 27% |
| Pitch where the eyes are half hidden | 44 deg | 57 deg |

Outer zones have no shadow casters and no gardener in the probe, so their numbers did not change.
Brows stay under the brim at 50 degrees in both versions.

## Tools
`tools/`: the parity lab page and runners (run them from story-mode/ with the browser lock held), the analytic brim raycast (`brim.mjs`), the mesh counter and the contrast calculator.
