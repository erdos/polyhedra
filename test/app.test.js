const test = require('node:test');
const assert = require('node:assert');
const { SOLIDS, startNet, randomNet, moveFace, dropTargets, isLeaf } = require('../fold.js');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// app.js is a browser script, so run the page's scripts with a stand-in for the
// page that accepts anything.
function loadApp() {
  const anything = new Proxy(function () {}, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => 0
      : key === Symbol.iterator ? Array.prototype[Symbol.iterator].bind([]) : anything),
    set: () => true,
    apply: () => anything,
    construct: () => anything,
  });
  const page = vm.createContext({
    document: anything, window: anything, history: anything, Option: anything,
    cancelAnimationFrame: anything, location: { hash: '' }, btoa, atob,
  });
  for (const file of ['johnson.js', 'fold.js', 'app.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), page, { filename: file });
  }
  return page;
}

const app = loadApp();
const { encodeNet, netSvg, dragSpin, spinner, projectPoint } = app;
const NO_SPIN = vm.runInContext('NO_SPIN', app);
const SCALE = vm.runInContext('SCALE', app);
// Copied, so that its arrays compare equal to ones made here.
const decodeNet = text => JSON.parse(JSON.stringify(app.decodeNet(text)));

function seeded(seed) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

// Same layout, wherever it sits on the page.
function assertSameNet(a, b) {
  assert.strictEqual(a.solid, b.solid);
  const hinges = n => n.hinges.map(h => String([...h].sort((x, y) => x - y))).sort();
  assert.deepStrictEqual(hinges(a), hinges(b));
  const shift = [0, 1].map(k => b.faces[0].points[0][k] - a.faces[0].points[0][k]);
  a.faces.forEach((face, i) => {
    face.points.forEach((p, j) => [0, 1].forEach(k =>
      assert.ok(Math.abs(p[k] + shift[k] - b.faces[i].points[j][k]) < 1e-3, `face ${i} moved`)));
    assert.ok(Math.abs(Math.sin((face.turn - b.faces[i].turn) / 2)) < 1e-4, `face ${i} turned`);
  });
}

test('an untouched net is just the name of the solid', () => {
  assert.strictEqual(encodeNet(startNet('cube')), 'cube');
  assert.strictEqual(encodeNet(startNet('truncated cube')), 'truncated-cube');
  assertSameNet(decodeNet('truncated-cube'), startNet('truncated cube'));
});

test('every solid survives a round trip through a short, URL-safe string', () => {
  const random = seeded(11);
  for (const name of Object.keys(SOLIDS)) {
    const net = randomNet(startNet(name), random);
    const text = encodeNet(net);
    assert.match(text, /^[A-Za-z0-9._\/-]{1,80}$/, name);
    assertSameNet(decodeNet(text), net);
  }
});

test('a decoded net can be moved on', () => {
  const net = decodeNet(encodeNet(randomNet(startNet('dodecahedron'), seeded(3))));
  const leaf = net.faces.findIndex((_, i) => isLeaf(net, i));
  assert.ok(moveFace(net, leaf, dropTargets(net, leaf)[0].onto));
});

test('links made earlier keep working', () => {
  // Fails if the numbering of faces changes, which would break shared links.
  const net = startNet('cube');
  const leaf = net.faces.findIndex((_, i) => isLeaf(net, i));
  const moved = moveFace(net, leaf, dropTargets(net, leaf)[0].onto);
  assertSameNet(decodeNet(encodeNet(moved)), moved);
  assert.strictEqual(encodeNet(moved), 'cube/XQA/0');
  assertSameNet(decodeNet('cube/XQA/0'), moved);
});

test('rejects text that is not a net', () => {
  const [name, hinges] = encodeNet(randomNet(startNet('cube'), seeded(5))).split('/');
  for (const bad of ['', 'nonsense', 'constructor', `${name}/`, `${name}/!!!/0`,
    `${name}/AA/0`, `${name}/__8/0`, `${name}/${hinges}/abc`, `${name}/${hinges}`,
    `${name}/${hinges}/0/extra`, `${name}/${hinges}AAAA/0`]) {
    assert.strictEqual(decodeNet(bad), null, JSON.stringify(bad));
  }
});

test('draws every face and its number in a standalone SVG', () => {
  const svg = netSvg(startNet('dodecahedron'));
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<\/svg>\s*$/);
  assert.strictEqual(svg.match(/<polygon /g).length, 12);
  assert.deepStrictEqual([...svg.matchAll(/>(\d+)<\/text>/g)].map(m => Number(m[1])),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.doesNotMatch(svg, /class=|NaN|undefined/); // no reliance on the page's styles
});

test('the view box holds the whole net', () => {
  const svg = netSvg(startNet('snub cube'));
  const [left, top, width, height] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  const points = [...svg.matchAll(/points="([^"]+)"/g)]
    .flatMap(m => m[1].split(' ').map(p => p.split(',').map(Number)));
  assert.ok(points.every(([x, y]) => x > left && x < left + width && y > top && y < top + height));
});

test('plain style draws only the edges, for printing', () => {
  const svg = netSvg(startNet('cube'), { plain: true });
  assert.strictEqual(svg.match(/<polygon [^>]*fill="none"/g).length, 6);
  assert.doesNotMatch(svg, /<text|hsl/);
});

// Screen axes: x right, y down, z away from the viewer.
const FRONT = [0, 0, -1];
const close = (a, b) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 1e-9), `${a} != ${b}`);
const QUARTER = Math.PI / 2 / 0.01; // pixels of drag for a quarter turn

test('without dragging nothing turns', () => {
  close(spinner(NO_SPIN)([1, 2, 3]), [1, 2, 3]);
  close(spinner(dragSpin(NO_SPIN, 0, 0))([1, 2, 3]), [1, 2, 3]);
});

test('the front of the solid follows the pointer', () => {
  close(spinner(dragSpin(NO_SPIN, QUARTER, 0))(FRONT), [1, 0, 0]);
  close(spinner(dragSpin(NO_SPIN, 0, QUARTER))(FRONT), [0, 1, 0]);
});

test('drags add up, each about the screen axes', () => {
  const spin = dragSpin(dragSpin(NO_SPIN, QUARTER, 0), 0, QUARTER);
  close(spinner(spin)(FRONT), [1, 0, 0]); // already at the side, so a vertical drag leaves it there
});

test('a fraction of a spin turns only part of the way', () => {
  const half = Math.SQRT1_2;
  close(spinner(dragSpin(NO_SPIN, QUARTER, 0), 0.5)(FRONT), [half, 0, -half]);
  close(spinner(dragSpin(NO_SPIN, QUARTER, 0), 0)(FRONT), FRONT);
});

test('projection is orthographic when flat and perspective when folded', () => {
  const middle = [1, 2, 3];
  const radius = 2;
  const near = [2, 4, 2];
  const far = [2, 4, 4];

  const flatNear = projectPoint(near, middle, radius, 0);
  const flatFar = projectPoint(far, middle, radius, 0);
  assert.strictEqual(flatNear.x, 2 * SCALE);
  assert.strictEqual(flatNear.y, 4 * SCALE);
  assert.strictEqual(flatFar.x, flatNear.x);
  assert.strictEqual(flatFar.y, flatNear.y);

  const foldedNear = projectPoint(near, middle, radius, 1);
  const foldedFar = projectPoint(far, middle, radius, 1);
  assert.ok(foldedNear.x > flatNear.x);
  assert.ok(foldedNear.y > flatNear.y);
  assert.ok(foldedFar.x < flatFar.x);
  assert.ok(foldedFar.y < flatFar.y);
});
