// A third-person body for a Humanoid rig, posed every frame from a state:
// walking (a gait cycle, feet planted by two-bone IK, hips bobbing),
// crouched (kneeling on the right knee when still), leaning, a long gun
// shouldered with its sight on the line from the right eye (held lower
// when not aiming, across the chest when sprinting), both hands on its
// grips by IK, fingers closed round them; a kick per shot, a flinch per
// hit, a reload (the left hand to the magazine well, down to a pouch and
// back), and a fall when killed.
//
// Reusable: no game rules. create(rig, sk, opts) with the rig and skeleton
// from Humanoid; setGun(obj) gives it a gun laid along -z with the grip at
// the origin and anchors gripR, gripL, magwell (and a part named `mag`),
// which it parents to the rig's root. The rig faces +z in its own space
// (left +x); the state's yaw (degrees, 0 facing -z, > 0 turned left) and
// position place it.
//
// update(dt, s), s: { x, y, z, yaw, pitch, vx, vz, crouch 0..1, lean -1..1,
//   sprint, ads 0..1, onGround, alive, dead (seconds since killed),
//   fall { x, z } (the killing bullet's direction), reload (0..1 or -1),
//   magOut / magIn (the reload's marks, 0..1) }
// fire() a shot's kick; hit(dirX, dirZ) a flinch away from a bullet.
// opts: see DEFAULTS.
const BodyAnim = (() => {
    const DEFAULTS = {
        cycle: [0.8, 0.3],     // gait cycle (two steps), metres: a + b * speed
        stride: 0.25,          // each foot's swing either way, share of the cycle
        lift: 0.11, bob: 0.03, walkDrop: 0.035, stillDrop: 0.012,
        stance: 18,            // hips turned right of the aim (degrees), the spine back
        feet: { width: 0.115, ahead: 0.1, behind: 0.08, out: 9 },
        crouch: { hips: 0.43, back: 0.06, pitch: 16, kneel: [0.12, 0.31], plant: 0.33 },
        // Leaning: the hips out `hips` m, the upper body over `roll` degrees
        // as one piece from the waist (shares of it at the Hips, Spine,
        // Spine1, Spine2; none higher, so the neck and head stay in line),
        // the gun turned `cant` degrees about its bore the same way.
        lean: { hips: 0.12, roll: 24, share: [0.35, 0.45, 0.2, 0], cant: 11, toEye: 0.8 },
        // Running: the body leans forward `lean` degrees from the hips
        // (going ahead faster than `from` m/s, all of it at `full`), the
        // neck and head taking it back; each step the shoulders swing round
        // `sway` degrees (the one over the foot behind comes forward), the
        // hips `hips` the other way and the chest rolls `roll` toward the
        // foot on the ground; `aimed` of the swing while aiming. The head
        // stays on the aim.
        run: { lean: 8, from: 1.5, full: 4.8, sway: 10, hips: 5, roll: 2.5, aimed: 0.4, share: [0.3, 0.35, 0.35] },
        aim: [0.22, 0.24, 0.24, 0.15, 0.15],   // shares of the aim's pitch: Spine, Spine1, Spine2, Neck, Head
        twist: [0.2, 0.2, 0.2],                // shares of the stance's yaw turned back by Spine, Spine1, Spine2 (the chest stays a little bladed)
        aimLean: 7, aimHips: 0.05,             // aiming: the body leans in (degrees at the hips), the hips forward (metres)
        shrug: 7, reach: 12,                   // aiming: the right shoulder comes up, the left forward (degrees)
        eye: [-0.032, 0.064, 0.08],            // the right eye from the Head joint (rest axes)
        pocket: [0.06, 0.025, 0.04],           // the shoulder pocket from the right shoulder joint (in, up, ahead)
        buttBelowBore: 0.02,                   // the butt pad's middle under the bore line
        weld: { over: 0.012, max: [8, 20, 16] },   // the eye brought down toward the sight line by Spine2, Neck, Head (at most degrees each)
        sightBelowEye: 0.012,
        ready: { pitch: -24, drop: 0.07, yaw: 6 },
        sprint: { pitch: -38, drop: 0.16, yaw: 48, roll: -30, lean: 9, pocket: [0.08, -0.12, 0.08] },
        noStock: 0.45,                         // eye to sight with a pistol, metres
        kick: { back: 0.035, rise: 5, rate: 16 },
        flinch: { angle: 9, rate: 9 },
        handR: { palm: [0.028, -0.03, 0.01], down: 20, wrist: 0.075 },
        handL: { palm: [0, -0.038, 0.07], toward: 0.6, wrist: 0.07 },
        gripR: { curl: [0.22, 0.78, 0.85, 0.9], thumb: 0.55, thumbIn: 0.55 },
        gripL: { curl: [0.5, 0.58, 0.64, 0.7], thumb: 0.35, thumbIn: 0.2, spread: 0.2 },
        elbowR: [-0.45, -0.6, -0.1], elbowL: [0.25, -0.8, 0.15],
        reloadPouch: [0.1, 1.08, 0.17],        // where the left hand fetches a magazine (standing, character space)
        fall: { buckle: 0.3, time: 0.85, pivot: 0.14, angle: 86, gun: 55 },   // gun: how far its muzzle drops (degrees)
        ease: 9
    };

    function create(rig, sk, opts = {}) {
        const o = merge(DEFAULTS, opts), B = rig.bones;
        const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion();
        const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
        const m4 = new THREE.Matrix4();
        // Rest frames in the rig's space.
        const restQ = {}, len = n => new THREE.Vector3().fromArray(sk.J[n]);
        for (const n of sk.order) {
            const f = sk.F[n];
            m4.makeBasis(new THREE.Vector3(...f.x), new THREE.Vector3(...f.y), new THREE.Vector3(...f.z));
            restQ[n] = new THREE.Quaternion().setFromRotationMatrix(m4);
        }
        const seg = (a, b) => len(a).distanceTo(len(b));
        const ARM = { l1: seg('LeftArm', 'LeftForeArm'), l2: seg('LeftForeArm', 'LeftHand') };
        const LEG = { l1: seg('LeftUpLeg', 'LeftLeg'), l2: seg('LeftLeg', 'LeftFoot') };
        const hipsRest = len('Hips');

        // Per-frame state.
        const st = { phase: 0, move: 0, crouch: 0, sprint: 0, ads: 0, lean: 0, kick: 0, flinch: V(), still: 1, aimPitch: 0, limp: 0, first: true, spd: 1, mx: 0, mz: 0, run: 0 };
        const csQ = {}, csP = {};
        let gun = null, G = null;

        // The gun's points in its own space: grips, well, sight, the butt.
        function setGun(obj) {
            if (gun) rig.root.remove(gun);
            gun = obj;
            if (!gun) { G = null; return; }
            gun.position.set(0, 0, 0); gun.quaternion.identity(); gun.updateMatrixWorld(true);
            const inv = new THREE.Matrix4().copy(gun.matrixWorld).invert(), a = {};
            gun.traverse(c => { if (c.name) a[c.name] = c; });
            const at = name => a[name] ? new THREE.Vector3().setFromMatrixPosition(a[name].matrixWorld).applyMatrix4(inv) : null;
            const box = new THREE.Box3().setFromObject(gun);
            const sight = at('sight') || new THREE.Vector3(0, 0.07, -0.2), muzzle = at('muzzle');
            G = { gripR: at('gripR') || V(), gripL: at('gripL') || new THREE.Vector3(0, 0, -0.3), magwell: at('magwell') || new THREE.Vector3(0, -0.03, -0.12),
                sight, butt: box.max.z, buttY: (muzzle ? muzzle.y : sight.y - 0.07) - o.buttBelowBore, stock: box.max.z > 0.12, mag: a.mag || null };
            rig.root.add(gun);
        }

        // ---- small helpers ----
        const q1 = Qn(), q2 = Qn(), q3 = Qn(), v1 = V(), v2 = V(), v3 = V(), v4 = V();
        const axisQ = (axis, deg, out = Qn()) => out.setFromAxisAngle(axis, deg * Math.PI / 180);
        // Set bone n's local rotation so its rig-space rotation is q.
        function setCS(n, q) {
            const p = sk.parent[n];
            B[n].quaternion.copy(p ? q1.copy(csQ[p]).invert().multiply(q) : q);
            csQ[n] = (csQ[n] || Qn()).copy(q);
        }
        // Rig-space rotation and joint position of n from its parent's (call top-down).
        function fk(n) {
            const p = sk.parent[n], b = B[n];
            if (!p) { csQ[n] = (csQ[n] || Qn()).copy(b.quaternion); csP[n] = (csP[n] || V()).copy(b.position); return; }
            csQ[n] = (csQ[n] || Qn()).copy(csQ[p]).multiply(b.quaternion);
            csP[n] = (csP[n] || V()).copy(b.position).applyQuaternion(csQ[p]).add(csP[p]);
        }
        // Turn bone n by rig-space rotation r about its joint.
        function turn(n, r) {
            const p = sk.parent[n];
            const cur = q2.copy(csQ[p]).multiply(B[n].quaternion);
            setCS(n, q3.copy(r).multiply(cur));
        }
        const basisQ = (x, y, z, out) => out.setFromRotationMatrix(m4.makeBasis(x, y, z));

        // Two-bone IK: joints a (root, set), c wanted, the bend toward pole.
        // sign +1: the second bone folds toward the first's +z (elbows);
        // -1: toward its -z (knees).
        const ik = { b: V(), y1: V(), z1: V(), x1: V(), y2: V(), z2: V(), x2: V(), d: V(), t: V(), qa: Qn(), qb: Qn() };
        function twoBone(n1, n2, a, c, pole, l1, l2, sign) {
            const d = ik.d.subVectors(c, a);
            let dist = d.length();
            const dir = d.divideScalar(dist || 1);
            dist = THREE.MathUtils.clamp(dist, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
            const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
            const bend = ik.t.subVectors(pole, a);
            bend.addScaledVector(dir, -bend.dot(dir)).normalize();
            const b = ik.b.copy(a).addScaledVector(dir, along).addScaledVector(bend, h);
            const end = v4.copy(a).addScaledVector(dir, dist);
            const y1 = ik.y1.subVectors(b, a).normalize(), y2 = ik.y2.subVectors(end, b).normalize();
            // First bone's +z: toward where the second goes (elbow), away from it (knee).
            const z1 = ik.z1.copy(y2).addScaledVector(y1, -y2.dot(y1));
            if (z1.lengthSq() < 1e-8) z1.copy(bend).multiplyScalar(-1);
            z1.normalize().multiplyScalar(sign);
            const x1 = ik.x1.crossVectors(y1, z1);
            const x2 = ik.x2.copy(x1).multiplyScalar(sign), z2 = ik.z2.crossVectors(x2, y2);
            setCS(n1, basisQ(x1, y1, z1, ik.qa));
            fk(n2);
            setCS(n2, basisQ(x2, y2, z2, ik.qb));
            return end;
        }

        // ---- the pose ----
        const gunQ = Qn(), gunP = V(), aimF = V(), eye = V(), pocket = V(), tmpQ = Qn(), dropQ = Qn();
        const wrist = V(), hy = V(), hz = V(), hx = V(), handQ = Qn(), pole = V(), foot = V(), footQ = Qn(), fallQ = Qn(), chest = Qn();

        function update(dt, s) {
            const k = 1 - Math.exp(-dt * o.ease);
            const speed = Math.hypot(s.vx || 0, s.vz || 0);
            const ya = s.yaw * Math.PI / 180, cy = Math.cos(ya), sy = Math.sin(ya);
            // Velocity in the rig's space: +z ahead, +x to the left.
            const vF = -(s.vx || 0) * sy - (s.vz || 0) * cy, vR = (s.vx || 0) * cy - (s.vz || 0) * sy;
            // Down, it no longer walks, whatever velocity it still carries:
            // the stride it had closes up as the knees give (its feet drawn
            // in under it, so neither swings into the ground as it goes
            // over), and then they stay put.
            const down = s.alive === false && !st.first;
            const moving = s.onGround !== false && speed > 0.25 ? 1 : 0;
            const ahead = down ? 0 : smooth(o.run.from, o.run.full, vF) * moving;
            if (st.first) { st.crouch = s.crouch; st.sprint = s.sprint ? 1 : 0; st.ads = s.ads; st.lean = s.lean; st.aimPitch = s.pitch; st.still = 1 - moving; st.run = ahead; st.first = false; }
            if (!down) {
                st.move += (Math.min(1, speed / 1.5) * moving - st.move) * k;
                st.still += ((1 - moving) - st.still) * (1 - Math.exp(-dt * 4));
                // The way it walks, in rig space (+z ahead, +x left), unit
                // (zero standing), and how fast (1 standing).
                const spd = speed || 1;
                st.spd = spd; st.mz = vF / spd; st.mx = -vR / spd;
                const C = o.cycle[0] + o.cycle[1] * speed;
                st.phase = (st.phase + (moving ? speed / C : 0) * dt * Math.PI * 2) % (Math.PI * 2);
            } else st.move *= Math.exp(-dt * 3 / o.fall.buckle);
            st.run += (ahead - st.run) * k;
            st.crouch += (s.crouch - st.crouch) * k;
            st.sprint += ((s.sprint ? 1 : 0) - st.sprint) * k;
            st.ads += ((s.alive === false ? 0 : s.ads) - st.ads) * Math.min(1, k * 1.5);
            st.limp = s.alive === false ? smooth(0, o.fall.buckle * 1.5, s.dead || 0) : 0;
            st.lean += (s.lean - st.lean) * k;
            st.aimPitch = s.pitch;
            st.kick *= Math.exp(-dt * o.kick.rate);
            st.flinch.multiplyScalar(Math.exp(-dt * o.flinch.rate));

            rig.reset();
            const root = rig.root;
            root.position.set(s.x, s.y, s.z);
            root.quaternion.setFromAxisAngle(Y, ya + Math.PI);

            const cr = st.crouch, kneel = cr * st.still, lean = st.lean, sprint = st.sprint;
            // Hips: down when walking or crouched, sideways with a lean.
            const bob = o.bob * Math.pow(Math.cos(st.phase), 2) * st.move;
            // Killed, the knees give first.
            const dead = s.alive ? 0 : smooth(0, o.fall.buckle, s.dead || 0) * (1 - 0.6 * smooth(o.fall.buckle * 0.4, o.fall.time, s.dead || 0));
            const hipsY = hipsRest.y - o.stillDrop - (o.walkDrop - o.stillDrop) * st.move - bob - o.crouch.hips * cr - 0.25 * dead;
            const stance = o.stance * (1 - sprint) * (1 - st.move * 0.5), aimLean = o.aimLean * st.ads * (1 - sprint);
            // Running: leaning forward, the shoulders swinging round with
            // the steps (the left forward as the right foot is), the hips
            // the other way, the chest rolling onto the foot on the ground.
            const Rn = o.run, swing = st.move * (1 - (1 - Rn.aimed) * st.ads), cph = Math.cos(st.phase);
            const runLean = Rn.lean * st.run, sway = -Rn.sway * cph * swing, hipSway = Rn.hips * cph * swing, roll = Rn.roll * Math.sin(st.phase) * swing;
            B.Hips.position.set(-lean * o.lean.hips, hipsY, hipsRest.z - o.crouch.back * kneel + o.aimHips * st.ads * (1 - sprint) * (1 - kneel));
            const hq = axisQ(Y, -stance + hipSway, Qn());
            hq.multiply(axisQ(X, o.crouch.pitch * cr + o.sprint.lean * sprint + aimLean + runLean, q1));
            hq.multiply(axisQ(Z, o.lean.roll * o.lean.share[0] * lean, q2));
            B.Hips.quaternion.copy(hq).multiply(B.Hips.userData.rest);
            fk('Hips');

            // The spine turns back to the aim, takes the aim's pitch (and
            // makes up the hips' lean forward, but for running's, which the
            // neck and head make up), the lean's roll, the run's swing (the
            // neck and head turning back from it), a flinch.
            const pitchNeed = st.aimPitch * (1 - sprint * 0.6) + o.crouch.pitch * cr + o.sprint.lean * sprint + aimLean;
            const spine = ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head'];
            spine.forEach((n, i) => {
                fk(n);
                const r = Qn();
                if (i < 3) r.multiply(axisQ(Y, stance * o.twist[i] + (sway - hipSway) * Rn.share[i], q1));
                else r.multiply(axisQ(Y, -sway * 0.5, q1));
                r.multiply(axisQ(X, -pitchNeed * o.aim[i] - (i < 3 ? 0 : runLean * 0.5), q1));
                if (i < 3) r.multiply(axisQ(Z, o.lean.roll * o.lean.share[i + 1] * lean + roll * Rn.share[i], q1));
                else r.multiply(axisQ(Z, -roll * 0.5, q1));
                if (i < 2 && st.flinch.lengthSq() > 1e-6) r.multiply(axisQ(v1.copy(st.flinch).normalize(), st.flinch.length() * o.flinch.angle * 0.5, q1));
                turn(n, r);
            });
            // How the chest has turned from rest: offsets fixed to the chest turn with it.
            chest.copy(csQ.Spine2).multiply(q1.copy(restQ.Spine2).invert());
            // Holding a gun up, the right shoulder comes up under the butt and the left forward.
            const hold = (1 - sprint) * (G ? 1 : 0);
            for (const s2 of ['Left', 'Right']) {
                fk(s2 + 'Shoulder');
                const R = s2 === 'Right';
                const up = (R ? -o.shrug * st.ads : 0) * hold, fwd = (R ? 0 : -o.reach * (0.5 + 0.5 * st.ads)) * hold;
                if (up || fwd) turn(s2 + 'Shoulder', q3.copy(axisQ(v1.set(0, 0, 1).applyQuaternion(chest), up, q1)).multiply(axisQ(v2.set(0, 1, 0).applyQuaternion(chest), fwd, q2)));
                fk(s2 + 'Arm');
            }
            eyeNow();

            if (G) placeGun(s);
            pose(s, cr, kneel);
            if (!s.alive) fall(s);
        }

        // Where the right eye is, from the head as posed.
        function eyeNow() {
            eye.fromArray(o.eye).applyQuaternion(q1.copy(csQ.Head).multiply(q2.copy(restQ.Head).invert())).add(csP.Head);
            return eye;
        }

        // The gun: bore along the aim (lower when ready, across the chest
        // sprinting), the butt in the shoulder pocket, and the head brought
        // down onto the stock so the eye looks along the sight (a pistol,
        // with no stock, is held out with its sight under the eye).
        function placeGun(s) {
            const ready = 1 - st.ads, sprint = st.sprint;
            let pitch = st.aimPitch + o.ready.pitch * ready * (1 - sprint) + (o.sprint.pitch - st.aimPitch) * sprint + o.kick.rise * st.kick;
            const yaw = o.ready.yaw * ready * (1 - sprint) + o.sprint.yaw * sprint;
            const reload = s.reload >= 0 ? Math.sin(Math.min(1, s.reload) * Math.PI) : 0;
            pitch -= 14 * reload + o.fall.gun * st.limp;
            gunQ.copy(axisQ(X, -pitch, q1)).multiply(axisQ(Y, yaw, q2)).multiply(axisQ(Y, 180, q3))
                .multiply(axisQ(Z, o.sprint.roll * sprint + 22 * reload + o.lean.cant * st.lean * (1 - sprint), q2));
            const f = aimF.set(0, 0, -1).applyQuaternion(gunQ);
            if (G.stock) {
                pocket.fromArray(o.sprint.pocket).multiplyScalar(sprint).add(v2.fromArray(o.pocket)).applyQuaternion(chest).add(csP.RightArm);
                gunP.copy(pocket).sub(v3.set(0, G.buttY, G.butt).applyQuaternion(gunQ));
            } else {
                const drop = o.sightBelowEye + o.ready.drop * ready * (1 - sprint) + o.sprint.drop * sprint + 0.04 * reload;
                gunP.copy(eye); gunP.y -= drop;
                gunP.addScaledVector(f, o.noStock).sub(v3.copy(G.sight).applyQuaternion(gunQ));
            }
            gunP.addScaledVector(f, -o.kick.back * st.kick);
            // Leaning and aiming, the gun comes to the eye (the stock sliding
            // on the shoulder, lean.toEye of the way) rather than the head
            // bending over to the gun, so the head stays in line with the
            // body leaning.
            const toEye = G.stock ? o.lean.toEye * Math.min(1, Math.abs(st.lean)) * st.ads * (1 - sprint) * (1 - reload) : 0;
            if (toEye > 1e-3) {
                const d = v3.copy(G.sight).applyQuaternion(gunQ).add(gunP);
                d.y += o.weld.over;
                d.subVectors(eyeNow(), d); d.addScaledVector(f, -d.dot(f));
                gunP.addScaledVector(d, toEye);
            }
            gun.position.copy(gunP); gun.quaternion.copy(gunQ);
            if (G.mag) G.mag.visible = !(s.reload >= 0 && s.reload > (s.magOut ?? 0.3) && s.reload < (s.magIn ?? 0.7));
            if (G.stock) weld(f, st.ads * (1 - sprint) * (1 - reload));
        }
        // Turn the upper back, neck and head (each its share, at most
        // weld.turn degrees a pass) to bring the eye onto the sight's line.
        const WELD = ['Spine2', 'Neck', 'Head'], wv = V(), wd = V(), wr = V(), wq = Qn(), used = [0, 0, 0];
        function weld(f, w) {
            if (w < 0.01) return;
            const line = wv.copy(G.sight).applyQuaternion(gunQ).add(gunP);
            line.y += o.weld.over;
            used.fill(0);
            for (let it = 0; it < 2; it++)
                WELD.forEach((n, i) => {
                    // From the eye to the line, square to it; the turn about
                    // joint n that moves the eye that way, within its share.
                    const d = wd.subVectors(line, eyeNow());
                    d.addScaledVector(f, -d.dot(f)).multiplyScalar(w);
                    const r = wr.subVectors(eye, csP[n]), rl2 = r.lengthSq(), om = r.cross(d).divideScalar(Math.max(1e-6, rl2));
                    const a = Math.min(om.length() * 0.6, o.weld.max[i] * w * Math.PI / 180 - used[i]);
                    if (a < 1e-5) return;
                    used[i] += a;
                    turn(n, wq.setFromAxisAngle(om.normalize(), a));
                    for (let j = i + 1; j < WELD.length; j++) fk(WELD[j]);
                });
        }

        function pose(s, cr, kneel) {
            // Arms to the grips (from the shoulders as the weld left them).
            if (G) {
                for (const s2 of ['Left', 'Right']) { fk(s2 + 'Shoulder'); fk(s2 + 'Arm'); }
                const R = o.handR;
                hy.set(0, -Math.sin(R.down * Math.PI / 180), -Math.cos(R.down * Math.PI / 180)).applyQuaternion(gunQ);
                hz.set(-1, 0, 0).applyQuaternion(gunQ);
                hx.crossVectors(hy, hz);
                wrist.fromArray(R.palm).add(G.gripR).applyQuaternion(gunQ).add(gunP).addScaledVector(hy, -R.wrist);
                pole.fromArray(o.elbowR).applyQuaternion(chest).add(csP.RightArm);
                twoBone('RightArm', 'RightForeArm', csP.RightArm, wrist, pole, ARM.l1, ARM.l2, 1);
                fk('RightHand'); setCS('RightHand', basisQ(hx, hy, hz, handQ));
                rig.grip('R', o.gripR);

                const L = o.handL;
                // The left hand: on the handguard, or off to the well and a pouch while reloading.
                const r = s.reload;
                let toWell = 0, toPouch = 0;
                if (r >= 0) {
                    const mo = s.magOut ?? 0.3, mi = s.magIn ?? 0.7, mid = (mo + mi) / 2;
                    toWell = smooth(0, mo * 0.7, r) * (1 - smooth(mi + 0.05, Math.min(1, mi + 0.25), r));
                    toPouch = smooth(mo, mo + (mid - mo) * 0.6, r) * (1 - smooth(mid + (mi - mid) * 0.2, mi - 0.03, r));
                }
                hy.set(L.toward, 0, -Math.sqrt(1 - L.toward * L.toward)).applyQuaternion(gunQ);
                hz.set(0, 1, 0).applyQuaternion(gunQ);
                hx.crossVectors(hy, hz);
                const onGun = v1.copy(G.gripL).lerp(v2.copy(G.magwell).add(v3.set(0, -0.06, 0)), toWell);
                wrist.fromArray(L.palm).add(onGun).applyQuaternion(gunQ).add(gunP).addScaledVector(hy, -L.wrist);
                if (toPouch > 0) {
                    const pouch = v2.fromArray(o.reloadPouch); pouch.y -= o.crouch.hips * cr;
                    wrist.lerp(pouch, toPouch);
                }
                pole.fromArray(o.elbowL).applyQuaternion(chest).add(csP.LeftArm);
                twoBone('LeftArm', 'LeftForeArm', csP.LeftArm, wrist, pole, ARM.l1, ARM.l2, 1);
                fk('LeftHand'); setCS('LeftHand', basisQ(hx, hy, hz, handQ));
                rig.grip('L', o.gripL);
            }

            // Legs: feet planted, swinging through a step when walking; when
            // crouched and still, down on the right knee.
            const F = o.feet, mv = st.move, spd = st.spd, mz = st.mz, mx = st.mx;
            const C = o.cycle[0] + o.cycle[1] * spd, A = o.stride * C * mv;
            for (const side of ['Left', 'Right']) {
                const L = side === 'Left', sgn = L ? 1 : -1;
                const ph = st.phase + (L ? 0 : Math.PI);
                const swing = -Math.cos(ph) * A, lift = o.lift * Math.max(0, Math.sin(ph)) * mv;
                fk(side + 'UpLeg');
                foot.set(sgn * F.width, 0.088 + lift, (L ? F.ahead : -F.behind) * (1 - mv) + o.crouch.plant * kneel * (L ? 1 : -0.6));
                foot.x += mx * swing; foot.z += mz * swing;
                let pitch = 0;
                if (!L) { foot.y += (o.crouch.kneel[0] - 0.088) * kneel; foot.z -= o.crouch.kneel[1] * kneel * 0.4; pitch = 48 * kneel; }
                pitch += 18 * Math.max(0, Math.sin(ph)) * mv;
                pole.copy(csP[side + 'UpLeg']).add(v1.set(sgn * 0.12, 0, 1));
                if (!L) pole.add(v1.set(0, -0.6 * kneel, 0));
                twoBone(side + 'UpLeg', side + 'Leg', csP[side + 'UpLeg'], foot, pole, LEG.l1, LEG.l2, -1);
                fk(side + 'Foot');
                footQ.copy(axisQ(Y, sgn * F.out, q1)).multiply(axisQ(X, pitch, q2)).multiply(restQ[side + 'Foot']);
                setCS(side + 'Foot', footQ);
            }
        }

        // Killed: the knees give (the hips drop, above), then the body goes
        // over along the bullet, turning about a line through its feet.
        function fall(s) {
            const t = s.dead || 0, Fo = o.fall;
            const over = smooth(Fo.buckle * 0.4, Fo.time, t);
            const ang = Fo.angle * over * over;
            let fx = s.fall ? s.fall.x : 0, fz = s.fall ? s.fall.z : 1;
            if (Math.hypot(fx, fz) < 1e-3) { fx = 0; fz = 1; }
            // The fall's axis: horizontal, across the way it falls.
            const ax = v1.set(fz, 0, -fx).normalize();
            fallQ.setFromAxisAngle(ax, ang * Math.PI / 180);
            const pivot = v2.set(s.x, s.y + Fo.pivot * over, s.z);
            rig.root.position.sub(pivot).applyQuaternion(fallQ).add(pivot);
            rig.root.quaternion.premultiply(fallQ);
        }

        return {
            update, setGun,
            fire() { st.kick = Math.min(1.6, st.kick + 1); },
            // Start over (a new life): no easing from the last pose.
            reset() { st.first = true; st.kick = 0; st.flinch.set(0, 0, 0); },
            // A flinch away from a bullet coming along (dirX, dirZ) in the world.
            hit(dx, dz, yaw) {
                const ya = (yaw || 0) * Math.PI / 180, cy = Math.cos(ya), sy = Math.sin(ya);
                const f = -dx * sy - dz * cy, r = dx * cy - dz * sy;
                // Turn about the horizontal axis across the bullet (rig space: +z ahead, +x left).
                st.flinch.add(v1.set(f, 0, r).normalize());
            },
            get gun() { return gun; }
        };
    }

    const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    function merge(a, b) {
        const out = Array.isArray(a) ? [...a] : { ...a };
        for (const k in b) out[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? merge(a[k], b[k]) : b[k];
        return out;
    }

    return { create, DEFAULTS };
})();
