// The range's surfaces, the guns' finishes and the soldiers' fabrics, painted procedurally at load
// (render/rig/procgen.js): colour, height (to a normal map) and roughness.
// World textures are laid out in metres by the geometry's UVs; the `tile`
// of each says how many metres one copy of the texture covers.
const Materials = (() => {
    const P = Procgen;
    const rgb = hex => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
    const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const put = (o, c, k = 1) => { o.r = c[0] * k; o.g = c[1] * k; o.b = c[2] * k; };

    // ---- world ----

    // Dry dirt with patches of thin grass and scattered pebbles.
    function groundTex() {
        const S = 1024, R = P.rng(9);
        const base = P.contrast(P.fbm(S, { period: 6, octaves: 8, seed: 3 }), 1.7);
        const patch = P.contrast(P.fbm(S, { period: 3, octaves: 4, seed: 5 }), 2);
        const fine = P.fbm(S, { period: 128, octaves: 3, seed: 7 });
        const peb = new Float32Array(S * S);
        for (let i = 0; i < 2600; i++) P.stamp(peb, S, R() * S, R() * S, 1.4 + R() * 3.6, 0.5 + R() * 0.5);
        const dirtA = rgb(0x6c5b42), dirtB = rgb(0x9c8763), grassA = rgb(0x535d2c), grassB = rgb(0x7d8044), stone = rgb(0xa79d8b);
        return P.surface(S, (x, y, i, o) => {
            const b = base[i], f = fine[i], pe = Math.min(1, peb[i]);
            const gm = P.smooth(0.56, 0.72, patch[i] + (b - 0.5) * 0.35 + (f - 0.5) * 0.4);
            let c = mix3(dirtA, dirtB, b);
            c = mix3(c, mix3(grassA, grassB, f), gm * 0.85);
            c = mix3(c, mix3(stone, dirtA, f), pe * 0.7);
            put(o, c, 0.9 + f * 0.2);
            o.h = b * 0.25 + f * 0.3 + pe * 0.5;
            o.rough = 0.88 + f * 0.12 - pe * 0.15;
        }, { normal: 7 });
    }

    // Large, slow brightness and tint changes (sampled in world space).
    function macroTex() {
        const S = 256;
        const a = P.fbm(S, { period: 4, octaves: 5, seed: 21 }), b = P.fbm(S, { period: 3, octaves: 4, seed: 22 });
        const d = new Uint8Array(S * S * 4);
        for (let i = 0; i < S * S; i++) {
            const k = 0.5 + (a[i] - 0.5) * 0.55, t = (b[i] - 0.5) * 0.18;
            d[i * 4] = P.clamp01(k + t) * 255; d[i * 4 + 1] = P.clamp01(k + t * 0.6) * 255; d[i * 4 + 2] = P.clamp01(k - t) * 255; d[i * 4 + 3] = 255;
        }
        return P.dataTex(S, d, false);
    }

    // Cast concrete: mottled, pitted, rain streaks, a formwork seam per tile.
    function concreteTex(o) {
        const S = 512, R = P.rng(o.seed || 31);
        const base = P.contrast(P.fbm(S, { period: 4, octaves: 7, seed: o.seed + 1 }), 1.6);
        const stain = P.fbm(S, { period: 2, octaves: 4, seed: o.seed + 2 });
        const streak = P.fbm(S, { period: 32, periodY: 2, octaves: 3, seed: o.seed + 3 });
        const fine = P.fbm(S, { period: 128, octaves: 2, seed: o.seed + 4 });
        const pits = new Float32Array(S * S);
        for (let i = 0; i < o.pits; i++) P.stamp(pits, S, R() * S, R() * S, 0.8 + R() * 1.8, 1);
        const col = rgb(o.color);
        return P.surface(S, (x, y, i, out) => {
            const seam = o.seams ? Math.max(P.smooth(3, 0, Math.min(x, S - x)), P.smooth(3, 0, Math.min(y, S - y))) : 0;
            const pit = Math.min(1, pits[i]);
            let k = 0.86 + base[i] * 0.22 + (fine[i] - 0.5) * 0.1;
            k *= 1 - P.smooth(0.55, 0.8, stain[i]) * 0.14;
            if (o.streaks) k *= 1 - P.smooth(0.5, 0.75, streak[i]) * 0.1;
            k *= 1 - pit * 0.25 - seam * 0.35;
            put(out, col, k);
            out.h = base[i] * 0.2 + fine[i] * 0.15 - pit * 0.35 - seam * 0.5;
            out.rough = 0.82 + fine[i] * 0.12 + pit * 0.06;
        }, { normal: o.normal || 5 });
    }

    // Planks with grain along u, gaps between them and a butt joint each.
    function woodTex() {
        const S = 512, planks = 8, pw = S / planks, R = P.rng(41);
        const grain = P.fbm(S, { period: 2, periodY: 64, octaves: 4, seed: 42 });
        const fine = P.fbm(S, { period: 64, periodY: 256, octaves: 2, seed: 43 });
        // Weathered outdoor lumber; only some planks have a butt joint in a tile.
        const rows = [...Array(planks)].map(() => ({ shift: R() * S, tint: 0.9 + R() * 0.2, joint: R() < 0.4 ? R() * S : -99 }));
        const light = rgb(0x93795a), dark = rgb(0x5f4a35);
        return P.surface(S, (x, y, i, o) => {
            const row = rows[Math.floor(y / pw)], yy = y % pw;
            const xi = Math.floor(x + row.shift) % S, j = y * S + xi;
            const ring = 0.5 + 0.5 * Math.sin((y + grain[j] * 60) * 0.9);
            const gap = Math.max(P.smooth(2.2, 0, Math.min(yy, pw - yy)), P.smooth(1.6, 0, Math.abs(x - row.joint)));
            put(o, mix3(dark, light, 0.35 + ring * 0.35 + (fine[j] - 0.5) * 0.5), row.tint * (1 - gap * 0.55));
            o.h = ring * 0.08 + fine[j] * 0.1 - gap * 0.6;
            o.rough = 0.72 + fine[j] * 0.15 + gap * 0.1;
        }, { normal: 5 });
    }

    // Packed earth with clods and stones (the backstop berm).
    function dirtTex() {
        const S = 512, R = P.rng(51);
        const base = P.contrast(P.fbm(S, { period: 8, octaves: 7, seed: 52 }), 1.8);
        const fine = P.fbm(S, { period: 128, octaves: 2, seed: 53 });
        const peb = new Float32Array(S * S);
        for (let i = 0; i < 900; i++) P.stamp(peb, S, R() * S, R() * S, 1.5 + R() * 4, 0.6 + R() * 0.4);
        const a = rgb(0x5a4630), b = rgb(0x8a6f4c), stone = rgb(0x8f877a);
        return P.surface(S, (x, y, i, o) => {
            const pe = Math.min(1, peb[i]);
            put(o, mix3(mix3(a, b, base[i]), stone, pe * 0.6), 0.9 + fine[i] * 0.2);
            o.h = base[i] * 0.5 + fine[i] * 0.2 + pe * 0.5;
            o.rough = 0.95;
        }, { normal: 6 });
    }

    // Indoors. Painted concrete block: 400 x 200 mm blocks in running bond,
    // mortar joints sunk a little, each block a shade different.
    function blockTex() {
        const S = 512, rows = 8, cols = 4, rh = S / rows, cw = S / cols, R = P.rng(113);
        const base = P.fbm(S, { period: 8, octaves: 6, seed: 111 }), fine = P.fbm(S, { period: 128, octaves: 2, seed: 112 });
        const tint = [...Array(rows * cols)].map(() => 0.96 + R() * 0.06), paint = rgb(0xc9c4b8);
        return P.surface(S, (x, y, i, o) => {
            const row = Math.floor(y / rh), xx = (x + (row % 2 ? cw / 2 : 0)) % S, col = Math.floor(xx / cw);
            const joint = Math.max(P.smooth(2.5, 0.5, Math.min(y % rh, rh - y % rh)), P.smooth(2.5, 0.5, Math.min(xx % cw, cw - xx % cw)));
            put(o, paint, tint[row * cols + col] * (0.95 + base[i] * 0.08 + (fine[i] - 0.5) * 0.06) * (1 - joint * 0.2));
            o.h = base[i] * 0.15 + fine[i] * 0.2 - joint * 0.6;
            o.rough = 0.8 + fine[i] * 0.1;
        }, { normal: 3 });
    }
    // Acoustic ceiling tiles (600 mm) in a light T-bar grid, speckled.
    function ceilingTex() {
        const S = 256, h = S / 2, R = P.rng(122), fine = P.fbm(S, { period: 64, octaves: 2, seed: 121 }), spk = new Float32Array(S * S);
        for (let i = 0; i < 3000; i++) spk[Math.floor(R() * S * S)] = 1;
        const panel = rgb(0x55575a), bar = rgb(0x9a9a96);
        return P.surface(S, (x, y, i, o) => {
            const b = P.smooth(2.5, 1, Math.min(x % h, h - x % h, y % h, h - y % h));
            put(o, mix3(panel, bar, b), (0.92 + fine[i] * 0.12) * (1 - spk[i] * 0.25 * (1 - b)));
            o.h = b * 0.6 + fine[i] * 0.2 - spk[i] * 0.2;
            o.rough = 0.9 - b * 0.3;
        }, { normal: 2 });
    }

    // ---- the village ----

    // Lime plaster over brick: trowel marks and stains, chipped here and
    // there down to the brick (`chips`: how much, 0..1, less is more).
    function plasterTex(o) {
        const S = 512, s = o.seed;
        const base = P.contrast(P.fbm(S, { period: 3, octaves: 6, seed: s + 1 }), 1.4);
        const stain = P.fbm(S, { period: 2, octaves: 5, seed: s + 2 });
        const trowel = P.fbm(S, { period: 16, periodY: 6, octaves: 3, seed: s + 3 });
        const fine = P.fbm(S, { period: 128, octaves: 2, seed: s + 4 });
        const chip = P.fbm(S, { period: 4, octaves: 5, seed: s + 5 });
        const col = rgb(o.color), grime = rgb(0x6d5d48), brick = rgb(0x9a5a3c), mortar = rgb(0xb7ab98);
        return P.surface(S, (x, y, i, out) => {
            const c = P.smooth(o.chips, o.chips + 0.025, chip[i]);
            // Bricks 44 x 14 px (about 22 x 7 cm at the tile), running bond.
            const row = Math.floor(y / 16), by = y % 16, bx = (x + (row % 2) * 22) % 44;
            const joint = Math.max(P.smooth(2, 0.5, Math.min(by, 16 - by)), P.smooth(2, 0.5, Math.min(bx, 44 - bx)));
            let cc = mix3(col, grime, P.smooth(0.55, 0.85, stain[i]) * 0.35);
            cc = mix3(cc, mix3(brick, mortar, joint), c);
            put(out, cc, (0.9 + base[i] * 0.14 + (fine[i] - 0.5) * 0.08 + (trowel[i] - 0.5) * 0.06) * (1 - c * 0.1));
            out.h = base[i] * 0.2 + trowel[i] * 0.25 + fine[i] * 0.15 - c * 0.6 - c * joint * 0.3;
            out.rough = 0.9 + fine[i] * 0.08 - c * 0.05;
        }, { normal: 4 });
    }
    // Coursed rubble stone: rows of stones of random length, each its own
    // shade, rounded into deep mortar joints.
    function stoneTex() {
        const S = 512, R = P.rng(141), rows = [];
        for (let y = 0; y < S;) {
            let h = 40 + Math.floor(R() * 36);
            if (S - y - h < 34) h = S - y;
            const cuts = [];
            for (let x = R() * 60, end = x + S; x < end; x += 50 + R() * 90) cuts.push(x);
            rows.push({ y, h, cuts, tint: cuts.map(() => R()) });
            y += h;
        }
        const noise = P.fbm(S, { period: 8, octaves: 5, seed: 142 }), fine = P.fbm(S, { period: 128, octaves: 2, seed: 143 });
        const a = rgb(0x9c9078), b = rgb(0x7e7a70), mortar = rgb(0x8a8170);
        return P.surface(S, (x, y, i, o) => {
            const r = rows.find(q => y < q.y + q.h), c = r.cuts, n = c.length;
            // The stone this pixel is on (the row's cuts go round the tile).
            let k = n - 1, xx = x < c[0] ? x + S : x;
            for (let j = 0; j < n - 1; j++) if (xx >= c[j] && xx < c[j + 1]) { k = j; break; }
            const left = c[k], right = k < n - 1 ? c[k + 1] : c[0] + S;
            const e = P.smooth(0, 9, Math.min(xx - left, right - xx, y - r.y, r.y + r.h - y));
            put(o, mix3(mortar, mix3(a, b, r.tint[k]), e), 0.86 + noise[i] * 0.22 + (fine[i] - 0.5) * 0.1);
            o.h = e * 0.6 + noise[i] * 0.25 + fine[i] * 0.15;
            o.rough = 0.88 + fine[i] * 0.1;
        }, { normal: 6 });
    }
    // Worn asphalt: dark binder, pale aggregate, hairline cracks, patches.
    function asphaltTex() {
        const S = 512, R = P.rng(151);
        const base = P.fbm(S, { period: 4, octaves: 6, seed: 152 }), fine = P.fbm(S, { period: 256, octaves: 2, seed: 153 });
        const crack = P.fbm(S, { period: 6, octaves: 4, seed: 154 }), patch = P.fbm(S, { period: 2, octaves: 3, seed: 155 });
        const agg = new Float32Array(S * S);
        for (let i = 0; i < 9000; i++) P.stamp(agg, S, R() * S, R() * S, 0.8 + R() * 1.2, 0.5 + R() * 0.5);
        const a = rgb(0x47484a), b = rgb(0x5f6063), stone = rgb(0x8d8a84), tar = rgb(0x323335);
        return P.surface(S, (x, y, i, o) => {
            const cr = P.smooth(0.006, 0, Math.abs(crack[i] - 0.5)) * P.smooth(0.45, 0.6, patch[i]), pt = P.smooth(0.7, 0.74, patch[i]), ag = Math.min(1, agg[i]);
            let c = mix3(a, b, base[i]);
            c = mix3(mix3(c, stone, ag * 0.45), tar, pt * 0.4);
            put(o, c, (0.9 + fine[i] * 0.2) * (1 - cr * 0.45));
            o.h = base[i] * 0.2 + ag * 0.4 - cr * 0.6;
            o.rough = 0.86 + fine[i] * 0.1 - pt * 0.15;
        }, { normal: 4 });
    }
    let village = null;
    // The village's surfaces (built the first time it is shown): plaster
    // in three washes (plaster, ochre, white), stone, the roof slabs'
    // concrete, asphalt; with the tile of each.
    function villageSet() {
        if (village) return village;
        const std = t => new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1 });
        const macro = macroTex(), mv = (m, s, k) => P.macroVariation(m, macro, s, k);
        village = {
            plaster: mv(std(plasterTex({ seed: 161, color: 0xc9b9a0, chips: 0.72 })), 1 / 9, 0.5),
            ochre: mv(std(plasterTex({ seed: 171, color: 0xc6a271, chips: 0.7 })), 1 / 9, 0.5),
            white: mv(std(plasterTex({ seed: 181, color: 0xd9d5cb, chips: 0.74 })), 1 / 9, 0.45),
            stone: mv(std(stoneTex()), 1 / 12, 0.4),
            roof: mv(std(concreteTex({ seed: 71, color: 0x8b857c, pits: 300, streaks: true })), 1 / 10, 0.5),
            asphalt: mv(std(asphaltTex()), 1 / 30, 0.6),
            tile: { plaster: 2.6, ochre: 2.6, white: 2.6, stone: 2.2, roof: 2.4, asphalt: 5 }
        };
        shared(village);
        return village;
    }
    // Marks a set's materials as kept for good (a map's view, thrown away, leaves them).
    const shared = set => { for (const k in set) if (set[k].isMaterial) set[k].userData.shared = true; };

    let world = null;
    // { ground, pad, concrete, wood, dirt } materials plus the tile of each;
    // indoors also paint (block walls), ceiling and floor (sealed concrete).
    function worldSet() {
        if (world) return world;
        const std = (t, extra) => new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, ...extra });
        const macro = macroTex();
        const ground = P.macroVariation(std(groundTex()), macro, 1 / 90, 0.9);
        const concrete = std(concreteTex({ seed: 31, color: 0x9d9a92, pits: 700, streaks: true, seams: true }));
        const pad = P.macroVariation(std(concreteTex({ seed: 61, color: 0x8f8d88, pits: 250, seams: true, normal: 3 })), macro, 1 / 25, 0.5);
        const wood = std(woodTex());
        const dirt = P.macroVariation(std(dirtTex()), macro, 1 / 40, 0.6);
        const paint = std(blockTex()), ceiling = std(ceilingTex());
        const floor = P.macroVariation(std(concreteTex({ seed: 131, color: 0x8c8a85, pits: 120, seams: true, normal: 2 }), { roughness: 0.62 }), macro, 1 / 20, 0.5);
        world = { ground, concrete, pad, wood, dirt, paint, ceiling, floor,
            tile: { ground: 6, concrete: 2.4, pad: 4, wood: 1.2, dirt: 4, paint: 1.6, ceiling: 1.2, floor: 3 } };
        shared(world);
        return world;
    }

    // ---- guns and hands ----

    // Fine stipple and tool marks for polymer and coated metal (one tile
    // covers GUN_TILE metres), and a brushed variant with streaks along u.
    const GUN_TILE = 0.1;
    let micro = null, brushed = null, woodGrain = null, walnut = null, fabric = null;
    function microTex() {
        if (micro) return micro;
        const S = 256, n = P.fbm(S, { period: 64, octaves: 2, seed: 71 }), w = P.fbm(S, { period: 4, octaves: 3, seed: 72 }), R = P.rng(73);
        return (micro = P.surface(S, (x, y, i, o) => {
            put(o, [1, 1, 1], 0.94 + w[i] * 0.12);
            o.h = n[i] * 0.5 + R() * 0.1;
            o.rough = 0.78 + w[i] * 0.22;
        }, { normal: 1.5 }));
    }
    function brushedTex() {
        if (brushed) return brushed;
        const S = 256, s = P.fbm(S, { period: 2, periodY: 128, octaves: 3, seed: 81 }), w = P.fbm(S, { period: 4, octaves: 3, seed: 82 });
        return (brushed = P.surface(S, (x, y, i, o) => {
            put(o, [1, 1, 1], 0.92 + w[i] * 0.16);
            o.h = s[i] * 0.5;
            o.rough = 0.7 + w[i] * 0.3;
        }, { normal: 3 }));
    }
    // Moulded grip texture: rows of small round bumps on a hex grid (about
    // 1.6 mm apart), their tops a little worn and less rough.
    let stipple = null;
    function stippleTex() {
        if (stipple) return stipple;
        const S = 512, P8 = 8, h = new Float32Array(S * S), w = P.fbm(S, { period: 8, octaves: 3, seed: 75 }), R = P.rng(76);
        for (let row = 0; row < S / P8; row++) for (let col = 0; col < S / P8; col++)
            P.stamp(h, S, col * P8 + (row % 2) * P8 / 2 + (R() - 0.5) * 0.8, row * P8 + (R() - 0.5) * 0.8, 3.1, 0.85 + R() * 0.3);
        return (stipple = P.surface(S, (x, y, i, o) => {
            const b = Math.min(1, h[i]);
            put(o, [1, 1, 1], 0.9 + w[i] * 0.12 + b * 0.08);
            o.h = b;
            o.rough = 0.92 - b * 0.22 + (w[i] - 0.5) * 0.1;
        }, { normal: 2.2 }));
    }
    // Laminated birch, a honey to orange-brown stain (AKM furniture), grain along u.
    function woodGrainTex() {
        if (woodGrain) return woodGrain;
        const S = 512, g = P.fbm(S, { period: 3, periodY: 48, octaves: 4, seed: 91 }), f = P.fbm(S, { period: 32, periodY: 256, octaves: 2, seed: 92 });
        const a = rgb(0x5a2a10), b = rgb(0xb06a32);
        return (woodGrain = P.surface(S, (x, y, i, o) => {
            const ring = 0.5 + 0.5 * Math.sin(y * 0.35 + g[i] * 26);
            put(o, mix3(a, b, ring * 0.65 + f[i] * 0.35));
            o.h = ring * 0.15 + f[i] * 0.1;
            o.rough = 0.8 + f[i] * 0.2;
        }, { normal: 2 }));
    }
    // Oiled walnut, warmer and lighter (the M870's forend and stock).
    function walnutTex() {
        if (walnut) return walnut;
        const S = 512, g = P.fbm(S, { period: 3, periodY: 40, octaves: 4, seed: 95 }), f = P.fbm(S, { period: 32, periodY: 256, octaves: 2, seed: 96 });
        const a = rgb(0x4a2a14), b = rgb(0xa2683a);
        return (walnut = P.surface(S, (x, y, i, o) => {
            const ring = 0.5 + 0.5 * Math.sin(y * 0.28 + g[i] * 30);
            put(o, mix3(a, b, 0.25 + ring * 0.5 + (f[i] - 0.5) * 0.4));
            o.h = ring * 0.12 + f[i] * 0.1;
            o.rough = 0.7 + f[i] * 0.25;
        }, { normal: 2 }));
    }
    // A plain weave for the sleeves and gloves.
    function fabricTex() {
        if (fabric) return fabric;
        const S = 128, n = P.fbm(S, { period: 16, octaves: 3, seed: 101 });
        return (fabric = P.surface(S, (x, y, i, o) => {
            const wx = Math.sin(x / S * Math.PI * 2 * 24), wy = Math.sin(y / S * Math.PI * 2 * 24);
            const over = (Math.floor(x / S * 24) + Math.floor(y / S * 24)) % 2 ? wx : wy;
            put(o, [1, 1, 1], 0.9 + n[i] * 0.2);
            o.h = Math.abs(over) * 0.5 + n[i] * 0.3;
            o.rough = 0.85 + n[i] * 0.15;
        }, { normal: 3 }));
    }

    const GUN = {
        metal: { color: 0x5a5d63, metalness: 0.2, roughness: 0.5, tex: 'micro', ns: 0.2 },     // anodised aluminium
        blued: { color: 0x56585d, metalness: 0.8, roughness: 0.42, tex: 'brushed', ns: 0.25 },   // blued steel
        black: { color: 0x333337, metalness: 0, roughness: 0.7, tex: 'micro', ns: 0.35 },         // polymer
        tan: { color: 0x87734f, metalness: 0, roughness: 0.82, tex: 'micro', ns: 0.35 },
        olive: { color: 0x4b5338, metalness: 0, roughness: 0.85, tex: 'micro', ns: 0.4 },
        bakelite: { color: 0x9c4a22, metalness: 0, roughness: 0.42, tex: 'micro', ns: 0.2 },      // orange-brown moulded magazine (AKM)
        plum: { color: 0x5e2418, metalness: 0, roughness: 0.55, tex: 'stipple', ns: 0.35 },       // plum polymer grip (AKM)
        akBlack: { color: 0x2f3134, metalness: 0.5, roughness: 0.46, tex: 'micro', ns: 0.25 },      // black-finished stamped steel (AKM)
        steel: { color: 0x8e949c, metalness: 0.95, roughness: 0.38, tex: 'brushed', ns: 0.15 },
        brass: { color: 0xd8ad58, metalness: 1, roughness: 0.3 },
        hull: { color: 0xa82b20, metalness: 0, roughness: 0.5 },
        lens: { physical: true, color: 0x0a1422, metalness: 0, roughness: 0.03, emissive: 0x06111f, clearcoat: 1 },
        wood: { physical: true, tex: 'wood', ns: 0.4, roughness: 0.6, clearcoat: 0.7, clearcoatRoughness: 0.25 },
        walnut: { physical: true, tex: 'walnut', ns: 0.35, roughness: 0.62, clearcoat: 0.45, clearcoatRoughness: 0.35 },
        anodBlack: { color: 0x26282c, metalness: 0.45, roughness: 0.42, tex: 'micro', ns: 0.22 },  // anodised aluminium chassis
        nitride: { color: 0x2e3034, metalness: 0.8, roughness: 0.36, tex: 'brushed', ns: 0.15 },   // nitrided steel (action, barrel)
        nickel: { color: 0xb4b8be, metalness: 0.9, roughness: 0.3, tex: 'brushed', ns: 0.12 },    // satin-finished steel
        rubber: { color: 0x1c1c1e, metalness: 0, roughness: 0.92, tex: 'micro', ns: 0.5 },
        fiber: { color: 0xff6a20, metalness: 0, roughness: 0.4, emissive: 0xff4a10 },             // a glowing sight insert
        slide: { color: 0x45474c, metalness: 0.4, roughness: 0.5, tex: 'micro', ns: 0.2 },        // matte nitrided pistol slide
        stipple: { color: 0x303135, metalness: 0, roughness: 0.8, tex: 'stipple', ns: 0.8 },         // textured polymer grip
        paint: { color: 0xece9e0, metalness: 0, roughness: 0.55 },                                // white sight paint
        copper: { color: 0xc47a4c, metalness: 1, roughness: 0.32 }                                // a bullet's jacket
    };
    const gunCache = {};
    function gun(name) {
        if (gunCache[name]) return gunCache[name];
        const s = GUN[name] || GUN.metal, t = s.tex === 'micro' ? microTex() : s.tex === 'brushed' ? brushedTex()
            : s.tex === 'wood' ? woodGrainTex() : s.tex === 'walnut' ? walnutTex() : s.tex === 'stipple' ? stippleTex() : null;
        const p = { metalness: s.metalness || 0, roughness: s.roughness };
        if (s.color !== undefined) p.color = s.color;
        if (s.emissive) p.emissive = s.emissive;
        if (t) { p.map = t.map; p.normalMap = t.normalMap; p.roughnessMap = t.roughnessMap; p.normalScale = new THREE.Vector2(s.ns, s.ns); }
        if (s.physical) { p.clearcoat = s.clearcoat || 0; p.clearcoatRoughness = s.clearcoatRoughness || 0.1; }
        return (gunCache[name] = s.physical ? new THREE.MeshPhysicalMaterial(p) : new THREE.MeshStandardMaterial(p));
    }
    // Sleeve and glove cloth for the view-model arms.
    function cloth(color, roughness) {
        const t = fabricTex();
        return new THREE.MeshStandardMaterial({ color, roughness, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, normalScale: new THREE.Vector2(0.6, 0.6) });
    }

    // ---- soldiers (render/characters.js) ----
    // Colour plus height / roughness, mapped by position (Procgen.triplanar):
    // camouflage prints on ripstop, nylon weaves, knit, suede, leather and
    // rubber; the plain ones are white and take the material's colour.
    const SOLDIER = {};
    function ripstop(x, y, period) {
        const a = Math.min(x % period, period - x % period), b = Math.min(y % period, period - y % period);
        return Math.max(P.smooth(1.4, 0.3, a), P.smooth(1.4, 0.3, b));
    }
    // Multi-terrain: khaki ground with soft green clouds, crisp brown and
    // olive blobs, dark twigs and pale highlights (1024 texels on 0.5 m).
    function multicamTex() {
        if (SOLDIER.multicam) return SOLDIER.multicam;
        const S = 1024, f0 = P.fbm(S, { period: 2, octaves: 5, seed: 201 }), f1 = P.contrast(P.fbm(S, { period: 3, octaves: 6, seed: 202 }), 1.6);
        const f2 = P.contrast(P.fbm(S, { period: 4, octaves: 6, seed: 203 }), 1.7), f3 = P.contrast(P.fbm(S, { period: 5, octaves: 6, seed: 204 }), 1.7);
        const f4 = P.fbm(S, { period: 6, periodY: 3, octaves: 5, seed: 205 }), f5 = P.fbm(S, { period: 3, octaves: 4, seed: 206 });
        const f6 = P.contrast(P.fbm(S, { period: 8, octaves: 5, seed: 207 }), 1.8), fine = P.fbm(S, { period: 256, octaves: 2, seed: 208 });
        const base0 = rgb(0xbcac87), base1 = rgb(0xa49b74), green = rgb(0x7c8257), brown = rgb(0x8a7150), olive = rgb(0x5d6441), twig = rgb(0x4a392a), cream = rgb(0xdcd2b2);
        return (SOLDIER.multicam = P.surfaceHR(S, (x, y, i, o) => {
            let c = mix3(base0, base1, P.smooth(0.3, 0.7, f0[i]));
            c = mix3(c, green, P.smooth(0.46, 0.66, f1[i]) * 0.75);
            c = mix3(c, brown, P.smooth(0.6, 0.625, f2[i]));
            c = mix3(c, olive, P.smooth(0.63, 0.655, f3[i]));
            c = mix3(c, twig, P.smooth(0.022, 0.012, Math.abs(f4[i] - 0.5)) * P.smooth(0.48, 0.56, f5[i]));
            c = mix3(c, cream, P.smooth(0.7, 0.72, f6[i]) * (1 - P.smooth(0.55, 0.6, f2[i])));
            const rs = ripstop(x, y, S / 96);
            put(o, c, 0.94 + fine[i] * 0.1 + rs * 0.04);
            o.h = 0.35 + fine[i] * 0.3 + rs * 0.35;
            o.rough = 0.86 + fine[i] * 0.1;
        }));
    }
    // Pixelated: light grey-green ground, green, brown and black in
    // blocks about 4 mm square (512 texels on 0.5 m, four to a block).
    function emrTex() {
        if (SOLDIER.emr) return SOLDIER.emr;
        const S = 512, B = 4, C = S / B;
        const g = P.contrast(P.fbm(C, { period: 9, octaves: 4, seed: 301 }), 1.7), b = P.contrast(P.fbm(C, { period: 8, octaves: 4, seed: 302 }), 1.8);
        const k = P.contrast(P.fbm(C, { period: 11, octaves: 4, seed: 303 }), 1.9), fine = P.fbm(S, { period: 128, octaves: 2, seed: 304 });
        const base = rgb(0x969a80), green = rgb(0x5e6a47), brown = rgb(0x5f4f3c), black = rgb(0x2f2e29);
        return (SOLDIER.emr = P.surfaceHR(S, (x, y, i, o) => {
            const j = (y / B | 0) * C + (x / B | 0);
            let c = base;
            if (g[j] > 0.53) c = green;
            if (b[j] > 0.66) c = brown;
            if (k[j] > 0.75 || (b[j] > 0.76 && g[j] > 0.62)) c = black;
            const rs = ripstop(x, y, S / 96);
            put(o, c, 0.94 + fine[i] * 0.1 + rs * 0.03);
            o.h = 0.35 + fine[i] * 0.3 + rs * 0.35;
            o.rough = 0.86 + fine[i] * 0.1;
        }));
    }
    // Plain weave nylon (pouches, carriers, gloves), white.
    function nylonTex() {
        if (SOLDIER.nylon) return SOLDIER.nylon;
        const S = 256, n = P.fbm(S, { period: 16, octaves: 3, seed: 311 }), W = 64;
        return (SOLDIER.nylon = P.surfaceHR(S, (x, y, i, o) => {
            const wx = Math.sin(x / S * Math.PI * 2 * W), wy = Math.sin(y / S * Math.PI * 2 * W);
            const over = (Math.floor(x / S * W) + Math.floor(y / S * W)) % 2 ? wx : wy;
            put(o, [1, 1, 1], 0.9 + n[i] * 0.15);
            o.h = Math.abs(over) * 0.6 + n[i] * 0.3;
            o.rough = 0.8 + n[i] * 0.15;
        }));
    }
    // Rib knit (a balaclava), white.
    function knitTex() {
        if (SOLDIER.knit) return SOLDIER.knit;
        const S = 256, n = P.fbm(S, { period: 32, octaves: 3, seed: 321 }), R = 32;
        return (SOLDIER.knit = P.surfaceHR(S, (x, y, i, o) => {
            const u = x / S * R, v = y / S * R * 2, cu = u - Math.floor(u) - 0.5, cv = v - Math.floor(v) - 0.5;
            const loop = Math.max(0, 1 - (cu * cu * 6 + cv * cv * 3));
            put(o, [1, 1, 1], 0.85 + loop * 0.15 + n[i] * 0.1);
            o.h = loop * 0.8 + n[i] * 0.2;
            o.rough = 0.95;
        }));
    }
    // Suede (tan boots), leather (black boots) and moulded rubber, white.
    function suedeTex() {
        if (SOLDIER.suede) return SOLDIER.suede;
        const S = 256, a = P.fbm(S, { period: 64, octaves: 3, seed: 331 }), b = P.fbm(S, { period: 8, octaves: 4, seed: 332 });
        return (SOLDIER.suede = P.surfaceHR(S, (x, y, i, o) => {
            put(o, [1, 1, 1], 0.86 + b[i] * 0.2 + (a[i] - 0.5) * 0.1);
            o.h = a[i] * 0.7 + b[i] * 0.3;
            o.rough = 0.9 + a[i] * 0.1;
        }));
    }
    function leatherTex() {
        if (SOLDIER.leather) return SOLDIER.leather;
        const S = 256, a = P.fbm(S, { period: 24, octaves: 4, seed: 341 }), b = P.fbm(S, { period: 4, octaves: 4, seed: 342 });
        return (SOLDIER.leather = P.surfaceHR(S, (x, y, i, o) => {
            const crease = P.smooth(0.03, 0, Math.abs(a[i] - 0.5));
            put(o, [1, 1, 1], 0.92 + b[i] * 0.12 - crease * 0.1);
            o.h = 0.5 + (a[i] - 0.5) * 0.4 - crease * 0.4;
            o.rough = 0.5 + b[i] * 0.2 + crease * 0.2;
        }));
    }
    function rubberTex() {
        if (SOLDIER.rubber) return SOLDIER.rubber;
        const S = 256, a = P.fbm(S, { period: 64, octaves: 2, seed: 351 }), b = P.fbm(S, { period: 4, octaves: 3, seed: 352 });
        return (SOLDIER.rubber = P.surfaceHR(S, (x, y, i, o) => {
            put(o, [1, 1, 1], 0.94 + b[i] * 0.1);
            o.h = a[i];
            o.rough = 0.75 + b[i] * 0.2;
        }));
    }
    // tex, metres a copy covers, bump depth (m).
    const SOLDIER_MATS = {
        multicam: { tex: multicamTex, tile: 0.5, bump: 0.0004 },
        emr: { tex: emrTex, tile: 0.5, bump: 0.0004 },
        nylon: { tex: nylonTex, tile: 0.06, bump: 0.00025 },
        knit: { tex: knitTex, tile: 0.08, bump: 0.0007 },
        suede: { tex: suedeTex, tile: 0.08, bump: 0.0003 },
        leather: { tex: leatherTex, tile: 0.12, bump: 0.0003 },
        rubber: { tex: rubberTex, tile: 0.05, bump: 0.0002 }
    };
    // A soldier's material: kind (above) and o { color, rough, metal, look
    // (the plain fabric a 'look' attribute mixes to: { color, rough }) },
    // cached by both.
    const soldierCache = {};
    function soldier(kind, o = {}) {
        const key = kind + JSON.stringify(o);
        if (soldierCache[key]) return soldierCache[key];
        const M = SOLDIER_MATS[kind], t = M.tex();
        const mat = new THREE.MeshStandardMaterial({ color: o.color === undefined ? 0xffffff : o.color, roughness: o.rough || 1, metalness: o.metal || 0 });
        P.triplanar(mat, { map: t.map, hr: t.hr, tile: M.tile, bump: M.bump, look: o.look });
        return (soldierCache[key] = mat);
    }
    // Skin: colour per vertex (painted by the head's layer), a little
    // sheen for the light scattered under it.
    function skin() {
        return soldierCache.skin || (soldierCache.skin = new THREE.MeshPhysicalMaterial({
            vertexColors: true, roughness: 0.55, sheen: 0.2, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xb0705a), clearcoat: 0.04
        }));
    }

    return { world: worldSet, village: villageSet, gun, cloth, GUN_TILE, soldier, skin };
})();
