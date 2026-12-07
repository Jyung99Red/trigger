// Post-processing for a first-person view. The world and an overlay (the
// view model) each render into their own multisampled HDR target; then
// full-screen passes add ambient occlusion (from the world's depth, so the
// gun is never darkened by the wall behind it), bloom, and one final pass
// composites them, tone maps with the renderer's settings and grades the
// colour (contrast, saturation, warmth, vignette, film grain).
//
// Reusable: no game rules.
//   const post = Post.create(renderer, { grade })
//   post.configure({ scale, samples, ao, bloom })   quality knobs, any time
//     ao:    { samples, half, radius (m), intensity, bias, fade (m) } or null
//     bloom: { strength, threshold, knee, levels } or null
//   post.blend(k, look)   ease toward another look by k (0..1), e.g. for a
//     close-up or a view gone grey: look { ao: { radius, intensity },
//     contrast, saturation, warmth, vignette }; any left out stays as
//     configured
//   post.setSize(w, h)   drawing-buffer pixels (renderer.getDrawingBufferSize)
//   post.render(scene, camera, overlayScene, overlayCamera)
//   post.height   the world target's height in pixels (point sizes)
//   post.compile(scene, camera, overlayScene, overlayCamera)   compile every
//     material ahead, hidden ones too, so none compiles mid-game
//   post.compileAsync(scene, camera, overlayScene, overlayCamera)   the same
//     and the passes' own shaders, in the background where the browser
//     compiles in parallel; a promise, resolved when all are ready
//   post.compileFor(objects, scene, camera)   objects (hidden, or not added
//     yet) as they will be drawn in the world scene, in the background
const Post = (() => {
    const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

    const AO_FRAG = `uniform sampler2D tDepth; uniform vec2 res; uniform mat4 proj; uniform mat4 invProj;
        uniform float radius; uniform float intensity; uniform float bias; uniform float fade;
        varying vec2 vUv;
        vec3 viewPos(vec2 uv) {
            vec4 p = invProj * vec4(vec3(uv, textureLod(tDepth, uv, 0.0).x) * 2.0 - 1.0, 1.0);
            return p.xyz / p.w;
        }
        float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        void main() {
            vec3 P = viewPos(vUv);
            float dist = -P.z;
            if (dist > fade) { gl_FragColor = vec4(1.0); return; }
            // Normal from the nearer neighbour on each axis (no halo at edges).
            vec2 px = 1.0 / res;
            vec3 r = viewPos(vUv + vec2(px.x, 0.0)) - P, l = P - viewPos(vUv - vec2(px.x, 0.0));
            vec3 u = viewPos(vUv + vec2(0.0, px.y)) - P, dn = P - viewPos(vUv - vec2(0.0, px.y));
            vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(dn.z) ? u : dn));
            float rPx = min(radius * proj[1][1] * 0.5 * res.y / dist, 0.1 * res.y);
            float a0 = ign(gl_FragCoord.xy) * 6.2831853, r2 = radius * radius, sum = 0.0;
            for (int i = 0; i < AO_SAMPLES; i++) {
                float t = (float(i) + 0.5) / float(AO_SAMPLES);
                float a = a0 + float(i) * 2.3999632;
                vec3 v = viewPos(vUv + vec2(cos(a), sin(a)) * t * rPx * px) - P;
                float vv = dot(v, v);
                sum += max(1.0 - vv / r2, 0.0) * max(dot(v, N) * inversesqrt(vv + 1e-6) - bias, 0.0);
            }
            float ao = clamp(1.0 - intensity * sum / float(AO_SAMPLES), 0.0, 1.0);
            gl_FragColor = vec4(mix(ao, 1.0, smoothstep(fade * 0.6, fade, dist)), 0.0, 0.0, 1.0);
        }`;

    // Depth-aware blur, one axis per pass.
    const BLUR_FRAG = `#include <packing>
        uniform sampler2D tAo; uniform sampler2D tDepth; uniform vec2 dir; uniform float near; uniform float far;
        varying vec2 vUv;
        float lin(vec2 uv) { return -perspectiveDepthToViewZ(textureLod(tDepth, uv, 0.0).x, near, far); }
        void main() {
            float z0 = lin(vUv), sum = 0.0, wsum = 0.0;
            for (int i = -4; i <= 4; i++) {
                vec2 uv = vUv + dir * float(i);
                float w = exp(-float(i * i) * 0.12) * max(0.0, 1.0 - abs(lin(uv) - z0) / (0.04 * z0 + 0.03));
                sum += texture2D(tAo, uv).r * w; wsum += w;
            }
            gl_FragColor = vec4(wsum > 0.0 ? sum / wsum : 1.0, 0.0, 0.0, 1.0);
        }`;

    // World and overlay composited (the overlay is premultiplied: additive
    // sprites like a muzzle flash carry colour with no alpha), averaged over
    // 4x4 pixels, then only what is brighter than the threshold.
    const PRE_FRAG = `uniform sampler2D tWorld; uniform sampler2D tOver; uniform vec2 px; uniform float threshold; uniform float knee;
        varying vec2 vUv;
        vec3 at(vec2 uv) { vec4 o = texture2D(tOver, uv); return texture2D(tWorld, uv).rgb * (1.0 - o.a) + o.rgb; }
        vec3 karis(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25); }
        void main() {
            vec3 c = karis(at(vUv + px * vec2(-1.0, -1.0))) + karis(at(vUv + px * vec2(1.0, -1.0)))
                   + karis(at(vUv + px * vec2(-1.0, 1.0))) + karis(at(vUv + px * vec2(1.0, 1.0)));
            c *= 0.25;
            float br = max(c.r, max(c.g, c.b));
            float soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
            soft = soft * soft / (4.0 * knee + 1e-4);
            gl_FragColor = vec4(c * max(soft, br - threshold) / max(br, 1e-4), 1.0);
        }`;
    // Dual-filter (Kawase) down- and upsampling.
    const DOWN_FRAG = `uniform sampler2D tSrc; uniform vec2 hp; varying vec2 vUv;
        void main() {
            vec3 s = texture2D(tSrc, vUv).rgb * 4.0 + texture2D(tSrc, vUv - hp).rgb + texture2D(tSrc, vUv + hp).rgb
                   + texture2D(tSrc, vUv + vec2(hp.x, -hp.y)).rgb + texture2D(tSrc, vUv - vec2(hp.x, -hp.y)).rgb;
            gl_FragColor = vec4(s / 8.0, 1.0);
        }`;
    const UP_FRAG = `uniform sampler2D tSrc; uniform vec2 hp; varying vec2 vUv;
        void main() {
            vec3 s = texture2D(tSrc, vUv + vec2(-hp.x * 2.0, 0.0)).rgb + texture2D(tSrc, vUv + vec2(hp.x * 2.0, 0.0)).rgb
                   + texture2D(tSrc, vUv + vec2(0.0, hp.y * 2.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, -hp.y * 2.0)).rgb
                   + (texture2D(tSrc, vUv + vec2(-hp.x, hp.y)).rgb + texture2D(tSrc, vUv + vec2(hp.x, hp.y)).rgb
                   + texture2D(tSrc, vUv + vec2(hp.x, -hp.y)).rgb + texture2D(tSrc, vUv + vec2(-hp.x, -hp.y)).rgb) * 2.0;
            gl_FragColor = vec4(s / 12.0, 1.0);
        }`;

    // Tone mapping and the output colour space come from the renderer (this
    // pass draws to the screen with toneMapped on); grading happens between.
    const FINAL_FRAG = `uniform sampler2D tWorld; uniform sampler2D tOver; uniform sampler2D tAo; uniform sampler2D tBloom;
        uniform float bloomK; uniform vec4 grade; uniform float grain; uniform float seed; uniform float aspect;
        varying vec2 vUv;
        void main() {
            vec4 o = texture2D(tOver, vUv);
            vec3 c = texture2D(tWorld, vUv).rgb * texture2D(tAo, vUv).r * (1.0 - o.a) + o.rgb;
            c += texture2D(tBloom, vUv).rgb * bloomK;
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            vec3 g = pow(max(gl_FragColor.rgb, 0.0), vec3(1.0 / 2.2));
            g = (g - 0.5) * grade.x + 0.5;
            g = mix(vec3(dot(g, vec3(0.2126, 0.7152, 0.0722))), g, grade.y);
            g *= vec3(1.0 + grade.z, 1.0, 1.0 - grade.z);
            vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);
            g *= 1.0 - grade.w * smoothstep(0.15, 0.9, dot(q, q) * 1.5);
            g += (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
            gl_FragColor.rgb = pow(clamp(g, 0.0, 1.0), vec3(2.2));
            #include <colorspace_fragment>
        }`;

    function create(renderer, opts = {}) {
        const o = { scale: 1, samples: 4, ao: null, bloom: null, grade: {}, ...opts };
        let bw = 1, bh = 1, W = 1, H = 1, built = '';
        let rtWorld = null, rtOver = null, rtAo = [], mips = [];
        // The most MSAA samples the GPU takes for a half-float colour buffer:
        // a mobile GPU may take fewer for float formats than MAX_SAMPLES, or
        // none (then no MSAA rather than a broken target).
        const maxSamples = (() => {
            const gl = renderer.getContext();
            try { const s = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES); return s && s.length ? s[0] : 0; } catch (_) { return 0; }
        })();

        const tex1 = rgba => { const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1); t.needsUpdate = true; return t; };
        const white = tex1([255, 255, 255, 255]), black = tex1([0, 0, 0, 255]);

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
        const quad = new THREE.Mesh(geo); quad.frustumCulled = false;
        const qScene = new THREE.Scene(); qScene.add(quad);
        const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const shader = (frag, uniforms, extra) => new THREE.ShaderMaterial({
            vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra
        });
        function pass(mat, target) {
            mat.uniformsNeedUpdate = true;
            quad.material = mat;
            renderer.setRenderTarget(target);
            renderer.render(qScene, qCam);
        }

        const aoMat = shader(AO_FRAG, {
            tDepth: { value: null }, res: { value: new THREE.Vector2() }, proj: { value: new THREE.Matrix4() }, invProj: { value: new THREE.Matrix4() },
            radius: { value: 0.5 }, intensity: { value: 1 }, bias: { value: 0.05 }, fade: { value: 60 }
        }, { defines: { AO_SAMPLES: 8 } });
        const blurU = () => ({ tAo: { value: null }, tDepth: { value: null }, dir: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 1000 } });
        const blurX = shader(BLUR_FRAG, blurU()), blurY = shader(BLUR_FRAG, blurU());
        const preMat = shader(PRE_FRAG, { tWorld: { value: null }, tOver: { value: null }, px: { value: new THREE.Vector2() }, threshold: { value: 1 }, knee: { value: 0.5 } });
        const downMat = shader(DOWN_FRAG, { tSrc: { value: null }, hp: { value: new THREE.Vector2() } });
        const upMat = shader(UP_FRAG, { tSrc: { value: null }, hp: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
        const finalMat = shader(FINAL_FRAG, {
            tWorld: { value: null }, tOver: { value: null }, tAo: { value: white }, tBloom: { value: black },
            bloomK: { value: 0 }, grade: { value: new THREE.Vector4(1, 1, 0, 0) }, grain: { value: 0 }, seed: { value: 0 }, aspect: { value: 1 }
        }, { toneMapped: true });

        function setGrade(g) {
            finalMat.uniforms.grade.value.set(g.contrast ?? 1, g.saturation ?? 1, g.warmth ?? 0, g.vignette ?? 0);
            finalMat.uniforms.grain.value = g.grain ?? 0;
        }
        setGrade(o.grade);

        function disposeTargets() {
            for (const rt of [rtWorld, rtOver, ...rtAo, ...mips]) if (rt) { if (rt.depthTexture) rt.depthTexture.dispose(); rt.dispose(); }
            rtWorld = rtOver = null; rtAo = []; mips = [];
        }
        // (Re)build the targets when the size or the knobs that shape them change.
        function build() {
            W = Math.max(1, Math.round(bw * o.scale)); H = Math.max(1, Math.round(bh * o.scale));
            const samples = Math.min(o.samples, maxSamples);
            const key = [W, H, samples, o.ao ? (o.ao.half ? 2 : 1) : 0, o.bloom ? o.bloom.levels || 6 : 0].join();
            if (key === built) return;
            built = key;
            disposeTargets();
            const depth = new THREE.DepthTexture(W, H); depth.type = THREE.FloatType;
            rtWorld = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples, depthTexture: depth });
            rtOver = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples, stencilBuffer: true });
            // Only the overlay's colour is read back; resolving a multisampled
            // depth-stencil buffer is very slow on Direct3D (ANGLE).
            rtOver.resolveDepthBuffer = false; rtOver.resolveStencilBuffer = false;
            if (o.ao) {
                const d = o.ao.half ? 2 : 1, aw = Math.max(1, Math.round(W / d)), ah = Math.max(1, Math.round(H / d));
                rtAo = [0, 1].map(() => new THREE.WebGLRenderTarget(aw, ah, { depthBuffer: false }));
            }
            if (o.bloom) {
                let w = W >> 1, h = H >> 1;
                for (let i = 0; i < (o.bloom.levels || 6) && w >= 8 && h >= 8; i++, w >>= 1, h >>= 1) {
                    mips.push(new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }));
                }
            }
        }

        function configure(q) {
            Object.assign(o, q);
            if (o.ao) {
                aoMat.defines.AO_SAMPLES = o.ao.samples || 8; aoMat.needsUpdate = true;
                aoMat.uniforms.bias.value = o.ao.bias; aoMat.uniforms.fade.value = o.ao.fade;
            }
            if (o.bloom) { preMat.uniforms.threshold.value = o.bloom.threshold; preMat.uniforms.knee.value = o.bloom.knee; }
            if (q.grade) setGrade(q.grade);
            build();
        }
        function setSize(w, h) { bw = w; bh = h; build(); }
        let lookK = 0, look = {};
        function blend(k, l) { lookK = l ? k : 0; look = l || {}; }
        const toward = (a, b) => b === undefined ? a : a + (b - a) * lookK;

        const clearC = new THREE.Color(), emptyScene = new THREE.Scene();
        function render(scene, camera, over, overCam) {
            const autoClear = renderer.autoClear, ca = renderer.getClearAlpha();
            renderer.getClearColor(clearC);
            renderer.autoClear = false;

            renderer.setRenderTarget(rtWorld);
            renderer.setClearColor(0x000000, 1); renderer.clear(true, true, true);
            renderer.render(scene, camera);
            renderer.setRenderTarget(rtOver);
            renderer.setClearColor(0x000000, 0); renderer.clear(true, true, true);
            // A multisampled target is resolved into its texture only after a
            // render, not after a clear: with no overlay this frame, render an
            // empty scene so the cleared buffer reaches the texture (otherwise
            // the last overlay frame stays on screen, e.g. the gun while scoped).
            renderer.render(over || emptyScene, over ? overCam : camera);
            renderer.setClearColor(clearC, ca);

            const F = finalMat.uniforms;
            if (o.ao) {
                const u = aoMat.uniforms;
                u.tDepth.value = rtWorld.depthTexture; u.res.value.set(W, H);
                u.proj.value.copy(camera.projectionMatrix); u.invProj.value.copy(camera.projectionMatrixInverse);
                const la = look.ao || {};
                u.radius.value = toward(o.ao.radius, la.radius); u.intensity.value = toward(o.ao.intensity, la.intensity);
                pass(aoMat, rtAo[0]);
                for (const [m, src, dst, dx, dy] of [[blurX, rtAo[0], rtAo[1], 1, 0], [blurY, rtAo[1], rtAo[0], 0, 1]]) {
                    const b = m.uniforms;
                    b.tAo.value = src.texture; b.tDepth.value = rtWorld.depthTexture;
                    b.dir.value.set(dx / src.width, dy / src.height); b.near.value = camera.near; b.far.value = camera.far;
                    pass(m, dst);
                }
                F.tAo.value = rtAo[0].texture;
            } else F.tAo.value = white;

            if (o.bloom && mips.length) {
                preMat.uniforms.tWorld.value = rtWorld.texture; preMat.uniforms.tOver.value = rtOver.texture;
                preMat.uniforms.px.value.set(1 / W, 1 / H);
                pass(preMat, mips[0]);
                for (let i = 1; i < mips.length; i++) {
                    downMat.uniforms.tSrc.value = mips[i - 1].texture;
                    downMat.uniforms.hp.value.set(0.5 / mips[i - 1].width, 0.5 / mips[i - 1].height);
                    pass(downMat, mips[i]);
                }
                for (let i = mips.length - 2; i >= 0; i--) {
                    upMat.uniforms.tSrc.value = mips[i + 1].texture;
                    upMat.uniforms.hp.value.set(0.5 / mips[i + 1].width, 0.5 / mips[i + 1].height);
                    pass(upMat, mips[i]);
                }
                F.tBloom.value = mips[0].texture; F.bloomK.value = o.bloom.strength / mips.length;
            } else { F.tBloom.value = black; F.bloomK.value = 0; }

            F.tWorld.value = rtWorld.texture; F.tOver.value = rtOver.texture;
            const g = o.grade;
            F.grade.value.set(toward(g.contrast ?? 1, look.contrast), toward(g.saturation ?? 1, look.saturation), toward(g.warmth ?? 0, look.warmth), toward(g.vignette ?? 0, look.vignette));
            F.aspect.value = W / H; F.seed.value = (F.seed.value + 17.3) % 1000;
            pass(finalMat, null);
            renderer.autoClear = autoClear;
        }

        // Compile every material in the two scenes, hidden ones too (a muzzle
        // flash, particles, tracers), against the targets they are drawn into
        // (that picks the shader variant: no tone mapping, linear output), so
        // nothing compiles mid-game on the frame it first shows.
        function compile(scene, camera, over, overCam) {
            const rt = renderer.getRenderTarget();
            renderer.setRenderTarget(rtWorld); renderer.compile(scene, camera);
            if (over) { renderer.setRenderTarget(rtOver); renderer.compile(over, overCam); }
            renderer.setRenderTarget(rt);
        }

        // The same in the background, resolving once every program is ready
        // (linked in parallel where the browser offers
        // KHR_parallel_shader_compile; else at once, as compile, the wait
        // then on first use), and the passes' own materials too: start-up
        // can show its progress and the first frame does not stall.
        const parallel = () => renderer.extensions.has('KHR_parallel_shader_compile');
        function compileAsync(scene, camera, over, overCam) {
            if (!parallel()) { compile(scene, camera, over, overCam); return Promise.resolve(); }
            const rt = renderer.getRenderTarget(), wait = [];
            renderer.setRenderTarget(rtWorld); wait.push(renderer.compileAsync(scene, camera));
            if (over) { renderer.setRenderTarget(rtOver); wait.push(renderer.compileAsync(over, overCam)); }
            // Each pass into a target of its kind (only the last draws to the screen).
            const passes = [[finalMat, null]];
            if (o.ao) passes.push([aoMat, rtAo[0]], [blurX, rtAo[1]], [blurY, rtAo[0]]);
            if (o.bloom && mips.length) passes.push([preMat, mips[0]], [downMat, mips[0]], [upMat, mips[0]]);
            for (const [m, target] of passes) {
                quad.material = m;
                renderer.setRenderTarget(target);
                wait.push(renderer.compileAsync(qScene, qCam));
            }
            renderer.setRenderTarget(rt);
            return Promise.all(wait);
        }
        // Objects to be drawn in the world scene (hidden there, or not added
        // yet), lit by its lights: compiled in the background.
        function compileFor(objects, scene, camera) {
            const rt = renderer.getRenderTarget(), wait = [];
            renderer.setRenderTarget(rtWorld);
            for (const ob of [].concat(objects)) {
                if (parallel()) wait.push(renderer.compileAsync(ob, camera, scene));
                else renderer.compile(ob, camera, scene);
            }
            renderer.setRenderTarget(rt);
            return Promise.all(wait);
        }

        return {
            configure, setSize, blend, render, compile, compileAsync, compileFor, get height() { return H; }, get width() { return W; },
            // The intermediate targets, for inspecting a pass while tuning.
            get targets() { return { world: rtWorld, over: rtOver, ao: rtAo[0], bloom: mips[0] }; }
        };
    }
    return { create };
})();
