// First-person arms from a Humanoid rig (sleeves and gloves, the rest of
// the body left out): posed every frame onto a view model's gun, each hand
// where the WeaponAnim pose puts it, turned and closed as that place asks
// (round the pistol grip with the trigger finger along the guard or on the
// trigger, under the handguard, round a magazine, pinching a charging
// handle, a flat palm for a slap ...), the arm reaching it by two-bone IK
// from its shoulder, the elbow out and down.
//
// Reusable: no game rules. create(rig, sk, opts) with a rig wearing only
// the arms' meshes (Characters.arms) and its skeleton. Its root goes into
// a frame that follows the camera (x right, y up, -z ahead: the view
// model's rig, Viewmodel.setArms), turned to face ahead with the right eye
// at that frame's origin.
// update(ctx), ctx: { gun (Object3D), anchor(name, out) (gun space, as the
//   view model resolves it), pose (WeaponAnim pose: left / right { a, b, t },
//   ads), style (the gun's: style.hands overrides the hand table by side and
//   anchor), dt }
// fire() a trigger pull.
// opts: see DEFAULTS. A hand entry: at (the palm's middle from the anchor,
// gun space), fingers (the way the hand points, wrist to knuckles), palm
// (the way the palm faces), wrist (palm middle to wrist joint, metres),
// grip { curl (one or per finger, index first), thumb, thumbIn, spread },
// view: directions in view space rather than the gun's (a point off screen),
// touch: the palm brought onto the gun, this far from its surface: found
// once per gun, when it is first held (its parts where they rest), by a ray
// from under the palm along the way it faces.
const FpArms = (() => {
    const T = { curl: [0.15, 0.78, 0.85, 0.9], thumb: 0.55, thumbIn: 0.55 };
    const DEFAULTS = {
        eye: [-0.032, 0.064, 0.08],      // the right eye from the Head joint (rest axes)
        // The shoulders (the Arm joints) moved from rest, view space; out of
        // reach of a hand (reach x the arm's length) one slides toward it.
        shoulder: { L: [0, 0, 0], R: [0, 0, 0] }, reach: 0.95,
        // Which way the elbows go (view space), and the share of the hand's
        // twist the forearm takes.
        elbow: { L: [-0.45, -1, 0.15], R: [0.7, -1, 0.3] }, twist: 0.5,
        // The trigger finger: along the guard, on the trigger (aimed, or
        // for `hold` s after a shot), pulled; how fast it moves.
        trigger: { off: 0.15, on: 0.38, pull: 0.55, hold: 0.6, rate: 30 },
        hands: {
            R: {
                gripR: { at: [0.028, -0.03, 0.01], fingers: [0, -0.34, -0.94], palm: [-1, 0, 0], wrist: 0.075, grip: T, trigger: true, touch: 0.017 },
                // A bolt knob or the pump's handle pinched from above.
                bolt: { at: [0.012, 0.03, 0.035], fingers: [-0.2, -0.3, -1], palm: [-0.5, -1, 0], wrist: 0.07, grip: { curl: 0.62, thumb: 0.5, thumbIn: 0.6 } },
                // A round between finger and thumb.
                port: { at: [0.03, 0.0, 0.04], fingers: [-0.4, -0.2, -1], palm: [-1, -0.3, 0], wrist: 0.07, grip: { curl: [0.45, 0.7, 0.8, 0.85], thumb: 0.5, thumbIn: 0.7 } },
                pouchR: { at: [0, 0, 0], fingers: [0, -1, -0.3], palm: [-1, 0, 0], wrist: 0.07, grip: { curl: 0.6, thumb: 0.5, thumbIn: 0.5 }, view: true },
                default: 'gripR'
            },
            L: {
                // Under the handguard, palm up, fingers round its far side.
                gripL: { at: [0, -0.03, 0.02], fingers: [0.6, 0, -0.8], palm: [0, 1, 0], wrist: 0.07, grip: { curl: [0.62, 0.68, 0.74, 0.8], thumb: 0.35, thumbIn: 0.2, spread: 0.15 }, touch: 0.017 },
                // Round the magazine from its left, palm on it, fingers round its front.
                magwell: { at: [-0.03, -0.055, 0.005], fingers: [0.15, -0.25, -1], palm: [1, 0, 0], wrist: 0.07, grip: { curl: [0.62, 0.7, 0.76, 0.82], thumb: 0.3, thumbIn: 0.55 }, touch: 0.017 },
                // A charging handle or slide pinched.
                bolt: { at: [-0.01, 0.035, 0.03], fingers: [0.3, -0.2, -1], palm: [0.4, -1, 0], wrist: 0.07, grip: { curl: 0.66, thumb: 0.55, thumbIn: 0.6 } },
                // A flat palm (a slap on a bolt catch).
                release: { at: [-0.035, 0.0, 0.0], fingers: [0, 0.25, -1], palm: [1, 0, 0], wrist: 0.07, grip: { curl: 0.12, thumb: 0.1, thumbIn: 0.1 } },
                // Pushing a round into the loading port from below.
                port: { at: [0, -0.045, 0.035], fingers: [0.35, 0, -1], palm: [0, 1, 0], wrist: 0.07, grip: { curl: [0.45, 0.62, 0.7, 0.78], thumb: 0.45, thumbIn: 0.6 } },
                ejPort: { at: [0.02, 0.04, 0.03], fingers: [0.5, -0.2, -1], palm: [0, -1, 0], wrist: 0.07, grip: { curl: [0.45, 0.62, 0.7, 0.78], thumb: 0.45, thumbIn: 0.6 } },
                // An inspection: the receiver held from under or the side.
                under: { at: [0, -0.035, 0.03], fingers: [0.5, 0, -0.85], palm: [0, 1, 0], wrist: 0.07, grip: { curl: [0.45, 0.52, 0.6, 0.66], thumb: 0.3, thumbIn: 0.2 }, touch: 0.017 },
                side: { at: [-0.03, 0, 0.02], fingers: [0, 0.2, -1], palm: [1, 0, 0], wrist: 0.07, grip: { curl: 0.3, thumb: 0.25, thumbIn: 0.3 }, touch: 0.017 },
                pouch: { at: [0, 0, 0], fingers: [0, -1, -0.3], palm: [1, 0, 0], wrist: 0.07, grip: { curl: 0.7, thumb: 0.4, thumbIn: 0.55 }, view: true },
                default: 'gripL'
            }
        },
        // Anchors that take another's entry.
        same: { magwellLow: 'magwell', boltOff: 'bolt', boltUp: 'bolt', releaseOff: 'release', portLow: 'port', ejPortOff: 'ejPort' }
    };
    const PRE = { L: 'Left', R: 'Right' };

    function create(rig, sk, opts = {}) {
        const o = merge(DEFAULTS, opts), B = rig.bones, root = rig.root;
        const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion(), m4 = new THREE.Matrix4();
        // Rest frames (rig space) and the arms' lengths.
        const restQ = {};
        for (const n of sk.order) {
            const f = sk.F[n];
            restQ[n] = new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(V().fromArray(f.x), V().fromArray(f.y), V().fromArray(f.z)));
        }
        const J = n => V().fromArray(sk.J[n]);
        const L1 = J('LeftArm').distanceTo(J('LeftForeArm')), L2 = J('LeftForeArm').distanceTo(J('LeftHand'));
        // Facing ahead (the rig faces +z), the right eye at the origin.
        root.rotation.set(0, Math.PI, 0);
        const eyeRest = J('Head').add(V().fromArray(o.eye));
        root.position.copy(eyeRest).applyQuaternion(root.quaternion).negate();
        root.updateMatrix();
        const viewQ = root.quaternion.clone().invert();    // view space -> rig space (directions)
        // The shoulders' joints and turns at rest (the Arm bones hang off them).
        const shJ = { L: J('LeftShoulder'), R: J('RightShoulder') };
        const shInv = { L: restQ.LeftShoulder.clone().invert(), R: restQ.RightShoulder.clone().invert() };

        const csQ = {};
        function setCS(n, q) {
            const p = sk.parent[n];
            B[n].quaternion.copy(p ? Qn().copy(csQ[p] || restQ[p]).invert().multiply(q) : q);
            csQ[n] = (csQ[n] || Qn()).copy(q);
        }
        const basisQ = (x, y, z, out) => out.setFromRotationMatrix(m4.makeBasis(x, y, z));

        // Where a hand goes for an anchor: its wrist joint and turn (rig
        // space) and its grip.
        const gunM = new THREE.Matrix4(), gunQ = Qn(), tq = Qn(), ts = V();
        const fp = V(), hy = V(), hz = V(), hx = V();
        const entryOf = (s, name, style) => {
            const own = style && style.hands && style.hands[s];
            for (let n = name, i = 0; i < 3 && n; i++) {
                if (own && own[n]) return own[n];
                if (o.hands[s][n]) return o.hands[s][n];
                n = o.same[n];
            }
            return (own && own[o.hands[s].default]) || o.hands[s][o.hands[s].default];
        };
        // Where each touching palm goes on a gun (gun space, from the anchor).
        const touched = new WeakMap(), ray = new THREE.Raycaster(), ro = V(), rd = V(), rq = Qn();
        const shown = ob => { for (let x = ob; x; x = x.parent) if (!x.visible) return false; return true; };
        function touch(gun, s, name, E, anchor) {
            let m = touched.get(gun);
            if (!m) touched.set(gun, m = {});
            const key = s + name;
            if (key in m) return m[key];
            const a = anchor(name, V()), p = V().fromArray(E.at).add(a), n = V().fromArray(E.palm).normalize();
            ro.copy(p).addScaledVector(n, -0.12).applyMatrix4(gun.matrixWorld);
            rd.copy(n).applyQuaternion(gun.getWorldQuaternion(rq));
            ray.set(ro, rd); ray.far = 0.25;
            const hit = ray.intersectObject(gun, true).find(h => shown(h.object));
            m[key] = hit ? gun.worldToLocal(hit.point.clone()).addScaledVector(n, -E.touch).sub(a) : null;
            return m[key];
        }
        function frameOf(s, name, ctx, out) {
            const E = entryOf(s, name, ctx.style);
            const off = E.touch && !E.view ? touch(ctx.gun, s, name, E, ctx.anchor) : null;
            ctx.anchor(name, fp).add(off || ts.fromArray(E.at)).applyMatrix4(gunM);
            const q = E.view ? viewQ : gunQ;
            hy.fromArray(E.fingers).normalize().applyQuaternion(q);
            hz.fromArray(E.palm).applyQuaternion(q);
            hz.addScaledVector(hy, -hz.dot(hy)).normalize();
            hx.crossVectors(hy, hz);
            basisQ(hx, hy, hz, out.q);
            out.w.copy(fp).addScaledVector(hy, -(E.wrist || 0.07));
            const g = E.grip || {}, c = g.curl || 0;
            for (let i = 0; i < 4; i++) out.curl[i] = Array.isArray(c) ? c[i] : c;
            out.thumb = g.thumb || 0; out.thumbIn = g.thumbIn || 0; out.spread = g.spread || 0;
            out.trigger = E.trigger ? 1 : 0;
            return out;
        }
        const mkF = () => ({ w: V(), q: Qn(), curl: [0, 0, 0, 0], thumb: 0, thumbIn: 0, spread: 0, trigger: 0 });
        const fa = mkF(), fb = mkF();
        function handTarget(s, h, ctx) {
            frameOf(s, h.a, ctx, fa);
            if (h.t > 0 && h.b !== h.a) {
                const t = Math.min(1, h.t);
                frameOf(s, h.b, ctx, fb);
                fa.w.lerp(fb.w, t); fa.q.slerp(fb.q, t);
                for (let i = 0; i < 4; i++) fa.curl[i] += (fb.curl[i] - fa.curl[i]) * t;
                for (const k of ['thumb', 'thumbIn', 'spread', 'trigger']) fa[k] += (fb[k] - fa[k]) * t;
            }
            return fa;
        }

        // Two-bone IK from shoulder a to wrist c, the elbow toward pole
        // (as BodyAnim: the forearm folds toward the upper arm's +z), the
        // forearm taking `twist` of the hand's turn about it.
        const ik = { d: V(), t: V(), b: V(), e: V(), y1: V(), z1: V(), x1: V(), y2: V(), z2: V(), x2: V(), hx: V(), qa: Qn(), qb: Qn() };
        function arm(s, a, c, pole, handQ) {
            const P = PRE[s], d = ik.d.subVectors(c, a);
            let dist = d.length();
            const dir = d.divideScalar(dist || 1);
            dist = THREE.MathUtils.clamp(dist, Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
            const along = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - along * along));
            const bend = ik.t.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
            const b = ik.b.copy(a).addScaledVector(dir, along).addScaledVector(bend, h);
            const end = ik.e.copy(a).addScaledVector(dir, dist);
            const y1 = ik.y1.subVectors(b, a).normalize(), y2 = ik.y2.subVectors(end, b).normalize();
            const z1 = ik.z1.copy(y2).addScaledVector(y1, -y2.dot(y1));
            if (z1.lengthSq() < 1e-8) z1.copy(bend).multiplyScalar(-1);
            z1.normalize();
            const x1 = ik.x1.crossVectors(y1, z1);
            setCS(P + 'Arm', basisQ(x1, y1, z1, ik.qa));
            // The forearm: square to the elbow's hinge, then turned about its
            // own length toward the hand's twist.
            const x2 = ik.x2.copy(x1), z2 = ik.z2.crossVectors(x2, y2);
            const hxv = ik.hx.set(1, 0, 0).applyQuaternion(handQ);
            hxv.addScaledVector(y2, -hxv.dot(y2));
            if (hxv.lengthSq() > 1e-8) {
                const ang = Math.atan2(ik.t.crossVectors(x2, hxv).dot(y2), x2.dot(hxv)) * o.twist;
                const r = tq.setFromAxisAngle(y2, ang);
                x2.applyQuaternion(r); z2.applyQuaternion(r);
            }
            setCS(P + 'ForeArm', basisQ(x2, y2, z2, ik.qb));
            setCS(P + 'Hand', handQ);
        }

        const st = { trig: 0, shot: 9, gun: null }, sh = V(), pole = V(), hq = Qn();
        function update(ctx) {
            const { gun, pose } = ctx, dt = ctx.dt || 0;
            root.updateMatrixWorld();
            // A gun not held before: its palms found now, while it rests.
            if (gun !== st.gun) {
                st.gun = gun;
                for (const s of ['L', 'R']) {
                    const own = ctx.style && ctx.style.hands && ctx.style.hands[s];
                    for (const name of new Set([...Object.keys(o.hands[s]), ...Object.keys(own || {})])) {
                        const E = name !== 'default' && entryOf(s, name, ctx.style);
                        if (E && E.touch && !E.view) touch(gun, s, name, E, ctx.anchor);
                    }
                }
            }
            gunM.copy(root.matrixWorld).invert().multiply(gun.matrixWorld);
            gunM.decompose(ts, gunQ, fp);
            st.shot += dt;
            const Tr = o.trigger;
            const want = st.shot < 0.06 ? Tr.pull : (pose.ads > 0.5 || st.shot < Tr.hold) ? Tr.on : Tr.off;
            st.trig += (want - st.trig) * (1 - Math.exp(-dt * Tr.rate));
            for (const s of ['L', 'R']) {
                const P = PRE[s], f = handTarget(s, s === 'L' ? pose.left : pose.right, ctx);
                // The shoulder, slid toward the hand when it is out of reach.
                sh.fromArray(sk.J[P + 'Arm']).add(ts.fromArray(o.shoulder[s]).applyQuaternion(viewQ));
                const far = sh.distanceTo(f.w), max = o.reach * (L1 + L2);
                if (far > max) sh.sub(f.w).multiplyScalar(max / far).add(f.w);
                B[P + 'Arm'].position.copy(sh).sub(shJ[s]).applyQuaternion(shInv[s]);
                pole.fromArray(o.elbow[s]).applyQuaternion(viewQ);
                arm(s, sh, f.w, pole, hq.copy(f.q));
                const curl = f.curl.slice();
                if (f.trigger > 0) curl[0] += (st.trig - curl[0]) * f.trigger;
                rig.grip(s, { curl, thumb: f.thumb, thumbIn: f.thumbIn, spread: f.spread });
            }
        }

        return {
            root, update,
            fire() { st.shot = 0; },
            set visible(v) { root.visible = v; }, get visible() { return root.visible; }
        };
    }

    function merge(a, b) {
        const out = Array.isArray(a) ? [...a] : { ...a };
        for (const k in b) out[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? merge(a[k], b[k]) : b[k];
        return out;
    }

    return { create, DEFAULTS };
})();
