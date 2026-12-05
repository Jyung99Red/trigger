// Bullet effects in the world: impact puffs, chips and sparks (one point
// cloud each, updated on the CPU), bullet holes, and tracers.
const Fx = (() => {
    const MAT_FX = {
        concrete: { dust: 0xb8b3a8, chip: 0x8c8880, sparks: 2, hole: true },
        dirt: { dust: 0x8a7354, chip: 0x5e4a32, sparks: 0, hole: true, column: true },
        wood: { dust: 0xc2a173, chip: 0x8a6a44, sparks: 0, hole: true },
        steel: { dust: 0xdddddd, chip: 0x999999, sparks: 14, hole: false },
        start: { dust: 0xdddddd, chip: 0x999999, sparks: 14, hole: false },
        dummy: { dust: 0xd8c49a, chip: 0xb59c6e, sparks: 0, hole: false },
        popup: { dust: 0xe2d2ae, chip: 0xa88f63, sparks: 0, hole: false }
    };

    // gain: colour multiplier (above 1 for sparks, which should glow).
    function cloud(scene, n, additive, gain = 1) {
        const geo = new THREE.BufferGeometry();
        const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
        geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
        const mat = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
            uniforms: { scale: { value: 600 }, gain: { value: gain } },
            vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale;
                void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
            fragmentShader: `varying vec3 vC; varying float vA; uniform float gain;
                void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard; gl_FragColor = vec4(vC * gain, vA * (1.0 - r * 3.2)); }`
        });
        const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 1; scene.add(pts);
        const parts = [];
        for (let i = 0; i < n; i++) parts.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0, s1: 0, a0: 1, g: 0, drag: 0, r: 1, gc: 1, b: 1 });
        let next = 0;
        return {
            mat,
            spawn(o) { const p = parts[next]; next = (next + 1) % n; Object.assign(p, o); p.life = p.max; },
            update(dt) {
                for (let i = 0; i < n; i++) {
                    const p = parts[i];
                    if (p.life <= 0) { alpha[i] = 0; size[i] = 0; continue; }
                    p.life -= dt;
                    const k = Math.max(0, 1 - p.drag * dt);
                    p.vx *= k; p.vy = p.vy * k - p.g * dt; p.vz *= k;
                    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
                    if (p.y < 0.01 && p.vy < 0) { p.y = 0.01; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; }
                    const t = 1 - Math.max(0, p.life) / p.max;
                    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
                    col[i * 3] = p.r; col[i * 3 + 1] = p.gc; col[i * 3 + 2] = p.b;
                    size[i] = p.s0 + (p.s1 - p.s0) * t;
                    alpha[i] = p.a0 * (1 - t) * (p.life > 0 ? 1 : 0);
                }
                geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
                geo.attributes.size.needsUpdate = true; geo.attributes.alpha.needsUpdate = true;
            }
        };
    }

    // opts.sparkHdr / tracerHdr: how far above white sparks and tracers burn.
    function create(scene, opts = {}) {
        const dust = cloud(scene, 700, false), sparks = cloud(scene, 300, true, opts.sparkHdr || 1);
        const tmpC = new THREE.Color();

        // Bullet holes.
        const holeTex = (() => {
            const c = document.createElement('canvas'); c.width = c.height = 64;
            const g = c.getContext('2d');
            const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            gr.addColorStop(0, 'rgba(10,10,10,1)'); gr.addColorStop(0.28, 'rgba(25,22,20,0.95)'); gr.addColorStop(0.45, 'rgba(60,55,50,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
            const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
        })();
        const holeMat = new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
        const holeGeo = new THREE.PlaneGeometry(1, 1);
        const holes = [];
        // Holes draw after the dust (which writes no depth), so a fresh hole is
        // sharp at once instead of showing through a fading puff.
        for (let i = 0; i < 300; i++) { const m = new THREE.Mesh(holeGeo, holeMat); m.visible = false; m.renderOrder = 2; scene.add(m); holes.push(m); }
        let holeIdx = 0;

        // Tracers: a bright streak flying from the muzzle to the hit.
        // Unit box from the head (z = 0) back along +z, turned so -z is the flight.
        const tracerGeo = new THREE.BoxGeometry(1, 1, 1); tracerGeo.translate(0, 0, 0.5);
        const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
        tracerMat.color.multiplyScalar(opts.tracerHdr || 1);
        const tracers = [];
        for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(tracerGeo, tracerMat); m.visible = false; scene.add(m); tracers.push({ m, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0, d: 0 }); }
        let tracerIdx = 0;
        const v = new THREE.Vector3(), n = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);

        function rgb(hex, j) { tmpC.setHex(hex); const k = 1 + (Math.random() * 2 - 1) * j; return { r: tmpC.r * k, gc: tmpC.g * k, b: tmpC.b * k }; }

        // e: an 'impact' event from the simulation.
        function impact(e, from) {
            const spec = MAT_FX[e.mat] || MAT_FX.concrete, p = e.point, nm = e.normal;
            // Bounce back toward the shooter a little, off the surface.
            const back = v.set(from.x - p.x, from.y - p.y, from.z - p.z).normalize();
            const nx = nm.x * 0.7 + back.x * 0.3, ny = nm.y * 0.7 + back.y * 0.3, nz = nm.z * 0.7 + back.z * 0.3;
            const far = Math.min(3, 1 + e.dist / 60);
            const puffs = spec.column ? 6 : 4;
            for (let i = 0; i < puffs; i++) {
                // A thin puff that starts a little off the surface and drifts out.
                const s = (0.8 + Math.random() * 0.9) * far, up = spec.column ? 1.2 : 0.3, off = 0.04 + Math.random() * 0.05;
                dust.spawn({ x: p.x + nx * off, y: p.y + ny * off, z: p.z + nz * off, vx: nx * s + rr(0.4), vy: ny * s + up * Math.random() + rr(0.3), vz: nz * s + rr(0.4),
                    max: 0.4 + Math.random() * 0.4, s0: 0.05 * far, s1: (0.3 + Math.random() * 0.25) * far, a0: 0.32, g: -0.2, drag: 3, ...rgb(spec.dust, 0.08) });
            }
            for (let i = 0; i < 6; i++) {
                const s = 2 + Math.random() * 3;
                dust.spawn({ x: p.x, y: p.y, z: p.z, vx: nx * s + rr(1.5), vy: ny * s + Math.random() * 2.5, vz: nz * s + rr(1.5),
                    max: 0.6 + Math.random() * 0.4, s0: 0.025 * far, s1: 0.02 * far, a0: 1, g: 9.8, drag: 0.5, ...rgb(spec.chip, 0.15) });
            }
            for (let i = 0; i < spec.sparks; i++) {
                const s = 3 + Math.random() * 6;
                sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: nx * s + rr(3), vy: ny * s + Math.random() * 3, vz: nz * s + rr(3),
                    max: 0.15 + Math.random() * 0.25, s0: 0.04 * far, s1: 0.01, a0: 1, g: 9.8, drag: 1, r: 1, gc: 0.75 + Math.random() * 0.2, b: 0.35 });
            }
            if (spec.sparks) sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, max: 0.06, s0: 0.5 * far, s1: 0.2 * far, a0: 1, g: 0, drag: 0, r: 1, gc: 0.9, b: 0.7 });
            if (spec.hole) {
                const h = holes[holeIdx++ % holes.length];
                n.set(nm.x, nm.y, nm.z);
                h.position.set(p.x + nm.x * 0.004, p.y + nm.y * 0.004, p.z + nm.z * 0.004);
                h.quaternion.setFromUnitVectors(Z, n);
                h.rotateZ(Math.random() * Math.PI * 2);
                const s = e.mat === 'dirt' ? 0.09 : 0.055;
                h.scale.set(s, s, 1); h.visible = true;
            }
        }
        function rr(a) { return (Math.random() * 2 - 1) * a; }

        // A tracer from `from` (near the muzzle) to `to`.
        function tracer(from, to) {
            const t = tracers[tracerIdx++ % tracers.length];
            t.from.copy(from); t.dir.set(to.x - from.x, to.y - from.y, to.z - from.z);
            t.len = t.dir.length(); t.dir.divideScalar(t.len || 1); t.d = 0;
            t.m.visible = true;
            t.m.quaternion.setFromUnitVectors(v.set(0, 0, -1), t.dir);
        }

        function update(dt) {
            dust.update(dt); sparks.update(dt);
            for (const t of tracers) {
                if (!t.m.visible) continue;
                t.d += 900 * dt;
                const streak = Math.min(6, t.d, t.len);
                if (t.d - streak >= t.len) { t.m.visible = false; continue; }
                const head = Math.min(t.d, t.len);
                t.m.position.copy(t.from).addScaledVector(t.dir, head);
                t.m.scale.set(0.02, 0.02, Math.max(0.01, Math.min(streak, head)));
            }
        }
        // Point sizes are in metres: pixels per metre at distance 1 for this view.
        function setScale(heightPx, fovDeg) {
            const s = heightPx / (2 * Math.tan(fovDeg * Math.PI / 360));
            dust.mat.uniforms.scale.value = s; sparks.mat.uniforms.scale.value = s;
        }
        return { impact, tracer, update, setScale };
    }
    return { create };
})();
