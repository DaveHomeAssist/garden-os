/**
 * Visual world map: every zone as a node, every path as a line, drawn the way
 * the zones sit on screen when you walk them (the zone camera looks toward -z,
 * so a zone's +z edge is the bottom of the screen). Your Garden sits at the
 * bottom, the Neighborhood street above it, the Market and Festival beyond.
 *
 * Built from DOM nodes and textContent only (no innerHTML), so zone names
 * from content packs cannot inject markup. Used by the World Map sheet (with
 * clickable nodes) and by the pause menu (a read-only preview).
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export const WORLD_MAP_VIEWBOX = Object.freeze({ width: 420, height: 270 });

// Default screen layout, not world coordinates. Up = away from the camera.
// Data beats this table: a zone's own mapPosition, then model.layout, then
// these positions, so a world map that puts the Village at the centre needs
// no code change here.
export const WORLD_MAP_LAYOUT = Object.freeze({
  player_plot: { x: 200, y: 228 },
  market_square: { x: 138, y: 56 },
  festival_grounds: { x: 270, y: 56 },
  meadow: { x: 302, y: 148 },
  riverside: { x: 382, y: 148 },
  forest_edge: { x: 98, y: 148 },
  greenhouse: { x: 46, y: 64 },
  village: { x: 322, y: 228 },
});

function shortName(name = '') {
  return String(name).replace(/^The\s+/i, '').replace(/^Sun-drenched\s+/i, '');
}

function svg(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value == null || value === false) return;
    node.setAttribute(key, String(value));
  });
  if (text != null) node.textContent = String(text);
  return node;
}

function validPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
}

/**
 * Where a zone node goes: zone.mapPosition, then layout[zone.id], then the
 * default table. Zones with no position line up along the top edge.
 */
export function layoutZones(zones, layout = null) {
  let spare = 0;
  return zones.map((zone) => {
    const known = validPoint(zone.mapPosition) ?? validPoint(layout?.[zone.id]) ?? validPoint(WORLD_MAP_LAYOUT[zone.id]);
    if (known) return { ...zone, x: known.x, y: known.y };
    const x = 40 + (spare % 6) * 68;
    spare += 1;
    return { ...zone, x, y: 18 };
  });
}

/** One status per node, used for colour, label and the accessible name. */
export function zoneStatus(zone) {
  if (zone.current) return 'current';
  if (!zone.allowed) return 'locked';
  if (zone.visited) return 'visited';
  return 'open';
}

const STATUS_TEXT = {
  current: 'you are here',
  visited: 'visited',
  open: 'open, not visited yet',
  locked: 'locked',
};

/**
 * @param {object} model buildWorldMapModel() result
 * @param {object} [options]
 * @param {boolean} [options.interactive] nodes you can travel to become buttons
 * @param {(zoneId: string) => void} [options.onSelect]
 * @param {boolean} [options.compact] smaller labels for the pause preview
 */
export function createWorldMapGraph(model, { interactive = false, onSelect = null, compact = false } = {}) {
  const { width, height } = WORLD_MAP_VIEWBOX;
  const zones = layoutZones(model?.zones ?? [], model?.layout);
  const byId = new Map(zones.map((zone) => [zone.id, zone]));

  const root = svg('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: `world-map-graph${compact ? ' world-map-graph--compact' : ''}`,
    role: interactive ? 'group' : 'img',
    'aria-label': interactive ? 'World map: choose a place to travel' : `World map. You are in ${byId.get(model?.currentZoneId)?.name ?? 'your garden'}.`,
  });

  const edges = svg('g', { class: 'world-map-graph__edges', 'aria-hidden': 'true' });
  const seen = new Set();
  (model?.connections ?? []).forEach(({ from, to }) => {
    const a = byId.get(from);
    const b = byId.get(to);
    const key = [from, to].sort().join('|');
    if (!a || !b || seen.has(key)) return;
    seen.add(key);
    const locked = !a.allowed || !b.allowed;
    edges.appendChild(svg('line', {
      x1: a.x, y1: a.y, x2: b.x, y2: b.y,
      class: `world-map-graph__edge${locked ? ' is-locked' : ''}`,
      'data-edge': key,
    }));
  });
  root.appendChild(edges);

  const nodes = svg('g', { class: 'world-map-graph__nodes' });
  zones.forEach((zone) => {
    const status = zoneStatus(zone);
    const canTravel = interactive && status === 'visited' && !zone.interior;
    const group = svg('g', {
      class: `world-map-graph__node is-${status}${zone.hub ? ' is-hub' : ''}${zone.id === model?.objectiveZoneId ? ' is-objective' : ''}`,
      transform: `translate(${zone.x} ${zone.y})`,
      'data-map-node': zone.id,
      'data-status': status,
      role: canTravel ? 'button' : null,
      tabindex: canTravel ? '0' : null,
      'aria-label': canTravel ? `Travel to ${zone.name}, ${STATUS_TEXT[status]}` : null,
      'aria-hidden': interactive ? null : 'true',
    });
    if (!canTravel && interactive) {
      group.setAttribute('role', 'img');
      group.setAttribute('aria-label', `${zone.name}, ${STATUS_TEXT[status]}`);
    }
    if (status === 'current') group.appendChild(svg('circle', { r: zone.hub ? 22 : 19, class: 'world-map-graph__halo' }));
    group.appendChild(svg('circle', { r: zone.hub ? 15 : 12, class: 'world-map-graph__dot' }));
    if (status === 'locked') {
      group.appendChild(svg('text', { class: 'world-map-graph__glyph', y: 4, 'text-anchor': 'middle' }, '🔒'));
    } else if (status === 'current') {
      group.appendChild(svg('circle', { r: 4.5, class: 'world-map-graph__you' }));
    }
    group.appendChild(svg('text', {
      class: 'world-map-graph__label',
      y: zone.hub ? 31 : 27,
      'text-anchor': 'middle',
    }, shortName(zone.name)));
    if (canTravel && typeof onSelect === 'function') {
      group.addEventListener('click', () => onSelect(zone.id));
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(zone.id);
        }
      });
    }
    nodes.appendChild(group);
  });
  root.appendChild(nodes);
  return root;
}
