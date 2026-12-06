// Turns what a gun is doing into a first-person pose, as plain numbers:
// recoil kick, aim-down-sights blend, sprint, holster/draw, a reload
// choreography (magazine out, new one in, then the bolt or slide), shell
// by shell loading, bolt-action and pump cycling, turn sway (and a lag
// as the view rolls over into a lean), walk bob, strafe lean, breathing, jump and landing, and an inspection (a look
// over the gun, both sides).
//
// Reusable: no three.js, no game rules. The caller feeds the action state
// each frame (so the animation always matches the game's timing) and calls
// fire() / impulse() on events. A viewmodel turns the pose into meshes.
//
// Reload choreography is timed in seconds from the game's marks (magazine
// out, magazine in, bolt; a bolt action may open its bolt first, boltOpen),
// so a longer or shorter reload keeps the same beats: the hand reaches the
// magazine just before it is released, lines the new one up under the
// well, then pushes it home on the mark.
//
// pose (offsets are metres in view space, angles radians about the grip):
//   x, y, z, pitch, yaw, roll   gun offset on top of the hip/ADS placement
//   ads      0..1 hip to sights
//   lower    0..1 holstered (out of view)
//   left, right  { a, b, t }: each hand between two named anchors
//   mag      { mode: home | drop | hidden | hand, t, off }  (drop: t seconds since
//            release; hand: off [x,y,z] in gun space from where the hand holds it)
//   mag2     a second magazine, while the hand holds two: { mode: hidden | hand |
//            drop, t, off, at } (drop from the well, or from the hand at path `at`)
//   bolt     0..1 how far the bolt / slide / charging handle / pump is back
//   leftItem, rightItem  '' or 'shell': something held in that hand
//   camPitch, camYaw, camRoll   radians of camera punch;  camY metres of dip
// Anchor names a viewmodel must resolve: gripL gripR magwell magwellLow bolt
//   boltOff boltUp release releaseOff port portLow, pouch / pouchR (off
//   screen, low left / low right), for a shotgun that chambers a round
//   through the ejection port, ejPort and ejPortOff (beside it), and the
//   ones a style's inspectHand names (by default under: below the receiver
//   at the front of the well, and side: beside the receiver on the left).
const WeaponAnim = (() => {
    const DEFAULTS = {
        swayRot: 0.0016, swayPos: 0.00012, swayMax: 0.09,
        // Rolling the view (a lean) leaves the gun rolled back this much per
        // degree a second, and shifted this many metres.
        swayRoll: 0.0006, swayRollX: 0.00006,
        bob: { x: 0.011, y: 0.007, roll: 0.025 }, sprintBob: { x: 0.03, y: 0.02, roll: 0.06 },
        breathe: 0.0018, strafeRoll: 0.07, adsDip: 0.012,
        // Gun poses: sprinting; tilted so the magazine well faces the left
        // hand (muzzle up and a little left, rolled well over to the right,
        // pulled toward the middle: the left side of the gun faces the
        // camera and the magazine goes in from the left, in plain view);
        // turned for the bolt or charging handle after an empty reload;
        // holstered.
        sprint: { x: 0.02, y: -0.02, z: 0.02, pitch: -0.32, yaw: 0.5, roll: 0.55 },
        tilt: { x: -0.16, y: 0.05, z: -0.03, pitch: 0.7, yaw: 0.3, roll: -1.0 },
        boltPose: { x: -0.04, y: 0.05, z: 0.02, pitch: 0.2, yaw: 0.12, roll: 0.42 },
        lowered: { x: 0.05, y: -0.3, z: 0.06, pitch: -0.85, yaw: 0.3, roll: 0.75 },
        cycleTilt: { roll: 0.3, pitch: 0.06, yaw: 0.05 },
        // How an empty reload ends: 'rack' (the left hand pulls the charging
        // handle or slide and lets it fly), 'slap' (the left hand hits the
        // bolt release), 'cycle' (the right hand works a bolt action: with a
        // boltOpen mark it opens the bolt before the magazine comes out,
        // leaves it open and closes it on the bolt mark), 'hk' (the cocking
        // lever is pulled back and locked before the magazine comes out,
        // then slapped home).
        boltMove: 'rack',
        // Shell by shell loading: which hand feeds (shellHand), and whether
        // the bolt is held open while loading (shellBolt: a bolt action fed
        // through the top, the right hand opening and closing it).
        shellHand: 'left', shellBolt: false,
        // What happens to the old magazine: on a tactical reload it leaves
        // in the hand ('keep') or falls ('drop'); on an empty one it falls
        // ('drop') or is pulled out by hand ('keep'). 'toss': pulled out by
        // hand and thrown down on the way to a fresh one.
        tacMag: 'keep', emptyMag: 'drop',
        // newFirst { tac, empty }: the hand fetches the new magazine before
        // the old one comes out and holds it beside the well (pairOff, gun
        // space, from the one in the well). The old one then falls ('drop'),
        // or the same hand pulls it out and holds both: 'keep' takes it away
        // at the end, 'toss' throws it down once the new one is in.
        newFirst: {}, pairOff: [-0.032, -0.02, 0.02],
        // Shotgun chambering through the ejection port: the gun upright,
        // the port toward the camera.
        portTilt: { x: -0.06, y: 0.1, z: 0.02, pitch: 0.95, yaw: 0.1, roll: 1.1 },
        // Inspecting, as in the showcase clip: the gun comes up close, muzzle
        // high and to the left, rolled over (top down and left, magazine up
        // and right) so its right side faces the eye (inspectA); after a
        // moment taken away, the muzzle swung 15 degrees further left
        // (inspectA2), and held; rolls back over its top as it turns across
        // the view out there, muzzle left, its left side shown (inspectB,
        // far); after a moment brought back close (inspectB2) and held;
        // then back. inspectHand: where the left hand holds it, the first in
        // A and the last in B; any between are passed on the turn (it lets
        // go and takes hold again round the side).
        inspectA: { x: -0.06, y: 0.05, z: 0.06, pitch: 0.83, yaw: 0.8, roll: 2.125 },
        inspectA2: { x: -0.06, y: 0.05, z: -0.04, pitch: 0.83, yaw: 1.06, roll: 2.125 },
        inspectB: { x: -0.06, y: 0.13, z: -0.05, pitch: 0.16, yaw: 1.35, roll: 0.12 },
        inspectB2: { x: -0.06, y: 0.12, z: 0.05, pitch: 0.08, yaw: 1.3, roll: 0.22 },
        inspectHand: ['under', 'side', 'under'],
        // The action poses (reload tilt, bolt, shells, cycling, inspecting)
        // follow their targets through a slightly bouncy spring: weight and settle.
        settle: { k: 230, c: 19 }
    };
    const DOF = ['x', 'y', 'z', 'pitch', 'yaw', 'roll'];
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    // Eases from 0 to 1, overshooting a little before settling (a draw).
    const backOut = (x, s = 1.3) => { const u = clamp(x, 0, 1) - 1; return 1 + (s + 1) * u * u * u + s * u * u; };
    const rnd = () => Math.random() * 2 - 1;

    function spring(k, c) { return { x: 0, v: 0, k, c, to: 0 }; }
    function stepSpring(s, dt) { s.v += (-s.k * (s.x - s.to) - s.c * s.v) * dt; s.x += s.v * dt; }
    // An impulse that peaks at roughly `peak`.
    function kick(s, peak) { s.v += peak * Math.sqrt(s.k) * 1.6; }

    // Keyframed path between named anchors: [[time, name, ease], ...] at
    // time `p` -> { a, b, t }. ease 'in' speeds up into the key (a push),
    // 'out' slows into it (lining up), otherwise smooth both ways.
    function path(keys, p) {
        if (p <= keys[0][0]) return { a: keys[0][1], b: keys[0][1], t: 0 };
        for (let i = 1; i < keys.length; i++) {
            if (p < keys[i][0]) {
                const k0 = keys[i - 1], k1 = keys[i], u = clamp((p - k0[0]) / (k1[0] - k0[0]), 0, 1);
                const t = k1[2] === 'in' ? u * u : k1[2] === 'out' ? 1 - (1 - u) * (1 - u) : u * u * (3 - 2 * u);
                return { a: k0[1], b: k1[1], t };
            }
        }
        const last = keys[keys.length - 1][1];
        return { a: last, b: last, t: 0 };
    }
    // Keeps key times rising and inside [0, end] when a short action squeezes them.
    function monotone(keys, end) {
        for (let i = 0; i < keys.length; i++) keys[i][0] = clamp(Math.max(keys[i][0], i ? keys[i - 1][0] + 0.01 : 0), 0, end);
        return keys;
    }

    // A reload at `time` seconds into `dur`, with the game's marks
    // (fractions of dur). Returns pose weights (tilt, bolt pose, a small dip
    // to meet the magazine), both hands, the magazines and the bolt.
    function reloadPose(time, dur, kind, mk, style = {}, lockBack = false) {
        const s = { ...DEFAULTS, ...style };
        const mo = mk.magOut * dur, mi = mk.magIn * dur, bo = mk.bolt !== undefined ? mk.bolt * dur : undefined;
        // A bolt action opened first (the right hand), held open through the change.
        const ob = mk.boltOpen !== undefined && s.boltMove === 'cycle' && bo !== undefined ? mk.boltOpen * dur : undefined;
        const how = kind === 'empty' ? s.emptyMag : s.tacMag;
        const first = !!(s.newFirst && s.newFirst[kind]);
        const drop = first ? how === 'drop' : kind === 'empty' ? how !== 'keep' && how !== 'toss' : how === 'drop';
        const move = bo === undefined ? 'none' : s.boltMove;
        // HK style: the lever is locked back before the magazine comes out.
        const l1 = Math.min(0.26, mo * 0.5), l2 = Math.min(0.36, mo * 0.72);

        // Left hand. Dropping: the thumb releases the magazine while the hand
        // goes straight for a fresh one. Keeping: the hand takes the old one
        // out and away. Either way the new one comes up under the well, pauses,
        // and is pushed home on the mark.
        // New first: the hand fetches the new one (tp), brings it beside the
        // well (ta), the old one comes out on the mark, and between fl0 and
        // fl1 the hand turns the pair so the new one is under the well.
        const start = move === 'hk' ? [[0, 'gripL'], [l1, 'bolt', 'out'], [l2, 'bolt']]
            : ob !== undefined ? [[0, 'gripL'], [ob + 0.05, 'gripL']] : [[0, 'gripL']];
        const s0 = start[start.length - 1][0];
        const tp = s0 + clamp((mo - s0) * 0.45, 0.15, 0.3);
        const ta = drop ? Math.max(tp + 0.25, mo - 0.15) : Math.max(tp + 0.15, mo - 0.2);
        const fl0 = Math.max(mo, ta), fl1 = fl0 + clamp(mi - 0.12 - fl0, 0.05, 0.3);
        let keys;
        if (first) keys = [...start, [tp, 'pouch'], [ta, 'magwell', 'out'], [fl0 + 0.02, 'magwell'], [fl1, 'magwellLow'], [mi - 0.1, 'magwellLow', 'out']];
        else if (drop) keys = [...start, [Math.max(0.06, l2 + 0.02), start[start.length - 1][1]], [mo + 0.12, 'pouch'], [mi - 0.3, 'pouch'], [mi - 0.1, 'magwellLow', 'out']];
        else keys = [...start, [Math.max(0.1, move === 'hk' ? l2 + 0.1 : 0, mo - 0.12), 'magwell'], [mo, 'magwell'], [mo + 0.26, 'pouch'], [mi - 0.3, 'pouch'], [mi - 0.1, 'magwellLow', 'out']];
        keys.push([mi, 'magwell', 'in'], [mi + 0.06, 'magwell']);
        // Back to the forend; a hand still holding the old magazine puts it away first.
        const stow = first && how === 'keep';
        let last = mi + 0.06;
        if (move === 'rack') { keys.push([bo - 0.3, 'bolt'], [bo, 'bolt'], [bo + 0.06, 'boltOff', 'out']); last = bo + 0.06; }
        else if (move === 'slap') { keys.push([bo - 0.13, 'releaseOff'], [bo, 'release', 'in'], [bo + 0.06, 'releaseOff', 'out']); last = bo + 0.06; }
        else if (move === 'hk') { keys.push([bo - 0.12, 'boltUp', 'out'], [bo, 'bolt', 'in'], [bo + 0.07, 'boltUp', 'out']); last = bo + 0.07; }
        else if (first) { const hold = Math.max(last, dur - 0.6); keys.push([hold, 'magwell']); last = hold; }
        const putAway = last + 0.15;
        if (stow) keys.push([putAway, 'pouch'], [Math.max(putAway + 0.18, dur - 0.05), 'gripL']);
        else keys.push([move === 'none' ? (first ? Math.max(mi + 0.34, dur - 0.3) : mi + 0.34) : last + 0.26, 'gripL']);
        monotone(keys, dur);
        const left = path(keys, time);

        let right = { a: 'gripR', b: 'gripR', t: 0 }, bolt = 0;
        if (move === 'rack') {
            // Pull back (or hold a slide that is already locked back), let it fly on the mark.
            const held = lockBack && kind === 'empty' ? 1 : smooth(bo - 0.25, bo - 0.1, time);
            bolt = held * (1 - smooth(bo - 0.035, bo, time));
        } else if (move === 'hk') {
            bolt = smooth(l1, l2, time) * (1 - smooth(bo - 0.03, bo, time));
        } else if (move === 'slap') {
            bolt = lockBack && kind === 'empty' ? 1 - smooth(bo - 0.02, bo + 0.01, time) : 0;
        } else if (move === 'cycle' && ob !== undefined) {
            // Up to the bolt, lift and pull it open on the boltOpen mark, back
            // to the grip; later up again to push it home on the bolt mark.
            right = path(monotone([[0, 'gripR'], [ob - 0.24, 'bolt', 'out'], [ob + 0.03, 'bolt'], [ob + 0.3, 'gripR'],
                [bo - 0.34, 'gripR'], [bo - 0.13, 'bolt', 'out'], [bo + 0.03, 'bolt'], [bo + 0.3, 'gripR']], dur), time);
            bolt = smooth(ob - 0.14, ob, time) * (1 - smooth(bo - 0.12, bo, time));
        } else if (move === 'cycle') {
            // The right hand works the bolt: up, back, forward (closing on the mark), down.
            const c = clamp((time - (bo - 0.42)) / 0.56, 0, 1);
            right = path([[0, 'gripR'], [0.22, 'bolt'], [0.78, 'bolt'], [1, 'gripR']], c);
            bolt = smooth(0.26, 0.42, c) * (1 - smooth(0.55, 0.74, c));
        } else if (lockBack && kind === 'empty') bolt = 1 - smooth(mi + 0.05, mi + 0.09, time);

        let mag, mag2 = { mode: 'hidden', t: 0 };
        if (first) {
            // mag is the one in the well (the old one, then the new one from
            // the moment the old one leaves); mag2 is the other.
            const off = s.pairOff, k = smooth(fl0, fl1, time), sc = f => off.map(v => v * f);
            const toss = mi + 0.12;
            if (time < mo) {
                mag = { mode: 'home', t: 0 };
                if (time >= tp) mag2 = { mode: 'hand', t: 0, off };
            } else {
                mag = time < mi ? { mode: 'hand', t: 0, off: sc(1 - k) } : { mode: 'home', t: 0 };
                if (drop) mag2 = { mode: 'drop', t: time - mo };
                else if (how === 'toss' && time >= toss) mag2 = { mode: 'drop', t: time - toss, at: path(keys, toss), off };
                else if (!(stow && time >= putAway)) mag2 = { mode: 'hand', t: 0, off: sc(k) };
            }
        } else {
            // Pulled out by hand and thrown: it flies from the hand (as mag2)
            // while the hand goes on for a fresh one.
            const toss = !drop && how === 'toss' ? mo + 0.12 : Infinity;
            if (time < mo || time >= mi) mag = { mode: 'home', t: 0 };
            else if (time >= mi - 0.3) mag = { mode: 'hand', t: 0 };
            else if (drop) mag = { mode: 'drop', t: time - mo };
            else mag = time < Math.min(toss, mo + 0.26) ? { mode: 'hand', t: 0 } : { mode: 'hidden', t: 0 };
            if (time >= toss) mag2 = { mode: 'drop', t: time - toss, at: path(keys, toss) };
        }

        // Gun pose: tilt in quickly, hold; an empty reload with a bolt turns
        // over to the bolt pose after the magazine is in; then back to rest
        // (new first, once the hand leaves the well).
        // A bolt opened first: the gun turns toward the bolt pose for it and
        // only then tilts for the magazine.
        const t0 = ob !== undefined ? ob + 0.02 : 0, tIn = clamp((mo - t0) * 0.9, 0.12, 0.3);
        let wTilt = smooth(t0, t0 + tIn, time), wBolt = 0;
        if (move !== 'none') {
            const a = mi + 0.04, b = Math.max(a + 0.08, bo - 0.2);
            wBolt = smooth(a, b, time);
            wTilt *= 1 - wBolt;
            wBolt *= 1 - smooth(bo + 0.04, Math.max(bo + 0.1, dur), time);
            if (ob !== undefined) wBolt = Math.max(wBolt, smooth(0, Math.max(0.1, ob - 0.15), time) * (1 - smooth(ob, t0 + tIn, time)));
        } else {
            const out = first ? Math.max(mi + 0.08, dur - 0.6) : mi + 0.08;
            wTilt *= 1 - smooth(out, Math.max(out + 0.07, dur), time);
        }
        // The gun dips to meet the magazine just before the push.
        const dip = smooth(mi - 0.22, mi - 0.06, time) * (1 - smooth(mi - 0.02, mi + 0.08, time));
        return { wTilt, wBolt, dip, left, right, mag, mag2, bolt };
    }

    // An inspection `time` seconds into `dur`, with its marks (fractions of
    // dur: up, the first pose reached; away .. far, the move from it to the
    // second's far end (inspectA2); turn .. turned, the turn to the second;
    // back .. near, the move from it to the second's near end (inspectB2);
    // down, leaving it. Without away / far or back / near, the gun drifts
    // over the whole hold). Returns the gun's offset (off, per DOF), its
    // weight (w, 0 at rest) and the left hand. Cut short, `back` (0..1) is
    // how far the gun has come back from where it was at `time`.
    function inspectPose(time, dur, mk, style = {}, back = 0) {
        const s = { ...DEFAULTS, ...style }, P = n => ({ ...DEFAULTS[n], ...style[n] });
        const A1 = P('inspectA'), A2 = P('inspectA2'), B1 = P('inspectB'), B2 = P('inspectB2');
        const up = mk.up * dur, tn = mk.turn * dur, td = mk.turned * dur, dn = mk.down * dur, at = (m, d) => (m === undefined ? d : m * dur);
        const wA = smooth(0, up, time) * (1 - smooth(tn, td, time)), wB = smooth(tn, td, time) * (1 - smooth(dn, dur, time));
        const dA = smooth(at(mk.away, up), at(mk.far, tn), time), dB = smooth(at(mk.back, td), at(mk.near, dn), time), k = 1 - smooth(0, 1, back);
        const off = {};
        for (const d of DOF) {
            const a = (A1[d] || 0) + ((A2[d] || 0) - (A1[d] || 0)) * dA, b = (B1[d] || 0) + ((B2[d] || 0) - (B1[d] || 0)) * dB;
            off[d] = (a * wA + b * wB) * k;
        }
        // The left hand leaves the forend as the gun comes up and takes its
        // first hold just before the pose is reached; lets go as the gun
        // turns (held in the right hand alone), takes the last hold before
        // it settles; goes back to the forend as it comes down.
        const H = s.inspectHand, h0 = H[0], h1 = H[H.length - 1], via = H.slice(1, -1), reach = Math.min(0.3, (td - tn) * 0.8);
        const keys = [[0.08, 'gripL'], [up - 0.06, h0, 'out'], [tn, h0]];
        via.forEach((v, i) => keys.push([tn + reach * (i + 1) / (via.length + 1), v]));
        keys.push([tn + reach, h1, 'out'], [dn + 0.05, h1], [dur - 0.06, 'gripL', 'out']);
        let left = path(monotone(keys, dur), time);
        // Coming back early: from the nearer hold straight to the forend.
        if (back > 0) left = { a: left.t < 0.5 ? left.a : left.b, b: 'gripL', t: smooth(0, 0.85, back) };
        return { off, w: Math.max(wA, wB) * k, left };
    }

    function create(opts = {}) {
        const o = { ...DEFAULTS, ...opts };
        const sp = {
            back: spring(520, 34), rise: spring(420, 26), roll: spring(300, 20), side: spring(380, 28),
            swayYaw: spring(110, 15), swayPitch: spring(110, 15), swayX: spring(90, 14), swayY: spring(90, 14),
            swayRoll: spring(120, 16), swayRollX: spring(120, 16),
            y: spring(140, 13), jolt: spring(360, 18),
            camPitch: spring(260, 24), camYaw: spring(260, 24), camRoll: spring(200, 18), camY: spring(110, 14)
        };
        // Action pose, followed through springs (see DEFAULTS.settle).
        const act = {};
        for (const k of DOF) act[k] = spring(o.settle.k, o.settle.c);
        const pose = {
            x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, ads: 0, lower: 0,
            left: { a: 'gripL', b: 'gripL', t: 0 }, right: { a: 'gripR', b: 'gripR', t: 0 },
            mag: { mode: 'home', t: 0 }, mag2: { mode: 'hidden', t: 0 }, bolt: 0, leftItem: '', rightItem: '', camPitch: 0, camYaw: 0, camRoll: 0, camY: 0
        };
        let t = 0, phase = 0, amp = 0, sprintBlend = 0, strafe = 0, boltFire = 1, boltMove = o.boltMove;
        const S = { ads: 0 };
        const target = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };
        const add = (p, w) => { if (w) for (const k of DOF) if (p[k]) target[k] += p[k] * w; };

        return {
            pose,
            // vis: { back, rise, roll, side, adsBack, cam, camRoll } (cam in degrees).
            // Aiming down sights the gun only slams back and rolls: muzzle rise
            // and camera punch would move the sight off where bullets go.
            fire(vis, boltOnFire) {
                const a = S.ads, D = Math.PI / 180;
                kick(sp.back, vis.back + (vis.adsBack - vis.back) * a);
                kick(sp.rise, vis.rise);
                kick(sp.roll, vis.roll * rnd() * (1 - a * 0.4));
                kick(sp.side, vis.side * rnd());
                kick(sp.camPitch, vis.cam * D * (1 - a));
                kick(sp.camYaw, vis.cam * D * 0.3 * rnd() * (1 - a));
                kick(sp.camRoll, vis.camRoll * D * rnd());
                if (boltOnFire) boltFire = 0;
            },
            // Named jolts: magOut, magIn, bolt, cycle, shellIn, draw, jump, land(amount), crouch.
            impulse(name, amount = 1) {
                switch (name) {
                    // Pulling the magazine drags the gun down a touch; seating one shoves it up.
                    case 'magOut': kick(sp.jolt, -0.008); kick(sp.roll, 0.025); break;
                    case 'magIn': kick(sp.jolt, 0.016); kick(sp.rise, 0.045); kick(sp.roll, -0.04); kick(sp.back, -0.006); break;
                    case 'shellIn': kick(sp.jolt, 0.006); kick(sp.back, -0.01); kick(sp.roll, 0.02); break;
                    // A slapped bolt release knocks the muzzle down; a racked
                    // handle or slide slams forward and rocks the gun.
                    case 'bolt':
                        if (boltMove === 'slap') { kick(sp.jolt, -0.006); kick(sp.rise, -0.04); kick(sp.roll, 0.03); }
                        else { kick(sp.jolt, 0.008); kick(sp.back, -0.014); kick(sp.roll, 0.05); kick(sp.rise, 0.02); }
                        break;
                    case 'cycle': kick(sp.back, 0.01); kick(sp.camPitch, 0.004); break;
                    case 'draw': kick(sp.rise, -0.03); kick(sp.roll, 0.03); break;
                    case 'jump': kick(sp.y, -0.018); kick(sp.rise, -0.02); break;
                    case 'land': kick(sp.y, -0.012 * amount); kick(sp.camY, -0.025 * amount); kick(sp.rise, 0.015 * amount); break;
                    case 'crouch': kick(sp.y, -0.01 * amount); kick(sp.roll, 0.025 * amount); break;
                }
            },
            // st: {
            //   ads 0..1 eased, sprint bool, stepRate steps/s, grounded, crouch 0..1,
            //   strafe -1..1, turnYaw / turnPitch / turnRoll degrees turned this
            //   frame (roll > 0: the view's top tipped left),
            //   action { type: idle|draw|holster|reload|cycle|shells|inspect, p 0..1, dur seconds,
            //            kind, marks, phase start|insert|end|pump, or open|port|close (shells),
            //            or look|out (inspect; out: cut short, coming back from
            //            from { t, dur, marks }, where the look was) },
            //   empty bool, lockBack bool,
            //   style: per-gun overrides of DEFAULTS (sprint, tilt, boltPose, lowered,
            //          shellTilt, portTilt, cycleTilt, cycleHand 'right'|'left', boltMove,
            //          tacMag, emptyMag, newFirst, pairOff, inspectA, inspectA2, inspectB,
            //          inspectB2, inspectHand)
            // }
            update(dt, st) {
                t += dt;
                S.ads = st.ads;
                const style = st.style || {}, s = { ...o, ...style };
                const spr = { ...o.sprint, ...style.sprint }, ct = { ...o.cycleTilt, ...style.cycleTilt };
                const tl = { ...o.tilt, ...style.tilt }, bp = { ...o.boltPose, ...style.boltPose };
                const lw = { ...o.lowered, ...style.lowered }, sht = { ...o.tilt, ...style.shellTilt }, pt = { ...o.portTilt, ...style.portTilt };
                boltMove = s.boltMove;
                const a = st.action || { type: 'idle' };
                const hipK = 1 - st.ads * 0.85;
                // Anything that turns the barrel away from the view is gone at full ADS, so
                // the sight shows exactly where bullets go.
                const aimK = 1 - st.ads;

                // Sway: the gun lags behind the turn.
                const rate = dt > 0 ? 1 / dt : 0, yawRate = (st.turnYaw || 0) * rate, pitchRate = (st.turnPitch || 0) * rate;
                // Turning left (turnYaw > 0) leaves the muzzle pointing right of
                // the view and the gun shifted right; looking up leaves it low.
                sp.swayYaw.to = clamp(-yawRate * o.swayRot * 0.06, -o.swayMax, o.swayMax) * hipK;
                sp.swayPitch.to = clamp(-pitchRate * o.swayRot * 0.06, -o.swayMax, o.swayMax) * hipK;
                sp.swayX.to = clamp(yawRate * o.swayPos * 0.06, -0.02, 0.02) * hipK;
                sp.swayY.to = clamp(-pitchRate * o.swayPos * 0.06, -0.02, 0.02) * hipK;
                // Leaning over to the right (the view rolling clockwise) leaves
                // the gun rolled back the other way and lagging to the left.
                const rollRate = (st.turnRoll || 0) * rate;
                sp.swayRoll.to = clamp(-rollRate * o.swayRoll, -0.15, 0.15) * aimK;
                sp.swayRollX.to = clamp(rollRate * o.swayRollX, -0.02, 0.02) * hipK;

                // Walk / sprint bob.
                const moving = st.grounded ? clamp(st.stepRate / 2.4, 0, 1.4) : 0;
                amp += (moving - amp) * Math.min(1, dt * 8);
                sprintBlend += ((st.sprint ? 1 : 0) - sprintBlend) * Math.min(1, dt * 10);
                phase += dt * Math.PI * Math.max(0.6, st.stepRate || 0);
                const bobK = amp * (1 - st.ads * 0.85) * (1 - (st.crouch || 0) * 0.3);
                const bx = o.bob.x + (o.sprintBob.x - o.bob.x) * sprintBlend, by = o.bob.y + (o.sprintBob.y - o.bob.y) * sprintBlend;
                const br = o.bob.roll + (o.sprintBob.roll - o.bob.roll) * sprintBlend;
                const bobX = Math.sin(phase) * bx * bobK, bobY = -Math.abs(Math.cos(phase)) * by * bobK * 2 + by * bobK;
                const bobRoll = Math.sin(phase) * br * bobK;
                const breath = Math.sin(t * 1.4) * o.breathe * (1 - st.ads * 0.7);
                strafe += ((st.strafe || 0) - strafe) * Math.min(1, dt * 7);

                // Actions.
                for (const k of DOF) target[k] = 0;
                let lower = 0, busy = 0, left = { a: 'gripL', b: 'gripL', t: 0 }, right = { a: 'gripR', b: 'gripR', t: 0 };
                let mag = { mode: 'home', t: 0 }, mag2 = { mode: 'hidden', t: 0 }, bolt = st.empty && st.lockBack ? 1 : 0, leftItem = '', rightItem = '';
                // Pump: the left hand rides the forend; bolt action: the right hand works the bolt.
                const cyclePose = p => {
                    if (style.cycleHand !== 'left') right = path([[0, 'gripR'], [0.22, 'bolt'], [0.72, 'bolt'], [1, 'gripR']], p);
                    bolt = style.cycleHand === 'left' ? smooth(0.08, 0.32, p) * (1 - smooth(0.42, 0.66, p)) : smooth(0.25, 0.42, p) * (1 - smooth(0.5, 0.66, p));
                    const c = Math.sin(Math.PI * smooth(0, 1, p));
                    target.pitch += c * ct.pitch; target.yaw += c * ct.yaw; target.roll += c * ct.roll;
                };
                if (a.type === 'holster') {
                    // The left hand lets go first, then the gun drops away.
                    lower = smooth(0.15, 1, a.p);
                    left = path([[0, 'gripL'], [0.55, 'pouch']], a.p);
                } else if (a.type === 'draw') {
                    // The gun swings up from low right and settles past rest;
                    // the left hand catches the forend on the way.
                    lower = 1 - backOut(a.p / 0.85);
                    left = path([[0.25, 'pouch'], [0.8, 'gripL', 'out']], a.p);
                } else if (a.type === 'reload') {
                    const r = reloadPose(a.p * (a.dur || 1), a.dur || 1, a.kind, a.marks, style, st.lockBack);
                    add(tl, r.wTilt); add(bp, r.wBolt);
                    target.y -= r.dip * 0.012; target.pitch -= r.dip * 0.05;
                    busy = Math.max(r.wTilt, r.wBolt);
                    left = r.left; right = r.right; mag = r.mag; mag2 = r.mag2; bolt = r.bolt;
                } else if (a.type === 'cycle') cyclePose(a.p);
                else if (a.type === 'inspect') {
                    // Cut short (out), the gun comes back from where the look was.
                    const out = a.phase === 'out', f = out ? a.from : { t: a.p * (a.dur || 1), dur: a.dur || 1, marks: a.marks };
                    if (f) { const r = inspectPose(f.t, f.dur, f.marks, style, out ? a.p : 0); add(r.off, 1); busy = r.w; left = r.left; }
                } else if (a.type === 'shells') {
                    // Shell by shell: the loading port rolled toward the feeding
                    // hand, which fetches each round from low off screen and
                    // thumbs it in on the beat. A bolt action fed through the
                    // top is opened first and closed at the end by the right hand.
                    // A shotgun loaded empty first chambers a shell through the
                    // ejection port (open, port, close), held upright, port to the camera.
                    const p = a.p, R = s.shellHand === 'right', home = R ? 'gripR' : 'gripL', pouch = R ? 'pouchR' : 'pouch';
                    let w = 1, wp = 0, feed = null, item = false;
                    if (a.phase === 'open') {
                        // The pump comes back (the spent hull flies), the gun comes up and
                        // turns its port to the camera, the hand leaves the pump for a shell.
                        w = 0; wp = smooth(0.15, 1, p);
                        bolt = smooth(0.04, 0.22, p);
                        feed = path([[0, home], [0.55, home], [1, pouch]], p);
                    } else if (a.phase === 'port') {
                        w = 0; wp = 1; bolt = 1;
                        feed = path([[0, pouch], [0.42, pouch], [0.8, 'ejPortOff', 'out'], [0.97, 'ejPort', 'in']], p);
                        item = p > 0.4 && p < 0.97;
                    } else if (a.phase === 'close') {
                        // Back to the pump, run it forward on the round, then down to load the tube.
                        w = smooth(0.55, 1, p); wp = 1 - w;
                        feed = path([[0, 'ejPort'], [0.28, home, 'out'], [0.62, home], [1, 'port']], p);
                        bolt = 1 - smooth(0.36, 0.6, p);
                    } else if (a.phase === 'start') {
                        w = smooth(0, 0.8, p);
                        if (s.shellBolt) { right = path([[0, 'gripR'], [0.32, 'bolt', 'out'], [0.62, 'bolt'], [1, 'port']], p); bolt = smooth(0.36, 0.58, p); }
                        else feed = path([[0, home], [0.85, 'port']], p);
                    } else if (a.phase === 'insert') {
                        feed = path([[0, 'port'], [0.28, pouch], [0.42, pouch], [0.78, 'portLow', 'out'], [0.95, 'port', 'in']], p);
                        item = p > 0.4 && p < 0.95;
                        if (s.shellBolt) bolt = 1;
                    } else if (s.shellBolt) {
                        // End or pump alike: push the bolt home, back to the grip.
                        w = 1 - smooth(0.3, 1, p);
                        right = path([[0, 'port'], [0.3, 'bolt', 'out'], [0.66, 'bolt'], [1, 'gripR']], p);
                        bolt = 1 - smooth(0.4, 0.66, p);
                    } else if (a.phase === 'end') { w = 1 - smooth(0, 1, p); feed = path([[0, 'port'], [0.8, home]], p); }
                    else { w = 1 - smooth(0, 0.3, p); feed = path([[0, 'port'], [0.25, home]], p); cyclePose(smooth(0.25, 1, p)); }
                    if (feed) { if (R) right = feed; else left = feed; }
                    if (item) { if (R) rightItem = 'shell'; else leftItem = 'shell'; }
                    add(sht, w); add(pt, wp); busy = Math.max(w, wp);
                }
                boltFire = Math.min(1, boltFire + dt / 0.07);
                if (boltFire < 1) bolt = Math.max(bolt, Math.sin(boltFire * Math.PI));
                for (const k of DOF) act[k].to = target[k];

                const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
                for (let i = 0; i < n; i++) { for (const k in sp) stepSpring(sp[k], h); for (const k of DOF) stepSpring(act[k], h); }

                const adsDip = Math.sin(Math.PI * st.ads) * o.adsDip;
                const sb = sprintBlend * (1 - busy * 0.6);
                const A = act;
                pose.x = bobX + sp.side.x * aimK + sp.swayX.x + sp.swayRollX.x + sb * spr.x + A.x.x + lower * lw.x - strafe * 0.006 * (1 - st.ads);
                // Crouched, the gun sits a little lower at the hip; aimed, the
                // sight stays on the eye line.
                pose.y = bobY + breath + sp.y.x + sp.jolt.x + sp.swayY.x + sb * spr.y + A.y.x + lower * lw.y - adsDip - (st.crouch || 0) * 0.006 * aimK;
                pose.z = sp.back.x + sb * spr.z + A.z.x + lower * lw.z;
                pose.pitch = (sp.rise.x + sp.swayPitch.x + breath * 0.6) * aimK + sb * spr.pitch + A.pitch.x + lower * lw.pitch;
                pose.yaw = sp.swayYaw.x * aimK + sb * spr.yaw + A.yaw.x + lower * lw.yaw;
                pose.roll = sp.roll.x + sp.swayRoll.x + bobRoll + sb * spr.roll + A.roll.x - strafe * o.strafeRoll * (1 - st.ads * 0.7) + adsDip * 3 + lower * lw.roll;
                pose.ads = st.ads; pose.lower = Math.max(0, lower);
                pose.left = left; pose.right = right; pose.mag = mag; pose.mag2 = mag2; pose.bolt = bolt; pose.leftItem = leftItem; pose.rightItem = rightItem;
                pose.camPitch = sp.camPitch.x; pose.camYaw = sp.camYaw.x; pose.camRoll = sp.camRoll.x; pose.camY = sp.camY.x;
                return pose;
            }
        };
    }
    return { create, DEFAULTS, reloadPose, inspectPose, path };
})();
