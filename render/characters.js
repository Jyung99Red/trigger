// Soldiers of the two sides, built on the Humanoid rig (render/rig/humanoid.js):
//   west  special forces: multi-terrain combat shirt with a plain torso,
//         trousers with cargo pockets, a plate carrier with magazines up
//         front and a radio, a high-cut helmet with rails and a headset,
//         shooting glasses, a short beard, tan gloves with hard knuckles,
//         tan suede boots, knee pads
//   east  Russian-style infantry: pixelated camouflage, an armour vest with
//         a collar, closed magazine pouches and a groin flap, a round
//         helmet in a camouflage cover with goggles on it, a knit
//         balaclava, olive gloves, black leather boots, knee pads
//   Characters.make(side, { res, pool, wait }) -> Promise { root, rig, side, stats }
//   (res: 1 full detail, 2 half; pool: Humanoid.pool, to build the layers
//   in workers; wait: a promise the work on the page waits for). Characters.layer(side, name) one layer for Humanoid.build,
//   Characters.layerNames(side), Characters.SIDES. Characters.arms(side, o)
//   the first-person arms: sleeves (the uniform cut off near the shoulder)
//   and gloves alone, Characters.ARMS their layers.
// Every piece is shaped from signed-distance primitives laid over the
// anatomy, so it fits the body; cloth is skinned to the bones under it,
// helmet and headgear to the head. Each hand is three meshes: palm (with
// the glove's cuff), the four fingers and the thumb.
const Characters = (() => {
    const S = Sdf;
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const len = a => Math.hypot(a[0], a[1], a[2]);
    const { norm, cross, dot } = S;
    const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const mir = (p, s) => s === 'R' ? [-p[0], p[1], p[2]] : p;
    const SIDES = ['L', 'R'], PRE = Humanoid.PRE;

    // The point where a ray from inside a shape leaves it.
    function probe(nodes, from, dir, max = 0.4) {
        dir = norm(dir);
        let a = 0, b = 0.004;
        while (b < max && S.eval(nodes, ...add(from, mul(dir, b))) < 0) { a = b; b += 0.004; }
        for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (S.eval(nodes, ...add(from, mul(dir, m))) > 0) b = m; else a = m; }
        return add(from, mul(dir, (a + b) / 2));
    }
    function normalAt(nodes, p, e = 0.002) {
        const f = (x, y, z) => S.eval(nodes, x, y, z);
        return norm([f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)]);
    }
    // A frame sitting on a shape where a ray leaves it: z out of the
    // surface, y toward `up`, lifted `lift` off it.
    function onSurface(nodes, from, dir, up, lift = 0) {
        const p = probe(nodes, from, dir), n = normalAt(nodes, p);
        return S.frame(add(p, mul(n, lift)), up, n);
    }

    // Cloth folds: ripples across a segment a -> b (waves along it, wobbling
    // around it), fading in and out at its ends.
    function folds(a, b, amp, waves, seed = 0, ends = 0.25) {
        const ax = sub(b, a), L = len(ax), u = mul(ax, 1 / L);
        const e1 = norm(cross(u, Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), e2 = cross(u, e1);
        return (x, y, z) => {
            const px = x - a[0], py = y - a[1], pz = z - a[2], t = (px * u[0] + py * u[1] + pz * u[2]) / L;
            if (t <= 0 || t >= 1) return 0;
            const w = smooth(0, ends, t) * smooth(1, 1 - ends, t);
            const th = Math.atan2(px * e2[0] + py * e2[1] + pz * e2[2], px * e1[0] + py * e1[1] + pz * e1[2]);
            return amp * w * Math.sin(6.2832 * waves * t + 1.7 * Math.sin(2 * th + seed) + 0.9 * Math.sin(3 * th + seed * 1.7));
        };
    }
    // Loose wrinkles everywhere (cheap crossed waves).
    const wobble = (amp, k, seed) => (x, y, z) =>
        amp * Math.sin(x * k + Math.sin(y * k * 0.7 + seed) * 1.3) * Math.sin(z * k * 1.1 + y * k * 0.4 + seed * 2.1);
    const sum = fs => (x, y, z) => { let d = 0; for (const f of fs) d += f(x, y, z); return d; };
    // Webbing: grooves across a band every inch.
    const webbing = amp => (x, y) => { const ph = y / 0.0254, f = Math.abs(ph - Math.round(ph)) * 0.0254; return amp * smooth(0.0032, 0.0012, f); };

    // ---- the build ----
    // The skeleton and anatomy (the same for both sides, made once).
    let base = null;
    const body = () => {
        if (!base) { const sk = Humanoid.skeleton(); base = { sk, A: Humanoid.anatomy(sk), J: sk.J }; }
        return base;
    };
    const HEAD = { west: ['helmet', 'headset', 'glasses'], east: ['helmet'] };
    // The first-person arms: the sleeves cut |x| this far out (rest, the
    // shoulder joint is at 0.175), and the gloves.
    const SLEEVE_CUT = 0.23, ARMS = ['sleeve_L', 'sleeve_R', 'hand_L', 'hand_R'];
    const same = keys => { const o = {}; for (const k of keys) o[k] = k; return o; };
    // A side's layer names, the slowest first (so workers start on them).
    const layerNames = side => ['uniform', 'vest', 'boots', 'hand_L', 'hand_R', ...HEAD[side], ...(side === 'east' ? ['balaclava'] : []),
        'skin', 'belt', 'kneepad_L', 'kneepad_R'];
    // One layer of a side: { sk, nodes, o } for Humanoid.build (pure, so it
    // also runs in a worker); o.materials maps the layer's material keys to
    // names in materials(side).
    function layer(side, name, q = 1) {
        const W = side === 'west', { sk, A, J } = body();
        const hp = (x, y, z) => add(J.Head, [x, y, z]);
        const bodyNodes = () => [...A.torso, ...A.neck, ...A.arm.L, ...A.arm.R, ...A.leg.L, ...A.leg.R, ...A.foot.L, ...A.foot.R];
        const out = (nodes, o) => ({ sk, nodes, o: { name, ...o } });
        const s = name.slice(-1);
        switch (name) {
            case 'skin': {
                // Head and neck, painted (under the balaclava only the face).
                const clip = W ? null : [hp(-0.075, 0.03, 0.03), hp(0.075, 0.105, 0.14)];
                return out([...A.head, ...A.neck], { res: 0.0021 * q, clip, materials: { skin: 'skin' }, mat: 'skin', weights: { soft: 0.012 }, color: paintSkin(J, W) });
            }
            case 'uniform':
                // Shirt and trousers in one cloth, sleeves and legs blended in.
                return out(uniform(sk, A, W), { res: 0.005 * q, lipschitz: 1.4, materials: { cloth: 'uniform' }, mat: 'cloth', weights: { soft: 0.02 },
                    look: W ? torsoLook : null });
            case 'sleeve_L': case 'sleeve_R': {
                // One sleeve of the uniform alone, for the first-person arms:
                // the same cloth cut off a little out from the shoulder and
                // above the hip (nothing of the torso or the trousers).
                const x = SLEEVE_CUT * (s === 'L' ? 1 : -1);
                const clip = s === 'L' ? [[x, 0.95, -0.3], [1, 1.7, 0.3]] : [[-1, 0.95, -0.3], [x, 1.7, 0.3]];
                return out(uniform(sk, A, W), { res: 0.005 * q, lipschitz: 1.4, clip, materials: { cloth: 'uniform' }, mat: 'cloth', weights: { soft: 0.02 },
                    look: W ? torsoLook : null });
            }
            case 'boots':
                return out(boots(sk, A), { res: 0.0032 * q, materials: { upper: 'boot', sole: 'sole' }, mat: 'upper', weights: { soft: 0.012 } });
            case 'hand_L': case 'hand_R': {
                // Three parts each: palm, fingers, thumb.
                const h = A.hand(s, { thick: 0.0011, extra: gloveExtra(sk, s, W) });
                return out(h.nodes, { res: 0.0017 * q, materials: { glove: 'glove', knuckle: 'knuckle', strap: 'gloveStrap' }, mat: 'glove', weights: { soft: 0.003 },
                    split: (a, b, c) => handPart(a, b, c) + '_' + s });
            }
            case 'balaclava':
                return out(balaclava(A, J, hp), { res: 0.0024 * q, materials: { knit: 'knit' }, mat: 'knit', weights: { soft: 0.012 } });
            case 'vest': {
                // Vest, belt, knee pads: weighted from the body under them.
                const shirt = S.group(A.torso, { offset: 0.009 });
                const v = W ? westVest(A, shirt) : eastVest(A, shirt);
                return out(v.nodes, { res: 0.004 * q, materials: same(v.mats), mat: v.mats[0],
                    weights: { from: bodyNodes(), only: ['Hips', 'Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder'], soft: 0.04 } });
            }
            case 'belt': {
                const b = beltNodes(A, W);
                return out(b.nodes, { res: 0.0035 * q, materials: same(b.mats), mat: b.mats[0], weights: { from: bodyNodes(), only: ['Hips', 'Spine'], soft: 0.04 } });
            }
            case 'kneepad_L': case 'kneepad_R':
                return out(kneePad(sk, A, s), { res: 0.003 * q, materials: { pad: 'pad', strap: 'strap' }, mat: 'pad',
                    weights: { from: bodyNodes(), only: [PRE[s] + 'Leg', PRE[s] + 'UpLeg'], soft: 0.03 } });
        }
        // Headgear, carried by the head.
        const h = (W ? westHead : eastHead)(sk, A, hp).find(e => e[0] === name);
        if (!h) throw new Error('no layer ' + name);
        return out(h[1], { res: (h[3] || 0.0025) * q, materials: same(h[2]), mat: h[2][0], weights: { bone: 'Head' } });
    }

    // A soldier: resolves to { root, rig, side, stats }. Its layers are built
    // by o.pool (Humanoid.pool, loading sdf.js, humanoid.js and this file)
    // when given, else here one by one, yielding to the page between them.
    // o.res: 1 full detail, 2 half (a number, or by layer name with `other`
    // for the rest); o.names: the layers (all a soldier's by default; ARMS
    // for the first-person arms, Characters.arms).
    async function make(side, o = {}) {
        const t0 = performance.now(), names = o.names || layerNames(side);
        const qOf = name => typeof o.res === 'object' ? o.res[name] || o.res.other || 1 : o.res || 1;
        // The layers start in the workers at once; the work on this thread
        // (materials, meshes) waits for o.wait if given (the game's first
        // frame), each side in a task of its own.
        const jobs = o.pool ? names.map(name => o.pool.run('Characters', [side, name, qOf(name)])) : null;
        // (A worker's error is taken up below, not while waiting.)
        if (jobs) for (const j of jobs) j.catch(() => {});
        if (o.wait) { await o.wait; await new Promise(r => setTimeout(r, 0)); }
        const { sk, A, J } = body(), rig = Humanoid.rig(sk), M = materials(side);
        if (!o.names) eyes(rig, A, J);
        const place = (name, L, keys) => {
            const mats = {};
            for (const k in keys) mats[k] = M[keys[k]];
            rig.add(name, L, mats);
        };
        if (jobs) {
            await Promise.all(names.map((name, i) => jobs[i].then(L => place(name, L, L.materials))));
        } else {
            for (const name of names) {
                await new Promise(r => setTimeout(r, 0));
                const { nodes, o: lo } = layer(side, name, qOf(name));
                place(name, Humanoid.build(sk, nodes, lo), lo.materials);
            }
        }
        // Meshes in a fixed order, however the layers came in.
        rig.root.children.sort((a, b) => (names.indexOf(a.userData.layer) + 1 || 99) - (names.indexOf(b.userData.layer) + 1 || 99));
        rig.stats.ms = performance.now() - t0;
        rig.root.name = (o.names ? 'arms_' : 'soldier_') + side;
        return { root: rig.root, rig, side, stats: rig.stats, sk };
    }
    // A side's first-person arms: the sleeves and gloves alone (o as make's,
    // o.res by layer: { sleeve, hand }), on a skeleton of their own.
    const arms = (side, o = {}) => {
        const r = o.res || {};
        return make(side, { ...o, names: ARMS, res: { sleeve_L: r.sleeve, sleeve_R: r.sleeve, hand_L: r.hand, hand_R: r.hand } });
    };
    // Another of a made soldier: its own skeleton, the same meshes.
    function instance(c) {
        const r = Humanoid.rig(c.sk, c.rig);
        r.root.name = c.root.name;
        return r;
    }
    const handPart = (...bones) => {
        const c = { palm: 0, fingers: 0, thumb: 0 };
        for (const b of bones) c[/Thumb/.test(b) ? 'thumb' : /Index|Middle|Ring|Pinky/.test(b) ? 'fingers' : 'palm']++;
        return c.fingers >= 2 ? 'fingers' : c.thumb >= 2 ? 'thumb' : 'palm';
    };
    // The combat shirt's torso is plain, its sleeves printed.
    function torsoLook(si, sw, names) {
        let k = 0;
        for (let i = 0; i < 4; i++) if (/^Spine|^Neck/.test(names[si[i]])) k += sw[i];
        return smooth(0.35, 0.65, k);
    }

    // ---- skin ----
    function paintSkin(J, W) {
        const lin = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map(c => Math.pow(c, 2.2));
        const base = lin(0xc4987c), ruddy = lin(0xb9786a), lip = lin(0xa8776a), hair = lin(0x2c221b), brow = lin(0x2a2019), beard = lin(0x3a2b21);
        const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        return (x, y, z) => {
            const X = x - J.Head[0], Y = y - J.Head[1], Z = z - J.Head[2], ax = Math.abs(X);
            const n = S.noise3(x * 900, y * 900, z * 900) * 0.5 + 0.5, n2 = S.noise3(x * 140, y * 140, z * 140);
            let c = mixc(base, ruddy, smooth(0.03, 0.0, Math.abs(Y - 0.03)) * smooth(0.06, 0.03, Math.abs(ax - 0.045)) * 0.5 + 0.08 * n2);
            // Lips.
            c = mixc(c, lip, smooth(0.003, 0.0, Math.abs(Y + 0.0025) - 0.0095) * smooth(0.024, 0.017, ax) * smooth(0.088, 0.097, Z));
            // Brows.
            c = mixc(c, brow, smooth(0.005, 0.001, Math.abs(Y - 0.081 + (ax - 0.032) * 0.12)) * smooth(0.057, 0.048, ax) * smooth(0.008, 0.014, ax) * smooth(0.06, 0.075, Z) * (0.7 + 0.3 * n));
            // Hair (short, under the helmet) and the beard.
            const scalp = smooth(0.1, 0.12, Y + Math.max(0, Z - 0.03) * 0.8) * (1 - smooth(0.06, 0.09, Z - Math.max(0, Y - 0.1)));
            c = mixc(c, hair, Math.min(1, scalp + smooth(0.07, 0.04, Y) * smooth(0.0, -0.04, Z) * smooth(-0.05, -0.02, Y) * 0.8) * (0.75 + 0.25 * n));
            if (W) {
                const jaw = smooth(0.035, 0.02, Y + Math.max(0, -Z) * 0.6) * smooth(-0.075, -0.05, Y) * smooth(-0.02, 0.01, Z);
                const side = smooth(0.055, 0.065, ax) * smooth(0.075, 0.06, Y) * smooth(-0.025, -0.005, Z) * smooth(0.045, 0.025, Z);
                const stache = smooth(0.006, 0.002, Math.abs(Y - 0.013)) * smooth(0.028, 0.02, ax) * smooth(0.09, 0.1, Z);
                const lips = smooth(0.003, 0.0, Math.abs(Y + 0.0025) - 0.0105) * smooth(0.025, 0.019, ax) * smooth(0.088, 0.095, Z);
                const b = Math.max(jaw, side, stache) * (1 - lips) * (0.55 + 0.45 * n);
                c = mixc(c, beard, Math.min(1, b));
            }
            return c;
        };
    }
    function eyes(rig, A, J) {
        for (const s of SIDES) {
            const E = A.eye[s], g = new THREE.SphereGeometry(E.r, 40, 28);
            // Gaze ahead, a touch inward; iris and pupil painted by angle.
            const gaze = new THREE.Vector3(s === 'L' ? -0.04 : 0.04, -0.03, 1).normalize();
            const pos = g.attributes.position, col = new Float32Array(pos.count * 3), v = new THREE.Vector3();
            const sclera = [0.5, 0.46, 0.42], iris = [0.07, 0.042, 0.022], ring = [0.03, 0.021, 0.016];
            for (let i = 0; i < pos.count; i++) {
                v.fromBufferAttribute(pos, i).normalize();
                const a = Math.acos(Math.min(1, v.dot(gaze))) * E.r, c = a < 0.002 ? [0.01, 0.01, 0.01] : a < 0.0051 ? iris : a < 0.0057 ? ring : sclera;
                col.set(c, i * 3);
            }
            g.setAttribute('color', new THREE.BufferAttribute(col, 3));
            const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 }));
            m.position.fromArray(E.c);
            m.name = 'eye_' + s;
            rig.attach('Head', m);
        }
        void J;
    }

    // ---- cloth ----
    function uniform(sk, A, W) {
        const J = sk.J, parts = [];
        // Torso: shirt and the trousers' seat, a collar round the neck.
        const torso = S.group([
            ...A.torso,
            S.cone([0, 1.4, -0.032], [0, 1.62, -0.03], 0.0655, 0.0595, { op: 'sub', k: 0.006 })
        ], { offset: 0.009, disp: sum([folds([0, 0.97, 0], [0, 1.13, 0], 0.0018, 3.2, 1), wobble(0.0011, 38, 1)]), dispAmp: 0.003 });
        parts.push(torso);
        parts.push(S.group([S.group([S.cone([0, 1.4, -0.034], [0, 1.56, -0.03], 0.0635, 0.0575)], { shell: 0.0026 }), S.slab([0, 1, 0], 1.41, 1.488, { k: 0.003 })],
            { k: 0.006, bound: { c: [0, 1.45, -0.03], r: 0.11 } }));
        for (const s of SIDES) {
            const P = PRE[s], m = p => mir(p, s), dA = sk.F[P + 'ForeArm'].y;
            const sh = J[P + 'Arm'], el = J[P + 'ForeArm'], wr = J[P + 'Hand'];
            const lat = m(norm([0.73, 0.68, 0]));
            const cuff = add(wr, mul(dA, -0.032));
            const sleeveDisp = sum([folds(lerp(sh, el, 0.75), lerp(el, wr, 0.25), 0.0028, 2.5, 2), folds(lerp(el, wr, 0.62), cuff, 0.0024, 2.2, 3),
                folds(lerp(sh, el, 0.1), lerp(sh, el, 0.5), 0.0016, 2, 4), wobble(0.001, 45, 3)]);
            const sleeve = S.group([...A.arm[s]], { offset: 0.011, disp: sleeveDisp, dispAmp: 0.004 });
            const spf = onSurface([sleeve], lerp(sh, el, 0.36), lat, dA, 0.002), sff = onSurface([sleeve], lerp(sh, el, 0.25), lat, dA, 0.006);
            const pocket = S.box(spf, [0.038, 0.05, 0.0055], 0.004, { bend: -7, tag: P + 'Arm' });
            const flap = S.box(sff, [0.041, 0.016, 0.0035], 0.003, { bend: -6.5, tag: P + 'Arm' });
            parts.push(S.group([
                sleeve,
                S.group([pocket, flap], { k: 0.003 }),
                S.plane(cuff, dA, { k: 0.004 })
            ], { k: 0.03 }));
            // Trouser leg: bloused over the boot, a cargo pocket outside.
            const hip = J[P + 'UpLeg'], kn = J[P + 'Leg'], an = J[P + 'Foot'], out = m([1, 0, 0]);
            const legNodes = [...A.leg[s], S.cone(add(an, [0, 0.075, -0.004]), add(an, [0, 0.15, -0.002]), 0.047, 0.043, { tag: P + 'Leg', k: 0.025 })];
            const legDisp = sum([folds(lerp(hip, kn, 0.75), lerp(kn, an, 0.2), 0.003, 2.5, 5), folds(add(an, [0, 0.06, 0]), add(an, [0, 0.18, 0]), 0.0035, 1.5, 6, 0.4),
                folds(lerp(hip, kn, 0.05), lerp(hip, kn, 0.35), 0.002, 2, 7), wobble(0.0012, 33, 5)]);
            const legShape = S.group(legNodes, { offset: 0.014, disp: legDisp, dispAmp: 0.0045 });
            const pf = onSurface([legShape], lerp(hip, kn, 0.52), out, [0, 1, 0], 0.004);
            const pk = S.box(S.frame(pf.o, sub(hip, kn), pf.z), [0.06, 0.08, 0.009], 0.006, { bend: -4, tag: P + 'UpLeg' });
            const pkFlap = S.box(S.frame(add(pf.o, add(mul(norm(sub(hip, kn)), 0.07), mul(pf.z, 0.006))), sub(hip, kn), pf.z), [0.063, 0.022, 0.004], 0.0035, { bend: -4, tag: P + 'UpLeg' });
            parts.push(S.group([legShape, S.group([pk, pkFlap], { k: 0.003 }), S.plane([0, 0.165, 0], [0, -1, 0], { k: 0.004 })], { k: 0.04 }));
        }
        void W;
        return [S.group(parts)];
    }
    function boots(sk, A) {
        const J = sk.J, out = [];
        for (const s of SIDES) {
            const P = PRE[s], an = J[P + 'Foot'], toe = J[P + 'ToeBase'], fx = an[0], m = p => mir(p, s);
            const lace = (x, y, z) => {
                const ux = (x - fx) * (s === 'L' ? 1 : -1);
                if (z < an[2] + 0.015 || y < 0.05 || Math.abs(ux) > 0.022) return 0;
                const a = (y + 0.45 * ux) / 0.016, b = (y - 0.45 * ux) / 0.016;
                const r = Math.min(Math.abs(a - Math.round(a)), Math.abs(b - Math.round(b)));
                return -0.0014 * smooth(0.14, 0.05, r) * smooth(0.022, 0.012, Math.abs(ux));
            };
            const upper = S.group([
                ...A.foot[s],
                S.cone(add(an, [0, 0.01, -0.004]), add(an, [0, 0.13, -0.002]), 0.04, 0.041, { tag: P + 'Leg', k: 0.02 }),
                S.ellipsoid(add(toe, [0, 0.004, 0.045]), [0.041, 0.022, 0.05], { tag: P + 'ToeBase', k: 0.02 }),
                S.plane([0, 0.205, 0], [0, 1, 0], { k: 0.003 })
            ], { offset: 0.012, disp: sum([lace, wobble(0.0007, 60, 9)]), dispAmp: 0.0015, mat: 'upper' });
            const outline = [[-0.034, -0.096], [0.036, -0.096], [0.043, -0.06], [0.046, 0.02], [0.054, 0.09], [0.049, 0.15], [0.032, 0.19], [0.004, 0.207],
                [-0.024, 0.198], [-0.043, 0.152], [-0.048, 0.09], [-0.041, 0.03], [-0.037, -0.03], [-0.039, -0.072]];
            const sf = { o: [fx, 0.017, 0], x: m([1, 0, 0]), y: [0, 0, 1], z: [0, 1, 0] };
            const tread = (x, y, z) => y > 0.006 ? 0 : 0.0018 * smooth(0.25, 0.4, Math.abs(Math.sin(z * 260) * Math.sin(x * 190 + z * 60)));
            const sole = S.group([S.prism(sf, outline, 0.0165, 0.005, { tag: P + 'Foot' }),
                S.box(S.frame(add(an, [0, -0.064, -0.045]), [0, 1, 0], [0, 0, 1]), [0.035, 0.016, 0.03], 0.006, { tag: P + 'Foot', k: 0.004 })],
            { mat: 'sole', disp: tread, dispAmp: 0.002 });
            out.push(S.group([upper, sole], { k: 0.004 }));
        }
        return out;
    }
    // Glove extras per part: hard knuckles and padded finger backs (west), a
    // cuff with a strap at the wrist (both).
    function gloveExtra(sk, s, W) {
        const P = PRE[s], J = sk.J;
        return (part, f, H) => {
            if (part === 'palm') {
                const dA = H.y, wr = H.o, n = [];
                n.push(S.cone(add(wr, mul(dA, -0.052)), add(wr, mul(dA, 0.004)), 0.0335, 0.031, { tag: P + 'ForeArm', k: 0.008 }));
                // The strap: a band round the cuff (the cone's round ends cut off).
                const w0 = dot(wr, dA);
                n.push(S.group([S.group([S.cone(add(wr, mul(dA, -0.04)), add(wr, mul(dA, -0.016)), 0.0344, 0.0337)], { shell: 0.0016 }), S.slab(dA, w0 - 0.04, w0 - 0.016)],
                    { tag: P + 'ForeArm', mat: 'strap' }));
                if (W) {
                    const kf = S.frame(H.at([0.002, 0.086, -0.0175]), H.y, mul(H.z, -1));
                    const hu = H.u;
                    n.push(S.box({ o: kf.o, x: hu, y: kf.y, z: kf.z }, [0.036, 0.012, 0.0042], 0.0032, { bend: -6, tag: P + 'Hand', mat: 'knuckle', k: 0.002 }));
                }
                return n;
            }
            if (part === 'finger' && W) {
                const a = J[P + 'Hand' + f + '1'], b = J[P + 'Hand' + f + '2'];
                const F = S.frame(add(lerp(a, b, 0.5), mul(H.z, -0.0085)), sub(b, a), mul(H.z, -1));
                return [S.ellipsoid(F, [0.0085, 0.014, 0.0035], { tag: P + 'Hand' + f + '1', mat: 'knuckle', k: 0.002 })];
            }
            return [];
        };
    }

    // ---- headgear ----
    // The helmet's lower edge, metres above the Head joint, by the angle
    // round from the front (radians).
    function rim(table) {
        return phi => {
            const a = Math.abs(phi);
            for (let i = 1; i < table.length; i++) if (a <= table[i][0]) {
                const [a0, y0] = table[i - 1], [a1, y1] = table[i], t = (a - a0) / (a1 - a0), u = t * t * (3 - 2 * t);
                return y0 + (y1 - y0) * u;
            }
            return table[table.length - 1][1];
        };
    }
    function helmetShell(hp, c, radii, thick, table, o = {}) {
        const cut = rim(table), H0 = hp(0, 0, 0);
        const cutLeaf = { f: (x, y, z) => cut(Math.atan2(x - c[0], z - c[2])) - (y - H0[1]), c, r: Infinity, op: 'and', k: 0.004 };
        return S.group([S.group([S.ellipsoid(c, radii)], { offset: -thick / 2, shell: thick / 2 }), cutLeaf], { mat: o.mat, disp: o.disp, dispAmp: o.dispAmp || 0, bound: { c, r: Math.max(...radii) + 0.01 } });
    }
    function westHead(sk, A, hp) {
        const c = hp(0, 0.104, -0.014), radii = [0.103, 0.123, 0.125];
        const shell = helmetShell(hp, c, radii, 0.0075, [[0, 0.11], [0.7, 0.107], [1.15, 0.097], [1.6, 0.094], [1.95, 0.083], [2.35, 0.055], [3.15, 0.045]], { mat: 'helmet' });
        const ell = [S.ellipsoid(c, radii)];
        const parts = [shell];
        // Rails along each side, a shroud for night vision in front, a strobe
        // and patches of hook-and-loop on top and at the back.
        for (const s of SIDES) {
            const x = s === 'L' ? 1 : -1;
            const rf = onSurface(ell, c, [x, 0.08, 0.02], [0, 1, 0], 0.003);
            parts.push(S.box({ o: rf.o, x: norm(cross(rf.y, rf.z)), y: rf.y, z: rf.z }, [0.062, 0.0105, 0.0042], 0.0025, { bend: -3.8, mat: 'rail', k: 0.002 }));
        }
        const sf = onSurface(ell, c, [0, 0.32, 1], [0, 1, 0], 0.004);
        parts.push(S.box(sf, [0.024, 0.017, 0.006], 0.003, { bend: -4, mat: 'rail', k: 0.002 }));
        parts.push(S.box(S.frame(add(sf.o, add(mul(sf.y, -0.02), mul(sf.z, 0.001))), sf.y, sf.z), [0.011, 0.007, 0.005], 0.002, { mat: 'rail', k: 0.002 }));
        for (const [dir, half] of [[[0, 1, 0.05], [0.05, 0.065]], [[0, 0.35, -1], [0.045, 0.03]]]) {
            const pf = onSurface(ell, c, dir, [0, 0, 1], 0);
            parts.push(S.group([S.group([S.ellipsoid(c, radii)], { offset: 0.0012, shell: 0.0012 }),
                S.box(S.frame(pf.o, pf.y, pf.z), [half[0], half[1], 0.03], 0.012, { op: 'and', k: 0.001 })], { mat: 'velcro', k: 0.001, bound: { c: pf.o, r: 0.09 } }));
        }
        const bf = onSurface(ell, c, [0, 0.55, -1], [0, 1, 0], 0.006);
        parts.push(S.box(S.frame(add(bf.o, mul(bf.y, -0.04)), bf.y, bf.z), [0.014, 0.02, 0.008], 0.004, { mat: 'rail' }));
        // Headset: cups over the ears on arms up to the rails, a boom mic.
        const set = [];
        for (const s of SIDES) {
            const x = s === 'L' ? 1 : -1;
            set.push(S.cone(hp(0.088 * x, 0.056, -0.014), hp(0.114 * x, 0.056, -0.014), 0.036, 0.031, { mat: 'cup', k: 0.004 }));
            set.push(S.cone(hp(0.081 * x, 0.056, -0.014), hp(0.09 * x, 0.056, -0.014), 0.034, 0.034, { mat: 'cushion', k: 0.002 }));
            set.push(S.box(S.frame(hp(0.106 * x, 0.098, -0.012), [0, 1, 0], [x, 0, 0]), [0.008, 0.022, 0.004], 0.002, { mat: 'cup', k: 0.003 }));
        }
        set.push(S.cone(hp(0.1, 0.034, 0.012), hp(0.07, 0.008, 0.075), 0.0026, 0.0024, { mat: 'cup', k: 0.003 }),
            S.cone(hp(0.07, 0.008, 0.075), hp(0.028, -0.002, 0.103), 0.0024, 0.0022, { mat: 'cup', k: 0.003 }),
            S.ellipsoid(hp(0.022, -0.002, 0.106), [0.011, 0.008, 0.008], { mat: 'foam', k: 0.002 }));
        // Glasses: a wrap-around lens and arms back under the cups.
        const lensRegion = S.prism({ o: hp(0, 0, 0.06), x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
            [[-0.071, 0.079], [0.071, 0.079], [0.07, 0.059], [0.058, 0.044], [0.024, 0.043], [0.01, 0.05], [-0.01, 0.05], [-0.024, 0.043], [-0.058, 0.044], [-0.07, 0.059]], 0.06, 0.004, { op: 'and', k: 0.0015 });
        const lens = S.group([S.group([S.ellipsoid(hp(0, 0.062, 0.022), [0.088, 0.08, 0.082])], { shell: 0.0012 }), lensRegion], { mat: 'lens', bound: { c: hp(0, 0.062, 0.08), r: 0.1 } });
        const frame = [];
        for (const s of SIDES) {
            const x = s === 'L' ? 1 : -1;
            frame.push(S.cone(hp(0.07 * x, 0.072, 0.06), hp(0.079 * x, 0.068, 0.02), 0.0022, 0.0019, { mat: 'frame' }),
                S.cone(hp(0.079 * x, 0.068, 0.02), hp(0.083 * x, 0.066, -0.02), 0.0019, 0.0017, { mat: 'frame' }));
        }
        frame.push(S.cone(hp(-0.07, 0.079, 0.064), hp(0.07, 0.079, 0.064), 0.0018, 0.0018, { mat: 'frame' }));
        void sk; void A;
        return [
            ['helmet', parts, ['helmet', 'rail', 'velcro'], 0.0024],
            ['headset', set, ['cup', 'cushion', 'foam'], 0.002],
            ['glasses', [lens, ...frame], ['lens', 'frame'], 0.0013]
        ];
    }
    function eastHead(sk, A, hp) {
        const c = hp(0, 0.1, -0.012), radii = [0.108, 0.127, 0.13];
        const cover = (x, y, z) => S.noise3(x * 70, y * 70, z * 70) * 0.0012 + S.noise3(x * 25 + 3, y * 25, z * 25) * 0.0016;
        const shell = helmetShell(hp, c, radii, 0.0085, [[0, 0.104], [0.8, 0.1], [1.3, 0.062], [1.6, 0.05], [2.2, 0.042], [3.15, 0.036]], { mat: 'cover', disp: cover, dispAmp: 0.003 });
        const ell = [S.ellipsoid(c, radii)];
        const band = (y0, y1, mat, off) => S.group([S.group([S.ellipsoid(c, radii)], { offset: off, shell: 0.0018 }), S.slab([0, 1, 0], y0, y1, { k: 0.0015 })],
            { mat, bound: { c, r: Math.max(...radii) + 0.02 } });
        const parts = [shell, band(hp(0, 0.112, 0)[1], hp(0, 0.124, 0)[1], 'band', 0.0016)];
        // Goggles strapped round the cover above the brim.
        const gf = onSurface(ell, c, [0, 0.42, 1], [0, 1, 0], 0.012);
        const gx = norm(cross(gf.y, gf.z));
        const gFrame = { o: gf.o, x: gx, y: gf.y, z: gf.z };
        const go = [[-0.082, 0.024], [0.082, 0.024], [0.088, -0.006], [0.07, -0.026], [0.02, -0.026], [0.009, -0.018], [-0.009, -0.018], [-0.02, -0.026], [-0.07, -0.026], [-0.088, -0.006]];
        parts.push(S.prism(gFrame, go, 0.011, 0.007, { bend: -3.2, mat: 'goggle', k: 0.004 }));
        parts.push(S.prism({ ...gFrame, o: add(gf.o, mul(gf.z, 0.008)) }, go.map(p => [p[0] * 0.9, p[1] * 0.78 - 0.001]), 0.004, 0.003, { bend: -3.4, mat: 'lens2', k: 0.001 }));
        parts.push(band(gf.o[1] - 0.009, gf.o[1] + 0.009, 'strap', 0.0042));
        // Chin strap.
        const strap = [];
        for (const s of SIDES) {
            const x = s === 'L' ? 1 : -1;
            strap.push(S.cone(hp(0.084 * x, 0.06, -0.03), hp(0.068 * x, 0.0, 0.0), 0.003, 0.003, { mat: 'strap' }),
                S.cone(hp(0.068 * x, 0.0, 0.0), hp(0.035 * x, -0.04, 0.05), 0.003, 0.003, { mat: 'strap' }));
        }
        strap.push(S.cone(hp(-0.035, -0.04, 0.05), hp(0.035, -0.04, 0.05), 0.0032, 0.0032, { mat: 'strap' }));
        void sk; void A;
        return [['helmet', [...parts, ...strap], ['cover', 'band', 'goggle', 'lens2', 'strap'], 0.0025]];
    }
    function balaclava(A, J, hp) {
        return [S.group([
            ...A.head, ...A.neck,
            S.box(S.frame(hp(0, 0.066, 0.09), [0, 1, 0], [0, 0, 1]), [0.054, 0.0165, 0.06], 0.013, { op: 'sub', k: 0.003 }),
            S.plane([0, J.Neck[1] - 0.025, 0], [0, -1, 0], { k: 0.004 })
        ], { offset: 0.0028, disp: (x, y, z) => S.noise3(x * 90, y * 90, z * 90) * 0.0007, dispAmp: 0.0008, mat: 'knit' })];
    }

    // ---- vests, belts, pads ----
    // A band of a shape's offset surface between two heights (a cummerbund,
    // a belt): offset to its middle, thickness, y range.
    function band(base, off, thick, y0, y1, o = {}) {
        return S.group([S.group(base, { offset: off, shell: thick / 2 }), S.slab([0, 1, 0], y0, y1, { k: o.k || 0.004 })],
            { mat: o.mat, disp: o.disp, dispAmp: o.dispAmp || 0, bound: { c: [0, (y0 + y1) / 2, -0.01], r: 0.26 + (y1 - y0) / 2 } });
    }
    function plateFrame(shirt, y, dir, lift) {
        const f0 = probe([shirt], [0, y - 0.08, -0.01], dir), f1 = probe([shirt], [0, y + 0.08, -0.01], dir);
        const mid = probe([shirt], [0, y, -0.01], dir), up = sub(f1, f0);
        const F = S.frame(mid, up, dir);
        return { ...F, o: add(mid, mul(F.z, lift)) };
    }
    function westVest(A, shirt) {
        const n = [];
        const front = plateFrame(shirt, 1.27, [0, 0, 1], 0.021), back = plateFrame(shirt, 1.28, [0, 0, -1], 0.021);
        n.push(S.prism(front, [[-0.125, -0.165], [0.125, -0.165], [0.125, 0.085], [0.08, 0.16], [-0.08, 0.16], [-0.125, 0.085]], 0.0175, 0.007, { bend: -1.2, k: 0.004 }));
        n.push(S.prism(back, [[-0.125, -0.165], [0.125, -0.165], [0.125, 0.1], [0.1, 0.165], [-0.1, 0.165], [-0.125, 0.1]], 0.0175, 0.007, { bend: -1.2, k: 0.004 }));
        n.push(band(A.torso, 0.017, 0.012, 1.09, 1.225, { disp: webbing(0.0008), dispAmp: 0.001 }));
        for (const s of SIDES) {
            const x = s === 'L' ? 1 : -1, xs = [0.058 * x, 0.108 * x].sort((a, b) => a - b);
            n.push(S.group([S.group(A.torso, { offset: 0.0165, shell: 0.0045 }), S.slab([1, 0, 0], xs[0], xs[1], { k: 0.004 }), S.plane([0, 1.36, 0], [0, -1, 0], { k: 0.004 })],
                { bound: { c: [0.083 * x, 1.42, -0.01], r: 0.17 } }));
        }
        // Triple magazine pouch low on the front, magazines standing in it;
        // a patch above; a radio on the left at the back with its antenna.
        const fz = front.z, fx = front.x, fy = front.y;
        const at = (u, v, w) => add(front.o, add(mul(fx, u), add(mul(fy, v), mul(fz, w))));
        for (let i = -1; i <= 1; i++) {
            n.push(S.box({ o: at(i * 0.04, -0.095, 0.0175 + 0.026), x: fx, y: fy, z: fz }, [0.019, 0.05, 0.026], 0.005, { k: 0.003 }));
            const mf = { o: at(i * 0.04, -0.035, 0.0175 + 0.026), x: fx, y: norm(add(fy, mul(fz, 0.12))), z: fz };
            n.push(S.box(mf, [0.0118, 0.03, 0.0305], 0.0035, { mat: 'mag' }));
            n.push(S.box({ ...mf, o: add(mf.o, mul(mf.y, 0.03)) }, [0.0075, 0.004, 0.024], 0.002, { mat: 'mag' }));
        }
        n.push(S.box({ o: at(0, 0.09, 0.0175), x: fx, y: fy, z: fz }, [0.065, 0.024, 0.0022], 0.002, { mat: 'velcro', bend: -1.2 }));
        const rf = plateFrame(shirt, 1.2, norm([0.75, 0, -0.66]), 0.035);
        n.push(S.box(rf, [0.032, 0.052, 0.022], 0.006, { k: 0.004 }));
        n.push(S.box({ ...rf, o: add(rf.o, mul(rf.y, 0.03)), }, [0.026, 0.035, 0.019], 0.004, { mat: 'radio' }));
        n.push(S.cone(add(rf.o, mul(rf.y, 0.06)), add(add(rf.o, mul(rf.y, 0.33)), mul(rf.z, -0.04)), 0.0045, 0.0022, { mat: 'radio' }));
        // A drag handle at the top of the back.
        n.push(S.box({ ...back, o: add(back.o, add(mul(back.y, 0.165), mul(back.z, 0.004))) }, [0.045, 0.012, 0.007], 0.004, { k: 0.003 }));
        return { nodes: [S.group(n, { mat: 'vest' })], mats: ['vest', 'mag', 'velcro', 'radio'] };
    }
    function eastVest(A, shirt) {
        const n = [];
        const front = plateFrame(shirt, 1.25, [0, 0, 1], 0.024), back = plateFrame(shirt, 1.27, [0, 0, -1], 0.024);
        n.push(S.prism(front, [[-0.15, -0.19], [0.15, -0.19], [0.15, 0.11], [0.11, 0.17], [-0.11, 0.17], [-0.15, 0.11]], 0.02, 0.009, { bend: -1.0, k: 0.005 }));
        n.push(S.prism(back, [[-0.15, -0.2], [0.15, -0.2], [0.15, 0.12], [0.12, 0.175], [-0.12, 0.175], [-0.15, 0.12]], 0.02, 0.009, { bend: -1.0, k: 0.005 }));
        n.push(band(A.torso, 0.02, 0.016, 1.06, 1.25, { disp: webbing(0.0008), dispAmp: 0.001, k: 0.006 }));
        for (const s of SIDES) {
            const x = s === 'L' ? 1 : -1, xs = [0.05 * x, 0.115 * x].sort((a, b) => a - b);
            n.push(S.group([S.group(A.torso, { offset: 0.019, shell: 0.0065 }), S.slab([1, 0, 0], xs[0], xs[1], { k: 0.005 }), S.plane([0, 1.35, 0], [0, -1, 0], { k: 0.005 })],
                { bound: { c: [0.083 * x, 1.42, -0.01], r: 0.17 } }));
        }
        // Collar round the throat and the sides of the neck.
        n.push(S.group([S.group([S.cone([0, 1.4, -0.04], [0, 1.56, -0.034], 0.094, 0.084)], { shell: 0.0085 }), S.slab([0, 1, 0], 1.425, 1.505, { k: 0.006 }),
            S.plane([0, 0, -0.045], [0, 0, -1], { k: 0.01 })], { k: 0.01, bound: { c: [0, 1.46, -0.03], r: 0.15 } }));
        // Four magazine pouches with flaps, a groin flap below.
        const fz = front.z, fx = front.x, fy = front.y;
        const at = (u, v, w) => add(front.o, add(mul(fx, u), add(mul(fy, v), mul(fz, w))));
        for (let i = 0; i < 4; i++) {
            const u = (i - 1.5) * 0.06;
            n.push(S.box({ o: at(u, -0.1, 0.02 + 0.022), x: fx, y: fy, z: fz }, [0.026, 0.07, 0.022], 0.006, { k: 0.003, bend: -0.6 }));
            n.push(S.box({ o: at(u, -0.04, 0.02 + 0.046), x: fx, y: norm(add(fy, mul(fz, -0.25))), z: fz }, [0.028, 0.024, 0.0035], 0.003, { k: 0.002 }));
        }
        const gp = probe([shirt], [0, 0.95, 0], [0, 0, 1]);
        const gFrame = S.frame(add(gp, [0, 0, 0.022]), [0, 1, 0.12], [0, 0, 1]);
        n.push(S.prism(gFrame, [[-0.085, 0.06], [0.085, 0.06], [0.07, -0.1], [0.04, -0.13], [-0.04, -0.13], [-0.07, -0.1]], 0.009, 0.006, { bend: -1.5, k: 0.004 }));
        const rf = plateFrame(shirt, 1.18, norm([-0.78, 0, -0.62]), 0.04);
        n.push(S.box(rf, [0.035, 0.055, 0.026], 0.007, { k: 0.004 }));
        n.push(S.box({ ...back, o: add(back.o, add(mul(back.y, 0.175), mul(back.z, 0.004))) }, [0.05, 0.013, 0.008], 0.004, { k: 0.003 }));
        return { nodes: [S.group(n, { mat: 'vest' })], mats: ['vest'] };
    }
    function beltNodes(A, W) {
        const n = [band(A.torso, W ? 0.017 : 0.013, W ? 0.012 : 0.006, W ? 0.97 : 0.985, W ? 1.03 : 1.025, { k: 0.003 })];
        const bp = probe([S.group(A.torso, { offset: 0.009 })], [0, 1.0, 0], [0, 0, 1]);
        const bf = S.frame(add(bp, [0, 0, W ? 0.022 : 0.012]), [0, 1, 0], [0, 0, 1]);
        n.push(S.box(bf, [W ? 0.032 : 0.028, W ? 0.024 : 0.02, 0.006], 0.003, { mat: 'buckle', bend: -2 }));
        if (W) {
            // A dump pouch on the right hip, a first-aid pouch at the back.
            const hf = S.frame(probe([S.group(A.torso, { offset: 0.009 })], [0, 0.99, -0.01], norm([-0.85, 0, -0.5])), [0, 1, 0], norm([-0.85, 0, -0.5]));
            n.push(S.box({ ...hf, o: add(hf.o, add(mul(hf.z, 0.04), [0, -0.03, 0])), x: norm(cross(hf.y, hf.z)) }, [0.05, 0.06, 0.02], 0.012, { k: 0.004 }));
            const kf = S.frame(probe([S.group(A.torso, { offset: 0.009 })], [0, 1.0, -0.01], [0, 0, -1]), [0, 1, 0], [0, 0, -1]);
            n.push(S.box({ ...kf, o: add(kf.o, mul(kf.z, 0.04)), x: norm(cross(kf.y, kf.z)) }, [0.06, 0.04, 0.022], 0.01, { k: 0.004 }));
        }
        return { nodes: [S.group(n, { mat: 'belt' })], mats: ['belt', 'buckle'] };
    }
    function kneePad(sk, A, s) {
        const P = PRE[s], kn = sk.J[P + 'Leg'], hip = sk.J[P + 'UpLeg'], an = sk.J[P + 'Foot'];
        const legs = S.group(A.leg[s], { offset: 0.014 });
        const c = probe([legs], add(kn, [0, -0.01, 0]), [0, 0, 1]);
        const pad = S.group([S.group(A.leg[s], { offset: 0.0215, shell: 0.0065 }), S.ellipsoid(S.frame(c, sub(hip, an), [0, 0, 1]), [0.058, 0.075, 0.07], { op: 'and', k: 0.006 })],
            { mat: 'pad', bound: { c, r: 0.1 } });
        const strap = (y0, y1) => S.group([S.group(A.leg[s], { offset: 0.0155, shell: 0.0015 }), S.slab([0, 1, 0], y0, y1, { k: 0.002 })], { mat: 'strap', bound: { c: [kn[0], (y0 + y1) / 2, kn[2]], r: 0.1 } });
        return [pad, strap(c[1] + 0.05, c[1] + 0.068), strap(c[1] - 0.07, c[1] - 0.052)];
    }

    // ---- materials ----
    function materials(side) {
        const Mt = Materials.soldier;
        const lens = new THREE.MeshPhysicalMaterial({ color: 0x15181c, roughness: 0.04, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02 });
        const skin = Materials.skin();
        if (side === 'west') return {
            skin, uniform: Mt('multicam', { look: { color: 0x9c8b69, rough: 0.92 } }),
            glove: Mt('nylon', { color: 0x9f8a66 }), knuckle: Mt('rubber', { color: 0x4a443a, rough: 0.75 }), gloveStrap: Mt('nylon', { color: 0x6f5f45 }),
            boot: Mt('suede', { color: 0x8f7556 }), sole: Mt('rubber', { color: 0x2e2a26 }),
            helmet: Mt('rubber', { color: 0x8a7859, rough: 0.85 }), rail: Mt('rubber', { color: 0x262729, rough: 0.6 }), velcro: Mt('nylon', { color: 0x7a6a4f }),
            cup: Mt('rubber', { color: 0x363a31, rough: 0.6 }), cushion: Mt('leather', { color: 0x1d1d1d }), foam: Mt('knit', { color: 0x1b1b1b }),
            lens, frame: Mt('rubber', { color: 0x1d1e20, rough: 0.5 }),
            vest: Mt('nylon', { color: 0x535a43 }), mag: Mt('rubber', { color: 0x2a2a2c, rough: 0.55 }), radio: Mt('rubber', { color: 0x2f322d, rough: 0.6 }),
            belt: Mt('nylon', { color: 0x535a43 }), buckle: Mt('rubber', { color: 0x1f2021, rough: 0.5 }),
            pad: Mt('rubber', { color: 0x6e6049, rough: 0.7 }), strap: Mt('nylon', { color: 0x4a4b3e })
        };
        return {
            skin, uniform: Mt('emr'), knit: Mt('knit', { color: 0x3a3d33 }),
            glove: Mt('nylon', { color: 0x4b4e3d }), knuckle: Mt('rubber', { color: 0x2b2c27 }), gloveStrap: Mt('nylon', { color: 0x2c2e27 }),
            boot: Mt('leather', { color: 0x1e1d1c, rough: 1 }), sole: Mt('rubber', { color: 0x161616 }),
            cover: Mt('emr'), band: Mt('rubber', { color: 0x1d1d1d, rough: 0.8 }), goggle: Mt('rubber', { color: 0x222322, rough: 0.55 }),
            lens2: new THREE.MeshPhysicalMaterial({ color: 0x8a5a1c, roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 }),
            strap: Mt('nylon', { color: 0x262722 }),
            vest: Mt('emr'), belt: Mt('nylon', { color: 0x4d5140 }), buckle: Mt('rubber', { color: 0x7a7a76, rough: 0.4, metal: 0.8 }),
            pad: Mt('rubber', { color: 0x232323, rough: 0.7 })
        };
    }

    return { make, arms, instance, layer, layerNames, ARMS, SIDES: ['west', 'east'] };
})();
