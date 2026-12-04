// Geodesic grid: vertices of a k-subdivided icosahedron are the cells (12 pentagons, the rest hexagons).
const T = (1 + Math.sqrt(5)) / 2;
const ICO_V = [[-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0], [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T], [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1]];
const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];

export function createGrid(k) {
  const pos = [], index = new Map(), tris = [];
  // Edge points are a·m + b·n (+ c·0): float addition is commutative, so shared edges give bit-identical keys.
  const vertex = (a, b, c, m, n, o) => {
    const x = a[0] * m + b[0] * n + c[0] * o, y = a[1] * m + b[1] * n + c[1] * o, z = a[2] * m + b[2] * n + c[2] * o;
    const key = `${x},${y},${z}`;
    let id = index.get(key);
    if (id === undefined) {
      const l = Math.hypot(x, y, z);
      id = pos.length / 3;
      pos.push(x / l, y / l, z / l);
      index.set(key, id);
    }
    return id;
  };
  for (const [ia, ib, ic] of ICO_F) {
    const a = ICO_V[ia], b = ICO_V[ib], c = ICO_V[ic];
    const v = (i, j) => vertex(a, b, c, k - i - j, i, j);
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k - i; j++) {
        tris.push(v(i, j), v(i + 1, j), v(i, j + 1));
        if (j < k - i - 1) tris.push(v(i + 1, j), v(i + 1, j + 1), v(i, j + 1));
      }
    }
  }
  const count = pos.length / 3;
  const sets = Array.from({ length: count }, () => new Set());
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]];
    sets[a].add(b).add(c); sets[b].add(a).add(c); sets[c].add(a).add(b);
  }
  const nbrStart = new Uint32Array(count + 1);
  for (let i = 0; i < count; i++) nbrStart[i + 1] = nbrStart[i] + sets[i].size;
  const nbrs = new Uint32Array(nbrStart[count]);
  for (let i = 0; i < count; i++) nbrs.set([...sets[i]], nbrStart[i]);
  return { k, count, pos: new Float32Array(pos), tris: new Uint32Array(tris), nbrStart, nbrs };
}

// Greedy walk to the cell whose centre is closest to direction (x, y, z); exact on a convex Delaunay mesh.
export function cellAt(grid, x, y, z, start = 0) {
  const { pos, nbrStart, nbrs } = grid;
  let cur = start, best = pos[3 * cur] * x + pos[3 * cur + 1] * y + pos[3 * cur + 2] * z;
  for (;;) {
    let next = cur;
    for (let j = nbrStart[cur]; j < nbrStart[cur + 1]; j++) {
      const n = nbrs[j], d = pos[3 * n] * x + pos[3 * n + 1] * y + pos[3 * n + 2] * z;
      if (d > best) { best = d; next = n; }
    }
    if (next === cur) return cur;
    cur = next;
  }
}
