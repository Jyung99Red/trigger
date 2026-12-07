// The guns in hand: fire rate, magazines, tactical and empty reloads,
// holster/draw switching, aiming down sights, sprint-out delay, spread,
// and recoil that moves the aim (with partial recovery after a spray).
//
// Actions, one at a time: idle, draw, holster, reload (a magazine change,
// timed by marks: boltOpen, magOut, magIn, bolt), shells (one at a time),
// cycle (bolt action or pump between shots), inspect (a look over the gun,
// phase look; cut short, phase out brings it back first).
// Progress lives in `arsenal.action` so the view can pose the gun from it.
//
// Attachments: a gun's `parts` (game_config.js) lists the choices per slot,
// the first fitted by default. A slot's `def` is the gun's numbers with its
// fitted parts applied (resolve); `parts` says which are fitted.
const Weapons = (() => {
    // fitted: { gunId: { slot: partId } }, e.g. saved from an earlier visit;
    // cur: the slot drawn first.
    function create(cfg, fitted = {}, cur = 0) {
        const slots = cfg.loadout.map(id => {
            const parts = normParts(cfg.weapons[id], fitted[id]), def = resolve(cfg.weapons[id], parts);
            return { id, parts, def, mag: def.mag };
        });
        cur = cur > 0 && cur < slots.length ? cur : 0;
        return {
            slots, cur, prev: cur ? 0 : 1,
            action: { type: 'draw', t: 0, dur: slots[cur].def.draw },
            cooldown: 0, sprintBlock: 0, semiQueue: 0, emptyT: 0, shotId: 0,
            ads: 0, adsWant: false, bloom: 0,
            spray: { n: -1, last: -1e9, active: false, startPitch: 0, startYaw: 0, up: 0, side: 0 },
            kick: { p: 0, y: 0 }, rec: { p: 0, y: 0 },
            sway: { p: 0, y: 0, t: 0 }, breath: { left: slots[cur].def.breath || 0, gasp: 0, holding: false }
        };
    }

    // Where a bolt or pump cycle, and the pump phases of a shell reload, go
    // back and come forward (fractions of the action's time). The foley
    // hangs its cues on them too (marksOf).
    const CYCLE_MARKS = { back: 0.3, fwd: 0.55 };
    const SHELL_MARKS = { open: { back: 0.2 }, close: { fwd: 0.6 }, pump: { back: 0.45, fwd: 0.7 } };
    // The marks of an action: a reload's own, a cycle's, a shell phase's.
    const marksOf = act => (act.type === 'cycle' ? CYCLE_MARKS : act.type === 'shells' ? SHELL_MARKS[act.phase] || {} : act.marks || {});

    // Each slot's part: the one asked for if the gun offers it, else its first.
    function normParts(base, want = {}) {
        const out = {};
        for (const slot in base.parts || {}) {
            const ids = Object.keys(base.parts[slot]);
            out[slot] = want && ids.includes(want[slot]) ? want[slot] : ids[0];
        }
        return out;
    }
    // The gun's numbers with `parts` fitted: each part's set, then its mul
    // (reload scales both reload times), and its shot sound.
    function resolve(base, parts) {
        if (!base.parts) return base;
        const def = { ...base };
        for (const slot in base.parts) {
            const a = base.parts[slot][parts[slot]];
            if (!a) continue;
            if (a.set) Object.assign(def, a.set);
            if (a.shot) def.shot = a.shot;
            // A muzzle part's flash look replaces what it gives of the gun's.
            if (a.flash) def.flash = { ...def.flash, ...a.flash };
        }
        for (const slot in base.parts) {
            const a = base.parts[slot][parts[slot]];
            if (!a || !a.mul) continue;
            for (const k in a.mul) {
                if (k === 'reload') def.reload = { ...def.reload, tac: def.reload.tac * a.mul[k], empty: def.reload.empty * a.mul[k] };
                else def[k] *= a.mul[k];
            }
        }
        return def;
    }
    // Fit `parts` to slot `idx` (at the bench): its numbers change and it
    // gets a full magazine; in hand, a reload under way is dropped.
    function equip(world, idx, parts) {
        const A = world.arsenal, w = A.slots[idx];
        if (!w) return;
        w.parts = normParts(world.cfg.weapons[w.id], { ...w.parts, ...parts });
        w.def = resolve(world.cfg.weapons[w.id], w.parts);
        if (idx === A.cur) {
            cancelReload(world);
            if (A.action.type === 'cycle' || A.action.type === 'inspect') A.action = { type: 'idle' };
        }
        w.mag = fullMag(w.def);
        world.events.push({ type: 'equip', weapon: w.id, slot: idx, parts: { ...w.parts } });
    }
    // The numbers of gun `id` as fitted now.
    const defOf = (world, id) => { const w = world.arsenal.slots.find(s => s.id === id); return w ? w.def : world.cfg.weapons[id]; };

    const current = world => world.arsenal.slots[world.arsenal.cur];
    const adsEase = world => M.smooth(0, 1, world.arsenal.ads);
    const fullMag = def => def.mag + (def.chamber ? 1 : 0);

    // Spread cone (degrees, full half-angle) right now.
    function spread(world) {
        const A = world.arsenal, p = world.player, def = current(world).def, a = adsEase(world);
        let s = M.lerp(def.hipSpread, def.adsSpread, a);
        s += def.moveSpread * Math.min(1, p.speed01) * (1 - a * 0.75);
        if (!p.onGround) s += def.jumpSpread;
        s += A.bloom;
        if (p.crouched) s *= 0.8;
        return s;
    }

    // Damage at `dist` metres: full to falloff[0], down in a straight line to
    // damageFar at falloff[1], then flat; times the zone's multiplier and
    // `keep` (what is left after going through something).
    function damageAt(def, dist, zone, keep = 1) {
        const f = def.falloff, base = dist <= f[0] ? def.damage : dist >= f[1] ? def.damageFar
            : M.lerp(def.damage, def.damageFar, (dist - f[0]) / (f[1] - f[0]));
        const mult = zone === 'head' ? def.head : zone === 'limb' ? def.limb : 1;
        return Math.round(base * mult * keep);
    }

    function cancelReload(world) {
        const A = world.arsenal;
        if (A.action.type !== 'reload' && A.action.type !== 'shells') return;
        world.events.push({ type: 'reloadCancel', loaded: !!A.action.in });
        A.action = { type: 'idle' };
    }

    function startReload(world) {
        const A = world.arsenal, w = current(world), def = w.def;
        const kind = w.mag > 0 ? 'tac' : 'empty', R = def.reload;
        if (R.shells) {
            // Empty with reload.port: open the action and chamber a round
            // through the ejection port before loading the tube.
            const port = kind === 'empty' && !!R.port;
            A.action = { type: 'shells', phase: port ? 'open' : 'start', t: 0, dur: port ? R.open : R.start, kind, empty: w.mag === 0 };
        } else A.action = { type: 'reload', t: 0, dur: R[kind], kind, marks: R[kind + 'Marks'] };
        A.emptyT = 0;
        world.events.push({ type: 'reload', kind, dur: A.action.dur, weapon: w.id, shells: !!R.shells });
    }

    // Shell-by-shell loading: start -> insert (one shell each) -> end, or
    // pump when the gun was empty (the pump chambers a round). With
    // reload.port an empty gun instead goes open (the pump comes back and
    // throws out the spent hull) -> port (one shell dropped into the
    // ejection port) -> close (the pump goes forward, chambering it) ->
    // insert ... -> end, with no pump at the end.
    function stepShells(world, act, w, def) {
        const R = def.reload, ev = world.events, mk = marksOf(act);
        // open: the pump comes back and throws out the fired hull; close: it
        // goes forward; pump: both.
        if (mk.back !== undefined && !act.back && act.t >= act.dur * mk.back) {
            act.back = true; ev.push({ type: 'cycleBack', weapon: w.id, reload: true, eject: act.phase === 'open' });
        }
        if (mk.fwd !== undefined && !act.fwd && act.t >= act.dur * mk.fwd) { act.fwd = true; ev.push({ type: 'cycleFwd', weapon: w.id, reload: true }); }
        if (act.t < act.dur) return;
        act.t -= act.dur;
        if (act.phase === 'start') { act.phase = 'insert'; act.dur = R.insert; return; }
        if (act.phase === 'open') { act.phase = 'port'; act.dur = R.port; return; }
        if (act.phase === 'port') {
            w.mag++; act.in = true;
            ev.push({ type: 'shellIn', weapon: w.id, mag: w.mag, port: true });
            act.phase = 'close'; act.dur = R.close; act.back = act.fwd = false;
            return;
        }
        if (act.phase === 'close') {
            if (w.mag >= def.mag || act.stop) finishShells(act, R);
            else { act.phase = 'insert'; act.dur = R.insert; }
            return;
        }
        if (act.phase === 'insert') {
            w.mag++; act.in = true;
            ev.push({ type: 'shellIn', weapon: w.id, mag: w.mag });
            if (w.mag >= def.mag || act.stop) finishShells(act, R);
            return;
        }
        world.arsenal.action = { type: 'idle' };
        ev.push({ type: 'reloadEnd', weapon: w.id });
    }
    // Through the ejection port the round is already chambered: no pump.
    function finishShells(act, R) {
        const pump = act.empty && !R.port;
        act.phase = pump ? 'pump' : 'end'; act.dur = pump ? R.pump : R.end; act.t = 0; act.back = act.fwd = false;
    }

    // Inspecting: the look over the gun (cfg.inspect), from idle at the hip.
    function startInspect(world) {
        const A = world.arsenal, I = world.cfg.inspect;
        A.action = { type: 'inspect', phase: 'look', t: 0, dur: I.dur, marks: I.marks };
        world.events.push({ type: 'inspect', weapon: current(world).id });
    }
    // Cut short: the gun comes back (phase out, from where the look was),
    // then does `then` ({ reload: true } or { slot }), if anything.
    function cutInspect(world, then) {
        const A = world.arsenal, act = A.action;
        if (act.type !== 'inspect') return;
        if (act.phase === 'look') {
            A.action = { type: 'inspect', phase: 'out', t: 0, dur: world.cfg.inspect.cancel, from: { t: act.t, dur: act.dur, marks: act.marks }, then };
            world.events.push({ type: 'inspectCut', weapon: current(world).id });
        } else if (then) act.then = then;
    }

    // Ask for slot `idx`. A draw in progress is undone from where it is, so
    // quick double switches never pop the gun.
    function requestSwitch(world, idx) {
        const A = world.arsenal, act = A.action;
        if (idx < 0 || idx >= A.slots.length) return;
        if (act.type === 'holster') {
            if (idx === A.cur) {
                const lowered = act.t / act.dur, def = current(world).def;
                A.action = { type: 'draw', t: def.draw * (1 - lowered), dur: def.draw };
                world.events.push({ type: 'draw', weapon: current(world).id, slot: A.cur });
            } else act.next = idx;
            return;
        }
        if (idx === A.cur) return;
        // Mid-inspection the gun comes back first, then goes.
        if (act.type === 'inspect') { cutInspect(world, { slot: idx }); return; }
        cancelReload(world);
        const def = current(world).def;
        const start = act.type === 'draw' ? def.holster * (1 - act.t / act.dur) : 0;
        A.action = { type: 'holster', t: start, dur: def.holster, next: idx };
        world.events.push({ type: 'holster', weapon: current(world).id });
    }

    function step(world, input, dt) {
        const A = world.arsenal, p = world.player, ev = world.events, cfg = world.cfg;
        const n = A.slots.length;

        // Switching.
        if (input.slot >= 0) requestSwitch(world, input.slot);
        else if (input.cycle) requestSwitch(world, ((A.action.type === 'holster' ? A.action.next : A.cur) + input.cycle + n) % n);
        else if (input.swap) requestSwitch(world, A.prev);

        // Action timers.
        let act = A.action;
        if (act.type !== 'idle') {
            act.t += dt;
            const w = current(world), def = w.def;
            if (act.type === 'reload') {
                const pr = act.t / act.dur, mk = act.marks;
                // A bolt action opens its bolt before the magazine comes out
                // (throwing out the fired case) and closes it on the bolt mark.
                if (mk.boltOpen !== undefined && !act.opened && pr >= mk.boltOpen) {
                    act.opened = true; ev.push({ type: 'cycleBack', weapon: w.id, reload: true, eject: true });
                }
                if (!act.out && pr >= mk.magOut) { act.out = true; ev.push({ type: 'magOut', weapon: w.id }); }
                if (!act.in && pr >= mk.magIn) {
                    act.in = true;
                    w.mag = def.mag + (act.kind === 'tac' && def.chamber ? 1 : 0);
                    ev.push({ type: 'magIn', weapon: w.id });
                }
                if (mk.bolt !== undefined && !act.bolted && pr >= mk.bolt) { act.bolted = true; ev.push({ type: 'bolt', weapon: w.id }); }
                if (pr >= 1) { A.action = { type: 'idle' }; ev.push({ type: 'reloadEnd', weapon: w.id }); }
            } else if (act.type === 'shells') {
                stepShells(world, act, w, def);
            } else if (act.type === 'cycle') {
                if (!act.back && act.t >= act.dur * CYCLE_MARKS.back) { act.back = true; ev.push({ type: 'cycleBack', weapon: w.id }); }
                if (!act.fwd && act.t >= act.dur * CYCLE_MARKS.fwd) { act.fwd = true; ev.push({ type: 'cycleFwd', weapon: w.id }); }
                if (act.t >= act.dur) A.action = { type: 'idle' };
            } else if (act.type === 'holster') {
                if (act.t >= act.dur) {
                    A.prev = A.cur; A.cur = act.next;
                    const nd = current(world).def;
                    A.action = { type: 'draw', t: 0, dur: nd.draw };
                    A.bloom = 0; A.spray.n = -1; A.spray.active = false; A.kick.p = A.kick.y = 0; A.rec.p = A.rec.y = 0;
                    A.breath.left = nd.breath || 0; A.breath.gasp = 0; A.breath.holding = false;
                    ev.push({ type: 'draw', weapon: current(world).id, slot: A.cur });
                }
            } else if (act.type === 'draw') {
                if (act.t >= act.dur) A.action = { type: 'idle' };
            } else if (act.type === 'inspect') {
                if (act.t >= act.dur) {
                    // Back at the hip: then what cut it short, if it still applies.
                    A.action = { type: 'idle' };
                    const then = act.then;
                    if (then && then.slot !== undefined) requestSwitch(world, then.slot);
                    else if (then && then.reload && w.mag < fullMag(def)) startReload(world);
                }
            }
        }
        act = A.action;
        const w = current(world), def = w.def;

        // Fire, aim, reload or sprint cut an inspection short.
        if (act.type === 'inspect' && (input.fire || input.firePressed || input.ads || input.reload || p.sprinting)) {
            cutInspect(world, input.reload ? { reload: true } : null);
            act = A.action;
        }

        // Aim down sights.
        const blocked = p.sprinting || act.type === 'holster' || act.type === 'draw' || act.type === 'reload' || act.type === 'shells' || act.type === 'inspect';
        const want = !!input.ads && !blocked;
        if (want !== A.adsWant) { A.adsWant = want; ev.push({ type: want ? 'adsIn' : 'adsOut' }); }
        A.ads = M.approach(A.ads, want ? 1 : 0, dt / def.adsTime);

        // Sprinting keeps the gun down; leaving it takes sprintOut before a shot.
        A.sprintBlock = p.sprinting ? def.sprintOut : Math.max(0, A.sprintBlock - dt);

        // Reload request (also replaces a bolt cycle), and the automatic one.
        if (input.reload && (act.type === 'idle' || act.type === 'cycle') && w.mag < fullMag(def)) startReload(world);
        if (A.action.type === 'idle' && w.mag === 0) {
            A.emptyT += dt;
            if (A.emptyT >= cfg.autoReload) startReload(world);
        } else A.emptyT = 0;
        // Inspecting: only from idle at the hip.
        if (input.inspect && A.action.type === 'idle' && !p.sprinting && !input.ads && !A.adsWant && !input.fire && !input.firePressed) startInspect(world);
        act = A.action;

        // A shot during a tactical reload, before the old magazine is out, cancels it.
        if (input.firePressed && act.type === 'reload' && act.kind === 'tac' && !act.out && w.mag > 0) { cancelReload(world); act = A.action; }

        // Trigger.
        A.cooldown -= dt;
        A.semiQueue = Math.max(0, A.semiQueue - dt);
        if (input.firePressed && def.mode !== 'auto') A.semiQueue = 0.12;
        // A shot that cut an inspection short goes off once the gun is back.
        if (input.firePressed && act.type === 'inspect') A.semiQueue = Math.max(A.semiQueue, act.dur - act.t + 0.05);
        // Loading shells with one in the tube: a shot stops the loading and
        // goes off as soon as the gun comes back up.
        // (While the pump closes on a round dropped into the port, the
        // loading stops after it, then the gun comes up.)
        if (input.firePressed && act.type === 'shells' && w.mag > 0 && !act.stop) {
            act.stop = true;
            if (act.phase === 'start' || act.phase === 'insert') finishShells(act, def.reload);
            A.semiQueue = act.dur - act.t + (act.phase === 'close' ? def.reload.end : 0) + 0.05;
        }
        const wantFire = def.mode === 'auto' ? (input.fire || input.firePressed) : A.semiQueue > 0;
        const canFire = act.type === 'idle' && A.sprintBlock <= 0 && !p.sprinting;
        if (wantFire && canFire) {
            if (w.mag <= 0) {
                if (input.firePressed) ev.push({ type: 'dry', weapon: w.id });
                A.semiQueue = 0;
            } else {
                let shots = 0;
                while (A.cooldown <= 0 && w.mag > 0 && shots < 4) {
                    shoot(world, w, def);
                    A.cooldown += 60 / def.rpm;
                    shots++;
                    if (def.mode !== 'auto') { A.semiQueue = 0; break; }
                }
            }
        }
        if (!(wantFire && canFire)) A.cooldown = Math.max(0, A.cooldown);

        applyRecoil(world, dt, def);
        if (world.time - A.spray.last > 0.12) A.bloom = Math.max(0, A.bloom - def.bloomDecay * dt);
        scopeSway(world, input, dt, def);
    }

    function shoot(world, w, def) {
        const A = world.arsenal, p = world.player, rnd = world.rand, now = world.time;
        w.mag--;
        world.stats.shots++;
        const S = A.spray;
        if (now - S.last > world.cfg.sprayReset || S.n < 0) {
            S.n = 0; S.startPitch = p.pitch; S.startYaw = p.yaw; S.up = 0; S.side = 0;
        } else {
            S.n++;
            if (!S.active) { S.startPitch = p.pitch; S.startYaw = p.yaw; S.up = 0; S.side = 0; }
        }
        S.last = now; S.active = true;
        A.rec.p = A.rec.y = 0;

        // Direction: view, scope sway, then a random point in the spread cone;
        // each pellet of a shotgun then scatters around that.
        const sp = spread(world), ang = rnd() * Math.PI * 2, rad = sp * Math.sqrt(rnd());
        const yaw = p.yaw + A.sway.y + Math.cos(ang) * rad, pitch = p.pitch + A.sway.p + Math.sin(ang) * rad;
        const origin = Player.eye(p, world.cfg.player);
        const ev = { type: 'shot', weapon: w.id, kind: def.kind, n: S.n, ads: adsEase(world), empty: w.mag === 0, from: origin, end: null, hit: false };
        const every = def.tracerEvery;
        ev.tracer = every > 0 && S.n % every === every - 1;
        world.events.push(ev);
        const pellets = def.pellets || 1, group = ++A.shotId;
        for (let k = 0; k < pellets; k++) {
            let py = yaw, pp = pitch;
            if (pellets > 1) {
                const cone = M.lerp(def.pelletSpread[0], def.pelletSpread[1], adsEase(world));
                const a2 = rnd() * Math.PI * 2, r2 = cone * Math.sqrt(rnd());
                py += Math.cos(a2) * r2; pp += Math.sin(a2) * r2;
            }
            world.shots.push({ origin, dir: M.dir(py, pp), def, weapon: w.id, ev, group, pellet: k, by: world.actor || null });
        }

        // Recoil to the aim, applied over kickTime.
        const i = S.n, pat = def.pattern;
        const up = def.kickUp * (i < def.upRamp.length ? def.upRamp[i] : 1);
        let side = pat.length ? pat[i % pat.length] : 0;
        if (i >= pat.length) side *= 0.8 + rnd() * 0.4;
        side = def.kickSide * side + def.kickJitter * (rnd() * 2 - 1);
        const mult = M.lerp(def.hipKick, 1, adsEase(world)) * (p.crouched ? def.crouchKick : 1);
        A.kick.p += up * mult; A.kick.y += side * mult;
        A.bloom = Math.min(def.bloomMax, A.bloom + def.bloom * (1 - adsEase(world) * 0.8));

        if ((def.mode === 'bolt' || def.mode === 'pump') && w.mag > 0) A.action = { type: 'cycle', t: 0, dur: def.cycle };
    }

    function applyRecoil(world, dt, def) {
        const A = world.arsenal, p = world.player, S = A.spray, pc = world.cfg.player;
        if (A.kick.p || A.kick.y) {
            const k = M.expK(dt, 1 / def.kickTime);
            let dp = A.kick.p * k, dy = A.kick.y * k;
            if (Math.abs(A.kick.p) < 1e-4 && Math.abs(A.kick.y) < 1e-4) { dp = A.kick.p; dy = A.kick.y; }
            A.kick.p -= dp; A.kick.y -= dy;
            Player.look(p, pc, -dy, dp);
            S.up += dp; S.side += dy;
        }
        // After the spray: give back part of the climb the player did not pull down.
        if (S.active && world.time - S.last > def.recoverDelay) {
            S.active = false;
            const netUp = p.pitch - S.startPitch;
            A.rec.p = M.clamp(netUp, 0, Math.max(0, S.up)) * def.recover;
            let netSide = -(p.yaw - S.startYaw);
            if (netSide > 180) netSide -= 360; else if (netSide < -180) netSide += 360;
            const sg = Math.sign(S.side);
            A.rec.y = sg * M.clamp(netSide * sg, 0, Math.abs(S.side)) * def.recover;
        }
        if (A.rec.p || A.rec.y) {
            const k = M.expK(dt, def.recoverRate);
            let dp = A.rec.p * k, dy = A.rec.y * k;
            if (Math.abs(A.rec.p) < 1e-3 && Math.abs(A.rec.y) < 1e-3) { dp = A.rec.p; dy = A.rec.y; }
            A.rec.p -= dp; A.rec.y -= dy;
            Player.look(p, pc, dy, -dp);
        }
    }

    // Scoped sway and holding breath (the sprint key while scoped).
    function scopeSway(world, input, dt, def) {
        const A = world.arsenal, p = world.player, B = A.breath, sw = A.sway;
        let amp = 0;
        if (def.scope) {
            const scoped = A.ads > 0.6;
            const hold = scoped && input.sprint && B.gasp <= 0 && B.left > 0;
            if (hold && !B.holding) world.events.push({ type: 'breathIn' });
            if (!hold && B.holding && B.gasp <= 0) world.events.push({ type: 'breathOut' });
            B.holding = hold;
            if (hold) {
                B.left -= dt;
                if (B.left <= 0) { B.left = 0; B.gasp = def.gasp; B.holding = false; world.events.push({ type: 'gasp' }); }
            } else {
                B.gasp = Math.max(0, B.gasp - dt);
                B.left = Math.min(def.breath, B.left + dt * def.breath / def.breathRecover);
            }
            amp = def.sway * M.smooth(0.3, 1, A.ads) * (B.holding ? 0.06 : 1) * (B.gasp > 0 ? 2.2 : 1) *
                (p.crouched ? 0.6 : 1) * (1 + Math.min(1, p.speed01) * 1.5);
        }
        sw.t += dt;
        const t = sw.t, ty = amp * (Math.sin(t * 0.83) + 0.35 * Math.sin(t * 1.93 + 0.7));
        const tp = amp * 0.7 * (Math.sin(t * 1.31 + 1.1) + 0.4 * Math.sin(t * 2.37));
        const k = M.expK(dt, 6);
        sw.y += (ty - sw.y) * k; sw.p += (tp - sw.p) * k;
    }

    return { create, step, current, adsEase, spread, damageAt, fullMag, marksOf, resolve, normParts, equip, defOf, cutInspect };
})();
