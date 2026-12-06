// Decals projected on meshes as drawn: the triangles of the mesh hit that
// face the decal's way are clipped to a box round the hit, so a mark wraps a
// rounded edge, follows a curve and stops where the surface ends, instead of
// a flat card hanging off a corner. All decals share one buffer and one draw
// call (a ring: past max the oldest goes) and one material: an atlas of
// marks, lit and shadowed like the surface under them (the vertex colour's
// alpha fades a mark on facets that turn away from it).
//
// Reusable: no game rules, only three.js. Meshes hit must not move (their
// world-space triangles are cached on first use).
//   const d = Decals.create(scene, material, { max, tris, cols, rows })
//     material: a MeshStandardMaterial (or any) with the atlas; it is set
//     transparent, polygon-offset and vertex-coloured here
//   d.add(mesh, point, normal, size, { rot, tile, depth })   whether it
//     left a mark; tile: atlas cell (row 0 at v = 0), depth: how far off
//     the plane it reaches (default half its size)
const Decals = (() => {
    function create(scene, material, opts = {}) {
        const max = opts.max || 300, tris = opts.tris || 48, cols = opts.cols || 4, rows = opts.rows || 4;
        const per = tris * 3, total = max * per;
        const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), col = new Float32Array(total * 4);
        const geo = new THREE.BufferGeometry();
        const attrs = [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 4]].map(([n, a, k]) => {
            const b = new THREE.BufferAttribute(a, k); b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, b); return b;
        });
        geo.setDrawRange(0, 0);
        material.transparent = true; material.depthWrite = false; material.vertexColors = true;
        material.polygonOffset = true; material.polygonOffsetFactor = -2; material.polygonOffsetUnits = -4;
        const mesh = new THREE.Mesh(geo, material);
        mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 1; mesh.matrixAutoUpdate = false;
        scene.add(mesh);
        let slot = 0, used = 0;

        // World-space triangles of a static mesh: positions and vertex normals.
        const cache = new WeakMap();
        function trianglesOf(m) {
            let c = cache.get(m);
            if (c) return c;
            m.updateWorldMatrix(true, false);
            const g = m.geometry, P = g.attributes.position, Nm = g.attributes.normal, idx = g.index;
            const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld), v = new THREE.Vector3();
            const n = idx ? idx.count : P.count, wp = new Float64Array(n * 3), wn = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) {
                const j = idx ? idx.getX(i) : i;
                v.fromBufferAttribute(P, j).applyMatrix4(m.matrixWorld); wp[i * 3] = v.x; wp[i * 3 + 1] = v.y; wp[i * 3 + 2] = v.z;
                v.fromBufferAttribute(Nm, j).applyMatrix3(nm).normalize(); wn[i * 3] = v.x; wn[i * 3 + 1] = v.y; wn[i * 3 + 2] = v.z;
            }
            cache.set(m, c = { wp, wn, n });
            return c;
        }

        // Sutherland-Hodgman against one plane: keep s * vert[k] <= lim.
        // A vertex: [x, y, z (decal space), nx, ny, nz, fade].
        function clip(poly, k, s, lim) {
            const out = [];
            for (let i = 0; i < poly.length; i++) {
                const a = poly[i], b = poly[(i + 1) % poly.length];
                const da = s * a[k] - lim, db = s * b[k] - lim;
                if (da <= 0) out.push(a);
                if ((da <= 0) !== (db <= 0)) {
                    const t = da / (da - db), v = new Array(7);
                    for (let j = 0; j < 7; j++) v[j] = a[j] + (b[j] - a[j]) * t;
                    out.push(v);
                }
            }
            return out;
        }

        const T = new THREE.Vector3(), B = new THREE.Vector3(), Nn = new THREE.Vector3(), up = new THREE.Vector3();
        function add(m, point, normal, size, o = {}) {
            const c = trianglesOf(m), hs = size / 2, depth = o.depth || hs, reach = Math.hypot(hs, hs, depth);
            Nn.copy(normal).normalize();
            up.set(Math.abs(Nn.y) < 0.9 ? 0 : 1, Math.abs(Nn.y) < 0.9 ? 1 : 0, 0);
            T.crossVectors(up, Nn).normalize(); B.crossVectors(Nn, T);
            const rot = o.rot || 0, cr = Math.cos(rot), sr = Math.sin(rot);
            const tx = T.x * cr + B.x * sr, ty = T.y * cr + B.y * sr, tz = T.z * cr + B.z * sr;
            const bx = B.x * cr - T.x * sr, by = B.y * cr - T.y * sr, bz = B.z * cr - T.z * sr;
            const px = point.x, py = point.y, pz = point.z, nx = Nn.x, ny = Nn.y, nz = Nn.z;
            const tile = o.tile || 0, u0 = (tile % cols) / cols, v0 = Math.floor(tile / cols) / rows;
            const base = slot * per;
            let w = 0;
            const { wp, wn } = c;
            for (let i = 0; i < c.n && w < per; i += 3) {
                // Rough cull on the triangle's bounds.
                let skip = false;
                for (let k = 0; k < 3 && !skip; k++) {
                    const p0 = [px, py, pz][k], a = wp[i * 3 + k], b = wp[i * 3 + 3 + k], d = wp[i * 3 + 6 + k];
                    if (Math.min(a, b, d) > p0 + reach || Math.max(a, b, d) < p0 - reach) skip = true;
                }
                if (skip) continue;
                // Facing the decal's way (its face normal).
                const e1x = wp[i * 3 + 3] - wp[i * 3], e1y = wp[i * 3 + 4] - wp[i * 3 + 1], e1z = wp[i * 3 + 5] - wp[i * 3 + 2];
                const e2x = wp[i * 3 + 6] - wp[i * 3], e2y = wp[i * 3 + 7] - wp[i * 3 + 1], e2z = wp[i * 3 + 8] - wp[i * 3 + 2];
                let fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
                const fl = Math.hypot(fx, fy, fz);
                if (fl < 1e-12) continue;
                const facing = (fx * nx + fy * ny + fz * nz) / fl;
                if (facing < 0.2) continue;
                const fade = Math.min(1, (facing - 0.2) / 0.3);
                let poly = [];
                for (let k = 0; k < 3; k++) {
                    const j = (i + k) * 3, dx = wp[j] - px, dy = wp[j + 1] - py, dz = wp[j + 2] - pz;
                    poly.push([dx * tx + dy * ty + dz * tz, dx * bx + dy * by + dz * bz, dx * nx + dy * ny + dz * nz, wn[j], wn[j + 1], wn[j + 2], fade]);
                }
                poly = clip(poly, 0, 1, hs); if (poly.length < 3) continue;
                poly = clip(poly, 0, -1, hs); if (poly.length < 3) continue;
                poly = clip(poly, 1, 1, hs); if (poly.length < 3) continue;
                poly = clip(poly, 1, -1, hs); if (poly.length < 3) continue;
                poly = clip(poly, 2, 1, depth); if (poly.length < 3) continue;
                poly = clip(poly, 2, -1, depth); if (poly.length < 3) continue;
                for (let k = 1; k + 1 < poly.length && w < per; k++) {
                    for (const v of [poly[0], poly[k], poly[k + 1]]) {
                        const q = base + w++, x = v[0], y = v[1], z = v[2];
                        pos[q * 3] = px + tx * x + bx * y + nx * z; pos[q * 3 + 1] = py + ty * x + by * y + ny * z; pos[q * 3 + 2] = pz + tz * x + bz * y + nz * z;
                        const l = Math.hypot(v[3], v[4], v[5]) || 1;
                        nor[q * 3] = v[3] / l; nor[q * 3 + 1] = v[4] / l; nor[q * 3 + 2] = v[5] / l;
                        uv[q * 2] = u0 + (x / size + 0.5) / cols; uv[q * 2 + 1] = v0 + (y / size + 0.5) / rows;
                        col[q * 4] = col[q * 4 + 1] = col[q * 4 + 2] = 1; col[q * 4 + 3] = v[6];
                    }
                }
            }
            if (!w) return false;
            // What is left of the slot from an older decal collapses.
            pos.fill(0, (base + w) * 3, (base + per) * 3);
            for (const a of attrs) { a.addUpdateRange(base * a.itemSize, per * a.itemSize); a.needsUpdate = true; }
            slot = (slot + 1) % max; used = Math.min(max, used + 1);
            geo.setDrawRange(0, used * per);
            return true;
        }
        function clear() { slot = 0; used = 0; geo.setDrawRange(0, 0); }
        return { add, clear, mesh };
    }
    return { create };
})();
