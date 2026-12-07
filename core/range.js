// A map as data: solid boxes on flat ground at y = 0. Ray casts for
// bullets and box tests for bodies. No DOM, no three.js.
//
// A map's config (gameConfig.range, gameConfig.village) lists boxes
// ({ x: [x0, x1], z: [z0, z1], h, y0, mat, look }) and ground patches, and
// may list larger things that are built of boxes here:
//   walls   a box with openings cut through along its length (the longer
//           of x and z): openings [{ at (middle, along the wall), w, sill,
//           top }] (a door: sill 0; a gate: no sill, no top)
//   houses  four walls `t` thick round x by z, `h` high, under a flat roof
//           slab, with doors and windows [{ wall: 'x0' | 'x1' | 'z0' |
//           'z1' (the wall at x = x[0], ...), at, w, (h | sill, top) }], an
//           optional parapet round the roof (with gaps, like doors) and a
//           floor patch inside
//   stairs  solid steps from the ground up to `to` over `steps` steps,
//           rising toward `up` ('+x', '-x', '+z', '-z')
// With `mirror`, everything listed (not marked `one`) is built a second
// time turned half round about the middle (x, z -> -x, -z), soldiers'
// paths with the other side; spawns.west turned so gives spawns.east.
const Range = (() => {
    function build(cfg) {
        const list = k => both(cfg, cfg[k] || []);
        const src = list('boxes').slice(), ground = list('ground').slice(), openings = [];
        for (const w of list('walls')) cutWall(src, w, w.openings || []);
        list('houses').forEach((h, i) => house(src, ground, openings, h, i));
        for (const s of list('stairs')) stairs(src, s);
        const boxes = src.map(b => {
            const y0 = b.y0 || 0;
            return { min: [b.x[0], y0, b.z[0]], max: [b.x[1], y0 + b.h, b.z[1]], mat: b.mat, look: b.look };
        });
        const map = { boxes, ground, bounds: cfg.bounds, spawn: cfg.spawn, openings, soldiers: list('soldiers'), trees: list('trees') };
        if (cfg.spawns) {
            const west = cfg.spawns.west;
            map.spawns = { west, east: cfg.spawns.east || (cfg.mirror ? west.map(turn) : []) };
            map.spawn = map.spawn || west[0];
        }
        return map;
    }

    // ---- building ----
    // The list, and with cfg.mirror each item (not `one`) turned half round.
    const both = (cfg, list) => cfg.mirror ? list.concat(list.filter(o => !o.one).map(turn)) : list;
    const SWAP = { x0: 'x1', x1: 'x0', z0: 'z1', z1: 'z0', '+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z', west: 'east', east: 'west' };
    // An item turned half round about the middle: spans and points negated,
    // walls and ways swapped, a side the other side, yaws turned.
    function turn(o) {
        if (Array.isArray(o)) return o.map(turn);
        if (!o || typeof o !== 'object') return o;
        const out = {};
        for (const k in o) {
            const v = o[k];
            if ((k === 'x' || k === 'z') && Array.isArray(v)) out[k] = [-v[1], -v[0]];
            else if ((k === 'x' || k === 'z' || k === 'at') && typeof v === 'number') out[k] = -v;
            else if (k === 'path') out[k] = v.map(([x, z]) => [-x, -z]);
            else if (k === 'yaw') out[k] = v > 0 ? v - 180 : v + 180;
            else if ((k === 'wall' || k === 'up' || k === 'side') && SWAP[v]) out[k] = SWAP[v];
            else out[k] = typeof v === 'object' ? turn(v) : v;
        }
        return out;
    }
    // A wall (a box, x by z, h high from y0) with openings cut through it
    // along its length; the pieces go into `out`.
    function cutWall(out, w, openings) {
        const along = w.x[1] - w.x[0] >= w.z[1] - w.z[0] ? 'x' : 'z', y0 = w.y0 || 0, top = y0 + w.h;
        const piece = (lo, hi, a, b) => {
            if (hi - lo < 1e-3 || b - a < 1e-3) return;
            const box = { ...w, y0: a, h: b - a };
            delete box.openings;
            box[along] = [lo, hi];
            out.push(box);
        };
        let s = w[along][0];
        for (const o of openings.slice().sort((p, q) => p.at - q.at)) {
            const lo = o.at - o.w / 2, hi = o.at + o.w / 2;
            piece(s, lo, y0, top);
            piece(lo, hi, y0, y0 + (o.sill || 0));
            piece(lo, hi, y0 + (o.top ?? w.h), top);
            s = hi;
        }
        piece(s, w[along][1], y0, top);
    }
    // A house: its walls (cut for its doors and windows), the roof slab, a
    // parapet round the roof if it has one, its floor; each opening also
    // goes into `openings` for the view ({ kind, wall, x, z, y0, y1, w, t,
    // n: outward [x, z], house: its index }).
    const NORMAL = { x0: [-1, 0], x1: [1, 0], z0: [0, -1], z1: [0, 1] };
    function house(out, ground, openings, h, index) {
        const t = h.t, [x0, x1] = h.x, [z0, z1] = h.z, look = { mat: h.mat || 'concrete', look: h.look };
        const span = { z0: { x: [x0, x1], z: [z0, z0 + t] }, z1: { x: [x0, x1], z: [z1 - t, z1] },
            x0: { x: [x0, x0 + t], z: [z0 + t, z1 - t] }, x1: { x: [x1 - t, x1], z: [z0 + t, z1 - t] } };
        const D = h.door, W = h.window;
        const cuts = { x0: [], x1: [], z0: [], z1: [] };
        for (const d of h.doors || []) cuts[d.wall].push({ kind: 'door', wall: d.wall, at: d.at, w: d.w || D[0], sill: 0, top: d.h || D[1] });
        for (const d of h.windows || []) cuts[d.wall].push({ kind: 'window', wall: d.wall, at: d.at, w: d.w || W[0], sill: d.sill ?? W[1], top: d.top ?? W[2] });
        for (const k in span) {
            cutWall(out, { ...span[k], h: h.h, ...look }, cuts[k]);
            for (const o of cuts[k]) {
                const n = NORMAL[k], mid = k[0] === 'x' ? (span[k].x[0] + span[k].x[1]) / 2 : (span[k].z[0] + span[k].z[1]) / 2;
                openings.push({ kind: o.kind, wall: k, x: k[0] === 'x' ? mid : o.at, z: k[0] === 'z' ? mid : o.at, y0: o.sill, y1: o.top, w: o.w, t, n, house: index });
            }
        }
        out.push({ x: [x0, x1], z: [z0, z1], y0: h.h, h: h.roof, mat: 'concrete', look: h.roofLook || 'roof' });
        if (h.parapet) {
            const P = h.parapet, y0 = h.h + h.roof, pt = P.t;
            const ps = { z0: { x: [x0, x1], z: [z0, z0 + pt] }, z1: { x: [x0, x1], z: [z1 - pt, z1] },
                x0: { x: [x0, x0 + pt], z: [z0 + pt, z1 - pt] }, x1: { x: [x1 - pt, x1], z: [z0 + pt, z1 - pt] } };
            for (const k in ps) cutWall(out, { ...ps[k], y0, h: P.h, ...look }, (P.gaps || []).filter(g => g.wall === k).map(g => ({ at: g.at, w: g.w, sill: 0, top: P.h + 1 })));
        }
        ground.push({ x: [x0 + t, x1 - t], z: [z0 + t, z1 - t], mat: 'concrete', look: h.floor || 'floor' });
    }
    // Solid steps: step i of n covers the i-th slice of the run from the
    // low end and stands to/n * i high.
    function stairs(out, s) {
        const ax = s.up[1], [a, b] = s[ax], n = s.steps, d = (b - a) / n, rising = s.up[0] === '+';
        for (let i = 1; i <= n; i++) {
            const lo = rising ? a + (i - 1) * d : b - i * d;
            out.push({ ...s, [ax]: [lo, lo + d], y0: 0, h: s.to * i / n, up: undefined, to: undefined, steps: undefined });
        }
    }

    // Nearest solid hit along a ray (unit d), or null, with the mat and look
    // of what it hits (and the box, if one). Ground counts as dirt, but on a
    // patch (cfg.ground) as that patch, the last listed where they overlap
    // (drawn on top).
    function raycast(map, o, d, maxT) {
        let best = null;
        if (d.y < -1e-6) {
            const t = -o.y / d.y;
            if (t > 0 && t < maxT) {
                const x = o.x + d.x * t, z = o.z + d.z * t;
                const g = map.ground.findLast(g => x >= g.x[0] && x <= g.x[1] && z >= g.z[0] && z <= g.z[1]);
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
