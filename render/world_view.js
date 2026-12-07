// The world drawn with three.js: sky, sun and its shadows, shared by every
// map; then the map, built by setMap into a group of its own (thrown away
// when another map is set): the ground and its patches, the boxes, and for
// the range its benches, signs, the targets (posed from the simulation
// every frame), the indoor range with its lamps and the mod bench with the
// stand a gun is shown on (`display`); the village is drawn by
// render/village_view.js. Inside the indoor range the sky light fades down
// (`indoor`, 0 outside to 1 inside, for the view model's light too).
// Surfaces come from render/materials.js; lighting numbers from
// gameConfig.graphics. Reads the simulation, never writes it.
const WorldView = (() => {
    function textSprite(lines, opts = {}) {
        const c = document.createElement('canvas'); c.width = opts.w || 256; c.height = opts.h || 128;
        const g = c.getContext('2d');
        g.fillStyle = opts.bg || '#f2efe6'; g.fillRect(0, 0, c.width, c.height);
        g.strokeStyle = opts.border || '#1b1b1b'; g.lineWidth = 8; g.strokeRect(4, 4, c.width - 8, c.height - 8);
        g.fillStyle = opts.fg || '#151515'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const n = lines.length;
        lines.forEach((s, i) => {
            g.font = `bold ${i === 0 ? opts.size || 64 : (opts.size || 64) * 0.55}px "Microsoft YaHei", "PingFang SC", sans-serif`;
            g.fillText(s, c.width / 2, c.height * (n === 1 ? 0.52 : 0.36 + i * 0.36));
        });
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
        return new THREE.Mesh(new THREE.PlaneGeometry(1, c.height / c.width), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
    }

    // One geometry from several, with a colour per part (vertex colours).
    function merge(parts) {
        const pos = [], nor = [], col = [];
        for (const { geo, color } of parts) {
            const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(color);
            pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
            for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
        }
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        return out;
    }

    // A rolling hill: a sphere with a lumpy surface, greener low, drier high.
    function hillGeo(seed) {
        const g = new THREE.SphereGeometry(1, 56, 28), p = g.attributes.position, col = [];
        const low = new THREE.Color(0x56643e), high = new THREE.Color(0x8a8650), dark = new THREE.Color(0x3d4a2e), c = new THREE.Color();
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = seed;
            const n = 0.5 * Math.sin(x * 3.1 + s) * Math.cos(z * 2.7 + s * 2) + 0.25 * Math.sin(x * 7.3 + z * 5.1 + s * 3) + 0.12 * Math.sin(y * 9 + x * 4 + s);
            const k = 1 + 0.12 * n;
            p.setXYZ(i, x * k, y * k * (y > 0 ? 1 : 0.3), z * k);
            const f = 0.5 + 0.5 * Math.sin(x * 11 + z * 9 + s * 5) * Math.sin(z * 7 - x * 3 + s);
            c.copy(low).lerp(high, Math.max(0, Math.min(1, y * 0.9 + n * 0.4))).lerp(dark, f * 0.45);
            col.push(c.r, c.g, c.b);
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.computeVertexNormals();
        return g;
    }

    // A conifer: three stacked cones on a trunk, about 1 m tall (scaled per tree).
    function treeGeo() {
        const cone = (r, h, y) => new THREE.ConeGeometry(r, h, 8).translate(0, y, 0);
        return merge([
            { geo: new THREE.CylinderGeometry(0.03, 0.045, 0.3, 6).translate(0, 0.15, 0), color: 0x4a3828 },
            { geo: cone(0.3, 0.5, 0.42), color: 0x2f4227 },
            { geo: cone(0.24, 0.42, 0.66), color: 0x36492b },
            { geo: cone(0.16, 0.34, 0.88), color: 0x3c5230 }
        ]);
    }

    function create(canvas, world) {
        const G = world.cfg.graphics;
        const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
        renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.toneMapping = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping }[G.toneMapping] || THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = G.exposure;

        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(G.fog.color, G.fog.density);
        const camera = new THREE.PerspectiveCamera(70, 1, 0.03, 1500);

        const sunDir = new THREE.Vector3().fromArray(G.sun.dir).normalize();
        const sky = Sky.create({ ...G.sky, sunDir: G.sun.dir, sun: G.sun.color });
        scene.add(sky.mesh);
        const env = sky.envMap(renderer);
        scene.environment = env; scene.environmentIntensity = G.env;

        const hemi = new THREE.HemisphereLight(G.hemi.sky, G.hemi.ground, G.hemi.intensity);
        scene.add(hemi);
        const sun = new THREE.DirectionalLight(G.sun.color, G.sun.intensity);
        sun.castShadow = true;
        const sc = sun.shadow.camera;
        // The shadow map's "up" runs downrange, so its long side covers the lanes.
        sc.up.set(0, 0, -1);
        sc.near = 1; sc.far = 260;
        sun.shadow.bias = G.shadow.bias; sun.shadow.normalBias = G.shadow.normalBias; sun.shadow.radius = G.shadow.radius;
        scene.add(sun, sun.target);
        // A shot's light on the world in front (graphics.fx.flash.light).
        const FL = G.fx.flash.light, muzzleLight = new THREE.PointLight(FL.color, 0, FL.worldRange, 2);
        scene.add(muzzleLight);
        let lightAge = 1e9, lightFresh = false, lightK = 0;
        const benchEnv = studioEnv(renderer, G.indoor.benchEnv);

        // What one map draws, in its own group, built by setMap and thrown
        // away on the next: { group, targets, display (the mod bench's
        // stand, the range only), hall (its config, for `indoor`) }.
        // `surfaces`: the meshes bullets can mark, refilled in place (the
        // effects hold this array).
        const surfaces = [];
        let built = null;
        function setMap(world) {
            if (built) { scene.remove(built.group); dispose(built.group); }
            surfaces.length = 0;
            const group = new THREE.Group(), mc = world.cfg[world.mapId];
            scene.add(group);
            built = { group, targets: [], display: null, hall: null };
            const S = { ...G.shadow, ...mc.shadow };
            sc.left = -S.halfWidth; sc.right = S.halfWidth; sc.top = S.ahead; sc.bottom = -S.behind;
            sc.updateProjectionMatrix();
            const village = world.mapId === 'village', W = Materials.world();
            const mats = village ? { ...W, ...Materials.village(), tile: { ...W.tile, ...Materials.village().tile } } : W, T = mats.tile;

            // Ground and its patches, such as the firing-line pad (UVs in
            // metres / tile); a later patch drawn over an earlier one.
            const [pw, pd, pz] = mc.scenery ? [mc.scenery.plane, mc.scenery.plane, 0] : [600, 800, -150];
            const ground = new THREE.Mesh(Procgen.scaleUv(new THREE.PlaneGeometry(pw, pd), pw / T.ground, pd / T.ground), mats.ground);
            ground.rotation.x = -Math.PI / 2; ground.position.z = pz; ground.receiveShadow = true; group.add(ground);
            surfaces.push(ground);
            world.map.ground.forEach((g, i) => {
                const w = g.x[1] - g.x[0], d = g.z[1] - g.z[0], look = mats[g.look] ? g.look : g.mat;
                const pad = new THREE.Mesh(Procgen.scaleUv(new THREE.PlaneGeometry(w, d), w / (T[look] || 1), d / (T[look] || 1)), mats[look] || mats.concrete);
                pad.rotation.x = -Math.PI / 2; pad.position.set((g.x[0] + g.x[1]) / 2, 0.004 + i * 0.002, (g.z[0] + g.z[1]) / 2); pad.receiveShadow = true;
                group.add(pad); surfaces.push(pad);
            });

            if (village) VillageView.build(group, world, { mats, surfaces, merge, hillGeo, forest });
            else {
                // Boxes: drawn by their look (indoor surfaces), else by what they are.
                for (const b of world.map.boxes) {
                    const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1], d = b.max[2] - b.min[2];
                    const [r, seg] = b.mat === 'dirt' ? [Math.min(1.6, h * 0.45, d * 0.45), 4] : EDGE[b.mat] || EDGE.concrete;
                    const look = mats[b.look] ? b.look : b.mat;
                    const mesh = new THREE.Mesh(Procgen.roundBox(w, h, d, Math.min(r, h * 0.45), T[look] || 1, w > d ? 'x' : 'z', seg), mats[look] || mats.concrete);
                    mesh.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
                    mesh.castShadow = true; mesh.receiveShadow = true;
                    group.add(mesh); surfaces.push(mesh);
                }
                buildRange(group, world.cfg.range);
                built.hall = world.cfg.range.hall;
                built.display = buildHall(group, world.cfg.range, G.indoor).display;
            }
            built.targets = world.targets.map(tg => buildTarget(group, tg));
        }
        setMap(world);

        function resize() {
            const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
            renderer.setSize(w, h, false);
            camera.aspect = w / h; camera.updateProjectionMatrix();
        }
        function setShadowSize(n) {
            if (sun.shadow.mapSize.x === n) return;
            sun.shadow.mapSize.set(n, n);
            if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        }

        // The sun's shadow box rides with the player, snapped to whole shadow
        // texels so its edges do not crawl as you walk.
        const lightRot = new THREE.Matrix4().lookAt(sunDir, new THREE.Vector3(), sc.up), lightInv = lightRot.clone().invert();
        const centre = new THREE.Vector3();
        let indoor = 0;
        function update(world, dt) {
            const p = world.player, HC = built.hall;
            // Inside the indoor range: how far in (fading over HC.fade
            // metres across its walls), and the sky light turned down to match.
            const cp = camera.position;
            indoor = HC ? M.smooth(-HC.fade, HC.fade, Math.min(cp.x - HC.x[0], HC.x[1] - cp.x, cp.z - HC.z[0], HC.z[1] - cp.z)) : 0;
            scene.environmentIntensity = M.lerp(G.env, G.indoor.env, indoor);
            hemi.intensity = M.lerp(G.hemi.intensity, G.indoor.hemi, indoor);
            centre.set(p.x, 0, p.z).applyMatrix4(lightInv);
            const tx = (sc.right - sc.left) / sun.shadow.mapSize.x, ty = (sc.top - sc.bottom) / sun.shadow.mapSize.y;
            centre.x = Math.round(centre.x / tx) * tx; centre.y = Math.round(centre.y / ty) * ty;
            centre.applyMatrix4(lightRot);
            sun.target.position.copy(centre);
            sun.position.copy(centre).addScaledVector(sunDir, 120);
            sky.update(dt, camera);
            if (lightFresh) lightFresh = false; else lightAge += dt;
            muzzleLight.intensity = lightAge < FL.time ? lightK * (1 - lightAge / FL.time) : 0;
            for (const v of built.targets) v.update(world, dt);
        }
        // A shot's light on the world; k scales it (a suppressor all but
        // hides it). It shows in the next frame drawn, however late.
        function flash(pos, k = 1) { muzzleLight.position.copy(pos); lightK = FL.world * k; lightAge = 0; lightFresh = true; }

        return { renderer, scene, camera, env, sunDir, resize, update, flash, setShadowSize, setMap, surfaces, benchEnv,
            get targets() { return built.targets; }, get display() { return built.display; }, get indoor() { return indoor; } };
    }

    const EDGE = { concrete: [0.03, 2], wood: [0.012, 2], dirt: [1.6, 4] };
    // Frees what a map's group holds, but not the shared surfaces of
    // render/materials.js (marked userData.shared).
    function dispose(group) {
        group.traverse(o => {
            if (o.geometry) o.geometry.dispose();
            for (const m of [].concat(o.material || [])) {
                if (m.userData.shared) continue;
                if (m.map && m.map.isCanvasTexture) m.map.dispose();
                m.dispose();
            }
        });
    }

    // The outdoor range's own things: the painted line, signs and distance
    // markers, hills and a treeline beyond the walls.
    function buildRange(scene, R) {
        // A painted line along the front of the benches.
        const line = new THREE.Mesh(new THREE.PlaneGeometry(40, 0.12), new THREE.MeshStandardMaterial({ color: 0xd9b23a, roughness: 0.7 }));
        line.rotation.x = -Math.PI / 2; line.position.set(0, 0.006, -2.4); line.receiveShadow = true; scene.add(line);

        // Signs.
        const post = new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.5, metalness: 0.6 });
        const postBox = (w, h, d) => Procgen.roundBox(w, h, d, 0.01);
        const laneTitles = [[-15, '1 · 近距离'], [-5, '2 · 中距离', '含移动靶'], [5, '3 · 反应训练', '射击红色钢板开始'], [15, '4 · 远距离', '50 – 150 米']];
        for (const [x, a, b] of laneTitles) {
            const s = textSprite(b ? [a, b] : [a], { w: 512, h: 160, size: 64 });
            // High enough to stay out of the view from the bench.
            s.scale.setScalar(2.6); s.position.set(x, 3.6, -3.62); s.castShadow = true; scene.add(s);
            const bar = new THREE.Mesh(postBox(4.3, 0.08, 0.08), post);
            bar.position.set(x, 3.6 + 0.41, -3.7); bar.castShadow = true; scene.add(bar);
            for (const dx of [-2.1, 2.1]) {
                const p = new THREE.Mesh(postBox(0.08, 3.4, 0.08), post);
                p.position.set(x + dx, 1.7, -3.7); p.castShadow = true; scene.add(p);
            }
        }
        for (const d of R.markers) {
            const z = -2.5 - d;
            const xs = d <= 50 ? [-10, 0, 10] : [19.3];
            for (const x of xs) {
                const s = textSprite([d + ' 米'], { w: 256, h: 128, size: 72 });
                const big = d > 50 ? 1.6 : 0.8;
                s.scale.setScalar(big);
                s.position.set(x, (d <= 50 ? 1.3 : 0) + 0.35 + big * 0.25, z + 0.25);
                scene.add(s);
                if (d > 50) { const p = new THREE.Mesh(postBox(0.1, 0.7, 0.1), post); p.position.set(x, 0.35, z); p.castShadow = true; scene.add(p); }
            }
        }

        // Far scenery: hills and a treeline beyond the walls.
        const hillMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
        const hills = [hillGeo(1), hillGeo(2.7), hillGeo(4.1)];
        const rnd = M.rng(11);
        for (let i = 0; i < 16; i++) {
            const hill = new THREE.Mesh(hills[i % 3], hillMat);
            const side = i % 2 ? 1 : -1;
            hill.position.set(side * (70 + rnd() * 120), -4, -260 + rnd() * 330);
            hill.scale.set(40 + rnd() * 50, 14 + rnd() * 18, 40 + rnd() * 50);
            hill.rotation.y = rnd() * 6.28;
            scene.add(hill);
        }
        const far = new THREE.Mesh(hills[0], hillMat);
        far.position.set(0, -10, -330); far.scale.set(260, 38, 60); scene.add(far);
        const trees = [], HL = R.hall;
        for (let i = 0; i < 170; i++) {
            const side = i % 2 ? 1 : -1, s = 4 + rnd() * 8;
            const x = side * (23.5 + rnd() * rnd() * 60), z = -190 + rnd() * 215;
            // None through the indoor range's walls and roof.
            if (x > HL.x[0] - 2 && x < HL.x[1] + 5 && z > HL.z[0] - 5 && z < HL.z[1] + 5) continue;
            trees.push([x, 0, z, s]);
        }
        for (let i = 0; i < 40; i++) trees.push([-22 + rnd() * 44, 8.5, -186 - rnd() * 40, 5 + rnd() * 7]);
        scene.add(forest(trees, rnd));
    }

    // Conifers ([x, y, z, height] each) as one instanced mesh.
    function forest(trees, rnd) {
        const treeMesh = new THREE.InstancedMesh(treeGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), trees.length);
        const m4 = new THREE.Matrix4(), tq = new THREE.Quaternion(), tc = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
        trees.forEach(([x, y, z, s], i) => {
            tq.setFromAxisAngle(up, rnd() * 6.28);
            m4.compose(new THREE.Vector3(x, y, z), tq, new THREE.Vector3(s * (0.8 + rnd() * 0.4), s, s * (0.8 + rnd() * 0.4)));
            treeMesh.setMatrixAt(i, m4);
            treeMesh.setColorAt(i, tc.setScalar(0.8 + rnd() * 0.4));
        });
        treeMesh.castShadow = true; treeMesh.receiveShadow = true;
        return treeMesh;
    }

    // The reflections of a gun on the bench: a dim room with softboxes, a
    // product shot's lighting (a black gun shows its shape only in what it
    // reflects). Panels at `at` from the stand (metres, world axes: the
    // bench's camera looks along +z, from a little above), w x h, colour
    // times k; the room's walls 5 m out.
    function studioEnv(renderer, S) {
        const s = new THREE.Scene(), geos = [], mats = [];
        const add = (geo, color) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })); geos.push(geo); mats.push(m.material); s.add(m); return m; };
        add(new THREE.BoxGeometry(10, 10, 10), S.room);
        for (const p of S.panels) {
            const m = add(new THREE.PlaneGeometry(p.w, p.h), new THREE.Color(p.color).multiplyScalar(p.k));
            m.position.fromArray(p.at); m.lookAt(0, 0, 0);
        }
        const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, 0.02);
        pm.dispose(); geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose());
        return rt.texture;
    }

    // ---- the indoor range ----
    // Lamp panels over each lane (one point light per row), lane signs, the
    // sign over the door outside, and the mod bench: a mat, a pegboard of
    // tools, its lamp and sign, parts bins, and the stand (`display`) a gun
    // is laid on.
    const tmpVec = new THREE.Vector3();
    function buildHall(scene, R, I) {
        const H = R.hall, B = R.bench, L = I.lamp, cx = (H.x[0] + H.x[1]) / 2;
        const parts = [];
        for (const z of H.lamps) for (const x of H.lanes) {
            parts.push({ geo: new THREE.BoxGeometry(1.3, 0.06, 0.4).translate(x, H.h - 0.03, z), color: 0x2a2b2d });
        }
        const housings = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 }));
        scene.add(housings);
        const glow = [];
        for (const z of H.lamps) for (const x of H.lanes) glow.push({ geo: new THREE.PlaneGeometry(1.2, 0.3).rotateX(Math.PI / 2).translate(x, H.h - 0.061, z), color: 0xffffff });
        scene.add(new THREE.Mesh(merge(glow), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: L.color, emissiveIntensity: L.panel, side: THREE.DoubleSide })));
        for (const z of H.lamps) {
            const l = new THREE.PointLight(L.color, L.intensity, L.distance, 2);
            l.position.set(cx, H.h - 0.4, z); scene.add(l);
        }

        // Lane signs, hung over the booths; the sign over the door outside.
        const lanes = [['1', '5 · 12 米'], ['2', '15 米 · 移动靶'], ['3', '钢板 10 – 20 米'], ['4', '8 · 25 米']];
        H.lanes.forEach((x, i) => {
            const s = textSprite(lanes[i], { w: 384, h: 160, size: 70 });
            s.scale.setScalar(1.1); s.position.set(x, 3.0, -3.4); scene.add(s);
        });
        const door = textSprite(['室内靶场', '改装台在里面'], { w: 512, h: 200, size: 72 });
        door.scale.setScalar(2.2); door.rotation.y = -Math.PI / 2; door.position.set(H.x[0] - 1.02, 3.3, 6.5); scene.add(door);

        // The mod bench.
        const bx = (B.x[0] + B.x[1]) / 2, bw = B.x[1] - B.x[0], wall = B.z[1];
        const mat = new THREE.Mesh(Procgen.roundBox(1.2, 0.006, 0.55, 0.002), new THREE.MeshStandardMaterial({ color: 0x1f2a22, roughness: 0.95 }));
        mat.position.set(B.at[0], B.top + 0.003, B.at[2]); mat.receiveShadow = true; scene.add(mat);
        // The pegboard behind it, drawn to scale (holes an inch apart): a
        // rail of small parts bins with labels at the top, two rows of hand
        // tools below, each in its painted outline; bare board behind the
        // stand, so the gun shown there stands out.
        const ph = 1.2;
        const board = (() => {
            const c = document.createElement('canvas'); c.width = 2048; c.height = Math.round(2048 * ph / bw);
            const g = c.getContext('2d'), s = c.width / bw, rnd = M.rng(23);
            g.fillStyle = '#8a7356'; g.fillRect(0, 0, c.width, c.height);
            g.fillStyle = 'rgba(35,26,18,0.75)';
            const pitch = 0.0254 * s;
            for (let y = pitch / 2; y < c.height; y += pitch) for (let x = pitch / 2; x < c.width; x += pitch) { g.beginPath(); g.arc(x, y, 0.0032 * s, 0, Math.PI * 2); g.fill(); }
            // A tool: its parts as [x, y, w, h, colour] rectangles in metres
            // below its hanging point, drawn with the outline painted round it.
            const draw = (x, y, rects, r) => {
                g.save(); g.translate(x * s, y * s); g.rotate(r);
                g.fillStyle = '#efe8d6';
                for (const [rx, ry, w, h] of rects) g.fillRect((rx - w / 2 - 0.005) * s, (ry - 0.005) * s, (w + 0.01) * s, (h + 0.01) * s);
                for (const [rx, ry, w, h, col] of rects) { g.fillStyle = col; g.fillRect((rx - w / 2) * s, ry * s, w * s, h * s); }
                g.restore();
            };
            const TOOLS = [
                () => [[0, 0, 0.026, 0.1, '#c23b22'], [0, 0.1, 0.007, 0.11, '#9aa0a6']],                       // screwdriver
                () => [[0, 0, 0.022, 0.09, '#e0b020'], [0, 0.09, 0.006, 0.09, '#9aa0a6']],                     // small screwdriver
                () => [[0, 0, 0.024, 0.15, '#7d8389'], [0, 0.15, 0.04, 0.03, '#7d8389']],                     // wrench
                () => [[-0.012, 0, 0.016, 0.12, '#c23b22'], [0.012, 0, 0.016, 0.12, '#c23b22'], [0, 0.12, 0.026, 0.06, '#5c6166']], // pliers
                () => [[0, 0, 0.008, 0.13, '#3a3d41'], [0, 0.13, 0.004, 0.02, '#3a3d41']],                    // punch
                () => [[0, 0, 0.02, 0.17, '#2f5d8a'], [0, 0.17, 0.012, 0.05, '#d9d4c7']],                     // cleaning rod
                () => [[0, 0, 0.026, 0.27, '#6b4a2c'], [0, 0.27, 0.1, 0.03, '#3a3d41']]                       // hammer
            ];
            // The lower row without the hammer (the longest), so both end
            // well above the stand.
            for (const [y0, n] of [[0.22, TOOLS.length], [0.5, TOOLS.length - 1]]) {
                for (let x = 0.12 + rnd() * 0.05; x < bw - 0.1; x += 0.075 + rnd() * 0.06) {
                    if (rnd() < 0.2) { x += 0.06; continue; }
                    draw(x, y0 + rnd() * 0.03, TOOLS[Math.floor(rnd() * n)](), (rnd() - 0.5) * 0.12);
                }
            }
            // The bins' rail and the bins on it (front lip, label).
            const ry = 0.04;
            g.fillStyle = '#3a3d41'; g.fillRect(0.06 * s, ry * s, (bw - 0.12) * s, 0.02 * s);
            const BIN = ['#b84a2a', '#2f5d8a', '#d9a520', '#3c6e3a'];
            for (let x = 0.1, i = 0; x < bw - 0.14; x += 0.135, i++) {
                g.fillStyle = BIN[i % 4]; g.fillRect(x * s, (ry + 0.015) * s, 0.11 * s, 0.09 * s);
                g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x * s, (ry + 0.015) * s, 0.11 * s, 0.012 * s);
                g.fillStyle = '#f2efe6'; g.fillRect((x + 0.025) * s, (ry + 0.05) * s, 0.06 * s, 0.022 * s);
            }
            const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
            return t;
        })();
        const peg = new THREE.Mesh(new THREE.PlaneGeometry(bw, ph), new THREE.MeshStandardMaterial({ map: board, roughness: 0.85 }));
        peg.rotation.y = Math.PI; peg.position.set(bx, B.top + 0.06 + ph / 2, wall - 0.012); peg.receiveShadow = true; scene.add(peg);
        const sign = textSprite(['改装台', '按 F 改装'], { w: 512, h: 200, size: 76, bg: '#ffd24a', border: '#1b1b1b' });
        sign.scale.setScalar(1.2); sign.rotation.y = Math.PI; sign.position.set(bx, B.top + 0.06 + ph + 0.35, wall - 0.02); scene.add(sign);
        // Parts bins on the right of the bench.
        const binMat = new THREE.MeshStandardMaterial({ color: 0x2f5d8a, roughness: 0.6 });
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
            const bin = new THREE.Mesh(Procgen.roundBox(0.16, 0.09, 0.22, 0.01), binMat);
            bin.position.set(B.x[1] - 0.15 - i * 0.18, B.top + 0.045 + j * 0.095, wall - 0.16); bin.castShadow = bin.receiveShadow = true; scene.add(bin);
        }
        // The lamp, right of the stand as seen from it, where the bench's
        // panel covers it: a post at the back, an arm forward, a shade with
        // the bulb.
        const metal = new THREE.MeshStandardMaterial({ color: 0x2c2e31, roughness: 0.45, metalness: 0.6 });
        const lampX = B.at[0] - 1.1, top = B.top + 0.75;
        const postM = new THREE.Mesh(Procgen.roundBox(0.03, 0.75, 0.03, 0.008), metal); postM.position.set(lampX, B.top + 0.375, wall - 0.1); scene.add(postM);
        const arm = new THREE.Mesh(Procgen.roundBox(0.03, 0.03, wall - 0.1 - B.at[2] + 0.05, 0.008), metal);
        arm.position.set(lampX, top, (wall - 0.1 + B.at[2]) / 2); scene.add(arm);
        const shade = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.12, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x2c2e31, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }));
        shade.position.set(lampX, top - 0.05, B.at[2]); scene.add(shade);
        const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0, emissive: I.benchLamp.color, emissiveIntensity: 4, side: THREE.DoubleSide }));
        bulb.position.set(lampX, top - 0.1, B.at[2]); scene.add(bulb);
        const lamp = new THREE.PointLight(I.benchLamp.color, I.benchLamp.intensity, I.benchLamp.distance, 2);
        lamp.position.set(lampX, top - 0.16, B.at[2]); scene.add(lamp);

        const display = new THREE.Group(); display.position.fromArray(B.at); scene.add(display);
        // The display light on the stand.
        const K = I.benchKey, key = new THREE.SpotLight(K.color, K.intensity, K.distance, K.angle, K.penumbra, 2);
        key.position.fromArray(B.at).add(tmpVec.fromArray(K.from)); key.target = display; scene.add(key);
        return { display };
    }

    // ---- targets ----
    // Target parts: boxes with small rounded edges.
    const rb = (w, h, d) => Procgen.roundBox(w, h, d, Math.min(0.012, Math.min(w, h, d) * 0.3), 0.5);
    function spring() { return { x: 0, v: 0 }; }
    function stepSpring(s, k, c, dt) { s.v += (-k * s.x - c * s.v) * dt; s.x += s.v * dt; }
    const ease = t => t * t * (3 - 2 * t);

    function buildTarget(scene, tg) {
        const root = new THREE.Group(); root.position.set(tg.x, 0, tg.z); scene.add(root);
        const zoneMats = {};
        const mk = (key, color) => (zoneMats[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.9, emissive: 0x000000 }));
        const add = (parent, geo, material, x, y, z) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
        const metal = new THREE.MeshStandardMaterial({ color: 0x34373b, roughness: 0.5, metalness: 0.5 });
        const view = { tg, root, seq: tg.hitSeq, flinch: spring(), twist: spring(), headSpring: spring(), flashT: 0, flashZone: '', update() {} };

        if (tg.kind === 'dummy') {
            add(root, rb(0.6, 0.06, 0.5), metal, 0, 0.03, 0);
            if (tg.rail) {
                const len = tg.rail[1] - tg.rail[0] + 1.2;
                const rail = add(scene, rb(len, 0.05, 0.12), metal, (tg.rail[0] + tg.rail[1]) / 2, 0.025, tg.z);
                rail.castShadow = false;
            }
            const body = new THREE.Group(); body.position.y = 0.06; root.add(body);
            const pivot = new THREE.Group(); body.add(pivot);
            const skin = mk('body', 0xc4ab7c), head = mk('head', 0xcdb487), limb = mk('limb', 0xb59c6e);
            add(pivot, rb(0.44, 0.58, 0.26), skin, 0, 1.18, 0);
            const headG = new THREE.Group(); headG.position.y = 1.47; pivot.add(headG);
            add(headG, rb(0.22, 0.26, 0.22), head, 0, 0.17, 0);
            add(headG, rb(0.1, 0.06, 0.1), limb, 0, 0.02, 0);
            add(pivot, rb(0.12, 0.58, 0.14), limb, -0.31, 1.15, 0);
            add(pivot, rb(0.12, 0.58, 0.14), limb, 0.31, 1.15, 0);
            add(pivot, rb(0.17, 0.86, 0.2), limb, -0.11, 0.45, 0);
            add(pivot, rb(0.17, 0.86, 0.2), limb, 0.11, 0.45, 0);
            // Health bar.
            const barBg = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.06), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.6, depthWrite: false }));
            barBg.position.set(0, 2.05, 0); root.add(barBg);
            const fillGeo = new THREE.PlaneGeometry(0.58, 0.045); fillGeo.translate(0.29, 0, 0);
            const barFill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: 0x6fdc6f, depthWrite: false, transparent: true }));
            barFill.position.set(-0.29, 2.05, 0.002); root.add(barFill);
            view.update = (world, dt) => {
                const c = world.cfg.targets.dummy;
                root.position.x = tg.x;
                hitReact(view, 'dummy');
                stepSpring(view.flinch, 160, 11, dt); stepSpring(view.twist, 120, 9, dt); stepSpring(view.headSpring, 260, 12, dt);
                let fall = 0;
                if (tg.state === 'falling') fall = ease(Math.min(1, tg.t / c.fallTime));
                else if (tg.state === 'down') fall = 1;
                else if (tg.state === 'rising') fall = 1 - ease(Math.min(1, tg.t / c.riseTime));
                body.rotation.x = -fall * Math.PI / 2 * (tg.state === 'falling' ? 1 + 0.08 * Math.sin(Math.min(1, tg.t / c.fallTime) * Math.PI) : 1);
                pivot.rotation.x = view.flinch.x; pivot.rotation.y = view.twist.x;
                headG.rotation.x = view.headSpring.x;
                flashZones(view, zoneMats, dt);
                const show = tg.state === 'up' && tg.hp < tg.maxHp;
                barBg.visible = barFill.visible = show;
                if (show) {
                    const f = tg.hp / tg.maxHp;
                    barFill.scale.x = Math.max(0.001, f);
                    barFill.material.color.setHex(f > 0.6 ? 0x6fdc6f : f > 0.3 ? 0xf0c040 : 0xf05040);
                }
            };
        } else if (tg.kind === 'steel' || tg.kind === 'start') {
            const y = tg.kind === 'start' ? Targets.START_Y : Targets.PLATE_Y, s = tg.size;
            const top = y + s + 0.12;
            add(root, rb(0.06, top, 0.06), metal, -s - 0.12, top / 2, -0.05);
            add(root, rb(0.06, top, 0.06), metal, s + 0.12, top / 2, -0.05);
            add(root, rb(s * 2 + 0.3, 0.05, 0.05), metal, 0, top, -0.05);
            const hang = new THREE.Group(); hang.position.y = top; root.add(hang);
            const plateMat = mk('steel', tg.kind === 'start' ? 0xc0392b : 0x9aa0a6);
            plateMat.metalness = 0.6; plateMat.roughness = 0.4;
            const plate = tg.kind === 'start' ? rb(s * 2, s * 2, 0.025) : new THREE.CylinderGeometry(s, s, 0.025, 24);
            if (tg.kind !== 'start') plate.rotateX(Math.PI / 2);
            add(hang, plate, plateMat, 0, -(top - y), 0);
            add(hang, rb(0.012, top - y - s, 0.012), metal, 0, -(top - y - s) / 2, 0);
            if (tg.kind === 'start') {
                const sign = textSprite(['开始训练', '射击红色钢板'], { w: 512, h: 200, size: 72, bg: '#c0392b', fg: '#fff', border: '#fff' });
                sign.scale.setScalar(1.1); sign.position.set(0, top + 0.45, -0.05); root.add(sign);
            }
            // A pendulum on its arm (targets.steel): a blow swings it away
            // along the bullet (rotation.x > 0 takes the plate to -z,
            // downrange) and, off its middle, twists it about the arm (the
            // side struck going back).
            const L = top - y, swing = { a: 0, w: 0 }, twist = { a: 0, w: 0 };
            view.update = (world, dt) => {
                const c = world.cfg.targets.steel;
                if (hitReact(view, 'steel')) {
                    const d = tg.lastDir, k = tg.lastBlow / c.ref, off = M.clamp((tg.lastPoint.x - tg.x) / s, -1, 1);
                    swing.w -= d.z * c.swing * k;
                    twist.w -= d.z * off * c.twist * k;
                }
                const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n, max = c.max * Math.PI / 180;
                for (let i = 0; i < n; i++) {
                    swing.w += (-9.81 / L * Math.sin(swing.a) - c.damp * swing.w) * h; swing.a += swing.w * h;
                    if (Math.abs(swing.a) > max) { swing.a = Math.sign(swing.a) * max; swing.w *= -0.3; }
                    twist.w += (-c.twistK * twist.a - c.twistDamp * twist.w) * h; twist.a += twist.w * h;
                }
                hang.rotation.x = swing.a; hang.rotation.y = twist.a;
                flashZones(view, zoneMats, dt);
            };
        } else if (tg.kind === 'popup') {
            add(root, rb(0.7, 0.14, 0.3), metal, 0, 0.07, 0);
            const arm = new THREE.Group(); arm.position.y = 0.14; root.add(arm);
            const board = mk('body', 0xd9c49c), headM = mk('head', 0xd9c49c);
            add(arm, rb(0.6, 0.9, 0.03), board, 0, 0.86, 0);
            add(arm, rb(0.26, 0.3, 0.03), headM, 0, 1.46, 0);
            add(arm, rb(0.04, 0.45, 0.03), metal, 0, 0.2, -0.02);
            const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.13, 24), new THREE.MeshBasicMaterial({ color: 0x222222 }));
            ring.position.set(0, 1.0, 0.017); arm.add(ring);
            view.update = (world, dt) => {
                const c = world.cfg.targets.popup;
                hitReact(view, 'popup');
                let down = 0;
                if (tg.state === 'falling') down = ease(Math.min(1, tg.t / c.fallTime));
                else if (tg.state === 'down') down = 1;
                else if (tg.state === 'rising') down = 1 - ease(Math.min(1, tg.t / c.riseTime));
                arm.rotation.x = -down * Math.PI / 2;
                flashZones(view, zoneMats, dt);
            };
        }
        return view;
    }

    // A new hit on the target since last frame: the struck part flashes and
    // (a dummy) flinches. Whether there was one.
    function hitReact(view, kind) {
        const tg = view.tg;
        if (tg.hitSeq === view.seq) return false;
        view.seq = tg.hitSeq;
        view.flashT = 0.12; view.flashZone = tg.lastZone === 'steel' ? 'steel' : tg.lastZone;
        const side = Math.random() < 0.5 ? -1 : 1;
        if (kind === 'dummy') {
            const k = tg.lastZone === 'head' ? 0.4 : tg.lastZone === 'body' ? 1 : 0.5;
            view.flinch.v -= 1.6 * k; view.twist.v += side * 1.4 * k;
            if (tg.lastZone === 'head') view.headSpring.v -= 4.5;
        }
        return true;
    }
    function flashZones(view, mats, dt) {
        view.flashT = Math.max(0, view.flashT - dt);
        const k = view.flashT / 0.12;
        for (const z in mats) {
            const on = z === view.flashZone || (view.flashZone === 'limb' && z === 'limb');
            mats[z].emissive.setRGB(on ? 0.9 * k : 0, on ? 0.75 * k : 0, on ? 0.55 * k : 0);
        }
    }

    return { create };
})();
