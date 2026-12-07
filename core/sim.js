// Steps the world: body, guns, bullets, targets, soldiers. Humans (and
// later a network peer) drive it with one input object; what happened comes
// out as `world.events`, cleared at the start of every step (a soldier's
// own events carry `actor`, its id; the player's none).
//
// The player is a soldier too (world.me, see Soldiers): health, hit zones,
// death and respawn; down, its input is ignored. A world is one map: the
// range (gameConfig.range: targets, the range's soldiers, the player on no
// team) or the village (gameConfig.village: west against east, the player
// one of the west, the rest soldiers on their patrols).
//
// input: {
//   move: { f, s }   forward and right, -1..1
//   sprint, crouch, ads, fire   held states (the UI resolves toggles)
//   lean   -1 left, 0, 1 right (held state)
//   firePressed, jump, reload, swap, inspect   this step only
//   slot   0..3 to switch, or -1;  cycle  +1 / -1 (wheel) or 0
// }
const Sim = (() => {
    // The maps a world can be (keys of gameConfig).
    const MAPS = ['range', 'village'];

    // fitted: attachments per gun ({ gunId: { slot: partId } }), see Weapons.
    // o: { map: 'range' | 'village', side: the player's on the village
    // ('west' | 'east'), soldiers: false leaves the map's soldiers out }.
    function create(cfg, seed = 1, fitted, o = {}) {
        const mapId = MAPS.includes(o.map) ? o.map : 'range', mc = cfg[mapId];
        const map = Range.build(mc);
        const world = {
            cfg, mapId, map, seed, time: 0, events: [], shots: [], rand: M.rng(seed),
            player: null, arsenal: null,
            targets: Targets.create(cfg, mc.targets || []),
            drill: Targets.newDrill(),
            stats: { shots: 0, hits: 0, heads: 0, kills: 0, lastTTK: -1, lastTTKShots: 0, lastKillDist: 0 },
            soldiers: [], units: [], nextActor: 1
        };
        if (mapId === 'range') {
            world.me = Soldiers.human(world, { spawn: map.spawn, fitted });
            if (o.soldiers !== false)
                for (const r of cfg.soldiers.range) {
                    const [x, z] = r.path[0];
                    Soldiers.create(world, { side: r.side, spawn: { x, z, yaw: 180 }, brain: Soldiers.patrol(r.path) });
                }
        } else {
            const side = o.side === 'east' ? 'east' : 'west';
            world.me = Soldiers.human(world, { side, team: side === 'west' ? 0 : 1, spawn: map.spawns[side][0], spawns: map.spawns[side], fitted });
            if (o.soldiers !== false)
                for (const r of map.soldiers) {
                    const [x, z] = r.path[0];
                    Soldiers.create(world, { side: r.side, spawn: { x, z, yaw: r.side === 'west' ? 0 : 180 }, spawns: map.spawns[r.side], brain: AI.brain(r.path) });
                }
            // The map as the soldiers know it, built now rather than on their first step.
            AI.know(world);
        }
        // The unit the world itself is the view of: the player's shots carry it as `by`.
        world.actor = world.me;
        return world;
    }

    // Mouse look in degrees (dYaw > 0 turns left, dPitch > 0 looks up); not while down.
    function look(world, dYaw, dPitch) { if (world.me.alive) Player.look(world.player, world.cfg.player, dYaw, dPitch); }
    // Fit attachments to the gun in slot `idx` (the mod bench).
    function equip(world, idx, parts) { Weapons.equip(world, idx, parts); }

    function step(world, input, dt) {
        dt = Math.min(dt, world.cfg.sim.maxFrame);
        world.events.length = 0;
        world.time += dt;
        // The player first, on the input; then the soldiers on their brains.
        for (const u of world.units) Soldiers.step(world, u, dt, u === world.me ? input : null);
        Soldiers.separate(world, dt);
        resolveShots(world);
        // The soldiers' minds hear this step's shots and steps.
        AI.listen(world);
        Targets.step(world, dt);
    }

    // Every bullet (or pellet) flies at once. Pellets of one shell that hit
    // the same target add up into a single hit, so the target takes one blow
    // and the shooter sees one number. A gun with `pen` (game_config.js)
    // goes on through what it can pass, losing damage each time; it marks
    // both sides (the exit an impact with exit: true). A bullet passes the
    // soldier who fired it (shot.by: the player's is world.me) and stops at
    // a teammate of the shooter's, doing no harm (an impact with look
    // 'cloth', no hit). An impact carries `by` (the shooter's id, 0 the
    // player) and `from`, where the bullet started; `dist` is from there.
    const ZONE_RANK = { head: 3, body: 2, limb: 1, steel: 0 };
    function resolveShots(world) {
        const maxR = world.cfg.sim.maxRange, blows = new Map();
        for (const s of world.shots) {
            const d = s.dir, pen = s.def.pen, passed = new Set(), by = s.by || null, byId = by ? by.id : 0;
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
                for (const u of world.units) {
                    if (!u.alive || u === by || passed.has(u)) continue;
                    const h = Soldiers.raycast(world, u, o, d, best ? best.t : left);
                    if (h && (!best || h.t < best.t)) { best = h; target = u; zone = h.zone; }
                }
                if (!best) { if (!s.pellet) s.ev.end = { x: o.x + d.x * left, y: o.y + d.y * left, z: o.z + d.z * left }; break; }
                const point = { x: o.x + d.x * best.t, y: o.y + d.y * best.t, z: o.z + d.z * best.t }, dist = gone + best.t;
                const friend = !!(target && by && target.kind === 'soldier' && !Soldiers.foes(by, target));
                const mat = target ? target.kind : best.mat, look = friend ? 'cloth' : target ? undefined : best.look, id = target ? target.id : -1;
                if (!s.pellet) s.ev.end = point;
                world.events.push({ type: 'impact', point, normal: { x: best.nx, y: best.ny, z: best.nz }, dist, mat, look, target: id, zone, quiet: !!s.pellet, by: byId, from: s.origin });
                if (friend) break;
                if (target) s.ev.hit = true;
                if (target) {
                    const key = (by ? by.id : 0) + ':' + s.group + ':' + target.kind + target.id, dmg = Weapons.damageAt(s.def, dist, zone, keep);
                    const b = blows.get(key);
                    if (!b) blows.set(key, { target, zone, damage: dmg, point, dist, pellets: 1, through: n > 0, by, dir: d, weapon: s.weapon, from: s.origin });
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
                    dist: gone + x.t, mat, look, target: id, zone: '', quiet: !!s.pellet, exit: true, by: byId, from: s.origin });
                if (target) passed.add(target);
                keep *= x.keep; gone += at;
                o = { x: o.x + d.x * at, y: o.y + d.y * at, z: o.z + d.z * at };
                if (gone >= maxR) break;
            }
        }
        for (const b of blows.values()) {
            // (A blow on one already down, from another pellet group, is dropped.)
            if (b.target.kind === 'soldier' && !b.target.alive) continue;
            const e = b.target.kind === 'soldier'
                ? Soldiers.hit(world, b.target, b.zone, b.damage, b.point, b.dist, b.through, b.by, b.dir, b.weapon, b.from)
                : Targets.hit(world, b.target, b.zone, b.damage, b.point, b.dist, b.through, b.by, b.dir);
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

    return { MAPS, create, look, equip, step };
})();
