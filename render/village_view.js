// The village drawn (gameConfig.village, built into boxes by core/range.js):
// the houses' and walls' boxes merged by surface and by block of the map,
// with UVs in world metres so a wall cut round its windows reads as one
// surface; the props some boxes stand for (by look: cars and their cabins,
// a truck, sandbags, the well, a market stall, crates, telegraph poles with
// wires between them); frames, sills and shutters in the houses' openings
// and doors folded back inside; the orchard's trees; and outside the walls
// hills, woods and the roofs of more houses. Not solid outside the boxes:
// a post or an awning over a box is drawn only. Reads the map, never
// writes it. WorldView.setMap calls build with its group and helpers.
const VillageView = (() => {
    // Looks drawn as props; any other box is drawn as a plain block.
    const PROPS = new Set(['car', 'cab', 'truck', 'sandbags', 'well', 'stall', 'crate', 'pole']);
    // Vertex-coloured finishes (one mesh each).
    const FINISH = {
        paint: { roughness: 0.5, metalness: 0.3 },
        dark: { roughness: 0.85 },
        glass: { roughness: 0.08 },
        cloth: { roughness: 1 },
        frame: { roughness: 0.75 }
    };
    const CAR = [0x7c3026, 0x3d5a73, 0xb3ae9f, 0x56603f, 0x8f7c55];
    const TRIM = [0x3f6f6a, 0x4d6b3a, 0x5b3d2a, 0x3d5670, 0x6e2f28, 0x2f3b33];
    const BLOCK = 16;

    // UVs from world position (metres / tile), by the face's main axis:
    // walls that meet or are cut round a window carry on across.
    function worldUv(geo, tile) {
        const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
        for (let i = 0; i < p.count; i++) {
            const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
            const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
            if (ay >= ax && ay >= az) uv.setXY(i, x / tile, z / tile);
            else if (ax >= az) uv.setXY(i, z / tile, y / tile);
            else uv.setXY(i, x / tile, y / tile);
        }
    }
    const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

    function build(group, world, o) {
        const { mats, surfaces } = o, T = mats.tile, map = world.map, SC = world.cfg.village.scenery;
        const rnd = M.rng(31);
        // Parts by finish (or textured surface) and block of the map, one
        // mesh each, so a ray or a decal only looks through what is near.
        const vc = new Map(), tex = new Map();
        const lot = (all, key, cx, cz) => {
            const k = key + ':' + Math.floor(cx / BLOCK) + ':' + Math.floor(cz / BLOCK);
            if (!all.has(k)) all.set(k, { key, parts: [] });
            return all.get(k).parts;
        };
        // A prop's frame: parts are made about its own origin (length along
        // z, its front toward -z), turned by `turn` and set down at (cx, cz).
        const kit = (cx, cz, turn) => ({
            put(geo, x, y, z) { geo.translate(x, y, z); if (turn) geo.rotateY(turn); geo.translate(cx, 0, cz); return geo; },
            vc(fin, geo, x, y, z, color) { lot(vc, fin, cx, cz).push({ geo: this.put(geo, x, y, z), color }); },
            tex(look, geo, x, y, z) { const g = this.put(geo, x, y, z); lot(tex, look, cx, cz).push(g.index ? g.toNonIndexed() : g); }
        });
        const box = (w, h, d, r = 0.02, tile = 1) => Procgen.roundBox(w, h, d, r, tile, 'z', 1);
        // The way a box's long side runs, its size along and across it, and
        // the turn that brings its front (toward the middle of the map) round.
        const frame = b => {
            const w = b.max[0] - b.min[0], d = b.max[2] - b.min[2], cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
            const alongX = w > d, toward = alongX ? -Math.sign(cx || 1) : -Math.sign(cz || 1);
            const turn = alongX ? (toward < 0 ? Math.PI / 2 : -Math.PI / 2) : (toward < 0 ? 0 : Math.PI);
            return { cx, cz, W: alongX ? d : w, L: alongX ? w : d, H: b.max[1] - b.min[1], y0: b.min[1], turn };
        };

        // ---- blocks: walls, roofs, stairs, the edge ----
        const lots = new Map(), props = [];
        for (const b of map.boxes) {
            if (PROPS.has(b.look)) { props.push(b); continue; }
            const look = mats[b.look] ? b.look : b.mat === 'wood' ? 'wood' : 'concrete';
            const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1], d = b.max[2] - b.min[2];
            const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, cz = (b.min[2] + b.max[2]) / 2;
            // Square edges: a bevel would leave a groove wherever a wall is
            // cut round an opening or meets another.
            const g = Procgen.roundBox(w, h, d, 0, 1, 'z', 1).translate(cx, cy, cz);
            worldUv(g, T[look] || 1);
            const key = look + ':' + Math.floor(cx / BLOCK) + ':' + Math.floor(cz / BLOCK);
            if (!lots.has(key)) lots.set(key, { look, geos: [] });
            lots.get(key).geos.push(g.toNonIndexed());
            g.dispose();
        }
        for (const { look, geos } of lots.values()) {
            const mesh = new THREE.Mesh(Procgen.merge(geos), mats[look] || mats.concrete);
            geos.forEach(g => g.dispose());
            mesh.castShadow = mesh.receiveShadow = true;
            group.add(mesh); surfaces.push(mesh);
        }

        // ---- props ----
        const cars = props.filter(b => b.look === 'car').map(b => ({ b, color: CAR[Math.floor(rnd() * CAR.length)] }));
        const poles = [];
        for (const b of props) {
            const f = frame(b), k = kit(f.cx, f.cz, f.turn), { W, L, H, y0 } = f;
            switch (b.look) {
                case 'car': {
                    const c = cars.find(c => c.b === b).color;
                    k.vc('paint', box(W, H - 0.27, L, 0.12), 0, 0.27 + (H - 0.27) / 2, 0, shade(c, 0.9 + rnd() * 0.2));
                    for (const sx of [-1, 1]) for (const sz of [-1, 1])
                        k.vc('dark', new THREE.CylinderGeometry(0.31, 0.31, 0.2, 16).rotateZ(Math.PI / 2), sx * (W / 2 - 0.13), 0.31, sz * (L / 2 - 0.78), 0x1b1b1b);
                    for (const sz of [-1, 1]) {
                        k.vc('dark', box(W * 0.98, 0.14, 0.1, 0.04), 0, 0.42, sz * (L / 2 - 0.04), 0x2a2a2a);
                        for (const sx of [-1, 1]) k.vc('glass', box(0.2, 0.09, 0.04, 0.015), sx * (W / 2 - 0.24), 0.72, sz * (L / 2 + 0.005), sz < 0 ? 0xd9d3bb : 0x7a1c14);
                    }
                    break;
                }
                case 'cab': {
                    // The car under it gives the colour.
                    const under = cars.find(c => f.cx > c.b.min[0] && f.cx < c.b.max[0] && f.cz > c.b.min[2] && f.cz < c.b.max[2]);
                    const c = under ? under.color : CAR[0];
                    k.vc('glass', box(W - 0.08, H - 0.04, L - 0.08, 0.05), 0, y0 + H / 2 - 0.02, 0, 0x161b20);
                    k.vc('paint', box(W, 0.07, L * 0.84, 0.035), 0, y0 + H - 0.035, 0, shade(c, 0.95));
                    for (const sx of [-1, 1]) for (const sz of [-1, 1])
                        k.vc('paint', box(0.07, H, 0.09, 0.02), sx * (W / 2 - 0.035), y0 + H / 2, sz * (L / 2 - 0.05), shade(c, 0.9));
                    break;
                }
                case 'truck': {
                    // A box van: its cab at the front, the cargo box behind,
                    // the chassis and wheels under it.
                    const cabL = 1.9, body = 0x4f5a45, cargo = 0x8a8470;
                    k.vc('dark', box(W - 0.4, 0.32, L - 0.3, 0.03), 0, 0.72, 0, 0x262626);
                    k.vc('paint', box(W, 1.75, cabL, 0.12), 0, 0.62 + 0.875, -L / 2 + cabL / 2, shade(body, 0.9 + rnd() * 0.2));
                    k.vc('glass', box(W - 0.24, 0.66, 0.05, 0.02), 0, 1.92, -L / 2 - 0.004, 0x161b20);
                    for (const sx of [-1, 1]) k.vc('glass', box(0.05, 0.55, 0.85, 0.02), sx * (W / 2 + 0.004), 1.95, -L / 2 + 0.85, 0x161b20);
                    k.vc('dark', box(W, 0.22, 0.14, 0.04), 0, 0.6, -L / 2 + 0.07, 0x222222);
                    k.vc('paint', box(W, H - 0.95, L - cabL - 0.08, 0.05), 0, 0.95 + (H - 0.95) / 2, -L / 2 + cabL + 0.08 + (L - cabL - 0.08) / 2, shade(cargo, 0.9 + rnd() * 0.2));
                    for (const sx of [-1, 1]) for (const z of [-L / 2 + 1.05, L / 2 - 1.5, L / 2 - 2.5])
                        k.vc('dark', new THREE.CylinderGeometry(0.47, 0.47, 0.3, 18).rotateZ(Math.PI / 2), sx * (W / 2 - 0.2), 0.47, z, 0x1b1b1b);
                    break;
                }
                case 'sandbags': {
                    // Bags in layers, two deep, every other layer half a bag along.
                    const bag = 0.56, rows = Math.max(1, Math.round(H / 0.165)), dh = H / rows, deep = Math.max(1, Math.round(W / 0.4)), dw = W / deep;
                    for (let r = 0; r < rows; r++) for (let j = 0; j < deep; j++) {
                        for (let s = -L / 2 - (r % 2 ? bag / 2 : 0); s < L / 2 - 0.05; s += bag) {
                            const a = Math.max(s, -L / 2), e = Math.min(s + bag, L / 2);
                            if (e - a < 0.12) continue;
                            const g = box((e - a) * 0.97, dh * 1.15, dw * 0.97, Math.min(0.07, dh * 0.5)).rotateY((rnd() - 0.5) * 0.08);
                            k.vc('cloth', g, -W / 2 + dw * (j + 0.5), dh * (r + 0.5), (a + e) / 2, shade(0x8a7b59, 0.82 + rnd() * 0.3));
                        }
                    }
                    break;
                }
                case 'well': {
                    const R = Math.min(W, L) / 2 - 0.02, prof = [[R, 0], [R, H], [R - 0.2, H], [R - 0.2, H * 0.3]].map(([x, y]) => new THREE.Vector2(x, y));
                    k.tex('stone', Procgen.scaleUv(new THREE.LatheGeometry(prof, 24), 2 * Math.PI * R / T.stone, (2 * H) / T.stone), 0, 0, 0);
                    k.vc('glass', new THREE.CircleGeometry(R - 0.2, 24).rotateX(-Math.PI / 2), 0, H * 0.38, 0, 0x1a2024);
                    for (const sx of [-1, 1]) k.tex('wood', box(0.1, 1.4, 0.1, 0.012, T.wood), sx * (R - 0.1), H + 0.7, 0);
                    k.tex('wood', box(2 * R + 0.1, 0.1, 0.1, 0.012, T.wood), 0, H + 1.35, 0);
                    k.vc('dark', new THREE.CylinderGeometry(0.004, 0.004, 0.5, 4), 0, H + 1.05, 0, 0x6b5a40);
                    k.vc('dark', new THREE.CylinderGeometry(0.13, 0.1, 0.22, 12), 0, H + 0.7, 0, 0x4a4c4e);
                    break;
                }
                case 'stall': {
                    // The counter, posts at its corners and a striped awning.
                    k.tex('wood', box(W, H, L, 0.012, T.wood), 0, H / 2, 0);
                    const top = 2.3, stripes = 9;
                    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.tex('wood', box(0.08, top, 0.08, 0.01, T.wood), sx * (W / 2 - 0.04), top / 2, sz * (L / 2 - 0.04));
                    for (let i = 0; i < stripes; i++) {
                        const g = box(W + 0.5, 0.02, (L + 0.3) / stripes + 0.002, 0.005).rotateZ(0.2);
                        k.vc('cloth', g, 0.1, top + 0.04, -(L + 0.3) / 2 + (i + 0.5) * (L + 0.3) / stripes, i % 2 ? 0xd8cdb4 : 0xa8382a);
                    }
                    for (let i = 0; i < 4; i++) k.tex('wood', box(0.4, 0.25, 0.3, 0.01, T.wood), (rnd() - 0.5) * (W - 0.5), H + 0.125, -L / 2 + 0.4 + i * (L - 0.8) / 3);
                    break;
                }
                case 'crate': {
                    k.tex('wood', box(W - 0.04, H - 0.02, L - 0.04, 0.01, T.wood), 0, y0 + H / 2, 0);
                    // Battens on the edges.
                    const bt = 0.06;
                    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.tex('wood', box(bt, H, bt, 0.008, T.wood), sx * (W / 2 - bt / 2), y0 + H / 2, sz * (L / 2 - bt / 2));
                    for (const y of [y0 + bt / 2, y0 + H - bt / 2]) for (const s of [-1, 1]) {
                        k.tex('wood', box(W, bt, bt, 0.008, T.wood), 0, y, s * (L / 2 - bt / 2));
                        k.tex('wood', box(bt, bt, L, 0.008, T.wood), s * (W / 2 - bt / 2), y, 0);
                    }
                    break;
                }
                case 'pole': {
                    // The grain up the pole (the planks' texture runs along u).
                    const shaft = new THREE.CylinderGeometry(0.1, 0.13, H, 10), uv = shaft.attributes.uv;
                    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * H / T.wood, uv.getX(i) * 0.7 / T.wood);
                    k.tex('wood', shaft, 0, H / 2, 0);
                    // The crossarm runs across the line of wires (along x).
                    const arm = kit(f.cx, f.cz, 0);
                    arm.tex('wood', box(1.6, 0.1, 0.1, 0.01, T.wood), 0, H - 0.4, 0);
                    for (const x of [-0.65, 0.2, 0.65]) arm.vc('paint', new THREE.CylinderGeometry(0.035, 0.045, 0.11, 8), x, H - 0.3, 0, 0x7f8a78);
                    poles.push({ x: f.cx, z: f.cz, y: H - 0.25 });
                    break;
                }
            }
        }
        // Wires from pole to pole along the street (sorted by z, spans under 20 m), sagging SC.sag.
        poles.sort((a, b) => a.z - b.z);
        const wire = [];
        for (let i = 1; i < poles.length; i++) {
            const a = poles[i - 1], b = poles[i];
            if (Math.hypot(b.x - a.x, b.z - a.z) > 20) continue;
            for (const dx of [-0.65, 0.2, 0.65]) for (let s = 0; s < 16; s++) {
                for (const t of [s / 16, (s + 1) / 16])
                    wire.push(a.x + dx + (b.x - a.x) * t, a.y + (b.y - a.y) * t - SC.sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t);
            }
        }
        if (wire.length) {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
            group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x161616 })));
        }

        // ---- openings: frames, window sills and shutters, doors folded back inside ----
        const houseTrim = {};
        for (const op of map.openings) {
            const c = houseTrim[op.house] ?? (houseTrim[op.house] = TRIM[Math.floor(rnd() * TRIM.length)]);
            // The opening's frame: x along the wall, z out of it.
            const turn = Math.atan2(op.n[0], op.n[1]), k = kit(op.x, op.z, turn), fw = 0.07, fd = 0.1, hh = op.y1 - op.y0;
            const wood = shade(c, 0.85 + rnd() * 0.25);
            for (const s of [-1, 1]) k.vc('frame', box(fw, hh, fd, 0.01), s * (op.w / 2 - fw / 2), op.y0 + hh / 2, 0, wood);
            k.vc('frame', box(op.w, fw, fd, 0.01), 0, op.y1 - fw / 2, 0, wood);
            // A lintel band over it, outside.
            k.vc('frame', box(op.w + 0.24, 0.12, 0.03, 0.01), 0, op.y1 + 0.07, op.t / 2 + 0.012, 0xb9b1a1);
            if (op.kind === 'window') {
                k.vc('frame', box(op.w, fw, fd, 0.01), 0, op.y0 + fw / 2, 0, wood);
                k.vc('frame', box(op.w + 0.16, 0.05, op.t / 2 + 0.08, 0.012), 0, op.y0 - 0.025, (op.t / 2 + 0.08) / 2, 0xc9c1b0);
                // Shutters open flat on the wall, now and then one gone.
                for (const s of [-1, 1]) {
                    if (rnd() < 0.2) continue;
                    const lw = op.w / 2;
                    for (let j = 0; j < 3; j++)
                        k.vc('frame', box(lw / 3 - 0.006, hh - 0.04, 0.03, 0), s * (op.w / 2 + 0.03 + lw * (j + 0.5) / 3), op.y0 + hh / 2, op.t / 2 + 0.02, shade(c, 0.8 + rnd() * 0.35));
                    for (const y of [op.y0 + 0.2, op.y1 - 0.2]) k.vc('frame', box(lw - 0.04, 0.07, 0.02, 0), s * (op.w / 2 + 0.03 + lw / 2), y, op.t / 2 + 0.045, shade(c, 0.75));
                }
            } else {
                // The door leaf, opened inward flat against the wall on the
                // side with no other opening near.
                // (The frame's x runs along (n.z, -n.x) in the world.)
                const dir = op.wall[0] === 'x' ? -op.n[0] : op.n[1];
                const near = s => map.openings.some(q => q !== op && q.house === op.house && q.wall === op.wall &&
                    Math.abs((op.wall[0] === 'x' ? q.z - op.z : q.x - op.x) - s * dir * op.w) < (op.w + q.w) / 2 + 0.1);
                const side = !near(1) ? 1 : !near(-1) ? -1 : 0;
                if (side) {
                    const lw = op.w - 0.1, ox = side * (op.w / 2 + lw / 2 + 0.02);
                    for (let j = 0; j < 4; j++)
                        k.vc('frame', box(lw / 4 - 0.006, hh - 0.08, 0.04, 0), ox - lw / 2 + lw * (j + 0.5) / 4, (hh - 0.08) / 2 + 0.03, -op.t / 2 - 0.03, shade(c, 0.8 + rnd() * 0.3));
                    for (const y of [0.35, hh / 2, hh - 0.35]) k.vc('frame', box(lw - 0.05, 0.1, 0.025, 0), ox, y, -op.t / 2 - 0.06, shade(c, 0.72));
                }
            }
        }

        // ---- the orchard ----
        const leaves = [];
        for (const t of map.trees) {
            const s = 0.85 + rnd() * 0.3, put = g => g.scale(s, s, s).translate(t.x, 0, t.z);
            leaves.push({ geo: put(new THREE.CylinderGeometry(0.1, 0.16, 2.2, 8).translate(0, 1.1, 0)), color: 0x4a3a2a });
            for (let i = 0; i < 7; i++) {
                const a = i / 7 * 6.283 + rnd(), r = i ? 0.6 + rnd() * 0.4 : 0, g = new THREE.IcosahedronGeometry(0.75 + rnd() * 0.45, 1);
                lumpy(g, rnd);
                leaves.push({ geo: put(g.translate(Math.cos(a) * r, 2.6 + rnd() * 0.7 + (i ? 0 : 0.5), Math.sin(a) * r)), color: shade(0x4d6630, 0.8 + rnd() * 0.35) });
            }
        }
        if (leaves.length) {
            const m = new THREE.Mesh(o.merge(leaves), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
            m.castShadow = m.receiveShadow = true; group.add(m);
            leaves.forEach(p => p.geo.dispose());
        }

        // ---- finishes ----
        const fin = {};
        for (const k in FINISH) fin[k] = new THREE.MeshStandardMaterial({ vertexColors: true, ...FINISH[k] });
        for (const { key, parts } of vc.values()) {
            const m = new THREE.Mesh(o.merge(parts), fin[key]);
            parts.forEach(p => p.geo.dispose());
            m.castShadow = key !== 'glass'; m.receiveShadow = true;
            group.add(m); surfaces.push(m);
        }
        for (const { key, parts } of tex.values()) {
            const m = new THREE.Mesh(Procgen.merge(parts), mats[key]);
            parts.forEach(g => g.dispose());
            m.castShadow = m.receiveShadow = true;
            group.add(m); surfaces.push(m);
        }

        scenery(group, world, o, rnd);
    }

    // Pushes a blob's vertices in and out a little, by direction (so the
    // seams of the geometry stay closed), its normals left pointing out
    // from the middle so it shades round.
    function lumpy(g, rnd) {
        const p = g.attributes.position, n = g.attributes.normal, a = rnd() * 10, v = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i);
            const l = v.length(), x = v.x / l, y = v.y / l, z = v.z / l;
            const k = 1 + 0.12 * Math.sin(x * 5 + a) * Math.cos(z * 4 + a) + 0.08 * Math.sin(y * 7 + a * 2);
            p.setXYZ(i, v.x * k, v.y * k * 0.85, v.z * k);
            n.setXYZ(i, x, y, z);
        }
    }

    // Outside the walls: hills on a ring, conifers, and houses with dark
    // windows (none within 4 m of the walls, none on one another).
    function scenery(group, world, o, rnd) {
        const SC = world.cfg.village.scenery, B = world.cfg.village.bounds, mats = o.mats, T = mats.tile;
        const clear = (x, z, m) => x < B.x[0] - m || x > B.x[1] + m || z < B.z[0] - m || z > B.z[1] + m;
        const ring = ([n, from, to], margin, ok) => {
            const out = [];
            for (let tries = 0; out.length < n && tries < n * 30; tries++) {
                const a = rnd() * 6.2832, r = from + rnd() * (to - from), x = Math.cos(a) * r, z = Math.sin(a) * r;
                if (clear(x, z, margin) && (!ok || ok(x, z, out))) out.push([x, z]);
            }
            return out;
        };
        const hillMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), hills = [o.hillGeo(1.3), o.hillGeo(3.2), o.hillGeo(5.6)];
        ring(SC.hills, 60).forEach(([x, z], i) => {
            const h = new THREE.Mesh(hills[i % 3], hillMat);
            h.position.set(x, -5, z); h.scale.set(45 + rnd() * 55, 12 + rnd() * 22, 45 + rnd() * 55); h.rotation.y = rnd() * 6.28;
            group.add(h);
        });
        const houses = ring(SC.houses, 8, (x, z, out) => out.every(([a, b]) => Math.hypot(a - x, b - z) > 13));
        const lots = {}, dark = [];
        const add = (look, g) => { worldUv(g, T[look]); (lots[look] || (lots[look] = [])).push(g.toNonIndexed()); g.dispose(); };
        const LOOKS = ['plaster', 'ochre', 'white', 'stone'];
        for (const [x, z] of houses) {
            const w = 6 + rnd() * 4, d = 6 + rnd() * 4, h = 3 + rnd() * 3.5, look = LOOKS[Math.floor(rnd() * LOOKS.length)];
            add(look, Procgen.roundBox(w, h, d, 0.02, 1, 'z', 1).translate(x, h / 2, z));
            add('roof', Procgen.roundBox(w + 0.1, 0.25, d + 0.1, 0.02, 1, 'z', 1).translate(x, h + 0.125, z));
            // Windows on each face, one row a floor.
            for (let f = 0; f < 4; f++) {
                const along = f < 2 ? w : d, n = Math.max(1, Math.floor(along / 2.6));
                for (let fl = 0; fl < Math.floor(h / 2.8) + 1 && fl * 2.9 + 2.2 < h; fl++) for (let j = 0; j < n; j++) {
                    const s = -along / 2 + along * (j + 0.5) / n, y = fl * 2.9 + 1.6;
                    const g = f < 2 ? new THREE.BoxGeometry(0.9, 1.1, 0.04).translate(x + s, y, z + (f ? 1 : -1) * (d / 2 + 0.01))
                        : new THREE.BoxGeometry(0.04, 1.1, 0.9).translate(x + (f === 2 ? 1 : -1) * (w / 2 + 0.01), y, z + s);
                    dark.push({ geo: g, color: 0x1d2024 });
                }
            }
        }
        for (const look in lots) {
            const m = new THREE.Mesh(Procgen.merge(lots[look]), mats[look]);
            lots[look].forEach(g => g.dispose());
            m.castShadow = m.receiveShadow = true; group.add(m);
        }
        if (dark.length) {
            group.add(new THREE.Mesh(o.merge(dark), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })));
            dark.forEach(p => p.geo.dispose());
        }
        const trees = ring(SC.trees, 4, (x, z) => houses.every(([a, b]) => Math.hypot(a - x, b - z) > 9)).map(([x, z]) => [x, 0, z, 5 + rnd() * 7]);
        group.add(o.forest(trees, rnd));
    }

    return { build };
})();
