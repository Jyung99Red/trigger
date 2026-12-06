// Soldiers: bodies that fight besides the player (AI now, remote players
// once online). Each has a body (Player), its own guns (Weapons, from its
// side's loadout), health, a team and a side ('west' | 'east', its looks).
// A soldier steps through a view of the world that is its own (`view`:
// the world with this soldier's player, arsenal, stats and an events list
// of its own), so the player and gun code runs for it unchanged; its
// events then go out into world.events marked `actor: id`, and its shots
// carry `by` (the soldier), so they never hit it.
//
// Hit zones are boxes in the soldier's own frame (x right, y up, z ahead),
// gameConfig.soldiers.zones standing and crouched, eased by its crouch
// and moved with its lean; a ray is turned into that frame once per
// soldier. A brain (`patrol` for now) gives the input each step.
// No DOM, no three.js.
const Soldiers = (() => {
    const idle = () => ({ move: { f: 0, s: 0 }, sprint: false, crouch: false, ads: false, fire: false, firePressed: false,
        jump: false, reload: false, swap: false, slot: -1, cycle: 0, lean: 0, inspect: false });
    const stats = () => ({ shots: 0, hits: 0, heads: 0, kills: 0, lastTTK: -1, lastTTKShots: 0, lastKillDist: 0 });

    // o: { side, team, name, spawn: { x, z, yaw }, loadout, fitted, brain }
    function create(world, o) {
        const cfg = world.cfg, S = cfg.soldiers;
        const u = {
            id: world.nextActor++, kind: 'soldier', side: o.side, team: o.team ?? (o.side === 'west' ? 0 : 1), name: o.name || '',
            spawn: { ...o.spawn }, loadout: o.loadout || S.loadout[o.side], fitted: o.fitted || {},
            hp: S.hp, maxHp: S.hp, alive: true, deadT: 0, lastHit: null, brain: o.brain || null, input: idle()
        };
        arm(world, u);
        world.soldiers.push(u);
        return u;
    }
    // A fresh body, guns and tally (at the start and on respawn).
    function arm(world, u) {
        const cfg = world.cfg;
        u.body = Player.create(cfg.player, u.spawn);
        u.arsenal = Weapons.create({ ...cfg, loadout: u.loadout }, u.fitted);
        u.stats = u.stats || stats();
        // Its own random numbers, so the player's spread does not hang on
        // how many soldiers there are.
        u.rand = u.rand || M.rng((world.seed || 1) * 7919 + u.id * 104729);
        u.view = Object.create(world, {
            player: { value: u.body }, arsenal: { value: u.arsenal }, stats: { value: u.stats },
            events: { value: [] }, actor: { value: u }, rand: { value: u.rand }
        });
    }

    function step(world, u, dt) {
        const S = world.cfg.soldiers;
        if (!u.alive) {
            u.deadT += dt;
            if (u.deadT >= S.respawn) {
                u.alive = true; u.hp = u.maxHp; u.deadT = 0; u.lastHit = null;
                arm(world, u);
                world.events.push({ type: 'respawn', actor: u.id });
            }
            return;
        }
        const v = u.view, p = u.body;
        const input = u.brain ? u.brain(world, u, dt) : idle();
        u.input = input;
        // As for the player: pulling the trigger ends a sprint.
        if ((input.fire || input.firePressed) && p.sprinting) p.sprintLock = true;
        Player.step(v, input, dt, Weapons.current(v).def, Weapons.adsEase(v));
        Weapons.step(v, input, dt);
        for (const e of v.events) { e.actor = u.id; world.events.push(e); }
        v.events.length = 0;
    }

    // The hit zones now, in the soldier's frame: [{ zone, min, max }].
    function zones(world, u) {
        const p = u.body, c = M.smooth(0, 1, p.crouch), lean = p.lean * world.cfg.player.lean.side;
        return world.cfg.soldiers.zones.map(z => {
            const dx = lean * z.lean, min = [], max = [];
            for (let i = 0; i < 3; i++) {
                min[i] = M.lerp(z.stand[0][i], z.crouch[0][i], c) + (i === 0 ? dx : 0);
                max[i] = M.lerp(z.stand[1][i], z.crouch[1][i], c) + (i === 0 ? dx : 0);
            }
            return { zone: z.zone, min, max };
        });
    }
    // The soldier's frame: right and ahead (unit, level) for its yaw.
    function axes(p) {
        const y = p.yaw * M.RAD, c = Math.cos(y), s = Math.sin(y);
        return { rx: c, rz: -s, ax: -s, az: -c };
    }
    // A ray in the soldier's frame, or null when it passes well clear.
    function local(u, o, d, maxT) {
        const p = u.body, F = axes(p);
        const cx = p.x - o.x, cy = p.y + 0.9 - o.y, cz = p.z - o.z, along = cx * d.x + cy * d.y + cz * d.z;
        if (along < -1.5 || along > maxT + 1.5) return null;
        if (cx * cx + cy * cy + cz * cz - along * along > 1.6 * 1.6) return null;
        const rx = o.x - p.x, rz = o.z - p.z;
        return { F, o: { x: rx * F.rx + rz * F.rz, y: o.y - p.y, z: rx * F.ax + rz * F.az },
            d: { x: d.x * F.rx + d.z * F.rz, y: d.y, z: d.x * F.ax + d.z * F.az } };
    }
    // A normal from the soldier's frame back into the world's.
    const toWorld = (F, x, z) => [F.rx * x + F.ax * z, F.rz * x + F.az * z];
    // Where a ray (unit d) first meets the soldier's zones before maxT, or
    // null: { t, zone, nx, ny, nz (world) }.
    function raycast(world, u, o, d, maxT) {
        const L = local(u, o, d, maxT);
        if (!L) return null;
        let best = null;
        for (const z of zones(world, u)) {
            const h = M.rayBox(L.o, L.d, z.min, z.max, best ? best.t : maxT);
            if (h && (!best || h.t < best.t)) { best = h; best.zone = z.zone; }
        }
        if (!best) return null;
        [best.nx, best.nz] = toWorld(L.F, best.nx, best.nz);
        return best;
    }
    // Where a ray through the soldier comes out of it last: { out, ox, oy,
    // oz (world) }, or null.
    function through(world, u, o, d) {
        const L = local(u, o, d, 1e9);
        if (!L) return null;
        let h = null;
        for (const z of zones(world, u)) {
            const b = M.rayBox(L.o, L.d, z.min, z.max, Infinity);
            if (b && (!h || b.out > h.out)) h = b;
        }
        if (h) [h.ox, h.oz] = toWorld(L.F, h.ox, h.oz);
        return h;
    }

    // A bullet's blow on soldier `u` from `by` (a soldier, or null: the
    // player) along `dir`. Returns the hit event.
    function hit(world, u, zone, damage, point, dist, through, by, dir) {
        const st = by ? by.stats : world.stats;
        const ev = { type: 'hit', target: u.id, kind: 'soldier', zone, damage: Math.min(u.hp, damage), kill: false, point, dist,
            head: zone === 'head', through, by: by ? by.id : 0 };
        if (!through) { st.hits++; if (zone === 'head') st.heads++; }
        u.hp -= damage;
        u.lastHit = { t: world.time, zone, dir: dir ? { x: dir.x, z: dir.z } : null, by: ev.by };
        if (u.hp <= 0) {
            u.hp = 0; u.alive = false; u.deadT = 0;
            ev.kill = true;
            st.kills++; st.lastKillDist = dist;
        }
        world.events.push(ev);
        return ev;
    }

    // ---- a patrol (the range, until the AI) ----
    // Walk the path's points in turn; at each, stop, turn to the player and
    // aim a while, now and then crouched or reloading.
    function patrol(path) {
        let i = 0, hold = 0, crouch = false, reloadAt = -1;
        return (world, u, dt) => {
            const inp = idle(), p = u.body, P = world.cfg.soldiers.patrol, rnd = u.rand;
            if (hold > 0) {
                hold -= dt;
                const pl = world.player, eye = Player.eye(pl, world.cfg.player);
                turnToward(world, u, pl.x, eye.y, pl.z, dt);
                inp.ads = hold > P.lower; inp.crouch = crouch;
                if (reloadAt >= 0 && hold < reloadAt) { inp.reload = true; reloadAt = -1; }
                if (hold <= 0) i = (i + 1) % path.length;
                return inp;
            }
            const [tx, tz] = path[i], d = Math.hypot(tx - p.x, tz - p.z);
            if (d < P.reach) {
                hold = M.lerp(P.hold[0], P.hold[1], rnd());
                crouch = rnd() < P.crouch;
                reloadAt = rnd() < P.reload ? hold * 0.6 : -1;
                return inp;
            }
            turnToward(world, u, tx, p.y + world.cfg.player.eye, tz, dt);
            // Walk once roughly facing the way.
            const off = Math.abs(wrap(yawTo(p, tx, tz) - p.yaw));
            inp.move.f = off < 60 ? P.pace : 0;
            return inp;
        };
    }
    const wrap = a => ((a + 540) % 360) - 180;
    const yawTo = (p, x, z) => Math.atan2(-(x - p.x), -(z - p.z)) / M.RAD;
    // Turn the body toward a point (eye level y) at the soldiers' turn rate.
    function turnToward(world, u, x, y, z, dt) {
        const p = u.body, cfg = world.cfg, rate = cfg.soldiers.turn * dt;
        const eye = Player.eye(p, cfg.player), h = Math.hypot(x - p.x, z - p.z);
        const dy = M.clamp(wrap(yawTo(p, x, z) - p.yaw), -rate, rate);
        const dp = M.clamp(Math.atan2(y - eye.y, h) / M.RAD - p.pitch, -rate, rate);
        Player.look(p, cfg.player, dy, dp);
    }

    return { create, step, zones, raycast, through, hit, patrol, idle };
})();
