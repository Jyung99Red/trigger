// Small maths shared by the simulation and the view. No DOM, no three.js.
const M = (() => {
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const RAD = Math.PI / 180;
    // Fraction of the way to close in dt at `rate` per second (frame-rate independent).
    const expK = (dt, rate) => 1 - Math.exp(-dt * rate);
    const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

    // Deterministic random numbers (mulberry32).
    function rng(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // View direction for yaw/pitch in degrees. yaw 0 looks along -z; yaw > 0 turns left.
    function dir(yawDeg, pitchDeg) {
        const y = yawDeg * RAD, p = pitchDeg * RAD, c = Math.cos(p);
        return { x: -Math.sin(y) * c, y: Math.sin(p), z: -Math.cos(y) * c };
    }

    // Ray against an axis-aligned box. Returns { t, nx, ny, nz } (where it
    // goes in, the face's normal) and { out, ox, oy, oz } (where it comes
    // out, if before maxT, and that face's outward normal), or null.
    function rayBox(o, d, min, max, maxT) {
        let t0 = 0, t1 = maxT, n = 0, s = 0, m = -1, ms = 0;
        for (let i = 0; i < 3; i++) {
            const k = i === 0 ? 'x' : i === 1 ? 'y' : 'z';
            const od = o[k], dd = d[k];
            if (Math.abs(dd) < 1e-9) { if (od < min[i] || od > max[i]) return null; continue; }
            let a = (min[i] - od) / dd, b = (max[i] - od) / dd, sign = -1;
            if (a > b) { const tmp = a; a = b; b = tmp; sign = 1; }
            if (a > t0) { t0 = a; n = i; s = sign; }
            if (b < t1) { t1 = b; m = i; ms = -sign; }
            if (t0 > t1) return null;
        }
        if (t0 <= 0 && s === 0) return null; // started inside
        return { t: t0, nx: n === 0 ? s : 0, ny: n === 1 ? s : 0, nz: n === 2 ? s : 0,
            out: t1, ox: m === 0 ? ms : 0, oy: m === 1 ? ms : 0, oz: m === 2 ? ms : 0 };
    }

    return { clamp, lerp, smooth, RAD, expK, approach, rng, dir, rayBox };
})();
