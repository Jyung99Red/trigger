// Procedural textures and geometry made at load time, so the game ships no
// image files. Textures tile seamlessly (all noise is periodic).
//
// Reusable: no game rules, only three.js.
//   fbm(size, { period, periodY, octaves, gain, seed })   fractal noise, ~0..1
//   surface(size, paint, { normal })   paint(x, y, i, out) fills out.r/g/b
//     (0..1, sRGB), out.h (height), out.rough (0..1) and out.a (alpha,
//     default 1); returns
//     { map, normalMap, roughnessMap } ready for MeshStandardMaterial
//   roundBox(w, h, d, r, tile, long)   box with rounded edges, UVs in metres / tile
//   scaleUv(geo, su, sv)   stretch a geometry's UVs (cylinders to metres)
//   sideExtrude / topExtrude / frontExtrude / lathe / knurl   hard-surface parts from
//     profiles (non-indexed, crease-angle normals, UVs in metres), merge(geos)
//   macroVariation(material, tex, scale, amount)   world-space albedo variation
//     that hides texture tiling on big surfaces
//   surfaceHR(size, paint) / triplanar(material, o)   textures mapped by
//     position for meshes without UVs (skinned ones at rest), bumped by height
const Procgen = (() => {
    function rng(seed) {
        let s = (seed >>> 0) || 1;
        return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    }
    const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const clamp01 = x => Math.min(1, Math.max(0, x));

    // Periodic value noise summed over octaves. `period` lattice cells across
    // the tile on the first octave (`periodY` for a stretched pattern, such
    // as wood grain), doubling each octave. Each lattice row is interpolated
    // along x once (columns' cells and weights tabled per octave) and the
    // texel rows between two lattice rows blend those: the same sums, a few
    // times faster.
    function fbm(size, o = {}) {
        const octaves = o.octaves || 5, gain = o.gain === undefined ? 0.5 : o.gain, rand = rng(o.seed || 1);
        const out = new Float32Array(size * size);
        const X0 = new Int32Array(size), X1 = new Int32Array(size), SX = new Float64Array(size);
        let A = new Float64Array(size), B = new Float64Array(size);
        let amp = 1, total = 0, px = o.period || 4, py = o.periodY || px, L = null;
        const lerpRow = (H, j) => {
            const r = (j % py) * px;
            for (let x = 0; x < size; x++) { const l0 = L[r + X0[x]]; H[x] = l0 + (L[r + X1[x]] - l0) * SX[x]; }
        };
        for (let k = 0; k < octaves && px <= size && py <= size; k++) {
            L = new Float32Array(px * py);
            for (let i = 0; i < L.length; i++) L[i] = rand();
            const stx = px / size, sty = py / size;
            for (let x = 0; x < size; x++) {
                const fx = x * stx, ix = Math.floor(fx), tx = fx - ix;
                X0[x] = ix % px; X1[x] = (ix + 1) % px; SX[x] = tx * tx * (3 - 2 * tx);
            }
            // A holds lattice row `cur`, B the next.
            let cur = -2;
            for (let y = 0; y < size; y++) {
                const fy = y * sty, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
                if (iy !== cur) {
                    if (iy === cur + 1) { const t = A; A = B; B = t; lerpRow(B, iy + 1); }
                    else { lerpRow(A, iy); lerpRow(B, iy + 1); }
                    cur = iy;
                }
                const row = y * size;
                for (let x = 0; x < size; x++) { const a = A[x]; out[row + x] += (a + (B[x] - a) * sy) * amp; }
            }
            total += amp; amp *= gain; px *= 2; py *= 2;
        }
        for (let i = 0; i < out.length; i++) out[i] /= total;
        return out;
    }

    // Stretch noise values around 0.5 so a sum of octaves uses the full range.
    function contrast(a, k) { for (let i = 0; i < a.length; i++) a[i] = clamp01(0.5 + (a[i] - 0.5) * k); return a; }

    // Adds a round bump (or dent, for negative v) to a tiling height field.
    function stamp(h, size, cx, cy, rad, v) {
        const r = Math.ceil(rad);
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            const d2 = (dx * dx + dy * dy) / (rad * rad);
            if (d2 >= 1) continue;
            const x = ((Math.round(cx) + dx) % size + size) % size, y = ((Math.round(cy) + dy) % size + size) % size;
            h[y * size + x] += v * (1 - d2) * (1 - d2);
        }
    }

    function dataTex(size, data, srgb) {
        const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
        t.generateMipmaps = true; t.anisotropy = 8;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.needsUpdate = true;
        return t;
    }

    // Tangent-space normal map (OpenGL convention) from a tiling height field.
    // Row 0 is v = 0 (DataTexture is not flipped).
    function normalsFrom(h, size, strength) {
        const out = new Uint8Array(size * size * 4);
        for (let y = 0; y < size; y++) {
            const yu = ((y + 1) % size) * size, yd = ((y - 1 + size) % size) * size, row = y * size;
            for (let x = 0; x < size; x++) {
                const xr = (x + 1) % size, xl = (x - 1 + size) % size;
                const dx = (h[row + xr] - h[row + xl]) * strength, dy = (h[yu + x] - h[yd + x]) * strength;
                const l = 1 / Math.sqrt(dx * dx + dy * dy + 1), i = (row + x) * 4;
                out[i] = (-dx * l * 0.5 + 0.5) * 255; out[i + 1] = (-dy * l * 0.5 + 0.5) * 255; out[i + 2] = (l * 0.5 + 0.5) * 255; out[i + 3] = 255;
            }
        }
        return out;
    }

    function surface(size, paint, o = {}) {
        const col = new Uint8Array(size * size * 4), rough = new Uint8Array(size * size * 4), h = new Float32Array(size * size);
        const px = { r: 0, g: 0, b: 0, h: 0, rough: 1, a: 1 };
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const i = y * size + x;
            px.h = 0; px.rough = 1; px.a = 1;
            paint(x, y, i, px);
            col[i * 4] = clamp01(px.r) * 255; col[i * 4 + 1] = clamp01(px.g) * 255; col[i * 4 + 2] = clamp01(px.b) * 255; col[i * 4 + 3] = clamp01(px.a) * 255;
            // three reads roughness from green (and metalness from blue).
            rough[i * 4] = 255; rough[i * 4 + 1] = clamp01(px.rough) * 255; rough[i * 4 + 2] = 255; rough[i * 4 + 3] = 255;
            h[i] = px.h;
        }
        return {
            map: dataTex(size, col, true),
            normalMap: dataTex(size, normalsFrom(h, size, o.normal === undefined ? 4 : o.normal), false),
            roughnessMap: dataTex(size, rough, false)
        };
    }

    // A box with rounded edges of radius r: a subdivided box whose edge bands
    // are pushed onto quarter circles around an inner box, so normals stay
    // smooth across the bevel. UVs are box-projected in metres / tile, with u
    // along the `long` axis ('z' or 'x') on the faces that run along it.
    function roundBox(w, h, d, r = 0, tile = 1, long = 'z', seg = 2) {
        const half = [w / 2, h / 2, d / 2];
        r = Math.max(0, Math.min(r, half[0] * 0.98, half[1] * 0.98, half[2] * 0.98));
        if (r < 1e-4) r = 0;
        const n = r > 0 ? 2 * seg + 1 : 1;
        const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
        const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
        const inner = half.map(v => v - r);
        const map = (c, k) => {
            if (!r) return c * 2 * half[k];
            const i = Math.round((c + 0.5) * n);
            return i <= seg ? -half[k] + r * (i / seg) : half[k] - r * ((n - i) / seg);
        };
        const p = new THREE.Vector3(), q = new THREE.Vector3(), nn = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
            const fx = nor.getX(i), fy = nor.getY(i), fz = nor.getZ(i);
            p.set(map(pos.getX(i), 0), map(pos.getY(i), 1), map(pos.getZ(i), 2));
            if (r) {
                q.set(Math.min(inner[0], Math.max(-inner[0], p.x)), Math.min(inner[1], Math.max(-inner[1], p.y)), Math.min(inner[2], Math.max(-inner[2], p.z)));
                nn.subVectors(p, q);
                const L = nn.length();
                if (L > 1e-7) { nn.divideScalar(L); p.copy(q).addScaledVector(nn, r); nor.setXYZ(i, nn.x, nn.y, nn.z); }
            }
            pos.setXYZ(i, p.x, p.y, p.z);
            let u, v;
            if (Math.abs(fx) > 0.5) { u = -p.z * fx; v = p.y; }
            else if (Math.abs(fy) > 0.5) { if (long === 'x') { u = p.x; v = -p.z * fy; } else { u = -p.z; v = p.x * fy; } }
            else { u = p.x * fz; v = p.y; }
            uv.setXY(i, u / tile, v / tile);
        }
        g.computeBoundingSphere();
        return g;
    }

    function scaleUv(geo, su, sv) {
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
        return geo;
    }

    // ---- hard-surface parts (gun models) ----
    // All return non-indexed geometry with position, normal and uv (UVs in
    // metres / tile), ready for merge().

    // Normals averaged across faces that meet at a shared position at less
    // than `crease` degrees: curved surfaces read smooth, machined edges stay sharp.
    function creaseNormals(geo, crease = 40) {
        const pos = geo.attributes.position, n = pos.count, cos = Math.cos(crease * Math.PI / 180);
        // Area-weighted face normal of each vertex's triangle.
        const F = new Float32Array(n * 3);
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
        for (let i = 0; i < n; i += 3) {
            a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1).sub(a); c.fromBufferAttribute(pos, i + 2).sub(a);
            b.cross(c);
            for (let k = 0; k < 3; k++) F.set([b.x, b.y, b.z], (i + k) * 3);
        }
        // Vertices sharing a position.
        const q = 1e5, groups = new Map(), key = new Array(n);
        for (let i = 0; i < n; i++) {
            const k = Math.round(pos.getX(i) * q) + ',' + Math.round(pos.getY(i) * q) + ',' + Math.round(pos.getZ(i) * q);
            key[i] = k;
            const g = groups.get(k);
            if (g) g.push(i); else groups.set(k, [i]);
        }
        const out = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            const ox = F[i * 3], oy = F[i * 3 + 1], oz = F[i * 3 + 2], ol = Math.hypot(ox, oy, oz) || 1;
            let sx = 0, sy = 0, sz = 0;
            for (const j of groups.get(key[i])) {
                const jx = F[j * 3], jy = F[j * 3 + 1], jz = F[j * 3 + 2], jl = Math.hypot(jx, jy, jz) || 1;
                if ((ox * jx + oy * jy + oz * jz) / (ol * jl) >= cos) { sx += jx; sy += jy; sz += jz; }
            }
            const l = Math.hypot(sx, sy, sz);
            if (l > 0) { out[i * 3] = sx / l; out[i * 3 + 1] = sy / l; out[i * 3 + 2] = sz / l; }
            else { out[i * 3] = ox / ol; out[i * 3 + 1] = oy / ol; out[i * 3 + 2] = oz / ol; }
        }
        geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
        return geo;
    }
    // UVs projected along each face's main axis, in metres / tile.
    function boxUv(geo, tile = 1) {
        const pos = geo.attributes.position, n = pos.count, uv = new Float32Array(n * 2);
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
        for (let i = 0; i < n; i += 3) {
            a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
            const nx = Math.abs((b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y));
            const ny = Math.abs((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z));
            const nz = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
            for (let k = 0; k < 3; k++) {
                const x = pos.getX(i + k), y = pos.getY(i + k), z = pos.getZ(i + k);
                const [u, v] = nx >= ny && nx >= nz ? [z, y] : ny >= nz ? [z, x] : [x, y];
                uv[(i + k) * 2] = u / tile; uv[(i + k) * 2 + 1] = v / tile;
            }
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        return geo;
    }
    function finish(geo, tile, crease) {
        if (geo.index) geo = geo.toNonIndexed();
        boxUv(geo, tile);
        creaseNormals(geo, crease);
        return geo;
    }
    // A THREE.Shape from [x, y] points, with optional holes (arrays of points).
    function shape(pts, holes = []) {
        const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
        for (const h of holes) s.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
        return s;
    }
    // A side profile, drawn as [z, y] points (z along the part, y up), cut out
    // `width` wide across x (centred on x = 0), its edges bevelled by `bevel`
    // (rounded inward: the profile is the outline, the faces are inset).
    // holes: windows through it. o: { bevel, seg, tile, crease, curve }.
    function sideExtrude(pts, width, o = {}) {
        const bevel = Math.min(o.bevel === undefined ? 0.002 : o.bevel, width * 0.45);
        const g = new THREE.ExtrudeGeometry(shape(pts, o.holes), {
            depth: Math.max(1e-4, width - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel,
            bevelSegments: o.seg || 2, curveSegments: o.curve || 8
        });
        g.translate(0, 0, -(width - bevel * 2) / 2);
        // Shape x -> gun z, extrusion z -> gun -x.
        g.rotateY(-Math.PI / 2);
        return finish(g, o.tile || 1, o.crease === undefined ? 40 : o.crease);
    }
    // A top-view profile, [x, z] points, cut out `height` tall across y (centred on y = 0).
    function topExtrude(pts, height, o = {}) {
        const flip = p => [p[1], -p[0]];
        const g = sideExtrude(pts.map(flip), height, { ...o, tile: 1e9, holes: (o.holes || []).map(h => h.map(flip)) });
        // Swap x and y: the cut runs along y now, the profile lies in x-z.
        const pos = g.attributes.position, nor = g.attributes.normal;
        for (let i = 0; i < pos.count; i++) {
            pos.setXYZ(i, -pos.getY(i), pos.getX(i), pos.getZ(i));
            nor.setXYZ(i, -nor.getY(i), nor.getX(i), nor.getZ(i));
        }
        return boxUv(g, o.tile || 1);
    }
    // A cross-section, [x, y] points, run `length` along z (centred on z = 0).
    function frontExtrude(pts, length, o = {}) {
        const bevel = Math.min(o.bevel || 0, length * 0.45);
        const g = new THREE.ExtrudeGeometry(shape(pts, o.holes), {
            depth: Math.max(1e-4, length - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel,
            bevelSegments: o.seg || 2, curveSegments: o.curve || 8
        });
        g.translate(0, 0, -(length - bevel * 2) / 2);
        return finish(g, o.tile || 1, o.crease === undefined ? 40 : o.crease);
    }
    // A cylinder along z whose rim is ridged (knurled knobs, turrets): n ridges.
    function knurl(r, len, n = 36, depth = 0.08, o = {}) {
        const g = new THREE.CylinderGeometry(r, r, len, n * 2, 1);
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), z = pos.getZ(i), rr = Math.hypot(x, z);
            if (rr < r * 0.999) continue;
            const a = Math.atan2(z, x), k = Math.round(a / (Math.PI / n)) % 2 ? 1 - depth : 1;
            pos.setXYZ(i, x * k, pos.getY(i), z * k);
        }
        g.rotateX(Math.PI / 2);
        return finish(g, o.tile || 1, o.crease === undefined ? 30 : o.crease);
    }
    // A turned part along z: profile [[r, z], ...] (z rising), `seg` sides;
    // squash [sx, sy] makes the section elliptical. UVs: around in metres, along in metres.
    function lathe(prof, seg = 24, o = {}) {
        const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(Math.max(1e-5, p[0]), p[1])), seg, o.phase || 0);
        // Lathe y -> gun z.
        g.rotateX(Math.PI / 2);
        if (o.squash) g.scale(o.squash[0], o.squash[1], 1);
        let geo = g.toNonIndexed();
        const pos = geo.attributes.position, uv = new Float32Array(pos.count * 2), tile = o.tile || 1;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), r = Math.hypot(x, y);
            uv[i * 2] = Math.atan2(y, x) * Math.max(r, 0.004) / tile; uv[i * 2 + 1] = pos.getZ(i) / tile;
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        return creaseNormals(geo, o.crease === undefined ? 50 : o.crease);
    }
    // One geometry from many (non-indexed, position / normal / uv).
    function merge(geos) {
        let n = 0;
        for (const g of geos) n += g.attributes.position.count;
        const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
        let o = 0;
        for (const g of geos) {
            const c = g.attributes.position.count;
            P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
            if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2);
            o += c;
        }
        const m = new THREE.BufferGeometry();
        m.setAttribute('position', new THREE.BufferAttribute(P, 3));
        m.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        m.setAttribute('uv', new THREE.BufferAttribute(U, 2));
        m.computeBoundingSphere();
        return m;
    }

    // Multiplies a material's albedo by a big, slow texture sampled at world
    // xz * scale (centred on 0.5, so mid grey changes nothing).
    function macroVariation(mat, tex, scale, amount) {
        mat.onBeforeCompile = sh => {
            sh.uniforms.tMacro = { value: tex };
            sh.uniforms.macroK = { value: new THREE.Vector2(scale, amount) };
            sh.vertexShader = 'varying vec2 vMacro;\n' + sh.vertexShader.replace('#include <project_vertex>',
                '#include <project_vertex>\nvMacro = (modelMatrix * vec4(transformed, 1.0)).xz;');
            sh.fragmentShader = 'uniform sampler2D tMacro; uniform vec2 macroK; varying vec2 vMacro;\n' + sh.fragmentShader.replace('#include <map_fragment>',
                '#include <map_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), texture2D(tMacro, vMacro * macroK.x).rgb * 2.0, macroK.y);');
        };
        mat.customProgramCacheKey = () => 'macro';
        return mat;
    }

    // Colour and a packed height (r) / roughness (g) map, for triplanar().
    function surfaceHR(size, paint) {
        const col = new Uint8Array(size * size * 4), hr = new Uint8Array(size * size * 4);
        const px = { r: 0, g: 0, b: 0, h: 0, rough: 1 };
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const i = y * size + x;
            px.h = 0; px.rough = 1;
            paint(x, y, i, px);
            col[i * 4] = clamp01(px.r) * 255; col[i * 4 + 1] = clamp01(px.g) * 255; col[i * 4 + 2] = clamp01(px.b) * 255; col[i * 4 + 3] = 255;
            hr[i * 4] = clamp01(px.h) * 255; hr[i * 4 + 1] = clamp01(px.rough) * 255; hr[i * 4 + 2] = 0; hr[i * 4 + 3] = 255;
        }
        return { map: dataTex(size, col, true), hr: dataTex(size, hr, false) };
    }

    // Triplanar mapping in the mesh's own space, for meshes with no UVs
    // (signed-distance meshes). A skinned mesh is mapped at rest, so the
    // pattern stays on the cloth as it bends. o: { map, hr (surfaceHR's),
    // tile (metres a copy covers), bump (metres of height at hr.r = 1),
    // look: { color, rough, bump } } where look is what a 'look' vertex
    // attribute (0..1) mixes toward: a plain dyed fabric with the same weave.
    // Bumps come from the height's change across each pixel, so they need
    // no tangents and keep their depth at any distance.
    function triplanar(mat, o) {
        const look = !!o.look;
        mat.onBeforeCompile = sh => {
            sh.uniforms.tAlb = { value: o.map };
            sh.uniforms.tHr = { value: o.hr };
            sh.uniforms.tri = { value: new THREE.Vector4(1 / o.tile, o.bump || 0, o.sharp || 4, look ? o.look.bump || o.bump || 0 : 0) };
            if (look) sh.uniforms.lookCol = { value: new THREE.Color(o.look.color) }, sh.uniforms.lookRough = { value: o.look.rough };
            sh.vertexShader = 'varying vec3 vRest; varying vec3 vRestN;\n' + (look ? 'attribute float look; varying float vLook;\n' : '') + sh.vertexShader
                .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvRestN = objectNormal;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = transformed;' + (look ? ' vLook = look;' : ''));
            sh.fragmentShader = `uniform sampler2D tAlb; uniform sampler2D tHr; uniform vec4 tri; varying vec3 vRest; varying vec3 vRestN;
                ${look ? 'uniform vec3 lookCol; uniform float lookRough; varying float vLook;' : ''}
                vec3 triW; vec4 triHr;
                vec4 triS(sampler2D t, vec3 p) { return texture2D(t, p.zy) * triW.x + texture2D(t, p.xz) * triW.y + texture2D(t, p.xy) * triW.z; }
                vec3 triBump(vec3 pos, vec3 n, vec2 dH, float fd) {
                    vec3 sx = dFdx(pos), sy = dFdy(pos);
                    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
                    float det = dot(sx, r1) * fd;
                    return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
                }
                ` + sh.fragmentShader
                .replace('#include <map_fragment>', `#include <map_fragment>
                    vec3 triA = pow(abs(normalize(vRestN)), vec3(tri.z)); triW = triA / (triA.x + triA.y + triA.z);
                    triHr = triS(tHr, vRest * tri.x);
                    vec3 triC = triS(tAlb, vRest * tri.x).rgb;
                    ${look ? 'triC = mix(triC, lookCol * (0.75 + 0.5 * triHr.r), vLook);' : ''}
                    diffuseColor.rgb *= triC;`)
                .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
                    roughnessFactor *= ${look ? 'mix(triHr.g, lookRough, vLook)' : 'triHr.g'};`)
                .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
                    {
                        vec3 dpx = dFdx(vRest), dpy = dFdy(vRest);
                        float hx = triS(tHr, (vRest + dpx) * tri.x).r, hy = triS(tHr, (vRest + dpy) * tri.x).r;
                        float bs = ${look ? 'mix(tri.y, tri.w, vLook)' : 'tri.y'};
                        normal = triBump(-vViewPosition, normal, vec2(hx - triHr.r, hy - triHr.r) * bs, faceDirection);
                    }`);
        };
        mat.customProgramCacheKey = () => 'tri' + (look ? 'L' : '');
        return mat;
    }

    return { rng, smooth, clamp01, fbm, contrast, stamp, dataTex, surface, surfaceHR, triplanar, roundBox, scaleUv, macroVariation,
        shape, sideExtrude, topExtrude, frontExtrude, lathe, knurl, creaseNormals, boxUv, merge };
})();
