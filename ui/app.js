// Start-up, the frame loop, turning simulation events into sound, effects
// and animation, the start/pause menu with settings and the map played on
// (switching rebuilds the world), being hit, going down and standing up
// again, and the mod bench in the indoor range (fitting attachments).
const App = (() => {
    const cfg = gameConfig, D2R = Math.PI / 180;
    let world, view, fx, anim, vm, cam, post, soldiers, canvas, last = 0, playing = false;
    // started: the game has had the pointer once (Esc then means resume);
    // resumeHint: the pause menu was closed with Esc but the browser would
    // not lock the pointer on Esc, so the next click or key does.
    let started = false, pausedAt = 0, resumeHint = false;
    let turnYaw = 0, turnPitch = 0, lastRoll = 0, prevCrouch = false, best = 0, newBest = false;
    let fpsN = 0, fpsT = 0, fps = 0;
    // Tracers and muzzle smoke start at the muzzle as drawn, known once the
    // gun is posed for the frame.
    const tracerQueue = [], smokeQueue = [];
    let warmed = false, firstFrame = null, ticks = 0;
    const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), bufSize = new THREE.Vector2();
    const keyDir = new THREE.Vector3(), keyArr = [0, 0, 0], keyCol = new THREE.Color(), tmpCol = new THREE.Color();

    // Start-up in steps, the page told what is under way between them
    // (status(text)), resolving once the first frame can draw without a
    // stall: textures and models, then every shader compiled in the
    // background. The soldiers' layers build in workers meanwhile; their
    // materials and meshes wait for the first frame.
    async function start(status = () => {}) {
        const step = async text => {
            status(text);
            // Let the text paint (or move on in a hidden tab).
            await new Promise(r => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 100); });
        };
        Settings.load();
        canvas = document.getElementById('game');
        world = Sim.create(cfg, (Date.now() & 0xffff) + 1, Settings.parts(), { map: Settings.get('map') });
        const G = cfg.graphics;
        await step('正在生成场地…');
        view = WorldView.create(canvas, world);
        // The soldiers' detail by the quality chosen at start.
        soldiers = SoldiersView.create(view.scene, cfg, {
            res: cfg.soldiers.res[Settings.get('quality')] || cfg.soldiers.res.medium,
            arms: cfg.soldiers.arms.res[Settings.get('quality')] || cfg.soldiers.arms.res.medium,
            wait: new Promise(r => { firstFrame = r; }),
            warm: objs => post.compileFor(objs, view.scene, view.camera),
            flash: G.fx.flash
        });
        soldiers.build(world.me.side || 'west').catch(e => console.error('soldiers', e));
        await step('正在准备特效和枪械…');
        fx = Fx.create(view.scene, { fx: G.fx, sparkHdr: G.sparkHdr, tracerHdr: G.tracerHdr, surfaces: view.surfaces });
        anim = WeaponAnim.create();
        vm = Viewmodel.create({
            makeGun: Guns.make, flash: G.fx.flash,
            sleeveMat: Materials.cloth(0x4b5541, 0.95), gloveMat: Materials.cloth(0x2a2a2c, 0.8)
        });
        vm.setLighting({ dir: G.sun.dir, color: G.sun.color, intensity: G.sun.intensity, env: view.env, envIntensity: G.gun.env, fill: G.gun.fill });
        post = Post.create(view.renderer, { grade: G.grade });
        vm.setWeapon(Weapons.current(world).def.kind, Weapons.current(world).parts);
        cam = FpsCamera.create(view.camera);
        best = Settings.best();
        Hud.init();
        Hud.show(true);
        Input.init(canvas, { onLockChange, onKey, scoped: () => !!Weapons.current(world).def.scope });
        // A touch screen: on-screen controls in place of the pointer lock.
        Touch.init({ onPause: pauseTouch, onBench: () => { if (playing && !bench && nearBench()) openBench(); } });
        Sfx.setVolume(Settings.get('volume'));
        preloadSounds();
        Settings.onChange((k, v) => {
            if (k === 'volume') Sfx.setVolume(v);
            if (k === 'quality') applyQuality(v);
            if (k === 'map' && v !== world.mapId) switchMap(v);
        });
        buildMenu();
        initBench();
        window.addEventListener('resize', resize);
        applyQuality(Settings.get('quality'));
        await step('正在编译着色器…');
        await post.compileAsync(view.scene, view.camera, vm.scene, vm.camera);
        // The first frame behind the loading text: what still compiles on
        // first use (shadow maps; all of it where the browser cannot
        // compile in the background) does so here.
        last = performance.now();
        tick(last);
        requestAnimationFrame(frame);
    }

    // The player's arms in first person: its side's sleeves and gloves once
    // built and their shaders compiled in the background (the view model's
    // plain boxes until then), again for the other side's on a map where the
    // player is on it.
    const fpArms = {};
    let armsSide = null, armsBusy = false;
    function updateArms() {
        const side = world.me.side || 'west';
        if (armsSide === side || armsBusy) return;
        const made = soldiers.arms(side);
        if (!made) return;
        armsBusy = true;
        const a = fpArms[side] || (fpArms[side] = FpArms.create(made.rig, made.sk, cfg.soldiers.arms.anim));
        post.compileFor([a.root], vm.scene, vm.camera).catch(e => console.error('arms warm', e)).then(() => {
            armsBusy = false;
            if ((world.me.side || 'west') !== side) return;
            vm.setArms(a); armsSide = side;
        });
    }

    // Another map: a new world on it (the guns' fitted parts kept), its view
    // built, the old one's marks, soldiers and sounds in flight dropped.
    function switchMap(id) {
        if (bench) dropBench();
        world = Sim.create(cfg, (Date.now() & 0xffff) + 1, Settings.parts(), { map: id });
        view.setMap(world);
        fx.decals.clear();
        soldiers.reset();
        const w = Weapons.current(world);
        vm.setWeapon(w.def.kind, w.parts);
        foley = null; tracerQueue.length = 0; smokeQueue.length = 0;
        newBest = false; warmed = false;
        Input.clearAds();
    }

    // The pixel ratio by the preset: the screen's, at most Q.pixelRatio, but
    // raised on a small dense screen (a phone) until its short side draws
    // Q.rows pixels; never past the screen's own. Again on every resize (a
    // phone turned, full screen, another monitor).
    let quality = null;
    function resize() {
        if (quality) {
            const dpr = window.devicePixelRatio || 1;
            const short = Math.min(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
            view.renderer.setPixelRatio(Math.min(dpr, Math.max(quality.pixelRatio, quality.rows / Math.max(1, short))));
        }
        view.resize();
        view.renderer.getDrawingBufferSize(bufSize);
        post.setSize(bufSize.x, bufSize.y);
    }

    // Graphics preset (gameConfig.graphics.quality): resolution, MSAA, AO,
    // bloom and shadow map sizes.
    function applyQuality(name) {
        const G = cfg.graphics, Q = quality = G.quality[name] || G.quality.medium;
        view.setShadowSize(Q.shadow);
        vm.setLighting({ shadow: Q.gunShadow });
        post.configure({
            samples: Q.samples,
            ao: Q.ao ? { ...G.ao, samples: Q.ao, half: Q.aoHalf } : null,
            bloom: Q.bloom ? G.bloom : null
        });
        // With no bloom the muzzle flash's own glow stands in for it.
        vm.flashGlow = soldiers.flashGlow = Q.bloom ? 1 : G.fx.flash.glowNoBloom;
        resize();
    }

    function onLockChange(on) {
        playing = on;
        resumeHint = false;
        if (on) started = true;
        // The bench freed the cursor: no pause menu.
        if (!on && bench && bench.open) return;
        Hud.show(true);
        if (on) { document.getElementById('menu').hidden = true; Sfx.unlock(); Input.takeLook(); }
        else showPause();
    }
    // The pause menu; keys pressed before it showed (the Esc that unlocked
    // the pointer, if the browser passes it on) are not its.
    function showPause() {
        document.getElementById('menu').hidden = false;
        document.getElementById('menu-title-sub').textContent = '已暂停';
        pausedAt = performance.now(); resumeHint = false;
    }
    // Touch screens: playing needs no pointer lock; the start button begins
    // (full screen and held sideways where the browser allows), the pause
    // button or leaving the page pauses.
    function playTouch() {
        playing = started = true;
        document.getElementById('menu').hidden = true;
        Sfx.unlock();
        Hud.show(true); Touch.show(true);
        Input.takeLook(); Touch.takeLook();
        const de = document.documentElement;
        if (!document.fullscreenElement && de.requestFullscreen) {
            de.requestFullscreen({ navigationUI: 'hide' }).then(() => {
                if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
            }).catch(() => {});
        }
    }
    function pauseTouch() {
        if (!playing || bench) return;
        playing = false;
        Touch.show(false);
        showPause();
    }
    function onKey(code) {
        if (code === 'KeyF' && !bench && nearBench()) openBench();
        if (code === 'KeyT') { const s = world.stats; s.shots = s.hits = s.heads = s.kills = 0; s.lastTTK = -1; }
        if (code === 'KeyH') document.getElementById('help').hidden = !document.getElementById('help').hidden;
    }

    // Vertical FOV (degrees) for the horizontal-at-16:9 setting.
    function hipVfov() { return 2 * Math.atan(Math.tan(Settings.get('fov') * D2R / 2) / (16 / 9)) / D2R; }

    function frame(now) {
        requestAnimationFrame(frame);
        if (frozen) { last = now; return; }
        tick(now);
    }
    function tick(now) {
        const dt = Math.min(0.1, Math.max(0, (now - last) / 1000 || 0));
        last = now;
        fpsN++; fpsT += dt;
        if (fpsT >= 0.5) { fps = Math.round(fpsN / fpsT); fpsN = 0; fpsT = 0; }

        const A = world.arsenal, p = world.player, w = Weapons.current(world), def = w.def;
        // Down: the gun lowers, the eye falls and rolls, the picture greys.
        const me = world.me, HD = cfg.hurt.down, downT = me.alive ? -1 : me.deadT;
        const lowerK = downT < 0 ? 0 : Math.min(1, downT / HD.lower), fallK = downT < 0 ? 0 : M.smooth(0, 1, downT / HD.fall);
        const adsE = Weapons.adsEase(world) * (1 - lowerK);
        const scopeBlend = def.scope ? M.smooth(0.7, 1, A.ads) * (1 - lowerK) : adsE;
        const vHip = hipVfov(), tHip = Math.tan(vHip * D2R / 2), tAds = tHip / def.adsZoom;
        const vfov = 2 * Math.atan(M.lerp(tHip, tAds, scopeBlend)) / D2R;

        turnYaw = 0; turnPitch = 0;
        const atBench = !!(bench && bench.open);
        if (playing && !atBench) {
            const { dx, dy } = Input.takeLook();
            // ADS sensitivity follows the zoom so the same mouse move sweeps the same part of the screen.
            const k = cfg.look.degPerCount * Settings.get('sens') * (Math.tan(vfov * D2R / 2) / tHip) * M.lerp(1, Settings.get('adsSens'), adsE);
            // A finger dragged: degrees per CSS pixel, matched to the zoom likewise.
            const t = Touch.takeLook(), kt = cfg.touch.degPerPx * Settings.get('touchSens') * (Math.tan(vfov * D2R / 2) / tHip) * M.lerp(1, Settings.get('adsSens'), adsE);
            turnYaw = -dx * k - t.dx * kt; turnPitch = (-dy * k - t.dy * kt) * (Settings.get('invertY') ? -1 : 1);
            Sim.look(world, turnYaw, turnPitch);
            const inp = Input.read();
            if (debugHold) Object.assign(inp, debugHold);
            if (debugOnce) { Object.assign(inp, debugOnce); debugOnce = null; }
            Sim.step(world, inp, dt);
            // Sprinting stands up straight: a toggled lean is let go.
            if (world.player.sprinting) Input.clearLean();
            handleEvents(world.events);
            foleyStep();
        } else if (atBench) {
            // At the bench the world goes on; the player stands still (a gun
            // picked at the bench is drawn meanwhile).
            Sim.step(world, { move: { f: 0, s: 0 }, sprint: false, crouch: world.player.crouched, ads: false, fire: false, firePressed: false,
                jump: false, reload: false, swap: false, slot: bench.slot, cycle: 0 }, dt);
            bench.slot = -1;
            handleEvents(world.events);
            foleyStep();
        }

        // Pose the gun from the game's own timers.
        const act = A.action;
        const curW = Weapons.current(world), cdef = curW.def;
        const stride = p.sprinting ? cfg.player.sprintStride : cfg.player.stride;
        const stepRate = p.onGround && me.alive ? Math.hypot(p.vx, p.vz) / stride : 0;
        if (p.crouched !== prevCrouch) { anim.impulse('crouch', p.crouched ? 1 : -0.6); prevCrouch = p.crouched; }
        // A lean rolls the view (its top toward the side leaned to).
        const roll = -p.lean * cfg.player.lean.roll, turnRoll = roll - lastRoll;
        lastRoll = roll;
        const pose = anim.update(dt, {
            ads: adsE, sprint: p.sprinting && me.alive, stepRate, grounded: p.onGround, crouch: p.crouch,
            strafe: strafeOf(p), turnYaw, turnPitch, turnRoll,
            action: downT >= 0 ? { type: 'holster', p: lowerK, dur: HD.lower }
                : { type: act.type, p: act.dur ? Math.min(1, act.t / act.dur) : 0, dur: act.dur, kind: act.kind, marks: act.marks, phase: act.phase, from: act.from },
            empty: curW.mag === 0, lockBack: !!cdef.lockBack, style: vm.style
        });

        const eye = Player.eye(p, cfg.player);
        // Falling the way the killing bullet went (a roll to the right: negative).
        const hd = me.lastHit && me.lastHit.dir, yr = p.yaw * D2R;
        const fallRoll = fallK && -(hd && Math.cos(yr) * hd.x - Math.sin(yr) * hd.z < 0 ? -1 : 1) * HD.roll * fallK;
        cam.update(dt, { x: eye.x, eyeY: M.lerp(eye.y, p.y + HD.eye, fallK), z: eye.z, yaw: p.yaw + A.sway.y, pitch: p.pitch + A.sway.p, roll: roll + fallRoll, fov: vfov,
            stepRate, grounded: p.onGround, sprint: p.sprinting && me.alive, ads: adsE, pose });
        const W = view.renderer.domElement.clientWidth || window.innerWidth, H = view.renderer.domElement.clientHeight || window.innerHeight;
        if (bench) benchView(dt, W / H);
        else post.blend(downT < 0 ? 0 : M.smooth(0, 1, downT / HD.grey), HD.look);
        view.camera.updateMatrixWorld();
        view.update(world, dt);
        soldiers.update(world, dt, view.camera);
        updateArms();
        // Indoors the gun's sun gives way to the lamps overhead, and the
        // sounds' outdoor tails to the room's reverb.
        const G = cfg.graphics, k = view.indoor, K = G.indoor.gunKey;
        Sfx.setRoom(k);
        fx.setEnv(k);
        keyDir.fromArray(G.sun.dir).normalize().lerp(tmpV.fromArray(K.dir).normalize(), k);
        vm.setLighting({ dir: keyDir.toArray(keyArr), color: keyCol.set(G.sun.color).lerp(tmpCol.set(K.color), k), intensity: M.lerp(G.sun.intensity, K.intensity, k),
            envIntensity: M.lerp(G.gun.env, G.indoor.gunEnv, k), fill: M.lerp(G.gun.fill, G.indoor.gunFill, k) });
        vm.update(pose, dt, W / H, view.camera);
        const scoped = cdef.scope ? M.smooth(0.82, 0.96, A.ads) * (1 - lowerK) : 0;
        vm.visible = scoped < 0.98 && !(bench && bench.t > 0.02) && lowerK < 1;

        // Tracers and smoke start at the muzzle as seen on screen: on the
        // line through it from the eye (the gun is drawn with its own field
        // of view), smoke drifting off along the bore.
        while (tracerQueue.length || smokeQueue.length) {
            const m = vm.muzzleNdc();
            tmpV.set(m.x, m.y, 0.5).unproject(view.camera).sub(view.camera.position).normalize();
            if (tracerQueue.length) fx.tracer(tmpV2.copy(view.camera.position).addScaledVector(tmpV, 1.2), tracerQueue.shift());
            else fx.smoke(tmpV2.copy(view.camera.position).addScaledVector(tmpV, G.fx.smoke.at), vm.muzzleDir(tmpV), smokeQueue.shift());
        }
        fx.update(dt);
        // Once the gun is up, compile what has not been drawn yet (the muzzle
        // flash, particles, tracers), so the first shot does not stall.
        if (!warmed && vm.active) { post.compile(view.scene, view.camera, vm.scene, vm.camera); warmed = true; }
        post.render(view.scene, view.camera, vm.active ? vm.scene : null, vm.camera);
        // The frame after that (shown, the loading text gone) lets the
        // soldiers' materials and meshes start.
        if (firstFrame && ++ticks >= 2) { setTimeout(firstFrame, 0); firstFrame = null; }

        const B = A.breath;
        Touch.update({ scoped: scoped > 0.5 && !!cdef.breath, nearBench: playing && !bench && nearBench(), slot: A.cur, slots: A.slots.map(s => s.def.name.split(' ')[0]) });
        Hud.update(dt, {
            spread: Weapons.spread(world), fov: vfov, h: H, ads: adsE, sprinting: p.sprinting,
            lowered: !me.alive || act.type === 'holster' || act.type === 'draw' && act.t / act.dur < 0.6,
            scope: scoped, breath: B.left, breathMax: cdef.breath || 0, holding: B.holding, gasp: B.gasp > 0,
            slot: A.cur, slots: A.slots.map(s => s.def.name.split(' ')[0]), name: cdef.name, mode: cdef.mode,
            mag: curW.mag, magSize: cdef.mag, reloading: act.type === 'reload' || act.type === 'shells',
            reloadP: act.type === 'shells' ? curW.mag / cdef.mag : act.dur ? act.t / act.dur : 0,
            stats: world.stats, drill: world.mapId === 'range' ? world.drill : null, best, newBest, fps, raw: Input.raw,
            me: { hp: me.hp, maxHp: me.maxHp, alive: me.alive, x: p.x, z: p.z, yaw: p.yaw, by: me.alive ? '' : downBy(me), respawnIn: cfg.soldiers.respawn - me.deadT },
            prompt: resumeHint && !playing ? '点击画面或按任意键继续 · Esc 打开菜单' : playing && !bench && nearBench() && !Touch.on ? '[F] 改装台' : '',
            project: pt => {
                tmpV.set(pt.x, pt.y, pt.z).project(view.camera);
                if (tmpV.z > 1) return null;
                return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H };
            }
        });
    }

    // Who put the player down: side, gun, distance, a headshot.
    const SIDE = { west: '西方士兵', east: '东方士兵' };
    function downBy(me) {
        const h = me.lastHit;
        if (!h) return '';
        const by = world.units.find(u => u.id === h.by), gun = cfg.weapons[h.weapon];
        const dist = h.from ? Math.round(Math.hypot(h.from.x - me.body.x, h.from.z - me.body.z)) : 0;
        return ['被' + (by ? SIDE[by.side] : '流弹') + '击倒', gun ? gun.name : '', dist ? dist + ' 米' : '', h.zone === 'head' ? '爆头' : ''].filter(Boolean).join(' · ');
    }
    // A soldier killed, for the feed: the player is 你, the others by side
    // and number (西方 1 ..), coloured by whose side they are on.
    const SIDE_SHORT = { west: '西方', east: '东方' };
    function nameOf(u) {
        if (!u) return { name: '?', rel: 'foe' };
        if (u === world.me) return { name: '你', rel: 'me' };
        const n = world.soldiers.filter(q => q.side === u.side).indexOf(u) + 1;
        return { name: SIDE_SHORT[u.side] + ' ' + n, rel: Soldiers.foes(u, world.me) ? 'foe' : 'friend' };
    }
    function feedKill(e) {
        const by = world.units.find(u => u.id === e.by), to = world.units.find(u => u.id === e.target), gun = cfg.weapons[e.weapon];
        Hud.kill(nameOf(by), gun ? gun.name.split(' ')[0] : '', nameOf(to), !!e.head);
    }
    // A hit taken (e.target is the player): red at the edges, an arc toward
    // where it came from, a thump; a kill ends aiming and the bench.
    function hurt(e) {
        const HC = cfg.hurt;
        Hud.hurt(Math.min(HC.max, e.damage * HC.edge), e.from);
        Sfx.hurt(e.kill ? 1 : Math.min(1, e.damage / 50));
        if (e.kill) { Input.clearAds(); if (bench && bench.open) closeBench(); }
    }
    // A soldier's shot: heard from where it stands (quieter with distance,
    // a teammate's quieter still, later by the speed of sound); its flash, smoke and tracer from its
    // muzzle as drawn, the flash lighting the world when near (the player's
    // own shot's light first).
    let ownFlashT = -1e9;
    function soldierShot(e) {
        const u = world.units.find(v => v.id === e.actor);
        if (!u) return;
        const def = Weapons.defOf(u.view, e.weapon), p = world.player, HC = cfg.hurt, G = cfg.graphics;
        const d = Math.hypot(u.body.x - p.x, u.body.y - p.y, u.body.z - p.z);
        const db = -HC.quiet * Math.log2(Math.max(1, d / HC.near)) - (Soldiers.foes(u, world.me) ? 0 : HC.friend);
        if (def.shot) Sfx.play(def.shot, { room: 'shot', db, delay: d / 343 });
        nearMiss(e);
        const look = def.flash || {}, m = soldiers.shot(e.actor, look, G.fx.soldierFlash.size);
        if (e.tracer && e.end) fx.tracer(m ? m.pos : e.from, e.end);
        if (!m) return;
        if (look.smoke) fx.smoke(m.pos, m.dir, look.smoke);
        if (d < G.fx.soldierFlash.light && world.time - ownFlashT > G.fx.flash.light.time) view.flash(m.pos, look.light === undefined ? 1 : look.light);
    }
    // A soldier's bullet that went by the player's head (within
    // audio.whiz.near, past it: not stopping short of it, not in it): its
    // whiz, from the side it passed on, as it gets there.
    function nearMiss(e) {
        const W = cfg.audio.whiz, a = e.from, b = e.end;
        if (!a || !b || !world.me.alive) return;
        const P = Player.eye(world.player, cfg.player), p = world.player;
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L2 = dx * dx + dy * dy + dz * dz;
        if (L2 < 1e-6) return;
        const u = ((P.x - a.x) * dx + (P.y - a.y) * dy + (P.z - a.z) * dz) / L2;
        if (u <= 0 || u >= 1) return;
        // It ended in the player (a hit, felt instead).
        if (Math.abs(b.x - p.x) < 0.5 && Math.abs(b.z - p.z) < 0.5 && b.y > p.y - 0.1 && b.y < P.y + 0.4) return;
        const cx = a.x + dx * u - P.x, cy = a.y + dy * u - P.y, cz = a.z + dz * u - P.z, d = Math.hypot(cx, cy, cz);
        if (d > W.near) return;
        const y = p.yaw * D2R, side = d > 0.05 ? (cx * Math.cos(y) - cz * Math.sin(y)) / d : 0;
        Sfx.whiz(d, side, u * Math.sqrt(L2) / W.speed);
    }
    // Another's bullet striking far m from the player's head: its snap,
    // from the side it struck on.
    function snapNear(e, far) {
        if (!world.me.alive || far > cfg.audio.impact.snap.near) return;
        const eye = view.camera.position, dx = e.point.x - eye.x, dz = e.point.z - eye.z, h = Math.hypot(dx, dz);
        const y = world.player.yaw * D2R, side = h > 0.1 ? (dx * Math.cos(y) - dz * Math.sin(y)) / h : 0;
        Sfx.snap(far, side);
    }
    // A soldier's footstep, quieter with distance, from its side.
    function soldierStep(e) {
        const u = world.units.find(v => v.id === e.actor), S = cfg.audio.steps;
        if (!u) return;
        const eye = view.camera.position, dx = u.body.x - eye.x, dz = u.body.z - eye.z, d = Math.hypot(dx, dz);
        if (d > S.far) return;
        // The camera's right on the ground, from its yaw.
        const y = world.player.yaw * D2R, side = d > 0.1 ? (dx * Math.cos(y) - dz * Math.sin(y)) / d : 0;
        Sfx.step(e.sprint, { db: S.db - S.fall * Math.log2(Math.max(1, d / S.near)), pan: side * S.pan });
    }

    // Sideways speed relative to the view, -1..1 (for the strafe lean).
    function strafeOf(p) {
        const y = p.yaw * D2R;
        return M.clamp((p.vx * Math.cos(y) - p.vz * Math.sin(y)) / cfg.player.walk, -1, 1);
    }

    // Sounds rendered from recipes (ui/sfx_synth.js): each gun's shot and
    // reload foley, rendered once the audio is unlocked.
    function preloadSounds() {
        const names = ['tick'];
        for (const id in cfg.weapons) {
            const def = cfg.weapons[id], F = foleyOf(id);
            if (def.shot) names.push(def.shot);
            for (const slot in def.parts || {}) for (const a of Object.values(def.parts[slot])) if (a.shot) names.push(a.shot);
            if (F) for (const k in F) for (const c of F[k]) names.push(c[2]);
            if (def.cycleFoley) for (const c of def.cycleFoley) names.push(c[2]);
        }
        for (const k in cfg.inspect.foley) for (const c of cfg.inspect.foley[k]) names.push(c[2]);
        names.push('hitBody', 'hitHead', 'hitKill', 'whiz', 'steelRing', 'impactFlesh', 'impactDummy', 'impactBoard', 'impactWood', 'impactConcrete', 'impactDirt', 'impactSoft', 'impactMetal', 'impactSnap');
        const A = cfg.audio;
        Sfx.preload(names, { level: A.synthLevel, takes: A.takes, pitch: A.pitch, room: A.room, hit: A.hit, impact: A.impact, whiz: A.whiz });
    }

    // Foley (game_config.js): cues [anchor, seconds from it, sound, dB] on
    // the clock of what the gun is doing: a reload (reload.foley.tac /
    // .empty; anchors start, end and its marks), each phase of a shell
    // reload (reload.foley[phase]: start, insert (one per shell), end, open,
    // port, close, pump; anchors start, end, back, fwd) and the bolt or pump
    // cycle after a shot (cycleFoley; start, end, back, fwd), and an
    // inspection (inspect.foley.look; anchors start, end and its marks; .out
    // when cut short, start and end). Each cue plays
    // as the clock passes it. When the action ends, or a phase or the next
    // shell begins, the cues left (a magazine landing) are queued with their
    // delay; a cancelled reload, or an action cut short by another, drops them.
    let foley = null;
    const foleyOf = id => cfg.weapons[id].reload && cfg.weapons[id].reload.foley;
    function foleyCues(def, act) {
        const F = def.reload && def.reload.foley;
        if (act.type === 'reload') return F && F[act.kind];
        if (act.type === 'shells') return F && F[act.phase];
        if (act.type === 'cycle') return def.cycleFoley;
        if (act.type === 'inspect') return cfg.inspect.foley[act.phase];
        return null;
    }
    // Whether what the gun is doing now has its own foley (then the old
    // generic sounds for its events stay quiet).
    const hasFoley = () => !!foleyCues(Weapons.current(world).def, world.arsenal.action);
    function foleyStep() {
        const act = world.arsenal.action;
        if (foley && (foley.act !== act || foley.phase !== act.phase || act.t < foley.t)) {
            // Over: it ran its course (then the next phase, the next shell,
            // idle or the next shot follows) or something else cut it short.
            const a0 = foley.act, done = a0 === act || act.type === 'idle' || a0.t >= a0.dur;
            // Its clock now: a shell phase that ended started the next one at t - dur.
            const now = a0.t < foley.t ? foley.dur + a0.t : a0.t;
            if (done) for (const c of foley.cues) Sfx.play(c.name, { db: c.db, delay: Math.max(0, c.t - now) });
            foley = null;
        }
        if (!foley) {
            const list = foleyCues(Weapons.current(world).def, act);
            if (!list) return;
            const mk = Weapons.marksOf(act), at = a => (a === 'start' ? 0 : a === 'end' ? act.dur : mk[a] * act.dur);
            foley = { act, phase: act.phase, dur: act.dur, t: 0, cues: list.map(([a, dt, name, db]) => ({ t: at(a) + dt, name, db })).sort((x, y) => x.t - y.t) };
        }
        foley.t = act.t;
        const cues = foley.cues;
        while (cues.length && cues[0].t <= act.t) { const c = cues.shift(); Sfx.play(c.name, { db: c.db }); }
    }

    function handleEvents(events) {
        const eye = Player.eye(world.player, cfg.player);
        for (const e of events) {
            // A soldier's own doings are its body's to show (its shots and
            // steps heard).
            if (e.actor) {
                soldiers.event(e);
                if (e.type === 'shot') soldierShot(e);
                else if (e.type === 'step') soldierStep(e);
                continue;
            }
            switch (e.type) {
                case 'shot': {
                    // As fitted: a suppressor has its own shot and hardly any flash.
                    const def = Weapons.defOf(world, e.weapon);
                    if (def.shot) Sfx.play(def.shot, { room: 'shot' }); else Sfx.gun(def.kind);
                    anim.fire(def.vis, !!vm.data.boltOnFire);
                    const look = def.flash || {};
                    vm.fire(e.ads, look);
                    // The flash's light on the world, from the muzzle as seen on screen.
                    const m = vm.muzzleNdc();
                    tmpV.set(m.x, m.y, 0.5).unproject(view.camera).sub(view.camera.position).normalize();
                    view.flash(tmpV2.copy(view.camera.position).addScaledVector(tmpV, cfg.graphics.fx.smoke.at), look.light === undefined ? 1 : look.light);
                    ownFlashT = world.time;
                    if (look.smoke) smokeQueue.push(look.smoke);
                    if (e.tracer && e.end) tracerQueue.push(e.end);
                    break;
                }
                case 'impact': {
                    // On the player itself: its hurt cue says it.
                    if (e.mat === 'soldier' && e.target === world.me.id) break;
                    // A soldier's bullet: thrown off its way, sized and
                    // heard by how far it is from the player.
                    const far = e.by ? Math.hypot(e.point.x - eye.x, e.point.y - eye.y, e.point.z - eye.z) : e.dist;
                    fx.impact(e.by ? { ...e, dist: far } : e, e.from || eye);
                    // A plate rings from its hit (once a blow, pellets and all);
                    // steel that is not a target (a car) is struck like the rest.
                    const plate = (e.mat === 'steel' || e.mat === 'start') && e.target >= 0;
                    if (!e.quiet && !e.exit && !plate) Sfx.impact(e.mat, far, e.look);
                    // Another's bullet striking close by: a sharp snap.
                    if (e.by && !e.exit && cfg.audio.impact.snap.mats.includes(e.mat) && !plate) snapNear(e, far);
                    break;
                }
                case 'hit':
                    if (e.kind === 'soldier' && e.kill) feedKill(e);
                    if (e.kind === 'soldier' && e.target === world.me.id) { hurt(e); break; }
                    if (e.kind === 'steel' || e.kind === 'start') {
                        const tg = world.targets[e.target];
                        Sfx.steel(e.dist, tg.size, e.blow / cfg.audio.impact.steel.ref);
                    }
                    // Only the player's own hits are marked.
                    if (e.by) break;
                    if (e.kind === 'soldier') {
                        Hud.hitmarker(e.zone, e.kill);
                        Sfx.hitmark(e.zone, e.kill);
                        Hud.damage(e.point, e.damage, e.head, e.kill);
                    } else if (e.kind === 'dummy' || e.kind === 'popup') {
                        Hud.hitmarker(e.zone, e.kill);
                        Sfx.hitmark(e.zone, e.kill);
                        if (e.kind === 'dummy') Hud.damage(e.point, e.damage, e.head, e.kill);
                    } else Hud.hitmarker('steel', false);
                    break;
                case 'respawn': {
                    // Up again (where its side starts), with the gun it had.
                    const w = Weapons.current(world);
                    vm.setWeapon(w.def.kind, w.parts);
                    Input.clearAds(); Input.clearLean();
                    break;
                }
                case 'dry': Sfx.dry(); break;
                case 'reload': Input.clearAds(); break;
                case 'reloadCancel': if (foley) foley.cues.length = 0; break;
                // A gun with reload foley hears it from its cue list instead.
                case 'magOut': if (!foleyOf(e.weapon)) Sfx.magOut(cfg.weapons[e.weapon].kind); anim.impulse('magOut'); break;
                case 'magIn': if (!foleyOf(e.weapon)) Sfx.magIn(cfg.weapons[e.weapon].kind); anim.impulse('magIn'); break;
                case 'bolt': if (!foleyOf(e.weapon)) Sfx.bolt(cfg.weapons[e.weapon].kind); anim.impulse('bolt'); break;
                case 'cycleBack': {
                    const pump = cfg.weapons[e.weapon].mode === 'pump';
                    if (!hasFoley()) { if (pump) Sfx.pump(false); else Sfx.cycleBack(); }
                    // A reload's pump or bolt has no case to throw, unless it opens a fired gun.
                    if (!e.reload || e.eject) vm.eject();
                    anim.impulse('cycle');
                    break;
                }
                case 'cycleFwd':
                    if (!hasFoley()) { if (cfg.weapons[e.weapon].mode === 'pump') Sfx.pump(true); else Sfx.cycleFwd(); }
                    anim.impulse('cycle');
                    break;
                case 'shellIn': if (!hasFoley()) Sfx.shellIn(cfg.weapons[e.weapon].mode !== 'pump'); anim.impulse('shellIn'); break;
                case 'holster': Sfx.holster(); Input.clearAds(); break;
                case 'draw': vm.setWeapon(cfg.weapons[e.weapon].kind, world.arsenal.slots[e.slot].parts); Sfx.draw(cfg.weapons[e.weapon].kind); anim.impulse('draw'); break;
                case 'adsIn': Sfx.ads(true); break;
                case 'adsOut': Sfx.ads(false); break;
                case 'step': Sfx.step(e.sprint); break;
                case 'jump': Sfx.jump(); anim.impulse('jump'); break;
                case 'land': Sfx.land(e.speed); anim.impulse('land', M.clamp(e.speed / 6, 0.3, 1.5)); break;
                case 'sprintCancel': Input.cancelSprint(); break;
                case 'standUp': Input.clearCrouch(); break;
                case 'breathIn': Sfx.breath('in'); break;
                case 'breathOut': Sfx.breath('out'); break;
                case 'gasp': Sfx.breath('gasp'); break;
                case 'popup': Sfx.popup(true, e.dist); break;
                case 'drillCount': {
                    newBest = false;
                    Sfx.beep(880);
                    setTimeout(() => Sfx.beep(880), e.time * 500);
                    break;
                }
                case 'drillGo': Sfx.beep(1760, 0.25); break;
                case 'drillEnd':
                    Sfx.beep(1320, 0.15); setTimeout(() => Sfx.beep(1760, 0.3), 160);
                    if (!best || e.time < best) { best = e.time; newBest = true; Settings.setBest(best); }
                    break;
            }
        }
    }

    // ---- menu ----
    function buildMenu() {
        const body = document.getElementById('settings-body');
        let rows = [
            ['touchSens', '触屏灵敏度', 'range', 0.3, 3, 0.05],
            ['sens', '鼠标灵敏度', 'range', 0.3, 8, 0.05],
            ['adsSens', '开镜灵敏度倍率', 'range', 0.3, 2, 0.05],
            ['fov', '视野 (水平)', 'range', 70, 120, 1],
            ['volume', '音量', 'range', 0, 1, 0.05],
            ['quality', '画质', 'choice', ['low', '低'], ['medium', '中'], ['high', '高']],
            ['adsMode', '开镜', 'choice', ['hold', '按住'], ['toggle', '切换']],
            ['sprintMode', '冲刺', 'choice', ['hold', '按住'], ['toggle', '切换']],
            ['crouchMode', '蹲下 (C)', 'choice', ['hold', '按住'], ['toggle', '切换']],
            ['leanMode', '侧身 (Q / E)', 'choice', ['hold', '按住'], ['toggle', '切换']],
            ['damageNumbers', '伤害数字', 'bool'],
            ['invertY', '反转 Y 轴', 'bool']
        ];
        // Keys and mouse, or the touch screen's own (aim, crouch and lean are toggles there, sprint the stick).
        const touchOnly = ['touchSens'], mouseOnly = ['sens', 'adsMode', 'sprintMode', 'crouchMode', 'leanMode'];
        rows = rows.filter(r => !(Touch.on ? mouseOnly : touchOnly).includes(r[0]));
        const fmt = (k, v) => k === 'fov' ? v + '°' : k === 'volume' ? Math.round(v * 100) + '%' : (+v).toFixed(2);
        function render() {
            body.innerHTML = '';
            for (const [k, label, type, ...a] of rows) {
                const row = document.createElement('label'); row.className = 'row';
                row.innerHTML = `<span>${label}</span>`;
                if (type === 'range') {
                    const inp = document.createElement('input'); inp.type = 'range'; inp.min = a[0]; inp.max = a[1]; inp.step = a[2]; inp.value = Settings.get(k);
                    const val = document.createElement('em'); val.textContent = fmt(k, Settings.get(k));
                    inp.addEventListener('input', () => { Settings.set(k, +inp.value); val.textContent = fmt(k, +inp.value); });
                    row.append(inp, val);
                } else if (type === 'choice') {
                    const box = document.createElement('div'); box.className = 'seg';
                    for (const [v, txt] of a) {
                        const b = document.createElement('button'); b.type = 'button'; b.textContent = txt;
                        if (Settings.get(k) === v) b.className = 'on';
                        b.addEventListener('click', () => { Settings.set(k, v); render(); });
                        box.appendChild(b);
                    }
                    row.appendChild(box);
                } else {
                    const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!Settings.get(k);
                    inp.addEventListener('change', () => Settings.set(k, inp.checked));
                    row.appendChild(inp);
                }
                body.appendChild(row);
            }
        }
        render();
        // The map: switching rebuilds the world there (ui: the map's notes).
        const MAPS = [['range', '靶场'], ['village', '村庄街道']], seg = document.getElementById('map-seg');
        function renderMaps() {
            seg.innerHTML = '';
            for (const [id, txt] of MAPS) {
                const b = document.createElement('button'); b.type = 'button'; b.textContent = txt;
                if (Settings.get('map') === id) b.className = 'on';
                b.addEventListener('click', () => { Settings.set('map', id); renderMaps(); });
                seg.appendChild(b);
            }
            for (const [id] of MAPS) document.getElementById('info-' + id).hidden = Settings.get('map') !== id;
        }
        renderMaps();
        document.getElementById('btn-play').addEventListener('click', () => { Sfx.unlock(); if (Touch.on) playTouch(); else Input.lock(); });
        document.getElementById('btn-reset').addEventListener('click', () => { Settings.reset(); render(); });
        canvas.addEventListener('click', () => { if (!playing && !bench && !Touch.on) { Sfx.unlock(); Input.lock(); } });
        // Esc in the pause menu goes back to the game. A browser locks the
        // pointer on Esc only if the page unlocked it last (the bench), not
        // the player: otherwise the menu closes to a hint, and the next
        // click or key locks it. Esc on the hint opens the menu again.
        window.addEventListener('keydown', e => {
            if (Input.locked() || bench || !started || e.repeat || e.timeStamp <= pausedAt) return;
            const menu = document.getElementById('menu');
            if (e.code === 'Escape') {
                if (!menu.hidden) { menu.hidden = true; resumeHint = true; Sfx.unlock(); Input.lock(); }
                else if (resumeHint) showPause();
            } else if (resumeHint && !e.ctrlKey && !e.altKey && !e.metaKey) { Sfx.unlock(); Input.lock(); }
        });
    }

    // ---- mod bench ----
    // F in reach of the bench (in front of it, facing it) opens it: the
    // cursor is freed, the camera moves to the bench, the gun lies on its
    // stand (drag to turn it, wheel to zoom), and the panel fits parts and
    // shows what they change. F, Esc or the button closes it. Fitted parts
    // are kept (Settings.parts).
    const SLOTS = [['muzzle', '枪口'], ['optic', '瞄具'], ['under', '下挂'], ['mag', '弹匣'], ['stock', '枪托']];
    // What the panel compares: label, value, text, and whether more is
    // better (null: neither, the change is shown uncoloured).
    const STATS = [
        // A scope's magnification.
        ['倍率', d => d.scope ? d.adsZoom : NaN, d => d.adsZoom + ' 倍', null],
        ['弹匣', d => d.mag, d => d.mag + (d.chamber ? ' + 1' : ''), true],
        ['垂直后坐', d => d.kickUp, d => d.kickUp.toFixed(2), false],
        ['水平后坐', d => d.kickSide, d => d.kickSide.toFixed(2), false],
        ['开镜时间', d => d.adsTime, d => Math.round(d.adsTime * 1000) + ' 毫秒', false],
        ['战术换弹', d => d.reload.tac, d => d.reload.tac.toFixed(2) + ' 秒', false],
        ['空仓换弹', d => d.reload.empty, d => d.reload.empty.toFixed(2) + ' 秒', false],
        ['移动速度', d => d.speed, d => Math.round(d.speed * 100) + '%', true],
        ['腰射散布', d => d.hipSpread, d => d.hipSpread.toFixed(2) + '°', false],
        // A shotgun's pellet cone, from the hip / aimed.
        ['弹丸散布', d => d.pelletSpread ? d.pelletSpread[0] : NaN, d => d.pelletSpread[0].toFixed(1) + '° / ' + d.pelletSpread[1].toFixed(1) + '°', false]
    ];
    let bench = null;
    const benchCam = new THREE.PerspectiveCamera(), spin = new THREE.Group(), gunBox = new THREE.Box3(), partBox = new THREE.Box3();
    const $ = id => document.getElementById(id);

    function nearBench() {
        if (world.mapId !== 'range' || !world.me.alive) return false;
        const B = cfg.range.bench, p = world.player;
        const dx = M.clamp(p.x, B.x[0], B.x[1]) - p.x, dz = B.z[0] - p.z, d = Math.hypot(dx, dz), y = p.yaw * D2R;
        return dz > -0.05 && d < B.reach && (d < 0.3 || (-Math.sin(y) * dx - Math.cos(y) * dz) / d > 0.4);
    }
    function openBench(keepLock) {
        // opened: keys pressed until now (the F that opened it, which the
        // bench's own key handler sees too once the pointer is free) are not
        // the bench's.
        // q: the gun's turn as dragged (shown eased), w: its spin after a
        // flick (rad/s, about a world axis); reach: how far the gun reaches
        // from its pivot, r: the reach the view is fitted to (eased).
        bench = { open: true, opened: performance.now(), t: bench ? bench.t : 0, idx: world.arsenal.cur, slot: -1,
            q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, -0.3, 0, 'YXZ')), w: new THREE.Vector3(),
            zoom: 1, zoomShown: 1, drag: null, gun: null, reach: 0.3, r: 0, free: bench ? bench.free : 0.55 };
        spin.quaternion.copy(bench.q);
        if (!keepLock) Input.unlock();
        Input.clearAds();
        Hud.show(false); Touch.show(false);
        $('bench').hidden = false;
        view.display.add(spin);
        showOnBench();
        renderBench();
    }
    // then: 'play' (lock the pointer again) or 'stay' (not, for the console
    // helper).
    function closeBench(then = 'play') {
        if (!bench || !bench.open) return;
        bench.open = false;
        $('bench').hidden = true;
        Hud.show(true);
        if (then !== 'play') return;
        // A touch screen goes straight back to its controls.
        if (Touch.on) { if (playing) Touch.show(true); return; }
        Sfx.unlock(); Input.lock();
        // Locking can be refused (too soon after unlocking, say): then pause.
        setTimeout(() => {
            if (Input.locked() || (bench && bench.open)) return;
            showPause();
        }, 500);
    }
    // The bench gone at once (another map).
    function dropBench() {
        $('bench').hidden = true;
        view.display.remove(spin);
        if (bench.gun) { spin.remove(bench.gun); dropModel(bench.gun); }
        bench = null;
        post.blend(0, null);
        Hud.show(true);
    }
    // A gun model built for the bench: its right side to the camera, its
    // surfaces reflecting the bench's softboxes (copies of the gun's
    // materials, made once each) in place of the sky.
    const benchMats = new Map();
    function benchMat(m) {
        if (!m.isMeshStandardMaterial) return m;
        let b = benchMats.get(m);
        if (!b) {
            b = m.clone();
            b.envMap = view.benchEnv; b.envMapIntensity = cfg.graphics.indoor.benchEnv.intensity;
            benchMats.set(m, b);
        }
        return b;
    }
    function benchModel(kind, parts) {
        const g = Guns.make(kind, parts);
        g.traverse(c => { if (c.isMesh) c.material = Array.isArray(c.material) ? c.material.map(benchMat) : benchMat(c.material); });
        g.rotation.y = Math.PI / 2;
        g.updateMatrixWorld(true);
        return g;
    }
    const dropModel = g => g.traverse(c => { if (c.isMesh) c.geometry.dispose(); });
    // Each mesh's box, in the model's frame, to `fn`.
    function eachBox(g, fn) {
        g.traverse(c => {
            if (!c.isMesh) return;
            if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
            fn(partBox.copy(c.geometry.boundingBox).applyMatrix4(c.matrixWorld));
        });
    }
    // The pivot of each gun on the stand: the middle of the gun as it comes
    // (stock parts), whatever is fitted, so fitting a part moves only that
    // part. Kept for the session (a model takes a while to build).
    const benchPivot = new Map();
    // The gun in the shown slot, as fitted, on the stand; reflex dots hidden
    // (no stencil here). keepView: the same gun refitted, so the view only
    // widens (for a longer gun), never closes in.
    function showOnBench(keepView) {
        const w = world.arsenal.slots[bench.idx];
        if (bench.gun) { spin.remove(bench.gun); dropModel(bench.gun); }
        const g = bench.gun = benchModel(w.def.kind, w.parts);
        g.traverse(c => { if (c.userData.reflexDot) c.visible = false; if (c.isMesh) c.castShadow = c.receiveShadow = true; });
        let pivot = benchPivot.get(w.id);
        if (!pivot) {
            const stock = Weapons.normParts(cfg.weapons[w.id], {});
            const asIs = Object.keys(stock).every(k => stock[k] === w.parts[k]), sg = asIs ? g : benchModel(w.def.kind, stock);
            gunBox.makeEmpty();
            eachBox(sg, b => gunBox.union(b));
            pivot = gunBox.getCenter(new THREE.Vector3());
            if (!asIs) dropModel(sg);
            benchPivot.set(w.id, pivot);
        }
        // How far it reaches from the pivot, whichever way it is turned.
        let reach = 0;
        eachBox(g, b => {
            const x = Math.max(pivot.x - b.min.x, b.max.x - pivot.x), y = Math.max(pivot.y - b.min.y, b.max.y - pivot.y), z = Math.max(pivot.z - b.min.z, b.max.z - pivot.z);
            reach = Math.max(reach, Math.hypot(x, y, z));
        });
        bench.reach = keepView ? Math.max(bench.reach, reach) : reach;
        g.position.copy(pivot).negate();
        spin.add(g);
    }
    function selectBenchGun(i) {
        if (!bench || i === bench.idx || i < 0 || i >= world.arsenal.slots.length) return;
        bench.idx = i; bench.slot = i;
        showOnBench(false); renderBench();
    }
    function fitPart(slot, id) {
        const w = world.arsenal.slots[bench.idx];
        if (w.parts[slot] === id) return;
        Sim.equip(world, bench.idx, { [slot]: id });
        const all = Settings.parts(); all[w.id] = { ...w.parts }; Settings.setParts(all);
        if (bench.idx === world.arsenal.cur) vm.setWeapon(w.def.kind, w.parts);
        Sfx.play('tick', { db: -2 });
        showOnBench(true); renderBench();
    }
    function renderBench() {
        const A = world.arsenal, w = A.slots[bench.idx], base = cfg.weapons[w.id];
        $('bench-title').textContent = w.def.name;
        const guns = $('bench-guns'); guns.innerHTML = '';
        A.slots.forEach((sl, i) => {
            const b = document.createElement('button'); b.type = 'button';
            b.innerHTML = `<b>${i + 1}</b>${sl.def.name.split(' ')[0]}`;
            if (i === bench.idx) b.className = 'on';
            if (!cfg.weapons[sl.id].parts) b.classList.add('off');
            b.addEventListener('click', () => selectBenchGun(i));
            guns.appendChild(b);
        });
        const slots = $('bench-slots'); slots.innerHTML = '';
        if (!base.parts) slots.innerHTML = '<div class="dim">这把枪暂时还没有配件。</div>';
        else for (const [slot, label] of SLOTS) {
            const opts = base.parts[slot];
            if (!opts) continue;
            const row = document.createElement('div'); row.className = 'slot';
            row.innerHTML = `<span>${label}</span>`;
            const seg = document.createElement('div'); seg.className = 'seg';
            for (const id in opts) {
                const b = document.createElement('button'); b.type = 'button'; b.textContent = opts[id].name;
                if (w.parts[slot] === id) b.className = 'on';
                if (opts[id].note) b.title = opts[id].note;
                b.addEventListener('click', () => fitPart(slot, id));
                seg.appendChild(b);
            }
            row.appendChild(seg);
            const note = opts[w.parts[slot]].note;
            if (note) { const n = document.createElement('em'); n.textContent = note; row.appendChild(n); }
            slots.appendChild(row);
        }
        // Against the gun with its default parts.
        const ref = Weapons.resolve(base, Weapons.normParts(base, {})), d = w.def;
        // (A stat the gun has not got, such as a magazine change on a gun
        // loaded shell by shell, is left out.)
        $('bench-stats').innerHTML = STATS.filter(([, val]) => Number.isFinite(val(d))).map(([label, val, txt, more]) => {
            const a = val(ref), b = val(d), ch = a ? (b - a) / a : 0, moved = Math.abs(ch) >= 0.005;
            const cls = !moved || more === null ? '' : (ch > 0) === more ? 'good' : 'bad';
            const delta = moved ? `${ch > 0 ? '+' : '−'}${Math.round(Math.abs(ch) * 100)}%` : '';
            return `<tr><td>${label}</td><td>${txt(d)}</td><td class="${cls}">${delta}</td></tr>`;
        }).join('');
    }
    // The camera: from the player's eye to the bench's view and back,
    // framing the gun in the part of the screen left of the panel.
    function benchView(dt, aspect) {
        const B = cfg.range.bench;
        bench.t = M.approach(bench.t, bench.open ? 1 : 0, dt / 0.35);
        if (!bench.open && bench.t <= 0) {
            view.display.remove(spin);
            if (bench.gun) { spin.remove(bench.gun); dropModel(bench.gun); }
            bench = null;
            post.blend(0, null);
            return;
        }
        // The turn: a flick spins on, slowing; the gun follows the dragged
        // turn a little behind, so it moves smoothly.
        const V = B.view, sp = bench.w.length();
        if (!bench.drag && sp > 0.02) {
            bench.q.premultiply(tmpQ.setFromAxisAngle(tmpV.copy(bench.w).divideScalar(sp), sp * dt)).normalize();
            bench.w.multiplyScalar(Math.exp(-dt * V.spinDecay));
        }
        spin.quaternion.slerp(bench.q, 1 - Math.exp(-dt * V.ease));
        bench.zoomShown += (bench.zoom - bench.zoomShown) * (1 - Math.exp(-dt * V.zoomEase));
        bench.r = bench.r ? bench.r + (bench.reach - bench.r) * (1 - Math.exp(-dt * V.reachEase)) : bench.reach;
        // The gun fills most of the screen left of the panel (`free`, a
        // fraction of the width, kept from while the panel is shown).
        if (bench.open) {
            const pr = $('bench').getBoundingClientRect(), cr = canvas.getBoundingClientRect();
            if (pr.width > 0 && cr.width > 0) bench.free = M.clamp((pr.left - cr.left) / cr.width, 0.35, 1);
        }
        // Fitted so the gun stays in view turned any way: across the free
        // part, and top to bottom.
        const tv = Math.tan(B.fov * D2R / 2), half = tv * aspect;
        const dist = Math.max(0.25, bench.r / Math.min(V.fill * bench.free * half, tv) / bench.zoomShown);
        const at = tmpV.fromArray(B.at), dir = tmpV2.fromArray(B.eye).sub(at).normalize();
        benchCam.position.copy(at).addScaledVector(dir, dist);
        benchCam.lookAt(at);
        // Moved to its right, so the gun sits in the middle of the free part.
        benchCam.position.addScaledVector(tmpV2.set(1, 0, 0).applyQuaternion(benchCam.quaternion), dist * half * (1 - bench.free));
        const k = M.smooth(0, 1, bench.t), cam = view.camera;
        // Close up, the frame's own look: ambient occlusion only in the
        // gun's crevices (not a halo on the board behind it), a lighter
        // vignette (not darkening the gun's ends).
        post.blend(k, cfg.graphics.indoor.benchLook);
        cam.position.lerp(benchCam.position, k);
        cam.quaternion.slerp(benchCam.quaternion, k);
        const fov = M.lerp(cam.fov, B.fov, k);
        if (Math.abs(cam.fov - fov) > 1e-4) { cam.fov = fov; cam.updateProjectionMatrix(); }
    }
    function initBench() {
        $('bench-close').addEventListener('click', () => closeBench());
        if (Touch.on) {
            $('bench-close').textContent = '完成';
            document.querySelector('#bench .foot .dim').textContent = '拖动转枪 · 双指缩放';
        }
        window.addEventListener('keydown', e => {
            if (!bench || !bench.open || Input.locked() || e.repeat || e.timeStamp <= bench.opened) return;
            if (e.code === 'KeyF' || e.code === 'Escape') { e.preventDefault(); closeBench(); }
            const n = /^Digit([1-6])$/.exec(e.code);
            if (n) selectBenchGun(+n[1] - 1);
        });
        // Dragging turns the gun about the screen's axes, as if held: across
        // about the screen's up, up and down about its right, all the way
        // round either way. The last moves give the flick's spin. Mouse or
        // finger (pointer events); two fingers pinch to zoom.
        const V = cfg.range.bench.view, up = new THREE.Vector3(), right = new THREE.Vector3(), dq = new THREE.Quaternion();
        const fingers = new Map();
        let pinch = 0;
        const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
        canvas.addEventListener('pointerdown', e => {
            if (!bench || !bench.open || Input.locked() || (e.pointerType === 'mouse' && e.button !== 0)) return;
            fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* gone already */ }
            if (fingers.size === 2) { bench.drag = null; pinch = spread(); return; }
            if (fingers.size > 2) return;
            bench.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
            bench.w.set(0, 0, 0);
        });
        window.addEventListener('pointermove', e => {
            const f = fingers.get(e.pointerId);
            if (f) { f.x = e.clientX; f.y = e.clientY; }
            if (!bench) return;
            if (fingers.size === 2 && f && pinch > 0) {
                const d = spread();
                bench.zoom = M.clamp(bench.zoom * d / pinch, V.zoom[0], V.zoom[1]);
                pinch = d;
                return;
            }
            if (!bench.drag || bench.drag.id !== e.pointerId) return;
            const d = bench.drag, ax = (e.clientX - d.x) * V.turn, ay = (e.clientY - d.y) * V.turn;
            const sec = Math.max(1 / 240, (e.timeStamp - d.t) / 1000);
            up.set(0, 1, 0).applyQuaternion(benchCam.quaternion);
            right.set(1, 0, 0).applyQuaternion(benchCam.quaternion);
            bench.q.premultiply(dq.setFromAxisAngle(up, ax)).premultiply(dq.setFromAxisAngle(right, ay)).normalize();
            bench.w.lerp(tmpV2.copy(up).multiplyScalar(ax / sec).addScaledVector(right, ay / sec), 0.5);
            d.x = e.clientX; d.y = e.clientY; d.t = e.timeStamp;
        });
        const lift = e => {
            if (!fingers.delete(e.pointerId)) return;
            pinch = 0;
            if (!bench || !bench.drag || bench.drag.id !== e.pointerId) return;
            // Held still before letting go: no spin.
            if (e.timeStamp - bench.drag.t > 80) bench.w.set(0, 0, 0);
            bench.w.clampLength(0, V.maxSpin);
            bench.drag = null;
        };
        window.addEventListener('pointerup', lift);
        window.addEventListener('pointercancel', lift);
        canvas.addEventListener('wheel', e => { if (bench && bench.open) bench.zoom = M.clamp(bench.zoom * (e.deltaY > 0 ? 1 / V.zoomStep : V.zoomStep), V.zoom[0], V.zoom[1]); }, { passive: true });
    }

    // Console helpers: play without pointer lock and drive the input by hand,
    // e.g. App.debug.play(); App.debug.hold({ ads: true }); App.debug.once({ slot: 2 }).
    let debugHold = null, debugOnce = null, frozen = false;
    return {
        start,
        debug: {
            get world() { return world; }, get view() { return view; }, get anim() { return anim; }, get vm() { return vm; }, get post() { return post; },
            get bench() { return bench; },
            // The mod bench without pointer lock: open it, fit a part, close it.
            openBench() { openBench(true); }, fit(slot, id) { if (bench) fitPart(slot, id); }, closeBench() { closeBench('stay'); },
            play() { playing = started = true; document.getElementById('menu').hidden = true; Sfx.unlock(); },
            // Another map ('range' | 'village'), as the menu does.
            map(id) { Settings.set('map', id); },
            hold(o) { debugHold = o; },
            once(o) { debugOnce = o; },
            look(dYaw, dPitch) { Sim.look(world, dYaw, dPitch); },
            // Run frames by hand (a hidden tab gets no animation frames).
            run(seconds, fps = 60) { for (let i = 0; i < Math.round(seconds * fps); i++) tick(last + 1000 / fps); },
            // Stop the frame loop (the last frame stays on screen; run() still steps), to look at a moment.
            freeze(on = true) { frozen = on; },
            get fx() { return fx; },
            get soldiers() { return soldiers; }
        }
    };
})();
