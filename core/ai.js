// The soldiers' minds (the third of the four steps in docs/design.md).
//
// A soldier sees what is in front of it (a cone, out to a range, nothing
// solid in between); noticing someone takes a moment, longer far off,
// shorter when they move or fire. It hears shots and footsteps, knows where
// a bullet that hit it or cracked past it came from, and what its team has
// seen. It walks the map by a grid (A*, smoothed), fights in the open
// (strafing, sometimes crouched) or from cover: a spot where the threat
// cannot see it hiding but can be seen standing up over the cover or
// leaning out round it, peeking and ducking in turn and reloading behind
// it. It shoots in bursts with an aim that starts off and settles, and its
// own recoil climbs and is pulled down like anyone's.
//
// Everything goes through the input the player's keys give
// (Soldiers.idle()) and the body's look angles, so the player and gun code
// run for it unchanged and an online player could take its place.
//
//   AI.brain(lane, { stay })   a soldier's brain: walk the lane's points
//                    out of the spawn, then go where the team last saw a
//                    foe, else to cover toward the other side (or, stay,
//                    hold there). Its state is u.ai.
//   AI.listen(world) after the bullets of a step (Sim.step): the step's
//                    shots and footsteps become noises; a bullet past a
//                    soldier's head puts it under fire.
//   AI.know(world)   the map as the soldiers know it (built once a map):
//                    free cells, cover cells, boxes bucketed for sight.
//   AI.clear, AI.path   sight between two points; a walk between two.
//
// world.ai is what they share: noises, what each team has seen (`intel`),
// cover spots claimed. Numbers in gameConfig.ai. No DOM, no three.js.
const AI = (() => {
    const SQ2 = Math.SQRT2;
    const wrap = a => ((a % 360) + 540) % 360 - 180;
    const yawTo = (p, x, z) => Math.atan2(-(x - p.x), -(z - p.z)) / M.RAD;
    const pick = (r, [a, b]) => a + (b - a) * r();
    const unitOf = (world, id) => world.units.find(u => u.id === id) || null;

    // ---- the map as the soldiers know it ----
    // Free cells: a body (its radius + margin) fits there on the ground,
    // clear of every box over its step height and under its head. Cover
    // cells: free cells within cover.reach of a box at least cover.minH
    // high standing on the ground. Boxes bucketed in squares for sight.
    function know(world) {
        const map = world.map;
        if (map.nav) return map.nav;
        const cfg = world.cfg, A = cfg.ai, P = cfg.player, c = A.cell, B = map.bounds;
        const x0 = B.x[0], z0 = B.z[0], nx = Math.ceil((B.x[1] - x0) / c), nz = Math.ceil((B.z[1] - z0) / c), n = nx * nz;
        const free = new Uint8Array(n), r = P.radius + A.margin;
        const cx = i => x0 + (i + 0.5) * c, cz = j => z0 + (j + 0.5) * c;
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
            const x = cx(i), z = cz(j);
            free[j * nx + i] = x > B.x[0] + r && x < B.x[1] - r && z > B.z[0] + r && z < B.z[1] - r ? 1 : 0;
        }
        // The cells whose centres lie within `grow` of a box's footprint.
        const cells = (b, grow, fn) => {
            const i0 = Math.max(0, Math.floor((b.min[0] - grow - x0) / c - 0.5)), i1 = Math.min(nx - 1, Math.ceil((b.max[0] + grow - x0) / c - 0.5));
            const j0 = Math.max(0, Math.floor((b.min[2] - grow - z0) / c - 0.5)), j1 = Math.min(nz - 1, Math.ceil((b.max[2] + grow - z0) / c - 0.5));
            for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
                const x = cx(i), z = cz(j);
                if (x + grow > b.min[0] && x - grow < b.max[0] && z + grow > b.min[2] && z - grow < b.max[2]) fn(j * nx + i, x, z);
            }
        };
        const walls = map.boxes.filter(b => b.max[1] > P.stepHeight + 1e-3 && b.min[1] < P.height);
        for (const b of walls) cells(b, r, k => { free[k] = 0; });
        // Next to a wall costs a little more, so paths keep off them.
        const cost = new Float32Array(n);
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
            if (!free[j * nx + i]) continue;
            for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
                const a = i + di, b = j + dj;
                if (a < 0 || b < 0 || a >= nx || b >= nz || !free[b * nx + a]) { cost[j * nx + i] = A.wallCost; }
            }
        }
        const cover = [], seen = new Uint8Array(n);
        for (const b of walls) {
            if (b.max[1] < A.cover.minH || b.min[1] > P.stepHeight) continue;
            // Every other cell each way: spots `cell` x 2 apart are plenty.
            cells(b, r + A.cover.reach, (k, x, z) => { if (free[k] && !seen[k] && (k % nx) % 2 === 0 && ((k / nx) | 0) % 2 === 0) { seen[k] = 1; cover.push({ x, z, i: k }); } });
        }
        const S = A.bucket, bx = Math.ceil((B.x[1] - x0) / S), bz = Math.ceil((B.z[1] - z0) / S);
        const buckets = Array.from({ length: bx * bz }, () => []);
        map.boxes.forEach((b, k) => {
            const i0 = M.clamp(Math.floor((b.min[0] - x0) / S), 0, bx - 1), i1 = M.clamp(Math.floor((b.max[0] - x0) / S), 0, bx - 1);
            const j0 = M.clamp(Math.floor((b.min[2] - z0) / S), 0, bz - 1), j1 = M.clamp(Math.floor((b.max[2] - z0) / S), 0, bz - 1);
            for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) buckets[j * bx + i].push(k);
        });
        map.nav = { x0, z0, c, nx, nz, free, cost, cover, S, bx, bz, buckets, boxes: map.boxes, mark: new Uint32Array(map.boxes.length), stamp: 0,
            g: new Float32Array(n), from: new Int32Array(n), closed: new Uint8Array(n) };
        return map.nav;
    }

    // Nothing solid between points a and b? (Bodies do not block sight.)
    const D = { x: 0, y: 0, z: 0 };
    function clear(K, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
        if (len < 1e-6) return true;
        D.x = dx / len; D.y = dy / len; D.z = dz / len;
        const stamp = ++K.stamp, S = K.S;
        // Through the buckets the segment's shadow on the ground crosses.
        let i = Math.floor((a.x - K.x0) / S), j = Math.floor((a.z - K.z0) / S);
        const si = dx > 0 ? 1 : dx < 0 ? -1 : 0, sj = dz > 0 ? 1 : dz < 0 ? -1 : 0;
        const ti = si ? S / Math.abs(dx) : Infinity, tj = sj ? S / Math.abs(dz) : Infinity;
        let ni = si > 0 ? ((i + 1) * S + K.x0 - a.x) / dx : si < 0 ? (i * S + K.x0 - a.x) / dx : Infinity;
        let nj = sj > 0 ? ((j + 1) * S + K.z0 - a.z) / dz : sj < 0 ? (j * S + K.z0 - a.z) / dz : Infinity;
        for (let guard = 0; guard < 512; guard++) {
            if (i >= 0 && i < K.bx && j >= 0 && j < K.bz) {
                for (const k of K.buckets[j * K.bx + i]) {
                    if (K.mark[k] === stamp) continue;
                    K.mark[k] = stamp;
                    const bx = K.boxes[k];
                    if (M.rayBox(a, D, bx.min, bx.max, len)) return false;
                }
            }
            if (ni > 1 && nj > 1) break;
            if (ni < nj) { i += si; ni += ti; } else { j += sj; nj += tj; }
        }
        return true;
    }

    // ---- walking ----
    const cellOf = (K, x, z) => {
        const i = Math.floor((x - K.x0) / K.c), j = Math.floor((z - K.z0) / K.c);
        return i < 0 || j < 0 || i >= K.nx || j >= K.nz ? -1 : j * K.nx + i;
    };
    const isFree = (K, x, z) => { const k = cellOf(K, x, z); return k >= 0 && K.free[k] === 1; };
    const centre = (K, k) => ({ x: K.x0 + ((k % K.nx) + 0.5) * K.c, z: K.z0 + (((k / K.nx) | 0) + 0.5) * K.c });
    // The free cell nearest (x, z), within `max` cells, or -1.
    function nearestFree(K, x, z, max = 8) {
        const i0 = Math.floor((x - K.x0) / K.c), j0 = Math.floor((z - K.z0) / K.c);
        for (let r = 0; r <= max; r++) {
            let best = -1, bd = Infinity;
            for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
                if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || i < 0 || j < 0 || i >= K.nx || j >= K.nz) continue;
                const k = j * K.nx + i;
                if (!K.free[k]) continue;
                const q = centre(K, k), d = (q.x - x) ** 2 + (q.z - z) ** 2;
                if (d < bd) { bd = d; best = k; }
            }
            if (best >= 0) return best;
        }
        return -1;
    }
    // Is the straight walk from a to b on free cells (looked at every third of a cell)?
    function walkable(K, ax, az, bx, bz) {
        const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (K.c / 3));
        for (let s = 0; s <= n; s++) { const t = n ? s / n : 0; if (!isFree(K, ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
        return true;
    }
    // A* over the free cells (no corner cut; the distance left weighed a
    // little over the way come, which finds a near-best path much sooner),
    // then straightened: waypoints [{ x, z }] ending at (tx, tz) (or the
    // free cell nearest it), or null.
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
    function path(K, sx, sz, tx, tz, limit = 30000, greed = 1.5) {
        const s = nearestFree(K, sx, sz), t = nearestFree(K, tx, tz);
        if (s < 0 || t < 0) return null;
        const end = cellOf(K, tx, tz) === t ? { x: tx, z: tz } : centre(K, t);
        if (s === t) return [end];
        const nx = K.nx, ti = t % nx, tj = (t / nx) | 0, g = K.g, from = K.from, closed = K.closed, free = K.free;
        g.fill(Infinity); closed.fill(0);
        const h = k => { const a = Math.abs((k % nx) - ti), b = Math.abs(((k / nx) | 0) - tj); return (a + b + (SQ2 - 2) * Math.min(a, b)) * greed; };
        const heap = K.heap || (K.heap = { ids: new Int32Array(1 << 16), keys: new Float32Array(1 << 16), n: 0 });
        heap.n = 0;
        push(heap, s, h(s));
        g[s] = 0;
        let found = false;
        for (let guard = 0; heap.n && guard < limit; guard++) {
            const cur = pop(heap);
            if (cur === t) { found = true; break; }
            if (closed[cur]) continue;
            closed[cur] = 1;
            const ci = cur % nx, cj = (cur / nx) | 0;
            for (let d = 0; d < 8; d++) {
                const i = ci + DI[d], j = cj + DJ[d];
                if (i < 0 || j < 0 || i >= nx || j >= K.nz) continue;
                const k = j * nx + i;
                if (!free[k] || closed[k]) continue;
                if (d >= 4 && (!free[cj * nx + i] || !free[j * nx + ci])) continue;
                const ng = g[cur] + (d >= 4 ? SQ2 : 1) + K.cost[k];
                if (ng < g[k]) { g[k] = ng; from[k] = cur; push(heap, k, ng + h(k)); }
            }
        }
        if (!found) return null;
        const pts = [];
        for (let k = t; k !== s; k = from[k]) pts.push(centre(K, k));
        pts.reverse();
        pts[pts.length - 1] = end;
        // Skip the waypoints a body can walk straight past.
        const out = [];
        let ax = sx, az = sz;
        for (let i = 0; i < pts.length;) {
            let j = Math.min(pts.length - 1, i + 30);
            while (j > i && !walkable(K, ax, az, pts[j].x, pts[j].z)) j--;
            out.push(pts[j]); ax = pts[j].x; az = pts[j].z; i = j + 1;
        }
        return out;
    }
    // A binary heap in two typed arrays (grown when full).
    function push(H, id, key) {
        if (H.n === H.ids.length) {
            const ids = new Int32Array(H.n * 2), keys = new Float32Array(H.n * 2);
            ids.set(H.ids); keys.set(H.keys); H.ids = ids; H.keys = keys;
        }
        const ids = H.ids, keys = H.keys;
        let i = H.n++;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (keys[p] <= key) break;
            ids[i] = ids[p]; keys[i] = keys[p]; i = p;
        }
        ids[i] = id; keys[i] = key;
    }
    function pop(H) {
        const ids = H.ids, keys = H.keys, top = ids[0], n = --H.n, lid = ids[n], lk = keys[n];
        if (n) {
            let i = 0;
            for (;;) {
                let c = 2 * i + 1;
                if (c >= n) break;
                if (c + 1 < n && keys[c + 1] < keys[c]) c++;
                if (keys[c] >= lk) break;
                ids[i] = ids[c]; keys[i] = keys[c]; i = c;
            }
            ids[i] = lid; keys[i] = lk;
        }
        return top;
    }
    const pathLength = (p, pts) => { let d = 0, x = p.x, z = p.z; for (const q of pts) { d += Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; } return d; };

    // ---- what they share ----
    function shared(world) {
        if (world.ai) return world.ai;
        const sp = world.map.spawns, mean = l => ({ x: l.reduce((s, q) => s + q.x, 0) / l.length, z: l.reduce((s, q) => s + q.z, 0) / l.length });
        const home = sp ? [mean(sp.west), mean(sp.east)] : null;
        world.ai = { noises: [], intel: [new Map(), new Map()], claims: new Map(), home, budget: world.cfg.ai.move.budget };
        return world.ai;
    }
    // Shots and footsteps of this step heard; bullets past a head.
    function listen(world) {
        const W = world.ai;
        if (!W) return;
        const A = world.cfg.ai, H = A.hear, now = world.time, P = world.cfg.player;
        W.budget = A.move.budget;
        W.noises = W.noises.filter(n => now - n.t < H.keep);
        for (const e of world.events) {
            if (e.type !== 'shot' && e.type !== 'step') continue;
            const by = e.actor ? unitOf(world, e.actor) : world.me;
            if (!by || !by.body || !by.alive) continue;
            const x = by.body.x, z = by.body.z;
            if (e.type === 'step') { W.noises.push({ t: now, by, x, z, r: H.step[e.sprint ? 1 : 0] }); continue; }
            const slot = by.arsenal.slots.find(s => s.id === e.weapon), quiet = !!slot && slot.parts.muzzle === 'supp';
            W.noises.push({ t: now, by, x, z, r: H.shot[quiet ? 1 : 0], shot: true });
            if (!e.from || !e.end) continue;
            for (const v of world.units) {
                if (!v.ai || !v.alive || !Soldiers.foes(by, v)) continue;
                const h = Player.eye(v.body, P);
                if (segDist(h, e.from, e.end) < A.fire.near) { v.ai.fireT = now; v.ai.fireBy = by; }
            }
        }
    }
    function segDist(p, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l2 = dx * dx + dy * dy + dz * dz;
        const t = l2 ? M.clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / l2, 0, 1) : 0;
        return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y, a.z + dz * t - p.z);
    }

    // The middle of a soldier's head or body zone now, in the world.
    function zonePoint(world, f, which) {
        const z = Soldiers.zones(world, f).find(q => q.zone === which), p = f.body, y = p.yaw * M.RAD;
        const lx = (z.min[0] + z.max[0]) / 2, ly = (z.min[1] + z.max[1]) / 2, lz = (z.min[2] + z.max[2]) / 2;
        return { x: p.x + Math.cos(y) * lx - Math.sin(y) * lz, y: p.y + ly, z: p.z - Math.sin(y) * lx - Math.cos(y) * lz };
    }

    // ---- the brain ----
    // o.stay: once its lane is walked it holds there (a sentry) instead of
    // roaming.
    function brain(lane, o = {}) {
        const b = { lane: (lane || []).map(([x, z]) => ({ x, z })), stay: !!o.stay, body: null };
        return (world, u, dt) => think(world, u, b, dt);
    }
    // A new life: everything forgotten but the lane (from its second point,
    // the first being where it first stood up).
    function reset(world, u, b) {
        release(world, b);
        const now = world.time;
        Object.assign(b, {
            body: u.body, laneI: Math.min(1, b.lane.length), roam: null, roamT: 0,
            path: null, pathGoal: null, pathT: 0, stuck: 0, aside: 0, way: 1,
            know: new Map(), senseT: now + (u.id % 7) * 0.014, sensedAt: now, noiseT: now,
            hitT: u.lastHit ? u.lastHit.t : -1, hurtT: -1e9, fireT: -1e9, fireSeen: -1e9, fireBy: null, calmT: now, glance: null,
            target: null, lost: null, lostT: -1e9, acqT: 0, react: 0, err: { y: 0, p: 0 }, errDir: { y: 0, p: 0 }, errT: 0,
            burst: 0, pauseT: 0, shots: u.stats.shots, head: false,
            cover: null, coverTry: 0, openCrouch: false, wantCover: false, strafe: 1, strafeT: 0, strafeOn: false, mode: 'advance'
        });
        u.ai = b;
    }
    function release(world, b) {
        if (b.cover && world.ai) world.ai.claims.delete(b.cover.i);
        b.cover = null;
    }

    function think(world, u, b, dt) {
        shared(world);
        if (u.body !== b.body) reset(world, u, b);
        const A = world.cfg.ai, P = world.cfg.player, p = u.body, now = world.time, inp = Soldiers.idle();
        const fired = u.stats.shots - b.shots;
        b.shots = u.stats.shots;
        if (now >= b.senseT) { sense(world, u, b, Math.max(dt, now - b.sensedAt)); b.sensedAt = now; b.senseT = now + A.sense; }
        target(world, u, b);
        const tgt = b.target, threat = tgt ? b.know.get(tgt.id) : freshest(b, now, A.memory);
        if (threat) b.calmT = now;
        const w = Weapons.current(u.view), def = w.def, act = u.arsenal.action;
        const hurt = now - b.hurtT < A.cover.hurt || now - b.fireT < A.cover.hurt;
        const dist = tgt ? Math.hypot(tgt.body.x - p.x, tgt.body.z - p.z) : threat ? Math.hypot(threat.x - p.x, threat.z - p.z) : 0;
        // What to do this step: where to go, how, how to stand, where to look.
        const plan = { goal: null, stop: undefined, dir: null, pace: 1, sprint: false, crouch: false, lean: 0, ads: false, face: null, shoot: false };

        // Cover: look for one when hit or shot at, low on health, reloading
        // or (as some do) once the fight starts a way off.
        if (b.cover && (!threat || tgt && dist < A.cover.close)) release(world, b);
        if (!b.cover && threat && now >= b.coverTry && world.ai.budget > 0 &&
            (hurt || u.hp < A.cover.low || tgt && (b.wantCover && dist > A.cover.near || act.type === 'reload'))) {
            b.coverTry = now + pick(u.rand, A.cover.retry);
            const C = findCover(world, u, b, threat);
            if (C) { b.cover = C; world.ai.claims.set(C.i, u.id); }
        }
        if (b.cover) { b.mode = 'cover'; atCover(world, u, b, plan, threat, tgt, hurt, w, def); }
        else if (tgt) { b.mode = 'fight'; inOpen(world, u, b, plan, tgt, dist, dt); }
        else if (threat) {
            // Where it was seen or heard: go and look, gun up toward it.
            b.mode = 'search';
            plan.goal = threat; plan.pace = A.move.search; plan.face = { x: threat.x, y: threat.y, z: threat.z };
            if (Math.hypot(threat.x - p.x, threat.z - p.z) < A.move.found) b.know.delete(threat.id);
        } else {
            b.mode = 'advance';
            if (b.laneI < b.lane.length) {
                plan.goal = b.lane[b.laneI];
                if (Math.hypot(plan.goal.x - p.x, plan.goal.z - p.z) < A.move.reach * 2) b.laneI++;
            } else if (b.stay) {
                // Holds at the lane's end.
                if (b.lane.length) plan.goal = b.lane[b.lane.length - 1];
            } else {
                if (!b.roam || now > b.roamT || Math.hypot(b.roam.x - p.x, b.roam.z - p.z) < A.move.reach * 2) {
                    b.roam = roam(world, u, b); b.roamT = now + pick(u.rand, A.roam.keep);
                }
                plan.goal = b.roam;
            }
            plan.sprint = now - b.calmT > A.move.calm;
        }
        // Something half seen: it looks that way (walking, not running).
        if (!tgt && b.glance && now - b.glance.t < A.recall && b.mode !== 'cover') { plan.face = b.glance; plan.sprint = false; }

        // Reload when empty, when low with nothing in sight, and behind cover.
        const full = Weapons.fullMag(def);
        if (act.type === 'idle' && w.mag < full &&
            (w.mag === 0 || !tgt && w.mag <= def.mag * A.reload || b.cover && b.cover.phase === 'hide' && w.mag <= def.mag * A.cover.reload)) inp.reload = true;

        // Moving: along the path, or straight (strafing).
        let mx = 0, mz = 0;
        if (plan.goal) {
            const s = steer(world, u, b, plan.goal.x, plan.goal.z, dt, plan.stop);
            if (!s) { if (b.cover && b.cover.phase === 'go') release(world, b); else if (b.mode === 'advance') b.roam = null; else if (threat) b.know.delete(threat.id); }
            else {
                mx = s.x; mz = s.z;
                if (plan.sprint && s.left < A.move.sprint) plan.sprint = false;
            }
        } else if (plan.dir) { mx = plan.dir.x; mz = plan.dir.z; b.path = null; }

        // Looking: at the target as it means to aim, at a point, or the way it walks.
        let aimY = p.yaw, aimP = p.pitch, gain = A.aim.look, onTarget = false, aimPt = null;
        const eye = Player.eye(p, P);
        if (plan.shoot && tgt) {
            // Led a little on its way (what the turn lags behind it).
            aimPt = zonePoint(world, tgt, b.head ? 'head' : 'body');
            aimPt.x += (tgt.body.vx - p.vx) * A.aim.lead; aimPt.z += (tgt.body.vz - p.vz) * A.aim.lead;
            const e = drift(world, u, b, tgt, dt);
            aimY = yawFrom(eye, aimPt) + e.y; aimP = pitchFrom(eye, aimPt) + e.p; gain = A.aim.gain;
            onTarget = true;
        } else if (plan.face) {
            aimY = yawFrom(eye, plan.face); aimP = pitchFrom(eye, plan.face) - A.aim.low;
        } else if (mx || mz) {
            aimY = Math.atan2(-mx, -mz) / M.RAD; aimP = -A.aim.low;
        }
        if (plan.sprint) { aimY = mx || mz ? Math.atan2(-mx, -mz) / M.RAD : aimY; aimP = 0; }
        turn(world, u, aimY, aimP, dt, gain);

        // The move in the body's own frame, after the turn.
        const y = p.yaw * M.RAD;
        const f = -mx * Math.sin(y) - mz * Math.cos(y), s = mx * Math.cos(y) - mz * Math.sin(y);
        inp.move.f = f * plan.pace; inp.move.s = s * plan.pace;
        inp.sprint = plan.sprint && f > 0.7;
        inp.crouch = plan.crouch && !inp.sprint;
        inp.lean = inp.sprint ? 0 : plan.lean;
        inp.ads = plan.ads && !inp.sprint;

        // The trigger: once it has reacted, is on its point, can see it and
        // no teammate is in the way.
        if (onTarget && !inp.sprint && !p.sprinting && now >= b.react) {
            const off = Math.hypot(wrap(aimY - p.yaw), aimP - p.pitch), size = Math.atan2(0.25, Math.max(1, dist)) / M.RAD;
            if (off < A.aim.cone + size && clear(know(world), eye, aimPt) && !friendIn(world, u, eye, aimPt)) trigger(world, u, b, def, dist, inp, fired);
            else hold(b, fired, world, u, dist);
        } else hold(b, fired, world, u, dist);
        return inp;
    }

    // ---- senses ----
    function sense(world, u, b, dt) {
        const A = world.cfg.ai, K = know(world), P = world.cfg.player, p = u.body, now = world.time, W = shared(world);
        const eye = Player.eye(p, P);
        for (const f of world.units) {
            if (!f.alive || !Soldiers.foes(u, f)) continue;
            const fp = f.body, d = Math.hypot(fp.x - p.x, fp.z - p.z), off = Math.abs(wrap(yawTo(p, fp.x, fp.z) - p.yaw));
            let k = b.know.get(f.id), vis = false;
            if (d < A.sight && (off < A.fov / 2 || d < A.near)) vis = clear(K, eye, zonePoint(world, f, 'head')) || clear(K, eye, zonePoint(world, f, 'body'));
            if (vis) {
                if (!k) { k = { id: f.id, notice: 0, t: -1e9, err: Infinity, x: fp.x, y: 0, z: fp.z, vis: false, spotted: false }; b.know.set(f.id, k); }
                let rate = 1 / (A.notice[0] + d * A.notice[1]);
                if (Math.hypot(fp.vx, fp.vz) > 1) rate *= A.moving;
                if (W.noises.some(n => n.by === f && n.shot && now - n.t < 0.6)) rate *= A.firing;
                if (off > A.fov / 4) rate *= A.side;
                // One it had in sight a moment ago is known again at once.
                k.notice = k.spotted && now - k.t < A.recall ? 1 : Math.min(1, k.notice + rate * dt);
                k.vis = k.notice >= 1;
                // Half seen: it looks that way.
                if (!k.vis && k.notice >= A.glance) b.glance = { x: fp.x, y: Player.eye(fp, P).y, z: fp.z, t: now };
                if (k.vis) {
                    k.spotted = true; k.t = now; k.err = 0; k.x = fp.x; k.z = fp.z; k.y = Player.eye(fp, P).y;
                    if (u.team >= 0) W.intel[u.team].set(f.id, { x: fp.x, z: fp.z, t: now });
                }
            } else if (k) { k.vis = false; if (!k.spotted || now - k.t > A.recall) k.notice = Math.max(0, k.notice - dt / A.forget); }
        }
        for (const [id, k] of b.know) {
            const f = unitOf(world, id);
            if (!f || !f.alive || !k.vis && now - k.t > A.memory && k.notice <= 0) b.know.delete(id);
        }
        // Heard: shots and steps of foes within their reach.
        for (const n of W.noises) {
            if (n.t <= b.noiseT || !n.by.alive || !Soldiers.foes(u, n.by)) continue;
            const d = Math.hypot(n.x - p.x, n.z - p.z);
            if (d <= n.r) heard(world, u, b, n.by, n.x, n.z, d, n.shot ? A.hear.notice[1] : A.hear.notice[0]);
        }
        b.noiseT = now;
        // A bullet cracked past: it knows roughly where from; hit: exactly.
        if (b.fireT > b.fireSeen) {
            b.fireSeen = b.fireT;
            const by = b.fireBy;
            if (by && by.alive) heard(world, u, b, by, by.body.x, by.body.z, Math.hypot(by.body.x - p.x, by.body.z - p.z), A.hear.notice[2]);
        }
        const h = u.lastHit;
        if (h && h.t !== b.hitT) {
            b.hitT = h.t; b.hurtT = now;
            const by = unitOf(world, h.by);
            if (by && by.alive && h.from && Soldiers.foes(u, by)) heard(world, u, b, by, h.from.x, h.from.z, 0, A.hear.notice[2]);
        }
    }
    // Something of foe f heard (or felt) from (x, z), d away: where it is
    // is known to within d * hear.guess (unless it knows better from the
    // last moment), and it is that much noticed.
    function heard(world, u, b, f, x, z, d, notice) {
        const A = world.cfg.ai, e = d * A.hear.guess, r = u.rand, now = world.time;
        let k = b.know.get(f.id);
        if (!k) { k = { id: f.id, notice: 0, t: -1e9, err: Infinity, x, y: 0, z, vis: false, spotted: false }; b.know.set(f.id, k); }
        if (!k.vis && (e <= k.err || now - k.t > A.sense * 3)) {
            k.x = x + (r() * 2 - 1) * e; k.z = z + (r() * 2 - 1) * e; k.y = f.body.y + world.cfg.player.eye; k.t = now; k.err = e;
        }
        k.notice = Math.max(k.notice, notice);
    }
    // The freshest foe known (seen or heard) within `memory` s.
    function freshest(b, now, memory) {
        let best = null;
        for (const k of b.know.values()) if (now - k.t <= memory && (!best || k.t > best.t)) best = k;
        return best;
    }
    // Whom to fight: the nearest foe in sight (or out of it less than
    // `keep` s: one that stepped behind a pole is still followed), the one
    // it fights already or the one that just hit it counted nearer.
    function target(world, u, b) {
        const A = world.cfg.ai, p = u.body, now = world.time, r = u.rand;
        let tgt = null, best = Infinity;
        for (const k of b.know.values()) {
            if (!k.vis && !(k.spotted && now - k.t < A.keep)) continue;
            const f = unitOf(world, k.id);
            if (!f || !f.alive) continue;
            let s = Math.hypot(f.body.x - p.x, f.body.z - p.z);
            if (f === b.target) s -= A.stick;
            if (u.lastHit && u.lastHit.by === f.id && now - u.lastHit.t < 3) s -= A.stick * 2;
            if (s < best) { best = s; tgt = f; }
        }
        if (tgt === b.target) return;
        if (b.target) { b.lost = b.target; b.lostT = now; }
        b.target = tgt;
        b.burst = 0;
        if (!tgt) return;
        // Back on one it lost a moment ago: its aim is nearly settled.
        const again = b.lost === tgt && now - b.lostT < A.recall;
        b.acqT = again ? now - A.aim.settle : now;
        b.react = now + (again ? A.react[0] * 0.5 : pick(r, A.react));
        b.errT = 0;
        b.openCrouch = r() < A.open.crouch;
        b.wantCover = r() < A.cover.chance;
    }

    // ---- aim and trigger ----
    const yawFrom = (e, q) => Math.atan2(-(q.x - e.x), -(q.z - e.z)) / M.RAD;
    const pitchFrom = (e, q) => Math.atan2(q.y - e.y, Math.hypot(q.x - e.x, q.z - e.z)) / M.RAD;
    function turn(world, u, yaw, pitch, dt, gain) {
        const p = u.body, rate = world.cfg.soldiers.turn * dt, k = M.expK(dt, gain);
        Player.look(p, world.cfg.player, M.clamp(wrap(yaw - p.yaw) * k, -rate, rate), M.clamp((pitch - p.pitch) * k, -rate, rate));
    }
    // How far off it means to aim (degrees, yaw and pitch): `first` when it
    // starts on a target, settling to `track`; more while it moves, while
    // the target crosses its view, just after a hit; drifting one way then
    // another.
    function drift(world, u, b, tgt, dt) {
        const AM = world.cfg.ai.aim, p = u.body, q = tgt.body, now = world.time, r = u.rand;
        b.errT -= dt;
        if (b.errT <= 0) { const a = r() * Math.PI * 2; b.errDir = { y: Math.cos(a), p: Math.sin(a) * AM.flat }; b.errT = pick(r, AM.wander); }
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1;
        const cross = Math.abs((q.vx - p.vx) * dz - (q.vz - p.vz) * dx) / d;
        let mag = AM.track + (AM.first - AM.track) * Math.exp(-(now - b.acqT) / AM.settle);
        mag *= 1 + AM.move * Math.min(1, Math.hypot(p.vx, p.vz) / world.cfg.player.walk) + AM.cross * cross;
        if (now - b.hurtT < AM.flinchT) mag += AM.flinch;
        const k = M.expK(dt, AM.ease);
        b.err.y += (b.errDir.y * mag - b.err.y) * k; b.err.p += (b.errDir.p * mag - b.err.p) * k;
        return b.err;
    }
    // A teammate (the player too) near the line of fire, short of the aim point?
    function friendIn(world, u, eye, pt) {
        const len = Math.hypot(pt.x - eye.x, pt.y - eye.y, pt.z - eye.z);
        for (const v of world.units) {
            if (v === u || !v.alive || Soldiers.foes(u, v)) continue;
            const c = { x: v.body.x, y: v.body.y + 1.1, z: v.body.z };
            if (Math.hypot(c.x - eye.x, c.z - eye.z) < len && segDist(c, eye, pt) < world.cfg.ai.friend) return true;
        }
        return false;
    }
    // Bursts by distance, a pause between; a pistol shot by shot.
    function trigger(world, u, b, def, d, inp, fired) {
        const B = world.cfg.ai.burst, r = u.rand, now = world.time;
        if (def.mode === 'auto') {
            if (b.burst > 0) { b.burst -= fired; if (b.burst <= 0) b.pauseT = now + pick(r, B.pause) * (1 + d / B.slow); }
            if (b.burst <= 0 && now >= b.pauseT) {
                b.burst = Math.round(pick(r, d < B.range[0] ? B.near : d < B.range[1] ? B.mid : B.far));
                b.head = r() < world.cfg.ai.aim.head;
            }
            inp.fire = b.burst > 0;
        } else if (now >= b.pauseT) {
            inp.firePressed = true;
            b.pauseT = now + pick(r, B.semi) * (1 + d / B.slow);
            b.head = r() < world.cfg.ai.aim.head;
        }
    }
    // Not firing this step: a burst cut short counts as done.
    function hold(b, fired, world, u, d) {
        if (b.burst > 0) {
            b.burst -= fired;
            if (b.burst > 0) { b.burst = 0; b.pauseT = world.time + pick(u.rand, world.cfg.ai.burst.pause) * (1 + d / world.cfg.ai.burst.slow); }
        }
    }

    // ---- fighting ----
    // In the open: stand (or crouch) and shoot, stepping side to side now
    // and then; closing in on one too far off to hit.
    function inOpen(world, u, b, plan, tgt, d, dt) {
        const A = world.cfg.ai, O = A.open, p = u.body, r = u.rand, K = know(world);
        plan.shoot = true;
        plan.ads = d > A.adsNear;
        plan.crouch = b.openCrouch && d > O.close;
        if (d > O.far) { plan.goal = { x: tgt.body.x, z: tgt.body.z }; plan.pace = A.move.search; return; }
        b.strafeT -= dt;
        if (b.strafeT <= 0) { b.strafe = r() < 0.5 ? -1 : 1; b.strafeT = pick(r, O.strafeT); b.strafeOn = r() < O.strafe; }
        if (plan.crouch || !b.strafeOn) return;
        const dx = tgt.body.x - p.x, dz = tgt.body.z - p.z, l = Math.hypot(dx, dz) || 1;
        let sx = -dz / l * b.strafe, sz = dx / l * b.strafe;
        if (!walkable(K, p.x, p.z, p.x + sx * 1.2, p.z + sz * 1.2)) { b.strafe = -b.strafe; sx = -sx; sz = -sz; }
        plan.dir = { x: sx, z: sz };
        plan.pace = O.pace;
    }
    // At cover: get there (sprinting when hurt), then hide and peek in turn,
    // shooting while it peeks; leave when the spot no longer hides it from
    // the threat, when it is hit there, or when nothing shows for a while.
    function atCover(world, u, b, plan, threat, tgt, hurt, w, def) {
        const A = world.cfg.ai, CV = A.cover, C = b.cover, p = u.body, now = world.time, r = u.rand;
        const d = Math.hypot(C.x - p.x, C.z - p.z);
        if (C.phase === 'go') {
            // Hurt (or nothing in sight), it runs for it; else it walks
            // there shooting.
            plan.goal = C; plan.stop = CV.at;
            plan.sprint = (!tgt || hurt) && d > CV.dash;
            if (tgt && !plan.sprint) { plan.shoot = true; plan.ads = true; }
            else if (!plan.sprint) plan.face = { x: threat.x, y: threat.y, z: threat.z };
            if (d < CV.at * 1.5) { C.phase = 'hide'; C.until = now + pick(r, CV.hide); C.since = now; C.hold = now + pick(r, CV.hold); C.check = now; }
            else if (now - C.at > CV.give) release(world, b);
            return;
        }
        // Pushed off the spot: back onto it.
        if (d > CV.at * 2) { plan.goal = C; plan.stop = CV.at; plan.pace = 0.6; }
        plan.face = { x: threat.x, y: threat.y - 0.35, z: threat.z };
        const busy = u.arsenal.action.type === 'reload' || u.arsenal.action.type === 'draw';
        if (C.phase === 'hide') {
            plan.crouch = C.hide.crouch; plan.lean = C.hide.lean;
            if (now >= C.until && !busy) { C.phase = 'peek'; C.until = now + pick(r, CV.peek); }
            // Hit while hidden, or in the threat's sight where it hides: not
            // hidden here.
            if (b.hurtT > C.since + 0.3) { release(world, b); b.coverTry = now; return; }
            if (now >= C.check && now - C.since > 0.4 && Math.abs(p.lean) < 0.05) {
                C.check = now + A.sense;
                if (exposed(world, p, C.hide.crouch, threat)) { release(world, b); b.coverTry = now; return; }
            }
            // Held a while unhurt: up to cover nearer the threat.
            if (now >= C.hold && !hurt && !busy && u.hp >= CV.low && w.mag > def.mag * CV.reload && world.ai.budget > 0) {
                const cur = Math.hypot(C.x - threat.x, C.z - threat.z);
                const N = cur > CV.best[0] + CV.step * 0.5 ? findCover(world, u, b, threat, cur - CV.step) : null;
                if (N) { release(world, b); b.cover = N; world.ai.claims.set(N.i, u.id); return; }
                C.hold = now + pick(r, CV.hold) * 0.5;
            }
        } else {
            plan.crouch = C.peek.crouch; plan.lean = C.peek.lean; plan.ads = true; plan.shoot = !!tgt;
            if (now >= C.until || w.mag === 0 || busy) { C.phase = 'hide'; C.until = now + pick(r, CV.hide); C.since = now; }
        }
        // The threat moved a way, or where it is became better known: still
        // hidden from it?
        if (Math.hypot(threat.x - C.from.x, threat.z - C.from.z) > CV.shift || threat.err < C.err - 0.5) {
            const j = judge(world, C, threat);
            if (!j) { release(world, b); b.coverTry = now; return; }
            Object.assign(C, j); C.from = { x: threat.x, z: threat.z }; C.err = threat.err;
        }
        if (now - threat.t > CV.wait) release(world, b);
    }

    // ---- cover ----
    // How spot c serves against threat T (its eye { x, y, z }): hidden
    // crouched (low cover) or standing (a wall), and a way to see T's
    // chest from it: standing up, or leaning out (left or right) as it
    // hides; null if none.
    function judge(world, c, T) {
        const K = know(world), P = world.cfg.player, L = P.lean, CV = world.cfg.ai.cover;
        const at = (y, dx = 0, dz = 0) => ({ x: c.x + dx, y, z: c.z + dz });
        const hidden = ys => ys.every(y => !clear(K, T, at(y)));
        if (!hidden(CV.lowY)) return null;
        const tall = hidden(CV.tallY), chest = { x: T.x, y: T.y - 0.35, z: T.z };
        if (!tall && clear(K, at(P.crouchEye), chest)) return { hide: { crouch: true, lean: 0 }, peek: { crouch: true, lean: 0 } };
        if (!tall && clear(K, at(P.eye), chest)) return { hide: { crouch: true, lean: 0 }, peek: { crouch: false, lean: 0 } };
        // Leaning out: the eye L.side to the side, facing T.
        const fx = T.x - c.x, fz = T.z - c.z, fl = Math.hypot(fx, fz) || 1, rx = -fz / fl, rz = fx / fl;
        const crouch = !tall, ey = (crouch ? P.crouchEye : P.eye) - L.down;
        for (const l of c.i % 2 ? [1, -1] : [-1, 1]) {
            if (!clear(K, at(ey), at(ey, rx * (L.side + L.clear) * l, rz * (L.side + L.clear) * l))) continue;
            if (clear(K, at(ey, rx * L.side * l, rz * L.side * l), chest)) return { hide: { crouch, lean: 0 }, peek: { crouch, lean: l } };
        }
        return null;
    }
    // Whether the threat's eye T sees a body at p hiding crouched (its
    // lowY heights) or standing (tallY).
    function exposed(world, p, crouch, T) {
        const CV = world.cfg.ai.cover, K = know(world);
        return (crouch ? CV.lowY : CV.tallY).some(y => clear(K, { x: T.x, y: T.y, z: T.z }, { x: p.x, y: p.y + y, z: p.z }));
    }
    // The best cover from the threat within cover.radius: hidden from it
    // and able to see it, at a good distance from it (no farther than
    // `within`, moving up), near, not taken by a teammate, not in sight of
    // other foes it knows of; reached by a path not much longer than the
    // straight way.
    function findCover(world, u, b, threat, within = Infinity) {
        const A = world.cfg.ai, CV = A.cover, K = know(world), W = shared(world), p = u.body, r = u.rand, now = world.time;
        const T = { x: threat.x, y: threat.y, z: threat.z };
        // Spots taken: claimed by a teammate, or with someone standing there.
        const taken = [...W.claims].filter(([, id]) => id !== u.id).map(([i]) => centre(K, i));
        const bodies = world.units.filter(v => v !== u && v.alive).map(v => v.body);
        const list = [];
        for (const c of K.cover) {
            const ds = Math.hypot(c.x - p.x, c.z - p.z);
            if (ds > CV.radius) continue;
            const dt = Math.hypot(c.x - T.x, c.z - T.z);
            if (dt < CV.best[0] * 0.6 || dt > within) continue;
            if (taken.some(q => Math.hypot(q.x - c.x, q.z - c.z) < CV.keep) || bodies.some(q => Math.hypot(q.x - c.x, q.z - c.z) < CV.room)) continue;
            list.push({ c, s: ds + Math.max(0, CV.best[0] - dt) * 2 + Math.max(0, dt - CV.best[1]) * 0.5 + r() * 1.5 });
        }
        list.sort((a, q) => a.s - q.s);
        const others = [...b.know.values()].filter(k => k !== threat && now - k.t < A.memory);
        const good = [];
        for (let n = 0; n < Math.min(CV.tries, list.length) && good.length < 3; n++) {
            const { c, s } = list[n], j = judge(world, c, T);
            if (!j) continue;
            let score = s;
            for (const k of others) if (clear(K, { x: k.x, y: k.y, z: k.z }, { x: c.x, y: 0.95, z: c.z })) score += CV.seen;
            good.push({ c, j, score });
        }
        good.sort((a, q) => a.score - q.score);
        for (const { c, j } of good.slice(0, 2)) {
            if (W.budget <= 0) break;
            W.budget--;
            const pts = path(K, p.x, p.z, c.x, c.z, A.move.limit);
            if (!pts || pathLength(p, pts) > Math.hypot(c.x - p.x, c.z - p.z) * CV.detour + 3) continue;
            return { x: c.x, z: c.z, i: c.i, ...j, phase: 'go', at: now, from: { x: T.x, z: T.z }, err: threat.err ?? 0 };
        }
        return null;
    }

    // ---- walking a path ----
    // The way to go (on the ground: a unit vector, shorter on the last
    // metres, zero within `stop` of the goal) toward (gx, gz), and how far
    // it is: { x, z, left }; null if there is no way.
    function steer(world, u, b, gx, gz, dt, stop = world.cfg.ai.move.reach * 0.6) {
        const MV = world.cfg.ai.move, K = know(world), p = u.body, now = world.time, r = u.rand;
        // A new path when the goal moved a way or the old one is stale, as
        // the step's budget of searches allows (else on along the old one).
        const W = shared(world);
        if (!b.path || !b.pathGoal || Math.hypot(gx - b.pathGoal.x, gz - b.pathGoal.z) > MV.regoal || now >= b.pathT) {
            if (W.budget > 0) {
                W.budget--;
                b.path = path(K, p.x, p.z, gx, gz, MV.limit);
                b.pathGoal = { x: gx, z: gz }; b.pathT = now + MV.repath * (0.8 + 0.4 * r());
                if (!b.path) return null;
            } else if (!b.path) return { x: 0, z: 0, left: Infinity };
        }
        const pts = b.path;
        while (pts.length > 1 && Math.hypot(pts[0].x - p.x, pts[0].z - p.z) < MV.reach) pts.shift();
        const q = pts[0], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        if (pts.length === 1 && d < stop) { b.stuck = 0; return { x: 0, z: 0, left: 0 }; }
        let x = dx / d, z = dz / d;
        const slow = pts.length === 1 ? M.clamp(d / MV.slow, 0.3, 1) : 1;
        // Going nowhere: a step to the side, and a new path.
        if (b.aside > 0) { b.aside -= dt; const ox = x; x = x * 0.3 - z * b.way; z = z * 0.3 + ox * b.way; const l = Math.hypot(x, z); x /= l; z /= l; }
        else if (Math.hypot(p.vx, p.vz) < MV.stuck[0]) {
            b.stuck += dt;
            if (b.stuck > MV.stuck[1]) { b.stuck = 0; b.aside = MV.stuck[2]; b.way = r() < 0.5 ? -1 : 1; b.pathT = 0; }
        } else if (slow > 0.99) b.stuck = 0;
        return { x: x * slow, z: z * slow, left: pathLength(p, pts) };
    }

    // Somewhere to go once its lane is walked: where the team last saw a
    // foe, else cover partway toward the other side's spawn.
    function roam(world, u, b) {
        const A = world.cfg.ai.roam, W = shared(world), K = know(world), p = u.body, r = u.rand, now = world.time;
        let best = null, bd = Infinity;
        if (u.team >= 0) for (const [id, s] of W.intel[u.team]) {
            const f = unitOf(world, id);
            if (!f || !f.alive || now - s.t > A.intel) continue;
            const d = Math.hypot(s.x - p.x, s.z - p.z);
            if (d < bd) { bd = d; best = s; }
        }
        if (best) return { x: best.x + (r() * 2 - 1) * A.near, z: best.z + (r() * 2 - 1) * A.near };
        if (!W.home || u.team < 0 || !K.cover.length) return { x: p.x, z: p.z };
        const o = W.home[u.team], e = W.home[1 - u.team], fx = e.x - o.x, fz = e.z - o.z, L = Math.hypot(fx, fz) || 1;
        const t = pick(r, A.band), side = (r() * 2 - 1) * A.wide;
        const cx = o.x + fx * t - fz / L * side, cz = o.z + fz * t + fx / L * side;
        let pickC = null, pd = Infinity;
        for (let n = 0; n < 40; n++) {
            const c = K.cover[Math.floor(r() * K.cover.length)], d = Math.hypot(c.x - cx, c.z - cz);
            if (d < pd) { pd = d; pickC = c; }
        }
        return { x: pickC.x, z: pickC.z };
    }

    return { brain, listen, know, clear, path, walkable, judge, zonePoint, shared };
})();
