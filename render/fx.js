// Bullet effects in the world: what a hit throws (dust, sprays, chips,
// splinters, sparks, a hot point; recipes per surface in
// gameConfig.graphics.fx.impacts), bullet holes and scuffs (decals on the
// surface as drawn), muzzle smoke, and tracers.
//
// Dust and smoke are lit by one light level that follows the indoor range
// (setEnv) and drift with the wind outdoors; sparks and flashes burn above
// white for the bloom, and stay at least a pixel or two wide far off.
//
// Sparks (bits of jacket and steel torn off hot) fly by how the bullet
// came in: square on, they splash out flat along the surface, every way
// round; the more it glances, the more they go on the bullet's way in a
// narrowing fan, lower and faster, like a ricochet. A hit is placed on the surface as drawn: the
// bullet's line is cast against the meshes it can mark (rounded edges, the
// berm's curve), and a bullet that only clipped a rounded corner leaves no
// hole.
const Fx = (() => {
    const TILE = Particles.TILE;
    // Decal atlas: 4 x 4 tiles, a row per kind.
    const DECAL_TILES = { concrete: [0, 1, 2, 3], wood: [4, 5, 6, 7], dirt: [8, 9, 10, 11], paint: [12, 13, 14, 15] };

    const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    // Each kind of mark, painted at (u, v) in -1..1 across its tile: r its
    // radius, rr the radius against an uneven outline, g1 / g2 coarse and
    // fine noise, f noise in fibres along u. Colours sRGB; h: height.
    const PAINT = {
        // A dark hole in a crater chipped out of the concrete (shadowed in
        // the bowl, rough with aggregate), its broken rim catching the light,
        // cracks running out, and a halo of powdered concrete.
        concrete(px, u, v, r, rr, a, g1, g2, f, P) {
            const edge = 0.4 + 0.18 * (g1 - 0.5);
            if (rr < 0.11 + 0.04 * g1) { px.r = px.g = px.b = 0.04; px.h = -1; }
            else if (rr < edge) {
                const k = (rr - 0.11) / (edge - 0.11), c = 0.3 + 0.3 * k + 0.14 * g2 - (g2 > 0.68 ? 0.12 : 0) + 0.22 * smooth(0.75, 1, k);
                px.r = c * 1.02; px.g = c; px.b = c * 0.96; px.h = -0.9 * (1 - k * k) + 0.25 * g2;
            } else {
                px.r = 0.84; px.g = 0.83; px.b = 0.8; px.h = 0.05;
                px.a = 0.4 * smooth(0.95, edge, rr) * (0.35 + g1);
            }
            for (const c of P.cracks) {
                let da = Math.abs(((a + 0.22 * Math.sin(r * 13 + c.ph) - c.a) % 6.2832 + 9.4248) % 6.2832 - 3.1416);
                if (r < c.len && rr > 0.12 && da * r < 0.016 * (1.2 - r / c.len)) {
                    px.r *= 0.35; px.g *= 0.35; px.b *= 0.35; px.h -= 0.35; px.a = Math.max(px.a, 0.8 * (1 - r / c.len) + 0.2);
                }
            }
        },
        // Wood torn round the hole along its grain (u): pale fresh fibres, a
        // ragged edge sticking out along the grain, a dark ring.
        wood(px, u, v, r, rr, a, g1, g2, f) {
            const re = rr * Math.hypot(u / 1.7, v) / Math.max(r, 1e-4), edge = 0.4 + 0.3 * (f - 0.5) + 0.1 * (g1 - 0.5);
            if (re < 0.16 + 0.03 * g1) { px.r = 0.06; px.g = 0.04; px.b = 0.025; px.h = -1; }
            else if (re < edge) {
                const k = 0.78 + 0.32 * (f - 0.5);
                px.r = 0.8 * k; px.g = 0.63 * k; px.b = 0.42 * k; px.h = -0.4 * (1 - (re - 0.16) / (edge - 0.16)) + 0.35 * f;
            } else { px.r = 0.2; px.g = 0.14; px.b = 0.08; px.h = 0; px.a = 0.22 * smooth(0.75, edge, re); }
        },
        // Dirt kicked out: a dark hole in a lumpy patch of turned, damp soil
        // with a raised rim, clods and a little dust thrown round it.
        dirt(px, u, v, r, rr, a, g1, g2) {
            const edge = 0.5 + 0.18 * (g1 - 0.5);
            if (rr < 0.1 + 0.03 * g1) { px.r = 0.07; px.g = 0.055; px.b = 0.04; px.h = -1; }
            else if (rr < edge) {
                const k = 0.75 + 0.5 * g2;
                px.r = 0.26 * k; px.g = 0.2 * k; px.b = 0.14 * k; px.a = 0.92;
                px.h = 0.5 * (g2 - 0.5) - 0.4 * smooth(0.45, 0.1, rr) + 0.35 * smooth(edge - 0.15, edge, rr);
            } else if (g2 > 0.64 && rr < 0.95) { px.r = 0.21; px.g = 0.16; px.b = 0.11; px.a = 0.85 * smooth(0.95, 0.7, rr); px.h = 0.4; }
            else { px.r = 0.46; px.g = 0.39; px.b = 0.31; px.a = 0.14 * smooth(1, 0.5, rr); }
            px.rough = 1;
        },
        // Painted block: the hole, a shadowed crater of grey block where the
        // paint flew off, the paint's broken edge standing out bright round
        // it, a faint grey smudge.
        paint(px, u, v, r, rr, a, g1, g2) {
            const crater = 0.32 + 0.08 * g1, edge = 0.46 + 0.16 * (g1 - 0.5);
            if (rr < 0.13 + 0.03 * g1) { px.r = px.g = px.b = 0.05; px.h = -1; }
            else if (rr < crater) {
                const k = (rr - 0.13) / (crater - 0.13), c = (0.26 + 0.3 * k) * (0.85 + 0.3 * g2);
                px.r = c; px.g = c; px.b = c * 0.97; px.h = -0.8 * (1 - k);
            }
            else if (rr < edge) { px.r = 0.93; px.g = 0.92; px.b = 0.9; px.h = 0.35; px.a = 0.95; }
            else { px.r = 0.32; px.g = 0.32; px.b = 0.31; px.h = 0; px.a = 0.18 * smooth(0.85, edge, rr); }
        }
    };
    const KINDS = ['concrete', 'wood', 'dirt', 'paint'];
    function decalAtlas() {
        const S = 512, R = Procgen.rng(9173);
        const n1 = Procgen.fbm(S, { period: 32, octaves: 4, seed: 41 }), n2 = Procgen.fbm(S, { period: 128, octaves: 3, seed: 43 });
        const nf = Procgen.fbm(S, { period: 4, periodY: 128, octaves: 3, seed: 47 });
        Procgen.contrast(n1, 1.6); Procgen.contrast(n2, 1.6); Procgen.contrast(nf, 1.6);
        const tiles = [];
        for (let t = 0; t < 16; t++) {
            const cracks = [];
            for (let i = 0, n = 3 + Math.floor(R() * 3); i < n; i++) cracks.push({ a: R() * 6.2832 - 3.1416, len: 0.5 + R() * 0.4, ph: R() * 6.28 });
            tiles.push({ ph: [R() * 6.28, R() * 6.28, R() * 6.28], cracks, paint: PAINT[KINDS[t >> 2]] });
        }
        return Procgen.surface(S, (x, y, i, px) => {
            const P = tiles[(y >> 7) * 4 + (x >> 7)];
            const u = ((x & 127) + 0.5) / 64 - 1, v = ((y & 127) + 0.5) / 64 - 1, r = Math.hypot(u, v), a = Math.atan2(v, u);
            const lobe = 1 + 0.16 * Math.sin(3 * a + P.ph[0]) + 0.1 * Math.sin(5 * a + P.ph[1]) + 0.06 * Math.sin(11 * a + P.ph[2]);
            px.rough = 0.95;
            P.paint(px, u, v, r, r / lobe, a, n1[i], n2[i], nf[i], P);
            px.a *= smooth(1, 0.9, r);
        }, { normal: 6 });
    }

    // opts: fx (gameConfig.graphics.fx), sparkHdr / tracerHdr (how far above
    // white sparks and tracers burn), surfaces (the meshes bullets can mark).
    function create(scene, opts = {}) {
        const F = opts.fx, surfaces = opts.surfaces || [];
        const dust = Particles.create(scene, { max: 1400, gain: F.light.outdoor });
        const sparks = Particles.create(scene, { max: 700, additive: true, gain: opts.sparkHdr || 1, minPx: F.sparkPx });
        const at = decalAtlas();
        const decals = Decals.create(scene, new THREE.MeshStandardMaterial({ map: at.map, normalMap: at.normalMap, roughnessMap: at.roughnessMap, roughness: 1 }),
            { max: F.decals.max, tris: 48 });
        const ray = new THREE.Raycaster();
        const tmpC = new THREE.Color(), coolC = new THREE.Color(), T = new THREE.Vector3(), Bt = new THREE.Vector3(), P = new THREE.Vector3(), Nn = new THREE.Vector3(), D = new THREE.Vector3(), O = new THREE.Vector3(), OUT = new THREE.Vector3(), V = new THREE.Vector3(), B = new THREE.Vector3();
        const rand = (lo, hi) => lo + Math.random() * (hi - lo);
        const span = (x, k = 1) => Array.isArray(x) ? [x[0] * k, x[1] * k] : [x * k, x * k];
        const count = n => Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);

        // A surface's recipe: by look, else mat; `base` fills in what it leaves out.
        const recipes = {};
        function resolve(key) {
            const r = F.impacts[key];
            if (!r.base) return r;
            const b = resolve(r.base), out = {};
            for (const k of new Set([...Object.keys(b), ...Object.keys(r)])) if (k !== 'base') out[k] = r[k] && b[k] ? { ...b[k], ...r[k] } : r[k] || b[k];
            return out;
        }
        function recipe(look, mat) {
            const key = look && F.impacts[look] ? look : F.impacts[mat] ? mat : 'concrete';
            return recipes[key] || (recipes[key] = resolve(key));
        }

        // A direction out of the surface: about OUT, spread wide by `spread`, never into it.
        function outDir(out, n, spread) {
            D.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).multiplyScalar(spread * 1.4).add(out);
            const into = D.dot(n);
            if (into < 0.15) D.addScaledVector(n, 0.15 - into);
            return D.normalize();
        }

        // A spark's way off a surface (normal n) hit by a bullet going v:
        // `lift` degrees up off the surface, at an angle round it from the
        // bullet's way on along it, every way round when square on, within
        // a fan `fan` degrees either side when grazing. Sets D; returns its
        // speed factor (faster on the bullet's way, the more it glances).
        function sparkDir(n, v, E) {
            const vn = v.dot(n), cosI = Math.min(1, Math.abs(vn)), graze = 1 - cosI, D2R = Math.PI / 180;
            T.copy(v).addScaledVector(n, -vn);
            if (T.lengthSq() < 1e-6) { const up = Math.abs(n.y) < 0.9; T.set(up ? 0 : 1, up ? 1 : 0, 0); T.addScaledVector(n, -T.dot(n)); }
            T.normalize(); Bt.crossVectors(n, T);
            const fan = E.fan === undefined ? 30 : E.fan, half = (fan + (180 - fan) * cosI * cosI) * D2R;
            // Bunched toward the bullet's way the more it glances.
            const u = Math.random() * 2 - 1, phi = Math.sign(u) * Math.pow(Math.abs(u), 1 + 2 * graze) * half;
            // A ricochet leaves lower than it came in.
            const lift = E.lift || [5, 40], up = Math.min(lift[1], 90 - Math.acos(cosI) / D2R + lift[0]);
            const th = (lift[0] + Math.random() * Math.max(0, up - lift[0])) * D2R;
            const c = Math.cos(th);
            D.copy(T).multiplyScalar(Math.cos(phi) * c).addScaledVector(Bt, Math.sin(phi) * c).addScaledVector(n, Math.sin(th)).normalize();
            return 1 + (E.glance || 0) * graze * Math.max(0, Math.cos(phi));
        }

        function emit(type, E, p, n, out, k, nk, plane, v) {
            const m = count((E.n || 0) * nk);
            if (!m) return;
            tmpC.setHex(E.color === undefined ? 0xffffff : E.color);
            if (E.cool !== undefined) coolC.setHex(E.cool);
            const sz = span(E.size || 0.02, k), life = span(E.life || 0.5);
            for (let i = 0; i < m; i++) {
                const fast = type === 'spark' ? sparkDir(n, v, E) : 1;
                const d = type === 'spark' ? D : outDir(out, n, E.spread === undefined ? 0.5 : E.spread), sp = E.speed ? rand(E.speed[0], E.speed[1]) * fast : 0;
                const j = 1 + (Math.random() * 2 - 1) * 0.08;
                const o = { x: p.x + n.x * 0.01, y: p.y + n.y * 0.01, z: p.z + n.z * 0.01, vx: d.x * sp, vy: d.y * sp + Math.random() * (E.up || 0), vz: d.z * sp,
                    life: rand(life[0], life[1]), r: tmpC.r * j, g: tmpC.g * j, b: tmpC.b * j, alpha: E.alpha === undefined ? 1 : E.alpha,
                    drag: E.drag || 0, grav: E.g || 0, stretch: E.stretch || 0, rot: Math.random() * 6.2832 };
                switch (type) {
                    case 'puff':
                        Object.assign(o, { size: sz[0], size1: sz[1] * rand(0.75, 1.25), spin: rand(-0.6, 0.6), tile: TILE.PUFF + (i & 3),
                            drift: 1, fadeIn: 0.05, fadeOut: 0.85, plane });
                        dust.spawn(o); break;
                    case 'spray':
                        Object.assign(o, { size: sz[0], size1: sz[1], tile: TILE.DOT, drift: 0.3, fadeOut: 0.7, floor: 0 });
                        dust.spawn(o); break;
                    case 'chunk':
                    case 'splinter': {
                        const s = sz[0] * rand(0.6, 1.4);
                        Object.assign(o, { size: s, size1: s, spin: rand(-15, 15), tile: type === 'chunk' ? TILE.CHUNK + (i & 3) : TILE.SPLINTER + (i & 1),
                            floor: 0.005, bounce: 0.3, fadeOut: 0.25, stretch: 0 });
                        dust.spawn(o); break;
                    }
                    case 'spark': {
                        // Some come off cooler than others; all cool to E.cool as they fly.
                        const h = Math.random() * 0.4, c0 = E.cool === undefined ? tmpC : coolC;
                        Object.assign(o, { size: sz[0] * rand(0.7, 1.3), size1: sz[1] * 0.6, tile: TILE.STREAK,
                            r: tmpC.r + (c0.r - tmpC.r) * h, g: tmpC.g + (c0.g - tmpC.g) * h, b: tmpC.b + (c0.b - tmpC.b) * h, r1: c0.r, g1: c0.g, b1: c0.b,
                            stretch: E.stretch || 0.015, floor: 0.005, bounce: E.bounce === undefined ? 0.35 : E.bounce, fadeOut: 0.5 });
                        sparks.spawn(o); break;
                    }
                    case 'flash':
                        // A hot point where it struck (not a ball of fire).
                        Object.assign(o, { x: p.x + n.x * 0.01, y: p.y + n.y * 0.01, z: p.z + n.z * 0.01, vx: 0, vy: 0, vz: 0,
                            size: sz[0], size1: sz[1], tile: TILE.DOT, fadeOut: 1 });
                        sparks.spawn(o); break;
                }
            }
        }

        // e: an 'impact' event from the simulation (e.quiet: a shotgun pellet;
        // e.exit: where a bullet came out of the far side).
        function impact(e, from) {
            const R = recipe(e.look, e.mat);
            P.set(e.point.x, e.point.y, e.point.z); Nn.set(e.normal.x, e.normal.y, e.normal.z);
            V.set(P.x - from.x, P.y - from.y, P.z - from.z).normalize();
            let mesh = null;
            if (R.decal) {
                // The surface as drawn, along the bullet's line from just before the
                // hit (an exit: back along it from just past).
                if (e.exit) ray.set(O.copy(P).addScaledVector(V, 0.3), B.copy(V).negate());
                else ray.set(O.copy(P).addScaledVector(V, -0.3), V);
                ray.near = 0; ray.far = 0.9;
                const h = ray.intersectObjects(surfaces, false)[0];
                if (h) { P.copy(h.point); Nn.copy(h.face.normal).transformDirection(h.object.matrixWorld); mesh = h.object; }
            }
            const pellet = !!e.quiet, k = Math.min(F.far.max, 1 + e.dist / F.far.grow) * (pellet ? F.pellet : 1), nk = pellet ? 0.5 : 1;
            // Out of the surface: half straight out, half back up the bullet's
            // line (an exit: on along it).
            if (e.exit) OUT.copy(Nn).add(V).normalize(); else OUT.copy(Nn).sub(V).normalize();
            const plane = [Nn.x, Nn.y, Nn.z, Nn.dot(P)];
            for (const type in R) if (type !== 'decal') emit(type, R[type], P, Nn, OUT, k, type === 'spark' && pellet ? F.pelletSparks : nk, plane, V);
            if (R.decal && mesh) {
                const tiles = DECAL_TILES[R.decal.kind] || DECAL_TILES.concrete;
                decals.add(mesh, P, Nn, R.decal.size * (pellet ? 0.55 : 1) * rand(0.85, 1.15), { rot: Math.random() * 6.2832, tile: tiles[Math.floor(Math.random() * tiles.length)] });
            }
        }

        // Smoke out of the muzzle: from `pos` along the bore `dir`, `amount` x graphics.fx.smoke.n puffs.
        function smoke(pos, dir, amount = 1) {
            const S = F.smoke, m = count(S.n * amount);
            tmpC.setHex(S.color);
            for (let i = 0; i < m; i++) {
                const d = 0.04 + i * 0.07 + Math.random() * 0.05, sp = rand(S.speed[0], S.speed[1]);
                dust.spawn({ x: pos.x + dir.x * d, y: pos.y + dir.y * d, z: pos.z + dir.z * d,
                    vx: dir.x * sp + rand(-0.15, 0.15), vy: dir.y * sp + S.rise * rand(0.5, 1.5), vz: dir.z * sp + rand(-0.15, 0.15),
                    life: rand(S.life[0], S.life[1]), size: S.size[0] * rand(0.8, 1.2), size1: S.size[1] * rand(0.7, 1.3), rot: Math.random() * 6.2832, spin: rand(-0.5, 0.5),
                    tile: TILE.WISP + (i & 1), alpha: S.alpha * rand(0.7, 1.3), drag: 2.2, grav: -0.12, drift: 1, fadeIn: 0.12, fadeOut: 0.8,
                    r: tmpC.r, g: tmpC.g, b: tmpC.b });
            }
        }

        // Indoors (0 outside to 1 inside): dust under the lamps, no wind.
        function setEnv(indoor) {
            dust.gain = F.light.outdoor + (F.light.indoor - F.light.outdoor) * indoor;
            dust.wind.fromArray(F.wind).multiplyScalar(1 - indoor);
        }

        // Tracers: a bright streak flying from the muzzle to the hit.
        // Unit box from the head (z = 0) back along +z, turned so -z is the flight.
        const tracerGeo = new THREE.BoxGeometry(1, 1, 1); tracerGeo.translate(0, 0, 0.5);
        const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
        tracerMat.color.multiplyScalar(opts.tracerHdr || 1);
        const tracers = [];
        for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(tracerGeo, tracerMat); m.visible = false; scene.add(m); tracers.push({ m, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0, d: 0 }); }
        let tracerIdx = 0;
        const NZ = new THREE.Vector3(0, 0, -1);

        // A tracer from `from` (near the muzzle) to `to`.
        function tracer(from, to) {
            const t = tracers[tracerIdx++ % tracers.length];
            t.from.copy(from); t.dir.set(to.x - from.x, to.y - from.y, to.z - from.z);
            t.len = t.dir.length(); t.dir.divideScalar(t.len || 1); t.d = 0;
            t.m.visible = true;
            t.m.quaternion.setFromUnitVectors(NZ, t.dir);
        }

        function update(dt) {
            dust.update(dt); sparks.update(dt);
            for (const t of tracers) {
                if (!t.m.visible) continue;
                t.d += 900 * dt;
                const streak = Math.min(6, t.d, t.len);
                if (t.d - streak >= t.len) { t.m.visible = false; continue; }
                const head = Math.min(t.d, t.len);
                t.m.position.copy(t.from).addScaledVector(t.dir, head);
                t.m.scale.set(0.02, 0.02, Math.max(0.01, Math.min(streak, head)));
            }
        }
        return { impact, smoke, tracer, update, setEnv, decals,
            get live() { return { dust: dust.live, sparks: sparks.live }; } };
    }
    return { create };
})();
