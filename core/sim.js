// Steps the world: body, guns, bullets, targets, soldiers. Humans (and
// later a network peer) drive it with one input object; what happened comes
// out as `world.events`, cleared at the start of every step (a soldier's
// own events carry `actor`, its id; the player's none).
//
// input: {
//   move: { f, s }   forward and right, -1..1
//   sprint, crouch, ads, fire   held states (the UI resolves toggles)
//   lean   -1 left, 0, 1 right (held state)
//   firePressed, jump, reload, swap, inspect   this step only
//   slot   0..3 to switch, or -1;  cycle  +1 / -1 (wheel) or 0
// }
const Sim = (() => {
    // fitted: attachments per gun ({ gunId: { slot: partId } }), see Weapons.
    // o.soldiers: false leaves the range's soldiers out.
    function create(cfg, seed = 1, fitted, o = {}) {
        const map = Range.build(cfg.range);
        const world = {
            cfg, map, seed, time: 0, events: [], shots: [], rand: M.rng(seed),
            player: Player.create(cfg.player, map.spawn),
            arsenal: Weapons.create(cfg, fitted),
            targets: Targets.create(cfg),
            drill: Targets.newDrill(),
            stats: { shots: 0, hits: 0, heads: 0, kills: 0, lastTTK: -1, lastTTKShots: 0, lastKillDist: 0 },
            soldiers: [], nextActor: 1
        };
        if (o.soldiers !== false)
            for (const r of cfg.soldiers.range) {
                const [x, z] = r.path[0];
                Soldiers.create(world, { side: r.side, spawn: { x, z, yaw: 180 }, brain: Soldiers.patrol(r.path) });
            }
        return world;
    }

    // Mouse look in degrees (dYaw > 0 turns left, dPitch > 0 looks up).
    function look(world, dYaw, dPitch) { Player.look(world.player, world.cfg.player, dYaw, dPitch); }
    // Fit attachments to the gun in slot `idx` (the mod bench).
    function equip(world, idx, parts) { Weapons.equip(world, idx, parts); }

    function step(world, input, dt) {
        dt = Math.min(dt, world.cfg.sim.maxFrame);
        world.events.length = 0;
        world.time += dt;
        const p = world.player;
        // Pulling the trigger ends a sprint (until the sprint key is let go).
        if ((input.fire || input.firePressed) && p.sprinting) { p.sprintLock = true; world.events.push({ type: 'sprintCancel' }); }
        Player.step(world, input, dt, Weapons.current(world).def, Weapons.adsEase(world));
        Weapons.step(world, input, dt);
        for (const u of world.soldiers) Soldiers.step(world, u, dt);
        resolveShots(world);
        Targets.step(world, dt);
    }

    // Every bullet (or pellet) flies at once. Pellets of one shell that hit
    // the same target add up into a single hit, so the target takes one blow
    // and the shooter sees one number. A gun with `pen` (game_config.js)
    // goes on through what it can pass, losing damage each time; it marks
    // both sides (the exit an impact with exit: true). A soldier's bullets
    // (shot.by) pass the soldier who fired them.
    const ZONE_RANK = { head: 3, body: 2, limb: 1, steel: 0 };
    function resolveShots(world) {
        const maxR = world.cfg.sim.maxRange, blows = new Map();
        for (const s of world.shots) {
            const d = s.dir, pen = s.def.pen, passed = new Set(), by = s.by || null;
            let o = s.origin, gone = 0, keep = 1;
            for (let n = 0; ; n++) {
                const left = maxR - gone;
                let best = Range.raycast(world.map, o, d, left);
                let target = null, zone = '';
                for (const tg of world.targets) {
                    if (passed.has(tg)) continue;
                    for (const hb of Targets.hitboxes(tg)) {
                        const h = M.rayBox(o, d, hb.min, hb.max, best ? best.t : left);
                        if (h && (!best || h.t < best.t)) { best = h; target = tg; zone = hb.zone; }
                    }
                }
                for (const u of world.soldiers) {
                    if (!u.alive || u === by || passed.has(u)) continue;
                    const h = Soldiers.raycast(world, u, o, d, best ? best.t : left);
                    if (h && (!best || h.t < best.t)) { best = h; target = u; zone = h.zone; }
                }
                if (!best) { if (!s.pellet) s.ev.end = { x: o.x + d.x * left, y: o.y + d.y * left, z: o.z + d.z * left }; break; }
                const point = { x: o.x + d.x * best.t, y: o.y + d.y * best.t, z: o.z + d.z * best.t }, dist = gone + best.t;
                const mat = target ? target.kind : best.mat, look = target ? undefined : best.look, id = target ? target.id : -1;
                if (!s.pellet) s.ev.end = point;
                if (target) s.ev.hit = true;
                world.events.push({ type: 'impact', point, normal: { x: best.nx, y: best.ny, z: best.nz }, dist, mat, look, target: id, zone, quiet: !!s.pellet });
                if (target) {
                    const key = (by ? by.id : 0) + ':' + s.group + ':' + target.kind + target.id, dmg = Weapons.damageAt(s.def, dist, zone, keep);
                    const b = blows.get(key);
                    if (!b) blows.set(key, { target, zone, damage: dmg, point, dist, pellets: 1, through: n > 0, by, dir: d });
                    else {
                        b.damage += dmg; b.pellets++;
                        if (ZONE_RANK[zone] > ZONE_RANK[b.zone]) { b.zone = zone; b.point = point; }
                    }
                }
                // On through it?
                const x = pen && n < pen.max ? exitOf(world, pen, o, d, best, target) : null;
                if (!x) break;
                const at = x.t + 1e-4;
                world.events.push({ type: 'impact', point: { x: o.x + d.x * x.t, y: o.y + d.y * x.t, z: o.z + d.z * x.t }, normal: x.n,
                    dist: gone + x.t, mat, look, target: id, zone: '', quiet: !!s.pellet, exit: true });
                if (target) passed.add(target);
                keep *= x.keep; gone += at;
                o = { x: o.x + d.x * at, y: o.y + d.y * at, z: o.z + d.z * at };
                if (gone >= maxR) break;
            }
        }
        for (const b of blows.values()) {
            const e = b.target.kind === 'soldier'
                ? Soldiers.hit(world, b.target, b.zone, b.damage, b.point, b.dist, b.through, b.by, b.dir)
                : Targets.hit(world, b.target, b.zone, b.damage, b.point, b.dist, b.through, b.dir);
            e.pellets = b.pellets;
        }
        world.shots.length = 0;
    }
    // Where a bullet with `pen` comes out of what it hit (`best`, on target
    // `tg` or not), and the share of its damage it keeps; null if it stops
    // there. A dummy or pop-up it goes through from where it went in to its
    // far side, a soldier likewise; wood if it is no thicker along the line
    // than pen.wood[0], keeping less the thicker it is (pen.wood[1] at the
    // most).
    function exitOf(world, pen, o, d, best, tg) {
        let h = null, keep = 1;
        if (tg && tg.kind === 'soldier') {
            if (!pen.target) return null;
            h = Soldiers.through(world, tg, o, d);
            keep = pen.target;
        } else if (tg) {
            if (!pen.target || (tg.kind !== 'dummy' && tg.kind !== 'popup')) return null;
            for (const hb of Targets.hitboxes(tg)) {
                const b = M.rayBox(o, d, hb.min, hb.max, Infinity);
                if (b && (!h || b.out > h.out)) h = b;
            }
            keep = pen.target;
        } else {
            if (best.mat !== 'wood' || !best.box || !pen.wood) return null;
            h = M.rayBox(o, d, best.box.min, best.box.max, Infinity);
            const thick = h ? h.out - h.t : Infinity;
            if (thick > pen.wood[0]) return null;
            keep = 1 - (1 - pen.wood[1]) * thick / pen.wood[0];
        }
        return h && { t: h.out, n: { x: h.ox, y: h.oy, z: h.oz }, keep };
    }

    return { create, look, equip, step };
})();
