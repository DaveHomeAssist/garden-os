"""Generate the Garden OS logo SVGs (python3 story-mode/assets/brand/make_logo.py).

Isometric raised cedar bed with tomato, basil and carrot rows, a gold
planner-grid overlay on the soil (the OS motif) and a leaf-shaped cursor.
Outputs garden-os-mark.svg (icon) and garden-os-logo.svg (icon + wordmark).
"""
import math
from pathlib import Path
HERE = Path(__file__).resolve().parent
S = 35.0          # px per unit
CX, CY = 124, 112 # screen anchor of bed-top center
C30, S30 = math.cos(math.radians(30)), 0.5
def P(x, y, z):
    return (CX + (x - z) * C30 * S, CY + (x + z) * S30 * S - y * S)
def pts(*ps): return " ".join(f"{a:.1f},{b:.1f}" for a, b in ps)
L, D, H, T = 4.0, 2.2, 0.62, 0.22   # length, depth, height, plank thickness
x0, x1, z0, z1 = -L/2, L/2, -D/2, D/2
out = []
a = out.append
# outer top rim
rim = [P(x0,0,z0), P(x1,0,z0), P(x1,0,z1), P(x0,0,z1)]
soil = [P(x0+T,-0.06,z0+T), P(x1-T,-0.06,z0+T), P(x1-T,-0.06,z1-T), P(x0+T,-0.06,z1-T)]
front = [P(x0,0,z1), P(x1,0,z1), P(x1,-H,z1), P(x0,-H,z1)]      # faces +z (down-left)
right = [P(x1,0,z0), P(x1,0,z1), P(x1,-H,z1), P(x1,-H,z0)]      # faces +x (down-right)
shadow_c = P(0.0,-H,0.0)
a(f'<ellipse cx="{shadow_c[0]:.1f}" cy="{shadow_c[1]+8:.1f}" rx="104" ry="26" fill="#5c3d1e" opacity="0.14"/>')
a(f'<polygon points="{pts(*front)}" fill="url(#woodFront)"/>')
a(f'<polygon points="{pts(*right)}" fill="url(#woodSide)"/>')
# plank seams
for f in (1/3, 2/3):
    y = -H * f
    a(f'<polyline points="{pts(P(x0,y,z1), P(x1,y,z1), P(x1,y,z0))}" fill="none" stroke="#5c3d1e" stroke-width="1.4" opacity="0.45"/>')
# corner posts
for (px, pz) in ((x0, z1), (x1, z1), (x1, z0)):
    a(f'<line x1="{P(px,0.06,pz)[0]:.1f}" y1="{P(px,0.06,pz)[1]:.1f}" x2="{P(px,-H,pz)[0]:.1f}" y2="{P(px,-H,pz)[1]:.1f}" stroke="#4a2f17" stroke-width="3" stroke-linecap="round" opacity="0.55"/>')
a(f'<polygon points="{pts(*rim)}" fill="#c98a4b"/>')
a(f'<polygon points="{pts(*soil)}" fill="url(#soil)"/>')
# OS grid overlay on the soil
for i in range(1, 8):
    x = x0 + T + (L - 2*T) * i / 8
    a(f'<line x1="{P(x,-0.06,z0+T)[0]:.1f}" y1="{P(x,-0.06,z0+T)[1]:.1f}" x2="{P(x,-0.06,z1-T)[0]:.1f}" y2="{P(x,-0.06,z1-T)[1]:.1f}" stroke="#e8c84a" stroke-width="0.9" opacity="0.38"/>')
for i in range(1, 4):
    z = z0 + T + (D - 2*T) * i / 4
    a(f'<line x1="{P(x0+T,-0.06,z)[0]:.1f}" y1="{P(x0+T,-0.06,z)[1]:.1f}" x2="{P(x1-T,-0.06,z)[0]:.1f}" y2="{P(x1-T,-0.06,z)[1]:.1f}" stroke="#e8c84a" stroke-width="0.9" opacity="0.38"/>')
# plants: draw back (small x+z) to front
def tomato(x, z):
    bx, by = P(x, 0, z)
    g = [f'<ellipse cx="{bx:.1f}" cy="{by-9:.1f}" rx="10" ry="11" fill="#3d7a4f"/>',
         f'<ellipse cx="{bx-3:.1f}" cy="{by-13:.1f}" rx="6" ry="6" fill="#5aab6b"/>',
         f'<circle cx="{bx+4:.1f}" cy="{by-7:.1f}" r="4.6" fill="#d9483b"/>',
         f'<circle cx="{bx-5:.1f}" cy="{by-4:.1f}" r="4" fill="#e8613f"/>',
         f'<circle cx="{bx+2.6:.1f}" cy="{by-8.6:.1f}" r="1.3" fill="#ffd9c2" opacity="0.8"/>']
    return "".join(g)
def basil(x, z):
    bx, by = P(x, 0, z)
    leaves = [(-5,-5,-30),(5,-5,30),(0,-10,0),(-4,-12,-20),(4,-12,20)]
    g = []
    for dx, dy, r in leaves:
        g.append(f'<ellipse cx="{bx+dx:.1f}" cy="{by+dy:.1f}" rx="3.6" ry="6" fill="#6cc27a" stroke="#3d7a4f" stroke-width="0.8" transform="rotate({r} {bx+dx:.1f} {by+dy:.1f})"/>')
    return "".join(g)
def carrot(x, z):
    bx, by = P(x, 0, z)
    g = [f'<path d="M{bx-1:.1f},{by-3:.1f} q-6,-8 -5,-15 M{bx:.1f},{by-3:.1f} q0,-10 2,-16 M{bx+1:.1f},{by-3:.1f} q6,-7 7,-13" fill="none" stroke="#5aab6b" stroke-width="2.2" stroke-linecap="round"/>',
         f'<ellipse cx="{bx:.1f}" cy="{by-1:.1f}" rx="4.4" ry="2.8" fill="#ee8a2e"/>']
    return "".join(g)
rows = [(-0.62, tomato), (0.0, basil), (0.62, carrot)]
items = []
for z, fn in rows:
    for i in range(5):
        x = x0 + T + 0.32 + i * ((L - 2*T - 0.64) / 4)
        items.append((x + z, fn(x, z)))
for _, svg in sorted(items, key=lambda t: t[0]):
    a(svg)
# leaf cursor: a leaf whose tip is the pointer hotspot, top right of the bed
cx, cy = 196, 30
a(f'<g transform="translate({cx} {cy})">'
  f'<path d="M0,0 C18,1 34,14 36,36 C14,36 1,20 0,0 Z" fill="#3d7a4f" stroke="#f7f2ea" stroke-width="2.6" stroke-linejoin="round"/>'
  f'<path d="M3,3 Q18,16 34,34" fill="none" stroke="#a8dcae" stroke-width="1.8" stroke-linecap="round"/>'
  f'<path d="M14,14 L22,10 M22,22 L30,19 M12,12 L10,20 M22,22 L18,29" stroke="#a8dcae" stroke-width="1.2" stroke-linecap="round"/>'
  f'<path d="M34,34 q5,5 9,6" fill="none" stroke="#3d7a4f" stroke-width="2.6" stroke-linecap="round"/>'
  f'</g>')
body = "\n  ".join(out)
defs = '''<defs>
    <radialGradient id="sun" cx="50%" cy="46%" r="52%">
      <stop offset="0" stop-color="#ffe9a3" stop-opacity="0.95"/>
      <stop offset="0.55" stop-color="#e8c84a" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#e8c84a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="woodFront" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#a8683a"/><stop offset="1" stop-color="#7d4a26"/>
    </linearGradient>
    <linearGradient id="woodSide" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8a5530"/><stop offset="1" stop-color="#5c3d1e"/>
    </linearGradient>
    <linearGradient id="soil" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4a2f1a"/><stop offset="1" stop-color="#2e1c10"/>
    </linearGradient>
  </defs>'''
mark_inner = f'''{defs}
  <circle cx="128" cy="108" r="104" fill="url(#sun)"/>
  {body}'''
mark = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 216" role="img" aria-labelledby="t">
  <title id="t">Garden OS</title>
  {mark_inner}
</svg>
'''
full = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 300" role="img" aria-labelledby="t">
  <title id="t">Garden OS</title>
  <rect width="256" height="300" rx="24" fill="#f7f2ea"/>
  {mark_inner}
  <text x="128" y="262" text-anchor="middle" font-family="Fraunces, 'Iowan Old Style', Georgia, serif" font-weight="600" font-size="44" fill="#3a2414" letter-spacing="-0.5">Garden <tspan fill="#3d7a4f">OS</tspan></text>
  <line x1="78" y1="278" x2="178" y2="278" stroke="#e8c84a" stroke-width="2.5" stroke-linecap="round"/>
</svg>
'''
open(HERE / 'garden-os-mark.svg', 'w').write(mark)
open(HERE / 'garden-os-logo.svg', 'w').write(full)
