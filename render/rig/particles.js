// Particles: camera-facing quads drawn in one instanced call, moved on the
// CPU (gravity, drag, bounces off a floor, drift with the wind), each with
// its own size over its life, spin, colour, fade and tile of a shared sprite
// atlas, and optionally stretched along its velocity into a streak (sparks,
// sprays of dust). A system is either alpha-blended and lit by one light
// level (dust and smoke have no normals) or additive, burning above white
// (sparks, flashes); additive ones leave the target's alpha alone, so they
// also work in an overlay that is composited by its alpha. Both take the
// scene's fog. A system can keep its particles at least minPx pixels
// across, dimmer by as much as they were widened, so far sparks stay thin
// lines instead of flickering below a pixel. Every particle is drawn at
// least once, however short its life.
//
// Reusable: no game rules, only three.js.
//   const p = Particles.create(scene, { max, additive, gain, minPx })
//   p.spawn({ x, y, z, vx, vy, vz, life, size, size1, rot, spin, r, g, b,
//     r1, g1, b1, alpha, tile, stretch, drag, grav, floor, bounce, drift,
//     fadeIn, fadeOut, plane })
//       size → size1: metres across over its life (easing out); r, g, b →
//       r1, g1, b1: its colour over its life (a spark cooling; leave r1
//       out to keep one colour); tile: Particles.TILE.*; stretch: seconds
//       of flight drawn as a streak (0: a turning sprite); fadeIn /
//       fadeOut: shares of its life; drift: how much the wind moves it;
//       plane [nx, ny, nz, d]: a surface it keeps clear of by a third of
//       its size (a puff grows away from the wall it came off instead of
//       cutting into it)
//   p.update(dt)   p.gain = light level (alpha) or brightness (additive)
//   p.wind.set(x, y, z)   m/s
const Particles = (() => {
    const N = 4;   // atlas tiles per side
    const TILE = { PUFF: 0, WISP: 4, DOT: 6, STAR: 7, CHUNK: 8, SPLINTER: 12, STREAK: 14 };
    let atlas = null;

    function rng(seed) {
        let s = seed >>> 0;
        return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

    // The sprite atlas: 4 x 4 tiles of 128 px, white (shape in alpha, a
    // little shading in grey), each fading out before its edges so mipmaps
    // do not bleed. Puffs 0-3, wisps 4-5, a soft dot 6, a star 7, chunks
    // 8-11, splinters 12-13, a streak 14.
    function makeAtlas() {
        const T = 128, S = T * N;
        const c = document.createElement('canvas'); c.width = c.height = S;
        const g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data;
        const noise = [Procgen.fbm(T, { period: 4, octaves: 5, seed: 7 }), Procgen.fbm(T, { period: 4, periodY: 2, octaves: 5, seed: 19 })];
        const put = (tile, fn) => {
            const ox = (tile % N) * T, oy = Math.floor(tile / N) * T;
            for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
                const u = (x + 0.5) / T * 2 - 1, v = (y + 0.5) / T * 2 - 1, o = fn(u, v, x, y);
                const i = ((oy + y) * S + ox + x) * 4;
                d[i] = d[i + 1] = d[i + 2] = Math.round(Math.min(1, Math.max(0, o[0])) * 255);
                d[i + 3] = Math.round(Math.min(1, Math.max(0, o[1])) * 255);
            }
        };
        // Puffs: a soft ball thinned by noise toward its edge, a little
        // lighter on top.
        for (let k = 0; k < 4; k++) {
            const nz = noise[0], sx = k * 37, sy = k * 53, lob = rng(k + 3), ph = [lob() * 6.3, lob() * 6.3];
            put(TILE.PUFF + k, (u, v, x, y) => {
                const a = Math.atan2(v, u), r = Math.hypot(u, v) / (1 + 0.08 * Math.sin(3 * a + ph[0]) + 0.05 * Math.sin(5 * a + ph[1]));
                const n = nz[((y + sy) % T) * T + (x + sx) % T];
                const body = smooth(0.98, 0.1, r);
                return [0.84 + 0.16 * n - 0.08 * v, Math.pow(body, 1.6) * (0.3 + 0.95 * n)];
            });
        }
        // Wisps (smoke): thinner, streakier.
        for (let k = 0; k < 2; k++) {
            const nz = noise[1], sx = k * 61, sy = k * 29;
            put(TILE.WISP + k, (u, v, x, y) => {
                const r = Math.hypot(u * 1.1, v), n = nz[((y + sy) % T) * T + (x + sx) % T];
                return [0.9 + 0.1 * n, Math.pow(smooth(0.95, 0.1, r), 1.5) * smooth(0.2, 0.8, n) * 0.85];
            });
        }
        put(TILE.DOT, (u, v) => { const r = Math.hypot(u, v); return [1, Math.exp(-r * r * 9) * smooth(1, 0.8, r)]; });
        put(TILE.STAR, (u, v) => {
            const r = Math.hypot(u, v), a = Math.atan2(v, u), ray = Math.pow(Math.abs(Math.cos(a * 2)), 24) + 0.6 * Math.pow(Math.abs(Math.cos(a * 2 + 0.785)), 30);
            return [1, (Math.exp(-r * r * 14) + ray * Math.exp(-r * 3.2) * 0.8) * smooth(1, 0.85, r)];
        });
        // Chunks: rough polygons, lit from the top left.
        for (let k = 0; k < 4; k++) {
            const R = rng(100 + k), n = 6 + Math.floor(R() * 4), rad = [];
            for (let i = 0; i < n; i++) rad.push(0.45 + R() * 0.4);
            put(TILE.CHUNK + k, (u, v) => {
                const a = (Math.atan2(v, u) / (Math.PI * 2) + 1) % 1 * n, i = Math.floor(a), f = a - i;
                const edge = rad[i] * (1 - f) + rad[(i + 1) % n] * f, r = Math.hypot(u, v);
                return [0.95 - 0.35 * (u + v) * 0.5 - 0.25 * r / edge, smooth(edge, edge - 0.08, r)];
            });
        }
        // Splinters: long thin slivers along v, ragged.
        for (let k = 0; k < 2; k++) {
            const R = rng(200 + k), w = 0.1 + R() * 0.08, bend = (R() - 0.5) * 0.2;
            put(TILE.SPLINTER + k, (u, v) => {
                const t = (v + 1) / 2, half = w * Math.sin(Math.PI * Math.pow(t, 0.7)) * (0.8 + 0.2 * Math.sin(v * 23 + k)), x = u - bend * v * v;
                return [0.95 - 0.4 * (x / Math.max(half, 1e-3)) * 0.5, smooth(half, half - 0.04, Math.abs(x)) * smooth(0.95, 0.85, Math.abs(v))];
            });
        }
        // Streak (a spark drawn along its flight; the head is at v = -1): a
        // thin hot line, brightest just behind the head, dying away along
        // the tail.
        put(TILE.STREAK, (u, v) => {
            const along = smooth(-1, -0.8, v) * Math.pow(smooth(1, -0.75, v), 1.4);
            return [1, Math.exp(-(u / 0.3) * (u / 0.3)) * smooth(1, 0.9, Math.abs(u)) * along];
        });
        g.putImageData(img, 0, 0);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
        return t;
    }

    const VERT = `attribute vec4 a0; attribute vec4 a1; attribute vec4 a2; attribute vec2 a3;
        uniform float minPx, viewH;
        varying vec2 vUv; varying vec4 vC;
        #include <fog_pars_vertex>
        void main() {
            vC = a2;
            float size = a3.x, tile = a3.y;
            vec4 mvPosition = modelViewMatrix * vec4(a0.xyz, 1.0);
            vec2 c = position.xy;
            if (size <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vC.a = 0.0; vUv = vec2(0.0); return; }
            if (minPx > 0.0) {
                // Pixels per metre at its depth; widened to minPx, it dims to match.
                float ppm = projectionMatrix[1][1] * viewH * 0.5 / max(-mvPosition.z, 1e-3), px = size * ppm;
                if (px < minPx) { vC.a *= px / minPx; size = minPx / ppm; }
            }
            if (a1.w > 0.0) {
                // A streak from where it was a1.w seconds ago to where it is,
                // drawn at the head's depth.
                vec3 tail = mvPosition.xyz - (modelViewMatrix * vec4(a1.xyz, 0.0)).xyz * a1.w;
                tail *= mvPosition.z / min(tail.z, -1e-3);
                vec2 d = mvPosition.xy - tail.xy;
                float len = length(d);
                vec2 ax = len > 1e-6 ? d / len : vec2(0.0, 1.0);
                // Across is ax turned clockwise, so the quad keeps its winding
                // (turned the other way it is mirrored, faces away and is culled).
                mvPosition.xy += vec2(ax.y, -ax.x) * c.x * size + ax * (c.y * (len + size) - 0.5 * len);
            } else {
                float s = sin(a0.w), k = cos(a0.w);
                mvPosition.xy += vec2(k * c.x - s * c.y, s * c.x + k * c.y) * size;
            }
            vUv = (vec2(mod(tile, ${N}.0), ${N - 1}.0 - floor(tile / ${N}.0)) + c + 0.5) / ${N}.0;
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
        }`;
    const FRAG = `uniform sampler2D map; uniform float gain;
        varying vec2 vUv; varying vec4 vC;
        #include <fog_pars_fragment>
        void main() {
            vec4 t = texture2D(map, vUv);
            float a = t.a * vC.a;
            if (a < 0.002) discard;
            vec3 c = t.rgb * vC.rgb * gain;
            #ifdef USE_FOG
                #ifdef FOG_EXP2
                    float f = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
                #else
                    float f = smoothstep(fogNear, fogFar, vFogDepth);
                #endif
                #ifdef ADDITIVE
                    c *= 1.0 - f;
                #else
                    c = mix(c, fogColor, f);
                #endif
            #endif
            #ifdef ADDITIVE
                gl_FragColor = vec4(c * a, 0.0);
            #else
                gl_FragColor = vec4(c, a);
            #endif
        }`;

    function create(scene, opts = {}) {
        const max = opts.max || 512, additive = !!opts.additive;
        if (!atlas) atlas = makeAtlas();
        const quad = new THREE.PlaneGeometry(1, 1);
        const geo = new THREE.InstancedBufferGeometry();
        geo.index = quad.index; geo.setAttribute('position', quad.attributes.position);
        const A0 = new Float32Array(max * 4), A1 = new Float32Array(max * 4), A2 = new Float32Array(max * 4), A3 = new Float32Array(max * 2);
        const attrs = [['a0', A0, 4], ['a1', A1, 4], ['a2', A2, 4], ['a3', A3, 2]].map(([n, arr, k]) => {
            const a = new THREE.InstancedBufferAttribute(arr, k); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); return a;
        });
        geo.instanceCount = 0;
        const mat = new THREE.ShaderMaterial({
            uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: atlas }, gain: { value: opts.gain || 1 },
                minPx: { value: opts.minPx || 0 }, viewH: { value: 1080 } }]),
            vertexShader: VERT, fragmentShader: FRAG, fog: true, transparent: true, depthWrite: false,
            defines: additive ? { ADDITIVE: '' } : {}
        });
        if (additive) {
            // Colour adds; the target's alpha (an overlay's coverage) stays.
            mat.blending = THREE.CustomBlending;
            mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneFactor;
            mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
        }
        mat.uniforms.map.value = atlas;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false; mesh.renderOrder = additive ? 4 : 3; mesh.visible = false;
        // The height of what it is drawn into, for minPx.
        const vs = new THREE.Vector2();
        if (opts.minPx) mesh.onBeforeRender = r => {
            const t = r.getRenderTarget();
            mat.uniforms.viewH.value = t ? t.height : r.getDrawingBufferSize(vs).y;
        };
        scene.add(mesh);

        const ps = [];
        for (let i = 0; i < max; i++) ps.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 0, size1: 0, rot: 0, spin: 0,
            r: 1, g: 1, b: 1, r1: null, g1: 1, b1: 1, alpha: 1, tile: 0, stretch: 0, drag: 0, grav: 0, floor: 0, bounce: 0.3, drift: 0, fadeIn: 0, fadeOut: 1, plane: null });
        let next = 0, hi = 0, live = 0;
        const wind = new THREE.Vector3();
        const DEF = { vx: 0, vy: 0, vz: 0, size1: undefined, rot: 0, spin: 0, r: 1, g: 1, b: 1, r1: null, g1: 1, b1: 1, alpha: 1, tile: 0, stretch: 0, drag: 0, grav: 0,
            floor: -Infinity, bounce: 0.3, drift: 0, fadeIn: 0, fadeOut: 1, plane: null };

        function spawn(o) {
            const p = ps[next];
            if (!p.live) live++;
            Object.assign(p, DEF, o);
            if (p.size1 === undefined) p.size1 = p.size;
            p.age = 0; p.live = true;
            next = (next + 1) % max;
            if (next > hi || next === 0) hi = next === 0 ? max : Math.max(hi, next);
            return p;
        }

        function update(dt) {
            if (!live) { mesh.visible = false; return; }
            for (let i = 0; i < hi; i++) {
                const p = ps[i];
                if (!p.live) { A3[i * 2] = 0; continue; }
                // A new one lives at most half its life on its first frame, so it is seen.
                p.age += p.age > 0 ? dt : Math.min(dt, p.life * 0.5);
                if (p.age >= p.life) { p.live = false; live--; A3[i * 2] = 0; continue; }
                const k = Math.max(0, 1 - p.drag * dt);
                p.vx *= k; p.vy = p.vy * k - p.grav * dt; p.vz *= k;
                p.x += (p.vx + wind.x * p.drift) * dt; p.y += (p.vy + wind.y * p.drift) * dt; p.z += (p.vz + wind.z * p.drift) * dt;
                p.rot += p.spin * dt;
                if (p.y < p.floor) {
                    p.y = p.floor;
                    if (p.vy < 0) { p.vy *= -p.bounce; p.vx *= 0.5; p.vz *= 0.5; p.spin *= 0.5; }
                }
                const t = p.age / p.life, size = p.size + (p.size1 - p.size) * (1 - (1 - t) * (1 - t));
                if (p.plane) {
                    const P = p.plane, off = P[0] * p.x + P[1] * p.y + P[2] * p.z - P[3], want = size * 0.33;
                    if (off < want) { p.x += P[0] * (want - off); p.y += P[1] * (want - off); p.z += P[2] * (want - off); }
                }
                let a = p.alpha;
                if (p.fadeIn > 0 && t < p.fadeIn) a *= t / p.fadeIn;
                if (t > 1 - p.fadeOut) a *= (1 - t) / p.fadeOut;
                A0[i * 4] = p.x; A0[i * 4 + 1] = p.y; A0[i * 4 + 2] = p.z; A0[i * 4 + 3] = p.rot;
                A1[i * 4] = p.vx; A1[i * 4 + 1] = p.vy; A1[i * 4 + 2] = p.vz; A1[i * 4 + 3] = p.stretch;
                if (p.r1 === null) { A2[i * 4] = p.r; A2[i * 4 + 1] = p.g; A2[i * 4 + 2] = p.b; }
                else { A2[i * 4] = p.r + (p.r1 - p.r) * t; A2[i * 4 + 1] = p.g + (p.g1 - p.g) * t; A2[i * 4 + 2] = p.b + (p.b1 - p.b) * t; }
                A2[i * 4 + 3] = a;
                A3[i * 2] = size; A3[i * 2 + 1] = p.tile;
            }
            geo.instanceCount = hi;
            for (const a of attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, hi * a.itemSize); a.needsUpdate = true; }
            mesh.visible = live > 0;
        }

        return {
            spawn, update, mesh, wind,
            get gain() { return mat.uniforms.gain.value; }, set gain(v) { mat.uniforms.gain.value = v; },
            get live() { return live; }
        };
    }
    return { create, TILE };
})();
