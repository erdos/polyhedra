const test = require('node:test');
const assert = require('node:assert');
const { SOLIDS, GROUPS, startNet, isLeaf, dropTargets, moveFace, foldNet, gluePairs, stats, randomNet, branch, labelAngle } = require('../fold.js');

const EXPECTED = {
  tetrahedron: [4, 3], cube: [6, 4], octahedron: [8, 3],
  dodecahedron: [12, 5], icosahedron: [20, 3],
};

const ids = net => net.faces.map((_, i) => i);
const leaves = net => ids(net).filter(i => isLeaf(net, i));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const shared = (p, q) => p.filter(a => q.some(b => dist(a, b) < 1e-6)).length;

// Separating axis test: do two convex polygons share interior area?
function overlap(p, q) {
  return ![p, q].some(poly => poly.some((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const axis = [a[1] - b[1], b[0] - a[0]];
    const span = pts => pts.map(v => v[0] * axis[0] + v[1] * axis[1]);
    const s = span(p), t = span(q);
    return Math.max(...s) <= Math.min(...t) + 1e-6 || Math.max(...t) <= Math.min(...s) + 1e-6;
  }));
}

function assertValid(net) {
  assert.strictEqual(net.hinges.length, net.faces.length - 1);
  const reached = new Set([0]);
  for (let pass = 0; pass < net.faces.length; pass++) {
    for (const [a, b] of net.hinges) {
      if (reached.has(a) || reached.has(b)) reached.add(a).add(b);
    }
  }
  assert.strictEqual(reached.size, net.faces.length, 'net is connected');
  for (const [a, b] of net.hinges) {
    assert.strictEqual(shared(net.faces[a].points, net.faces[b].points), 2, 'hinged faces share an edge');
  }
  for (const i of ids(net)) {
    const p = net.faces[i].points;
    if (!GROUPS.Catalan?.includes(net.solid) && !GROUPS.Other.includes(net.solid)) { // their edges differ in length
      p.forEach((a, k) => assert.ok(Math.abs(dist(a, p[(k + 1) % p.length]) - 1) < 1e-6, 'unit edges'));
    }
    for (let j = 0; j < i; j++) assert.ok(!overlap(p, net.faces[j].points), `faces ${i} and ${j} overlap`);
  }
}

// Number of faces by number of sides.
const ARCHIMEDEAN = {
  'truncated tetrahedron': { 3: 4, 6: 4 },
  'cuboctahedron': { 3: 8, 4: 6 },
  'truncated cube': { 3: 8, 8: 6 },
  'truncated octahedron': { 4: 6, 6: 8 },
  'rhombicuboctahedron': { 3: 8, 4: 18 },
  'truncated cuboctahedron': { 4: 12, 6: 8, 8: 6 },
  'snub cube': { 3: 32, 4: 6 },
  'icosidodecahedron': { 3: 20, 5: 12 },
  'truncated dodecahedron': { 3: 20, 10: 12 },
  'truncated icosahedron': { 5: 12, 6: 20 },
  'rhombicosidodecahedron': { 3: 20, 4: 30, 5: 12 },
  'truncated icosidodecahedron': { 4: 30, 6: 20, 10: 12 },
  'snub dodecahedron': { 3: 80, 5: 12 },
};

test('lists every family of solids', () => {
  assert.deepStrictEqual(Object.keys(GROUPS),
    ['Platonic', 'Archimedean', 'Catalan', 'Johnson', 'Prisms', 'Antiprisms', 'Other']);
  assert.deepStrictEqual(GROUPS.Platonic, Object.keys(EXPECTED));
  assert.deepStrictEqual(GROUPS.Archimedean, Object.keys(ARCHIMEDEAN));
  assert.strictEqual(GROUPS.Johnson.length, 92);
  assert.strictEqual(GROUPS.Johnson[0], 'square pyramid');              // J1
  assert.strictEqual(GROUPS.Johnson[91], 'triangular hebesphenorotunda'); // J92
  assert.deepStrictEqual(Object.keys(SOLIDS), Object.values(GROUPS).flat());
});

for (const name of GROUPS.Johnson || []) {
  test(`${name}: closed surface with a flat start net, and can be rearranged`, () => {
    const { faces } = SOLIDS[name];
    const corners = new Set(faces.flatMap(f => f.loop)).size;
    const edges = faces.reduce((sum, f) => sum + f.loop.length, 0) / 2;
    assert.strictEqual(corners - edges + faces.length, 2); // Euler's formula
    let net = startNet(name);
    assertValid(net);
    for (let step = 0; step < 20; step++) {
      const all = leaves(net).flatMap(i => dropTargets(net, i).map(t => [i, t.onto]));
      const [face, onto] = all[(step * 7919) % all.length];
      net = moveFace(net, face, onto);
      assertValid(net);
    }
  });
}

for (const [name, counts] of Object.entries(ARCHIMEDEAN)) {
  test(`${name}: has the right faces and a flat start net`, () => {
    const net = startNet(name);
    const found = {};
    for (const f of net.faces) found[f.points.length] = (found[f.points.length] || 0) + 1;
    assert.deepStrictEqual(found, counts);
    assert.ok(net.faces.every((f, i) => Math.abs(labelAngle(name, i, f.turn)) < 1e-9));
    assertValid(net);
  });

  test(`${name}: stays a net without overlaps over many moves`, () => {
    let net = startNet(name);
    for (let step = 0; step < 100; step++) {
      const all = leaves(net).flatMap(i => dropTargets(net, i).map(t => [i, t.onto]));
      const [face, onto] = all[(step * 7919) % all.length];
      net = moveFace(net, face, onto);
      assertValid(net);
    }
  });
}

test('spots that would overlap another face are not offered', () => {
  const blocked = Object.keys(ARCHIMEDEAN).some(name => {
    const net = startNet(name);
    return leaves(net).some(i => dropTargets(net, i).length < net.faces[i].points.length - 1);
  });
  assert.ok(blocked);
});

for (const [name, [count, sides]] of Object.entries(EXPECTED)) {
  test(`${name}: start net has ${count} faces with ${sides} sides`, () => {
    const net = startNet(name);
    assert.strictEqual(net.faces.length, count);
    assert.ok(net.faces.every((f, i) => f.points.length === sides && Math.abs(labelAngle(name, i, f.turn)) < 1e-9));
    assertValid(net);
  });

  test(`${name}: an end face moves alone, to ${sides - 1} spots`, () => {
    const net = startNet(name);
    for (const i of leaves(net)) {
      assert.deepStrictEqual(branch(net, i), [i]);
      assert.strictEqual(dropTargets(net, i).length, sides - 1);
    }
  });

  test(`${name}: stays a net without overlaps over many moves`, () => {
    let net = startNet(name);
    for (let step = 0; step < 300; step++) {
      const all = leaves(net).flatMap(i => dropTargets(net, i).map(t => [i, t.onto]));
      const [face, onto] = all[(step * 7919) % all.length];
      net = moveFace(net, face, onto);
      assertValid(net);
    }
  });

  test(`${name}: moving back restores the face`, () => {
    const net = startNet(name);
    const face = leaves(net)[0];
    const [a, b] = net.hinges.find(h => h.includes(face));
    const parent = a === face ? b : a;
    const back = moveFace(moveFace(net, face, dropTargets(net, face)[0].onto), face, parent);
    back.faces[face].points.forEach((p, k) => assert.ok(dist(p, net.faces[face].points[k]) < 1e-6));
    assert.ok(Math.abs(Math.sin((back.faces[face].turn - net.faces[face].turn) / 2)) < 1e-6);
  });
}

test('cube starts as a 3 by 4 cross', () => {
  const pts = startNet('cube').faces.flatMap(f => f.points);
  const size = k => Math.max(...pts.map(p => p[k])) - Math.min(...pts.map(p => p[k]));
  assert.deepStrictEqual([size(0), size(1)].map(Math.round).sort(), [3, 4]);
});

test('moveFace rejects invalid moves and does not mutate', () => {
  const net = startNet('cube');
  const before = JSON.stringify(net);
  const face = leaves(net)[0];
  assert.strictEqual(moveFace(net, face, face), null);
  moveFace(net, face, dropTargets(net, face)[0].onto);
  assert.strictEqual(JSON.stringify(net), before);
});

// A net some moves away from the start, so folding is not only tested on symmetric ones.
function shuffled(name) {
  let net = startNet(name);
  for (let step = 0; step < 15; step++) {
    const all = leaves(net).flatMap(i => dropTargets(net, i).map(t => [i, t.onto]));
    const [face, onto] = all[(step * 7919) % all.length];
    net = moveFace(net, face, onto);
  }
  return net;
}

const folded = (net, t) => {
  const place = foldNet(net, t);
  return net.faces.map((f, i) => f.points.map(([x, y]) => place[i]([x, y, 0])));
};
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

for (const name of Object.keys(SOLIDS)) {
  test(`${name}: fold 0 is flat`, () => {
    const net = shuffled(name);
    folded(net, 0).forEach((face, i) => face.forEach((p, k) =>
      assert.ok(dist3(p, [...net.faces[i].points[k], 0]) < 1e-9)));
  });

  test(`${name}: fold 1 closes into the solid, behind the page`, () => {
    const net = shuffled(name);
    const corners = new Map();
    folded(net, 1).forEach((face, i) => face.forEach((p, k) => {
      const corner = SOLIDS[name].faces[i].loop[k];
      if (!corners.has(corner)) corners.set(corner, p);
      assert.ok(dist3(p, corners.get(corner)) < 1e-6, `corner ${corner} does not meet`);
      assert.ok(p[2] > -1e-6, 'folds away from the viewer');
    }));
  });

  test(`${name}: hinged edges stay joined half way`, () => {
    const net = shuffled(name);
    const faces = folded(net, 0.5);
    for (const [a, b] of net.hinges) {
      const joined = faces[a].filter(p => faces[b].some(q => dist3(p, q) < 1e-6));
      assert.strictEqual(joined.length, 2);
    }
  });
}

for (const name of Object.keys(SOLIDS)) {
  test(`${name}: every loose edge has one partner that it meets when folded`, () => {
    const net = shuffled(name);
    const pairs = gluePairs(net);
    // Of all edges, the hinges are already joined; the rest are glued in pairs.
    assert.strictEqual(pairs.length, stats(name).edges - net.hinges.length);
    const sides = pairs.flat().map(({ face, side }) => `${face}:${side}`);
    assert.strictEqual(new Set(sides).size, sides.length);
    const solid = folded(net, 1);
    for (const [a, b] of pairs) {
      const ends = ({ face, side }) => [0, 1].map(k => solid[face][(side + k) % solid[face].length]);
      for (const p of ends(a)) assert.ok(ends(b).some(q => dist3(p, q) < 1e-6));
    }
  });
}

test('counts faces, edges and vertices', () => {
  assert.deepStrictEqual(stats('cube'), { faces: 6, edges: 12, vertices: 8, sides: { 4: 6 } });
  assert.deepStrictEqual(stats('truncated icosahedron'),
    { faces: 32, edges: 90, vertices: 60, sides: { 5: 12, 6: 20 } });
});

// Face count and sides per face.
const CATALAN = {
  'triakis tetrahedron': [12, 3],
  'rhombic dodecahedron': [12, 4],
  'triakis octahedron': [24, 3],
  'tetrakis hexahedron': [24, 3],
  'deltoidal icositetrahedron': [24, 4],
  'disdyakis dodecahedron': [48, 3],
  'pentagonal icositetrahedron': [24, 5],
  'rhombic triacontahedron': [30, 4],
  'triakis icosahedron': [60, 3],
  'pentakis dodecahedron': [60, 3],
  'deltoidal hexecontahedron': [60, 4],
  'disdyakis triacontahedron': [120, 3],
  'pentagonal hexecontahedron': [60, 5],
};

test('has the 13 Catalan solids', () => {
  assert.deepStrictEqual(GROUPS.Catalan, Object.keys(CATALAN));
});

for (const [name, [count, sides]] of Object.entries(CATALAN)) {
  test(`${name}: ${count} identical faces and a flat start net`, () => {
    const net = startNet(name);
    assert.strictEqual(net.faces.length, count);
    const lengths = f => f.points.map((p, k) => dist(p, f.points[(k + 1) % sides]).toFixed(5)).sort();
    for (const f of net.faces) assert.deepStrictEqual(lengths(f), lengths(net.faces[0]));
    assertValid(net);
  });
}

test('has prisms and antiprisms', () => {
  assert.strictEqual(GROUPS.Prisms.length, 7);
  assert.strictEqual(GROUPS.Antiprisms.length, 7);
  assert.deepStrictEqual(stats('heptagonal prism'),
    { faces: 9, edges: 21, vertices: 14, sides: { 4: 7, 7: 2 } });
  assert.deepStrictEqual(stats('decagonal antiprism'),
    { faces: 22, edges: 40, vertices: 20, sides: { 3: 20, 10: 2 } });
});

for (const name of [...(GROUPS.Prisms || []), ...(GROUPS.Antiprisms || [])]) {
  test(`${name}: flat start net with regular faces`, () => assertValid(startNet(name)));
}

// A repeatable stand-in for Math.random.
function seeded(seed) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

for (const name of ['tetrahedron', 'cube', 'icosahedron', 'disdyakis triacontahedron']) {
  test(`${name}: a random net is valid, different each time, and leaves the old one alone`, () => {
    const net = startNet(name);
    const before = JSON.stringify(net);
    const random = seeded(7);
    const first = randomNet(net, random);
    const second = randomNet(first, random);
    assertValid(first);
    assertValid(second);
    const shape = n => String(n.hinges.map(h => String([...h].sort((a, b) => a - b))).sort());
    assert.notStrictEqual(shape(first), shape(net));
    if (name !== 'tetrahedron') assert.notStrictEqual(shape(second), shape(first));
    assert.strictEqual(JSON.stringify(net), before);
  });
}

test('a face takes along everything hanging from it, except the middle face', () => {
  const net = startNet('cube'); // a cross with one arm two squares long
  const sizes = ids(net).map(i => branch(net, i).length).sort();
  assert.deepStrictEqual(sizes, [0, 1, 1, 1, 1, 2]);
  const middle = ids(net).find(i => !branch(net, i).length);
  assert.deepStrictEqual(dropTargets(net, middle), []);
});

for (const name of Object.keys(SOLIDS)) {
  test(`${name}: moving whole branches keeps a net that still folds up`, () => {
    let net = startNet(name);
    let biggest = 0;
    for (let step = 0; step < 8; step++) {
      const all = ids(net).filter(i => branch(net, i).length > (step % 2 ? 0 : 1))
        .flatMap(i => dropTargets(net, i).map(t => [i, t]));
      if (!all.length) continue;
      const [face, target] = all[(step * 7919) % all.length];
      const moving = branch(net, face);
      const next = moveFace(net, face, target.onto, target.via);
      assertValid(next);
      biggest = Math.max(biggest, moving.length);
      for (const i of ids(net)) {
        if (!moving.includes(i)) {
          assert.deepStrictEqual(next.faces[i], net.faces[i], 'the rest stays put');
        }
      }
      // The branch moves as one rigid piece.
      const spread = n => moving.map(i => dist(n.faces[i].points[0], n.faces[face].points[1]));
      spread(next).forEach((d, k) => assert.ok(Math.abs(d - spread(net)[k]) < 1e-6));
      next.faces[face].points.forEach((p, k) => assert.ok(dist(p, target.points[k]) < 1e-9));
      net = next;
    }
    if (net.faces.length > 5) assert.ok(biggest > 1, 'a branch of several faces moved');
    const corners = new Map();
    folded(net, 1).forEach((face, i) => face.forEach((p, k) => {
      const corner = SOLIDS[name].faces[i].loop[k];
      if (!corners.has(corner)) corners.set(corner, p);
      assert.ok(dist3(p, corners.get(corner)) < 1e-6);
    }));
  });
}

test("Dürer's solid has two triangles and six 72-108-126-126-108 pentagons", () => {
  const name = "Dürer's solid";
  assert.deepStrictEqual(stats(name), { faces: 8, edges: 18, vertices: 12, sides: { 3: 2, 5: 6 } });
  const angles = SOLIDS[name].faces.filter(f => f.loop.length === 5).map(({ shape }) => shape.map((p, i) => {
    const q = shape[(i + 1) % 5], r = shape[(i + 4) % 5];
    const u = [q[0] - p[0], q[1] - p[1]], v = [r[0] - p[0], r[1] - p[1]];
    return Math.round(Math.acos((u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v)) * 180 / Math.PI);
  }));
  for (const a of angles) {
    const start = a.indexOf(72);
    assert.deepStrictEqual([...a.slice(start), ...a.slice(0, start)], [72, 108, 126, 126, 108]);
  }
});
