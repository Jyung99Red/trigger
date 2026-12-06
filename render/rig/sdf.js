// Signed distance fields turned into meshes: smooth organic shapes (a body,
// hands, a face, cloth and gear fitted over them) blended from primitives,
// built at load time like the textures.
//
// Reusable: no game rules and no three.js (runs in Node too).
//   A shape is a list of nodes, applied in order to a running distance:
//     leaf  { f(x, y, z), c: [x, y, z], r, op, k, tag, mat, soft }
//     group { kids: [nodes], op, k, offset, shell, disp, dispAmp, tag, mat, soft, fan }
//   op: 'add' (union; smooth over k metres), 'sub' (carve; smooth over k)
//   or 'and' (intersect: clip to it). c, r: a sphere bounding the solid,
//   used to skip far nodes. A group blends its kids first, then grows the
//   result (offset) and hollows it (shell: a skin twice that thick, on
//   both sides of the grown surface) and adds
//   disp(x, y, z) (at most dispAmp); tag / mat / soft pass down to leaves
//   that have none (skin weights and materials). With fan (a node), each
//   kid is blended with fan alone (over the kid's k) and the results joined
//   hard (or over `join`): fingers out of a palm, not into each other.
//   Primitives: sphere, cone (a capsule with two radii), ellipsoid, box,
//   prism (an extruded rounded polygon, optionally bent), plane, slab.
//   frame(origin, y, zHint) gives primitives a local frame; group(kids, o)
//   (o.bound { c, r } overrides the bound worked out from the kids).
//   eval(nodes, x, y, z) the distance; leaves(nodes, x, y, z, fn) calls
//   fn(leaf, distance, tag, mat, soft, surfaceDistance) for every leaf
//   that adds (surfaceDistance through its groups' offsets and shells);
//   extent(nodes, pad) a box [min, max] round the shape.
//   mesh(nodes, { res, min, max, coarse }) polygonises the shape (surface
//   nets, vertices projected onto the surface, normals from the gradient):
//   { position, normal, index, vcount, tcount, lists, vlist } where
//   lists[vlist[v]] is the pruned shape near vertex v (for leaves()).
//   noise3(x, y, z) smooth value noise in -1..1.
const Sdf = (() => {
    const sqrt = Math.sqrt, abs = Math.abs, min = Math.min, max = Math.max;

    function smin(a, b, k) { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; }
    function smax(a, b, k) { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * 0.25; }

    // ---- frames ----
    // A local frame: origin and three unit axes (world). Points map in with
    // local(), directions with dir().
    const IDENT = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    // From an origin, a main axis (y) and a hint for z: z is made square to y.
    function frame(o, y, zHint) {
        y = norm(y);
        let z = zHint ? [...zHint] : (abs(y[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
        const k = dot(z, y); z = norm([z[0] - y[0] * k, z[1] - y[1] * k, z[2] - y[2] * k]);
        return { o: [...o], x: cross(y, z), y, z };
    }
    // A point given in a frame's local coordinates, in world space.
    function toWorld(F, p) {
        return [F.o[0] + F.x[0] * p[0] + F.y[0] * p[1] + F.z[0] * p[2],
            F.o[1] + F.x[1] * p[0] + F.y[1] * p[1] + F.z[1] * p[2],
            F.o[2] + F.x[2] * p[0] + F.y[2] * p[1] + F.z[2] * p[2]];
    }
    function toWorldDir(F, d) {
        return [F.x[0] * d[0] + F.y[0] * d[1] + F.z[0] * d[2], F.x[1] * d[0] + F.y[1] * d[1] + F.z[1] * d[2], F.x[2] * d[0] + F.y[2] * d[1] + F.z[2] * d[2]];
    }

    // ---- primitives (world space; o: { op, k, tag, mat, soft }) ----
    const leaf = (f, c, r, o = {}) => ({ f, c, r, op: o.op || 'add', k: o.k || 0, tag: o.tag, mat: o.mat, soft: o.soft });

    function sphere(c, r, o) {
        const [cx, cy, cz] = c;
        return leaf((x, y, z) => { const a = x - cx, b = y - cy, e = z - cz; return sqrt(a * a + b * b + e * e) - r; }, c, r, o);
    }
    // A capsule from a (radius ra) to b (radius rb): exact round cone (iq).
    function cone(a, b, ra, rb = ra, o) {
        const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
        const l2 = bx * bx + by * by + bz * bz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
        const [ax, ay, az] = a, sr = Math.sign(rr) * rr * rr;
        const f = (x, y, z) => {
            const px = x - ax, py = y - ay, pz = z - az;
            const t = px * bx + py * by + pz * bz, u = t - l2;
            const qx = px * l2 - bx * t, qy = py * l2 - by * t, qz = pz * l2 - bz * t;
            const x2 = qx * qx + qy * qy + qz * qz, y2 = t * t * l2, z2 = u * u * l2, k = sr * x2;
            if (Math.sign(u) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - rb;
            if (Math.sign(t) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - ra;
            return (sqrt(x2 * a2 * il2) + t * rr) * il2 - ra;
        };
        return leaf(f, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], sqrt(l2) / 2 + max(ra, rb), o);
    }
    // An ellipsoid (radii along the frame's axes; F: a frame, or a centre).
    function ellipsoid(F, r, o) {
        if (Array.isArray(F)) F = { ...IDENT, o: F };
        const [ox, oy, oz] = F.o, [Xx, Xy, Xz] = F.x, [Yx, Yy, Yz] = F.y, [Zx, Zy, Zz] = F.z;
        const ix = 1 / r[0], iy = 1 / r[1], iz = 1 / r[2], ix2 = ix * ix, iy2 = iy * iy, iz2 = iz * iz, rmin = min(r[0], r[1], r[2]);
        const f = (x, y, z) => {
            const px = x - ox, py = y - oy, pz = z - oz;
            const lx = px * Xx + py * Xy + pz * Xz, ly = px * Yx + py * Yy + pz * Yz, lz = px * Zx + py * Zy + pz * Zz;
            const ax = lx * ix, ay = ly * iy, az = lz * iz, bx = lx * ix2, by = ly * iy2, bz = lz * iz2;
            const k0 = sqrt(ax * ax + ay * ay + az * az), k1 = sqrt(bx * bx + by * by + bz * bz);
            return k1 > 1e-12 ? k0 * (k0 - 1) / k1 : -rmin;
        };
        return leaf(f, F.o, max(r[0], r[1], r[2]), o);
    }
    // A box with rounded edges (half sizes along the frame's axes). bend
    // curves it about the local y axis: z shifts by bend * x^2.
    function box(F, half, round = 0, o = {}) {
        if (Array.isArray(F)) F = { ...IDENT, o: F };
        const [ox, oy, oz] = F.o, [X, Y, Z] = [F.x, F.y, F.z];
        const hx = half[0] - round, hy = half[1] - round, hz = half[2] - round, bend = o.bend || 0;
        const f = (x, y, z) => {
            const px = x - ox, py = y - oy, pz = z - oz;
            const lx = px * X[0] + py * X[1] + pz * X[2], ly = px * Y[0] + py * Y[1] + pz * Y[2];
            let lz = px * Z[0] + py * Z[1] + pz * Z[2];
            if (bend) lz -= bend * lx * lx;
            const qx = abs(lx) - hx, qy = abs(ly) - hy, qz = abs(lz) - hz;
            const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0, mz = qz > 0 ? qz : 0;
            return sqrt(mx * mx + my * my + mz * mz) + min(max(qx, qy, qz), 0) - round;
        };
        return leaf(f, F.o, Math.hypot(...half) + abs(bend) * half[0] * half[0], o);
    }
    // A polygon ([x, y] points, local x / y) extruded half-depth h along local
    // z, its edges rounded by `round`; bend as for box.
    function prism(F, pts, h, round = 0, o = {}) {
        const n = pts.length, vx = new Float64Array(n), vy = new Float64Array(n);
        let rad = 0;
        for (let i = 0; i < n; i++) { vx[i] = pts[i][0]; vy[i] = pts[i][1]; rad = max(rad, Math.hypot(vx[i], vy[i])); }
        const [ox, oy, oz] = F.o, [X, Y, Z] = [F.x, F.y, F.z], bend = o.bend || 0;
        const f = (x, y, z) => {
            const px = x - ox, py = y - oy, pz = z - oz;
            const u = px * X[0] + py * X[1] + pz * X[2], v = px * Y[0] + py * Y[1] + pz * Y[2];
            let w = px * Z[0] + py * Z[1] + pz * Z[2];
            if (bend) w -= bend * u * u;
            const u0 = u - vx[0], v0 = v - vy[0];
            let d = u0 * u0 + v0 * v0, s = 1;
            for (let i = 0, j = n - 1; i < n; j = i, i++) {
                const ex = vx[j] - vx[i], ey = vy[j] - vy[i], wx = u - vx[i], wy = v - vy[i];
                const t = max(0, min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
                const bx = wx - ex * t, by = wy - ey * t;
                d = min(d, bx * bx + by * by);
                const c1 = v >= vy[i], c2 = v < vy[j], c3 = ex * wy > ey * wx;
                if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
            }
            const d2 = s * sqrt(d) + round, dz = abs(w) - h + round;
            const m2 = d2 > 0 ? d2 : 0, mz = dz > 0 ? dz : 0;
            return min(max(d2, dz), 0) + sqrt(m2 * m2 + mz * mz) - round;
        };
        return leaf(f, F.o, rad + h + abs(bend) * rad * rad, o);
    }
    // Half-space below a plane (normal n through point p): for op 'and'.
    function plane(p, n, o = {}) {
        n = norm(n); const k = dot(n, p);
        return leaf((x, y, z) => x * n[0] + y * n[1] + z * n[2] - k, p, Infinity, { op: 'and', ...o });
    }
    // The space between two parallel planes (normal n, from a to b along it).
    function slab(n, a, b, o = {}) {
        n = norm(n); const m = (a + b) / 2, h = (b - a) / 2;
        return leaf((x, y, z) => abs(x * n[0] + y * n[1] + z * n[2] - m) - h, [0, 0, 0], Infinity, { op: 'and', ...o });
    }

    // A group: its kids blended first (see the header).
    function group(kids, o = {}) {
        const g = { kids, op: o.op || 'add', k: o.k || 0, offset: o.offset || 0, shell: o.shell || 0, disp: o.disp || null, dispAmp: o.dispAmp || 0,
            tag: o.tag, mat: o.mat, soft: o.soft, fan: o.fan || null, join: o.join || 0 };
        bound(g);
        // A tighter bound given by the caller (a band cut from a big shape).
        if (o.bound) { g.c = o.bound.c; g.r = o.bound.r; g.fixed = true; }
        return g;
    }
    function bound(g) {
        let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], any = false;
        for (const n of g.fan ? [g.fan, ...g.kids] : g.kids) {
            if (n.op !== 'add' || !isFinite(n.r)) continue;
            any = true;
            for (let a = 0; a < 3; a++) { lo[a] = min(lo[a], n.c[a] - n.r - n.k); hi[a] = max(hi[a], n.c[a] + n.r + n.k); }
        }
        if (!any) { g.c = [0, 0, 0]; g.r = Infinity; return; }
        g.c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
        g.r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + max(g.offset, 0) + g.dispAmp + g.shell;
    }

    // ---- evaluation ----
    function evalList(nodes, x, y, z) {
        let d = 1e9;
        for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i], s = n.f ? n.f(x, y, z) : evalGroup(n, x, y, z);
            if (n.op === 'add') d = n.k > 0 ? smin(d, s, n.k) : min(d, s);
            else if (n.op === 'sub') d = n.k > 0 ? smax(d, -s, n.k) : max(d, -s);
            else d = n.k > 0 ? smax(d, s, n.k) : max(d, s);
        }
        return d;
    }
    function evalGroup(g, x, y, z) {
        let d;
        if (g.fan) {
            // Each kid blended with the base on its own, then all joined:
            // fingers grow out of a palm without growing into each other.
            const b = g.fan.f ? g.fan.f(x, y, z) : evalGroup(g.fan, x, y, z);
            d = 1e9;
            for (let i = 0; i < g.kids.length; i++) {
                const n = g.kids[i], s = n.f ? n.f(x, y, z) : evalGroup(n, x, y, z);
                const r = n.k > 0 ? smin(b, s, n.k) : min(b, s);
                d = g.join > 0 ? smin(d, r, g.join) : min(d, r);
            }
        } else d = evalList(g.kids, x, y, z);
        d -= g.offset;
        if (g.shell) d = abs(d) - g.shell;
        if (g.disp) d += g.disp(x, y, z);
        return d;
    }

    const FAR = { f: () => 1e9, c: [0, 0, 0], r: 0, op: 'add', k: 0 };
    // The nodes that matter within `reach` of a point (a block's centre).
    function prune(nodes, cx, cy, cz, reach) {
        const out = [];
        for (const n of nodes) {
            if (n.op !== 'and' && isFinite(n.r)) {
                const ax = cx - n.c[0], ay = cy - n.c[1], az = cz - n.c[2], dc = sqrt(ax * ax + ay * ay + az * az);
                if (dc - n.r - n.k > reach) continue;
            }
            if (n.kids) {
                const r2 = reach + max(0, n.offset) + n.dispAmp + n.shell;
                const kids = prune(n.kids, cx, cy, cz, r2);
                if (n.fan) {
                    const base = prune([n.fan], cx, cy, cz, r2)[0];
                    // A far base still keeps the kids apart (min, not blended).
                    if (!base) { if (kids.length) out.push({ ...n, fan: FAR, kids }); continue; }
                    // With no kid near, the base alone (blended with itself: unchanged).
                    out.push({ ...n, fan: base, kids: kids.length ? kids : [{ ...base, k: 0 }] });
                    continue;
                }
                if (!kids.some(k => k.op === 'add') && n.op !== 'and') continue;
                out.push({ ...n, kids });
            } else out.push(n);
        }
        return out;
    }

    // Every leaf that adds to the shape, with its own distance (groups'
    // offsets and blends left out) and its inherited tag / mat / soft.
    // fn also gets the leaf's distance through its groups' offsets and
    // shells (to the surface it makes; for picking a material).
    function leaves(nodes, x, y, z, fn, tag, mat, soft, path = []) {
        for (const n of nodes) {
            if (n.op !== 'add') continue;
            const t = n.tag !== undefined ? n.tag : tag, m = n.mat !== undefined ? n.mat : mat, s = n.soft !== undefined ? n.soft : soft;
            if (n.kids) {
                const p = n.offset || n.shell ? [n, ...path] : path;
                if (n.fan) leaves([n.fan], x, y, z, fn, t, m, s, p);
                leaves(n.kids, x, y, z, fn, t, m, s, p);
            } else {
                const d = n.f(x, y, z);
                let e = d;
                for (const g of path) { e -= g.offset; if (g.shell) e = abs(e) - g.shell; }
                fn(n, d, t, m, s, e);
            }
        }
    }

    // An axis-aligned box round a shape: [min, max], from the leaves'
    // spheres grown by the groups above them (a group's own bound if given).
    function extent(nodes, pad = 0) {
        const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
        const walk = (ns, grow) => {
            for (const n of ns) {
                if (n.op !== 'add' || !isFinite(n.r)) continue;
                if (n.kids && !n.fixed) {
                    const g = grow + max(n.offset, 0) + n.dispAmp + n.shell;
                    if (n.fan) walk([n.fan], g);
                    walk(n.kids, g);
                    continue;
                }
                for (let a = 0; a < 3; a++) { lo[a] = min(lo[a], n.c[a] - n.r - n.k - grow - pad); hi[a] = max(hi[a], n.c[a] + n.r + n.k + grow + pad); }
            }
        };
        walk(nodes, 0);
        return [lo, hi];
    }

    // ---- noise ----
    function hash3(i, j, k) {
        let h = (i * 374761393 + j * 668265263 + k * 1440662683) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967295 * 2 - 1;
    }
    function noise3(x, y, z) {
        const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
        const fx = x - i, fy = y - j, fz = z - k;
        const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
        const l = (a, b, t) => a + (b - a) * t;
        return l(l(l(hash3(i, j, k), hash3(i + 1, j, k), u), l(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), u), v),
            l(l(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), u), l(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), u), v), w);
    }

    // ---- meshing (surface nets) ----
    function mesh(nodes, o) {
        const h = o.res, cf = o.coarse || 4, H = h * cf;
        const lo = o.min, hi = o.max;
        const CX = Math.ceil((hi[0] - lo[0]) / H), CY = Math.ceil((hi[1] - lo[1]) / H), CZ = Math.ceil((hi[2] - lo[2]) / H);
        const NX = CX * cf, NY = CY * cf, NZ = CZ * cf;           // fine cells
        const SX = NX + 1, SY = NY + 1, SZ = NZ + 1;              // fine samples
        const sIdx = (i, j, k) => (k * SY + j) * SX + i;
        // 1. Coarse samples.
        const cSX = CX + 1, cSY = CY + 1, cSZ = CZ + 1, D0 = new Float32Array(cSX * cSY * cSZ);
        for (let k = 0; k < cSZ; k++) for (let j = 0; j < cSY; j++) for (let i = 0; i < cSX; i++)
            D0[(k * cSY + j) * cSX + i] = evalList(nodes, lo[0] + i * H, lo[1] + j * H, lo[2] + k * H);
        // 2. Blocks near the surface, with the nodes that matter there; in
        // each, samples at half the block's step, then full resolution only
        // in the half-size cells near the surface.
        const lip = o.lipschitz || 1.15, near = H * 1.7320508 * lip, nearMid = h * 2 * 1.7320508 * lip;
        const reach = H * 0.8660254 + near + h * 2;
        const lists = [], checks = [];
        const D = new Float32Array(SX * SY * SZ).fill(NaN);
        const sample = (list, I, J, K) => {
            const s = sIdx(I, J, K);
            if (D[s] !== D[s]) D[s] = evalList(list, lo[0] + I * h, lo[1] + J * h, lo[2] + K * h);
            return D[s];
        };
        const hm = cf / 2;
        for (let k = 0; k < CZ; k++) for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) {
            // The surface can cross a cell only if every corner is within
            // the cell's diagonal of it.
            let mx = 0, neg = false, pos = false;
            for (let c = 0; c < 8; c++) {
                const v = D0[((k + (c >> 2)) * cSY + j + (c >> 1 & 1)) * cSX + i + (c & 1)];
                mx = max(mx, abs(v)); if (v < 0) neg = true; else pos = true;
            }
            if (mx > near && !(neg && pos)) continue;
            const list = prune(nodes, lo[0] + (i + 0.5) * H, lo[1] + (j + 0.5) * H, lo[2] + (k + 0.5) * H, reach);
            const bl = lists.length; lists.push(list);
            const I0 = i * cf, J0 = j * cf, K0 = k * cf;
            for (let c = 0; c <= cf; c += 2) for (let b = 0; b <= cf; b += 2) for (let a = 0; a <= cf; a += 2) sample(list, I0 + a, J0 + b, K0 + c);
            for (let mc = 0; mc < hm; mc++) for (let mb = 0; mb < hm; mb++) for (let ma = 0; ma < hm; ma++) {
                const I1 = I0 + ma * 2, J1 = J0 + mb * 2, K1 = K0 + mc * 2;
                let m2 = 0, n2 = false, p2 = false;
                for (let c = 0; c < 8; c++) {
                    const v = D[sIdx(I1 + (c & 1) * 2, J1 + (c >> 1 & 1) * 2, K1 + (c >> 2) * 2)];
                    m2 = max(m2, abs(v)); if (v < 0) n2 = true; else p2 = true;
                }
                if (m2 > nearMid && !(n2 && p2)) continue;
                for (let c = 0; c <= 2; c++) for (let b = 0; b <= 2; b++) for (let a = 0; a <= 2; a++) sample(list, I1 + a, J1 + b, K1 + c);
                for (let c = 0; c < 2; c++) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) checks.push(I1 + a, J1 + b, K1 + c, bl);
            }
        }
        // 3. A vertex in each fine cell the surface crosses.
        const cell = new Int32Array(NX * NY * NZ).fill(-1), cIdx = (i, j, k) => (k * NY + j) * NX + i;
        const P = [], N = [], VL = [], VC = [];
        const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
        const cv = new Float64Array(8), g = [0, 0, 0];
        // Gradient and value from four samples on a tetrahedron (iq).
        let gv = 0;
        const grad = (list, x, y, z, e) => {
            const a = evalList(list, x + e, y - e, z - e), b = evalList(list, x - e, y - e, z + e);
            const c = evalList(list, x - e, y + e, z - e), d = evalList(list, x + e, y + e, z + e);
            g[0] = a - b - c + d; g[1] = -a - b + c + d; g[2] = -a + b - c + d; gv = (a + b + c + d) * 0.25;
        };
        for (let q = 0; q < checks.length; q += 4) {
            const I = checks[q], J = checks[q + 1], K = checks[q + 2], bl = checks[q + 3];
            let mask = 0;
            for (let c = 0; c < 8; c++) { cv[c] = D[sIdx(I + (c & 1), J + (c >> 1 & 1), K + (c >> 2))]; if (cv[c] < 0) mask |= 1 << c; }
            if (mask === 0 || mask === 255) continue;
            let sx = 0, sy = 0, sz = 0, n = 0;
            for (const [a, b] of EDGES) {
                if ((cv[a] < 0) === (cv[b] < 0)) continue;
                const t = cv[a] / (cv[a] - cv[b]);
                sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
                n++;
            }
            let x = lo[0] + (I + sx / n) * h, y = lo[1] + (J + sy / n) * h, z = lo[2] + (K + sz / n) * h;
            const list = lists[bl], e = h * 0.2;
            // Onto the surface (Newton steps), kept near the cell.
            for (let it = 0; it < (o.steps ?? 1); it++) {
                grad(list, x, y, z, e);
                const gg = g[0] * g[0] + g[1] * g[1] + g[2] * g[2];
                if (gg < 1e-12) break;
                // g is 4e times the gradient.
                const s = gv * 4 * e / gg;
                x -= g[0] * s; y -= g[1] * s; z -= g[2] * s;
                const x0 = lo[0] + (I - 0.5) * h, y0 = lo[1] + (J - 0.5) * h, z0 = lo[2] + (K - 0.5) * h;
                x = min(max(x, x0), x0 + 2 * h); y = min(max(y, y0), y0 + 2 * h); z = min(max(z, z0), z0 + 2 * h);
            }
            grad(list, x, y, z, e);
            const gl = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1;
            cell[cIdx(I, J, K)] = P.length / 3;
            P.push(x, y, z); N.push(g[0] / gl, g[1] / gl, g[2] / gl); VL.push(bl); VC.push(I, J, K);
        }
        // 4. A quad across each sample edge the surface crosses: every such
        // edge starts at the low corner of a cell that has a vertex.
        const T = [];
        const quad = (a, b, c, d, flip) => {
            if (a < 0 || b < 0 || c < 0 || d < 0) return;
            if (flip) { const t = b; b = d; d = t; }
            // Split along the shorter diagonal.
            const ax = P[a * 3] - P[c * 3], ay = P[a * 3 + 1] - P[c * 3 + 1], az = P[a * 3 + 2] - P[c * 3 + 2];
            const bx = P[b * 3] - P[d * 3], by = P[b * 3 + 1] - P[d * 3 + 1], bz = P[b * 3 + 2] - P[d * 3 + 2];
            if (ax * ax + ay * ay + az * az <= bx * bx + by * by + bz * bz) T.push(a, b, c, a, c, d); else T.push(a, b, d, b, c, d);
        };
        for (let q = 0; q < VC.length; q += 3) {
            const I = VC[q], J = VC[q + 1], K = VC[q + 2], v0 = D[sIdx(I, J, K)], in0 = v0 < 0;
            if (J > 0 && K > 0) {
                const v1 = D[sIdx(I + 1, J, K)];
                if (in0 !== (v1 < 0)) quad(cell[cIdx(I, J - 1, K - 1)], cell[cIdx(I, J, K - 1)], cell[cIdx(I, J, K)], cell[cIdx(I, J - 1, K)], !in0);
            }
            if (I > 0 && K > 0) {
                const v1 = D[sIdx(I, J + 1, K)];
                if (in0 !== (v1 < 0)) quad(cell[cIdx(I - 1, J, K - 1)], cell[cIdx(I - 1, J, K)], cell[cIdx(I, J, K)], cell[cIdx(I, J, K - 1)], !in0);
            }
            if (I > 0 && J > 0) {
                const v1 = D[sIdx(I, J, K + 1)];
                if (in0 !== (v1 < 0)) quad(cell[cIdx(I - 1, J - 1, K)], cell[cIdx(I, J - 1, K)], cell[cIdx(I, J, K)], cell[cIdx(I - 1, J, K)], !in0);
            }
        }
        return { position: new Float32Array(P), normal: new Float32Array(N), index: new Uint32Array(T), vcount: P.length / 3, tcount: T.length / 3, lists, vlist: new Int32Array(VL) };
    }

    return { smin, smax, frame, toWorld, toWorldDir, norm, cross, dot, sphere, cone, ellipsoid, box, prism, plane, slab, group, bound,
        eval: evalList, prune, leaves, extent, noise3, mesh };
})();
if (typeof module !== 'undefined') module.exports = Sdf;
