// Attachments that mount on a gun: muzzle devices on its mountMuzzle (where
// a device's back end sits), optics on its mountOptic (the top of a rail, or
// the optic cut in a pistol's slide, riding with the slide). The parts that
// replace one of a gun's own (a longer magazine, another stock, a railed
// handguard) are built by the gun's maker in render/guns.js.
//
// Each attachment is a named group ('muzzleDevice', 'optic') built with the
// guns' kit, and moves the anchors it changes: a muzzle device the muzzle
// (where the flash and tracers start; the flash's look is the part's
// `flash` in game_config.js); an optic the sight (the eye lines up behind it
// when aiming, as far back as before, so the gun sits lower on screen under
// a taller sight). What it needs to know of the gun is in the gun's
// userData.fit.
const Attachments = (() => {
    const { kit, reflex, circle } = Guns.tools;
    const v = new THREE.Vector3();

    // A group on the gun at anchor `name`, in the anchor's parent (so on a
    // slide it rides with the slide).
    function onAnchor(g, name, groupName) {
        const a = g.getObjectByName(name), grp = new THREE.Group();
        grp.name = groupName; grp.position.copy(a.position); a.parent.add(grp);
        return grp;
    }
    // The muzzle moves to the device's front end, `len` ahead of its back.
    function muzzleTo(g, grp, len) {
        g.getObjectByName('muzzle').position.z = grp.position.z - len;
    }

    // ---- muzzle devices ----
    // Suppressor: a booster housing (pistol), a clamp over the barrel's
    // three lugs (MP5) or a QD hub with its locking ring (a rifle: fit.qd,
    // the can's size in fit.R, fit.L, fit.back), then the can: grip bands
    // at the back, the front cap with the bore.
    function supp(g, fit) {
        const m = onAnchor(g, 'mountMuzzle', 'muzzleDevice'), K = kit(m);
        const lugs = !!fit.lugs, R = fit.R || (lugs ? 0.0205 : 0.017), back = fit.back || (lugs ? 0.04 : 0.014), L = fit.L || (lugs ? 0.235 : 0.178);
        if (lugs) {
            K.lathe('nitride', [[0.0089, 0], [0.0122, 0], [0.0128, -0.0015], [0.0128, -back], [0.0089, -back]].reverse(), { seg: 28 });
            K.box('nitride', 0.006, 0.006, 0.022, 0, 0.0135, -0.018, { r: 0.001 });
        } else if (fit.qd) {
            const h = fit.dev || fit.r + 0.003;
            K.lathe('nitride', [[fit.r * 0.6, 0], [h - 0.001, 0], [h, -0.001], [h, -back], [fit.r * 0.6, -back]].reverse(), { seg: 28 });
            K.knurl('nitride', R - 0.0012, 0.009, { z: -back + 0.0045, n: 30, depth: 0.06 });
        } else K.lathe('nitride', [[0.0062, 0], [0.0098, 0], [0.0104, -0.001], [0.0104, -back], [0.0062, -back]].reverse(), { seg: 28 });
        K.lathe('anodBlack', [[0.0048, -L + 0.012], [0.0048, -L], [R - 0.0025, -L], [R, -L + 0.0025], [R, -back - 0.004], [R - 0.004, -back], [0.008, -back]], { seg: 36 });
        for (const z of [-back - 0.014, -back - 0.024]) K.lathe('anodBlack', [[R, z - 0.004], [R + 0.0007, z - 0.0035], [R + 0.0007, z - 0.0005], [R, z]], { seg: 36 });
        K.lathe('nitride', [[R + 0.0002, -L + 0.016], [R + 0.0004, -L + 0.0158], [R + 0.0004, -L + 0.0132], [R + 0.0002, -L + 0.013]], { seg: 36 });
        K.done();
        muzzleTo(g, m, L);
    }
    // Compensator (pistol): a block as wide and deep as the slide's nose,
    // threaded on, two ports cut in its top.
    function comp(g) {
        const m = onAnchor(g, 'mountMuzzle', 'muzzleDevice'), K = kit(m), L = 0.03, hw = 0.0125;
        K.front('slide', [[-hw, -0.0175], [hw, -0.0175], [hw, 0.009], [hw - 0.0035, 0.0125], [-hw + 0.0035, 0.0125], [-hw, 0.009]], L,
            { z: -L / 2, bevel: 0.0012, holes: [circle(0, 0, 0.0052, 20)] });
        for (const z of [-0.009, -0.02]) K.box('black', 0.0105, 0.0012, 0.0055, 0, 0.0127, z, { r: 0.0003 });
        K.done();
        muzzleTo(g, m, L);
    }
    // Muzzle brake (rifles): a block with flat sides on a jam nut, three
    // ports through each side, two vents on top, the bore at its face.
    function brake(g, fit) {
        const m = onAnchor(g, 'mountMuzzle', 'muzzleDevice'), K = kit(m), L = 0.058, N = 0.007, h = fit.dev || fit.r + 0.003, c = h * 0.42;
        K.lathe('nitride', [[fit.r * 0.6, 0], [h - 0.0015, 0], [h - 0.0012, -N], [fit.r * 0.6, -N]].reverse(), { seg: 24 });
        K.front('nitride', [[-h, -h + c], [-h + c, -h], [h - c, -h], [h, -h + c], [h, h - c], [h - c, h], [-h + c, h], [-h, h - c]], L - N,
            { z: -(L + N) / 2, bevel: 0.0012, holes: [circle(0, 0, fit.r * 0.55, 18)] });
        for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) K.box('black', 0.0006, (h - c) * 1.6, 0.0075, sx * (h - 0.0002), 0, -N - 0.012 - k * 0.0125, { r: 0.0002 });
        for (const z of [-N - 0.012, -N - 0.0245]) K.cyl('black', 0.0021, 0, 0.0006, { dir: [0, 1, 0], y: h - 0.0004, z, seg: 12 });
        K.done();
        muzzleTo(g, m, L);
    }
    // Choke (shotgun): an extended tube out of the muzzle, knurled where it
    // leaves the barrel, two ports on top.
    function choke(g, fit) {
        const m = onAnchor(g, 'mountMuzzle', 'muzzleDevice'), K = kit(m), L = 0.032, r = fit.r + 0.0006;
        K.lathe('nitride', [[fit.bore * 0.85, -L], [r - 0.001, -L], [r, -L + 0.001], [r, 0], [fit.bore, 0]], { seg: 32 });
        K.knurl('nitride', r + 0.0004, 0.009, { z: -0.0055, n: 36, depth: 0.05 });
        for (const z of [-0.017, -0.025]) K.box('black', 0.0026, 0.0006, 0.0055, 0, r - 0.0002, z, { r: 0.0002 });
        K.done();
        muzzleTo(g, m, L);
    }
    // Flash hider: on the MP5 a clamp over the lugs and three prongs; on a
    // threaded rifle barrel (the M700: fit.dev, its size) a jam nut, a body
    // with a ring cut round it, then four prongs, the slots between them
    // open at the front and the bore wide inside.
    function hider(g, fit) {
        if (!fit.lugs) return prongs(g, fit);
        const m = onAnchor(g, 'mountMuzzle', 'muzzleDevice'), K = kit(m), L = 0.078;
        K.lathe('nitride', [[0.0089, 0], [0.0122, 0], [0.0128, -0.0015], [0.0128, -0.036], [0.0112, -0.04], [0.0089, -0.04]].reverse(), { seg: 28 });
        K.box('nitride', 0.006, 0.006, 0.02, 0, 0.0135, -0.017, { r: 0.001 });
        K.lathe('nitride', [[0.0062, -L], [0.0108, -L], [0.0112, -L + 0.002], [0.0112, -0.04], [0.0062, -0.04]], { seg: 30 });
        for (let i = 0; i < 3; i++) {
            const a = Math.PI / 2 + i * Math.PI * 2 / 3;
            K.box('black', 0.0034, 0.0016, 0.03, Math.cos(a) * 0.0105, Math.sin(a) * 0.0105, -L + 0.0148, { rz: a - Math.PI / 2, r: 0.0003 });
        }
        K.done();
        muzzleTo(g, m, L);
    }
    function prongs(g, fit) {
        const m = onAnchor(g, 'mountMuzzle', 'muzzleDevice'), K = kit(m), N = 0.007, L = 0.064, P = 0.036;
        const h = fit.dev || fit.r + 0.003, ri = h * 0.7, rb = fit.r * 0.6;
        K.lathe('nitride', [[rb, -N], [h - 0.0012, -N], [h - 0.0015, 0], [rb, 0]], { seg: 24 });
        K.lathe('nitride', [[ri, -L + P], [ri, -L], [h - 0.0009, -L], [h - 0.0002, -L + 0.0009], [h - 0.0002, -L + P + 0.002],
            [h - 0.0012, -L + P + 0.003], [h - 0.0012, -L + P + 0.006], [h, -L + P + 0.007], [h, -N - 0.0015], [h - 0.0012, -N], [rb, -N]], { seg: 32 });
        for (let i = 0; i < 4; i++) {
            const a = Math.PI / 4 + i * Math.PI / 2, d = h - ri + 0.0004, c = ri - 0.0002 + d / 2;
            K.box('black', 0.0032, d, P - 0.004, Math.cos(a) * c, Math.sin(a) * c, -L + (P - 0.004) / 2 - 0.0001, { rz: a - Math.PI / 2, r: 0.0003 });
        }
        K.done();
        muzzleTo(g, m, L);
    }

    // ---- optics ----
    // The sight moves to the glass; the eye stays where it was.
    function sightAt(g, glass) {
        const s = g.getObjectByName('sight'), eyeZ = s.position.z + g.userData.adsDist;
        g.updateMatrixWorld(true);
        glass.getWorldPosition(v);
        s.position.copy(v);
        g.userData.adsDist = eyeZ - v.z;
    }
    // RMR on the slide: the plate, the body, the hood round the lens (open
    // at the back), the buttons, the emitter at the back of the base.
    function rmr(g) {
        const o = onAnchor(g, 'mountOptic', 'optic'), K = kit(o), w = 0.0255;
        K.box('anodBlack', w - 0.001, 0.0035, 0.046, 0, 0.00175, -0.001, { r: 0.0008 });
        K.side('anodBlack', [[-0.023, 0.0035], [0.021, 0.0035], [0.021, 0.0095], [0.017, 0.0118], [-0.017, 0.0118], [-0.023, 0.0085]], w, { bevel: 0.0015 });
        K.front('anodBlack', [[-0.0128, 0.008], [0.0128, 0.008], [0.0128, 0.0235], [0.0082, 0.0286], [-0.0082, 0.0286], [-0.0128, 0.0235]], 0.0075,
            { z: -0.0165, bevel: 0.001, holes: [[[-0.0098, 0.0118], [0.0098, 0.0118], [0.0098, 0.0222], [0.0066, 0.0256], [-0.0066, 0.0256], [-0.0098, 0.0222]]] });
        for (const sx of [-1, 1]) K.box('rubber', 0.0012, 0.004, 0.006, sx * 0.0131, 0.0085, -0.006, { r: 0.0004 });
        K.box('black', 0.004, 0.0025, 0.003, 0, 0.0128, 0.012, { r: 0.0005 });
        K.done();
        const { glass } = reflex(o, 0, 0.0187, -0.019, 0.0196, 0.0138);
        sightAt(g, glass);
    }
    // T2 on a riser (MP5's rail): the base clamped to the rail with its
    // cross bolt, the riser, the tube with the lens, the turrets.
    function reddot(g) {
        const o = onAnchor(g, 'mountOptic', 'optic'), K = kit(o), cy = 0.0315, ro = 0.0145, ri = 0.0118;
        K.box('anodBlack', 0.023, 0.006, 0.042, 0, 0.003, 0, { r: 0.0012 });
        K.knurl('steel', 0.0045, 0.006, { dir: [-1, 0, 0], x: -0.0145, y: 0.004, z: 0.006, n: 14 });
        K.side('anodBlack', [[-0.019, 0.005], [0.019, 0.005], [0.016, cy - ro + 0.004], [-0.016, cy - ro + 0.004]], 0.017, { bevel: 0.002 });
        K.lathe('anodBlack', [[ri, -0.019], [ro - 0.0015, -0.019], [ro, -0.0175], [ro, 0.0175], [ro - 0.0015, 0.019], [ri, 0.019], [ri, -0.019]], { y: cy, seg: 36 });
        K.knurl('anodBlack', 0.0058, 0.008, { dir: [0, 1, 0], y: cy + ro + 0.002, z: 0.003, n: 16 });
        K.knurl('anodBlack', 0.0058, 0.008, { dir: [1, 0, 0], x: ro + 0.002, y: cy, z: 0.003, n: 16 });
        K.done();
        const { glass } = reflex(o, 0, cy, -0.006, 2 * ri, 0, { round: true });
        sightAt(g, glass);
    }
    // Holographic sight: the base and its lever, the body, the hood round
    // the window (a tunnel, open front and back), the buttons at the back,
    // the battery cap on the right.
    function holo(g) {
        const o = onAnchor(g, 'mountOptic', 'optic'), K = kit(o), cy = 0.03, hw = 0.015;
        K.box('anodBlack', 0.022, 0.006, 0.068, 0, 0.003, 0.002, { r: 0.0012 });
        K.box('black', 0.003, 0.006, 0.016, -0.0125, 0.004, 0.012, { r: 0.001 });
        K.box('anodBlack', 0.034, 0.0125, 0.07, 0, 0.0115, 0.002, { r: 0.002 });
        // (A bevel insets a window's outline too: kept under half the
        // 2.5 mm of wall below it, or the outlines cross and the window closes.)
        K.front('anodBlack', [[-0.019, 0.016], [0.019, 0.016], [0.019, 0.042], [0.0145, 0.0475], [-0.0145, 0.0475], [-0.019, 0.042]], 0.052,
            { z: -0.004, bevel: 0.001, holes: [[[-hw, 0.0185], [hw, 0.0185], [hw, 0.0425], [-hw, 0.0425]]] });
        for (const x of [-0.006, 0.006]) K.box('rubber', 0.007, 0.005, 0.004, x, 0.011, 0.038, { r: 0.0008 });
        K.cyl('anodBlack', 0.0075, 0.017, 0.026, { dir: [1, 0, 0], y: 0.011, z: 0.012, seg: 24 });
        K.done();
        const { glass } = reflex(o, 0, cy, -0.026, 2 * hw, 0.024, { reticle: 'holo' });
        sightAt(g, glass);
    }

    const MUZZLE = { supp, comp, hider, brake, choke }, OPTIC = { rmr, reddot, holo };
    // Mount the attachments in `parts` the gun has a fit for.
    function mount(g, parts) {
        const fit = g.userData.fit;
        if (!fit) return;
        if (fit.muzzle && MUZZLE[parts.muzzle]) MUZZLE[parts.muzzle](g, fit.muzzle);
        if (fit.optic && OPTIC[parts.optic]) OPTIC[parts.optic](g, fit.optic);
    }
    return { mount };
})();
