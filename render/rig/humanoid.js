// A human figure for rigging: a skeleton with Mixamo's bone names (so
// standard animations can be retargeted onto it), an anatomical body made
// of signed-distance primitives (render/rig/sdf.js) for layers of skin,
// cloth and gear to be fitted over, and the skinned meshes built from those
// layers, weighted to the bones from the primitives each surface comes from.
//
// Reusable: no game rules (looks, uniforms and gear come from the caller).
//   const sk = Humanoid.skeleton()            joints and bone rest frames (pure data)
//   const A = Humanoid.anatomy(sk)            primitive lists: head, neck,
//     torso, arm.L/R, leg.L/R, foot.L/R, eye.L/R { c, r }, hand(side, o)
//   const rig = Humanoid.rig(sk)              THREE bones under rig.root
//   Humanoid.build(sk, nodes, o)              polygonise a layer and skin it,
//     no three.js (runs in a worker too): o { res, pad, clip [min, max],
//     lipschitz, steps, materials: { key: ... } (only the keys are used),
//     mat (default key), weights: { soft, from (nodes the weights come
//     from), only (bone names), bone (all on one) }, split(boneA, boneB,
//     boneC) -> part name (one mesh per part), look(skinIndex, skinWeight,
//     boneNames, x, y, z) -> 0..1 (a 'look' attribute), color(x, y, z,
//     { mat, bone }) -> linear [r, g, b] }
//   Humanoid.pool(scripts) workers building layers in parallel (see pool())
//   rig.add(name, built, { key: Material })   a built layer as skinned mesh(es)
//   rig.layer(name, nodes, o)                 build and add, here
//   rig.attach(boneName, object)              object made in rest (world)
//     coordinates, carried by the bone
//   rig.setJoint(name, x, y, z)               radians from rest, in the bone's
//     frame: x bends the bone toward its +z (flexion: the spine, neck, head
//     and hip forward, the knee back, elbows and fingers toward the palm,
//     the clavicle up, the ankle and toes up), y twists it, z swings it
//     (fingers toward the thumb); right side mirrored, so equal numbers
//     give mirrored poses
//   rig.pose({ Bone: [x, y, z] degrees, ... }, { reset })
//   rig.grip(side, { curl, thumb, thumbIn, spread })   the hand as three
//     parts: curl bends the four fingers together (0 straight, 1 a fist;
//     or [index, middle, ring, pinky]), thumb its two outer joints, thumbIn
//     brings it across the palm, spread fans the fingers
//   rig.reset()
// Rest pose: an A-pose, arms 47 degrees below level, palms to the thighs.
const Humanoid = (() => {
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const len = a => Math.hypot(a[0], a[1], a[2]);
    const { norm, cross, dot } = Sdf;
    const rad = Math.PI / 180;
    const SIDES = ['L', 'R'], PRE = { L: 'Left', R: 'Right' };
    // The left eyeball from the Head joint, and its radius (the lids wrap it).
    const EYE = { at: [0.032, 0.064, 0.08], r: 0.0118 };
    const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
    const mir = (p, s) => s === 'R' ? [-p[0], p[1], p[2]] : p;
    // Rotate v about unit axis a by angle t.
    function rot(v, a, t) {
        const c = Math.cos(t), s = Math.sin(t), k = dot(a, v) * (1 - c), w = cross(a, v);
        return [v[0] * c + w[0] * s + a[0] * k, v[1] * c + w[1] * s + a[1] * k, v[2] * c + w[2] * s + a[2] * k];
    }

    // ---- skeleton ----
    // Finger joints in the hand's own frame (u toward the thumb, y along the
    // hand, z out of the palm), metres from the wrist: knuckle, fan angle
    // (degrees toward the thumb), phalanx lengths, radii at each joint and the tip.
    const HAND = {
        Index: { at: [0.0265, 0.093, 0.002], fan: 6, len: [0.040, 0.024, 0.019], r: [0.0098, 0.0089, 0.0080, 0.0073] },
        Middle: { at: [0.0072, 0.097, 0.002], fan: 1.5, len: [0.045, 0.028, 0.020], r: [0.0101, 0.0092, 0.0082, 0.0075] },
        Ring: { at: [-0.0118, 0.092, 0.002], fan: -4, len: [0.042, 0.026, 0.020], r: [0.0096, 0.0087, 0.0078, 0.0071] },
        Pinky: { at: [-0.0292, 0.082, 0.001], fan: -10, len: [0.033, 0.020, 0.018], r: [0.0085, 0.0077, 0.0070, 0.0065] },
        // Thumb: base joint (CMC), direction, the three segments (metacarpal,
        // proximal, distal) and radii; `bend` curls each joint a little toward
        // the palm at rest.
        Thumb: { at: [0.019, 0.021, 0.007], dir: [0.6, 0.72, 0.36], len: [0.046, 0.033, 0.027], r: [0.0128, 0.0106, 0.0098, 0.0086], bend: [0, 12, 10] }
    };

    function skeleton(o = {}) {
        const J = {}, F = {}, parent = {}, order = [];
        const put = (n, p) => { J[n] = p; };
        put('Hips', [0, 0.985, 0]); put('Spine', [0, 1.075, -0.005]); put('Spine1', [0, 1.19, -0.012]);
        put('Spine2', [0, 1.31, -0.015]); put('Neck', [0, 1.495, -0.035]); put('Head', [0, 1.605, -0.02]);
        put('HeadTop_End', [0, 1.80, -0.01]);
        const armDir = norm([Math.cos(47 * rad), -Math.sin(47 * rad), 0.1]);
        const hands = {};
        for (const s of SIDES) {
            const P = PRE[s], m = p => mir(p, s);
            put(P + 'Shoulder', m([0.03, 1.455, -0.015]));
            put(P + 'Arm', m([0.175, 1.43, -0.03]));
            const dA = m(armDir);
            put(P + 'ForeArm', add(J[P + 'Arm'], mul(dA, 0.29)));
            put(P + 'Hand', add(J[P + 'ForeArm'], mul(dA, 0.255)));
            // The hand's frame: y along the arm, z out of the palm (toward the
            // thigh), u toward the thumb (forward).
            const medial = m([-1, 0, 0]), k = dot(medial, dA);
            const hz = norm(sub(medial, mul(dA, k))), hu = norm(cross(hz, dA));
            const fwd = hu[2] > 0 ? hu : mul(hu, -1);
            const H = { o: J[P + 'Hand'], u: fwd, y: dA, z: hz };
            H.at = p => add(H.o, add(mul(H.u, p[0]), add(mul(H.y, p[1]), mul(H.z, p[2]))));
            H.dir = p => norm(add(mul(H.u, p[0]), add(mul(H.y, p[1]), mul(H.z, p[2]))));
            hands[s] = H;
            for (const f of FINGERS) {
                const D = HAND[f], base = H.at(D.at);
                // Fanned toward the thumb.
                const d2 = norm(add(mul(H.y, Math.cos(D.fan * rad)), mul(H.u, Math.sin(D.fan * rad))));
                let p = base;
                put(P + 'Hand' + f + '1', p);
                for (let i = 0; i < 3; i++) { p = add(p, mul(d2, D.len[i])); put(P + 'Hand' + f + (i + 2), p); }
            }
            const T = HAND.Thumb;
            let tp = H.at(T.at), td = H.dir(T.dir);
            // The thumb flexes toward the little finger and the palm.
            const tflex0 = norm(add(mul(H.u, -0.75), mul(H.z, 0.66)));
            put(P + 'HandThumb1', tp);
            for (let i = 0; i < 3; i++) {
                const ax = norm(cross(td, tflex0));
                td = norm(rot(td, ax, -T.bend[i] * rad));
                tp = add(tp, mul(td, T.len[i])); put(P + 'HandThumb' + (i + 2), tp);
            }
            put(P + 'UpLeg', m([0.09, 0.93, 0]));
            put(P + 'Leg', m([0.098, 0.505, 0.012]));
            put(P + 'Foot', m([0.103, 0.088, -0.03]));
            put(P + 'ToeBase', m([0.108, 0.022, 0.105]));
            put(P + 'Toe_End', m([0.11, 0.02, 0.18]));
        }
        // Bones: [name, parent, the joint its y axis points at, its +z (flexion) direction].
        const FWD = [0, 0, 1], UP = [0, 1, 0], BACK = [0, 0, -1];
        const defs = [['Hips', null, 'Spine', FWD], ['Spine', 'Hips', 'Spine1', FWD], ['Spine1', 'Spine', 'Spine2', FWD],
            ['Spine2', 'Spine1', 'Neck', FWD], ['Neck', 'Spine2', 'Head', FWD], ['Head', 'Neck', 'HeadTop_End', FWD]];
        for (const s of SIDES) {
            const P = PRE[s], H = hands[s];
            defs.push([P + 'Shoulder', 'Spine2', P + 'Arm', UP], [P + 'Arm', P + 'Shoulder', P + 'ForeArm', FWD],
                [P + 'ForeArm', P + 'Arm', P + 'Hand', FWD], [P + 'Hand', P + 'ForeArm', P + 'HandMiddle1', H.z]);
            for (const f of FINGERS) for (let i = 1; i <= 3; i++)
                defs.push([P + 'Hand' + f + i, i === 1 ? P + 'Hand' : P + 'Hand' + f + (i - 1), P + 'Hand' + f + (i + 1), H.z]);
            const tflex = norm(add(mul(H.u, -0.75), mul(H.z, 0.66)));
            for (let i = 1; i <= 3; i++)
                defs.push([P + 'HandThumb' + i, i === 1 ? P + 'Hand' : P + 'HandThumb' + (i - 1), P + 'HandThumb' + (i + 1), tflex]);
            defs.push([P + 'UpLeg', 'Hips', P + 'Leg', FWD], [P + 'Leg', P + 'UpLeg', P + 'Foot', BACK],
                [P + 'Foot', P + 'Leg', P + 'ToeBase', UP], [P + 'ToeBase', P + 'Foot', P + 'Toe_End', UP]);
        }
        for (const [n, par, tip, z] of defs) {
            F[n] = Sdf.frame(J[n], sub(J[tip], J[n]), z);
            parent[n] = par; order.push(n);
        }
        const side = n => n.startsWith('Left') ? 'L' : n.startsWith('Right') ? 'R' : null;
        return { J, F, parent, order, hands, side, armDir };
    }

    // ---- anatomy ----
    // Primitive lists of an athletic man, 1.80 m, for layers to be built on.
    function anatomy(sk) {
        const { J, hands } = sk, S = Sdf;
        const torso = [
            S.ellipsoid([0, 0.955, -0.012], [0.158, 0.105, 0.112], { tag: 'Hips', mat: 'pelvis' }),
            S.ellipsoid([0.072, 0.9, -0.058], [0.08, 0.095, 0.07], { tag: 'Hips', mat: 'pelvis', k: 0.03 }),
            S.ellipsoid([-0.072, 0.9, -0.058], [0.08, 0.095, 0.07], { tag: 'Hips', mat: 'pelvis', k: 0.03 }),
            S.ellipsoid([0, 1.075, 0.002], [0.142, 0.11, 0.1], { tag: 'Spine', k: 0.05 }),
            S.ellipsoid([0, 1.19, -0.008], [0.148, 0.115, 0.104], { tag: 'Spine1', k: 0.05 }),
            S.ellipsoid([0, 1.315, -0.012], [0.158, 0.125, 0.108], { tag: 'Spine2', k: 0.05 })
        ];
        for (const s of SIDES) {
            const m = p => mir(p, s), P = PRE[s];
            torso.push(
                S.ellipsoid(m([0.068, 1.318, 0.048]), [0.072, 0.056, 0.05], { tag: 'Spine2', k: 0.03 }),
                S.ellipsoid(m([0.085, 1.27, -0.05]), [0.075, 0.12, 0.06], { tag: 'Spine2', k: 0.03 }),
                S.cone(m([0.035, 1.482, -0.045]), m([0.15, 1.445, -0.035]), 0.04, 0.03, { tag: 'Spine2', k: 0.03 }),
                S.cone(m([0.02, 1.45, 0.028]), m([0.15, 1.452, 0]), 0.022, 0.024, { tag: P + 'Shoulder', k: 0.02 })
            );
        }
        const neck = [
            S.cone([0, 1.42, -0.032], [0, 1.6, -0.028], 0.062, 0.057, { tag: 'Neck' }),
            S.ellipsoid([0, 1.563, 0.026], [0.009, 0.012, 0.008], { tag: 'Neck', k: 0.008 })
        ];
        for (const s of SIDES) neck.push(S.cone(mir([0.05, 1.635, -0.03], s), mir([0.012, 1.485, 0.025], s), 0.014, 0.012, { tag: 'Neck', k: 0.014 }));

        const arm = {}, leg = {}, foot = {}, eye = {};
        for (const s of SIDES) {
            const P = PRE[s], m = p => mir(p, s), dA = m(sk.armDir), FW = [0, 0, 1];
            const sh = J[P + 'Arm'], el = J[P + 'ForeArm'], wr = J[P + 'Hand'], H = hands[s];
            const ax = (c, y, z) => S.frame(c, y, z || FW);
            arm[s] = [
                S.ellipsoid(ax(add(sh, add(mul(dA, 0.03), [0, 0.012, 0])), dA), [0.057, 0.078, 0.06], { tag: P + 'Arm', k: 0.035 }),
                S.cone(sh, el, 0.049, 0.04, { tag: P + 'Arm', k: 0.02 }),
                S.ellipsoid(ax(add(lerp(sh, el, 0.48), [0, 0, 0.013]), dA), [0.035, 0.075, 0.035], { tag: P + 'Arm', k: 0.02 }),
                S.ellipsoid(ax(add(lerp(sh, el, 0.4), [0, 0, -0.016]), dA), [0.037, 0.09, 0.034], { tag: P + 'Arm', k: 0.02 }),
                S.cone(el, wr, 0.041, 0.027, { tag: P + 'ForeArm', k: 0.02 }),
                S.ellipsoid(ax(lerp(el, wr, 0.28), dA), [0.043, 0.08, 0.039], { tag: P + 'ForeArm', k: 0.02 }),
                S.ellipsoid(S.frame(add(wr, mul(dA, -0.022)), dA, H.z), [0.028, 0.034, 0.019], { tag: P + 'ForeArm', k: 0.015 })
            ];
            const hip = J[P + 'UpLeg'], kn = J[P + 'Leg'], an = J[P + 'Foot'], dT = norm(sub(kn, hip)), dS = norm(sub(an, kn)), out = m([1, 0, 0]);
            leg[s] = [
                S.cone(hip, kn, 0.084, 0.054, { tag: P + 'UpLeg', k: 0.04 }),
                S.ellipsoid(ax(add(lerp(hip, kn, 0.42), [0, 0, 0.02]), dT), [0.064, 0.16, 0.058], { tag: P + 'UpLeg', k: 0.03 }),
                S.ellipsoid(ax(add(lerp(hip, kn, 0.45), [0, 0, -0.02]), dT), [0.058, 0.15, 0.055], { tag: P + 'UpLeg', k: 0.03 }),
                S.ellipsoid(ax(add(lerp(hip, kn, 0.12), mul(out, 0.03)), dT), [0.06, 0.1, 0.068], { tag: P + 'UpLeg', k: 0.04 }),
                S.sphere(add(kn, [0, 0, 0.012]), 0.05, { tag: P + 'Leg', k: 0.02 }),
                S.cone(kn, an, 0.051, 0.032, { tag: P + 'Leg', k: 0.02 }),
                S.ellipsoid(ax(add(lerp(kn, an, 0.28), [0, 0, -0.028]), dS), [0.047, 0.1, 0.044], { tag: P + 'Leg', k: 0.03 })
            ];
            const toe = J[P + 'ToeBase'];
            foot[s] = [
                S.sphere(an, 0.036, { tag: P + 'Foot' }),
                S.cone(an, toe, 0.035, 0.027, { tag: P + 'Foot', k: 0.02 }),
                S.sphere(add(an, [0, -0.048, -0.04]), 0.032, { tag: P + 'Foot', k: 0.025 }),
                S.ellipsoid(add(toe, [0, -0.002, 0.035]), [0.043, 0.019, 0.045], { tag: P + 'ToeBase', k: 0.02 })
            ];
            eye[s] = { c: add(J.Head, m(EYE.at)), r: EYE.r };
        }
        return { torso, neck, arm, leg, foot, eye, head: head(sk), hand: (s, o) => hand(sk, s, o) };
    }

    // The head and face, in the head's frame (x left, y up, z forward from
    // the Head joint; axes are the world's at rest). Laid out on an adult
    // man's proportions: head 15 cm wide, eyes 6.4 cm apart, nasion to chin
    // 12 cm, nose 5 cm long and 3.7 cm wide, mouth 5 cm, jaw angles 11 cm
    // apart; in profile the cornea 8 mm behind the nasion, the lips 1.5 cm
    // behind the nose tip and the chin 2 cm.
    function head(sk) {
        const S = Sdf, o = sk.J.Head, H = 'Head';
        const p = (x, y, z) => add(o, [x, y, z]);
        const E = (c, r, q = {}) => S.ellipsoid(p(...c), r, { tag: H, ...q });
        const C = (a, b, ra, rb, q = {}) => S.cone(p(...a), p(...b), ra, rb, { tag: H, ...q });
        const n = [
            // Cranium and the upright forehead.
            E([0, 0.095, -0.012], [0.075, 0.095, 0.098]),
            E([0, 0.108, 0.034], [0.06, 0.056, 0.061], { k: 0.03 }),
            // Glabella, mid-face (maxilla), the mouth's mound, chin.
            E([0, 0.081, 0.09], [0.012, 0.01, 0.0095], { k: 0.012 }),
            E([0, 0.036, 0.06], [0.048, 0.044, 0.037], { k: 0.022 }),
            E([0, 0.002, 0.08], [0.031, 0.025, 0.024], { k: 0.016 }),
            E([0, -0.034, 0.086], [0.02, 0.016, 0.0145], { k: 0.014 })
        ];
        for (const s of SIDES) {
            const x = s === 'L' ? 1 : -1;
            n.push(
                // Brow ridge over each eye.
                E([0.026 * x, 0.0835, 0.088], [0.021, 0.0085, 0.0105], { k: 0.014 }),
                // Cheekbone, its arch back toward the ear, the soft cheek.
                E([0.043 * x, 0.041, 0.066], [0.021, 0.016, 0.019], { k: 0.02 }),
                C([0.05 * x, 0.047, 0.052], [0.065 * x, 0.051, 0.004], 0.008, 0.0065, { k: 0.016 }),
                E([0.037 * x, 0.009, 0.062], [0.022, 0.028, 0.025], { k: 0.02 }),
                // The jaw: ramus down from the ear, the angle, the body to the chin.
                C([0.054 * x, 0.038, -0.004], [0.052 * x, -0.017, 0.005], 0.009, 0.0115, { k: 0.014 }),
                C([0.052 * x, -0.017, 0.005], [0.02 * x, -0.039, 0.077], 0.0115, 0.0105, { k: 0.014 }),
                // The ear: a flat oval tilted back, its bowl carved.
                S.ellipsoid(S.frame(p(0.078 * x, 0.058, -0.016), [0, 1, -0.25], [0, 0, 1]), [0.009, 0.031, 0.019], { tag: H, k: 0.006 })
            );
        }
        // Nose and lips.
        n.push(C([0, 0.071, 0.094], [0, 0.034, 0.1125], 0.0066, 0.0085, { k: 0.008 }),
            E([0, 0.027, 0.114], [0.0102, 0.0095, 0.0093], { k: 0.006 }),
            E([0.0112, 0.0225, 0.1025], [0.0062, 0.0064, 0.0068], { k: 0.007 }),
            E([-0.0112, 0.0225, 0.1025], [0.0062, 0.0064, 0.0068], { k: 0.007 }),
            E([0, 0.0045, 0.0985], [0.0225, 0.0065, 0.0078], { k: 0.006 }),
            E([0, -0.0095, 0.0965], [0.019, 0.007, 0.0082], { k: 0.006 }));
        // Carving: the upper lids' creases under the brows, nostrils, the
        // mouth line, the ears' bowls.
        for (const s of SIDES) {
            const x = s === 'L' ? 1 : -1;
            n.push(E([0.031 * x, 0.0735, 0.0935], [0.0155, 0.0055, 0.008], { op: 'sub', k: 0.006 }),
                E([0.0062 * x, 0.0165, 0.1085], [0.0033, 0.0021, 0.004], { op: 'sub', k: 0.001 }),
                E([0.086 * x, 0.055, -0.012], [0.006, 0.014, 0.01], { op: 'sub', k: 0.003 }));
        }
        n.push(E([0, -0.0025, 0.105], [0.025, 0.001, 0.012], { op: 'sub', k: 0.001 }));
        // Lids over the eyeballs, an almond opening in each.
        for (const s of SIDES) {
            const x = s === 'L' ? 1 : -1, c = p(EYE.at[0] * x, EYE.at[1], EYE.at[2]), R = 0.0195, hh = 0.0051;
            n.push(S.sphere(c, EYE.r + 0.0019, { tag: H, k: 0.006 }));
            const cy1 = c[1] + (R - hh), cy2 = c[1] - (R - hh), cx = c[0] + 0.001 * x, tilt = 0.08 * x;
            n.push({ f: (X, Y, Z) => {
                const yy = Y - (X - cx) * tilt;
                const d2 = Math.max(Math.hypot(X - cx, yy - cy1) - R, Math.hypot(X - cx, yy - cy2) - R);
                // Deep enough to open the lids to their corners.
                return Math.max(d2, Math.abs(Z - (c[2] + 0.0165)) - 0.0135);
            }, c: c, r: 0.03, op: 'sub', k: 0.0012, tag: H });
        }
        return n;
    }

    // A hand (gloved thickness `thick` added) as three parts: each finger
    // and the thumb blend into the palm but not into each other.
    // o.extra(part, f) may return more nodes for a part ('palm', 'thumb' or
    // a finger's name), e.g. a glove's knuckle pads.
    function hand(sk, s, o = {}) {
        const S = Sdf, P = PRE[s], H = sk.hands[s], J = sk.J, t = o.thick || 0;
        const ex = (part, f) => (o.extra ? o.extra(part, f, H) || [] : []);
        // Palm: an outline in the hand's plane, thick and rounded.
        const PF = { o: H.o, x: H.u, y: H.y, z: H.z };
        const outline = [[-0.028, 0.004], [0.018, 0.0], [0.031, 0.045], [0.034, 0.086], [0.02, 0.099], [0.004, 0.103], [-0.012, 0.099], [-0.026, 0.094], [-0.036, 0.083], [-0.037, 0.04]];
        const palm = [
            S.prism(PF, outline, 0.0118 + t, 0.0095 + t, { tag: P + 'Hand' }),
            // Pads: the heel of the hand on the little finger's side, and a
            // ridge across the base of the fingers.
            S.ellipsoid(S.frame(H.at([-0.024, 0.036, 0.007]), H.y, H.z), [0.012 + t, 0.03 + t, 0.009 + t], { tag: P + 'Hand', k: 0.008 }),
            S.cone(H.at([0.024, 0.083, 0.0075]), H.at([-0.03, 0.075, 0.0065]), 0.0085 + t, 0.0075 + t, { tag: P + 'Hand', k: 0.008 }),
            // The back of the hand, a little domed.
            S.ellipsoid(S.frame(H.at([0.0, 0.058, -0.004]), H.y, H.z), [0.03 + t, 0.045 + t, 0.009 + t], { tag: P + 'Hand', k: 0.01 }),
            // Wrist into the cuff.
            S.ellipsoid(S.frame(H.at([0, -0.008, 0]), H.y, H.z), [0.029 + t, 0.03, 0.019 + t], { tag: P + 'Hand', k: 0.012 }),
            ...ex('palm')
        ];
        const palmG = S.group(palm, { soft: 0.004 });
        const fingers = FINGERS.map(f => {
            const D = HAND[f], nodes = [];
            for (let i = 0; i < 3; i++) {
                const a = J[P + 'Hand' + f + (i + 1)], b = J[P + 'Hand' + f + (i + 2)];
                const tagged = { tag: P + 'Hand' + f + (i + 1), k: 0.003 };
                // Each phalanx: a capsule, a little flattened on the palm side
                // by a pad, the tip rounding past the last joint.
                const end = i === 2 ? add(b, mul(norm(sub(b, a)), -0.004)) : b;
                nodes.push(S.cone(a, end, D.r[i] + t, D.r[i + 1] + t, tagged));
                const mid = lerp(a, end, 0.5), F = S.frame(add(mid, mul(H.z, D.r[i] * 0.28)), sub(end, a), H.z);
                nodes.push(S.ellipsoid(F, [D.r[i] * 0.92 + t, len(sub(end, a)) * 0.48, D.r[i] * 0.72 + t], { ...tagged, k: 0.004 }));
            }
            nodes.push(...ex('finger', f));
            return S.group(nodes, { k: 0.0055 });
        });
        // The thumb with the ball of the thumb below it: the metacarpal round,
        // the two outer bones broader than deep, padded toward the palm.
        const T = HAND.Thumb, tn = [];
        for (let i = 0; i < 3; i++) {
            const n = P + 'HandThumb' + (i + 1), a = J[n], b = J[P + 'HandThumb' + (i + 2)], tagged = { tag: n, k: 0.003 };
            const end = i === 2 ? add(b, mul(norm(sub(b, a)), -0.004)) : b;
            if (i === 0) { tn.push(S.cone(a, end, T.r[0] + t, T.r[1] + t, tagged)); continue; }
            const flex = sk.F[n].z, L = len(sub(end, a));
            tn.push(S.cone(a, end, T.r[i] * 0.86 + t, T.r[i + 1] * 0.86 + t, tagged));
            const F = S.frame(add(lerp(a, end, 0.5), mul(flex, T.r[i] * 0.22)), sub(end, a), flex);
            tn.push(S.ellipsoid(F, [T.r[i] * 1.02 + t, L * 0.5, T.r[i] * 0.74 + t], { ...tagged, k: 0.004 }));
        }
        const tb = J[P + 'HandThumb1'], t2 = J[P + 'HandThumb2'], i1 = J[P + 'HandIndex1'];
        tn.push(S.ellipsoid(S.frame(add(lerp(tb, t2, 0.42), mul(H.z, 0.007)), sub(t2, tb), H.z), [0.016 + t, 0.026 + t, 0.012 + t], { tag: P + 'HandThumb1', k: 0.008 }));
        // The web of skin between the thumb and the index finger's knuckle.
        const web = lerp(lerp(t2, i1, 0.42), tb, 0.18);
        tn.push(S.ellipsoid(S.frame(add(web, mul(H.z, -0.002)), sub(i1, t2), H.z), [0.011 + t, len(sub(i1, t2)) * 0.36, 0.0048 + t], { tag: P + 'HandThumb1', k: 0.007 }));
        tn.push(...ex('thumb'));
        const thumb = S.group([S.group(tn, { k: 0.004 })], { k: 0.009 });
        return { nodes: [S.group([...fingers, thumb], { fan: palmG, join: 0.002 })], frame: H, palm: palmG };
    }

    // ---- three.js rig ----
    // ---- layers ----
    // A layer's surface, skin weights and attributes, without three.js (so
    // also in a worker): { verts, ms: { mesh, weights }, parts: [{ name,
    // position, normal, skinIndex, skinWeight, look, color, index, groups:
    // [{ start, count, key }] }] }, every array typed.
    function build(sk, nodes, o = {}) {
        const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const t0 = now();
        let lo = o.min, hi = o.max;
        if (!lo) {
            [lo, hi] = Sdf.extent(nodes, o.pad || 0.004);
            if (o.clip) for (let a = 0; a < 3; a++) { lo[a] = Math.max(lo[a], o.clip[0][a]); hi[a] = Math.min(hi[a], o.clip[1][a]); }
        }
        const m = Sdf.mesh(nodes, { res: o.res || 0.005, min: lo, max: hi, lipschitz: o.lipschitz, steps: o.steps });
        const t1 = now();
        const names = sk.order, boneIndex = {};
        names.forEach((n, i) => { boneIndex[n] = i; });
        const { si, sw, dom } = weightsOf(m, o, names, boneIndex);
        const t2 = now();
        const nv = m.vcount;
        let look = null, color = null;
        if (o.look) {
            look = new Float32Array(nv);
            for (let v = 0; v < nv; v++) look[v] = o.look(si.subarray(v * 4, v * 4 + 4), sw.subarray(v * 4, v * 4 + 4), names, m.position[v * 3], m.position[v * 3 + 1], m.position[v * 3 + 2]);
        }
        if (o.color) {
            color = new Float32Array(nv * 3);
            for (let v = 0; v < nv; v++) color.set(o.color(m.position[v * 3], m.position[v * 3 + 1], m.position[v * 3 + 2], dom[v]), v * 3);
        }
        // Triangles by part (o.split) and by material.
        const byPart = new Map(), matKeys = Object.keys(o.materials || {});
        for (let i = 0; i < m.index.length; i += 3) {
            const a = m.index[i], b = m.index[i + 1], c = m.index[i + 2];
            const part = o.split ? o.split(dom[a].bone, dom[b].bone, dom[c].bone) : o.name || 'layer';
            const mk = (dom[a].mat === dom[b].mat || dom[a].mat === dom[c].mat) ? dom[a].mat : dom[b].mat;
            const key = matKeys.includes(mk) ? mk : (o.mat || matKeys[0]);
            if (!byPart.has(part)) byPart.set(part, new Map());
            const pm = byPart.get(part);
            if (!pm.has(key)) pm.set(key, []);
            pm.get(key).push(a, b, c);
        }
        const parts = [];
        for (const [name, pm] of byPart) {
            // Only the vertices this part uses.
            const remap = new Int32Array(nv).fill(-1), keep = [], idx = [], groups = [];
            for (const [key, tris] of pm) {
                const start = idx.length;
                for (const v of tris) { if (remap[v] < 0) { remap[v] = keep.length; keep.push(v); } idx.push(remap[v]); }
                groups.push({ start, count: idx.length - start, key });
            }
            const n = keep.length, pick = (src, k) => {
                if (!src) return null;
                const out = new src.constructor(n * k);
                for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) out[i * k + j] = src[keep[i] * k + j];
                return out;
            };
            parts.push({ name, position: pick(m.position, 3), normal: pick(m.normal, 3), skinIndex: pick(si, 4), skinWeight: pick(sw, 4),
                look: pick(look, 1), color: pick(color, 3), index: n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), groups });
        }
        return { verts: nv, ms: { mesh: Math.round(t1 - t0), weights: Math.round(t2 - t1), rest: Math.round(now() - t2) }, parts };
    }
    // The typed arrays of a built layer (to hand it over from a worker).
    const buffers = L => { const out = []; for (const p of L.parts) for (const k of ['position', 'normal', 'skinIndex', 'skinWeight', 'look', 'color', 'index']) if (p[k]) out.push(p[k].buffer); return out; };

    function weightsOf(m, o, names, boneIndex) {
        const W = o.weights || {}, nv = m.vcount;
        const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
        const acc = new Map(), soft0 = W.soft || 0.012, only = W.only ? new Set(W.only) : null;
        const fromLists = new Map();
        const dom = new Array(nv);
        for (let v = 0; v < nv; v++) {
            const x = m.position[v * 3], y = m.position[v * 3 + 1], z = m.position[v * 3 + 2];
            acc.clear();
            let list = m.lists[m.vlist[v]];
            if (W.from) {
                // Weights from other nodes (the body under a piece of gear).
                let fl = fromLists.get(m.vlist[v]);
                if (!fl) { fl = Sdf.prune(W.from, x, y, z, W.reach || 0.15); fromLists.set(m.vlist[v], fl); }
                list = fl;
            }
            let best = 1e9, bestMat = o.mat, bestTag = null;
            const ds = [];
            Sdf.leaves(list, x, y, z, (leaf, d, tag, mat, soft, e) => {
                if (Math.abs(e) < best) { best = Math.abs(e); bestMat = mat !== undefined ? mat : o.mat; bestTag = tag; }
                if (tag !== undefined && (!only || only.has(tag))) ds.push(d, boneIndex[tag], soft || soft0);
            });
            if (W.from) {
                // The material is still the layer's own.
                best = 1e9;
                Sdf.leaves(m.lists[m.vlist[v]], x, y, z, (leaf, d, tag, mat, soft, e) => { if (Math.abs(e) < best) { best = Math.abs(e); bestMat = mat !== undefined ? mat : o.mat; } });
            }
            if (W.bone) { si[v * 4] = boneIndex[W.bone]; sw[v * 4] = 1; dom[v] = { mat: bestMat, bone: W.bone }; continue; }
            let dmin = 1e9;
            for (let i = 0; i < ds.length; i += 3) dmin = Math.min(dmin, ds[i]);
            for (let i = 0; i < ds.length; i += 3) {
                const w = Math.exp(-(ds[i] - dmin) / ds[i + 2]);
                if (w < 1e-3) continue;
                acc.set(ds[i + 1], (acc.get(ds[i + 1]) || 0) + w);
            }
            const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
            let tot = 0; for (const e of top) tot += e[1];
            top.forEach((e, k) => { si[v * 4 + k] = e[0]; sw[v * 4 + k] = e[1] / tot; });
            if (!top.length) { si[v * 4] = 0; sw[v * 4] = 1; }
            dom[v] = { mat: bestMat, bone: top.length ? names[top[0][0]] : 'Hips', tag: bestTag };
        }
        return { si, sw, dom };
    }

    // Workers that build layers in parallel (render/rig/layer_worker.js):
    // each loads `scripts` (sdf.js, humanoid.js and the game's builder,
    // which offers lib.layer(...args) -> { sk, nodes, o }); run(lib, args)
    // resolves to the built layer. null where workers cannot run.
    function pool(scripts, n) {
        if (typeof Worker === 'undefined' || location.protocol === 'file:') return null;
        n = n || Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
        // Paths as the page gives them; the worker beside this file, with
        // the scripts' query (a cache-buster) if they have one.
        const urls = scripts.map(s => new URL(s, location.href).href);
        const me = urls.find(u => /humanoid\.js/.test(u)) || new URL('render/rig/humanoid.js', location.href).href;
        const workerUrl = new URL('layer_worker.js', me);
        workerUrl.search = new URL(me).search;
        const workers = [], idle = [], queue = [], pending = new Map();
        let seq = 0;
        for (let i = 0; i < n; i++) {
            const w = new Worker(workerUrl);
            w.postMessage({ scripts: urls });
            w.onmessage = e => {
                const { id, layer, error } = e.data, p = pending.get(id);
                pending.delete(id);
                if (error) p.reject(new Error(error)); else p.resolve(layer);
                idle.push(w); next();
            };
            workers.push(w); idle.push(w);
        }
        function next() {
            while (idle.length && queue.length) {
                const w = idle.pop(), job = queue.shift();
                w.postMessage(job);
            }
        }
        function run(lib, args) {
            return new Promise((resolve, reject) => {
                const id = ++seq;
                pending.set(id, { resolve, reject });
                queue.push({ id, lib, args }); next();
            });
        }
        const close = () => workers.forEach(w => w.terminate());
        return { run, close, size: n };
    }

    // ---- the rig (three.js) ----
    // rig(sk, from): with `from` (a built rig), a new skeleton wearing the
    // same meshes (geometry and materials shared) and copies of what its
    // bones carry: one person built, many in the world.
    function rig(sk, from) {
        const bones = {}, list = [], restWorld = {};
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qp = new THREE.Quaternion();
        const worldQ = n => {
            const f = sk.F[n];
            m4.makeBasis(new THREE.Vector3(...f.x), new THREE.Vector3(...f.y), new THREE.Vector3(...f.z));
            return new THREE.Quaternion().setFromRotationMatrix(m4);
        };
        const root = new THREE.Group();
        for (const n of sk.order) {
            const b = new THREE.Bone(); b.name = n;
            const par = sk.parent[n], wq = worldQ(n);
            if (!par) { b.position.fromArray(sk.J[n]); b.quaternion.copy(wq); root.add(b); }
            else {
                const pb = bones[par], pq = worldQ(par);
                const off = new THREE.Vector3(...sub(sk.J[n], sk.J[par])).applyQuaternion(qp.copy(pq).invert());
                b.position.copy(off); b.quaternion.copy(qp.copy(pq).invert().multiply(wq));
                pb.add(b);
            }
            b.userData.rest = b.quaternion.clone();
            b.userData.restPos = b.position.clone();
            bones[n] = b; list.push(b);
        }
        root.updateMatrixWorld(true);
        for (const n of sk.order) restWorld[n] = bones[n].matrixWorld.clone();
        const skeleton = new THREE.Skeleton(list);
        const boneIndex = {}; list.forEach((b, i) => { boneIndex[b.name] = i; });
        const meshes = {}, stats = { verts: 0, tris: 0, ms: 0, layers: {} };

        // A built layer (Humanoid.build, here or in a worker) as skinned
        // meshes, one per part, a material group per key.
        function add(name, L, materials = {}) {
            const out = {};
            for (const p of L.parts) {
                const geo = new THREE.BufferGeometry();
                geo.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
                geo.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3));
                geo.setAttribute('skinIndex', new THREE.BufferAttribute(p.skinIndex, 4));
                geo.setAttribute('skinWeight', new THREE.BufferAttribute(p.skinWeight, 4));
                if (p.look) geo.setAttribute('look', new THREE.BufferAttribute(p.look, 1));
                if (p.color) geo.setAttribute('color', new THREE.BufferAttribute(p.color, 3));
                geo.setIndex(new THREE.BufferAttribute(p.index, 1));
                const matList = p.groups.map(g => materials[g.key] || new THREE.MeshStandardMaterial({ color: 0x888888 }));
                p.groups.forEach((g, i) => geo.addGroup(g.start, g.count, i));
                const mesh = new THREE.SkinnedMesh(geo, matList.length === 1 ? matList[0] : matList);
                mesh.name = p.name; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
                mesh.userData.layer = name;
                root.add(mesh);
                mesh.bind(skeleton, new THREE.Matrix4());
                out[p.name] = mesh;
                stats.verts += p.position.length / 3; stats.tris += p.index.length / 3;
            }
            meshes[name] = out;
            stats.layers[name] = { verts: L.verts, ...L.ms };
            return out;
        }
        // Build a layer here and add it.
        const layer = (name, nodes, o = {}) => add(name, build(sk, nodes, o), o.materials);

        // A rigid object made in rest (world) coordinates, carried by a bone.
        function attach(n, obj) {
            obj.applyMatrix4(new THREE.Matrix4().copy(restWorld[n]).invert());
            bones[n].add(obj);
            obj.traverse(c => { if (c.isMesh) { c.castShadow = c.receiveShadow = true; } });
            return obj;
        }

        const e = new THREE.Euler(0, 0, 0, 'XZY'), dq = new THREE.Quaternion();
        function setJoint(n, x = 0, y = 0, z = 0) {
            const b = bones[n]; if (!b) return;
            if (sk.side(n) === 'R') { y = -y; z = -z; }
            e.set(x, y, z); dq.setFromEuler(e);
            b.quaternion.copy(b.userData.rest).multiply(dq);
        }
        function reset() {
            for (const b of list) { b.quaternion.copy(b.userData.rest); b.position.copy(b.userData.restPos); }
        }
        function pose(P, o = {}) {
            if (o.reset !== false) reset();
            for (const n in P) { const a = P[n]; setJoint(n, (a[0] || 0) * rad, (a[1] || 0) * rad, (a[2] || 0) * rad); }
        }
        // The hand as three parts (see the header).
        function grip(s, g = {}) {
            const P = PRE[s], curl = Array.isArray(g.curl) ? g.curl : FINGERS.map(() => g.curl || 0);
            const spread = g.spread || 0, fan = [10, 2, -6, -14];
            FINGERS.forEach((f, i) => {
                const c = curl[i];
                setJoint(P + 'Hand' + f + '1', c * 82 * rad, 0, fan[i] * spread * rad * (1 - c * 0.6));
                setJoint(P + 'Hand' + f + '2', c * 100 * rad);
                setJoint(P + 'Hand' + f + '3', c * 62 * rad);
            });
            const th = g.thumb || 0, tin = g.thumbIn || 0;
            setJoint(P + 'HandThumb1', tin * 38 * rad, tin * 25 * rad, 0);
            setJoint(P + 'HandThumb2', (th * 45 + tin * 10) * rad);
            setJoint(P + 'HandThumb3', th * 70 * rad);
        }

        if (from) {
            for (const src of from.root.children) {
                if (!src.isSkinnedMesh) continue;
                const mesh = new THREE.SkinnedMesh(src.geometry, src.material);
                mesh.name = src.name; mesh.frustumCulled = false;
                mesh.castShadow = src.castShadow; mesh.receiveShadow = src.receiveShadow;
                mesh.userData.layer = src.userData.layer;
                root.add(mesh);
                mesh.bind(skeleton, new THREE.Matrix4());
                (meshes[mesh.userData.layer] = meshes[mesh.userData.layer] || {})[mesh.name] = mesh;
            }
            for (const n of sk.order) for (const c of from.bones[n].children) if (!c.isBone) bones[n].add(c.clone());
            Object.assign(stats, from.stats);
        }
        return { root, bones, list, skeleton, restWorld, meshes, stats, add, layer, attach, setJoint, pose, grip, reset, boneIndex };
    }

    return { skeleton, anatomy, build, buffers, pool, rig, HAND, FINGERS, PRE };
})();
if (typeof module !== 'undefined') module.exports = Humanoid;
