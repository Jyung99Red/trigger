// The soldiers in the world: each side's soldier built once (in workers,
// at the detail the quality preset asks for) and shared, every soldier in
// the simulation then its own skeleton wearing those meshes, its gun and a
// BodyAnim, posed from the simulation each frame. Until both sides are
// built and their shaders compiled the soldiers are not drawn. Each soldier
// has a muzzle flash of its own (MuzzleFlash, in the world: no light of its
// own, so the world's shaders keep their light count), kept by id.
// The first-person arms (Characters.arms, at o.arms' detail): the player's
// side's built in the same workers, first; arms(side) once made (another
// side's built when first asked for).
const SoldiersView = (() => {
    // o: { res (1 full detail, 2 half, ...), wait (a promise the work on
    // the page waits for, the workers starting at once), warm (objects =>
    // a promise: compile their shaders in the background), flash (the
    // muzzle flash's options, MuzzleFlash.create), arms (the first-person
    // arms' detail, Characters.arms' res) }
    function create(scene, cfg, o = {}) {
        const S = cfg.soldiers, made = {}, units = new Map(), gunCache = {}, flashes = new Map(), madeArms = {};
        let building = null, res = o.res || 2, pool = null, live = !o.warm, warming = false, glow = 1;
        const flashRoot = new THREE.Group(); scene.add(flashRoot);
        function flashOf(id) {
            let f = flashes.get(id);
            if (!f) {
                const g = new THREE.Group(); flashRoot.add(g);
                f = MuzzleFlash.create(g, o.flash);
                g.remove(f.light);
                f.glowBoost = glow; f.group = g;
                flashes.set(id, f);
            }
            return f;
        }

        // The page's own query (a cache-buster) on the worker's scripts.
        const src = p => { const s = document.querySelector('script[src*="humanoid.js"]'); return p + (s ? new URL(s.src).search : ''); };
        const scripts = () => ['render/rig/sdf.js', 'render/rig/humanoid.js', 'render/characters.js'].map(src);
        // A side's arms, in the given pool (else in workers of their own).
        const armsJobs = {};
        function buildArms(side, shared) {
            if (armsJobs[side]) return armsJobs[side];
            const t0 = performance.now(), p = shared || Humanoid.pool(scripts());
            return (armsJobs[side] = Characters.arms(side, { pool: p, res: o.arms, wait: o.wait }).then(c => {
                madeArms[side] = c;
                stats.armsMs = Math.round(performance.now() - t0);
            }).finally(() => { if (!shared && p) p.close(); }));
        }
        // side: the player's, whose arms are queued first.
        function build(side = 'west') {
            if (building) return building;
            pool = Humanoid.pool(scripts());
            const t0 = performance.now();
            const arms = buildArms(side, pool);
            building = Promise.all(Characters.SIDES.map(side => Characters.make(side, { pool, res, wait: o.wait }).then(c => {
                made[side] = c;
                // The shared meshes are never drawn themselves.
                c.root.visible = false;
            })).concat(arms)).then(() => {
                if (pool) pool.close();
                pool = null;
                stats.buildMs = Math.round(performance.now() - t0);
            });
            return building;
        }
        const stats = { buildMs: 0, armsMs: 0, res };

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
            const v = { u, rig, anim, gunId: null, muzzle: null, flash: flashOf(u.id), hitT: -1, seenAlive: u.alive };
            units.set(u.id, v);
            return v;
        }
        function remove(id) {
            const v = units.get(id);
            if (!v) return;
            scene.remove(v.rig.root);
            v.flash.update(0, null);
            units.delete(id);
        }

        // Pose every soldier for the frame (camera: the world's, which the
        // flashes face).
        function update(world, dt, camera) {
            const seen = new Set();
            for (const u of world.soldiers) {
                seen.add(u.id);
                const v = units.get(u.id) || add(u);
                if (!v) continue;
                if (u.alive && !v.seenAlive) v.anim.reset();
                v.seenAlive = u.alive;
                const p = u.body, A = u.arsenal, slot = A.slots[A.cur];
                if (v.gunId !== slot.id) {
                    const g = gunFor(slot.def.kind, slot.parts);
                    v.anim.setGun(g); v.gunId = slot.id; v.muzzle = g.getObjectByName('muzzle') || null;
                }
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
                v.flash.update(dt, live && u.alive ? v.muzzle : null, camera, null);
            }
            for (const id of [...units.keys()]) if (!seen.has(id)) remove(id);
            // All in, guns in hand: compile them, hidden, then show them.
            if (!live && !warming && units.size && Characters.SIDES.every(s => made[s])) {
                warming = true;
                const roots = [...units.values()].map(v => v.rig.root).concat(flashRoot);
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
        // Soldier `id` fired: its flash as `look` (scaled by `size`); where
        // its muzzle is and the way it points ({ pos, dir }, world), or null
        // if it is not drawn.
        const mPos = new THREE.Vector3(), mQ = new THREE.Quaternion(), mDir = new THREE.Vector3();
        function shot(id, look, size = 1) {
            const v = units.get(id);
            if (!v || !live || !v.muzzle) return null;
            v.flash.fire(size === 1 ? look : { ...look, size: (look.size || 0.2) * size, length: (look.length || 0.25) * size, width: (look.width || 0.08) * size }, 0);
            v.muzzle.getWorldPosition(mPos); v.muzzle.getWorldQuaternion(mQ);
            return { pos: mPos, dir: mDir.set(0, 0, -1).applyQuaternion(mQ) };
        }

        // Every soldier taken away (another map: its ids start again).
        function reset() { for (const id of [...units.keys()]) remove(id); }

        return {
            build, update, event, shot, reset,
            // A side's first-person arms ({ root, rig, sk }), once built.
            arms: side => {
                if (!madeArms[side] && building) buildArms(side).catch(e => console.error('arms', e));
                return madeArms[side] || null;
            },
            // The flashes' glow, x this (more with no bloom).
            set flashGlow(k) { glow = k; for (const f of flashes.values()) f.glowBoost = k; },
            get ready() { return live && Characters.SIDES.every(s => made[s]); },
            get units() { return units; },
            stats
        };
    }
    return { create };
})();
