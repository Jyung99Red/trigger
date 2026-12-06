// A muzzle flash for a first-person view model: a star seen end on (petals
// cut by a flash hider's slots, or a ragged ball), a flame along the bore
// turned to face the camera, jets out of side ports (a brake, a
// compensator), a soft glow round it, burning grains of powder, and a light
// on the hands and gun. Every shot draws a new one: another of a few
// shapes, turned, sized and timed a little differently. It cools from
// white through yellow to orange as it fades, and always shows for at
// least one frame however slow the frame rate.
//
// The shapes are grey intensity textures drawn once on canvases; colour
// comes from a heat ramp (core / color / tip) over that intensity. It adds
// light without touching the target's alpha, so it composites over the
// world like the rest of an overlay.
//
// Reusable: no game rules, only three.js (and Particles for the grains).
//   const f = MuzzleFlash.create(scene, opts)
//     opts: time (s), hdr (the flame's brightness above white), coreHdr
//       (the core's, x the flame's), core / color / tip (hex colours), adsScale (size aiming, share), glow (its brightness),
//       light { color, vm (intensity), vmRange (m), time (s) },
//       sparks { speed [min, max] m/s, life [min, max] s, size m, stretch s, spread }
//   f.fire(look, ads)   look: { size, length, width (m), petals, jets
//     [[x, y, z, length], ...] (muzzle space: -z forward), light (share),
//     sparks (how many) }; ads 0..1
//   f.update(dt, muzzle, camera, vel)   muzzle: an Object3D whose -z is the
//     bore; camera: the view model's; vel: how fast the gun moves (m/s,
//     world), given to the grains
//   f.glowBoost   the glow's brightness x this (more when there is no bloom)
//   f.light   its PointLight
const MuzzleFlash = (() => {
    function rng(seed) {
        let s = seed >>> 0;
        return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    function canvas(w, h) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter';
        return { c, g };
    }
    function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; }
    // A soft ellipse of brightness a at (x, y), radii rx, ry.
    function blob(g, x, y, rx, ry, a, rot = 0) {
        g.save(); g.translate(x, y); g.rotate(rot); g.scale(1, ry / rx);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
        gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.45, `rgba(255,255,255,${a * 0.55})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill(); g.restore();
    }

    // The star seen end on: `petals` tapered petals evenly round it (0: a
    // ragged ball of short uneven ones), a hot core, a few bright grains.
    function starTex(petals, seed) {
        const S = 256, C = S / 2, { c, g } = canvas(S, S), R = rng(seed);
        // A petal: a tapered blade from the centre out, bright most of its length.
        const petal = (a, len, w, k) => {
            g.save(); g.translate(C, C); g.rotate(a);
            const gr = g.createLinearGradient(0, 0, len, 0);
            gr.addColorStop(0, `rgba(255,255,255,${k})`); gr.addColorStop(0.55, `rgba(255,255,255,${k * 0.7})`);
            gr.addColorStop(0.85, `rgba(255,255,255,${k * 0.3})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = gr; g.beginPath(); g.moveTo(0, -w * 0.5);
            g.quadraticCurveTo(len * 0.45, -w * (0.7 + 0.4 * R()), len, (R() - 0.5) * w * 0.25);
            g.quadraticCurveTo(len * 0.45, w * (0.7 + 0.4 * R()), 0, w * 0.5); g.closePath(); g.fill();
            g.restore();
        };
        const n = petals > 0 ? petals : 11 + Math.floor(R() * 5), a0 = R() * Math.PI * 2;
        for (let k = 0; k < n; k++) {
            const a = a0 + (k + (R() - 0.5) * (petals > 0 ? 0.15 : 0.7)) / n * Math.PI * 2;
            const len = C * 0.97 * (petals > 0 ? 0.75 + 0.25 * R() : 0.45 + 0.55 * R()), kk = petals > 0 ? 0.7 : 0.45 + 0.3 * R();
            petal(a, len, len * (petals > 0 ? 0.15 : 0.17) * (0.75 + 0.5 * R()), kk);
            // Thin licks of flame off each side feather its edge.
            for (const sd of [-1, 1]) petal(a + sd * (0.08 + 0.1 * R()), len * (0.55 + 0.35 * R()), len * 0.06, kk * 0.55);
        }
        // Short wide lobes fill out the body between the petals.
        for (let k = 0; k < 7; k++) { const len = C * (0.3 + 0.2 * R()); petal(R() * Math.PI * 2, len, len * 0.7, 0.35); }
        blob(g, C, C, C * 0.32, C * 0.32, 0.9);
        blob(g, C, C, C * 0.12, C * 0.12, 1);
        for (let k = 0; k < 12; k++) {
            const a = R() * Math.PI * 2, r = C * (0.25 + 0.55 * R());
            blob(g, C + Math.cos(a) * r, C + Math.sin(a) * r, 3 + R() * 4, 3 + R() * 4, 0.5 + R() * 0.4);
        }
        return tex(c);
    }
    // The flame from the side, base at the bottom: a narrow bright jet out
    // of the muzzle swelling into a ragged bulb, tapering to the tip.
    function tongueTex(seed) {
        const W = 128, H = 256, { c, g } = canvas(W, H), R = rng(seed), base = H - 4, L = H - 12;
        const width = t => Math.sin(Math.PI * Math.pow(Math.min(1, t), 0.65)) * (1 - 0.35 * t);
        for (let k = 0; k < 16; k++) {
            const t = 0.04 + R() * 0.9, rx = W * 0.5 * Math.max(0.12, width(t)) * (0.55 + 0.45 * R());
            blob(g, W / 2 + (R() - 0.5) * W * 0.22 * t, base - t * L, rx, rx * (1.3 + R()), 0.32 * (1 - 0.55 * t), (R() - 0.5) * 0.6);
        }
        blob(g, W / 2, base - 0.1 * L, W * 0.13, L * 0.13, 0.85);
        blob(g, W / 2, base - 0.03 * L, W * 0.08, L * 0.05, 1);
        return tex(c);
    }
    function glowTex() {
        const S = 128, { c, g } = canvas(S, S);
        const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
        for (let i = 0; i <= 8; i++) { const r = i / 8; gr.addColorStop(r, `rgba(255,255,255,${Math.exp(-r * r * 5) * (1 - r)})`); }
        g.fillStyle = gr; g.fillRect(0, 0, S, S);
        return tex(c);
    }

    const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    // Brightness falls off faster than the drawn intensity, so the shape
    // keeps its edges; the core burns coreHdr times the flame.
    const FRAG = `uniform sampler2D map; uniform vec3 cCore; uniform vec3 cMid; uniform vec3 cTip; uniform float k; uniform float heat; uniform float coreHdr;
        varying vec2 vUv;
        void main() {
            float i = texture2D(map, vUv).r;
            if (i < 0.004) discard;
            float h = i * heat;
            vec3 c = mix(cTip, cMid, smoothstep(0.04, 0.4, h));
            c = mix(c, cCore * coreHdr, smoothstep(0.75, 1.0, h));
            gl_FragColor = vec4(c * pow(i, 1.25) * k, 0.0);
        }`;

    function create(scene, opts = {}) {
        const o = { time: 0.05, hdr: 3, coreHdr: 2.5, core: 0xfff6dc, color: 0xffb050, tip: 0xff5a14, adsScale: 0.6, glow: 0.35, ...opts };
        const L = { color: 0xffb060, vm: 4, vmRange: 1.6, time: 0.06, ...o.light };
        const SP = { speed: [14, 34], life: [0.04, 0.12], size: 0.005, stretch: 0.01, spread: 0.12, ...o.sparks };
        const R = Math.random;
        const stars = {};
        const starOf = petals => stars[petals] || (stars[petals] = [1, 2, 3].map(s => starTex(petals, s * 97 + petals * 13)));
        const tongues = [1, 2, 3, 4].map(s => tongueTex(s * 31 + 5)), glow = glowTex();

        function material(map) {
            const m = new THREE.ShaderMaterial({
                uniforms: { map: { value: map }, cCore: { value: new THREE.Color(o.core) }, cMid: { value: new THREE.Color(o.color) },
                    cTip: { value: new THREE.Color(o.tip) }, k: { value: 0 }, heat: { value: 1 }, coreHdr: { value: o.coreHdr } },
                vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
                blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
                blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
            });
            return m;
        }
        const plane = new THREE.PlaneGeometry(1, 1), strip = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
        const mk = (geo, map, order) => { const m = new THREE.Mesh(geo, material(map)); m.visible = false; m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
        const glowM = mk(plane, glow, 5), star = mk(plane, starOf(0)[0], 7);
        const tongue = [mk(strip, tongues[0], 6), mk(strip, tongues[1], 6)], jets = [0, 1, 2, 3].map(i => mk(strip, tongues[i], 6));
        const light = new THREE.PointLight(L.color, 0, L.vmRange, 2); scene.add(light);
        const grains = Particles.create(scene, { max: 96, additive: true, gain: o.hdr * o.coreHdr * 0.5 });

        // The shot being drawn: its look, age and the draws that make it differ.
        const shot = { look: null, age: 0, life: 1, fresh: false, ads: 0, bright: 1, size: 1, len: [1, 1], wid: [1, 1], rot: 0, tilt: new THREE.Vector3(),
            jetLen: [1, 1, 1, 1], grains: 0 };
        let lightAge = 1e9, lightK = 0, lightFresh = false;
        const P = new THREE.Vector3(), Q = new THREE.Quaternion(), A = new THREE.Vector3(), D = new THREE.Vector3(), Wv = new THREE.Vector3();
        const Nv = new THREE.Vector3(), toCam = new THREE.Vector3(), m4 = new THREE.Matrix4(), qz = new THREE.Quaternion(), Zax = new THREE.Vector3(0, 0, 1);
        const api = { glowBoost: 1, light };

        function fire(look = {}, ads = 0) {
            const lk = { size: 0.2, length: 0.25, width: 0.08, petals: 0, jets: [], light: 1, sparks: 0, ...look };
            const s = shot;
            s.look = lk; s.age = 0; s.fresh = true; s.ads = ads;
            s.life = o.time * (0.85 + R() * 0.35);
            s.bright = 0.85 + R() * 0.3; s.size = 0.82 + R() * 0.36; s.rot = R() * Math.PI * 2;
            s.len = [0.75 + R() * 0.5, 0.45 + R() * 0.35]; s.wid = [0.85 + R() * 0.3, 0.6 + R() * 0.3];
            s.tilt.set((R() - 0.5) * 0.16, (R() - 0.5) * 0.16, 0);
            for (let i = 0; i < 4; i++) s.jetLen[i] = 0.7 + R() * 0.6;
            const stars = starOf(lk.petals);
            star.material.uniforms.map.value = stars[Math.floor(R() * stars.length)];
            tongue[0].material.uniforms.map.value = tongues[Math.floor(R() * 4)];
            tongue[1].material.uniforms.map.value = tongues[Math.floor(R() * 4)];
            s.grains = Math.round(lk.sparks * (0.6 + R() * 0.8));
            lightK = L.vm * lk.light * (0.85 + R() * 0.3); lightAge = 0; lightFresh = true;
        }

        // A strip from `origin` along unit `axis`, turned about it to face the camera.
        function along(m, origin, axis, len, width, cam) {
            toCam.subVectors(cam, origin);
            Wv.crossVectors(axis, toCam);
            if (Wv.lengthSq() < 1e-10) Wv.set(1, 0, 0).cross(axis);
            Wv.normalize(); Nv.crossVectors(Wv, axis);
            m.quaternion.setFromRotationMatrix(m4.makeBasis(Wv, axis, Nv));
            m.position.copy(origin); m.scale.set(width, len, 1);
            m.visible = len > 1e-4;
        }

        function hide() { glowM.visible = star.visible = false; for (const m of tongue) m.visible = false; for (const m of jets) m.visible = false; }

        function update(dt, muzzle, camera, vel) {
            if (lightFresh) lightFresh = false; else lightAge += dt;
            light.intensity = lightAge < L.time ? lightK * (1 - lightAge / L.time) : 0;
            const s = shot;
            if (!muzzle || !s.look) { hide(); grains.update(dt); return; }
            if (s.fresh) s.fresh = false; else s.age += dt;
            muzzle.getWorldPosition(P); muzzle.getWorldQuaternion(Q);
            A.set(0, 0, -1).applyQuaternion(Q);
            light.position.copy(P);
            // Grains of powder, burning, thrown out with the gas.
            for (; s.grains > 0; s.grains--) {
                D.set((R() - 0.5) * 2, (R() - 0.5) * 2, 0).multiplyScalar(SP.spread).applyQuaternion(Q).add(A).normalize();
                const v = SP.speed[0] + R() * (SP.speed[1] - SP.speed[0]);
                grains.spawn({ x: P.x, y: P.y, z: P.z, vx: D.x * v + (vel ? vel.x : 0), vy: D.y * v + (vel ? vel.y : 0), vz: D.z * v + (vel ? vel.z : 0),
                    life: SP.life[0] + R() * (SP.life[1] - SP.life[0]), size: SP.size * (0.7 + R() * 0.6), stretch: SP.stretch, drag: 4, grav: 2,
                    r: 1, g: 0.6 + R() * 0.25, b: 0.22, tile: Particles.TILE.DOT, fadeOut: 0.6 });
            }
            grains.update(dt);
            const t = s.age / s.life;
            if (t >= 1) { hide(); return; }
            const lk = s.look, fade = Math.pow(1 - t, 1.3), k = o.hdr * s.bright * fade, heat = 1 - 0.45 * t;
            const shrink = 1 + (o.adsScale - 1) * s.ads, cam = camera.position;
            const set = (m, kk) => { m.material.uniforms.k.value = kk; m.material.uniforms.heat.value = heat; };
            // End on: the star, its centre out ahead of the muzzle where the
            // gas burns, and the glow.
            const sz = lk.size * s.size * shrink * (0.85 + 0.35 * t);
            star.position.copy(P).addScaledVector(A, lk.size * 0.35);
            star.quaternion.copy(camera.quaternion).multiply(qz.setFromAxisAngle(Zax, s.rot));
            star.scale.set(sz, sz, 1); star.visible = true; set(star, k);
            glowM.position.copy(star.position); glowM.quaternion.copy(camera.quaternion);
            glowM.scale.setScalar(sz * 3.2); glowM.visible = true; set(glowM, o.glow * api.glowBoost * o.hdr * s.bright * fade * fade);
            // Along the bore: the flame, and a smaller one a little askew.
            const grow = 0.8 + 0.4 * t;
            along(tongue[0], P, A, lk.length * s.len[0] * shrink * grow, lk.width * s.wid[0] * shrink, cam); set(tongue[0], k * 0.9);
            D.copy(s.tilt).applyQuaternion(Q).add(A).normalize();
            along(tongue[1], P, D, lk.length * s.len[1] * shrink * grow, lk.width * s.wid[1] * shrink, cam); set(tongue[1], k * 0.7);
            // Out of the side ports.
            const J = lk.jets || [];
            for (let i = 0; i < jets.length; i++) {
                const j = J[i];
                if (!j) { jets[i].visible = false; continue; }
                D.set(j[0], j[1], j[2]).applyQuaternion(Q).normalize();
                along(jets[i], P, D, j[3] * s.jetLen[i] * shrink * grow, lk.width * 0.75 * shrink, cam); set(jets[i], k * 0.8);
            }
        }

        api.fire = fire; api.update = update;
        return api;
    }
    return { create };
})();
