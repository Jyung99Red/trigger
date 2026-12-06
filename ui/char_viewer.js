// The character viewer (characters.html): both sides' soldiers on a pad
// under the range's sky, turned with the mouse, posed from presets, the
// hands bent by sliders as three parts, and a walk in place to see the
// skinning move.
//   drag: orbit; right-drag or shift-drag: pan; wheel: zoom.
// Debug: CharViewer.debug { chars, pose(name), grip(g), frame(view), cam (where
// the camera eases to), snap() (go there now), camera }.
const CharViewer = (() => {
    const cfg = gameConfig, G = cfg.graphics, D = Math.PI / 180;
    let renderer, scene, camera, post, sky, chars = {}, who = 'both', animOn = false, t = 0, last = 0, buildMs = 0, workers = 0;
    const cam = { yaw: 0.35, pitch: 0.12, dist: 3.4, target: new THREE.Vector3(0, 1.0, 0) }, aim = { ...cam, target: cam.target.clone() };
    const hand = { curl: 0, thumb: 0, thumbIn: 0, spread: 0 };
    let poseName = 'rest', helpers = [];
    const $ = id => document.getElementById(id);

    // Poses in degrees per bone (see Humanoid: x flexes, y twists, z swings
    // toward the thumb / raises the arm); a hand grip each.
    const POSES = {
        rest: { name: 'A 姿势', bones: {}, grip: { curl: 0, thumb: 0, thumbIn: 0, spread: 0 } },
        stand: { name: '自然站立', bones: { LeftArm: [4, 0, -36], RightArm: [4, 0, -36], LeftForeArm: [14, 0, 0], RightForeArm: [14, 0, 0], LeftHand: [6, 0, 0], RightHand: [6, 0, 0], Neck: [-4] },
            grip: { curl: 0.28, thumb: 0.2, thumbIn: 0.25, spread: 0.1 } },
        ready: { name: '持枪预备', bones: {
            Spine1: [6, 0, 0], Spine2: [4, -10, 0], Neck: [6, 10, 0], Head: [4, 0, 0],
            RightArm: [42, 20, -14], RightForeArm: [104, -50, 0], RightHand: [8, 0, -18],
            LeftArm: [64, -30, -34], LeftForeArm: [38, 60, 0], LeftHand: [-10, 0, 10],
            LeftUpLeg: [10, 0, 0], LeftLeg: [12, 0, 0], RightUpLeg: [-4, 0, 0], RightLeg: [6, 0, 0], LeftFoot: [-6, 0, 0] },
            grip: { curl: 0.7, thumb: 0.5, thumbIn: 0.55, spread: 0 } },
        walk: { name: '迈步', bones: {
            LeftUpLeg: [28, 0, 0], LeftLeg: [12, 0, 0], LeftFoot: [8, 0, 0], RightUpLeg: [-16, 0, 0], RightLeg: [26, 0, 0], RightFoot: [-14, 0, 0],
            LeftArm: [-18, 0, -34], RightArm: [24, 0, -36], LeftForeArm: [12, 0, 0], RightForeArm: [34, 0, 0], Spine1: [3, 6, 0], Neck: [-3, -5, 0] },
            grip: { curl: 0.3, thumb: 0.2, thumbIn: 0.2, spread: 0 } },
        reach: { name: '举手', bones: { RightArm: [20, 0, 110], RightForeArm: [30, 0, 0], RightHand: [-10, 0, 0], LeftArm: [4, 0, -36], LeftForeArm: [14, 0, 0], Head: [-6, -10, 0] },
            grip: { curl: 0.05, thumb: 0, thumbIn: 0.1, spread: 0.6 } }
    };
    const HANDS = {
        open: { name: '张开', g: { curl: 0, thumb: 0, thumbIn: 0, spread: 0.8 } },
        relax: { name: '放松', g: { curl: 0.3, thumb: 0.2, thumbIn: 0.25, spread: 0.1 } },
        grip: { name: '握持', g: { curl: 0.7, thumb: 0.5, thumbIn: 0.55, spread: 0 } },
        fist: { name: '握拳', g: { curl: 1, thumb: 0.8, thumbIn: 0.85, spread: 0 } },
        point: { name: '指向', g: { curl: [0, 1, 1, 1], thumb: 0.7, thumbIn: 0.8, spread: 0 } }
    };
    const VIEWS = {
        full: { name: '全身', target: [0, 1.0, 0], dist: 3.4 },
        upper: { name: '上身', target: [0, 1.35, 0], dist: 1.6 },
        head: { name: '头部', target: [0, 1.66, 0.02], dist: 0.62 },
        hand: { name: '手', target: null, dist: 0.42 }
    };

    async function start() {
        const canvas = $('view');
        renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
        renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = G.exposure;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(G.fog.color, G.fog.density);
        camera = new THREE.PerspectiveCamera(32, 1, 0.02, 1500);
        sky = Sky.create({ ...G.sky, sunDir: G.sun.dir, sun: G.sun.color });
        scene.add(sky.mesh);
        scene.environment = sky.envMap(renderer); scene.environmentIntensity = G.env;
        scene.add(new THREE.HemisphereLight(G.hemi.sky, G.hemi.ground, G.hemi.intensity));
        const sun = new THREE.DirectionalLight(G.sun.color, G.sun.intensity);
        sun.position.fromArray(G.sun.dir).multiplyScalar(6); sun.castShadow = true;
        const sc = sun.shadow.camera; sc.left = sc.bottom = -2.2; sc.right = sc.top = 2.2; sc.near = 0.5; sc.far = 14;
        sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.012; sun.shadow.radius = 2;
        scene.add(sun, sun.target);
        const W = Materials.world();
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), W.pad);
        Procgen.scaleUv(pad.geometry, 40 / W.tile.pad, 40 / W.tile.pad);
        pad.receiveShadow = true; scene.add(pad);
        post = Post.create(renderer, { grade: { ...G.grade, vignette: 0.15, grain: 0.01 } });
        post.configure({ scale: 1, samples: 4, ao: { ...G.ao, radius: 0.18, intensity: 2.2, fade: 30, samples: 12, half: false }, bloom: G.bloom });
        window.addEventListener('resize', resize); resize();
        ui();
        controls(canvas);

        // Build both sides, their layers in workers (as the page loaded them).
        const busy = $('busy');
        busy.textContent = '正在生成人物模型…';
        const src = f => (document.querySelector(`script[src^="${f}"]`) || {}).src || f;
        const pool = Humanoid.pool(['render/rig/sdf.js', 'render/rig/humanoid.js', 'render/characters.js'].map(src));
        const t0 = performance.now();
        await Promise.all([['west', -0.82], ['east', 0.82]].map(async ([side, x]) => {
            const c = await Characters.make(side, { pool });
            c.root.position.x = x;
            c.home = x;
            scene.add(c.root);
            chars[side] = c;
        }));
        buildMs = performance.now() - t0;
        if (pool) { workers = pool.size; pool.close(); }
        busy.remove();
        stats();
        setPose('rest');
        post.compile(scene, camera);
        requestAnimationFrame(frame);
    }

    function resize() {
        const w = window.innerWidth, h = window.innerHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        const v = new THREE.Vector2(); renderer.getDrawingBufferSize(v);
        post.setSize(v.x, v.y);
    }

    // ---- posing ----
    function setPose(name) {
        poseName = name;
        const P = POSES[name];
        Object.assign(hand, { ...P.grip, curl: typeof P.grip.curl === 'number' ? P.grip.curl : 0 });
        applyPose();
        syncSliders();
        for (const b of $('poses').children) b.classList.toggle('on', b.dataset.k === name);
    }
    function applyPose(extra) {
        for (const c of Object.values(chars)) {
            c.rig.pose({ ...POSES[poseName].bones, ...(extra || {}) });
            for (const s of ['L', 'R']) c.rig.grip(s, hand);
        }
    }
    function syncSliders() {
        for (const k of ['curl', 'thumb', 'thumbIn', 'spread']) {
            const el = $(k), v = Array.isArray(hand[k]) ? 0 : hand[k];
            el.value = v; el.nextElementSibling.textContent = v.toFixed(2);
        }
    }
    // Walk in place: legs and arms swing in turn, the spine counters, the
    // hands open and close.
    function animate(t) {
        const s = Math.sin(t * 5.2), c = Math.cos(t * 5.2), k = 26;
        const P = {
            LeftUpLeg: [s * k, 0, 0], RightUpLeg: [-s * k, 0, 0],
            LeftLeg: [Math.max(0, -c) * 48 + 6, 0, 0], RightLeg: [Math.max(0, c) * 48 + 6, 0, 0],
            LeftFoot: [-s * 10, 0, 0], RightFoot: [s * 10, 0, 0],
            LeftArm: [-s * 24, 0, -38], RightArm: [s * 24, 0, -38], LeftForeArm: [20 + Math.max(0, -s) * 25, 0, 0], RightForeArm: [20 + Math.max(0, s) * 25, 0, 0],
            Spine: [2, s * 4, 0], Spine1: [2, s * 4, 0], Spine2: [Math.sin(t * 1.3) * 2, s * 3, 0], Neck: [-2, -s * 6, 0], Head: [Math.sin(t * 0.7) * 6, Math.sin(t * 0.45) * 30, 0]
        };
        const g = 0.5 - 0.5 * Math.cos(t * 1.6);
        for (const ch of Object.values(chars)) {
            ch.rig.pose(P);
            ch.rig.bones.Hips.position.y = ch.rig.bones.Hips.userData.restPos.y - Math.abs(c) * 0.018 + 0.005;
            for (const sd of ['L', 'R']) ch.rig.grip(sd, { curl: g, thumb: g * 0.8, thumbIn: g * 0.8, spread: (1 - g) * 0.6 });
        }
    }

    // ---- view ----
    function frameView(k) {
        const V = VIEWS[k];
        let x = who === 'both' ? 0 : chars[who] ? 0 : 0;
        if (V.target) aim.target.set(V.target[0] + x, V.target[1], V.target[2]);
        else {
            // The left hand of the one shown (or the west's).
            const c = chars[who === 'both' ? 'west' : who], p = new THREE.Vector3();
            c.root.updateMatrixWorld(true);
            c.rig.bones.LeftHandMiddle1.getWorldPosition(p);
            aim.target.copy(p);
        }
        aim.dist = who === 'both' && k === 'full' ? 4.6 : V.dist;
    }
    function layout() {
        for (const [side, c] of Object.entries(chars)) {
            c.root.visible = who === 'both' || who === side;
            c.root.position.x = who === 'both' ? c.home : 0;
        }
    }
    function controls(canvas) {
        let drag = null;
        canvas.addEventListener('contextmenu', e => e.preventDefault());
        canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; canvas.setPointerCapture(e.pointerId); });
        canvas.addEventListener('pointerup', () => { drag = null; });
        canvas.addEventListener('pointermove', e => {
            if (!drag) return;
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
            if (drag.pan) {
                const r = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), u = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
                const k = aim.dist * 0.0012;
                aim.target.addScaledVector(r, -dx * k).addScaledVector(u, dy * k);
            } else {
                aim.yaw -= dx * 0.006; aim.pitch = Math.max(-0.6, Math.min(1.3, aim.pitch + dy * 0.005));
            }
        });
        canvas.addEventListener('wheel', e => { e.preventDefault(); aim.dist = Math.max(0.18, Math.min(12, aim.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
    }
    function updateCamera(dt) {
        const k = 1 - Math.exp(-dt * 10);
        cam.yaw += (aim.yaw - cam.yaw) * k; cam.pitch += (aim.pitch - cam.pitch) * k; cam.dist += (aim.dist - cam.dist) * k;
        cam.target.lerp(aim.target, k);
        const cp = Math.cos(cam.pitch);
        camera.position.set(cam.target.x + Math.sin(cam.yaw) * cp * cam.dist, cam.target.y + Math.sin(cam.pitch) * cam.dist, cam.target.z + Math.cos(cam.yaw) * cp * cam.dist);
        camera.lookAt(cam.target);
        camera.near = Math.max(0.01, cam.dist * 0.05); camera.updateProjectionMatrix();
    }

    // ---- panel ----
    function ui() {
        for (const b of $('who').children) b.onclick = () => {
            who = b.dataset.who;
            for (const x of $('who').children) x.classList.toggle('on', x === b);
            layout(); frameView('full');
        };
        for (const [k, P] of Object.entries(POSES)) {
            const b = document.createElement('button'); b.textContent = P.name; b.dataset.k = k; b.onclick = () => setPose(k); $('poses').appendChild(b);
        }
        for (const [k, H] of Object.entries(HANDS)) {
            const b = document.createElement('button'); b.textContent = H.name; b.onclick = () => { Object.assign(hand, H.g); applyPose(); syncSliders(); }; $('hands').appendChild(b);
        }
        for (const [k, V] of Object.entries(VIEWS)) {
            const b = document.createElement('button'); b.textContent = V.name; b.onclick = () => frameView(k); $('views').appendChild(b);
        }
        for (const k of ['curl', 'thumb', 'thumbIn', 'spread']) $(k).oninput = e => {
            hand[k] = +e.target.value; e.target.nextElementSibling.textContent = hand[k].toFixed(2); if (!animOn) applyPose();
        };
        $('anim').onchange = e => { animOn = e.target.checked; if (!animOn) { for (const c of Object.values(chars)) c.rig.reset(); applyPose(); } };
        $('parts').onchange = e => showParts(e.target.checked);
        $('bones').onchange = e => showBones(e.target.checked);
        $('wire').onchange = e => { for (const c of Object.values(chars)) c.root.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) m.wireframe = e.target.checked; }); };
        syncSliders();
    }
    const partMats = { palm: new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.6 }), fingers: new THREE.MeshStandardMaterial({ color: 0x4fa3d9, roughness: 0.6 }),
        thumb: new THREE.MeshStandardMaterial({ color: 0xd95f4f, roughness: 0.6 }) };
    function showParts(on) {
        $('legend').hidden = !on;
        for (const c of Object.values(chars)) for (const s of ['L', 'R']) for (const [part, mesh] of Object.entries(c.rig.meshes['hand_' + s])) {
            if (!mesh.userData.mat) mesh.userData.mat = mesh.material;
            mesh.material = on ? partMats[part.split('_')[0]] : mesh.userData.mat;
        }
    }
    function showBones(on) {
        for (const h of helpers) scene.remove(h);
        helpers = [];
        if (!on) return;
        for (const c of Object.values(chars)) {
            const h = new THREE.SkeletonHelper(c.root); h.material.depthTest = false; h.material.transparent = true; h.renderOrder = 10;
            scene.add(h); helpers.push(h);
        }
    }
    function stats() {
        const lines = [];
        for (const [side, label] of [['west', '西方特种部队'], ['east', '俄式部队']]) {
            const c = chars[side], s = c.stats;
            lines.push(`${label}：${(s.verts / 1000).toFixed(0)}k 顶点，${(s.tris / 1000).toFixed(0)}k 三角形`);
        }
        lines.push(`两个人物共 ${(buildMs / 1000).toFixed(1)} 秒生成` + (workers ? `（${workers} 个后台线程并行）` : ''));
        const c = chars.west;
        lines.push(`骨骼 ${c.rig.list.length} 根（Mixamo 命名）；每只手：手掌、四指、拇指三个网格`);
        $('stats').textContent = lines.join('\n');
    }

    function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
        if (animOn) { t += dt; animate(t); }
        updateCamera(dt);
        sky.update(dt, camera);
        post.render(scene, camera, null, null);
        requestAnimationFrame(frame);
    }

    return { start, get debug() { return { chars, pose: setPose, grip: g => { Object.assign(hand, g); applyPose(); syncSliders(); }, frame: frameView, cam: aim, camera,
        snap: () => { Object.assign(cam, { yaw: aim.yaw, pitch: aim.pitch, dist: aim.dist }); cam.target.copy(aim.target); updateCamera(0); } }; } };
})();
