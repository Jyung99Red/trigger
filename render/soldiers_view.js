// The soldiers in the world: each side's soldier built once (in workers,
// at the detail the quality preset asks for) and shared, every soldier in
// the simulation then its own skeleton wearing those meshes, its gun and a
// BodyAnim, posed from the simulation each frame. Until both sides are
// built and their shaders compiled the soldiers are not drawn.
const SoldiersView = (() => {
    // o: { res (1 full detail, 2 half, ...), wait (a promise the work on
    // the page waits for, the workers starting at once), warm (objects =>
    // a promise: compile their shaders in the background) }
    function create(scene, cfg, o = {}) {
        const S = cfg.soldiers, made = {}, units = new Map(), gunCache = {};
        let building = null, res = o.res || 2, pool = null, live = !o.warm, warming = false;

        // The page's own query (a cache-buster) on the worker's scripts.
        const src = p => { const s = document.querySelector('script[src*="humanoid.js"]'); return p + (s ? new URL(s.src).search : ''); };
        function build() {
            if (building) return building;
            pool = Humanoid.pool(['render/rig/sdf.js', 'render/rig/humanoid.js', 'render/characters.js'].map(src));
            const t0 = performance.now();
            building = Promise.all(Characters.SIDES.map(side => Characters.make(side, { pool, res, wait: o.wait }).then(c => {
                made[side] = c;
                // The shared meshes are never drawn themselves.
                c.root.visible = false;
            }))).then(() => {
                if (pool) pool.close();
                pool = null;
                stats.buildMs = Math.round(performance.now() - t0);
            });
            return building;
        }
        const stats = { buildMs: 0, res };

        function gunFor(kind, parts) {
            const key = kind + JSON.stringify(parts || {});
            if (!gunCache[key]) {
                const g = Guns.make(kind, parts);
                g.traverse(c => { if (c.isMesh) c.castShadow = c.receiveShadow = true; });
                gunCache[key] = g;
            }
            return gunCache[key].clone();
        }

        function add(u) {
            const c = made[u.side];
            if (!c) return null;
            const rig = Characters.instance(c);
            rig.root.visible = live;
            scene.add(rig.root);
            const anim = BodyAnim.create(rig, c.sk, S.anim);
            const v = { u, rig, anim, gunId: null, hitT: -1, seenAlive: u.alive };
            units.set(u.id, v);
            return v;
        }
        function remove(id) {
            const v = units.get(id);
            if (!v) return;
            scene.remove(v.rig.root);
            units.delete(id);
        }

        // Pose every soldier for the frame.
        function update(world, dt) {
            const seen = new Set();
            for (const u of world.soldiers) {
                seen.add(u.id);
                const v = units.get(u.id) || add(u);
                if (!v) continue;
                if (u.alive && !v.seenAlive) v.anim.reset();
                v.seenAlive = u.alive;
                const p = u.body, A = u.arsenal, slot = A.slots[A.cur];
                if (v.gunId !== slot.id) { v.anim.setGun(gunFor(slot.def.kind, slot.parts)); v.gunId = slot.id; }
                // A hit since last frame: a flinch away from the bullet.
                if (u.lastHit && u.lastHit.t !== v.hitT) {
                    v.hitT = u.lastHit.t;
                    if (u.alive && u.lastHit.dir) v.anim.hit(u.lastHit.dir.x, u.lastHit.dir.z, p.yaw);
                }
                const act = A.action, reload = act.type === 'reload' ? Math.min(1, act.t / act.dur) : -1;
                v.anim.update(dt, {
                    x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, vx: p.vx, vz: p.vz, onGround: p.onGround,
                    crouch: p.crouch, lean: p.lean, sprint: p.sprinting, ads: A.ads,
                    alive: u.alive, dead: u.deadT, fall: u.lastHit && u.lastHit.dir,
                    reload, magOut: act.marks && act.marks.magOut, magIn: act.marks && act.marks.magIn
                });
            }
            for (const id of [...units.keys()]) if (!seen.has(id)) remove(id);
            // All in, guns in hand: compile them, hidden, then show them.
            if (!live && !warming && units.size && Characters.SIDES.every(s => made[s])) {
                warming = true;
                const roots = [...units.values()].map(v => v.rig.root);
                o.warm(roots).catch(e => console.error('soldiers warm', e)).then(() => {
                    live = true;
                    for (const v of units.values()) v.rig.root.visible = true;
                });
            }
        }

        // A soldier's own event (e.actor).
        function event(e) {
            const v = units.get(e.actor);
            if (!v) return;
            if (e.type === 'shot') v.anim.fire();
        }

        // Every soldier taken away (another map: its ids start again).
        function reset() { for (const id of [...units.keys()]) remove(id); }

        return {
            build, update, event, reset,
            get ready() { return live && Characters.SIDES.every(s => made[s]); },
            get units() { return units; },
            stats
        };
    }
    return { create };
})();
