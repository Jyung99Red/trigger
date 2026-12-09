// Gun models for the view model, built procedurally from parts. Each lies
// along -z with the right hand's grip at the origin and carries the named
// anchors and parts Viewmodel expects (see render/rig/viewmodel.js).
//
// make(kind, parts) builds a gun with its attachments (ids as in the gun's
// parts in game_config.js): parts that replace one of the gun's own (a
// longer magazine, another stock, a railed handguard) are built here by the
// gun's maker; parts that mount on it (muzzle devices, optics) are built by
// render/attachments.js on its mount* anchors.
const Guns = (() => {
    // How each gun moves in its reloads (WeaponAnim style overrides), as in
    // the reference clips. Plain data, so tests can read it without three.js.
    const STYLES = {
        // Empty: the hand pulls the old magazine out and fetches a new one;
        // once it is in, the gun comes back down while the palm slaps the
        // bolt catch (no turn for it). Tactical: the new magazine comes
        // first, the old one drops at the well.
        m4a1: { boltMove: 'slap', emptyMag: 'keep', tacMag: 'drop', newFirst: { tac: true },
            boltPose: { x: -0.02, y: 0.03, z: 0, pitch: 0.12, yaw: 0.06, roll: 0.05 } },
        // The charging handle is on the right: roll the gun over so the left hand can reach across.
        akm: { boltMove: 'rack', boltPose: { x: -0.06, y: 0.06, z: 0.02, pitch: 0.2, yaw: 0.12, roll: 0.8 } },
        // Muzzle up for the slap, left side toward the hand. As in the
        // showcase clip the hand pulls the old magazine out first: tactical,
        // it takes it away; empty, it throws it down; then it fetches a new one.
        mp5: { boltMove: 'hk', emptyMag: 'toss', tacMag: 'keep',
            boltPose: { x: -0.08, y: 0.08, z: -0.02, pitch: 0.4, yaw: -0.2, roll: -0.35 } },
        shotgun: {
            cycleHand: 'left', cycleTilt: { roll: 0.06, pitch: 0.05, yaw: 0.02 },
            shellTilt: { x: -0.15, y: 0.09, z: -0.04, pitch: 0.32, yaw: -0.45, roll: -0.85 },
            // Empty: held upright with the ejection port to the camera to chamber a shell.
            portTilt: { x: -0.06, y: 0.1, z: 0.02, pitch: 0.95, yaw: 0.1, roll: 1.1 }
        },
        // Empty: the right hand opens the bolt (the case flies) and leaves
        // it open; the gun comes up for the left hand to pull the old
        // magazine and fetch a new one; the right hand closes the bolt at
        // the end. Tactical: only the magazine.
        m700: {
            boltMove: 'cycle', emptyMag: 'keep', tacMag: 'keep',
            cycleTilt: { roll: 0.25, pitch: 0.05, yaw: 0.04 },
            tilt: { x: -0.12, y: 0.06, z: -0.02, pitch: 0.6, yaw: 0.25, roll: -0.85 },
            boltPose: { x: -0.03, y: 0.04, z: 0.02, pitch: 0.14, yaw: 0.08, roll: 0.32 },
            // Inspected across the view: lower and further than the others,
            // so the scope and both hands are in sight, even brought close.
            inspectB: { x: -0.1, y: 0.1, z: -0.14 }, inspectB2: { x: -0.1, y: 0.095, z: -0.06 }
        },
        pistol: {
            // Held up in the right hand and canted while the left fetches a magazine.
            tilt: { x: 0.02, y: 0.06, z: -0.04, pitch: 0.5, yaw: -0.1, roll: -0.6 },
            // Brought to the middle, muzzle up, for an overhand rack of the slide.
            boltPose: { x: -0.1, y: 0.05, z: 0.02, pitch: 0.45, yaw: 0.3, roll: 0.35 },
            // The new magazine comes first: empty, the old one falls out by
            // itself; tactical, the same hand pulls it out, and throws it down
            // once the new one is in.
            boltMove: 'rack', emptyMag: 'drop', tacMag: 'toss', newFirst: { tac: true, empty: true },
            sprint: { x: -0.02, y: -0.08, z: 0.05, pitch: -0.6, yaw: 0.3, roll: 0.2 },
            // Inspected in the right hand, the left still round the grip:
            // held up, muzzle high, rolled a quarter turn so the right side
            // of the slide faces the eye; then across, muzzle left. Closer
            // than a rifle, it is small.
            inspectHand: ['gripL'],
            inspectA: { x: -0.08, y: 0.07, z: 0.1, pitch: 0.9, yaw: 0.3, roll: 1.425 },
            inspectA2: { x: -0.08, y: 0.07, z: 0.02, pitch: 0.9, yaw: 0.56, roll: 1.425 },
            inspectB: { x: -0.05, y: 0.08, z: 0.02, pitch: 0.15, yaw: 1.35, roll: 0.15 },
            inspectB2: { x: -0.05, y: 0.075, z: 0.13, pitch: 0.08, yaw: 1.3, roll: 0.25 },
            // First-person hands (render/rig/fp_arms.js): the left wraps the
            // right on the grip, palm on its left side over the right's
            // fingers; a magazine is held by its base.
            hands: { L: {
                gripL: { at: [-0.03, -0.03, 0.005], fingers: [0.1, -0.55, -0.83], palm: [1, 0, 0.1], wrist: 0.07, grip: { curl: [0.8, 0.85, 0.9, 0.95], thumb: 0.1, thumbIn: 0.15 }, touch: 0.034 },
                magwell: { at: [0, -0.03, 0.005], fingers: [0.25, 0.1, -1], palm: [0, 1, 0], wrist: 0.07, grip: { curl: [0.55, 0.6, 0.66, 0.72], thumb: 0.4, thumbIn: 0.55 }, touch: 0.017 }
            } }
        }
    };
    // A vertical grip under the handguard: the left hand round it as the
    // right is round the pistol grip.
    const VGRIP = { L: { gripL: { at: [-0.028, -0.05, 0.005], fingers: [0, -0.3, -0.95], palm: [1, 0, 0], wrist: 0.075, grip: { curl: [0.72, 0.78, 0.84, 0.9], thumb: 0.55, thumbIn: 0.55 }, touch: 0.017 } } };
    const m = name => Materials.gun(name);
    const T = Materials.GUN_TILE;
    function anchor(parent, name, x, y, z) {
        const a = new THREE.Object3D(); a.name = name; a.position.set(x, y, z); parent.add(a); return a;
    }
    // Every gun is built of parts: geometry gathered per material
    // on one part (a group that moves as one: receiver, bolt, pump,
    // magazine) and merged into one mesh per material, so a detailed gun
    // stays a few draw calls. Shapes: rounded boxes, side / top / front
    // profiles cut out to a width, turned parts along z (lathe), knurled
    // knobs; each placed at (x, y, z) with an optional rotation. o.warp(v)
    // bends a shape's points (in its own frame, before it is placed).
    function kit(part) {
        const P = Procgen, mtx = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), tv = new THREE.Vector3();
        const lists = {};
        const put = (mat, geo, o = {}) => {
            if (o.warp) warp(geo, o.warp, o.crease);
            if (o.dir) qt.setFromUnitVectors(tv.set(0, 0, 1), new THREE.Vector3().fromArray(o.dir).normalize());
            else qt.setFromEuler(eu.set(o.rx || 0, o.ry || 0, o.rz || 0, 'XYZ'));
            geo.applyMatrix4(mtx.compose(tv.set(o.x || 0, o.y || 0, o.z || 0), qt, one));
            (lists[mat] || (lists[mat] = [])).push(geo);
            return geo;
        };
        const k = {
            // A box w x h x d centred at (x, y, z); r rounds its edges.
            box: (mat, w, h, d, x, y, z, o = {}) => put(mat, (o.r === 0 ? new THREE.BoxGeometry(w, h, d) : P.roundBox(w, h, d, o.r === undefined ? Math.min(0.0025, Math.min(w, h, d) * 0.3) : o.r, T)).toNonIndexed(), { ...o, x, y, z }),
            // Profiles: side [z, y] across x, top [x, z] across y, front [x, y] along z.
            side: (mat, pts, width, o = {}) => put(mat, P.sideExtrude(pts, width, { tile: T, ...o }), o),
            top: (mat, pts, height, o = {}) => put(mat, P.topExtrude(pts, height, { tile: T, ...o }), o),
            front: (mat, pts, length, o = {}) => put(mat, P.frontExtrude(pts, length, { tile: T, ...o }), o),
            // Turned along z: [[r, z], ...] from the front back (a bore or an inner lip may run forward).
            lathe: (mat, prof, o = {}) => put(mat, P.lathe(prof, o.seg || 28, { tile: T, ...o }), o),
            // A plain cylinder along z from z0 to z1 (o.dir turns its axis).
            cyl: (mat, r, z0, z1, o = {}) => put(mat, P.lathe([[0, z0], [r, z0], [r, z1], [0, z1]], o.seg || 20, { tile: T, crease: 30 }), o),
            knurl: (mat, r, len, o = {}) => put(mat, P.knurl(r, len, o.n || 24, o.depth || 0.08, { tile: T }), o),
            // A picatinny rail along z, its base at height y: the dovetail and
            // its cross slots. o.face 'down', 'left' or 'right' turns it
            // (its base then at y on a centre line at o.x, or at x = o.x).
            rail: (mat, z0, z1, y, o = {}) => {
                const w = o.w || 0.021, h = 0.0045, L = z1 - z0, face = o.face || 'up', x0 = o.x || 0;
                const at = (u, v) => face === 'up' ? [x0 + u, y + v] : face === 'down' ? [x0 + u, y - v] : face === 'right' ? [x0 + v, y + u] : [x0 - v, y + u];
                const pts = [[-w / 2, 0], [w / 2, 0], [w / 2, 0.0015], [w / 2 - 0.0025, 0.003], [w / 2, h], [-w / 2, h], [-w / 2 + 0.0025, 0.003], [-w / 2, 0.0015]].map(([u, v]) => at(u, v));
                k.front(mat, pts, L, { z: (z0 + z1) / 2, crease: 20 });
                const across = face === 'up' || face === 'down', [rx, ry] = at(0, h + 0.0012);
                for (let z = z0 + 0.004; z < z1 - 0.004; z += 0.01) k.box(mat, across ? w : 0.0025, across ? 0.0025 : w, 0.0052, rx, ry, z + 0.0026, { r: 0.0006 });
            },
            done() {
                for (const mat in lists) {
                    const mesh = new THREE.Mesh(P.merge(lists[mat]), m(mat));
                    part.add(mesh);
                }
                return part;
            }
        };
        return k;
    }

    // Bend a shape's points by fn(v) (v a Vector3 changed in place); its
    // normals are worked out again.
    function warp(geo, fn, crease = 40) {
        const pos = geo.attributes.position, v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); fn(v); pos.setXYZ(i, v.x, v.y, v.z); }
        Procgen.creaseNormals(geo, crease);
    }
    // A band between radii r0 and r1 of arc(r, a), from angle a0 to a1: a curved magazine's outline.
    function band(arc, r0, r1, a0, a1, n = 12) {
        const p = [];
        for (let i = 0; i <= n; i++) p.push(arc(r1, a0 + (a1 - a0) * i / n));
        for (let i = n; i >= 0; i--) p.push(arc(r0, a0 + (a1 - a0) * i / n));
        return p;
    }
    // [z, y] points turned by a about c = [z, y] (a > 0 lowers the front).
    function rot2(pts, c, a) {
        const cs = Math.cos(a), sn = Math.sin(a);
        return pts.map(([z, y]) => { const dz = z - c[0], dy = y - c[1]; return [c[0] + dz * cs - dy * sn, c[1] + dz * sn + dy * cs]; });
    }
    // A rounded rectangle from (a0, b0) to (a1, b1), corners of radius r: an outline or a window.
    function rr(a0, a1, b0, b1, r, n = 4) {
        const p = [];
        for (const [ca, cb, s] of [[a1 - r, b0 + r, -Math.PI / 2], [a1 - r, b1 - r, 0], [a0 + r, b1 - r, Math.PI / 2], [a0 + r, b0 + r, Math.PI]])
            for (let i = 0; i <= n; i++) { const t = s + i / n * Math.PI / 2; p.push([ca + r * Math.cos(t), cb + r * Math.sin(t)]); }
        return p;
    }
    // A lathe profile for a ring (a torus) of radius r, its wire t thick.
    function ring(r, t, n = 10) {
        const p = [];
        for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; p.push([r + t * Math.cos(a), t * Math.sin(a)]); }
        return p;
    }

    // n points round a circle: an outline, or a hole in one.
    function circle(cx, cy, r, n = 20) {
        const p = [];
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
        return p;
    }

    // A reflex sight's dot: it hangs far out along the bore so it shows where
    // the barrel points, wherever the eye is, and is drawn only through the
    // glass (the glass marks the stencil, the dot tests it). o.round: a round
    // glass w across; o.reticle 'holo': a 65 MOA ring round a 1 MOA dot.
    // The dot is marked userData.reflexDot: drawn anywhere without a stencil
    // buffer, so a gun shown in the world hides it.
    const reticles = {};
    function reticleTex(kind) {
        if (reticles[kind]) return reticles[kind];
        const S = kind === 'holo' ? 128 : 32, c = document.createElement('canvas'); c.width = c.height = S;
        const cx = c.getContext('2d'), h = S / 2;
        if (kind === 'holo') {
            // The sprite is 0.09 m across at 4 m: the ring's radius 0.0378 m is 54 px.
            cx.strokeStyle = 'rgba(255,40,30,1)'; cx.lineWidth = 2.2; cx.shadowColor = 'rgba(255,0,0,0.8)'; cx.shadowBlur = 3;
            cx.beginPath(); cx.arc(h, h, 54, 0, Math.PI * 2); cx.stroke();
            cx.fillStyle = 'rgba(255,60,50,1)'; cx.beginPath(); cx.arc(h, h, 2.2, 0, Math.PI * 2); cx.fill();
        } else {
            const gr = cx.createRadialGradient(h, h, 0, h, h, h);
            gr.addColorStop(0, 'rgba(255,90,80,1)'); gr.addColorStop(0.35, 'rgba(255,20,20,1)'); gr.addColorStop(0.6, 'rgba(255,0,0,0.35)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
            cx.fillStyle = gr; cx.fillRect(0, 0, S, S);
        }
        return (reticles[kind] = new THREE.CanvasTexture(c));
    }
    function reflex(g, x, y, z, w, h, o = {}) {
        const glass = new THREE.Mesh(o.round ? new THREE.CircleGeometry(w / 2, 32) : new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
            color: 0x8fd0ff, transparent: true, opacity: 0.12, roughness: 0.05, depthWrite: false,
            stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp
        }));
        glass.position.set(x, y, z); glass.renderOrder = 1; g.add(glass);
        const holo = o.reticle === 'holo';
        const dot = new THREE.Sprite(new THREE.SpriteMaterial({
            // Brighter than white: an emitter, so it glows a little (bloom).
            map: reticleTex(holo ? 'holo' : 'dot'), color: new THREE.Color(2.5, 2.5, 2.5), blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
            stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc,
            stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp
        }));
        const far = 4;
        dot.position.set(x, y, z - far); dot.scale.setScalar(holo ? 0.09 : far * 0.0075); dot.renderOrder = 2; dot.userData.reflexDot = true; g.add(dot);
        return { glass, dot };
    }

    // M4A1, after the showcase clip's inspect (29:11), at real size (14.5"
    // barrel). Parts: the flat-top upper ('receiver': rail, the ejection
    // port with the bolt carrier in it and the dust cover hanging open,
    // brass deflector, forward assist), the quad-rail handguard, the barrel
    // with an A2 flash hider, the back-up sights (standing: the gun's own
    // sights), the lower (flared magazine well, bolt
    // catch, magazine release, selector, takedown pins, trigger guard, grip,
    // the buffer tube with its castle nut), the six-position stock, the
    // 30-round magazine, and the charging handle (boltPart). Parts: muzzle
    // (a device in place of the A2 hider), optic 'm68' (an M68-style red dot
    // on a mount, 'optic': a tube you look through, the dot on its front
    // glass) or another optic on the rail (either folds the back-up sights
    // down; the eye stays where it was), under 'vgrip' (a vertical grip on the bottom rail,
    // where the left hand then holds), mag 'ext' (40 rounds, longer).
    // mountMuzzle is where a device's back end sits, mountOptic the rail's
    // top for another optic, mountUnder the bottom rail.
    function m4a1(parts = {}) {
        const g = new THREE.Group(), BY = 0.055, RB = BY + 0.0305, RT = RB + 0.0045, TY = BY + 0.006, SY = BY + 0.066, UX = 0.0128;
        const optic = parts.optic || 'iron', irons = optic === 'iron', a2 = !parts.muzzle || parts.muzzle === 'a2', vgrip = parts.under === 'vgrip';

        // Upper: in three lengths, the middle one with the port cut in its right side.
        const up = new THREE.Group(); up.name = 'receiver'; g.add(up);
        const U = kit(up);
        const usec = port => [[-UX + 0.0015, BY - 0.012], [UX - 0.0015, BY - 0.012], [UX, BY - 0.0105],
            ...(port ? [[UX, BY - 0.007], [UX - 0.0042, BY - 0.007], [UX - 0.0042, BY + 0.0135], [UX, BY + 0.0135]] : []),
            [UX, BY + 0.019], [0.0112, BY + 0.0235], [0.0112, RB], [-0.0112, RB], [-0.0112, BY + 0.0235], [-UX, BY + 0.019], [-UX, BY - 0.0105]];
        U.front('anodBlack', usec(false), 0.074, { z: -0.143 });
        U.front('anodBlack', usec(true), 0.062, { z: -0.075 });
        U.front('anodBlack', usec(false), 0.047, { z: -0.0205 });
        U.rail('anodBlack', -0.18, 0.003, RB);
        // The bolt carrier in the port (forward assist notches), the dust
        // cover open on its hinge rod, the brass deflector behind the port.
        U.box('nitride', 0.0012, 0.0195, 0.06, UX - 0.0036, BY + 0.0032, -0.075, { r: 0.0003 });
        for (let k = 0; k < 7; k++) U.box('black', 0.0003, 0.011, 0.0009, UX - 0.0029, BY + 0.0035, -0.064 + k * 0.0021, { r: 0 });
        U.cyl('steel', 0.0011, -0.107, -0.043, { x: UX + 0.0009, y: BY - 0.0095, seg: 10 });
        U.box('anodBlack', 0.0012, 0.0185, 0.06, UX + 0.0026, BY - 0.0195, -0.075, { rz: 0.1, r: 0.0004 });
        U.side('anodBlack', [[-0.044, BY + 0.004], [-0.03, BY + 0.004], [-0.026, BY + 0.009], [-0.026, BY + 0.02], [-0.034, BY + 0.023], [-0.044, BY + 0.012]], 0.008, { x: UX, bevel: 0.0015 });
        // Forward assist: its housing on the right, the button out the back.
        U.lathe('anodBlack', [[0, -0.034], [0.0066, -0.034], [0.0078, -0.03], [0.0078, 0.0], [0, 0.0]], { x: 0.0098, y: BY + 0.016, seg: 20 });
        U.knurl('nitride', 0.0058, 0.012, { x: 0.0098, y: BY + 0.016, z: 0.006, n: 16 });
        U.done();

        // Quad-rail handguard: an octagon round the barrel, a rail on each face.
        const hg = new THREE.Group(); hg.name = 'handguard'; g.add(hg);
        const H = kit(hg), HW = 0.0245, HH = 0.0305, c = 0.0105, HZ0 = -0.462, HZ1 = -0.1785;
        H.front('anodBlack', [[-HW, BY - HH + c], [-HW + c, BY - HH], [HW - c, BY - HH], [HW, BY - HH + c], [HW, BY + HH - c], [HW - c, BY + HH], [-HW + c, BY + HH], [-HW, BY + HH - c]],
            HZ1 - HZ0, { z: (HZ0 + HZ1) / 2, bevel: 0.0015, holes: [circle(0, BY, 0.0118, 24)] });
        H.rail('anodBlack', HZ0, HZ1, RB);
        H.rail('anodBlack', HZ0 + 0.012, -0.2, BY - HH, { face: 'down' });
        for (const [face, x] of [['right', HW], ['left', -HW]]) H.rail('anodBlack', HZ0 + 0.012, -0.24, BY, { face, x });
        if (vgrip) {
            // The vertical grip clamped on the bottom rail: stippled, raked a
            // little forward, an end cap.
            const gd = [0, -1, -0.12], gy = BY - HH - 0.0045;
            H.box('black', 0.024, 0.008, 0.034, 0, gy - 0.004, -0.335, { r: 0.0015 });
            H.lathe('stipple', [[0, 0], [0.0118, 0], [0.0132, 0.004], [0.0136, 0.03], [0.0128, 0.04], [0.0136, 0.05], [0.0138, 0.068], [0, 0.068]], { dir: gd, y: gy - 0.007, z: -0.335, seg: 22 });
            H.lathe('black', [[0, 0.067], [0.0142, 0.067], [0.0146, 0.072], [0.0132, 0.077], [0, 0.077]], { dir: gd, y: gy - 0.007, z: -0.335, seg: 22 });
        }
        H.done();

        // Barrel; A2 flash hider (unless a device takes its place): the front
        // ring, five slots round the bore (none underneath), the body; the
        // crush washer.
        const bar = new THREE.Group(); bar.name = 'barrel'; g.add(bar);
        const B = kit(bar);
        B.lathe('nitride', [[0.0093, -0.514], [0.0093, -0.2], [0, -0.2]], { y: BY, seg: 24 });
        if (a2) {
            B.lathe('nitride', [[0.006, -0.547], [0.006, -0.555], [0.0104, -0.555], [0.0111, -0.5538], [0.0111, -0.547], [0.006, -0.547]], { y: BY, seg: 28 });
            B.cyl('black', 0.0068, -0.5475, -0.528, { y: BY, seg: 18 });
            for (let i = 0; i < 4; i++) {
                const a = i * Math.PI / 3;
                B.box('nitride', 0.0046, 0.004, 0.0195, Math.cos(a) * 0.0091, BY + Math.sin(a) * 0.0091, -0.5378, { rz: a - Math.PI / 2, r: 0.0005 });
            }
            B.box('nitride', 0.0128, 0.004, 0.0195, 0, BY - 0.0091, -0.5378, { r: 0.0005 });
            B.lathe('nitride', [[0.006, -0.5285], [0.0111, -0.5285], [0.0111, -0.522], [0.0099, -0.5165], [0.0099, -0.5135], [0.006, -0.5135]], { y: BY, seg: 28 });
        }
        B.lathe('nitride', [[0.0093, -0.5135], [0.0106, -0.5135], [0.0106, -0.5118], [0.0093, -0.5118]], { y: BY, seg: 24 });
        B.done();

        // Back-up sights on their clamps: the front on the handguard's rail,
        // the rear (its clamp knob on the left) at the back of the upper's.
        // Folded down under an optic; stock, they stand: the front a hood
        // with the post in its window (the tip on the line of sight), the
        // rear a plate with the aperture, each on its hinge.
        const sights = new THREE.Group(); sights.name = 'sights'; g.add(sights);
        const Sg = kit(sights), FZ = -0.449, BZ = -0.008, fy = RT + 0.0066;
        Sg.box('anodBlack', 0.0235, 0.0068, 0.018, 0, RT + 0.0034, FZ, { r: 0.0012 });
        Sg.box('anodBlack', 0.0235, 0.0068, 0.016, 0, RT + 0.0034, BZ, { r: 0.0012 });
        Sg.knurl('anodBlack', 0.0055, 0.006, { dir: [-1, 0, 0], x: -0.0145, y: RT + 0.0034, z: BZ, n: 14 });
        if (!irons) {
            Sg.side('anodBlack', [[-0.458, fy], [-0.432, fy], [-0.428, RT + 0.0098], [-0.456, RT + 0.0105]], 0.016, { bevel: 0.001 });
            Sg.side('anodBlack', [[-0.017, fy], [0.0015, fy], [0.002, RT + 0.0105], [-0.0145, RT + 0.0112]], 0.0175, { bevel: 0.001 });
        } else {
            Sg.front('anodBlack', [[-0.0105, fy], [0.0105, fy], [0.0088, SY + 0.004], [0.0056, SY + 0.0075], [-0.0056, SY + 0.0075], [-0.0088, SY + 0.004]], 0.008,
                { z: FZ, bevel: 0.0008, holes: [rr(-0.0055, 0.0055, SY - 0.011, SY + 0.0042, 0.0015)] });
            Sg.box('anodBlack', 0.0019, 0.0115, 0.0024, 0, SY - 0.0055, FZ, { r: 0.0003 });
            // The rear a ring round a wide aperture on a slim stem, an ear
            // either side: aiming, it frames the front hood and hides little.
            Sg.front('anodBlack', circle(0, SY, 0.0064, 28), 0.004, { z: BZ, bevel: 0.0005, holes: [circle(0, SY, 0.0042, 28)] });
            Sg.front('anodBlack', [[-0.005, fy], [0.005, fy], [0.0028, SY - 0.006], [-0.0028, SY - 0.006]], 0.004, { z: BZ, bevel: 0.0005 });
            for (const sx of [-1, 1]) Sg.side('anodBlack', [[BZ - 0.004, fy], [BZ + 0.004, fy], [BZ + 0.003, SY + 0.0025], [BZ - 0.002, SY + 0.0025]], 0.002,
                { x: sx * 0.0098, bevel: 0.0005 });
            for (const z of [FZ, BZ]) Sg.cyl('steel', 0.0022, -0.0125, 0.0125, { dir: [1, 0, 0], y: fy + 0.001, z, seg: 12 });
        }
        Sg.done();

        // Red dot (optic 'm68'): the mount (base clamped to the rail, its knob on the
        // left, a riser, the ring), the sight (objective housing, body,
        // eyepiece: a tube you look through), turrets on top and right, the
        // battery cap on the left. The dot shows on the front glass.
        const OZ = -0.043, GZ = -0.115;
        if (optic === 'm68') {
            const m68 = new THREE.Group(); m68.name = 'optic'; g.add(m68);
            const O = kit(m68);
            O.box('anodBlack', 0.0235, 0.0075, 0.034, 0, RT + 0.00375, OZ, { r: 0.0015 });
            O.knurl('anodBlack', 0.0072, 0.007, { dir: [-1, 0, 0], x: -0.0155, y: RT + 0.0045, z: OZ, n: 18 });
            O.side('anodBlack', [[OZ - 0.012, RT + 0.007], [OZ + 0.012, RT + 0.007], [OZ + 0.0085, SY - 0.0195], [OZ - 0.0085, SY - 0.0195]], 0.017, { bevel: 0.0015 });
            O.lathe('anodBlack', [[0.0205, OZ - 0.0085], [0.0236, OZ - 0.0085], [0.0242, OZ - 0.0065], [0.0242, OZ + 0.0065], [0.0236, OZ + 0.0085], [0.0205, OZ + 0.0085]], { y: SY, seg: 36 });
            O.lathe('anodBlack', [[0.0182, -0.128], [0.0218, -0.128], [0.0228, -0.1265], [0.0228, -0.1], [0.0205, -0.093], [0.0205, -0.032], [0.0214, -0.029], [0.0214, -0.0195],
                [0.0206, -0.018], [0.0168, -0.018], [0.0168, -0.06], [0.0182, -0.07], [0.0182, -0.128]], { y: SY, seg: 40 });
            for (const [dir, x, y] of [[[0, 1, 0], 0, SY + 0.0205], [[1, 0, 0], 0.0205, SY]]) {
                O.cyl('anodBlack', 0.0088, 0, 0.0058, { dir, x, y, z: -0.066 });
                O.knurl('anodBlack', 0.0084, 0.0055, { dir, x: x + dir[0] * 0.0085, y: y + dir[1] * 0.0085, z: -0.066, n: 18 });
            }
            O.knurl('anodBlack', 0.0105, 0.012, { dir: [-1, 0, 0], x: -0.0255, y: SY, z: -0.066, n: 22 });
            O.done();
            reflex(m68, 0, SY, GZ, 0.0364, 0, { round: true });
        }

        // Lower: body and the flared magazine well, takedown pins, bolt
        // catch (left), magazine release in its fence (right), selector
        // (left, on auto), trigger guard, trigger, grip (raked 0.44 rad, a
        // finger bump in front, a tang at the top back).
        const low = new THREE.Group(); low.name = 'lower'; g.add(low);
        const L = kit(low), LX = 0.0275;
        L.side('anodBlack', [[-0.172, BY - 0.012], [0.003, BY - 0.012], [0.003, BY - 0.026], [-0.004, BY - 0.031], [-0.02, BY - 0.0335], [-0.092, BY - 0.0335], [-0.097, BY - 0.04],
            [-0.097, BY - 0.052], [-0.1, BY - 0.058], [-0.169, BY - 0.058], [-0.176, BY - 0.0545], [-0.176, BY - 0.018]], LX, { bevel: 0.0018 });
        L.side('anodBlack', [[-0.177, BY - 0.04], [-0.099, BY - 0.04], [-0.099, BY - 0.052], [-0.1015, BY - 0.0585], [-0.1685, BY - 0.0585], [-0.1775, BY - 0.054]], 0.031, { bevel: 0.002 });
        for (const z of [-0.168, -0.004]) L.cyl('nitride', 0.0027, -LX / 2 - 0.0006, LX / 2 + 0.0006, { dir: [1, 0, 0], y: BY - 0.0165, z, seg: 14 });
        L.side('anodBlack', [[-0.092, BY - 0.0145], [-0.0785, BY - 0.0145], [-0.0775, BY - 0.0225], [-0.081, BY - 0.0305], [-0.0885, BY - 0.0305], [-0.0905, BY - 0.0235]], 0.0022,
            { x: -LX / 2 - 0.0009, bevel: 0.0006 });
        for (let k = 0; k < 3; k++) L.box('anodBlack', 0.0008, 0.0011, 0.007, -LX / 2 - 0.0022, BY - 0.0285 + k * 0.0024, -0.085, { r: 0.0002 });
        L.lathe('anodBlack', [[0.0052, 0], [0.0074, 0], [0.0074, 0.0025], [0.0052, 0.0025], [0.0052, 0]], { dir: [1, 0, 0], x: LX / 2, y: BY - 0.0255, z: -0.0915, seg: 20 });
        L.cyl('nitride', 0.0046, 0, 0.0018, { dir: [1, 0, 0], x: LX / 2, y: BY - 0.0255, z: -0.0915, seg: 18 });
        L.cyl('anodBlack', 0.0062, 0, 0.0012, { dir: [-1, 0, 0], x: -LX / 2, y: BY - 0.0215, z: -0.022, seg: 18 });
        L.side('anodBlack', [[-0.022, BY - 0.024], [-0.004, BY - 0.0225], [0.0005, BY - 0.0205], [-0.0035, BY - 0.0185], [-0.022, BY - 0.019]], 0.002, { x: -LX / 2 - 0.0022, bevel: 0.0005 });
        L.side('anodBlack', [[-0.0905, BY - 0.032], [-0.0905, BY - 0.0455], [-0.0855, BY - 0.0515], [-0.03, BY - 0.0515], [-0.0225, BY - 0.0455], [-0.0205, BY - 0.032]], 0.011,
            { bevel: 0.0013, holes: [[[-0.0855, BY - 0.0355], [-0.0855, BY - 0.0445], [-0.082, BY - 0.0478], [-0.0322, BY - 0.0478], [-0.0272, BY - 0.0438], [-0.0262, BY - 0.0355]]] });
        L.side('nitride', [[-0.0615, BY - 0.033], [-0.0628, BY - 0.0395], [-0.0652, BY - 0.0442], [-0.0676, BY - 0.046], [-0.0652, BY - 0.0466], [-0.0616, BY - 0.0435],
            [-0.0588, BY - 0.0385], [-0.0578, BY - 0.033]], 0.0055, { bevel: 0.001 });
        const GA = 0.44, gc = Math.cos(GA), gs = Math.sin(GA), GT = [BY - 0.03, -0.001];
        const G = (z, y) => [GT[1] - gs * y + gc * z, GT[0] + gc * y + gs * z];
        L.side('stipple', [G(-0.0195, 0.012), G(-0.0195, -0.036), G(-0.0235, -0.0475), G(-0.0195, -0.058), G(-0.0195, -0.088), G(-0.0155, -0.096), G(0.0195, -0.096),
            G(0.0235, -0.089), G(0.0245, -0.05), G(0.0215, -0.016), G(0.0255, -0.004), G(0.027, 0.004), G(0.012, 0.012)], 0.0275, { bevel: 0.008, seg: 3, crease: 60 });
        // Buffer tube: the boss on the lower, the end plate, the castle nut, the tube with its key rail underneath.
        L.lathe('anodBlack', [[0.0146, 0.003], [0.0184, 0.003], [0.019, 0.0045], [0.019, 0.0125], [0.0146, 0.0125]], { y: TY, seg: 32 });
        L.lathe('nitride', [[0.0146, 0.0125], [0.0186, 0.0125], [0.0186, 0.0142], [0.0146, 0.0142]], { y: TY, seg: 32 });
        L.knurl('nitride', 0.0168, 0.0068, { y: TY, z: 0.0178, n: 8, depth: 0.12 });
        L.lathe('anodBlack', [[0.0146, 0.0142], [0.0146, 0.197], [0.0138, 0.2005], [0, 0.201]], { y: TY, seg: 28 });
        L.box('anodBlack', 0.008, 0.0055, 0.16, 0, TY - 0.0158, 0.112, { r: 0.0012 });
        L.done();

        // Six-position stock (on the fourth), narrower at the front round the
        // tube; its latch lever, the rubber butt pad.
        const stock = new THREE.Group(); stock.name = 'stock'; g.add(stock);
        const St = kit(stock), taper = v => { v.x *= 0.78 + 0.22 * Procgen.smooth(0.13, 0.24, v.z); };
        St.side('black', [[0.112, TY + 0.0182], [0.2, TY + 0.0205], [0.268, TY + 0.0215], [0.2765, TY + 0.019], [0.2785, TY - 0.096], [0.2705, TY - 0.1025], [0.2575, TY - 0.0985],
            [0.195, TY - 0.059], [0.15, TY - 0.0325], [0.126, TY - 0.0262], [0.112, TY - 0.0215]], 0.04, { bevel: 0.0065, seg: 3, crease: 60, warp: taper });
        St.side('rubber', [[0.2755, TY + 0.0222], [0.2845, TY + 0.0228], [0.2865, TY - 0.0985], [0.2785, TY - 0.1045]], 0.042, { bevel: 0.0045, seg: 2, crease: 60 });
        St.box('black', 0.0095, 0.0065, 0.036, 0, TY - 0.0245, 0.134, { r: 0.002 });
        St.done();

        // 30-round magazine (40, a longer arc): straight at the top, a slight
        // curve; two ribs down each side, the floor plate, feed lips and the
        // top round.
        const magG = new THREE.Group(); magG.name = 'mag'; magG.position.set(0, 0, -0.1375); g.add(magG);
        const M = kit(magG), MR = 0.55, AE = parts.mag === 'ext' ? 0.37 : 0.29, Y0 = BY - 0.019, arc = (r, a) => [-MR + r * Math.cos(a), Y0 - r * Math.sin(a)];
        M.side('metal', band(arc, MR - 0.0295, MR + 0.0295, 0, AE), 0.0222, { bevel: 0.0015 });
        for (const r of [MR - 0.012, MR + 0.008]) M.side('metal', band(arc, r - 0.003, r + 0.003, 0.075, AE - 0.012), 0.0236, { bevel: 0.0009 });
        M.side('black', [arc(MR + 0.0305, AE - 0.004), arc(MR + 0.0305, AE + 0.012), arc(MR - 0.0335, AE + 0.012), arc(MR - 0.0335, AE + 0.004), arc(MR - 0.0295, AE - 0.004)], 0.0248,
            { bevel: 0.0018 });
        for (const sx of [-1, 1]) M.box('metal', 0.0025, 0.004, 0.03, sx * 0.0093, Y0 + 0.002, 0.004, { r: 0.0008 });
        M.lathe('copper', [[0, -0.0283], [0.0012, -0.027], [0.0022, -0.0235], [0.0028, -0.0185], [0.0028, -0.0105]], { x: 0.0022, y: Y0 + 0.0035, seg: 16 });
        M.lathe('brass', [[0.0029, -0.0107], [0.0029, -0.0078], [0.0047, -0.0048], [0.0048, 0.0262], [0.004, 0.0268], [0.004, 0.0278], [0.0048, 0.0281], [0.0048, 0.0285], [0, 0.0285]],
            { x: 0.0022, y: Y0 + 0.0035, seg: 16 });
        M.done();

        // Charging handle: its T at the back of the upper, the latch on the
        // left; the shaft runs on inside the upper.
        const ch = new THREE.Group(); ch.name = 'boltPart'; ch.position.set(0, BY + 0.0245, 0.003); ch.userData.travel = 0.07; g.add(ch);
        const C = kit(ch);
        C.top('anodBlack', [[-0.0045, -0.01], [0.0045, -0.01], [0.0045, 0.004], [0.0165, 0.005], [0.0185, 0.009], [0.0175, 0.0135], [-0.0175, 0.0135], [-0.0195, 0.0095],
            [-0.0205, 0.0055], [-0.0165, 0.004], [-0.0045, 0.004]], 0.0065, { bevel: 0.0012 });
        C.box('anodBlack', 0.009, 0.0055, 0.085, 0, 0, -0.04, { r: 0.001 });
        C.done();
        anchor(ch, 'bolt', 0, 0.003, 0.012);

        const d = arc(MR, AE - 0.03);
        anchor(g, 'gripR', 0, -0.005, 0.012);
        anchor(g, 'gripL', 0, vgrip ? -0.022 : 0.01, vgrip ? -0.339 : -0.335);
        anchor(g, 'magwell', 0, d[1] - 0.006, -0.1375 + d[0]);
        anchor(g, 'eject', UX + 0.002, BY + 0.003, -0.075);
        anchor(g, 'muzzle', 0, BY, -0.555);
        // The eye is 0.17 behind the grip with any sight: the irons' sight is
        // the rear aperture, another optic's its glass (render/attachments.js).
        const EZ = 0.17, sz = irons ? BZ : GZ;
        anchor(g, 'sight', 0, SY, sz);
        // Bolt catch on the left of the lower: an empty reload ends with a palm slap here.
        anchor(g, 'release', -0.0165, BY - 0.025, -0.085);
        anchor(g, 'mountMuzzle', 0, BY, -0.5135);
        anchor(g, 'mountOptic', 0, RT, -0.06);
        anchor(g, 'mountUnder', 0, BY - HH - 0.0045, -0.335);
        // fit: what a mounted part needs to know (render/attachments.js): a
        // rifle's devices are wider than the barrel, a can goes on a QD hub.
        g.userData = { hip: [0.22, -0.215, -0.37], hipRot: [0.02, 0.03, -0.03], adsDist: EZ - sz,
            style: vgrip ? { ...STYLES.m4a1, hands: VGRIP } : STYLES.m4a1, fit: { muzzle: { r: 0.0093, dev: 0.0118, R: 0.019, L: 0.165, back: 0.022, qd: true }, optic: {} } };
        return g;
    }

    // AKM, after the user's photos and the showcase clip's inspect (22:02),
    // at real size (880 mm). Parts: the receiver (stamped body, the top
    // cover with its ribs, rivets and pins; on the right the ejection port,
    // the charging handle's slot and the long selector lever, set to auto;
    // on the left the side rail), the sights (rear sight block, its tangent
    // leaf and slider, the notch on the line of sight; the front sight base
    // with the windage drum and the post between two ears), the barrel (a
    // slant compensator, the gas block and gas tube with its vents, the
    // cleaning rod), the handguards (wood: the upper on the gas tube, the
    // lower with palm swells, held by a steel band), the lower (stamped
    // trigger guard, trigger, magazine catch, plum grip), the stock (wood,
    // steel butt plate with its trap door, the tang, a sling loop), the
    // curved 30-round magazine, and the bolt carrier (boltPart: seen in the
    // port, its charging handle sticking out on the right; it rides back on
    // every shot). Parts: muzzle (a device in place of the slant
    // compensator), optic (a side mount on the left rail, clamped by its
    // lever, a bridge over the top cover with a rail on it: the optic goes
    // there; the iron sights stay under it), mag 'ext' (the RPK's 40: a
    // longer, more curved arc), stock 'fold' (an underfolder, out: two
    // pressed struts and a steel butt). mountMuzzle is where a device's
    // back end sits, mountOptic the side mount's rail (when fitted),
    // mountUnder the lower handguard's belly.
    function akm(parts = {}) {
        const g = new THREE.Group(), BY = 0.054, GY = BY + 0.03, RZ = -0.1785, PZ = -0.5305;
        // The line of sight SY is the front post's tip, in the middle of the
        // ears' ellipse (half-axes EA, EB; each ear an arc from F0 to F1),
        // squashed upright by EK from the top of the front sight's tower TT,
        // where the ears start. The rear sight and the upper handguard keep
        // their height under the line of sight: their numbers are for SY at
        // BY + 0.056 (unsquashed) and move by RY with it.
        const EA = 0.0105, EB = 0.012, EK = 0.8, F0 = -Math.PI / 3, F1 = 1.13, TT = BY + 0.056 - EB * Math.sin(-F0);
        const SY = TT + EK * EB * Math.sin(-F0), RY = SY - (BY + 0.056);
        // Half the receiver's width; the inner face of its right wall.
        const RX = 0.015, WX = 0.0105;
        const slant = !parts.muzzle || parts.muzzle === 'slant', sideMount = !!parts.optic && parts.optic !== 'iron';

        const rec = new THREE.Group(); rec.name = 'receiver'; g.add(rec);
        const R = kit(rec);
        const body = [[-0.193, 0.068], [-0.193, 0.026], [-0.188, 0.019], [-0.168, 0.016], [-0.097, 0.016], [-0.093, 0.018], [0.03, 0.018], [0.046, 0.022], [0.062, 0.03], [0.062, 0.068]];
        R.side('akBlack', body, RX + WX, { x: (WX - RX) / 2, bevel: 0.0015 });
        // The right wall, cut for the ejection port and the charging handle's slot ahead of it.
        R.side('akBlack', body, RX - WX, { x: (RX + WX) / 2, bevel: 0.0006,
            holes: [[[-0.174, 0.0545], [-0.15, 0.0545], [-0.15, 0.049], [-0.068, 0.049], [-0.068, 0.0655], [-0.174, 0.0655]]] });
        // Top cover: rounded over the top, six ribs pressed across it, the
        // recoil spring's button out of its back.
        R.side('akBlack', [[-0.186, 0.0625], [-0.186, 0.085], [-0.1835, 0.0905], [0.044, 0.0905], [0.056, 0.0885], [0.0635, 0.0825], [0.066, 0.073], [0.066, 0.0625]],
            0.0322, { bevel: 0.0065, seg: 3, crease: 55 });
        const cr = 0.0065, ccx = 0.0161 - cr, ccy = 0.0905 - cr, over = r => {
            const p = [[ccx + r, 0.079]];
            for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; p.push([ccx + r * Math.cos(a), ccy + r * Math.sin(a)]); }
            for (let i = 0; i <= 6; i++) { const a = Math.PI / 2 + i / 6 * Math.PI / 2; p.push([-ccx + r * Math.cos(a), ccy + r * Math.sin(a)]); }
            p.push([-ccx - r, 0.079]);
            return p;
        };
        const ribSec = [...over(cr - 0.0002), ...over(cr + 0.0009).reverse()];
        for (let k = 0; k < 6; k++) R.front('akBlack', ribSec, 0.0045, { z: -0.152 + k * 0.034, bevel: 0.0008 });
        R.box('steel', 0.009, 0.007, 0.006, 0, 0.081, 0.067, { r: 0.0012 });
        // Rivets (front and rear trunnions) and the trigger group's pins, both sides.
        const dome = (sx, y, z) => R.lathe('akBlack', [[0, -0.0008], [0.0016, -0.0006], [0.0022, 0], [0, 0]], { dir: [-sx, 0, 0], x: sx * RX, y, z, seg: 12 });
        for (const sx of [-1, 1]) {
            for (const [z, y] of [[-0.187, 0.03], [-0.187, 0.05], [-0.177, 0.04], [-0.177, 0.024], [0.054, 0.036], [0.054, 0.056]]) dome(sx, y, z);
            for (const z of [-0.04, -0.012]) R.cyl('steel', 0.0024, 0, 0.0007, { dir: [sx, 0, 0], x: sx * RX, y: 0.029, z, seg: 14 });
        }
        // Selector on the right, set to auto (turned down a little about its
        // pivot): the blade along the port's lower edge, the tab at the front.
        const PV = [0.036, 0.052], SA = 0.1;
        const sel = rot2([[0.044, 0.046], [0.044, 0.058], [0.036, 0.062], [-0.098, 0.0615], [-0.104, 0.0605], [-0.108, 0.055], [-0.108, 0.046], [-0.102, 0.0425],
            [-0.094, 0.0525], [0.026, 0.053], [0.032, 0.046]], PV, SA);
        R.side('akBlack', sel, 0.0016, { x: RX + 0.001, bevel: 0.0005 });
        const [tz, ty] = rot2([[-0.105, 0.046]], PV, SA)[0];
        R.box('akBlack', 0.0025, 0.007, 0.005, RX + 0.0026, ty, tz, { r: 0.0008 });
        R.cyl('steel', 0.0045, 0, 0.0012, { dir: [1, 0, 0], x: RX + 0.0018, y: PV[1], z: PV[0], seg: 18 });
        // Side rail on the left: the plate, the dovetail bar on it, three rivets.
        R.side('akBlack', [[-0.072, 0.04], [0.04, 0.04], [0.045, 0.045], [0.045, 0.06], [0.04, 0.063], [-0.072, 0.063], [-0.076, 0.059], [-0.076, 0.044]], 0.003,
            { x: -RX - 0.0012, bevel: 0.0008 });
        R.side('akBlack', [[-0.066, 0.0505], [0.038, 0.0505], [0.038, 0.0615], [-0.066, 0.0615]], 0.0035, { x: -RX - 0.004, bevel: 0.001 });
        for (const z of [-0.058, -0.012, 0.03]) R.lathe('akBlack', [[0, -0.0008], [0.0016, -0.0006], [0.0022, 0], [0, 0]], { dir: [1, 0, 0], x: -RX - 0.0027, y: 0.0445, z, seg: 12 });
        R.done();

        // Side mount (with an optic): the clamp on the rail (its cam lever
        // and tension nut on the left) and a wall up the side, the bridge
        // clear over the top cover, the rail on it; aluminium.
        if (sideMount) {
            const mt = new THREE.Group(); mt.name = 'railMount'; g.add(mt);
            const Mt = kit(mt), X0 = -0.0296, X1 = -0.0208, BT = 0.0965;
            Mt.side('anodBlack', [[-0.064, 0.046], [0.032, 0.046], [0.036, 0.05], [0.036, BT], [-0.104, BT], [-0.104, 0.088], [-0.07, 0.07], [-0.064, 0.064]], X1 - X0,
                { x: (X0 + X1) / 2, bevel: 0.0015 });
            Mt.front('anodBlack', [[X0, 0.0912], [0.0125, 0.0912], [0.0125, BT], [X0, BT]], 0.14, { z: -0.034, bevel: 0.0012 });
            Mt.rail('anodBlack', -0.104, 0.036, BT, { w: 0.021 });
            Mt.box('anodBlack', 0.0035, 0.0075, 0.052, X0 - 0.0017, 0.0565, -0.014, { r: 0.0013 });
            Mt.knurl('steel', 0.0042, 0.0045, { dir: [-1, 0, 0], x: X0 - 0.002, y: 0.0565, z: 0.016, n: 14 });
            Mt.done();
            anchor(g, 'mountOptic', 0, BT + 0.0045, -0.045);
        }

        // Bolt carrier: its side fills the port, a groove along it; the
        // charging handle's stem through the slot and the knob on its end.
        const bc = new THREE.Group(); bc.name = 'boltPart'; bc.userData.travel = 0.085; g.add(bc);
        const C = kit(bc), KX = RX + 0.0145;
        C.box('steel', 0.0019, 0.0148, 0.1, WX + 0.00115, 0.0574, -0.123, { r: 0.0004 });
        C.box('black', 0.0004, 0.0016, 0.07, WX + 0.0022, 0.0545, -0.11, { r: 0.0001 });
        C.cyl('steel', 0.0031, 0, KX - 0.003 - WX, { dir: [1, 0, 0], x: WX + 0.0005, y: 0.0595, z: -0.166, seg: 14 });
        C.lathe('steel', [[0, -0.0038], [0.0042, -0.0035], [0.0057, -0.0016], [0.0059, 0.0014], [0.0045, 0.0036], [0, 0.004]], { dir: [1, 0, 0], x: KX, y: 0.0595, z: -0.166, seg: 16 });
        C.done();
        anchor(bc, 'bolt', KX, 0.0595, -0.166);

        // Sights. Rear: the block (its back caps the top cover), the gas
        // tube's lock lever on its right, the leaf hinged at the front with
        // its slider, the notch plate at the back. The line of sight runs a
        // little above them all and above the upper handguard, so aiming
        // shows the whole front sight, ears and post, over the rear sight;
        // the post's tip is what aims.
        const sights = new THREE.Group(); sights.name = 'sights'; g.add(sights);
        const S = kit(sights);
        S.side('akBlack', [[-0.243, 0.064], [-0.243, 0.093], [-0.239, 0.0985], [-0.204, 0.1003], [-0.196, 0.0998], [-0.196, 0.064]], 0.028, { y: RY, bevel: 0.002 });
        S.side('akBlack', [[-0.197, 0.0605], [-0.197, 0.096], [-0.192, 0.0995], [-0.1825, 0.0995], [-0.18, 0.095], [-0.18, 0.0605]], 0.0345, { y: RY, bevel: 0.0025 });
        S.side('akBlack', [[-0.238, 0.08], [-0.224, 0.08], [-0.222, 0.087], [-0.226, 0.096], [-0.233, 0.097], [-0.238, 0.09]], 0.0022, { x: 0.0151, y: RY, bevel: 0.0006 });
        S.cyl('steel', 0.0022, 0, 0.0009, { dir: [1, 0, 0], x: 0.0162, y: 0.086 + RY, z: -0.231, seg: 12 });
        S.side('akBlack', [[-0.236, 0.0993], [-0.183, 0.1007], [-0.1795, 0.101], [-0.1795, 0.1028], [-0.236, 0.1012]], 0.013, { y: RY, bevel: 0.0004 });
        S.box('akBlack', 0.017, 0.0058, 0.009, 0, 0.1005 + RY, -0.214, { r: 0.0012 });
        for (const sx of [-1, 1]) S.box('steel', 0.0016, 0.0035, 0.0045, sx * 0.0093, 0.1005 + RY, -0.214, { r: 0.0005 });
        const nw = 0.0013, nd = 0.0035, PT = SY - 0.0058, U = [];
        for (let i = 0; i <= 8; i++) { const a = -i / 8 * Math.PI; U.push([nw * Math.cos(a), PT - nd + nw + nw * Math.sin(a)]); }
        S.front('akBlack', [[-0.0068, 0.094 + RY], [0.0068, 0.094 + RY], [0.0068, PT], [nw, PT], ...U, [-nw, PT], [-0.0068, PT]], 0.0024, { z: RZ, bevel: 0.0003 });
        // Front: a ring on the barrel, the block under it (round the
        // cleaning rod's head, the bayonet lug below), the tower with a hole
        // through it, the windage drum in its top, the post on the drum (its
        // tip on the line of sight) between two ears. From behind the ears
        // read "( | )": arcs of one ellipse round the post's tip, open at
        // the top, a little wider than tall (squashed by EK from where they
        // leave the tower); the post is half as tall as they are. Seen from
        // the side they narrow toward the top.
        S.lathe('akBlack', [[0, -0.5565], [0.0108, -0.5565], [0.0108, -0.5455], [0, -0.5455]], { y: BY, seg: 24 });
        S.side('akBlack', [[-0.549, BY + 0.01], [-0.549, BY - 0.012], [-0.544, BY - 0.0225], [-0.522, BY - 0.0225], [-0.512, BY - 0.013], [-0.506, BY - 0.01], [-0.506, BY + 0.01],
            [-0.511, BY + 0.0135], [-0.545, BY + 0.0135]], 0.019, { bevel: 0.002 });
        S.box('akBlack', 0.0075, 0.0075, 0.021, 0, BY - 0.0255, -0.534, { r: 0.0012 });
        // The ears' thickness either side of the ellipse (see SY).
        const ET = 0.0032;
        S.side('akBlack', [[-0.5435, BY + 0.012], [-0.5175, BY + 0.012], [-0.519, TT], [-0.542, TT]], 0.0185,
            { bevel: 0.0012, holes: [circle(PZ, BY + 0.024, 0.0042, 18)] });
        const ear = sx => {
            const on = (d, f) => [-(EA + d) * Math.cos(f), SY + EK * (EB + d) * Math.sin(f)], p = [];
            for (let i = 0; i <= 12; i++) p.push(on(ET / 2, F0 + (F1 - F0) * i / 12));
            // A round cap on the top end, bulging on along the arc.
            const po = on(ET / 2, F1), pi = on(-ET / 2, F1), m = [(po[0] + pi[0]) / 2, (po[1] + pi[1]) / 2];
            const r = Math.hypot(pi[0] - po[0], pi[1] - po[1]) / 2, d = [(pi[0] - po[0]) / (2 * r), (pi[1] - po[1]) / (2 * r)], n = [-d[1], d[0]];
            for (let i = 1; i < 6; i++) { const t = Math.PI * i / 6; p.push([m[0] + r * (-d[0] * Math.cos(t) + n[0] * Math.sin(t)), m[1] + r * (-d[1] * Math.cos(t) + n[1] * Math.sin(t))]); }
            for (let i = 12; i >= 0; i--) p.push(on(-ET / 2, F0 + (F1 - F0) * i / 12));
            // The inner edge runs on down into the tower.
            p.push([p[p.length - 1][0], TT - 0.0015]);
            return p.map(([x, y]) => [sx < 0 ? x : -x, y]);
        };
        const EY = SY + EK * (EB + ET / 2) * Math.sin(F1), narrow = v => { v.z *= 1 - 0.5 * Procgen.smooth(TT + 0.003, EY, v.y); };
        for (const sx of [-1, 1]) S.front('akBlack', ear(sx), 0.024, { z: PZ, bevel: 0.0007, warp: narrow });
        S.cyl('akBlack', 0.0048, -0.0098, 0.0098, { dir: [1, 0, 0], y: TT - 0.006, z: PZ, seg: 20 });
        S.cyl('akBlack', 0.00105, 0, SY - TT + 0.001, { dir: [0, 1, 0], y: TT - 0.001, z: PZ, seg: 12 });
        S.done();

        // Barrel: the slant compensator (its face cut back toward the top,
        // so gas goes up; unless a device takes its place), the barrel, the
        // gas block (a ring on the barrel, the socket for the gas tube, the
        // web between), the gas tube with three vents a side, the cleaning
        // rod and its head.
        const bar = new THREE.Group(); bar.name = 'barrel'; g.add(bar);
        const B = kit(bar);
        if (slant) B.lathe('akBlack', [[0, -0.55], [0.0052, -0.55], [0.0052, -0.578], [0.0106, -0.578], [0.0106, -0.5565], [0, -0.5565]], { y: BY, seg: 28, crease: 40,
            warp: v => { if (v.z < -0.5775) v.z = -0.578 + 0.016 * (v.y + 0.0106) / 0.0212; } });
        B.lathe('akBlack', [[0.0078, -0.549], [0.0078, -0.44], [0.0084, -0.432], [0.0084, -0.193], [0, -0.193]], { y: BY, seg: 24 });
        B.lathe('akBlack', [[0.0078, -0.4555], [0.0108, -0.4555], [0.0116, -0.4535], [0.0116, -0.4385], [0.0108, -0.4365], [0.0078, -0.4365]], { y: BY, seg: 24 });
        B.lathe('akBlack', [[0, -0.4485], [0.0112, -0.4485], [0.0122, -0.4465], [0.0122, -0.4205], [0.0114, -0.4185], [0, -0.4185]], { y: GY, seg: 24 });
        B.side('akBlack', [[-0.4525, BY + 0.004], [-0.439, BY + 0.004], [-0.4215, GY - 0.006], [-0.4215, GY], [-0.4475, GY], [-0.4525, BY + 0.012]], 0.0135, { bevel: 0.0015 });
        B.lathe('akBlack', [[0, -0.4195], [0.0098, -0.4195], [0.0105, -0.418], [0.0105, -0.24], [0, -0.24]], { y: GY, seg: 24 });
        for (const sx of [-1, 1]) for (const z of [-0.41, -0.401, -0.392]) B.cyl('black', 0.0017, 0, 0.0004, { dir: [sx, 0, 0], x: sx * 0.0102, y: GY, z, seg: 12 });
        B.cyl('blued', 0.0028, -0.545, -0.335, { y: BY - 0.017, seg: 14 });
        B.lathe('blued', [[0, -0.5545], [0.0034, -0.5545], [0.0036, -0.552], [0.0036, -0.5455], [0.0028, -0.544], [0, -0.544]], { y: BY - 0.017, seg: 14 });
        B.box('akBlack', 0.0075, 0.0107, 0.012, 0, BY - 0.0159, -0.446, { r: 0.0012 });
        B.done();

        // Handguards: the upper round the gas tube (a gap under it, as on the
        // rifle), the lower with palm swells low on its sides, the steel
        // band holding the lower's front and its lever.
        const hg = new THREE.Group(); hg.name = 'handguard'; g.add(hg);
        // The upper's top half is lowered with the line of sight (RY).
        const H = kit(hg), upper = [[-0.0158, GY - 0.0125], [0.0158, GY - 0.0125]], UT = 0.0168 + RY;
        for (let i = 0; i <= 16; i++) { const a = -0.42 + i / 16 * (Math.PI + 0.84), s = Math.sin(a); upper.push([0.0168 * Math.cos(a), GY + 0.0008 + (s > 0 ? UT : 0.0168) * s]); }
        H.front('wood', upper, 0.105, { z: -0.2955, bevel: 0.004, seg: 3 });
        const swell = v => { v.x *= 0.86 + 0.14 * Math.exp(-(((v.z + 0.262) / 0.042) ** 2)) * Procgen.smooth(BY + 0.006, BY - 0.012, v.y); };
        H.side('wood', [[-0.33, 0.0635], [-0.1935, 0.0635], [-0.1935, 0.026], [-0.2, 0.0195], [-0.232, 0.0145], [-0.268, 0.0135], [-0.3, 0.0165], [-0.318, 0.022], [-0.33, 0.0265]],
            0.047, { bevel: 0.01, seg: 4, crease: 70, warp: swell });
        H.side('akBlack', [[-0.3465, 0.0665], [-0.3295, 0.0665], [-0.3295, 0.0245], [-0.3465, 0.0265]], 0.0425, { bevel: 0.0055, seg: 3, crease: 60 });
        H.box('akBlack', 0.0025, 0.0055, 0.015, 0.0222, 0.05, -0.338, { rx: -0.25, r: 0.0008 });
        H.done();

        // Lower: the stamped trigger guard, trigger, magazine catch ahead of
        // the guard, the plum grip (raked 0.28 rad) and its screw.
        const low = new THREE.Group(); low.name = 'lower'; g.add(low);
        const L = kit(low);
        L.side('akBlack', [[-0.089, 0.019], [-0.089, 0.004], [-0.085, -0.0075], [-0.078, -0.0115], [-0.036, -0.0115], [-0.029, -0.006], [-0.025, 0.004], [-0.025, 0.019]], 0.0115,
            { bevel: 0.0015, holes: [[[-0.0835, 0.0155], [-0.0835, 0.004], [-0.0805, -0.004], [-0.0755, -0.0068], [-0.038, -0.0068], [-0.0325, -0.0028], [-0.0303, 0.0045], [-0.0303, 0.0155]]] });
        L.side('akBlack', [[-0.0575, 0.017], [-0.059, 0.008], [-0.0615, 0.0005], [-0.065, -0.0045], [-0.0625, -0.005], [-0.0585, -0.001], [-0.0545, 0.008], [-0.0525, 0.017]], 0.0055,
            { bevel: 0.001 });
        L.side('akBlack', [[-0.0985, 0.0175], [-0.0905, 0.0175], [-0.09, 0.006], [-0.0925, -0.0035], [-0.0985, -0.0055], [-0.1, -0.001], [-0.0985, 0.005]], 0.013, { bevel: 0.0012 });
        const GA = 0.28, gc = Math.cos(GA), gs = Math.sin(GA), GT = [0.018, -0.002];
        const G = (z, y) => [GT[1] - gs * y + gc * z, GT[0] + gc * y + gs * z];
        L.side('plum', [G(-0.0225, 0.006), G(-0.023, -0.03), G(-0.024, -0.07), G(-0.0255, -0.089), G(-0.0215, -0.0975), G(0.021, -0.0975), G(0.0255, -0.091), G(0.0265, -0.068),
            G(0.025, -0.035), G(0.0235, -0.012), G(0.0255, 0.006)], 0.029, { bevel: 0.008, seg: 3, crease: 60 });
        const gb = G(0.001, -0.0975);
        L.cyl('steel', 0.0034, 0, 0.0012, { dir: [0, -gc, gs], y: gb[1], z: gb[0], seg: 16 });
        L.done();

        // Stock: wood, narrower at the wrist; the steel butt plate with its
        // trap door and latch, the tang over the wrist, a sling loop on the left.
        const stock = new THREE.Group(); stock.name = 'stock'; g.add(stock);
        const St = kit(stock);
        if (parts.stock !== 'fold') {
            const taper = v => { v.x *= 0.74 + 0.26 * Procgen.smooth(0.07, 0.27, v.z); };
            St.side('wood', [[0.0615, 0.0665], [0.12, 0.0615], [0.22, 0.0545], [0.282, 0.0505], [0.2885, 0.047], [0.2895, -0.066], [0.2845, -0.073], [0.272, -0.0713], [0.18, -0.036],
                [0.11, -0.0065], [0.08, 0.0085], [0.066, 0.02], [0.0615, 0.026]], 0.045, { bevel: 0.011, seg: 4, crease: 70, warp: taper });
            St.side('akBlack', [[0.2875, 0.0517], [0.294, 0.0517], [0.2965, 0.047], [0.2965, -0.068], [0.2925, -0.075], [0.2845, -0.074], [0.2885, -0.067], [0.2885, 0.046]], 0.0462,
                { bevel: 0.0035, seg: 2 });
            St.box('akBlack', 0.03, 0.05, 0.0012, 0, -0.01, 0.2968, { r: 0.0005 });
            St.cyl('steel', 0.0035, 0.2968, 0.2978, { y: 0.024, seg: 16 });
            St.box('akBlack', 0.011, 0.0028, 0.036, 0, 0.0662, 0.079, { rx: 0.085, r: 0.0009 });
            St.cyl('steel', 0.0028, 0, 0.0006, { dir: [0, 1, 0], y: 0.0665, z: 0.088, seg: 14 });
            St.lathe('steel', ring(0.0065, 0.0012), { dir: [1, 0, 0], x: -0.0238, y: -0.048, z: 0.243, seg: 18 });
        } else {
            // Underfolder, out: the trunnion block closing the receiver, the
            // pivot under it, a pressed strut down each side (dropping from
            // the pivot, then straight back), the butt: a steel shoulder
            // piece curved to the shoulder, its toe turned forward.
            St.side('akBlack', [[0.058, 0.066], [0.072, 0.066], [0.077, 0.061], [0.077, 0.026], [0.07, 0.018], [0.058, 0.018]], 0.031, { bevel: 0.003 });
            St.cyl('steel', 0.0042, -0.0196, 0.0196, { dir: [1, 0, 0], y: 0.026, z: 0.07, seg: 16 });
            const strut = [[0.064, 0.0195], [0.078, 0.019], [0.098, 0.034], [0.262, 0.026], [0.262, 0.04], [0.096, 0.048], [0.08, 0.042], [0.066, 0.032]];
            for (const sx of [-1, 1]) St.side('akBlack', strut, 0.003, { x: sx * 0.0178, bevel: 0.0008 });
            St.side('akBlack', [[0.252, 0.05], [0.274, 0.053], [0.286, 0.046], [0.292, 0.0], [0.29, -0.056], [0.284, -0.066], [0.268, -0.07], [0.262, -0.064], [0.274, -0.058],
                [0.279, 0.0], [0.274, 0.028], [0.252, 0.032]], 0.04, { bevel: 0.0035, seg: 2, crease: 50 });
            St.side('rubber', [[0.29, 0.046], [0.2935, 0.044], [0.2985, 0.0], [0.2965, -0.054], [0.291, -0.058], [0.2925, 0.0]], 0.036, { bevel: 0.0015, seg: 2 });
        }
        St.done();

        // Curved 30-round magazine (an arc about a centre far ahead; the
        // RPK's 40 runs on further round it): a rib down each side and one
        // along the back, the steel floor plate, feed lips and the top round.
        const magG = new THREE.Group(); magG.name = 'mag'; magG.position.set(0, 0, -0.13); g.add(magG);
        const M = kit(magG), MR = 0.26, AE = parts.mag === 'ext' ? 1.07 : 0.84, Y0 = 0.034, arc = (r, a) => [-MR + r * Math.cos(a), Y0 - r * Math.sin(a)];
        M.side('bakelite', band(arc, MR - 0.03, MR + 0.03, 0, AE), 0.0265, { bevel: 0.0022 });
        M.side('bakelite', band(arc, MR - 0.0035, MR + 0.0035, 0.1, AE - 0.05), 0.0285, { bevel: 0.0012 });
        M.side('bakelite', band(arc, MR + 0.0185, MR + 0.0235, 0.1, AE - 0.05), 0.0285, { bevel: 0.0012 });
        M.side('akBlack', [arc(MR + 0.0315, AE - 0.004), arc(MR + 0.0315, AE + 0.02), arc(MR - 0.0315, AE + 0.02), arc(MR - 0.0315, AE - 0.004)], 0.029, { bevel: 0.002 });
        for (const sx of [-1, 1]) M.box('bakelite', 0.003, 0.005, 0.034, sx * 0.0105, Y0 + 0.002, 0.006, { r: 0.001 });
        M.lathe('copper', [[0, -0.0285], [0.0016, -0.0275], [0.0029, -0.0245], [0.0037, -0.019], [0.0039, -0.0135], [0.0039, -0.011]], { y: Y0 + 0.002, seg: 16 });
        M.lathe('brass', [[0.0041, -0.0112], [0.0041, -0.0075], [0.0055, -0.0045], [0.0057, 0.025], [0.0049, 0.0258], [0.0049, 0.0268], [0.0057, 0.0272], [0.0057, 0.0285], [0, 0.0285]],
            { y: Y0 + 0.002, seg: 16 });
        M.done();

        // Where the hand holds the magazine when it is home: low on its curve.
        const d = arc(MR, AE - 0.06);
        anchor(g, 'gripR', 0, -0.005, 0.012);
        anchor(g, 'gripL', 0, 0.003, -0.262);
        anchor(g, 'magwell', 0, d[1] - 0.008, -0.13 + d[0]);
        anchor(g, 'eject', RX + 0.001, 0.056, -0.105);
        anchor(g, 'muzzle', 0, BY, -0.571);
        anchor(g, 'sight', 0, SY, RZ);
        anchor(g, 'mountMuzzle', 0, BY, -0.5565);
        anchor(g, 'mountUnder', 0, 0.0135, -0.262);
        // fit: what a mounted part needs to know (render/attachments.js).
        g.userData = { hip: [0.22, -0.215, -0.37], hipRot: [0.02, 0.03, -0.03], adsDist: 0.33, boltOnFire: true,
            style: STYLES.akm, fit: { muzzle: { r: 0.0078, dev: 0.0115, R: 0.021, L: 0.19, back: 0.02, qd: true }, optic: {} } };
        return g;
    }

    // MP5 (A2), after the showcase clip's inspect. Parts: the receiver
    // (stamped body, round on top, a rib down each side, the ejection port
    // with the bolt in it, the magazine well, push pins, the cocking tube
    // over the barrel with the lever's slot and the notch it locks into),
    // a claw mount with a rail on top ('railMount'), the sights (a drum
    // rear sight: from behind, a block with a round aperture wide enough
    // to frame the front hood; a hooded post on the end of the tube), the
    // barrel with its three lugs, the slim handguard, the lower (Navy
    // trigger group: housing, guard, trigger, a textured grip with finger
    // grooves, the selector on the left, the paddle release), the A2 fixed
    // stock, the curved 30-round magazine, and the cocking lever
    // (boltPart). Parts: mag 'ext' (40 rounds, a longer arc), stock 'a3'
    // (retractable: end cap, two struts, a curved butt plate) or 'none' (the
    // end cap and a sling loop), under 'vgrip' (a railed handguard with a
    // vertical grip, where the left hand then holds). mountMuzzle is where
    // a device's back end sits (over the lugs), mountOptic the rail's top.
    function mp5(parts = {}) {
        const g = new THREE.Group(), BY = 0.06, TY = 0.086, SY = 0.121, RX = 0.0175, RZ = 0.03, FZ = -0.335;
        // Grip space, as the pistol's: down the grip and across it, raked back 0.3 rad.
        const GA = 0.3, gc = Math.cos(GA), gs = Math.sin(GA), GT = [0.02, 0.004];
        const G = (z, y) => [GT[1] - gs * y + gc * z, GT[0] + gc * y + gs * z];

        const rec = new THREE.Group(); rec.name = 'receiver'; g.add(rec);
        const R = kit(rec), roof = [];
        for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI; roof.push([RX * Math.cos(a), 0.079 + RX * Math.sin(a)]); }
        // Body in three lengths, the middle one with the port cut in its right side.
        const rsec = port => [[-RX + 0.003, 0.029], [RX - 0.003, 0.029], [RX, 0.032], ...(port ? [[RX, 0.052], [0.009, 0.052], [0.009, 0.077], [RX, 0.077]] : []), ...roof, [-RX, 0.032]];
        R.front('anodBlack', rsec(false), 0.105, { z: -0.1375 });
        R.front('anodBlack', rsec(true), 0.045, { z: -0.0625 });
        R.front('anodBlack', rsec(false), 0.095, { z: 0.0075 });
        // The bolt in the port, a rib down each side, the magazine well, push pins for the lower.
        R.box('steel', 0.001, 0.0235, 0.043, 0.0094, 0.0645, -0.0625, { r: 0.0003 });
        R.box('anodBlack', 2 * RX + 0.0014, 0.0035, 0.235, 0, 0.044, -0.0675, { r: 0.0008 });
        R.side('anodBlack', [[-0.126, 0.032], [-0.082, 0.032], [-0.082, 0.0], [-0.086, -0.006], [-0.122, -0.006], [-0.126, -0.002]], 0.03, { bevel: 0.002 });
        for (const z of [-0.074, 0.046]) R.cyl('steel', 0.0028, -RX - 0.001, RX + 0.001, { dir: [1, 0, 0], y: 0.034, z, seg: 14 });
        // Cocking tube, the lever's slot on its left and the notch at the back where it locks.
        R.lathe('anodBlack', [[0, -0.342], [0.0105, -0.342], [0.0125, -0.34], [0.0125, -0.185], [0, -0.185]], { y: TY, seg: 28 });
        R.box('black', 0.0012, 0.0035, 0.092, -0.0122, TY + 0.001, -0.259, { r: 0.0003 });
        R.box('black', 0.0012, 0.0065, 0.004, -0.0121, TY + 0.0038, -0.2155, { r: 0.0003 });
        R.done();

        // Claw mount: two clamps over the round top (a screw knob on the
        // left of each), a base, the rail; its top under the line of sight.
        const mount = new THREE.Group(); mount.name = 'railMount'; g.add(mount);
        const Mt = kit(mount), claw = [[-0.02, 0.076], [-0.02, 0.097], [-0.016, 0.1035], [0.016, 0.1035], [0.02, 0.097], [0.02, 0.076]];
        for (let i = 0; i <= 14; i++) { const a = -0.17 + i / 14 * (Math.PI + 0.34); claw.push([0.0179 * Math.cos(a), 0.079 + 0.0179 * Math.sin(a)]); }
        for (const z of [-0.11, 0.0]) {
            Mt.front('anodBlack', claw, 0.014, { z, bevel: 0.001 });
            Mt.knurl('steel', 0.0042, 0.006, { dir: [-1, 0, 0], x: -0.023, y: 0.088, z, n: 16 });
        }
        Mt.box('anodBlack', 0.019, 0.0075, 0.132, 0, 0.09975, -0.054, { r: 0.0012 });
        Mt.rail('anodBlack', -0.12, 0.012, 0.1035, { w: 0.021 });
        Mt.done();

        const sights = new THREE.Group(); sights.name = 'sights'; g.add(sights);
        const Sg = kit(sights);
        // Rear: base, the drum's housing with the aperture, the drum's round sides.
        Sg.box('anodBlack', 0.017, 0.006, 0.03, 0, 0.0985, RZ, { r: 0.0015 });
        Sg.front('anodBlack', [[-0.009, 0.0965], [0.009, 0.0965], [0.009, SY + 0.004], [0.0055, SY + 0.0075], [-0.0055, SY + 0.0075], [-0.009, SY + 0.004]], 0.016,
            { z: RZ, bevel: 0.001, holes: [circle(0, SY, 0.0042, 24)] });
        for (const sx of [-1, 1]) Sg.cyl('anodBlack', 0.0115, 0.009, 0.0106, { dir: [sx, 0, 0], y: SY - 0.006, z: RZ, seg: 24 });
        // Front: a cap on the end of the tube, a ring round the barrel and
        // the web between, a stem up to the hood, the hood, the post in it
        // (its tip on the line of sight).
        Sg.lathe('anodBlack', [[0, FZ - 0.008], [0.0138, FZ - 0.008], [0.0138, FZ + 0.008], [0, FZ + 0.008]], { y: TY, seg: 28 });
        Sg.lathe('anodBlack', [[0.0086, FZ - 0.008], [0.0114, FZ - 0.008], [0.0114, FZ + 0.008], [0.0086, FZ + 0.008]], { y: BY, seg: 24 });
        Sg.side('anodBlack', [[FZ - 0.007, BY], [FZ + 0.007, BY], [FZ + 0.007, TY], [FZ - 0.007, TY]], 0.011, { bevel: 0.0015 });
        Sg.side('anodBlack', [[FZ - 0.0065, TY], [FZ + 0.0065, TY], [FZ + 0.0045, SY - 0.0095], [FZ - 0.0045, SY - 0.0095]], 0.007, { bevel: 0.0012 });
        Sg.front('anodBlack', circle(0, SY, 0.0105, 28), 0.009, { z: FZ, bevel: 0.0008, holes: [circle(0, SY, 0.0085, 28)] });
        Sg.box('anodBlack', 0.0018, 0.0098, 0.0025, 0, SY - 0.0049, FZ, { r: 0.0003 });
        Sg.done();

        // Barrel: bore, crown, the three lugs for a suppressor and the collar behind them.
        const bar = new THREE.Group(); bar.name = 'barrel'; g.add(bar);
        const B = kit(bar);
        B.lathe('nitride', [[0, -0.422], [0.0046, -0.422], [0.0046, -0.4305], [0.0068, -0.4305], [0.0074, -0.4298], [0.0074, -0.418], [0.0086, -0.416], [0.0086, -0.19], [0, -0.19]],
            { y: BY, seg: 28 });
        for (let i = 0; i < 3; i++) {
            const a = Math.PI / 2 + i * Math.PI * 2 / 3;
            B.box('nitride', 0.0062, 0.004, 0.011, Math.cos(a) * 0.0098, BY + Math.sin(a) * 0.0098, -0.4055, { rz: a - Math.PI / 2, r: 0.0008 });
        }
        B.lathe('nitride', [[0.0086, -0.394], [0.0106, -0.3925], [0.0106, -0.3855], [0.0086, -0.384]], { y: BY, seg: 28 });
        B.done();

        // Slim handguard round the barrel, flared at the front; the tube sinks into its top.
        const hg = new THREE.Group(); hg.name = 'handguard'; g.add(hg);
        const H = kit(hg), vgrip = parts.under === 'vgrip';
        if (!vgrip) H.lathe('black', [[0.0095, -0.3255], [0.0175, -0.3245], [0.0212, -0.32], [0.0218, -0.313], [0.0196, -0.305], [0.0192, -0.292], [0.0196, -0.21], [0.0202, -0.199],
            [0.0196, -0.1935], [0.0095, -0.1925]], { y: 0.058, seg: 32, squash: [1.08, 1.22] });
        else {
            // Railed: a rounded box round the barrel, tucked under the tube,
            // a rail below and one each side; the grip clamped on the bottom
            // rail (stippled, raked a little forward, an end cap).
            H.front('black', [[-0.0225, 0.072], [-0.0225, 0.04], [-0.018, 0.0345], [0.018, 0.0345], [0.0225, 0.04], [0.0225, 0.072], [0.0135, 0.0755], [-0.0135, 0.0755]],
                0.128, { z: -0.259, bevel: 0.002, holes: [circle(0, BY, 0.0095, 20)] });
            H.rail('black', -0.318, -0.2, 0.0345, { face: 'down', w: 0.02 });
            for (const [face, x] of [['right', 0.0225], ['left', -0.0225]]) H.rail('black', -0.31, -0.24, 0.056, { face, x, w: 0.018 });
            const gd = [0, -1, -0.12];
            H.box('black', 0.025, 0.008, 0.034, 0, 0.026, -0.27, { r: 0.0015 });
            H.lathe('stipple', [[0, 0], [0.0118, 0], [0.0132, 0.004], [0.0136, 0.03], [0.0128, 0.04], [0.0136, 0.05], [0.0138, 0.068], [0, 0.068]], { dir: gd, y: 0.023, z: -0.27, seg: 22 });
            H.lathe('black', [[0, 0.067], [0.0142, 0.067], [0.0146, 0.072], [0.0132, 0.077], [0, 0.077]], { dir: gd, y: 0.023, z: -0.27, seg: 22 });
        }
        H.done();

        // Lower: trigger housing from the front pin to the rear, the guard
        // (its opening ends at the front of the grip), trigger, grip (a
        // little narrower than the housing it runs up into), selector, paddle.
        const low = new THREE.Group(); low.name = 'lower'; g.add(low);
        const L = kit(low);
        L.side('black', [[-0.08, 0.037], [0.052, 0.037], [0.052, 0.024], [0.046, 0.016], [0.03, 0.012], [-0.02, 0.012], [-0.07, 0.018], [-0.08, 0.026]], 0.031, { bevel: 0.003 });
        L.side('black', [[-0.0705, 0.024], [-0.0705, -0.004], [-0.067, -0.011], [-0.059, -0.0135], [-0.015, -0.0135], [-0.006, -0.0145], [0.002, 0.024]], 0.012,
            { bevel: 0.002, holes: [[[-0.064, 0.016], [-0.064, -0.002], [-0.061, -0.0065], [-0.056, -0.0085], [-0.0165, -0.0085], [-0.0125, -0.0068], [-0.0112, -0.0035], [-0.0171, 0.016]]] });
        L.side('nitride', [[-0.0362, 0.016], [-0.0378, 0.008], [-0.0412, 0.0], [-0.0438, -0.0035], [-0.0418, -0.0042], [-0.0378, -0.0008], [-0.0335, 0.008], [-0.0312, 0.016]],
            0.006, { bevel: 0.0012 });
        L.side('stipple', [G(-0.021, 0.015), G(-0.021, -0.034), G(-0.0235, -0.044), G(-0.0212, -0.054), G(-0.021, -0.064), G(-0.0235, -0.074), G(-0.0212, -0.084),
            G(-0.022, -0.1), G(-0.018, -0.108), G(0.022, -0.108), G(0.0255, -0.1), G(0.027, -0.07), G(0.026, -0.03), G(0.024, 0.015)], 0.0302, { bevel: 0.008, seg: 3, crease: 60 });
        L.cyl('nitride', 0.0048, 0, 0.0015, { dir: [-1, 0, 0], x: -0.0153, y: 0.027, z: 0.013, seg: 18 });
        L.box('nitride', 0.0018, 0.0042, 0.019, -0.0165, 0.0225, 0.0045, { rx: -0.49, r: 0.0006 });
        L.box('black', 0.012, 0.017, 0.0035, 0, 0.007, -0.0808, { rx: 0.22, r: 0.001 });
        L.done();

        // A2 fixed stock: the rounded comb runs on from the top of the
        // receiver, the belly rises from the toe; a rubber butt pad, the pin.
        const stock = new THREE.Group(); stock.name = 'stock'; g.add(stock);
        const St = kit(stock), sk = parts.stock || 'a2';
        if (sk === 'a2') {
            St.side('black', [[0.048, 0.093], [0.12, 0.097], [0.25, 0.102], [0.262, 0.103], [0.267, 0.095], [0.27, -0.038], [0.263, -0.047], [0.25, -0.044], [0.15, -0.004],
                [0.09, 0.018], [0.06, 0.026], [0.048, 0.03]], 0.042, { bevel: 0.012, seg: 4, crease: 70 });
            St.side('rubber', [[0.266, 0.104], [0.281, 0.105], [0.284, -0.046], [0.268, -0.048]], 0.044, { bevel: 0.008, seg: 3, crease: 60 });
            St.cyl('steel', 0.0032, -0.0215, 0.0215, { dir: [1, 0, 0], y: 0.068, z: 0.062, seg: 16 });
        } else {
            // The end cap closing the receiver (with the A3, the guides its struts run in).
            St.side('black', [[0.046, 0.094], [0.068, 0.094], [0.073, 0.088], [0.073, 0.032], [0.066, 0.026], [0.046, 0.026]], 0.038, { bevel: 0.005, seg: 3, crease: 60 });
            St.cyl('steel', 0.0032, -0.0195, 0.0195, { dir: [1, 0, 0], y: 0.068, z: 0.062, seg: 16 });
            if (sk === 'a3') {
                for (const sx of [-1, 1]) {
                    St.box('black', 0.009, 0.015, 0.03, sx * 0.0215, 0.079, 0.063, { r: 0.002 });
                    St.cyl('steel', 0.0042, 0.07, 0.254, { x: sx * 0.0215, y: 0.079, seg: 16 });
                    St.box('black', 0.009, 0.016, 0.014, sx * 0.0215, 0.079, 0.249, { r: 0.002 });
                }
                // Butt plate, curved to the shoulder, and its rubber pad.
                St.side('black', [[0.244, 0.1], [0.257, 0.102], [0.261, 0.092], [0.265, 0.02], [0.261, -0.046], [0.255, -0.052], [0.244, -0.048], [0.249, 0.02]], 0.05,
                    { bevel: 0.006, seg: 3, crease: 60 });
                St.side('rubber', [[0.26, 0.097], [0.27, 0.095], [0.274, 0.02], [0.27, -0.046], [0.26, -0.048], [0.264, 0.02]], 0.05, { bevel: 0.005, seg: 2, crease: 60 });
            } else St.lathe('steel', [[0.0052, -0.0016], [0.0074, -0.0016], [0.0074, 0.0016], [0.0052, 0.0016], [0.0052, -0.0016]], { dir: [1, 0, 0], y: 0.058, z: 0.083, seg: 18 });
        }
        St.done();

        // Curved magazine (an arc about a centre far ahead): a raised rib on
        // each side, the floor plate, feed lips and the top round.
        const magG = new THREE.Group(); magG.name = 'mag'; magG.position.set(0, 0, -0.104); g.add(magG);
        const M = kit(magG), MR = 0.38, AE = parts.mag === 'ext' ? 0.59 : 0.44, arc = (r, a) => [-MR + r * Math.cos(a), 0.03 - r * Math.sin(a)], band = (r0, r1, a0, a1) => {
            const p = [];
            for (let i = 0; i <= 12; i++) p.push(arc(r1, a0 + (a1 - a0) * i / 12));
            for (let i = 12; i >= 0; i--) p.push(arc(r0, a0 + (a1 - a0) * i / 12));
            return p;
        };
        M.side('nitride', band(MR - 0.016, MR + 0.016, 0, AE), 0.0215, { bevel: 0.0012 });
        M.side('nitride', band(MR - 0.005, MR + 0.005, 0.05, AE - 0.03), 0.0233, { bevel: 0.0009 });
        M.side('nitride', [arc(MR + 0.0185, AE - 0.006), arc(MR + 0.0185, AE + 0.02), arc(MR - 0.0175, AE + 0.02), arc(MR - 0.0175, AE - 0.006)], 0.025, { bevel: 0.002 });
        for (const sx of [-1, 1]) M.box('nitride', 0.003, 0.004, 0.026, sx * 0.0085, 0.032, 0, { r: 0.0008 });
        M.lathe('copper', [[0, -0.0148], [0.0022, -0.0143], [0.0038, -0.0128], [0.0045, -0.0105], [0.0045, -0.0045]], { y: 0.0345, z: -0.0005, seg: 18 });
        M.lathe('brass', [[0.0049, -0.0046], [0.0049, 0.0118], [0.0043, 0.0127], [0.0049, 0.0136], [0.0049, 0.0148], [0, 0.0148]], { y: 0.0345, z: -0.0005, seg: 18 });
        M.done();

        // Cocking lever: out of its slot, folded forward, a polymer knob on
        // its end. Pulled back and locked up before a reload, slapped home after.
        const lever = new THREE.Group(); lever.name = 'boltPart'; lever.position.set(-0.0125, TY + 0.001, -0.29); lever.userData.travel = 0.075; g.add(lever);
        const Lv = kit(lever);
        Lv.box('steel', 0.016, 0.0035, 0.005, -0.006, 0, -0.004, { ry: -0.55, r: 0.0008 });
        Lv.cyl('black', 0.0048, -0.006, 0.006, { dir: [0, 1, 0], x: -0.0138, z: -0.0088, seg: 18 });
        Lv.done();
        anchor(lever, 'bolt', -0.024, 0, -0.008);

        anchor(g, 'gripR', 0, -0.005, 0.012);
        anchor(g, 'gripL', 0, vgrip ? -0.012 : 0.025, vgrip ? -0.272 : -0.29);
        // Where the hand holds the magazine when it is home: under the floor
        // plate (further round the arc for the long one).
        const d0 = arc(MR, 0.45), d1 = arc(MR, AE + 0.01);
        anchor(g, 'magwell', 0, -0.15 + d1[1] - d0[1], -0.148 + d1[0] - d0[0]);
        anchor(g, 'eject', 0.022, 0.066, -0.0625);
        anchor(g, 'muzzle', 0, BY, -0.4305);
        anchor(g, 'sight', 0, SY, RZ);
        anchor(g, 'mountMuzzle', 0, BY, -0.392);
        anchor(g, 'mountOptic', 0, 0.1105, -0.054);
        anchor(g, 'mountUnder', 0, 0.034, -0.26);
        // fit: what a mounted part needs to know (render/attachments.js).
        g.userData = { hip: [0.2, -0.2, -0.34], hipRot: [0.02, 0.035, -0.03], adsDist: 0.2,
            style: vgrip ? { ...STYLES.mp5, hands: VGRIP } : STYLES.mp5, fit: { muzzle: { r: 0.0086, crown: -0.4305, lugs: true }, optic: {} } };
        return g;
    }

    // M870, after the showcase clip's inspect (7:06): a pump-action 12
    // gauge. Parts: the nickel receiver (the ejection port cut through its
    // right side, the bolt in it; the loading port underneath between two
    // lips, the shell lifter in it; a framed panel on the left; trigger
    // group pins, the trigger guard with the cross-bolt safety and the
    // action-bar lock), the sights (a slotted rail with a ghost ring at its
    // back; a blade with a fibre insert on a band at the muzzle), the
    // barrel, the magazine tube with its cap and the barrel ring that
    // clamps it, the walnut pistol-grip stock (rubber pad, sling stud), the
    // pump (boltPart: a smooth walnut forend flared at the back, on two
    // action bars, the bolt riding with it), and the shell the left hand
    // loads. Parts: optic (on the rail, the ghost ring taken off), mag
    // 'ext' (the tube run on to the muzzle, a second clamp, the cap at the
    // end). mountMuzzle is the barrel's end, mountOptic the rail's top.
    function shotgun(parts = {}) {
        const g = new THREE.Group(), BY = 0.072, MY = 0.038, SY = 0.116, ghost = !parts.optic || parts.optic === 'ghost', ext = parts.mag === 'ext';

        const rec = new THREE.Group(); rec.name = 'receiver'; g.add(rec);
        const R = kit(rec);
        const body = [[-0.176, 0.026], [-0.176, 0.083], [-0.171, 0.089], [-0.005, 0.089], [0.025, 0.086], [0.046, 0.076], [0.046, 0.02], [0.04, 0.012],
            [-0.074, 0.012], [-0.08, 0.018], [-0.082, 0.027], [-0.158, 0.027], [-0.16, 0.018], [-0.168, 0.022]];
        R.side('nickel', body, 0.0315, { x: -0.00325, bevel: 0.005, seg: 3, crease: 55 });
        // The right side, cut through for the ejection port; the dark inside behind it.
        R.side('nickel', body, 0.015, { x: 0.0115, bevel: 0.0035, seg: 2, crease: 55, holes: [rr(-0.095, -0.037, 0.047, 0.069, 0.004)] });
        R.box('black', 0.0004, 0.03, 0.068, 0.01255, 0.058, -0.066, { r: 0 });
        // A framed panel milled in the left side.
        R.side('nickel', rr(-0.152, -0.03, 0.03, 0.078, 0.006), 0.0012, { x: -0.0193, bevel: 0.0004, holes: [rr(-0.148, -0.034, 0.034, 0.074, 0.004)] });
        // Loading port: the sides run on down as two lips; inside, the dark
        // floor and the shell lifter.
        for (const sx of [-1, 1]) R.side('nickel', [[-0.1595, 0.036], [-0.0805, 0.036], [-0.0805, 0.0185], [-0.1595, 0.0185]], 0.005, { x: sx * 0.0165, bevel: 0.0012 });
        R.box('black', 0.028, 0.002, 0.077, 0, 0.0262, -0.12, { r: 0 });
        R.box('steel', 0.019, 0.002, 0.066, 0, 0.0248, -0.123, { r: 0.0006 });
        R.box('steel', 0.006, 0.0025, 0.01, 0, 0.0238, -0.093, { r: 0.0006 });
        for (const z of [-0.05, 0.022]) R.cyl('steel', 0.0028, -0.0198, 0.0198, { dir: [1, 0, 0], y: 0.024, z });
        // Trigger guard (the cross-bolt safety behind the trigger, the
        // action-bar lock at its front left) and trigger.
        R.side('black', [[-0.072, 0.014], [-0.07, 0.0], [-0.06, -0.016], [-0.016, -0.016], [-0.006, -0.006], [-0.004, 0.014]], 0.012,
            { bevel: 0.002, holes: [[[-0.064, 0.009], [-0.063, 0.0], [-0.056, -0.01], [-0.019, -0.01], [-0.012, -0.002], [-0.011, 0.009]]] });
        R.side('steel', [[-0.042, 0.012], [-0.036, 0.012], [-0.035, 0.0], [-0.039, -0.008], [-0.043, -0.006], [-0.041, 0.002]], 0.005, { bevel: 0.0008 });
        R.cyl('black', 0.0032, -0.009, 0.009, { dir: [1, 0, 0], y: 0.006, z: -0.016 });
        R.side('black', [[-0.072, 0.012], [-0.064, 0.012], [-0.066, 0.004], [-0.071, 0.002]], 0.0025, { x: -0.0072, bevel: 0.0006 });
        R.done();

        // Sights: the rail on the receiver, the ghost ring at its back (base,
        // two ears, the ring on its post); at the muzzle a band, the blade on
        // it, a fibre insert on top.
        const sights = new THREE.Group(); sights.name = 'sights'; g.add(sights);
        const S = kit(sights);
        S.rail('black', -0.15, 0.03, 0.089, { w: 0.016 });
        if (ghost) {
            S.box('black', 0.022, 0.008, 0.026, 0, 0.0995, 0.0, { r: 0.0015 });
            for (const sx of [-1, 1]) S.side('black', [[-0.008, 0.103], [0.008, 0.103], [0.006, 0.124], [-0.004, 0.124]], 0.004, { x: sx * 0.0105, bevel: 0.0008 });
            S.box('black', 0.006, 0.012, 0.005, 0, 0.106, 0.0, { r: 0.001 });
            S.lathe('black', [[0.0042, 0.0025], [0.0042, -0.0025], [0.0072, -0.0025], [0.0072, 0.0025], [0.0042, 0.0025]], { y: SY, seg: 24, crease: 60 });
        }
        S.lathe('black', [[0.0114, -0.668], [0.0128, -0.666], [0.0128, -0.646], [0.0114, -0.644]], { y: BY, seg: 28 });
        S.side('black', [[-0.668, BY + 0.01], [-0.645, BY + 0.01], [-0.648, 0.106], [-0.653, SY], [-0.664, SY], [-0.668, 0.106]], 0.005, { bevel: 0.0006 });
        S.cyl('fiber', 0.0021, -0.664, -0.6525, { y: SY - 0.003, seg: 12 });
        S.done();

        // Barrel, with its bore.
        const bar = new THREE.Group(); bar.name = 'barrel'; g.add(bar);
        const B = kit(bar);
        B.lathe('nickel', [[0, -0.668], [0.0093, -0.668], [0.0093, -0.685], [0.0114, -0.685], [0.0114, -0.6], [0.0118, -0.4], [0.0122, -0.2], [0.0122, -0.176]],
            { y: BY, seg: 32 });
        B.done();

        // Magazine tube, its cap, and the barrel ring that clamps the barrel to it.
        const tube = new THREE.Group(); tube.name = 'magTube'; g.add(tube);
        const T = kit(tube);
        T.cyl('nickel', 0.0105, -0.6, -0.176, { y: MY, seg: 28 });
        if (!ext) T.lathe('nickel', [[0, -0.632], [0.009, -0.632], [0.0122, -0.628], [0.0125, -0.604], [0.011, -0.6], [0, -0.6]], { y: MY, seg: 28 });
        else {
            // The extension: a collar where the cap was, the tube on to the
            // muzzle, a clamp round barrel and tube, the cap at its end.
            T.lathe('black', [[0.0103, -0.6075], [0.0117, -0.607], [0.0119, -0.605], [0.0119, -0.597], [0.0117, -0.595], [0.0103, -0.5945]], { y: MY, seg: 28 });
            T.cyl('black', 0.0103, -0.666, -0.6, { y: MY, seg: 28 });
            T.lathe('black', [[0.0116, -0.638], [0.0134, -0.6375], [0.0137, -0.6355], [0.0137, -0.6265], [0.0134, -0.6245], [0.0116, -0.624]], { y: BY, seg: 28 });
            T.lathe('black', [[0.0101, -0.638], [0.0119, -0.6375], [0.0122, -0.6355], [0.0122, -0.6265], [0.0119, -0.6245], [0.0101, -0.624]], { y: MY, seg: 28 });
            T.side('black', [[-0.638, MY], [-0.624, MY], [-0.624, BY], [-0.638, BY]], 0.014, { bevel: 0.002 });
            T.cyl('steel', 0.0028, 0, 0.0012, { dir: [1, 0, 0], x: 0.007, y: (MY + BY) / 2, z: -0.631, seg: 14 });
            T.lathe('black', [[0, -0.684], [0.0085, -0.684], [0.0116, -0.681], [0.0119, -0.67], [0.0108, -0.666], [0, -0.666]], { y: MY, seg: 28 });
        }
        T.side('nickel', [[-0.598, MY], [-0.574, MY], [-0.574, BY], [-0.598, BY]], 0.02, { bevel: 0.003 });
        T.done();

        // Pistol-grip stock in one piece: the comb runs on from the top of
        // the receiver, the grip rakes back under it, the belly rises from
        // the toe to the grip. The rubber pad, a sling stud under the toe.
        const stock = new THREE.Group(); stock.name = 'stock'; g.add(stock);
        const St = kit(stock);
        St.side('walnut', [[0.04, 0.076], [0.1, 0.07], [0.24, 0.066], [0.334, 0.065], [0.342, 0.058], [0.348, -0.056], [0.34, -0.062],
            [0.24, -0.034], [0.15, -0.012], [0.11, -0.009], [0.088, -0.018], [0.075, -0.036], [0.074, -0.06], [0.077, -0.082], [0.072, -0.093],
            [0.044, -0.097], [0.034, -0.088], [0.026, -0.062], [0.016, -0.036], [0.007, -0.014], [0.003, 0.004], [0.01, 0.012], [0.04, 0.012]],
            0.036, { bevel: 0.011, seg: 4, crease: 70 });
        St.side('rubber', [[0.346, 0.067], [0.364, 0.068], [0.372, -0.06], [0.354, -0.063]], 0.038, { bevel: 0.007, seg: 3, crease: 60 });
        St.cyl('steel', 0.0038, -0.002, 0.0035, { dir: [0, -0.96, -0.27], y: -0.051, z: 0.3, seg: 16 });
        St.lathe('steel', ring(0.006, 0.0011), { dir: [1, 0, 0], y: -0.0605, z: 0.2974, seg: 18 });
        St.done();

        // Pump: a smooth walnut forend round the magazine tube, flared at the
        // back, a nut at each end; two action bars run back into the
        // receiver; the bolt rides with them, seen in the ejection port (a
        // groove along it, the extractor at its face).
        const pump = new THREE.Group(); pump.name = 'boltPart'; pump.position.set(0, MY, -0.35); pump.userData.travel = 0.09; g.add(pump);
        const F = kit(pump);
        F.lathe('walnut', [[0.0108, -0.088], [0.0172, -0.088], [0.0196, -0.0845], [0.0205, -0.076], [0.0208, -0.05], [0.0211, 0.02], [0.0216, 0.05], [0.0226, 0.066],
            [0.0244, 0.077], [0.0248, 0.0835], [0.0232, 0.0885], [0.0108, 0.0885]], { seg: 36, squash: [0.94, 1.02] });
        F.lathe('nitride', [[0.0106, -0.0955], [0.0124, -0.0955], [0.0129, -0.0935], [0.0129, -0.088], [0.0106, -0.088]], { seg: 24 });
        F.lathe('nitride', [[0.0112, 0.0885], [0.0135, 0.0885], [0.0135, 0.094], [0.0112, 0.094]], { seg: 24 });
        for (const sx of [-1, 1]) F.box('steel', 0.002, 0.006, 0.13, sx * 0.0118, -0.002, 0.15, { r: 0.0006 });
        // (Pump space: world z + 0.35, world y - MY.)
        F.box('steel', 0.0036, 0.022, 0.058, 0.0145, 0.0575 - MY, -0.066 + 0.35, { r: 0.0006 });
        F.box('black', 0.0004, 0.0016, 0.044, 0.0165, 0.062 - MY, -0.062 + 0.35, { r: 0.0001 });
        F.box('steel', 0.0012, 0.0055, 0.012, 0.0166, 0.0525 - MY, -0.089 + 0.35, { r: 0.0004 });
        F.done();
        anchor(pump, 'gripL', 0, -0.03, 0.0);

        // The shell the left hand brings: a red hull, a brass head at the back.
        const shell = new THREE.Group(); shell.name = 'shellItem'; shell.visible = false; g.add(shell);
        const Sh = kit(shell);
        Sh.lathe('hull', [[0, -0.0335], [0.0075, -0.0335], [0.0102, -0.031], [0.0102, 0.02]], { seg: 18 });
        Sh.lathe('brass', [[0.0104, 0.017], [0.0104, 0.03], [0.0113, 0.0302], [0.0113, 0.033], [0, 0.033]], { seg: 18 });
        Sh.done();

        anchor(g, 'gripR', 0, -0.005, 0.012);
        anchor(g, 'port', 0, 0.0, -0.11);
        anchor(g, 'magwell', 0, 0.0, -0.11);
        anchor(g, 'eject', 0.024, 0.06, -0.06);
        // Ejection port on the right: an empty gun gets its first shell here.
        anchor(g, 'ejPort', 0.05, 0.035, -0.06);
        anchor(g, 'ejPortOff', 0.11, 0.03, -0.02);
        anchor(g, 'muzzle', 0, BY, -0.69);
        anchor(g, 'sight', 0, SY, 0.0);
        anchor(g, 'mountMuzzle', 0, BY, -0.685);
        anchor(g, 'mountOptic', 0, 0.0935, -0.06);
        g.userData = { hip: [0.22, -0.215, -0.37], hipRot: [0.02, 0.03, -0.03], adsDist: 0.2,
            manualEject: true, caseColor: 0xb3261e, caseScale: 2.6, fit: { muzzle: { r: 0.0114, bore: 0.0093 }, optic: {} },
            style: STYLES.shotgun };
        return g;
    }

    // M700: a Remington 700 action in a black aluminium chassis, at real
    // size, and a bolt whose handle lifts before it slides back (userData
    // lift / liftPart, see viewmodel.js). Parts: the action and the chassis
    // centre with the grip and trigger ('receiver'), the slotted handguard
    // with the full-length rail ('handguard'), the heavy barrel with its
    // three-port brake ('barrel'), the skeleton stock with its cheek riser
    // ('stock'), the scope in two rings ('optic'), the detachable
    // magazine ('mag') and the bolt (boltPart). Parts: muzzle (a device in
    // place of the brake), optic 'scope6' (a 6x scope with a bigger
    // objective in higher rings, the eye's line higher with it), mag 'ext'
    // (ten rounds, a longer box). mountMuzzle is where a device's back end
    // sits on the barrel's thread.
    function m700(parts = {}) {
        const g = new THREE.Group(), BY = 0.074, brake = !parts.muzzle || parts.muzzle === 'brake', big = parts.optic === 'scope6';
        // The scope's axis: higher rings for the 6x's bigger objective.
        const SY = big ? 0.139 : 0.135;

        // Action: round receiver with the recoil lug ring, the ejection port
        // on the right, a scope base on top. Chassis centre: up to the middle
        // of the action, cut down behind it for the bolt handle; the
        // magazine well and the trigger below.
        const rec = new THREE.Group(); rec.name = 'receiver'; g.add(rec);
        const K = kit(rec);
        K.lathe('nitride', [[0, -0.168], [0.0168, -0.168], [0.0176, -0.164], [0.0176, 0.04], [0.0165, 0.046], [0, 0.046]], { y: BY, seg: 32 });
        K.lathe('nitride', [[0, -0.172], [0.0188, -0.172], [0.0188, -0.162], [0, -0.162]], { y: BY, seg: 32 });
        K.box('black', 0.004, 0.011, 0.058, 0.0152, BY + 0.0055, -0.03, { r: 0.001 });
        K.box('anodBlack', 0.019, 0.008, 0.25, 0, 0.094, -0.087, { r: 0.0015 });
        K.side('anodBlack', [[-0.212, 0.072], [0.022, 0.072], [0.028, 0.057], [0.074, 0.057], [0.08, 0.062], [0.094, 0.062], [0.094, 0.02], [0.05, 0.018], [0.04, 0.006],
            [-0.03, 0.006], [-0.038, -0.016], [-0.156, -0.016], [-0.164, 0.0], [-0.176, 0.024], [-0.212, 0.03]], 0.054, { bevel: 0.003 });
        // Machined pockets and screw heads on both sides.
        for (const sx of [-1, 1]) {
            K.side('black', [[-0.15, 0.03], [-0.05, 0.03], [-0.045, 0.06], [-0.145, 0.06]], 0.003, { x: sx * 0.0262, bevel: 0.0008 });
            for (const [z, y] of [[-0.19, 0.05], [0.075, 0.035], [-0.02, 0.03]]) K.cyl('steel', 0.0028, -0.0012, 0.0012, { dir: [sx, 0, 0], x: sx * 0.0275, y, z });
        }
        // Magazine release paddle ahead of the trigger guard.
        K.box('anodBlack', 0.018, 0.016, 0.006, 0, -0.008, -0.035, { rx: 0.4 });
        // Trigger guard and trigger.
        K.side('anodBlack', [[-0.03, 0.008], [-0.03, -0.006], [-0.022, -0.02], [0.006, -0.02], [0.012, -0.012], [0.014, 0.008]], 0.012,
            { bevel: 0.002, holes: [[[-0.024, 0.005], [-0.024, -0.006], [-0.018, -0.0135], [0.003, -0.0135], [0.007, -0.008], [0.008, 0.005]]] });
        K.side('steel', [[-0.01, 0.008], [-0.005, 0.008], [-0.004, -0.002], [-0.007, -0.011], [-0.011, -0.009], [-0.009, -0.001]], 0.005, { bevel: 0.0008 });
        // Pistol grip: finger groove, palm swell, a little beavertail.
        K.side('black', [[0.006, 0.012], [0.018, -0.012], [0.02, -0.03], [0.016, -0.04], [0.022, -0.052], [0.026, -0.085], [0.034, -0.097], [0.07, -0.095],
            [0.074, -0.086], [0.06, -0.03], [0.064, 0.0], [0.075, 0.012], [0.07, 0.018], [0.03, 0.018]], 0.031, { bevel: 0.007, seg: 3, crease: 65 });
        K.done();

        // Handguard: two slotted side panels, a slotted floor, bevelled lower
        // corners, a top plate under the rail, an end cap; a QD sling cup on the left.
        const hg = new THREE.Group(); hg.name = 'handguard'; g.add(hg);
        const H = kit(hg);
        const z0 = -0.6, z1 = -0.205, slot = (zc, yc, l, h) => {
            const pts = [];
            for (let i = 0; i <= 8; i++) { const a = Math.PI / 2 + i * Math.PI / 8; pts.push([zc - l / 2 + h / 2 + Math.cos(a) * h / 2, yc + Math.sin(a) * h / 2]); }
            for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + i * Math.PI / 8; pts.push([zc + l / 2 - h / 2 + Math.cos(a) * h / 2, yc + Math.sin(a) * h / 2]); }
            return pts;
        };
        const sideSlots = [], floorSlots = [];
        for (let z = z0 + 0.04; z < z1 - 0.03; z += 0.05) { sideSlots.push(slot(z, 0.071, 0.032, 0.008)); floorSlots.push(slot(z, 0, 0.032, 0.008).map(p => [p[1], p[0]])); }
        for (const sx of [-1, 1]) {
            H.side('anodBlack', [[z0, 0.054], [z1, 0.054], [z1, 0.094], [z0, 0.094]], 0.004, { x: sx * 0.0235, bevel: 0.0012, holes: sideSlots });
            H.box('anodBlack', 0.013, 0.004, z1 - z0, sx * 0.0185, 0.048, (z0 + z1) / 2, { rz: sx * Math.PI / 4, r: 0.001 });
        }
        H.top('anodBlack', [[-0.015, z0], [0.015, z0], [0.015, z1], [-0.015, z1]], 0.004, { y: 0.0435, bevel: 0.001, holes: floorSlots });
        H.box('anodBlack', 0.05, 0.005, z1 - z0, 0, 0.0955, (z0 + z1) / 2, { r: 0.001 });
        H.side('anodBlack', [[z0 - 0.008, 0.042], [z0, 0.04], [z0, 0.098], [z0 - 0.008, 0.098]], 0.052, { bevel: 0.002 });
        H.rail('anodBlack', z0, 0.04, 0.098);
        H.cyl('steel', 0.0055, -0.003, 0.003, { dir: [1, 0, 0], x: -0.027, y: 0.06, z: -0.56 });
        H.done();

        // Heavy barrel, threaded at the muzzle (its face at mountMuzzle); the
        // three-port brake, unless a device takes its place.
        const bar = new THREE.Group(); bar.name = 'barrel'; g.add(bar);
        const B = kit(bar);
        B.lathe('nitride', [[0, -0.762], [0.0112, -0.762], [0.0112, -0.74], [0.0118, -0.62], [0.0128, -0.42], [0.0136, -0.25], [0.0136, -0.168]], { y: BY, seg: 28 });
        if (brake) {
            B.lathe('nitride', [[0.0045, -0.812], [0.0045, -0.818], [0.0128, -0.818], [0.0142, -0.814], [0.0142, -0.766], [0.0125, -0.762], [0.0112, -0.762]], { y: BY, seg: 28 });
            for (const sx of [-1, 1]) for (const z of [-0.806, -0.792, -0.778]) B.box('black', 0.005, 0.013, 0.007, sx * 0.0124, BY, z, { r: 0.001 });
        }
        B.done();

        // Stock: hinge block, skeleton frame, cheek riser on two posts,
        // rubber butt pad; the rear QD cup on the hinge block.
        const stock = new THREE.Group(); stock.name = 'stock'; g.add(stock);
        const St = kit(stock);
        St.side('anodBlack', [[0.094, 0.068], [0.118, 0.068], [0.118, 0.018], [0.094, 0.02]], 0.046, { bevel: 0.003 });
        St.cyl('steel', 0.006, -0.026, 0.026, { dir: [0, 1, 0], y: 0.044, z: 0.107 });
        St.side('anodBlack', [[0.118, 0.066], [0.3, 0.07], [0.338, 0.072], [0.338, -0.04], [0.322, -0.048], [0.24, -0.014], [0.118, 0.024]], 0.026,
            { bevel: 0.004, crease: 50, holes: [[[0.14, 0.05], [0.29, 0.054], [0.316, 0.05], [0.316, -0.018], [0.25, 0.006], [0.142, 0.034]]] });
        St.side('anodBlack', [[0.16, 0.082], [0.3, 0.084], [0.302, 0.1], [0.29, 0.106], [0.176, 0.104], [0.16, 0.094]], 0.034, { bevel: 0.007, seg: 3, crease: 60 });
        for (const z of [0.19, 0.275]) St.cyl('steel', 0.004, 0.068, 0.084, { dir: [0, 1, 0], z });
        St.side('rubber', [[0.338, 0.076], [0.356, 0.078], [0.36, -0.048], [0.338, -0.05]], 0.038, { bevel: 0.007, seg: 3, crease: 60 });
        St.cyl('steel', 0.0055, -0.003, 0.003, { dir: [1, 0, 0], x: -0.0245, y: 0.03, z: 0.106 });
        St.done();

        // Scope: objective bell, tube, turret saddle, magnification ring with
        // ridges, eyepiece; elevation, windage and parallax knobs; two rings
        // on the rail. The 6x: a longer, wider bell (50 mm glass) with a
        // sunshade joint, taller exposed turrets, a throw lever on the
        // magnification ring, its rings 4 mm higher.
        const sc = new THREE.Group(); sc.name = 'optic'; g.add(sc);
        const O = kit(sc), ridges = [];
        for (let i = 0; i < 6; i++) { const z = 0.064 + i * 0.004; ridges.push([0.0182, z], [0.0189, z + 0.001], [0.0189, z + 0.0025], [0.0182, z + 0.0035]); }
        const bell = big
            ? [[0.0262, -0.322], [0.0262, -0.331], [0.0294, -0.334], [0.0305, -0.329], [0.0305, -0.296], [0.031, -0.295], [0.031, -0.29], [0.0305, -0.289],
                [0.0305, -0.252], [0.0282, -0.244], [0.0159, -0.168]]
            : [[0.0212, -0.235], [0.0212, -0.243], [0.0258, -0.246], [0.0268, -0.241], [0.0268, -0.206], [0.0246, -0.199], [0.0159, -0.152]];
        O.lathe('black', [...bell, [0.0159, -0.046], [0.0185, -0.042], [0.0185, 0.016], [0.0159, 0.02], [0.0159, 0.058], [0.0182, 0.062], ...ridges, [0.0182, 0.09],
            [0.0204, 0.096], [0.021, 0.136], [0.0214, 0.142], [0.018, 0.145], [0.018, 0.139]], { y: SY, seg: 36 });
        if (big) {
            O.knurl('black', 0.0122, 0.016, { dir: [0, 1, 0], y: SY + 0.029, z: -0.012, n: 24 });
            O.cyl('black', 0.0102, -0.007, 0.007, { dir: [0, 1, 0], y: SY + 0.0175, z: -0.012 });
            O.knurl('black', 0.0112, 0.013, { dir: [1, 0, 0], x: 0.025, y: SY, z: -0.012, n: 22 });
            O.knurl('black', 0.0165, 0.011, { dir: [-1, 0, 0], x: -0.023, y: SY, z: -0.012, n: 30 });
            O.box('black', 0.004, 0.011, 0.006, 0.012, SY + 0.019, 0.075, { rz: -0.55, r: 0.001 });
        } else {
            O.knurl('black', 0.0112, 0.012, { dir: [0, 1, 0], y: SY + 0.024, z: -0.012, n: 22 });
            O.cyl('black', 0.0098, -0.005, 0.005, { dir: [0, 1, 0], y: SY + 0.0165, z: -0.012 });
            O.knurl('black', 0.0105, 0.011, { dir: [1, 0, 0], x: 0.023, y: SY, z: -0.012, n: 22 });
            O.knurl('black', 0.0135, 0.01, { dir: [-1, 0, 0], x: -0.022, y: SY, z: -0.012, n: 26 });
        }
        // A ring's base: from the rail up into the ring's bottom.
        const RB0 = 0.104, RB1 = SY - 0.018;
        for (const z of [-0.118, 0.028]) {
            O.lathe('anodBlack', [[0.0159, -0.008], [0.0198, -0.008], [0.0203, -0.006], [0.0203, 0.006], [0.0198, 0.008], [0.0159, 0.008]], { y: SY, z, seg: 32 });
            O.box('anodBlack', 0.03, RB1 - RB0, 0.017, 0, (RB0 + RB1) / 2, z, { r: 0.002 });
            O.cyl('steel', 0.0035, -0.005, 0.005, { dir: [1, 0, 0], x: 0.017, y: 0.108, z });
        }
        O.done();
        const lensF = new THREE.Mesh(new THREE.CircleGeometry(big ? 0.0262 : 0.0212, 28), m('lens'));
        lensF.position.set(0, SY, big ? -0.323 : -0.236); lensF.rotation.y = Math.PI; sc.add(lensF);
        const lensR = new THREE.Mesh(new THREE.CircleGeometry(0.018, 28), m('lens')); lensR.position.set(0, SY, 0.14); sc.add(lensR);

        // Bolt: turns about the bore (the handle lifts), then slides back.
        const bolt = new THREE.Group(); bolt.name = 'boltPart'; bolt.position.set(0, BY, 0.03);
        bolt.userData = { travel: 0.088, lift: 1.05, liftPart: 0.3 }; g.add(bolt);
        const Bo = kit(bolt), hand = [0.046, -0.018, 0.02], hl = Math.hypot(...hand), knob = [0.006 + hand[0], hand[1], 0.006 + hand[2]];
        Bo.lathe('steel', [[0.0095, -0.12], [0.0095, 0.012], [0, 0.012]], { seg: 20 });
        Bo.lathe('nitride', [[0, 0.012], [0.0142, 0.012], [0.0148, 0.02], [0.0135, 0.046], [0.008, 0.05], [0, 0.05]], { seg: 24 });
        Bo.lathe('steel', [[0, 0], [0.0042, 0], [0.0036, hl], [0, hl]], { dir: hand, x: 0.006, z: 0.006, seg: 14 });
        Bo.knurl('black', 0.0105, 0.024, { dir: hand, x: knob[0], y: knob[1], z: knob[2], n: 14, depth: 0.12 });
        Bo.done();
        anchor(bolt, 'bolt', knob[0], knob[1], knob[2]);

        // Magazine: a steel box with ribbed sides, a polymer floor plate;
        // the ten-round one EXT longer.
        const EXT = parts.mag === 'ext' ? 0.034 : 0;
        const magG = new THREE.Group(); magG.name = 'mag'; magG.position.set(0, -0.016, -0.097); g.add(magG);
        const Mg = kit(magG);
        Mg.side('nitride', [[-0.046, 0.04], [0.036, 0.04], [0.038, -0.044 - EXT], [-0.044, -0.044 - EXT]], 0.025, { bevel: 0.0015 });
        Mg.side('black', [[-0.05, -0.044], [0.04, -0.044], [0.042, -0.051], [0.036, -0.056], [-0.046, -0.056], [-0.052, -0.05]], 0.03, { y: -EXT, bevel: 0.003 });
        for (const sx of [-1, 1]) Mg.box('nitride', 0.002, 0.07 + EXT, 0.006, sx * 0.0128, -0.006 - EXT / 2, -0.03, { r: 0.0008 });
        Mg.done();

        anchor(g, 'gripR', 0, -0.005, 0.045);
        anchor(g, 'gripL', 0, 0.032, -0.37);
        anchor(g, 'magwell', 0, -0.072 - EXT, -0.1);
        anchor(g, 'eject', 0.026, BY + 0.008, -0.03);
        anchor(g, 'muzzle', 0, BY, brake ? -0.82 : -0.762);
        anchor(g, 'sight', 0, SY, 0.145);
        anchor(g, 'mountMuzzle', 0, BY, -0.762);
        // fit: a .30 can on a QD hub, or a four-prong hider, where the brake
        // was (render/attachments.js).
        g.userData = { hip: [0.22, -0.21, -0.37], hipRot: [0.02, 0.03, -0.03], adsDist: 0.1, manualEject: true,
            style: STYLES.m700, fit: { muzzle: { r: 0.0112, dev: 0.0142, R: 0.022, L: 0.2, back: 0.026, qd: true } } };
        return g;
    }

    // G17 (the game's pistol), after the showcase clip's inspect. Parts:
    // the frame ('receiver': dust cover with a rail, square trigger guard,
    // takedown lever, slide stop, magazine release, the grip raked back
    // 0.36 rad with a textured lower part and two finger grooves, the
    // tang), the barrel and guide rod ('barrel': fixed, so the slide runs
    // back over them and they show at the nose when it locks open), the slide
    // (boltPart: flat top with chamfered edges, rear serrations, the
    // ejection port with the barrel hood in it, extractor, cover plate)
    // with its sights (a U notch outlined in white, a post with a white
    // dot), and the 17-round magazine with a round on top. Parts: with a
    // muzzle device the barrel is threaded (longer, a thread past the slide);
    // mag 'ext' is the 33-round magazine, 105 mm longer. mountMuzzle is where
    // a device's back end sits, mountOptic the optic cut in the slide,
    // mountUnder the rail.
    function pistol(parts = {}) {
        const g = new THREE.Group(), BY = 0.055;
        const threaded = !!parts.muzzle && parts.muzzle !== 'none', EXT = parts.mag === 'ext' ? 0.105 : 0, crown = threaded ? -0.1705 : -0.1583;
        // Slide section, in slide space (bore at y 0): half width, bottom, top, top chamfer.
        const hw = 0.01275, yb = -0.0175, yt = 0.0125, ch = 0.0035, SY = BY + yt + 0.0062;
        // Grip space: down the magazine (y) and across it (z), from the top of the magazine.
        const GA = 0.36, gc = Math.cos(GA), gs = Math.sin(GA), GT = [0.03, -0.012];
        const G = (z, y) => [GT[1] - gs * y + gc * z, GT[0] + gc * y + gs * z];

        const frame = new THREE.Group(); frame.name = 'receiver'; g.add(frame);
        const F = kit(frame);
        // Upper frame: dust cover, the part under the slide, the tang.
        F.side('black', [[-0.15, 0.0375], [-0.15, 0.0235], [-0.1485, 0.0225], [-0.0865, 0.0225], [-0.0865, 0.0245], [0.016, 0.0245],
            [0.023, 0.0262], [0.0295, 0.0292], [0.0318, 0.0335], [0.0302, 0.0375]], 0.024, { bevel: 0.0015 });
        // Rail under the dust cover, one cross slot.
        const rp = [[-0.0105, 0.0235], [0.0105, 0.0235], [0.0105, 0.0212], [0.0086, 0.0202], [0.0105, 0.0192], [0.0105, 0.0172],
            [-0.0105, 0.0172], [-0.0105, 0.0192], [-0.0086, 0.0202], [-0.0105, 0.0212]];
        F.front('black', rp, 0.0175, { z: -0.13925, bevel: 0.0008 });
        F.front('black', rp, 0.022, { z: -0.115, bevel: 0.0008 });
        // Trigger guard: square front; its opening ends at the front of the grip.
        F.side('black', [[-0.0865, 0.034], [-0.0865, 0.003], [-0.0842, -0.0015], [-0.08, -0.0035], [-0.04, -0.0035], [-0.03, -0.0045], [-0.022, -0.004], [-0.018, 0.034]], 0.0115,
            { bevel: 0.0016, holes: [[[-0.0795, 0.0242], [-0.0795, 0.004], [-0.0772, 0.0012], [-0.073, 0.0005], [-0.041, 0.0005], [-0.0345, 0.0012], [-0.0307, 0.003], [-0.029, 0.0075], [-0.0354, 0.0242]]] });
        // Grip: smooth at the top, textured below (a little proud, so the
        // two never fight), finger grooves in front, the hump behind.
        F.side('black', [[-0.0373, 0.031], G(-0.0233, -0.045), G(0.0253, -0.045), G(0.0258, -0.036), G(0.025, -0.016), [0.016, 0.031]], 0.0295,
            { bevel: 0.0065, seg: 3, crease: 60 });
        F.side('stipple', [G(-0.0235, -0.03), G(-0.0235, -0.04), G(-0.026, -0.048), G(-0.0235, -0.056), G(-0.0235, -0.064), G(-0.026, -0.072), G(-0.0235, -0.08),
            G(-0.0235, -0.094), G(-0.021, -0.097), G(0.0225, -0.097), G(0.0245, -0.094), G(0.0245, -0.06), G(0.026, -0.036), G(0.026, -0.03)], 0.0297,
            { bevel: 0.0065, seg: 3, crease: 60 });
        // Trigger, its safety blade standing out of the face.
        F.side('black', [[-0.046, 0.026], [-0.0478, 0.016], [-0.0512, 0.0075], [-0.0528, 0.005], [-0.0508, 0.0043], [-0.0474, 0.0065], [-0.0438, 0.0155], [-0.0418, 0.026]],
            0.0062, { bevel: 0.0012 });
        F.side('black', [[-0.0472, 0.021], [-0.049, 0.0155], [-0.0528, 0.0082], [-0.0541, 0.0072], [-0.0526, 0.0066], [-0.0505, 0.0082], [-0.047, 0.0155]],
            0.0022, { bevel: 0.0005 });
        // Takedown lever (both sides), slide stop and its tab (left), magazine release (left), pins.
        F.box('nitride', 0.0254, 0.0032, 0.0075, 0, 0.0318, -0.0805, { r: 0.0007 });
        F.box('nitride', 0.0012, 0.0036, 0.027, -0.0124, 0.0348, -0.027, { r: 0.0004 });
        F.box('nitride', 0.0026, 0.0045, 0.0055, -0.0131, 0.0346, -0.0145, { r: 0.0006 });
        F.box('black', 0.0028, 0.0085, 0.0062, -0.0137, 0.0155, -0.0262, { r: 0.001 });
        for (const [z, y] of [[-0.0435, 0.031], [-0.0735, 0.0352], [0.006, 0.0335]]) F.cyl('steel', 0.0012, -0.01215, 0.01215, { dir: [1, 0, 0], y, z, seg: 12 });
        F.done();

        // Barrel (bore, crown), its worn bright hood seen in the port; the guide rod under it
        // (the spring stays inside the slide, so it is not drawn).
        const barrel = new THREE.Group(); barrel.name = 'barrel'; g.add(barrel);
        const Bk = kit(barrel);
        if (threaded) Bk.lathe('blued', [[0, -0.16], [0.0045, -0.16], [0.0045, crown], [0.0052, crown], [0.0057, crown + 0.0006], [0.0057, -0.1586], [0.0065, -0.1577], [0.0065, -0.066], [0, -0.066]], { y: BY, seg: 28 });
        else Bk.lathe('blued', [[0, -0.149], [0.0045, -0.149], [0.0045, -0.1583], [0.0059, -0.1583], [0.0065, -0.1577], [0.0065, -0.066], [0, -0.066]], { y: BY, seg: 28 });
        Bk.box('steel', 0.0145, 0.0118, 0.0372, 0.00395, BY + 0.0059, -0.0549, { r: 0.0006 });
        Bk.cyl('black', 0.0026, -0.1578, -0.09, { y: BY - 0.0115, seg: 14 });
        Bk.done();

        // Slide, in four lengths: the nose with the bores for the barrel and
        // guide rod, the port (open at the top right), the middle, and the
        // serrated back (a narrower core with ribs standing on it).
        const slide = new THREE.Group(); slide.name = 'boltPart'; slide.position.set(0, BY, -0.065); slide.userData.travel = 0.03; g.add(slide);
        const S = kit(slide);
        const sec = (h, c) => [[-h + 0.001, yb], [h - 0.001, yb], [h, yb + 0.001], [h, yt - c], [h - c, yt], [-h + c, yt], [-h, yt - c], [-h, yb + 0.001]];
        S.front('slide', sec(hw, ch), 0.085, { z: -0.0505, holes: [circle(0, 0, 0.0069, 24), circle(0, -0.0115, 0.0029, 14)] });
        S.front('slide', [[-hw + 0.001, yb], [hw - 0.001, yb], [hw, yb + 0.001], [hw, 0.0035], [-0.0036, 0.0035], [-0.0036, yt], [-hw + ch, yt], [-hw, yt - ch], [-hw, yb + 0.001]],
            0.0365, { z: 0.01025 });
        S.front('slide', sec(hw, ch), 0.0335, { z: 0.04525 });
        S.front('slide', sec(hw - 0.0009, ch - 0.0009), 0.031, { z: 0.0775 });
        const rib = (z0, z1) => { for (const sx of [-1, 1]) S.box('slide', 0.0009, yt - ch - yb - 0.001, z1 - z0, sx * (hw - 0.00045), (yt - ch + yb + 0.001) / 2, (z0 + z1) / 2, { r: 0.0002 }); };
        let rz = 0.062;
        for (let k = 0; k < 8; k++) { const gz = 0.0645 + k * 0.0033; rib(rz, gz); rz = gz + 0.0013; }
        rib(rz, 0.093);
        // Cover plate at the back, extractor beside the port.
        S.box('black', 0.0125, 0.017, 0.0012, 0, -0.0035, 0.0931, { r: 0.0004 });
        S.box('slide', 0.0009, 0.0042, 0.018, hw + 0.0002, 0.0018, 0.0375, { r: 0.0003 });
        S.done();
        anchor(slide, 'bolt', 0, 0.005, 0.085);
        anchor(slide, 'mountOptic', 0, yt, 0.05);

        // Sights, riding with the slide: the rear's top and the post's top
        // are both on the line of sight (y SY), the dot sits in the U.
        const sights = new THREE.Group(); sights.name = 'sights'; slide.add(sights);
        const Si = kit(sights), nw = 0.0021, top = yt + 0.0062, cy = yt + 0.0051, U = [];
        for (let i = 0; i <= 10; i++) { const a = -i / 10 * Math.PI; U.push([nw * Math.cos(a), cy + nw * Math.sin(a)]); }
        Si.front('black', [[-0.0058, yt - 0.001], [0.0058, yt - 0.001], [0.0058, top], [nw, top], ...U, [-nw, top], [-0.0058, top]], 0.0075, { z: 0.0815, bevel: 0.0003 });
        const o2 = nw + 0.0008, outer = U.slice().reverse().map(([x, y]) => [x * o2 / nw, cy + (y - cy) * o2 / nw]);
        Si.front('paint', [[nw, top], ...U, [-nw, top], [-o2, top], ...outer, [o2, top]], 0.0003, { z: 0.08535 });
        Si.side('black', [[-0.0876, yt - 0.001], [-0.0826, yt - 0.001], [-0.0828, top], [-0.0858, top], [-0.0876, yt + 0.0032]], 0.0034, { bevel: 0.0004 });
        Si.cyl('paint', 0.00095, -0.0829, -0.0825, { y: top - 0.0017, seg: 14 });
        Si.done();

        // Magazine: body, base plate, the top round (bullet forward, along the
        // bore). The long one (EXT) runs on below the grip, its body a little
        // deeper, with witness holes down its back.
        const magG = new THREE.Group(); magG.name = 'mag'; magG.position.set(0, GT[0], GT[1]); magG.rotation.x = -GA; g.add(magG);
        const M = kit(magG), rd = [0, -gs, gc], mb = -0.0965 - EXT;
        M.side('black', [[-0.0155, -0.0005], [0.0135, -0.0005], [0.0155, -0.0025], [0.0155, -0.096], ...(EXT ? [[0.0162, -0.104], [0.0162, mb]] : [[0.0155, mb]]),
            [-0.0155, mb]], 0.0215, { bevel: 0.0015 });
        M.side('black', [[-0.0178, mb + 0.0003], [0.0168, mb + 0.0003], [0.0172, mb - 0.005], [0.0158, mb - 0.009], [-0.0165, mb - 0.009], [-0.0183, mb - 0.006]], 0.0245, { bevel: 0.002 });
        for (let y = -0.11; EXT && y > mb + 0.01; y -= 0.012) M.cyl('rubber', 0.0016, -0.0004, 0.0001, { dir: [0, 0, 1], y, z: 0.0162, seg: 10 });
        M.lathe('copper', [[0, -0.0148], [0.0022, -0.0143], [0.0038, -0.0128], [0.0045, -0.0105], [0.0045, -0.0045]], { dir: rd, y: 0.0012, z: -0.0015, seg: 18 });
        M.lathe('brass', [[0.0049, -0.0046], [0.0049, 0.0118], [0.0043, 0.0127], [0.0049, 0.0136], [0.0049, 0.0148], [0, 0.0148]], { dir: rd, y: 0.0012, z: -0.0015, seg: 18 });
        M.done();

        anchor(g, 'gripR', 0, -0.012, 0.018);
        anchor(g, 'gripL', -0.018, -0.045, 0.006);
        // Where the hand holds the magazine when it is home: under the base plate.
        anchor(g, 'magwell', 0, -0.08 - gc * EXT, 0.0295 + gs * EXT);
        anchor(g, 'eject', 0.014, 0.064, -0.052);
        anchor(g, 'muzzle', 0, BY, crown);
        anchor(g, 'sight', 0, SY, 0.04);
        anchor(g, 'mountMuzzle', 0, BY, -0.1592);
        anchor(g, 'mountUnder', 0, 0.0172, -0.126);
        // fit: what a mounted part needs to know (render/attachments.js).
        g.userData = { hip: [0.15, -0.15, -0.38], hipRot: [0.03, 0.05, -0.05], adsDist: 0.4, boltOnFire: true,
            style: STYLES.pistol, fit: { muzzle: { r: 0.0065, crown }, optic: { slide: true } } };
        return g;
    }

    const MAKERS = { akm, m4a1, mp5, shotgun, m700, pistol };
    function make(kind, parts = {}) {
        const g = (MAKERS[kind] || m4a1)(parts);
        if (typeof Attachments !== 'undefined') Attachments.mount(g, parts);
        return g;
    }
    // The building tools, for render/attachments.js.
    const tools = { kit, reflex, circle, anchor };
    return { make, STYLES, tools };
})();
