// Soldiers: every body that fights, the player's own included (AI now,
// remote players once online). Each has a body (Player), its own guns
// (Weapons, from its side's loadout), health that comes back after a while
// unhurt, a team and a side ('west' | 'east', its looks). A soldier steps
// through a view of the world that is its own (`view`: the world with this
// soldier's player, arsenal, stats and an events list of its own), so the
// player and gun code runs for it unchanged; its events then go out into
// world.events marked `actor: id`, and its shots carry `by` (the soldier),
// so they never hit it.
//
// The player is the unit `world.me` (`human`, id 0): its body, guns and
// tally are the world's own (world.player, world.arsenal, world.stats), it
// steps through the world itself (so its events carry no actor) on the
// input it is given, and it takes hits, dies and stands up again like the
// rest. world.units is every unit, the player first; world.soldiers the
// others.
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

    // o: { side, team, name, spawn: { x, z, yaw }, spawns (several to pick
    // from on each respawn), loadout, fitted, brain }
    function create(world, o) {
        const u = unit(world, world.nextActor++, o);
        arm(world, u);
        world.soldiers.push(u);
        world.units.push(u);
        return u;
    }
    // The player's unit (world.me): team -1 is no team, everyone's enemy
    // (the range). Its guns are cfg.loadout, fitted as `o.fitted`.
    function human(world, o) {
        const u = unit(world, 0, { loadout: world.cfg.loadout, team: -1, ...o });
        u.human = true;
        u.stats = world.stats;
        // The world's random numbers: the player's spread as before.
        u.rand = world.rand;
        arm(world, u);
        world.units.unshift(u);
        return u;
    }
    function unit(world, id, o) {
        const S = world.cfg.soldiers, side = o.side || 'west';
        return {
            id, kind: 'soldier', side, team: o.team ?? (side === 'east' ? 1 : 0), name: o.name || '',
            spawn: { ...o.spawn }, spawns: o.spawns || null, loadout: o.loadout || S.loadout[side], fitted: { ...(o.fitted || {}) },
            hp: S.hp, maxHp: S.hp, alive: true, deadT: 0, lastHit: null, brain: o.brain || null, input: idle()
        };
    }
    // A fresh body, guns and tally (at the start and on respawn). The
    // player keeps its parts and the gun it had in hand.
    function arm(world, u) {
        const cfg = world.cfg, old = u.arsenal;
        if (old) for (const s of old.slots) u.fitted[s.id] = { ...s.parts };
        // Its own random numbers, so the player's spread does not hang on
        // how many soldiers there are.
        if (!u.human) u.rand = u.rand || M.rng((world.seed || 1) * 7919 + u.id * 104729);
        // A soldier first stands up where it was put; later where spawnOf says.
        u.body = Player.create(cfg.player, u.human || old ? spawnOf(world, u) : u.spawn);
        u.arsenal = Weapons.create({ ...cfg, loadout: u.loadout }, u.fitted, u.human && old ? old.cur : 0);
        if (u.human && old) u.arsenal.prev = old.prev;
        u.stats = u.stats || stats();
        if (u.human) {
            u.view = world;
            world.player = u.body; world.arsenal = u.arsenal;
            return;
        }
        u.view = Object.create(world, {
            player: { value: u.body }, arsenal: { value: u.arsenal }, stats: { value: u.stats },
            events: { value: [] }, actor: { value: u }, rand: { value: u.rand }
        });
    }

    // Is `b` an enemy of `a`? No team (-1) is everyone's enemy.
    const foes = (a, b) => a !== b && (a.team < 0 || b.team < 0 || a.team !== b.team);
    // Where `u` stands up: its spawn, or of its spawns the one free of
    // other bodies farthest from the nearest living enemy (ties at random).
    function spawnOf(world, u) {
        if (!u.spawns || !u.spawns.length) return u.spawn;
        const r = 2 * world.cfg.player.radius + 0.1, others = (world.units || []).filter(q => q !== u && q.alive && q.body);
        let bestD = -1, ties = [];
        for (const s of u.spawns) {
            if (others.some(q => Math.hypot(q.body.x - s.x, q.body.z - s.z) < r)) continue;
            let d = 1e9;
            for (const q of others) if (foes(u, q)) d = Math.min(d, Math.hypot(q.body.x - s.x, q.body.z - s.z));
            if (d > bestD + 1e-6) { bestD = d; ties = [s]; } else if (Math.abs(d - bestD) <= 1e-6) ties.push(s);
        }
        if (!ties.length) return u.spawns[0];
        return ties.length > 1 ? ties[Math.floor(u.rand() * ties.length)] : ties[0];
    }

    // One step of unit `u`: down, the respawn clock; up, health coming
    // back, then its body and guns on its brain's input (or `given`, the
    // player's).
    function step(world, u, dt, given) {
        const S = world.cfg.soldiers;
        if (!u.alive) {
            u.deadT += dt;
            if (u.deadT >= S.respawn) {
                u.alive = true; u.hp = u.maxHp; u.deadT = 0; u.lastHit = null;
                arm(world, u);
                world.events.push(u.human ? { type: 'respawn' } : { type: 'respawn', actor: u.id });
            }
            return;
        }
        if (u.hp < u.maxHp && world.time - (u.lastHit ? u.lastHit.t : -1e9) >= S.regen.delay) u.hp = Math.min(u.maxHp, u.hp + S.regen.rate * dt);
        const v = u.view, p = u.body;
        const input = u.brain ? u.brain(world, u, dt) : given || idle();
        u.input = input;
        // Pulling the trigger ends a sprint (until the sprint key is let go).
        if ((input.fire || input.firePressed) && p.sprinting) { p.sprintLock = true; v.events.push({ type: 'sprintCancel' }); }
        Player.step(v, input, dt, Weapons.current(v).def, Weapons.adsEase(v));
        Weapons.step(v, input, dt);
        if (v === world) return;
        for (const e of v.events) { e.actor = u.id; world.events.push(e); }
        v.events.length = 0;
    }

    // Bodies that ended up inside each other (stood up on the same spot,
    // say) are eased apart, at most soldiers.push m/s, never into a wall.
    function separate(world, dt) {
        const us = world.units, cfg = world.cfg, R = 2 * cfg.player.radius, most = cfg.soldiers.push * dt;
        for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
            const a = us[i], b = us[j];
            if (!a.alive || !b.alive) continue;
            const p = a.body, q = b.body;
            if (p.y >= q.y + q.height || q.y >= p.y + p.height) continue;
            let dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
            if (d >= R) continue;
            // Right on top of each other: apart along a fixed way per pair.
            if (d < 1e-6) { const k = ((a.id * 31 + b.id * 17) % 360) * M.RAD; dx = Math.cos(k); dz = Math.sin(k); d = 1e-6; dx *= d; dz *= d; }
            const s = Math.min(R - d, most) / 2 / d;
            Player.shove(p, world.map, cfg.player, dx * s, dz * s);
            Player.shove(q, world.map, cfg.player, -dx * s, -dz * s);
        }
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

    // A bullet's blow on soldier `u` from `by` (a unit: the player is
    // world.me, id 0) along `dir`, fired with gun `weapon` from `from` (the
    // shooter's eye). Returns the hit event.
    function hit(world, u, zone, damage, point, dist, through, by, dir, weapon, from) {
        const st = by ? by.stats : world.stats;
        const ev = { type: 'hit', target: u.id, kind: 'soldier', zone, damage: Math.min(Math.ceil(u.hp), damage), kill: false, point, dist,
            head: zone === 'head', through, by: by ? by.id : 0, weapon: weapon || '', from: from ? { x: from.x, y: from.y, z: from.z } : null };
        if (!through) { st.hits++; if (zone === 'head') st.heads++; }
        u.hp -= damage;
        u.lastHit = { t: world.time, zone, dir: dir ? { x: dir.x, z: dir.z } : null, by: ev.by, weapon: ev.weapon, from: ev.from };
        if (u.hp <= 0) {
            u.hp = 0; u.alive = false; u.deadT = 0;
            // Down, its body is no longer stepped: it stops where it fell.
            u.body.vx = u.body.vz = 0; u.body.sprinting = false;
            ev.kill = true;
            st.kills++; st.lastKillDist = dist;
        }
        world.events.push(ev);
        return ev;
    }

    // ---- a patrol (until the AI) ----
    // Walk the path's points in turn (from the first again after a
    // respawn); at each, stop, turn to its enemy (the player, if that is
    // one, else the nearest) and aim a while, now and then crouched or
    // reloading. Held up by another body, it steps aside a moment.
    function patrol(path) {
        let i = 0, hold = 0, crouch = false, reloadAt = -1, body = null, stuck = 0, aside = 0, way = 1;
        return (world, u, dt) => {
            const inp = idle(), p = u.body, P = world.cfg.soldiers.patrol, rnd = u.rand;
            if (p !== body) { body = p; i = 0; hold = 0; stuck = aside = 0; }
            if (hold > 0) {
                hold -= dt;
                const f = foeOf(world, u);
                if (f) { const eye = Player.eye(f.body, world.cfg.player); turnToward(world, u, f.body.x, eye.y, f.body.z, dt); }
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
            // Going nowhere while walking: a step to the side.
            if (aside > 0) { aside -= dt; inp.move.s = way; }
            else if (inp.move.f && Math.hypot(p.vx, p.vz) < P.stuck[0]) {
                stuck += dt;
                if (stuck > P.stuck[1]) { stuck = 0; aside = P.stuck[2]; way = rnd() < 0.5 ? -1 : 1; }
            } else stuck = 0;
            return inp;
        };
    }
    // Who `u` faces: the player if an enemy and up, else the nearest enemy up.
    function foeOf(world, u) {
        const me = world.me;
        if (me && me.alive && foes(u, me)) return me;
        let best = null, bd = Infinity;
        for (const q of world.units) {
            if (!q.alive || !foes(u, q)) continue;
            const d = Math.hypot(q.body.x - u.body.x, q.body.z - u.body.z);
            if (d < bd) { bd = d; best = q; }
        }
        return best || (me && me.alive ? me : null);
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

    return { create, human, step, separate, foes, zones, raycast, through, hit, patrol, idle };
})();
