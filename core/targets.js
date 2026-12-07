// Range targets: training dummies (hit zones, health that comes back, fall
// and stand up again, some on rails), steel plates that ring, pop-ups and
// the red plate that starts the reaction drill. Targets face the firing
// line (+z), so their hit boxes stay axis-aligned.
const Targets = (() => {
    // Hit boxes relative to the target's foot point.
    const DUMMY = [
        { zone: 'head', min: [-0.12, 1.55, -0.12], max: [0.12, 1.83, 0.12] },
        { zone: 'body', min: [-0.25, 0.95, -0.14], max: [0.25, 1.53, 0.14] },
        { zone: 'limb', min: [-0.38, 0.9, -0.08], max: [-0.25, 1.5, 0.08] },
        { zone: 'limb', min: [0.25, 0.9, -0.08], max: [0.38, 1.5, 0.08] },
        { zone: 'limb', min: [-0.22, 0.08, -0.11], max: [0.22, 0.95, 0.11] }
    ];
    const POPUP = [
        { zone: 'head', min: [-0.13, 1.45, -0.03], max: [0.13, 1.75, 0.03] },
        { zone: 'body', min: [-0.3, 0.55, -0.03], max: [0.3, 1.45, 0.03] }
    ];
    const PLATE_Y = 1.3, START_Y = 1.1;

    // list: the map's targets (range.targets by default; none elsewhere).
    function create(cfg, list = cfg.range.targets) {
        return list.map((t, id) => ({
            id, kind: t.kind, x: t.x, y: 0, z: -2.5 - t.d, d: t.d,
            size: t.size || 0.3, rail: t.rail || null, speed: t.speed || 0, dirX: 1,
            hp: cfg.targets.dummy.hp, maxHp: cfg.targets.dummy.hp,
            // up, falling, down, rising (dummies and pop-ups)
            state: 'up', t: 0, lastHit: -1e9, firstHit: -1, hits: 0, hitSeq: 0, lastZone: ''
        }));
    }

    function newDrill() { return { state: 'idle', t: 0, order: [], idx: 0, time: 0, next: -1, shots0: 0, hits: 0 }; }

    function hitboxes(tg) {
        if (tg.kind === 'dummy' || tg.kind === 'popup') {
            if (tg.state !== 'up') return [];
            return (tg.kind === 'dummy' ? DUMMY : POPUP).map(b => box(tg, b.zone, b.min, b.max));
        }
        const s = tg.size, y = tg.kind === 'start' ? START_Y : PLATE_Y;
        return [box(tg, 'steel', [-s, y - s, -0.03], [s, y + s, 0.03])];
    }
    function box(tg, zone, a, b) {
        return { zone, min: [tg.x + a[0], tg.y + a[1], tg.z + a[2]], max: [tg.x + b[0], tg.y + b[1], tg.z + b[2]] };
    }

    // A bullet landed on target `tg` in `zone`. Returns the hit event.
    // through: it came out of something first (a kill counts, but not
    // another hit or head shot for the shot); by: the shooter (a unit; its
    // tally counts the hit); dir: the bullet's way (unit). The blow (its
    // damage, where and which way, also `blow` on the event) is kept on the
    // target for its view (a plate swings away).
    function hit(world, tg, zone, damage, point, dist, through = false, by = null, dir = null) {
        const now = world.time, st = by ? by.stats : world.stats;
        const ev = { type: 'hit', target: tg.id, kind: tg.kind, zone, damage: 0, kill: false, point, dist, head: zone === 'head', through, blow: damage, by: by ? by.id : 0 };
        tg.hitSeq++; tg.lastZone = zone;
        tg.lastBlow = damage; tg.lastPoint = point; tg.lastDir = dir || { x: 0, y: 0, z: -1 };
        if (!through) { st.hits++; if (zone === 'head') st.heads++; }
        if (tg.kind === 'dummy') {
            if (tg.firstHit < 0) { tg.firstHit = now; tg.hits = 0; }
            tg.hits++;
            tg.lastHit = now;
            ev.damage = Math.min(tg.hp, damage);
            tg.hp -= damage;
            if (tg.hp <= 0) {
                tg.hp = 0; tg.state = 'falling'; tg.t = 0;
                ev.kill = true;
                st.kills++;
                st.lastTTK = now - tg.firstHit; st.lastTTKShots = tg.hits; st.lastKillDist = dist;
                tg.firstHit = -1;
            }
        } else if (tg.kind === 'popup') {
            ev.kill = true; ev.damage = damage;
            tg.state = 'falling'; tg.t = 0;
            if (world.drill.state === 'run') world.drill.hits++;
        } else if (tg.kind === 'start') {
            if (world.drill.state === 'idle' || world.drill.state === 'done') startDrill(world);
        }
        world.events.push(ev);
        return ev;
    }

    function startDrill(world) {
        const D = world.drill, cfg = world.cfg.targets.drill, pops = world.targets.filter(t => t.kind === 'popup');
        D.state = 'count'; D.t = 0; D.idx = 0; D.time = 0; D.hits = 0; D.next = -1;
        D.order = [];
        let last = -1;
        for (let i = 0; i < cfg.count; i++) {
            let pick;
            do pick = pops[Math.floor(world.rand() * pops.length)].id; while (pops.length > 1 && pick === last);
            D.order.push(pick); last = pick;
        }
        for (const p of pops) if (p.state === 'up' || p.state === 'rising') { p.state = 'falling'; p.t = 0; }
        world.events.push({ type: 'drillCount', time: cfg.countdown });
    }

    function raise(world, tg) {
        if (tg.state !== 'down' && tg.state !== 'falling') return;
        tg.state = 'rising'; tg.t = 0;
        world.events.push({ type: 'popup', target: tg.id, dist: tg.d });
    }

    function step(world, dt) {
        const cfg = world.cfg.targets, now = world.time, D = world.drill;
        for (const tg of world.targets) {
            tg.t += dt;
            if (tg.kind === 'dummy') {
                const c = cfg.dummy;
                if (tg.rail && tg.state === 'up') {
                    tg.x += tg.dirX * tg.speed * dt;
                    if (tg.x > tg.rail[1]) { tg.x = tg.rail[1]; tg.dirX = -1; }
                    if (tg.x < tg.rail[0]) { tg.x = tg.rail[0]; tg.dirX = 1; }
                }
                if (tg.state === 'falling' && tg.t >= c.fallTime) { tg.state = 'down'; tg.t = 0; }
                else if (tg.state === 'down' && tg.t >= c.deadTime) { tg.state = 'rising'; tg.t = 0; tg.hp = tg.maxHp; }
                else if (tg.state === 'rising' && tg.t >= c.riseTime) { tg.state = 'up'; tg.t = 0; }
                else if (tg.state === 'up' && tg.hp < tg.maxHp && now - tg.lastHit > c.regenDelay) {
                    tg.hp = Math.min(tg.maxHp, tg.hp + c.regenRate * dt);
                    if (tg.hp >= tg.maxHp) tg.firstHit = -1;
                }
            } else if (tg.kind === 'popup') {
                const c = cfg.popup;
                if (tg.state === 'falling' && tg.t >= c.fallTime) { tg.state = 'down'; tg.t = 0; }
                else if (tg.state === 'rising' && tg.t >= c.riseTime) { tg.state = 'up'; tg.t = 0; }
                // Free practice: knocked-down pop-ups come back up.
                else if (tg.state === 'down' && D.state === 'idle' && tg.t >= 1.5) raise(world, tg);
            }
        }

        // The drill.
        const dc = cfg.drill;
        if (D.state === 'count') {
            D.t += dt;
            if (D.t >= dc.countdown) {
                D.state = 'run'; D.t = 0; D.shots0 = world.stats.shots;
                raise(world, world.targets[D.order[0]]);
                world.events.push({ type: 'drillGo' });
            }
        } else if (D.state === 'run') {
            D.t += dt;
            const cur = world.targets[D.order[D.idx]];
            if (D.next < 0 && (cur.state === 'falling' || cur.state === 'down')) {
                D.idx++;
                if (D.idx >= D.order.length) {
                    D.state = 'done'; D.time = D.t; D.t = 0;
                    world.events.push({ type: 'drillEnd', time: D.time, shots: world.stats.shots - D.shots0, count: D.order.length });
                } else D.next = dc.gap;
            }
            if (D.next >= 0) {
                D.next -= dt;
                if (D.next < 0) { D.next = -1; raise(world, world.targets[D.order[D.idx]]); }
            }
        } else if (D.state === 'done') {
            D.t += dt;
            if (D.t >= 2.5) D.state = 'idle';
        }
    }

    return { create, newDrill, hitboxes, hit, step, PLATE_Y, START_Y };
})();
