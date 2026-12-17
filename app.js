// Drawing and mouse handling. All geometry lives in fold.js.

// Rotating the folded solid. A spin is a unit quaternion [w, x, y, z] in screen
// axes: x right, y down, z away from the viewer.

const NO_SPIN = [1, 0, 0, 0];
const RADIANS_PER_PIXEL = 0.01;

// The spin after dragging by (dx, dy) pixels: the front of the solid follows the pointer.
function dragSpin(spin, dx, dy) {
  const distance = Math.hypot(dx, dy);
  if (!distance) return spin;
  const half = distance * RADIANS_PER_PIXEL / 2;
  const s = Math.sin(half) / distance;
  const [a, b, c, d] = [Math.cos(half), dy * s, -dx * s, 0];
  const [w, x, y, z] = spin;
  const product = [
    a * w - b * x - c * y - d * z,
    a * x + b * w + c * z - d * y,
    a * y - b * z + c * w + d * x,
    a * z + b * y - c * x + d * w,
  ];
  const length = Math.hypot(...product); // stops rounding errors from adding up
  return product.map(v => v / length);
}

// A function that turns vectors by the given fraction of the spin.
function spinner([w, x, y, z], fraction = 1) {
  const sine = Math.hypot(x, y, z);
  if (!sine) return v => v;
  // Of the two ways round, take the shorter one.
  const sign = w < 0 ? -1 : 1;
  const angle = 2 * Math.atan2(sine, sign * w) * fraction;
  return rotation([x, y, z].map(c => sign * c / sine), angle);
}

const SCALE = 100; // board units per edge length
const MARGIN = 0.25 * SCALE;
const PERSPECTIVE = 0.12;

const board = document.getElementById('board');
const menu = document.getElementById('solids');
const prevSolid = document.getElementById('prev');
const nextSolid = document.getElementById('next');
const slider = document.getElementById('fold');
const amountLabel = document.getElementById('amount');
const hint = document.getElementById('hint');
const info = document.getElementById('info');
const download = document.getElementById('download');
const colored = document.getElementById('colored');
const random = document.getElementById('random');
const play = document.getElementById('play');
const PLAY_TIME = 2500; // milliseconds to fold or unfold all the way
const ZOOM_TIME = 300;
const nets = {}; // each solid keeps its layout while the page is open
let net;
let amount = 0; // 0 is flat, 1 is the folded solid
// What a pressed pointer is doing: dragging a branch of faces,
// {type: 'drag', pointerId, face, branch, grab, pos, pointer, targets, angle, ghost},
// or turning the folded solid, {type: 'turn', pointerId, x, y}.
let gesture = null;
let glue = null; // the pair of edges under the pointer
let spin = NO_SPIN; // how the folded solid has been turned
let stopPlaying = null; // cancels the folding animation while it runs
let stopZooming = null; // cancels the latest zoom

const dragged = () => (gesture?.type === 'drag' ? gesture : null);

// Forgets what the pointer was doing or pointing at.
function resetGesture() {
  gesture = null;
  glue = null;
}

// Calls `onFrame` on every animation frame with the fraction of `duration` that
// has passed, ending with exactly 1. Returns a function that cancels it.
function animate(duration, onFrame) {
  let began, frame;
  const step = time => {
    began ??= time;
    const t = Math.min(1, (time - began) / duration);
    if (t < 1) frame = requestAnimationFrame(step);
    onFrame(t);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

function element(name, attributes, parent) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent.appendChild(node);
  return node;
}

const scene = element('g', {}, board);
const held = element('g', {}, board);

const scaled = points => points.map(([x, y]) => ({ x: x * SCALE, y: y * SCALE }));

// The centroid of points given as {x, y}.
function center(points) {
  const [x, y] = centroid(points.map(p => [p.x, p.y]));
  return { x, y };
}

// Is `p` inside the convex polygon?
function contains(points, p) {
  const sides = points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    return Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
  });
  return !(sides.includes(1) && sides.includes(-1));
}

const pointList = points => points.map(p => `${p.x},${p.y}`).join(' ');

const labelSize = points => fontSize(points.map(([x, y]) => [x * SCALE, y * SCALE]));

// Golden-angle hue steps keep neighboring numbers clearly different.
const faceColor = (face, light = 74) => `hsl(${(face * 137.5) % 360}, 70%, ${light}%)`;

// A size for the number that fits inside the face, from the distance between its
// middle and the nearest side. Points are in board units.
function fontSize(points) {
  const middle = centroid(points);
  const clearance = Math.min(...points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    const cross = (b[0] - a[0]) * (middle[1] - a[1]) - (b[1] - a[1]) * (middle[0] - a[0]);
    return Math.abs(cross) / distance(a, b);
  }));
  return Math.round(Math.min(42, 0.97 * clearance));
}

// The flat net as a standalone SVG document, for downloading. With `plain`, only the edges are drawn.
function netSvg(net, { plain = false } = {}) {
  const margin = 10;
  const faces = net.faces.map(f => ({ ...f, points: f.points.map(p => p.map(c => c * SCALE)) }));
  const box = bounds(faces.flatMap(f => f.points));
  const left = box.left - margin, top = box.top - margin;
  const width = box.right + margin - left, height = box.bottom + margin - top;
  const round = v => Number(v.toFixed(3));

  const shapes = faces.map(({ points, turn }, i) => {
    const middle = centroid(points).map(round);
    const corners = points.map(p => p.map(round).join(',')).join(' ');
    const outline = `  <polygon points="${corners}" fill="${plain ? 'none' : faceColor(i)}" stroke="#222" stroke-width="2" stroke-linejoin="round"/>`;
    if (plain) return outline;
    return `${outline}
  <text transform="translate(${middle.join(' ')}) rotate(${round(labelAngle(net.solid, i, turn) * 180 / Math.PI)})" font-family="sans-serif" font-size="${fontSize(points)}" font-weight="600" text-anchor="middle" dominant-baseline="central" text-decoration="underline" fill="#222">${i + 1}</text>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}" height="${round(height)}" viewBox="${[left, top, width, height].map(round).join(' ')}">
${shapes.join('\n')}
</svg>
`;
}

function drawFace(face, points, turn, className, parent = scene) {
  const angle = labelAngle(net.solid, face, turn);
  const size = labelSize(net.faces[face].points);
  const g = element('g', { class: `face ${className}`, 'data-face': face }, parent);
  element('polygon', { points: pointList(points), fill: faceColor(face) }, g);
  const c = center(points);
  const label = element('text', {
    transform: `translate(${c.x} ${c.y}) rotate(${angle * 180 / Math.PI})`,
    'font-size': size,
  }, g);
  label.textContent = face + 1;
}

// The box around points given as {x, y}, with a margin.
function boundingBox(points) {
  const { left, top, right, bottom } = bounds(points.map(p => [p.x, p.y]));
  return { left: left - MARGIN, top: top - MARGIN, right: right + MARGIN, bottom: bottom + MARGIN };
}

// The box around both boxes.
const union = (a, b) => ({
  left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom),
});

function applyView({ left, top, right, bottom }) {
  board.setAttribute('viewBox', `${left} ${top} ${right - left} ${bottom - top}`);
}

// Shows the box at once.
function setView(box) {
  stopZooming?.();
  applyView(box);
}

// Glides to the box. CSS transitions cannot animate a viewBox, so this is done frame by frame.
function zoomTo(box) {
  stopZooming?.();
  const { x, y, width, height } = board.viewBox.baseVal;
  const from = { left: x, top: y, right: x + width, bottom: y + height };
  stopZooming = animate(ZOOM_TIME, t => {
    const eased = t * t * (3 - 2 * t);
    applyView(Object.fromEntries(Object.keys(box)
      .map(side => [side, from[side] + (box[side] - from[side]) * eased])));
    // The pointer may be still while the board moves under it.
    const drag = dragged();
    if (drag) {
      drag.pos = dragPosition(drag.pointer, drag.grab);
      render();
    }
  });
}

const boxes = new WeakMap(); // by net, as it is needed on every animation frame

// Room for the flat net and every spot an end face can be dropped on.
function flatBox() {
  if (!boxes.has(net)) {
    const ends = net.faces.flatMap((_, i) => (isLeaf(net, i) ? dropTargets(net, i) : []));
    boxes.set(net, boundingBox([...net.faces, ...ends].flatMap(f => scaled(f.points))));
  }
  return boxes.get(net);
}

// Zooms out, if need be, so that every spot of a dragged branch is in view.
function makeRoom(targets) {
  const flat = flatBox();
  if (!targets.length) return;
  const spots = boundingBox(targets.flatMap(t => [...t.moved.values()])
    .flatMap(f => scaled(f.points)));
  zoomTo(union(flat, spots));
}

// Turns the partly folded net so that its depth becomes visible.
function tilter(amount) {
  const yaw = 0.6 * amount, pitch = -0.5 * amount;
  const cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch), sinPitch = Math.sin(pitch);
  return ([x, y, z]) => {
    const x1 = x * cosYaw + z * sinYaw;
    const z1 = z * cosYaw - x * sinYaw;
    return [x1, y * cosPitch - z1 * sinPitch, y * sinPitch + z1 * cosPitch];
  };
}

const LIGHT = unit([-0.4, -0.6, -0.7]); // towards the lamp: left, up and in front

// Lightness of a face from the angle its visible side makes with the light.
function shade(normal) {
  const towardsViewer = normal[2] > 0 ? -1 : 1;
  return 52 + 33 * Math.max(0, towardsViewer * dot(unit(normal), LIGHT));
}

let foldedNodes = null; // {net, faces: [{g, polygon, label}]}, reused from frame to frame

function buildFoldedNodes() {
  scene.replaceChildren();
  const faces = net.faces.map((f, i) => {
    const g = element('g', { class: 'face' }, scene);
    const polygon = element('polygon', {}, g);
    const label = element('text', { 'font-size': labelSize(f.points) }, g);
    label.textContent = i + 1;
    return { g, polygon, label };
  });
  return { net, faces };
}

// Moves the nodes into the given order, touching only those out of place.
function reorder(nodes) {
  let next = scene.firstChild;
  for (const node of nodes) {
    if (node === next) next = next.nextSibling;
    else scene.insertBefore(node, next);
  }
}

function projectPoint(q, middle, radius, amount) {
  const [x, y, z] = sub(q, middle);
  const k = radius ? PERSPECTIVE * amount / radius : 0;
  const zoom = 1 / (1 + k * z);
  return { x: (middle[0] + x * zoom) * SCALE, y: (middle[1] + y * zoom) * SCALE, depth: z };
}

// Draws the net partly or fully folded, farthest faces first.
function renderFolded() {
  if (foldedNodes?.net !== net) foldedNodes = buildFoldedNodes();
  const place = foldNet(net, amount);
  const tilt = tilter(amount);
  const position = (i, [x, y]) => tilt(place[i]([x, y, 0]));
  const positions = net.faces.map((f, i) => f.points.map(p => position(i, p)));
  const corners = positions.flat();
  const middle = centroid(corners);
  const radius = Math.max(...corners.map(p => distance(p, middle)));
  // Turning is undone gradually as the solid unfolds, so the flat net is upright.
  const turn = spinner(spin, amount);
  const inView = q => add(turn(sub(q, middle)), middle);
  const onScreen = q => projectPoint(inView(q), middle, radius, amount);
  const faces = net.faces.map((f, i) => {
    const project = p => onScreen(position(i, p));
    const points = positions[i].map(onScreen);
    const depth = points.reduce((s, p) => s + p.depth, 0) / points.length;
    return { i, project, points, depth, angle: labelAngle(net.solid, i, f.turn) };
  });

  faces.sort((a, b) => b.depth - a.depth);
  reorder(faces.map(f => foldedNodes.faces[f.i].g));
  const eps = 0.01;
  for (const { i, project, points, angle } of faces) {
    const flat = centroid(net.faces[i].points);
    // How one step right and one step down on the flat face appear on screen.
    const origin = project(flat);
    const right = project([flat[0] + eps, flat[1]]);
    const down = project([flat[0], flat[1] + eps]);
    const matrix = [right.x - origin.x, right.y - origin.y, down.x - origin.x, down.y - origin.y]
      .map(v => v / (eps * SCALE));
    const inside = matrix[0] * matrix[3] - matrix[1] * matrix[2] < 0; // seen from behind
    const { g, polygon, label } = foldedNodes.faces[i];
    // On the closed solid the front faces hide these completely. Skipping them avoids glitches from drawing in order of depth.
    const hidden = inside && amount === 1;
    g.setAttribute('display', hidden ? 'none' : 'inline');
    if (hidden) continue;

    const v0 = inView(position(i, flat));
    const vx = sub(inView(position(i, [flat[0] + 1, flat[1]])), v0);
    const vy = sub(inView(position(i, [flat[0], flat[1] + 1])), v0);
    // Fades in while folding, so the flat net keeps its even colors.
    const lightness = 74 + amount * (shade(cross(vx, vy)) - 74) - (inside ? 19 * amount : 0);
    polygon.setAttribute('points', pointList(points));
    polygon.setAttribute('fill', faceColor(i, lightness));
    label.setAttribute('display', inside ? 'none' : 'inline');
    if (!inside) label.setAttribute('transform', `matrix(${matrix} ${origin.x} ${origin.y}) rotate(${angle * 180 / Math.PI})`);
  }

  // Zoom smoothly from the flat view to a square around the solid that is big
  // enough for any rotation, never cutting anything off on the way.
  const p = PERSPECTIVE * amount;
  const x = middle[0] * SCALE, y = middle[1] * SCALE;
  const reach = radius * SCALE / Math.sqrt(1 - p * p) + MARGIN;
  const around = { left: x - reach, top: y - reach, right: x + reach, bottom: y + reach };
  const flat = flatBox();
  const now = boundingBox(faces.flatMap(f => f.points));
  const mix = side => flat[side] + (around[side] - flat[side]) * amount;
  setView(union({ left: mix('left'), top: mix('top'), right: mix('right'), bottom: mix('bottom') }, now));
}

// The drop target under the mouse pointer. Targets can overlap each other, so
// the one whose middle is closest wins.
function hoveredTarget(drag) {
  const pointer = { x: drag.pos.x + drag.grab.x, y: drag.pos.y + drag.grab.y };
  const offCenter = t => {
    const c = center(scaled(t.points));
    return Math.hypot(c.x - pointer.x, c.y - pointer.y);
  };
  return drag.targets.filter(t => contains(scaled(t.points), pointer))
    .sort((a, b) => offCenter(a) - offCenter(b))[0];
}

function renderDrag(drag) {
  if (!drag.preview) {
    scene.replaceChildren();
    const middle = middleFace(net);
    net.faces.forEach((f, i) => {
      if (!drag.branch.includes(i)) drawFace(i, scaled(f.points), f.turn, i === middle ? '' : 'draggable');
    });
    drag.preview = element('g', {}, scene);
    drag.hovered = null;
    for (const t of drag.targets) {
      element('polygon', { class: 'target', points: pointList(scaled(t.points)) }, scene);
    }
  }
  const hovered = hoveredTarget(drag) ?? null;
  if (hovered !== drag.hovered) {
    drag.hovered = hovered;
    drag.preview.replaceChildren();
    if (hovered) {
      for (const [i, f] of hovered.moved) drawFace(i, scaled(f.points), f.turn, 'preview', drag.preview);
    }
  }
  renderGhost(drag, hovered);
}

function render() {
  const drag = dragged();
  if (!drag) held.replaceChildren();
  if (amount > 0) {
    renderFolded();
    return;
  }
  foldedNodes = null;
  if (drag) {
    renderDrag(drag);
    return;
  }
  scene.replaceChildren();
  const middle = middleFace(net);
  net.faces.forEach((f, i) => {
    drawFace(i, scaled(f.points), f.turn, i === middle ? '' : 'draggable');
  });
  for (const edge of glue ?? []) {
    const [a, b] = sideEnds(edge);
    element('line', { class: 'glue', x1: a.x, y1: a.y, x2: b.x, y2: b.y }, scene);
  }
}

// Not rebuilt on each render, or the CSS transition would be lost.
function renderGhost(drag, hovered) {
  drag.ghost ??= buildGhost(drag);
  const { outer, inner } = drag.ghost;
  outer.setAttribute('transform', `translate(${drag.pos.x + drag.grab.x} ${drag.pos.y + drag.grab.y})`);
  const goal = hovered ? hovered.moved.get(drag.face).turn - net.faces[drag.face].turn : 0;
  drag.angle += Math.atan2(Math.sin(goal - drag.angle), Math.cos(goal - drag.angle));
  inner.style.transform = `rotate(${drag.angle}rad)`;
}

function buildGhost(drag) {
  held.replaceChildren();
  const outer = element('g', {}, held);
  const inner = element('g', { class: 'ghost' }, outer);
  const c = center(scaled(net.faces[drag.face].points));
  const origin = { x: c.x + drag.grab.x, y: c.y + drag.grab.y };
  for (const i of drag.branch) {
    const around = scaled(net.faces[i].points).map(p => ({ x: p.x - origin.x, y: p.y - origin.y }));
    drawFace(i, around, net.faces[i].turn, 'dragging', inner);
  }
  return { outer, inner };
}

// The two ends of one side of a face in the flat net.
function sideEnds({ face, side }) {
  const points = scaled(net.faces[face].points);
  return [points[side], points[(side + 1) % points.length]];
}

function distanceToSide(p, edge) {
  const [a, b] = sideEnds(edge);
  const dx = b.x - a.x, dy = b.y - a.y;
  const along = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - along * dx, p.y - a.y - along * dy);
}

// The pair with a loose edge within a few screen pixels of the pointer, if any.
function glueAt(event) {
  const p = toBoard(event);
  let best = null;
  let reach = 10 / board.getScreenCTM().a;
  for (const pair of gluePairs(net)) {
    for (const edge of pair) {
      const distance = distanceToSide(p, edge);
      if (distance < reach) [best, reach] = [pair, distance];
    }
  }
  return best;
}

function setGlue(pair) {
  if (String(pair?.map(e => [e.face, e.side])) === String(glue?.map(e => [e.face, e.side]))) return;
  glue = pair;
  render();
}

function showInfo(name) {
  const { faces, edges, vertices, sides } = stats(name);
  const shapes = {
    3: 'triangle', 4: 'square', 5: 'pentagon', 6: 'hexagon', 7: 'heptagon',
    8: 'octagon', 9: 'enneagon', 10: 'decagon',
  };
  // The four-sided faces of Catalan solids are rhombi or kites.
  if (GROUPS.Catalan.includes(name)) shapes[4] = 'quadrilateral';
  const kinds = Object.entries(sides)
    .map(([n, count]) => `${count} ${shapes[n]}${count > 1 ? 's' : ''}`);
  const rows = [['Faces', faces], ['Edges', edges], ['Vertices', vertices]];
  info.replaceChildren(
    ...rows.map(([label, value]) => paragraph(`${label}: ${value}`)),
    paragraph(kinds.join(', ')),
  );
}

function paragraph(text) {
  const p = document.createElement('p');
  p.textContent = text;
  return p;
}

function setAmount(value) {
  amount = value;
  slider.value = Math.round(value * 100);
  amountLabel.textContent = `${slider.value}%`;
  hint.textContent = amount === 0
    ? 'Drag and drop a polygon onto a dashed spot. Point at an edge to see what it glues to.'
    : amount === 1 ? 'Drag to rotate the solid.' : 'Slide back to 0% to move faces.';
  board.classList.toggle('turnable', amount === 1);
  resetGesture();
  if (amount === 0) setView(flatBox());
  labelPlay();
  render();
}

function stop() {
  stopPlaying?.();
  stopPlaying = null;
  labelPlay();
}

function labelPlay() {
  play.textContent = stopPlaying ? 'Pause' : amount === 0 ? 'Fold' : 'Unfold';
}

// Folds a flat net, otherwise unfolds from wherever the slider is.
function start() {
  const from = amount, to = amount === 0 ? 1 : 0;
  stopPlaying = animate(Math.abs(to - from) * PLAY_TIME, t => {
    setAmount(from * (1 - t) + to * t);
    if (t === 1) stop();
  });
  labelPlay();
}

// A net is written to the URL as `solid` if untouched, otherwise as
// `solid/hinges/turn`: one bit for each edge of the solid saying whether it is a
// hinge, in base64, and the rotation of the first face in degrees.

const slug = name => name.normalize('NFD').replace(/[\u0300-\u036f']/g, '').replaceAll(' ', '-');

// Every edge of a solid, as the pair of faces it separates, in a fixed order.
const edgesOf = name => SOLIDS[name].neighbors
  .flatMap((others, a) => others.filter(b => b > a).sort((x, y) => x - y).map(b => [a, b]));

function toBase64(bits) {
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((bit, i) => {
    if (bit) bytes[i >> 3] |= 1 << (i % 8);
  });
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function writeNet(net) {
  const hinged = new Set(net.hinges.map(h => edgeKey(...h)));
  const bits = edgesOf(net.solid).map(edge => hinged.has(edgeKey(...edge)));
  const degrees = net.faces[0].turn * 180 / Math.PI;
  const turn = Number((((degrees % 360) + 360) % 360).toFixed(4)) % 360;
  return `${slug(net.solid)}/${toBase64(bits)}/${turn}`;
}

function encodeNet(net) {
  const text = writeNet(net);
  return text === writeNet(startNet(net.solid)) ? slug(net.solid) : text;
}

// Returns null if the text does not describe a net.
function decodeNet(text) {
  const [solid, hinges, turn, ...rest] = text.split('/');
  const name = Object.keys(SOLIDS).find(n => slug(n) === solid);
  if (!name || rest.length) return null;
  if (hinges === undefined) return startNet(name);

  const edges = edgesOf(name);
  const length = Math.ceil(Math.ceil(edges.length / 8) * 4 / 3);
  if (!/^[A-Za-z0-9_-]+$/.test(hinges) || hinges.length !== length) return null;
  if (!/^\d+(\.\d+)?$/.test(turn ?? '')) return null;
  const bytes = atob(hinges.replaceAll('-', '+').replaceAll('_', '/'));
  const chosen = edges.filter((_, i) => bytes.charCodeAt(i >> 3) & (1 << (i % 8)));
  return netFromHinges(name, chosen, Number(turn) * Math.PI / 180);
}

// Keeps the address bar pointing at what is shown, so that it can be shared.
function saveToUrl() {
  history.replaceState(null, '', `#${encodeNet(net)}`);
}

function setNet(next) {
  net = nets[next.solid] = next;
  saveToUrl();
}

// Shows the solid and layout named in the address bar, if there is one.
function loadFromUrl() {
  const shared = decodeNet(location.hash.slice(1));
  if (shared) nets[shared.solid] = shared;
  show(shared?.solid ?? net?.solid ?? 'cube');
}

function show(name) {
  stop();
  resetGesture();
  spin = NO_SPIN;
  net = nets[name] ??= startNet(name);
  menu.value = name;
  showInfo(name);
  saveToUrl();
  setView(flatBox());
  render();
}

// Pointer position in board coordinates.
function toBoard(event) {
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(board.getScreenCTM().inverse());
}

// Where the dragged face's center is, given where inside the face it was grabbed.
function dragPosition(event, grab) {
  const p = toBoard(event);
  return { x: p.x - grab.x, y: p.y - grab.y };
}

// The spot the grabbed branch came from, offered so it can be put back.
function home(face) {
  const moved = new Map(branch(net, face).map(i => [i, net.faces[i]]));
  return { points: net.faces[face].points, moved };
}

board.addEventListener('pointerdown', event => {
  if (gesture || event.button !== 0) return;
  if (amount === 1) {
    event.preventDefault();
    gesture = { type: 'turn', pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    board.setPointerCapture(event.pointerId);
    return;
  }
  const group = event.target.closest('.draggable');
  if (!group) return;
  event.preventDefault();
  glue = null;
  const face = Number(group.dataset.face);
  const p = toBoard(event);
  const c = center(scaled(net.faces[face].points));
  const grab = { x: p.x - c.x, y: p.y - c.y };
  gesture = {
    type: 'drag',
    face,
    branch: branch(net, face),
    pointerId: event.pointerId,
    grab,
    pos: dragPosition(event, grab),
    pointer: { clientX: event.clientX, clientY: event.clientY },
    targets: [home(face), ...dropTargets(net, face)],
    angle: 0,
  };
  // Capture on the board, which survives re-rendering, so that a release
  // outside the window still reaches us.
  board.setPointerCapture(event.pointerId);
  makeRoom(gesture.targets);
  render();
});

board.addEventListener('pointerleave', () => setGlue(null));

board.addEventListener('pointermove', event => {
  if (!gesture) {
    if (amount === 0) setGlue(glueAt(event));
    return;
  }
  if (event.pointerId !== gesture.pointerId) return;
  if (gesture.type === 'turn') {
    spin = dragSpin(spin, event.clientX - gesture.x, event.clientY - gesture.y);
    gesture = { ...gesture, x: event.clientX, y: event.clientY };
  } else {
    gesture.pointer = { clientX: event.clientX, clientY: event.clientY };
    gesture.pos = dragPosition(event, gesture.grab);
  }
  render();
});

board.addEventListener('pointerup', event => {
  if (event.pointerId !== gesture?.pointerId) return;
  if (gesture.type === 'turn') {
    gesture = null;
    return;
  }
  if (event.button !== 0) return;
  const drag = gesture;
  drag.pos = dragPosition(event, drag.grab);
  const target = hoveredTarget(drag);
  // The home spot has no `onto`, as dropping there changes nothing.
  const moved = target?.onto !== undefined ? applyTarget(net, target) : null;
  gesture = null;
  if (moved) setNet(moved);
  zoomTo(flatBox());
  render();
});

function cancelGesture(event) {
  if (event.pointerId !== gesture?.pointerId) return;
  const wasDrag = dragged();
  gesture = null;
  if (!wasDrag) return;
  zoomTo(flatBox());
  render();
}
board.addEventListener('pointercancel', cancelGesture);
board.addEventListener('lostpointercapture', cancelGesture);

const capitalized = text => text[0].toUpperCase() + text.slice(1);
for (const [label, names] of Object.entries(GROUPS)) {
  const group = menu.appendChild(document.createElement('optgroup'));
  group.label = label.endsWith('s') ? label : `${label} solids`;
  names.forEach((name, i) => {
    const number = label === 'Johnson' ? `J${i + 1} ` : '';
    group.appendChild(new Option(number + capitalized(name), name));
  });
}
function stepSolid(delta) {
  const { options, selectedIndex } = menu;
  if (!options.length) return;
  show(options[(selectedIndex + delta + options.length) % options.length].value);
}

menu.addEventListener('change', () => show(menu.value));
prevSolid.addEventListener('click', () => stepSolid(-1));
nextSolid.addEventListener('click', () => stepSolid(1));
random.addEventListener('click', () => {
  resetGesture();
  setNet(randomNet(net));
  if (amount === 0) zoomTo(flatBox());
  render();
});
download.addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([netSvg(net, { plain: !colored.checked })], { type: 'image/svg+xml' }));
  link.download = `${net.solid.replaceAll(' ', '-')}-net.svg`;
  link.click();
  URL.revokeObjectURL(link.href);
});
slider.addEventListener('input', () => {
  stop();
  setAmount(slider.value / 100);
});
colored.addEventListener('change', () => board.classList.toggle('plain', !colored.checked));
play.addEventListener('click', () => (stopPlaying ? stop() : start()));
window.addEventListener('hashchange', loadFromUrl);
loadFromUrl();
