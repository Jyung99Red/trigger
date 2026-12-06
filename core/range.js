// The range as data: solid boxes on flat ground at y = 0. Ray casts for
// bullets and box tests for the player. No DOM, no three.js.
const Range = (() => {
    function build(cfg) {
        const boxes = cfg.boxes.map(b => {
            const y0 = b.y0 || 0;
            return { min: [b.x[0], y0, b.z[0]], max: [b.x[1], y0 + b.h, b.z[1]], mat: b.mat, look: b.look };
        });
        return { boxes, ground: cfg.ground || [], bounds: cfg.bounds, spawn: cfg.spawn };
    }

    // Nearest solid hit along a ray (unit d), or null, with the mat and look
    // of what it hits (and the box, if one). Ground counts as dirt, but on a
    // patch (cfg.ground) as that patch.
    function raycast(map, o, d, maxT) {
        let best = null;
        if (d.y < -1e-6) {
            const t = -o.y / d.y;
            if (t > 0 && t < maxT) {
                const x = o.x + d.x * t, z = o.z + d.z * t;
                const g = map.ground.find(g => x >= g.x[0] && x <= g.x[1] && z >= g.z[0] && z <= g.z[1]);
                best = { t, nx: 0, ny: 1, nz: 0, mat: g ? g.mat : 'dirt', look: g ? g.look : undefined };
            }
        }
        for (const b of map.boxes) {
            const h = M.rayBox(o, d, b.min, b.max, best ? best.t : maxT);
            if (h && (!best || h.t < best.t)) { best = h; best.mat = b.mat; best.look = b.look; best.box = b; }
        }
        if (best) best.point = { x: o.x + d.x * best.t, y: o.y + d.y * best.t, z: o.z + d.z * best.t };
        return best;
    }

    // Does a standing body (feet at y, `height` tall, `r` half-width) overlap a box?
    function overlaps(map, x, y, z, r, height) {
        for (const b of map.boxes) {
            if (x + r > b.min[0] && x - r < b.max[0] && z + r > b.min[2] && z - r < b.max[2] &&
                y + height > b.min[1] && y < b.max[1]) return b;
        }
        return null;
    }

    // Highest box top under the body footprint that is not above `y + reach`.
    function groundUnder(map, x, y, z, r, reach) {
        let g = 0;
        for (const b of map.boxes) {
            if (x + r > b.min[0] && x - r < b.max[0] && z + r > b.min[2] && z - r < b.max[2] &&
                b.max[1] <= y + reach && b.max[1] > g) g = b.max[1];
        }
        return g;
    }

    return { build, raycast, overlaps, groundUnder };
})();
