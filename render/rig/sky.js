// A daytime sky: a gradient from a hazy horizon to the zenith, a glow and
// a disc for the sun, and drifting clouds. The same shader, without the sun
// disc, is rendered once into a prefiltered environment map, which lights
// and reflects in every PBR material (metal shows the sky).
//
// Reusable: no game rules.
//   const sky = Sky.create({ sunDir: [x,y,z], zenith, horizon, ground, sun (hex),
//                           sunDisk, clouds: { cover, amount, scale, wind: [x,z] } })
//   scene.add(sky.mesh); scene.environment = sky.envMap(renderer)
//   sky.update(dt, camera)   follows the camera, drifts the clouds
const Sky = (() => {
    const VERT = `varying vec3 vDir;
        void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
    const FRAG = `uniform vec3 sunDir; uniform vec3 zenith; uniform vec3 horizon; uniform vec3 groundCol; uniform vec3 sunCol;
        uniform float sunDisk; uniform vec4 cloud; uniform vec2 cloudOffset;
        varying vec3 vDir;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
            float s = 0.0, a = 0.5;
            for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
            return s;
        }
        void main() {
            vec3 d = normalize(vDir);
            float h = d.y, mu = dot(d, sunDir);
            vec3 col = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.45));
            col += sunCol * (0.05 * pow(max(mu, 0.0), 5.0) + 0.2 * pow(max(mu, 0.0), 48.0));
            if (h > 0.0 && cloud.y > 0.0) {
                // Clouds on a flat layer overhead, lit from the sun's side.
                vec2 uv = d.xz / (h + 0.1) * cloud.z + cloudOffset;
                float n = fbm(uv);
                float c = smoothstep(cloud.x, cloud.x + 0.28, n) * smoothstep(0.0, 0.2, h);
                float shade = clamp(1.0 - (fbm(uv + sunDir.xz * 0.12) - n) * 3.0, 0.6, 1.15);
                vec3 cc = mix(horizon, vec3(1.0, 0.98, 0.95) * cloud.w, 0.75) * shade;
                col = mix(col, cc, c * cloud.y);
            }
            col = mix(col, groundCol, smoothstep(0.0, -0.05, h));
            col += sunCol * sunDisk * smoothstep(0.99986, 0.99992, mu);
            gl_FragColor = vec4(col, 1.0);
        }`;

    function material(o, disk) {
        const c = o.clouds || {};
        return new THREE.ShaderMaterial({
            side: THREE.BackSide, depthWrite: false, fog: false,
            uniforms: {
                sunDir: { value: new THREE.Vector3().fromArray(o.sunDir).normalize() },
                zenith: { value: new THREE.Color(o.zenith) }, horizon: { value: new THREE.Color(o.horizon) },
                groundCol: { value: new THREE.Color(o.ground) }, sunCol: { value: new THREE.Color(o.sun) },
                sunDisk: { value: disk },
                cloud: { value: new THREE.Vector4(c.cover || 0.55, c.amount || 0, c.scale || 1, c.bright || 1) },
                cloudOffset: { value: new THREE.Vector2() }
            },
            vertexShader: VERT, fragmentShader: FRAG
        });
    }

    function create(o) {
        const mat = material(o, o.sunDisk || 0);
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), mat);
        mesh.frustumCulled = false; mesh.renderOrder = -1;
        const wind = o.clouds && o.clouds.wind ? o.clouds.wind : [0, 0];

        // Rendered once into a prefiltered environment map (no sun disc: the
        // sun's light comes from the directional light).
        function envMap(renderer) {
            const s = new THREE.Scene();
            s.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), material(o, 0)));
            const pm = new THREE.PMREMGenerator(renderer);
            const rt = pm.fromScene(s, 0.02, 0.1, 500);
            pm.dispose();
            return rt.texture;
        }
        function update(dt, camera) {
            mesh.position.copy(camera.position);
            mat.uniforms.cloudOffset.value.x += wind[0] * dt;
            mat.uniforms.cloudOffset.value.y += wind[1] * dt;
        }
        return { mesh, envMap, update };
    }
    return { create };
})();
