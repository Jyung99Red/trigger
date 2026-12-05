// Steps the world: body, guns, bullets, targets. Humans (and later a
// network peer) drive it with one input object; what happened comes out as
// `world.events`, cleared at the start of every step.
//
// input: {
//   move: { f, s }   forward and right, -1..1
//   sprint, crouch, ads, fire   held states (the UI resolves toggles)
//   firePressed, jump, reload, swap   this step only
//   slot   0..3 to switch, or -1;  cycle  +1 / -1 (wheel) or 0
// }
const Sim = (() => {
    // fitted: attachments per gun ({ gunId: { slot: partId } }), see Weapons.
    function create(cfg, seed = 1, fitted) {
        const map = Range.build(cfg.range);
        return {
            cfg, map, time: 0, events: [], shots: [], rand: M.rng(seed),
            player: Player.create(cfg.player, map.spawn),
            arsenal: Weapons.create(cfg, fitted),
            targets: Targets.create(cfg),
            drill: Targets.newDrill(),
            stats: { shots: 0, hits: 0, heads: 0, kills: 0, lastTTK: -1, lastTTKShots: 0, lastKillDist: 0 }
        };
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
        resolveShots(world);
        Targets.step(world, dt);
    }

    // Every bullet (or pellet) flies at once. Pellets of one shell that hit
    // the same target add up into a single hit, so the target takes one blow
    // and the shooter sees one number.
    const ZONE_RANK = { head: 3, body: 2, limb: 1, steel: 0 };
    function resolveShots(world) {
        const maxR = world.cfg.sim.maxRange, blows = new Map();
        for (const s of world.shots) {
            const o = s.origin, d = s.dir;
            let best = Range.raycast(world.map, o, d, maxR);
            let target = null, zone = '';
            for (const tg of world.targets) {
                for (const hb of Targets.hitboxes(tg)) {
                    const h = M.rayBox(o, d, hb.min, hb.max, best ? best.t : maxR);
                    if (h && (!best || h.t < best.t)) { best = h; target = tg; zone = hb.zone; }
                }
            }
            if (!best) { if (!s.pellet) s.ev.end = { x: o.x + d.x * maxR, y: o.y + d.y * maxR, z: o.z + d.z * maxR }; continue; }
            const point = { x: o.x + d.x * best.t, y: o.y + d.y * best.t, z: o.z + d.z * best.t };
            if (!s.pellet) s.ev.end = point;
            if (target) s.ev.hit = true;
            const normal = { x: best.nx, y: best.ny, z: best.nz };
            world.events.push({ type: 'impact', point, normal, dist: best.t, mat: target ? target.kind : best.mat,
                target: target ? target.id : -1, zone, quiet: !!s.pellet });
            if (!target) continue;
            const key = s.group + ':' + target.id, dmg = Weapons.damageAt(s.def, best.t, zone);
            const b = blows.get(key);
            if (!b) blows.set(key, { target, zone, damage: dmg, point, dist: best.t, pellets: 1 });
            else {
                b.damage += dmg; b.pellets++;
                if (ZONE_RANK[zone] > ZONE_RANK[b.zone]) { b.zone = zone; b.point = point; }
            }
        }
        for (const b of blows.values()) {
            const e = Targets.hit(world, b.target, b.zone, b.damage, b.point, b.dist);
            e.pellets = b.pellets;
        }
        world.shots.length = 0;
    }

    return { create, look, equip, step };
})();
