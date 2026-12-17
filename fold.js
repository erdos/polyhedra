// Nets of convex polyhedra. A net is a tree of faces hinged along edges and laid
// out in the plane, such that no two faces overlap. The unit of length is the
// edge length, or the average one for solids whose edges differ.
//
// net = {solid, faces: [{points: [[x, y], ...], turn}], hinges: [[a, b], ...]}
// `turn` is how far the face is rotated from its shape in SOLIDS, in radians.
// Nets are never changed in place.


// Small vector and plane helpers. Points are arrays of coordinates.

const add = (a, b) => a.map((c, i) => c + b[i]);
const sub = (a, b) => a.map((c, i) => c - b[i]);
const dot = (a, b) => a.reduce((sum, c, i) => sum + c * b[i], 0);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => a.map(c => c / Math.hypot(...a));
const distance = (a, b) => Math.hypot(...sub(a, b));

const centroid = points => points[0].map((_, d) => points.reduce((s, p) => s + p[d], 0) / points.length);

// The smallest upright rectangle holding all the 2D points.
function bounds(points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

// The motion of the plane that turns by `turn` radians and takes `from` to `to`.
function rigid(turn, from = [0, 0], to = [0, 0]) {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  return ([x, y]) => {
    const dx = x - from[0], dy = y - from[1];
    return [to[0] + cos * dx - sin * dy, to[1] + sin * dx + cos * dy];
  };
}

// Turns vectors by `angle` about the unit vector `axis` (Rodrigues' formula).
function rotation(axis, angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return v => {
    const turned = cross(axis, v);
    const along = dot(axis, v) * (1 - cos);
    return v.map((c, i) => c * cos + turned[i] * sin + axis[i] * along);
  };
}

// The same text for the pair (a, b) as for (b, a).
const edgeKey = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);

const PHI = (1 + Math.sqrt(5)) / 2;
const ROOT2 = Math.sqrt(2);
const TRIBONACCI = (1 + Math.cbrt(19 + 3 * Math.sqrt(33)) + Math.cbrt(19 - 3 * Math.sqrt(33))) / 3;

// Corner coordinates are built from a few base points by permuting coordinates and changing signs.
const cyclic = ([a, b, c]) => [[a, b, c], [b, c, a], [c, a, b]];
const swapped = ([a, b, c]) => cyclic([b, a, c]); // the odd permutations
const permutations = p => [...cyclic(p), ...swapped(p)];
const signed = points => points.flatMap(p => [0, 1, 2, 3, 4, 5, 6, 7]
  .map(bits => p.map((c, i) => (bits & (1 << i) ? -c : c))));
const distinct = points => [...new Map(points.map(p => [String(p), p])).values()];
const plusSigns = p => p.filter(c => c > 0).length;

const all = (...bases) => distinct(signed(bases.flatMap(permutations)));
const even = (...bases) => distinct(signed(bases.flatMap(cyclic)));

function snubCube() {
  const base = [1, 1 / TRIBONACCI, TRIBONACCI];
  return [
    ...signed(cyclic(base)).filter(p => plusSigns(p) % 2 === 0),
    ...signed(swapped(base)).filter(p => plusSigns(p) % 2 === 1),
  ];
}

function snubDodecahedron() {
  // The real root of x^3 - 2x = PHI, by Newton's method.
  let x = 2;
  for (let i = 0; i < 20; i++) x -= (x ** 3 - 2 * x - PHI) / (3 * x * x - 2);
  const a = x - 1 / x;
  const b = x * PHI + PHI ** 2 + PHI / x;
  const bases = [
    [2 * a, 2, 2 * b],
    [a + b / PHI + PHI, -a * PHI + b + 1 / PHI, a / PHI + b * PHI - 1],
    [a + b / PHI - PHI, a * PHI - b + 1 / PHI, a / PHI + b * PHI + 1],
    [-a / PHI + b * PHI + 1, -a + b / PHI - PHI, a * PHI + b - 1 / PHI],
    [-a / PHI + b * PHI - 1, a - b / PHI - PHI, a * PHI + b + 1 / PHI],
  ];
  // Each base point gets an even number of plus signs in front of its
  // coordinates (which may themselves be negative).
  const signs = [[-1, -1, -1], [1, 1, -1], [1, -1, 1], [-1, 1, 1]];
  return bases.flatMap(cyclic).flatMap(p => signs.map(s => p.map((c, i) => s[i] * c)));
}

const PLATONIC = {
  tetrahedron: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
  cube: all([1, 1, 1]),
  octahedron: all([1, 0, 0]),
  dodecahedron: [...all([1, 1, 1]), ...even([0, 1 / PHI, PHI])],
  icosahedron: even([0, 1, PHI]),
};

const ARCHIMEDEAN = {
  'truncated tetrahedron': all([3, 1, 1]).filter(p => plusSigns(p) % 2 === 1),
  'cuboctahedron': all([1, 1, 0]),
  'truncated cube': all([ROOT2 - 1, 1, 1]),
  'truncated octahedron': all([0, 1, 2]),
  'rhombicuboctahedron': all([1, 1, 1 + ROOT2]),
  'truncated cuboctahedron': all([1, 1 + ROOT2, 1 + 2 * ROOT2]),
  'snub cube': snubCube(),
  'icosidodecahedron': even([0, 0, PHI], [1 / 2, PHI / 2, PHI ** 2 / 2]),
  'truncated dodecahedron': even(
    [0, 1 / PHI, 2 + PHI], [1 / PHI, PHI, 2 * PHI], [PHI, 2, PHI + 1]),
  'truncated icosahedron': even(
    [0, 1, 3 * PHI], [1, 2 + PHI, 2 * PHI], [PHI, 2, PHI ** 3]),
  'rhombicosidodecahedron': even(
    [1, 1, PHI ** 3], [PHI ** 2, PHI, 2 * PHI], [2 + PHI, 0, PHI ** 2]),
  'truncated icosidodecahedron': even(
    [1 / PHI, 1 / PHI, 3 + PHI], [2 / PHI, PHI, 1 + 2 * PHI], [1 / PHI, PHI ** 2, 3 * PHI - 1],
    [2 * PHI - 1, 2, 2 + PHI], [PHI, 3, 2 * PHI]),
  'snub dodecahedron': snubDodecahedron(),
};

// In the browser johnson.js is loaded first; Node has to require it.
const johnson = typeof JOHNSON !== 'undefined' ? JOHNSON : require('./johnson.js');

// A prism or antiprism on two regular n-gons, with all edges of length 1.
function drum(n, anti) {
  const radius = 1 / (2 * Math.sin(Math.PI / n));
  // In an antiprism the top is turned by half a step.
  const turn = anti ? Math.PI / n : 0;
  const height = anti ? Math.sqrt(1 - (2 * radius * Math.sin(turn / 2)) ** 2) : 1;
  return [-1, 1].flatMap((end, top) => Array.from({ length: n }, (_, k) => {
    const angle = 2 * Math.PI * k / n + top * turn;
    return [radius * Math.cos(angle), radius * Math.sin(angle), end * height / 2];
  }));
}

const POLYGONS = {
  3: 'triangular', 4: 'square', 5: 'pentagonal', 6: 'hexagonal', 7: 'heptagonal',
  8: 'octagonal', 9: 'enneagonal', 10: 'decagonal',
};
// The square prism is the cube and the triangular antiprism is the octahedron.
const drums = (kind, anti, skip) => Object.fromEntries(Object.entries(POLYGONS)
  .filter(([n]) => Number(n) !== skip && (!anti || n > 3))
  .map(([n, adjective]) => [`${adjective} ${kind}`, drum(Number(n), anti)]));
const PRISMS = drums('prism', false, 4);
const ANTIPRISMS = drums('antiprism', true, 3);

// Each Catalan solid is the dual of an Archimedean one, listed in the same order.
const CATALAN = [
  'triakis tetrahedron', 'rhombic dodecahedron', 'triakis octahedron', 'tetrakis hexahedron',
  'deltoidal icositetrahedron', 'disdyakis dodecahedron', 'pentagonal icositetrahedron',
  'rhombic triacontahedron', 'triakis icosahedron', 'pentakis dodecahedron',
  'deltoidal hexecontahedron', 'disdyakis triacontahedron', 'pentagonal hexecontahedron',
];

// A 72 degree rhombohedron with both sharp corners cut at 1/PHI along the edges,
// which puts all twelve corners on one sphere.
function durer() {
  const cos = Math.cos(Math.PI * 2 / 5);
  const a = [1, 0, 0], b = [cos, Math.sqrt(1 - cos * cos), 0];
  const y = (cos - cos * cos) / b[1];
  const c = [cos, y, Math.sqrt(1 - cos * cos - y * y)];
  const edges = [a, b, c];
  const far = [0, 1, 2].map(k => a[k] + b[k] + c[k]);
  const corners = edges.flatMap(e => [
    e.map(v => v / PHI),
    e,
    far.map((v, k) => v - e[k] / PHI),
    far.map((v, k) => v - e[k]),
  ]);
  return corners.map(p => sub(p, far.map(v => v / 2)));
}

function hullFaces(corners, length) {
  const faces = new Map();
  corners.forEach((p, i) => corners.forEach((q, j) => corners.forEach((r, k) => {
    if (!(i < j && j < k)) return;
    let normal = cross(sub(q, p), sub(r, p));
    if (Math.hypot(...normal) < 1e-9) return;
    normal = unit(normal);
    if (dot(normal, p) < 0) normal = normal.map(v => -v);
    const heights = corners.map(m => dot(normal, sub(m, p)));
    if (heights.some(h => h > 1e-6)) return;
    const members = corners.map((_, m) => m).filter(m => heights[m] > -1e-6);
    if (!faces.has(String(members))) faces.set(String(members), { members, normal });
  })));
  return [...faces.values()].map(face => flatten(corners, inOrder(corners, face), face.normal, length));
}

const GROUPS = {
  Platonic: Object.keys(PLATONIC),
  Archimedean: Object.keys(ARCHIMEDEAN),
  Catalan: CATALAN,
  Johnson: Object.keys(johnson),
  Prisms: Object.keys(PRISMS),
  Antiprisms: Object.keys(ANTIPRISMS),
  Other: ["Dürer's solid"],
};

// The faces of a convex solid whose edges all have the same length.
function findFaces(corners) {
  const faces = new Map();
  // That length is the shortest distance between two corners.
  const edge = Math.min(...corners.slice(1).map(c => distance(c, corners[0])));
  const joined = corners.map(a => corners.map((_, j) => j)
    .filter(j => Math.abs(distance(a, corners[j]) - edge) < 1e-6));
  // Two edges meeting at a corner may span a face.
  corners.forEach((corner, i) => joined[i].forEach(j => joined[i].forEach(k => {
    if (k <= j) return;
    let normal = unit(cross(sub(corners[j], corner), sub(corners[k], corner)));
    // The solid is centered on the origin, so this points the normal outward.
    if (dot(normal, corner) < 0) normal = normal.map(c => -c);
    const heights = corners.map(c => dot(normal, sub(c, corner)));
    if (heights.some(h => h > 1e-6)) return; // not on the surface
    const members = corners.map((_, m) => m).filter(m => heights[m] > -1e-6);
    if (!faces.has(String(members))) faces.set(String(members), { members, normal });
  })));
  return { faces: [...faces.values()], edge };
}

// The corner indices of a face in order around it.
function inOrder(corners, { members, normal }) {
  const center = centroid(members.map(m => corners[m]));
  const first = unit(sub(corners[members[0]], center));
  const side = cross(normal, first);
  const around = m => {
    const v = sub(corners[m], center);
    return Math.atan2(dot(v, side), dot(v, first));
  };
  return [...members].sort((a, b) => around(a) - around(b));
}

// A face with its shape flattened as seen from outside, measured in `length` units.
function flatten(corners, loop, normal, length) {
  const u = unit(sub(corners[loop[1]], corners[loop[0]]));
  const v = cross(u, normal); // screen "down" for a viewer outside the solid
  const shape = loop.map(m => {
    const p = sub(corners[m], corners[loop[0]]);
    return [dot(p, u) / length, dot(p, v) / length];
  });
  return { loop, shape, normal };
}

function regularSided(corners) {
  const { faces, edge } = findFaces(corners);
  return faces.map(face => flatten(corners, inOrder(corners, face), face.normal, edge));
}

// The faces of the dual: it has a corner for every face of the original, and a
// face for every corner of the original.
function dual(corners) {
  const original = regularSided(corners);
  const poles = original.map(({ loop, normal }) => {
    const height = dot(normal, corners[loop[0]]);
    return normal.map(c => c / height);
  });
  const faces = corners.map((corner, m) => {
    const members = original.map((_, i) => i).filter(i => original[i].loop.includes(m));
    const normal = unit(corner);
    return { loop: inOrder(poles, { members, normal }), normal };
  });
  const lengths = faces.flatMap(({ loop }) => loop
    .map((m, k) => distance(poles[m], poles[loop[(k + 1) % loop.length]])));
  const average = lengths.reduce((a, b) => a + b) / lengths.length;
  return faces.map(({ loop, normal }) => flatten(poles, loop, normal, average));
}

const BUILDERS = Object.fromEntries([
  ...Object.entries({ ...PLATONIC, ...ARCHIMEDEAN, ...johnson, ...PRISMS, ...ANTIPRISMS })
    .map(([name, corners]) => [name, () => regularSided(corners)]),
  ["Dürer's solid", () => hullFaces(durer(), 1)],
  ...Object.values(ARCHIMEDEAN).map((corners, i) => [CATALAN[i], () => dual(corners)]),
]);

function buildSolid(name) {
  const faces = BUILDERS[name]();
  const neighbors = faces.map((f, i) => faces.map((_, j) => j)
    .filter(j => j !== i && f.loop.filter(m => faces[j].loop.includes(m)).length === 2));
  return { faces, neighbors };
}

// {name: {faces, neighbors}}. Each solid is built when first asked for, as
// building all of them noticeably delays loading the page.
const SOLIDS = {};
for (const name of Object.values(GROUPS).flat()) {
  let solid;
  Object.defineProperty(SOLIDS, name, { enumerable: true, get: () => (solid ??= buildSolid(name)) });
}

// Lays face `child` flat against face `parent`, which sits at `parentPoints`.
function attach(solid, child, parent, parentPoints) {
  const c = solid.faces[child], p = solid.faces[parent];
  const [m, n] = c.loop.filter(k => p.loop.includes(k));
  const from = c.shape[c.loop.indexOf(m)], fromEnd = c.shape[c.loop.indexOf(n)];
  const to = parentPoints[p.loop.indexOf(m)], toEnd = parentPoints[p.loop.indexOf(n)];
  const turn = Math.atan2(toEnd[1] - to[1], toEnd[0] - to[0])
    - Math.atan2(fromEnd[1] - from[1], fromEnd[0] - from[0]);
  return { points: c.shape.map(rigid(turn, from, to)), turn };
}

// Do two convex polygons share some area? Touching does not count. They are
// apart if some side of either one separates them.
function overlap(p, q) {
  // Quick check first: most faces are nowhere near each other.
  for (const k of [0, 1]) {
    const a = p.map(v => v[k]), b = q.map(v => v[k]);
    if (Math.max(...a) <= Math.min(...b) + 1e-6 || Math.max(...b) <= Math.min(...a) + 1e-6) return false;
  }
  const separates = poly => poly.some((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const nx = a[1] - b[1], ny = b[0] - a[0];
    const span = points => points.map(v => v[0] * nx + v[1] * ny);
    const s = span(p), t = span(q);
    return Math.max(...s) <= Math.min(...t) + 1e-6 || Math.max(...t) <= Math.min(...s) + 1e-6;
  });
  return !separates(p) && !separates(q);
}

// Visits the faces breadth-first from `root`, going from each to those listed
// for it in `adjacent`. A face is skipped if `accept(face, from)` is false.
// Returns the faces reached, in the order visited.
function walk(adjacent, root, accept = () => true) {
  const reached = new Set([root]);
  for (const from of reached) {
    for (const to of adjacent[from]) {
      if (!reached.has(to) && accept(to, from)) reached.add(to);
    }
  }
  return [...reached];
}

// Lays the faces flat one after another, starting with `root` turned by `turn`,
// never overlapping. Returns null if some face cannot be placed that way.
function layOut(solid, adjacent, root, turn = 0) {
  const placed = new Map([[root, { points: solid.faces[root].shape.map(rigid(turn)), turn }]]);
  const hinges = [];
  walk(adjacent, root, (child, parent) => {
    const spot = attach(solid, child, parent, placed.get(parent).points);
    if ([...placed.values()].some(other => overlap(spot.points, other.points))) return false;
    placed.set(child, spot);
    hinges.push([parent, child]);
    return true;
  });
  if (placed.size < solid.faces.length) return null;
  return { faces: solid.faces.map((_, i) => placed.get(i)), hinges };
}

// For each face, the faces it is hinged to.
function adjacency(count, hinges) {
  const adjacent = Array.from({ length: count }, () => []);
  for (const [a, b] of hinges) {
    adjacent[a].push(b);
    adjacent[b].push(a);
  }
  return adjacent;
}

const adjacencies = new WeakMap(); // by net

function hingedTo(net) {
  if (!adjacencies.has(net)) adjacencies.set(net, adjacency(net.faces.length, net.hinges));
  return adjacencies.get(net);
}

const startNets = new Map(); // by name of the solid

// A starting net, centered on the largest face that works.
function startNet(name) {
  if (!startNets.has(name)) {
    const solid = SOLIDS[name];
    const roots = solid.faces.map((_, i) => i)
      .sort((a, b) => solid.faces[b].loop.length - solid.faces[a].loop.length);
    let laid;
    for (const root of roots) {
      laid = layOut(solid, solid.neighbors, root);
      if (laid) break;
    }
    startNets.set(name, { solid: name, ...laid });
  }
  return startNets.get(name);
}

// How far a face turned by `turn` is from its orientation in the starting net,
// which is the angle its number is drawn at.
const labelAngle = (name, face, turn) => turn - startNet(name).faces[face].turn;

// The net with the given hinges, with the first face turned by `turn` radians.
// Returns null unless the hinges join all faces without any overlap.
function netFromHinges(name, hinges, turn) {
  const solid = SOLIDS[name];
  if (hinges.length !== solid.faces.length - 1) return null;
  const laid = layOut(solid, adjacency(solid.faces.length, hinges), 0, turn);
  return laid && { solid: name, faces: laid.faces, hinges };
}

const isLeaf = (net, face) => hingedTo(net)[face].length === 1;

const otherEnd = ([a, b], face) => (a === face ? b : a);

// The faces that move when `face` is dragged: itself and everything hanging
// from it, away from the middle of the net. The middle face cannot be dragged.
function branch(net, face) {
  // End faces have nothing hanging from them and are never in the middle.
  // Answering at once keeps random nets, made of many such moves, quick.
  if (isLeaf(net, face)) return [face];
  const middle = middleFace(net);
  if (face === middle) return [];
  // Walk outward from the middle to find which neighbor `face` hangs from.
  const parent = [];
  walk(hingedTo(net), middle, (to, from) => {
    parent[to] = from;
    return true;
  });
  return walk(hingedTo(net), face, to => to !== parent[face]);
}

// Where the branch at `face` may be re-hung: joined along any other edge it
// shares on the solid with the rest of the net, as long as nothing overlaps.
// `via` is the face of the branch that gets hinged to face `onto`, in place of the hinge
// `replaces`; `points` and `turn` are where `face` itself ends up, and `moved` the whole branch.
function dropTargets(net, face) {
  const solid = SOLIDS[net.solid];
  const moving = branch(net, face);
  if (!moving.length) return [];
  const rest = net.faces.map((_, i) => i).filter(i => !moving.includes(i));
  // The one hinge that joins the branch to the rest now.
  const current = net.hinges.find(h => h.includes(face) && !moving.includes(otherEnd(h, face)));
  const targets = [];
  for (const via of moving) {
    for (const onto of solid.neighbors[via]) {
      if (moving.includes(onto) || (current.includes(via) && current.includes(onto))) continue;
      const spot = attach(solid, via, onto, net.faces[onto].points);
      // The rotation and shift that take `via` there apply to the whole branch.
      const turn = spot.turn - net.faces[via].turn;
      const move = rigid(turn, net.faces[via].points[0], spot.points[0]);
      const moved = new Map(moving.map(i => [i, {
        points: net.faces[i].points.map(move),
        turn: net.faces[i].turn + turn,
      }]));
      const clash = [...moved.values()]
        .some(({ points }) => rest.some(i => overlap(points, net.faces[i].points)));
      if (!clash) targets.push({ onto, via, replaces: current, ...moved.get(face), moved });
    }
  }
  return targets;
}

// The net after a move to one of its drop targets.
function applyTarget(net, { onto, via, replaces, moved }) {
  return {
    ...net,
    faces: net.faces.map((f, i) => moved.get(i) ?? f),
    hinges: [...net.hinges.filter(h => h !== replaces), [onto, via]],
  };
}

// The net with the branch at `face` re-hung so that `via` joins `onto`, or null if that is not allowed.
function moveFace(net, face, onto, via = face) {
  const target = dropTargets(net, face).find(t => t.onto === onto && t.via === via);
  return target ? applyTarget(net, target) : null;
}

// The face in the middle of the hinge tree, found by trimming end faces layer by
// layer. Of two middle faces, the one with the lower number.
function middleFace(net) {
  const adjacent = hingedTo(net);
  const degree = adjacent.map(others => others.length);
  let ends = degree.flatMap((d, i) => (d <= 1 ? [i] : []));
  let left = net.faces.length;
  while (left > 2) {
    left -= ends.length;
    const next = [];
    for (const end of ends) {
      for (const i of adjacent[end]) {
        if (--degree[i] === 1) next.push(i);
      }
    }
    ends = next;
  }
  return Math.min(...ends);
}

// The same affine map as `f`, worked out once so that applying it costs the same however `f` was built.
function affine(f) {
  const o = f([0, 0, 0]);
  const [i, j, k] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(e => sub(f(e), o));
  return ([x, y, z]) => [
    o[0] + i[0] * x + j[0] * y + k[0] * z,
    o[1] + i[1] * x + j[1] * y + k[1] * z,
    o[2] + i[2] * x + j[2] * y + k[2] * z,
  ];
}

// Folds the net by `amount`, from 0 (flat) to 1 (closed solid). Returns for each
// face a function taking a point [x, y, 0] of the flat net to its place in 3D.
// One face stays put; the others fold away from the viewer, towards +z.
function foldNet(net, amount) {
  const { faces } = SOLIDS[net.solid];
  const root = middleFace(net);
  const place = [];
  place[root] = p => p;
  walk(hingedTo(net), root, (child, parent) => {
    const points = net.faces[child].points.map(([x, y]) => [x, y, 0]);
    const [a, b] = points.filter((_, k) => faces[parent].loop.includes(faces[child].loop[k]));
    const axis = unit(sub(b, a));
    const away = Math.sign(cross(axis, sub(centroid(points), a))[2]);
    // At full fold the faces are turned by the angle between their normals.
    const bend = Math.acos(dot(faces[parent].normal, faces[child].normal));
    const swing = rotation(axis, away * bend * amount);
    place[child] = affine(p => place[parent](add(a, swing(sub(p, a)))));
    return true;
  });
  return place;
}

// A net reached by many random moves from this one.
function randomNet(net, random = Math.random) {
  const pick = list => list[Math.floor(random() * list.length)];
  let moves = 10 * net.faces.length;
  while (moves > 0) {
    const face = pick(net.faces.map((_, i) => i).filter(i => isLeaf(net, i)));
    const targets = dropTargets(net, face);
    if (!targets.length) continue;
    net = applyTarget(net, pick(targets));
    moves--;
  }
  return net;
}

// The pairs of loose edges that get glued together when the net is folded.
// Side k of a face runs from its point k to the next one.
function gluePairs(net) {
  const { faces } = SOLIDS[net.solid];
  const hinged = new Set(net.hinges.map(h => edgeKey(...h)));
  const open = new Map(); // edges seen once, by their two corners
  const pairs = [];
  faces.forEach(({ loop }, face) => loop.forEach((corner, side) => {
    const edge = edgeKey(corner, loop[(side + 1) % loop.length]);
    const other = open.get(edge);
    if (!other) open.set(edge, { face, side });
    else if (!hinged.has(edgeKey(other.face, face))) pairs.push([other, { face, side }]);
  }));
  return pairs;
}

// Face, edge and vertex counts of a solid; `sides` counts faces by their number of sides.
function stats(name) {
  const { faces } = SOLIDS[name];
  const sides = {};
  for (const { loop } of faces) sides[loop.length] = (sides[loop.length] || 0) + 1;
  return {
    faces: faces.length,
    edges: faces.reduce((sum, f) => sum + f.loop.length, 0) / 2,
    vertices: new Set(faces.flatMap(f => f.loop)).size,
    sides,
  };
}

if (typeof module !== 'undefined') {
  module.exports = { SOLIDS, GROUPS, startNet, isLeaf, dropTargets, moveFace, applyTarget, labelAngle, foldNet, gluePairs, stats, randomNet, branch, netFromHinges };
}
