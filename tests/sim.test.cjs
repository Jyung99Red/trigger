// Logic tests for the simulation (no browser): node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');

const FILES = ['game_config.js', 'core/math.js', 'core/range.js', 'core/player.js', 'core/weapons.js', 'core/targets.js', 'core/soldiers.js', 'core/ai.js', 'core/sim.js'];
function load() {
    const ctx = vm.createContext({ console, Math });
    for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
    return ctx;
}
const g = load();
const run = code => JSON.parse(JSON.stringify(vm.runInContext(code, g)));

// Helpers defined inside the sandbox.
vm.runInContext(`
    var DT = 1 / 120;
    function input(o) {
        return Object.assign({ move: { f: 0, s: 0 }, sprint: false, crouch: false, ads: false, fire: false,
            firePressed: false, jump: false, reload: false, swap: false, slot: -1, cycle: 0 }, o || {});
    }
    function slotOf(id) { return gameConfig.loadout.indexOf(id); }
    // A fresh world with gun \`id\` drawn and ready.
    function ready(id) {
        const w = Sim.create(gameConfig, 7, undefined, { soldiers: false });
        const s = id ? slotOf(id) : 0;
        if (s > 0) Sim.step(w, input({ slot: s }), DT);
        for (let i = 0; i < 240; i++) Sim.step(w, input(), DT);
        return w;
    }
    function hold(w, secs, o) {
        const ev = [];
        const n = Math.round(secs / DT);
        for (let i = 0; i < n; i++) { Sim.step(w, input(o), DT); for (const e of w.events) ev.push(e); }
        return ev;
    }
    function count(ev, type) { return ev.filter(e => e.type === type).length; }
    function gunOf(w) { return w.arsenal.slots[w.arsenal.cur]; }
    // Stand at \`x\` behind the benches and look at target \`tg\` at height y.
    function aimAt(w, tg, y, x) {
        const p = w.player;
        p.x = x === undefined ? tg.x : x; p.z = -2.2; p.vx = p.vz = 0;
        const eye = Player.eye(p, gameConfig.player);
        const dx = tg.x - eye.x, dz = tg.z - eye.z;
        p.yaw = -Math.atan2(dx, -dz) / M.RAD;
        p.pitch = Math.atan2(y - eye.y, Math.hypot(dx, dz)) / M.RAD;
        return () => aimAt(w, tg, y, x);
    }
`, g);

test('the loadout is AKM, M4A1, MP5, shotgun, M700, pistol', () => {
    const r = run(`gameConfig.loadout`);
    assert.deepStrictEqual(r, ['akm', 'm4a1', 'mp5', 'shotgun', 'm700', 'pistol']);
});

test('automatic rifles fire at their rate of fire', () => {
    const r = run(`['akm', 'm4a1'].map(id => {
        const w = ready(id);
        const ev = hold(w, 1.0, { fire: true });
        return { id, rpm: gameConfig.weapons[id].rpm, shots: count(ev, 'shot'), mag: gunOf(w).mag };
    })`);
    for (const x of r) {
        const perSec = x.rpm / 60;
        assert.ok(x.shots >= Math.floor(perSec) && x.shots <= Math.ceil(perSec) + 1, x.id + ' shots ' + x.shots);
        assert.strictEqual(x.mag, 30 - x.shots);
    }
});

test('a click shorter than one frame still fires one round', () => {
    const r = run(`(() => {
        const w = ready();
        Sim.step(w, input({ firePressed: true }), DT);
        const a = w.events.filter(e => e.type === 'shot').length;
        const ev = hold(w, 0.3);
        return { a, after: count(ev, 'shot') };
    })()`);
    assert.strictEqual(r.a, 1);
    assert.strictEqual(r.after, 0);
});

test('tactical reload keeps one in the chamber, empty reload does not', () => {
    const r = run(`(() => {
        const w = ready('akm');
        hold(w, 0.25, { fire: true });
        const before = gunOf(w).mag;
        const ev = hold(w, 2.5, { reload: true });
        const tac = gunOf(w).mag;
        gunOf(w).mag = 0;
        const ev2 = hold(w, gameConfig.autoReload + gameConfig.weapons.akm.reload.empty + 0.1);
        return { before, tac, empty: gunOf(w).mag, kinds: ev.concat(ev2).filter(e => e.type === 'reload').map(e => e.kind),
            order: ev2.filter(e => /mag|bolt|reload/.test(e.type)).map(e => e.type) };
    })()`);
    assert.ok(r.before < 30);
    assert.strictEqual(r.tac, 31);
    assert.strictEqual(r.empty, 30);
    assert.deepStrictEqual(r.kinds, ['tac', 'empty']);
    assert.deepStrictEqual(r.order, ['reload', 'magOut', 'magIn', 'bolt', 'reloadEnd']);
});

test('the MP5 locks and slaps on every reload, so a tactical reload gives 30, not 31', () => {
    const r = run(`(() => {
        const w = ready('mp5');
        hold(w, 0.25, { fire: true });
        const ev = hold(w, gameConfig.weapons.mp5.reload.tac + 0.1, { reload: true });
        return { mag: gunOf(w).mag, order: ev.filter(e => /mag|bolt|reload/.test(e.type)).map(e => e.type + (e.kind ? ':' + e.kind : '')) };
    })()`);
    assert.strictEqual(r.mag, 30);
    assert.deepStrictEqual(r.order, ['reload:tac', 'magOut', 'magIn', 'bolt', 'reloadEnd']);
});

// Seconds from the start of the reload, measured frame by frame in the
// reference clips (ref/README.md), to within about a frame or two.
test('magazine reloads land their beats where the reference clips do', () => {
    const CLIP = {
        m4a1: { empty: { magOut: 0.4, magIn: 1.73, bolt: 1.98, reloadEnd: 2.2 }, tac: { magOut: 0.8, magIn: 1.05, reloadEnd: 2.0 } },
        pistol: { empty: { magOut: 0.33, magIn: 1.13, bolt: 1.71, reloadEnd: 2.0 }, tac: { magOut: 0.68, magIn: 1.13, reloadEnd: 1.5 } },
        // From the showcase clip (12:27, 12:35): bolt is the palm slap.
        mp5: { empty: { magOut: 0.73, magIn: 1.695, bolt: 2.125, reloadEnd: 2.6 }, tac: { magOut: 0.715, magIn: 1.625, bolt: 1.97, reloadEnd: 2.55 } }
    };
    for (const [id, kinds] of Object.entries(CLIP)) for (const [kind, beats] of Object.entries(kinds)) {
        const got = run(`(() => {
            const w = ready('${id}');
            gunOf(w).mag = '${kind}' === 'empty' ? 0 : 5;
            const at = {}; let t = 0, started = -1;
            for (let i = 0; i < 5 / DT; i++) {
                Sim.step(w, input({ reload: '${kind}' === 'tac' && i === 0 }), DT); t += DT;
                for (const e of w.events) {
                    if (e.type === 'reload') started = t;
                    if (started >= 0 && at[e.type] === undefined) at[e.type] = t - started;
                }
            }
            return at;
        })()`);
        for (const [beat, sec] of Object.entries(beats)) {
            assert.ok(Math.abs(got[beat] - sec) < 0.06, `${id} ${kind} ${beat}: ${got[beat]} vs ${sec} in the clip`);
        }
    }
});

test('switching away after the magazine is in keeps the ammo', () => {
    const r = run(`(() => {
        const w = ready('akm');
        gunOf(w).mag = 5;
        hold(w, 1.5, { reload: true });   // past magIn (58% of 2.3 s)
        const ev = hold(w, 0.1, { slot: slotOf('pistol') });
        return { mag: w.arsenal.slots[0].mag, cancel: ev.find(e => e.type === 'reloadCancel') };
    })()`);
    assert.strictEqual(r.mag, 31);
    assert.ok(r.cancel && r.cancel.loaded);
});

test('weapon switch is holster then draw, no firing in between', () => {
    const r = run(`(() => {
        const w = ready('akm');
        const d = gameConfig.weapons;
        const ev = hold(w, d.akm.holster + d.pistol.draw - 0.02, { slot: slotOf('pistol'), fire: true, firePressed: true });
        const shotsDuring = count(ev, 'shot');
        const ev2 = hold(w, 0.05, { firePressed: true });
        return { cur: w.arsenal.cur, shotsDuring, after: count(ev2, 'shot'), seq: ev.filter(e => e.type === 'holster' || e.type === 'draw').map(e => e.type) };
    })()`);
    assert.strictEqual(r.cur, 5);
    assert.strictEqual(r.shotsDuring, 0);
    assert.strictEqual(r.after, 1);
    assert.deepStrictEqual(r.seq, ['holster', 'draw']);
});

test('keys 1-6 reach every slot', () => {
    const r = run(`(() => {
        const w = ready();
        const got = [];
        for (let s = 5; s >= 0; s--) { hold(w, 1.5, { slot: s }); got.push(gunOf(w).id); }
        return got;
    })()`);
    assert.deepStrictEqual(r, ['pistol', 'm700', 'shotgun', 'mp5', 'm4a1', 'akm']);
});

test('switching back mid-holster draws from where the gun is', () => {
    const r = run(`(() => {
        const w = ready();
        hold(w, 0.1, { slot: 1 });
        const ev = hold(w, 0.6, { slot: 0 });
        return { cur: w.arsenal.cur, act: w.arsenal.action.type, draws: count(ev, 'draw') };
    })()`);
    assert.strictEqual(r.cur, 0);
    assert.strictEqual(r.act, 'idle');
    assert.strictEqual(r.draws, 1);
});

test('the first shot after a sprint waits for sprint-out', () => {
    const r = run(`(() => {
        const w = ready('m4a1');
        hold(w, 0.6, { move: { f: 1, s: 0 }, sprint: true });
        const sprinting = w.player.sprinting;
        let t = 0, shotAt = -1;
        for (let i = 0; i < 120 && shotAt < 0; i++) {
            Sim.step(w, input({ move: { f: 1, s: 0 }, sprint: true, fire: true, firePressed: i === 0 }), DT); t += DT;
            if (w.events.some(e => e.type === 'shot')) shotAt = t;
        }
        return { sprinting, shotAt, locked: w.player.sprintLock, need: gameConfig.weapons.m4a1.sprintOut };
    })()`);
    assert.ok(r.sprinting);
    assert.ok(r.locked, 'holding sprint does not resume it after shooting');
    assert.ok(r.shotAt >= r.need - 0.01 && r.shotAt <= r.need + 0.03, 'shot at ' + r.shotAt);
});

test('recoil climbs, then gives part back; pulled-down recoil is not given back', () => {
    const r = run(`(() => {
        const w = ready('akm');
        const p0 = w.player.pitch;
        hold(w, 0.8, { fire: true, ads: true });
        const peak = w.player.pitch;
        hold(w, 1.0, { ads: true });
        const rest = w.player.pitch;
        // Again, but the player pulls down everything the gun gave.
        const w2 = ready('akm');
        for (let i = 0; i < 96; i++) {
            const before = w2.player.pitch;
            Sim.step(w2, input({ fire: true, ads: true }), DT);
            Sim.look(w2, 0, -(w2.player.pitch - before));
        }
        const comp = w2.player.pitch;
        hold(w2, 1.0, { ads: true });
        return { p0, peak, rest, comp, comp2: w2.player.pitch, recover: gameConfig.weapons.akm.recover };
    })()`);
    assert.ok(r.peak - r.p0 > 3, 'climbed ' + (r.peak - r.p0));
    const back = (r.peak - r.rest) / (r.peak - r.p0);
    assert.ok(Math.abs(back - r.recover) < 0.08, 'gave back ' + back);
    assert.ok(Math.abs(r.comp2 - r.comp) < 0.6, 'no drop below the pulled-down aim');
});

test('the AKM kicks much harder than the M4A1 over the same spray', () => {
    const r = run(`['akm', 'm4a1'].map(id => {
        const w = ready(id), p0 = w.player.pitch, y0 = w.player.yaw;
        let shots = 0, maxSide = 0;
        while (shots < 15) {
            Sim.step(w, input({ fire: true, ads: true }), DT);
            shots += w.events.filter(e => e.type === 'shot').length;
            maxSide = Math.max(maxSide, Math.abs(w.player.yaw - y0));
        }
        hold(w, 0.05, { ads: true });
        return { id, climb: w.player.pitch - p0, side: maxSide };
    })`);
    const [ak, m4] = r;
    assert.ok(ak.climb > m4.climb * 1.6, 'climb ' + ak.climb + ' vs ' + m4.climb);
    assert.ok(ak.side > m4.side * 1.5, 'side ' + ak.side + ' vs ' + m4.side);
});

test('damage: AKM kills in three up close, M4A1 in four, falloff applies', () => {
    const r = run(`(() => {
        const W = gameConfig.weapons;
        return {
            ak: Weapons.damageAt(W.akm, 10, 'body'), m4: Weapons.damageAt(W.m4a1, 10, 'body'), m4Far: Weapons.damageAt(W.m4a1, 80, 'body'),
            m4Mid: Weapons.damageAt(W.m4a1, 42.5, 'body'), sniper: Weapons.damageAt(W.m700, 100, 'body'),
            sniperLeg: Weapons.damageAt(W.m700, 50, 'limb'), pellet: Weapons.damageAt(W.shotgun, 5, 'body'), pelletFar: Weapons.damageAt(W.shotgun, 30, 'body')
        };
    })()`);
    assert.ok(r.ak * 3 >= 100 && r.ak * 2 < 100);
    assert.ok(r.m4 * 4 >= 100 && r.m4 * 3 < 100);
    assert.strictEqual(r.m4Far, 21);
    assert.strictEqual(r.m4Mid, 24);
    assert.ok(r.sniper >= 100);
    assert.ok(r.sniperLeg < 100);
    assert.ok(r.pellet * 8 >= 100, 'a full shell up close kills');
    assert.ok(r.pelletFar * 8 < 50, 'a shell at 30 m does not');
});

test('shots on a dummy: AKM drops it in 3, M4A1 in 4, and TTK is reported', () => {
    const r = run(`['akm', 'm4a1'].map(id => {
        const w = ready(id);
        const tg = w.targets[0];
        const keep = aimAt(w, tg, 1.25);
        let killed = false;
        for (let i = 0; i < 240 && !killed; i++) {
            Sim.step(w, input({ fire: true, ads: true }), DT);
            killed = w.events.some(e => e.kill);
            keep();
        }
        return { id, killed, ttk: w.stats.lastTTK, n: w.stats.lastTTKShots, state: tg.state, interval: 60 / gameConfig.weapons[id].rpm };
    })`);
    const [ak, m4] = r;
    assert.ok(ak.killed && m4.killed);
    assert.strictEqual(ak.n, 3);
    assert.strictEqual(m4.n, 4);
    assert.ok(Math.abs(ak.ttk - 2 * ak.interval) < 0.02, 'ak ttk ' + ak.ttk);
    assert.ok(Math.abs(m4.ttk - 3 * m4.interval) < 0.02, 'm4 ttk ' + m4.ttk);
    assert.strictEqual(ak.state, 'falling');
});

test('a shotgun shell is one blow: pellets add up into a single hit', () => {
    const r = run(`(() => {
        const w = ready('shotgun');
        const tg = w.targets[0];   // 5 m, lane 1
        aimAt(w, tg, 1.2);
        const ev = hold(w, 0.05, { ads: true, firePressed: true });
        const hits = ev.filter(e => e.type === 'hit');
        return { shots: count(ev, 'shot'), impacts: count(ev, 'impact'), hits: hits.length, pellets: hits[0] && hits[0].pellets,
            damage: hits[0] && hits[0].damage, kill: hits[0] && hits[0].kill, statHits: w.stats.hits, statShots: w.stats.shots };
    })()`);
    assert.strictEqual(r.shots, 1);
    assert.strictEqual(r.impacts, 8);
    assert.strictEqual(r.hits, 1);
    assert.ok(r.pellets >= 6, 'pellets on target ' + r.pellets);
    assert.ok(r.kill, 'one shell at 5 m kills');
    assert.strictEqual(r.statShots, 1);
    assert.strictEqual(r.statHits, 1);
});

test('the shotgun pumps between shots', () => {
    const r = run(`(() => {
        const w = ready('shotgun');
        const cyc = gameConfig.weapons.shotgun.cycle;
        const ev = hold(w, cyc - 0.05, { fire: true, firePressed: true });
        const ev2 = hold(w, 0.15, { fire: true, firePressed: true });
        return { first: count(ev, 'shot'), pumps: ev.filter(e => e.type.startsWith('cycle')).map(e => e.type), second: count(ev2, 'shot') };
    })()`);
    assert.strictEqual(r.first, 1);
    assert.deepStrictEqual(r.pumps, ['cycleBack', 'cycleFwd']);
    assert.strictEqual(r.second, 1);
});

test('shotgun loads shell by shell; a shot interrupts the loading', () => {
    const r = run(`(() => {
        const w = ready('shotgun');
        const R = gameConfig.weapons.shotgun.reload;
        gunOf(w).mag = 2;
        const ev = hold(w, R.start + R.insert * 2 + 0.02, { reload: true });
        const after2 = gunOf(w).mag;
        // Fire mid-way through the next shell: it is not counted, the gun comes up and fires.
        hold(w, R.insert * 0.5);
        const ev2 = hold(w, R.end + 0.2, { firePressed: true });
        return { after2, shellIns: count(ev, 'shellIn'), shot: count(ev2, 'shot'), magAfterShot: gunOf(w).mag, act: w.arsenal.action.type };
    })()`);
    assert.strictEqual(r.shellIns, 2);
    assert.strictEqual(r.after2, 4);
    assert.strictEqual(r.shot, 1);
    assert.strictEqual(r.magAfterShot, 3);
});

// As in the reference clip: empty, the pump comes back (throwing out the
// hull), one shell goes into the ejection port, the pump closes on it, then
// the tube is loaded. No pump at the end.
test('an empty shotgun chambers a shell through the port first, then loads the tube; a full load stops by itself', () => {
    const r = run(`(() => {
        const w = ready('shotgun');
        const R = gameConfig.weapons.shotgun.reload;
        gunOf(w).mag = 0;
        const ev = [];
        let t = 0, portIn = -1, closed = -1, end = -1;
        while (t < gameConfig.autoReload + R.open + R.port + R.close + R.insert * 5 + R.end + 0.5) {
            Sim.step(w, input(), DT); t += DT;
            for (const e of w.events) {
                ev.push(e);
                if (e.type === 'shellIn' && e.port) portIn = gunOf(w).mag;
                if (e.type === 'cycleFwd') closed = gunOf(w).mag;
                if (e.type === 'reloadEnd') end = t;
            }
        }
        return { mag: gunOf(w).mag, act: w.arsenal.action.type, portIn, closed, end: end - gameConfig.autoReload, R,
            eject: ev.find(e => e.type === 'cycleBack').eject,
            seq: ev.filter(e => /reload|shellIn|cycle/.test(e.type)).map(e => e.type + (e.port ? ':port' : '')) };
    })()`);
    assert.strictEqual(r.mag, 6);
    assert.strictEqual(r.act, 'idle');
    assert.deepStrictEqual(r.seq, ['reload', 'cycleBack', 'shellIn:port', 'cycleFwd', 'shellIn', 'shellIn', 'shellIn', 'shellIn', 'shellIn', 'reloadEnd']);
    assert.strictEqual(r.portIn, 1, 'the port shell counts');
    assert.strictEqual(r.closed, 1, 'the pump closes on it before the tube is loaded');
    assert.ok(r.eject, 'opening the empty gun throws out the spent hull');
    // From the start of the reload to the gun back up: open, port, close, five shells, end
    // (6.5 s in the clip; the user had it shortened on 2026-12-06).
    const R = r.R, want = R.open + R.port + R.close + 5 * R.insert + R.end;
    assert.ok(Math.abs(r.end - want) < 0.1, `empty reload length ${r.end}, want ${want}`);
});

test('a shot while an empty shotgun loads its tube stops it with no pump, and fires', () => {
    const r = run(`(() => {
        const w = ready('shotgun');
        const R = gameConfig.weapons.shotgun.reload;
        gunOf(w).mag = 0;
        hold(w, gameConfig.autoReload + R.open + R.port + R.close + R.insert * 2 + 0.05);
        const loaded = gunOf(w).mag;
        Sim.step(w, input({ fire: true, firePressed: true }), DT);
        const ev = w.events.slice().concat(hold(w, R.insert + R.end + 0.3));
        return { loaded, seq: ev.filter(e => /shellIn|cycle|shot|reloadEnd/.test(e.type)).map(e => e.type), mag: gunOf(w).mag };
    })()`);
    assert.strictEqual(r.loaded, 3, 'one through the port, two in the tube');
    // The shot goes off once the gun is back up; the pump after it is the normal one.
    assert.deepStrictEqual(r.seq.slice(0, 3), ['reloadEnd', 'shot', 'cycleBack']);
    assert.strictEqual(r.mag, 2);
});

test('a shot while the pump closes on the port shell waits for the gun to come back up', () => {
    const r = run(`(() => {
        const w = ready('shotgun');
        const R = gameConfig.weapons.shotgun.reload;
        gunOf(w).mag = 0;
        hold(w, gameConfig.autoReload + R.open + R.port + R.close * 0.3);
        const phase = w.arsenal.action.phase;
        Sim.step(w, input({ fire: true, firePressed: true }), DT);
        const ev = w.events.slice().concat(hold(w, R.close + R.end + 0.3));
        return { phase, seq: ev.filter(e => /shellIn|cycle|shot|reloadEnd/.test(e.type)).map(e => e.type) };
    })()`);
    assert.strictEqual(r.phase, 'close');
    // (Then it is empty again and the next reload starts.)
    assert.deepStrictEqual(r.seq.slice(0, 3), ['cycleFwd', 'reloadEnd', 'shot']);
});

test('a shotgun top-up loads the tube only: start, four shells, end', () => {
    const r = run(`(() => {
        const w = ready('shotgun');
        gunOf(w).mag = 2;
        const ev = []; let t = 0, end = -1;
        Sim.step(w, input({ reload: true }), DT);
        while (t < 6) { Sim.step(w, input(), DT); t += DT; for (const e of w.events) { ev.push(e); if (e.type === 'reloadEnd') end = t; } }
        return { end, R: gameConfig.weapons.shotgun.reload, seq: ev.filter(e => /shellIn|cycle/.test(e.type)).map(e => e.type + (e.port ? ':port' : '')) };
    })()`);
    assert.deepStrictEqual(r.seq, ['shellIn', 'shellIn', 'shellIn', 'shellIn']);
    const want = r.R.start + 4 * r.R.insert + r.R.end;
    assert.ok(Math.abs(r.end - want) < 0.1, `top-up length ${r.end}, want ${want}`);
});

test('bullets stop at walls and the ground', () => {
    const r = run(`(() => {
        const map = Range.build(gameConfig.range);
        // The firing line stands on a concrete pad; the lanes past it are dirt.
        const down = Range.raycast(map, { x: 0, y: 1.6, z: 0 }, M.dir(0, -45), 100);
        const field = Range.raycast(map, { x: 3, y: 1.6, z: -6 }, M.dir(0, -45), 100);
        const wall = Range.raycast(map, { x: 0, y: 1.6, z: 0 }, M.dir(180, 0), 100);
        const bench = Range.raycast(map, { x: -5, y: 0.5, z: 0 }, M.dir(0, 0), 100);
        return { down: [down.mat, +down.t.toFixed(2), down.look], field: [field.mat, +field.t.toFixed(2), field.look],
            wall: [wall.mat, +wall.t.toFixed(2), wall.nz], bench: [bench.mat, +bench.t.toFixed(2)] };
    })()`);
    assert.deepStrictEqual(r.down, ['concrete', 2.26, 'pad']);
    assert.deepStrictEqual(r.field, ['dirt', 2.26, null]);
    assert.deepStrictEqual(r.wall, ['concrete', 13, -1]);
    assert.deepStrictEqual(r.bench, ['wood', 2.7]);
});

test('the player cannot walk through the bench but can walk the gaps', () => {
    const r = run(`(() => {
        const w = ready();
        const p = w.player;
        p.x = -5; p.z = -1.5;
        hold(w, 1.5, { move: { f: 1, s: 0 } });
        const blocked = p.z;
        p.x = -10; p.z = -1.5; p.vx = p.vz = 0;
        hold(w, 0.6, { move: { f: 1, s: 0 } });
        return { blocked, gap: p.z };
    })()`);
    assert.ok(r.blocked > -2.7 && r.blocked < -2.3, 'stopped at ' + r.blocked);
    assert.ok(r.gap < -3.5);
});

test('shooting the red plate runs the drill and every pop-up gets its turn', () => {
    const r = run(`(() => {
        const w = ready();
        const start = w.targets.find(t => t.kind === 'start');
        Targets.hit(w, start, 'steel', 0, { x: 0, y: 0, z: 0 }, 6);
        const types = [];
        for (let i = 0; i < 2000 && w.drill.state !== 'done'; i++) {
            Sim.step(w, input(), DT);
            for (const e of w.events) types.push(e.type);
            const cur = w.targets[w.drill.order[w.drill.idx]];
            if (w.drill.state === 'run' && cur && cur.state === 'up') Targets.hit(w, cur, 'body', 30, { x: 0, y: 0, z: 0 }, 10);
        }
        return { state: w.drill.state, time: w.drill.time, go: types.includes('drillGo'), end: types.includes('drillEnd'), hits: w.drill.hits };
    })()`);
    assert.strictEqual(r.state, 'done');
    assert.ok(r.go && r.end);
    assert.strictEqual(r.hits, 8);
    assert.ok(r.time > 0);
});

test('a steel plate keeps the blow for its view: the damage, where it struck and the bullet\'s way, downrange', () => {
    const r = run(`(() => {
        const out = {};
        for (const id of ['m4a1', 'm700', 'shotgun']) {
            // 4 m in front of the indoor 10 m plate (the shotgun's pellets spread).
            const w = ready(id), tg = w.targets.find(t => t.kind === 'steel' && t.d === 10), p = w.player;
            const keep = () => {
                p.x = tg.x; p.z = tg.z + 4; p.vx = p.vz = 0;
                const eye = Player.eye(p, gameConfig.player);
                p.yaw = 0; p.pitch = Math.atan2(Targets.PLATE_Y - eye.y, eye.z - tg.z) / M.RAD;
            };
            keep();
            // Sights up first (the M700's hip spread is wide).
            for (let i = 0; i < 120; i++) { Sim.step(w, input({ ads: true }), DT); keep(); }
            let ev = null;
            for (let i = 0; i < 6 && !ev; i++) {
                Sim.step(w, input({ ads: true, firePressed: i === 0, fire: i === 0 }), DT);
                ev = w.events.find(e => e.type === 'hit' && e.target === tg.id) || null;
                keep();
            }
            out[id] = ev && { blow: ev.blow, kept: tg.lastBlow, dz: tg.lastDir.z, px: tg.lastPoint.x - tg.x, pellets: ev.pellets };
        }
        return out;
    })()`);
    for (const id in r) {
        assert.ok(r[id], id + ' hit the plate');
        assert.ok(r[id].blow > 0 && r[id].kept === r[id].blow, id + ' blow ' + JSON.stringify(r[id]));
        // Fired from the line: the bullet goes downrange (-z), so the plate swings away.
        assert.ok(r[id].dz < -0.9, id + ' way ' + r[id].dz);
        assert.ok(Math.abs(r[id].px) < 0.3, id + ' where ' + r[id].px);
    }
    // A heavier blow from the M700; the shotgun's pellets add up into one.
    assert.ok(r.m700.blow > r.m4a1.blow * 2);
    assert.ok(r.shotgun.pellets > 1 && r.shotgun.blow > r.m4a1.blow);
});

test('the M700 cycles its bolt between shots and holds breath while scoped', () => {
    const r = run(`(() => {
        const w = ready('m700');
        hold(w, 0.6, { ads: true });
        const ev = hold(w, 0.5, { ads: true, fire: true, firePressed: true });
        const ev2 = hold(w, 1.0, { ads: true, sprint: true });
        return { shots: count(ev, 'shot'), cycle: ev.concat(ev2).filter(e => e.type.startsWith('cycle')).map(e => e.type),
            breathIn: count(ev2, 'breathIn'), sprinting: w.player.sprinting, holding: w.arsenal.breath.holding };
    })()`);
    assert.strictEqual(r.shots, 1);
    assert.deepStrictEqual(r.cycle, ['cycleBack', 'cycleFwd']);
    assert.strictEqual(r.breathIn, 1);
    assert.strictEqual(r.sprinting, false);
    assert.ok(r.holding);
});

test('the M700 changes magazines: empty opens the bolt first and closes it last; tactical keeps the chambered round', () => {
    const r = run(`(() => {
        const R = gameConfig.weapons.m700.reload;
        const w = ready('m700');
        // The last round: no bolt cycle after it; the reload opens the bolt (and throws the case).
        gunOf(w).mag = 1;
        const ev = hold(w, 0.1, { fire: true, firePressed: true }).concat(hold(w, 0.25 + R.empty));
        const seq = ev.filter(e => /shot|reload|magOut|magIn|bolt|cycle/.test(e.type)).map(e => e.type + (e.eject ? ':eject' : ''));
        const empty = { mag: gunOf(w).mag, act: w.arsenal.action.type };
        // Tactical: three rounds left.
        gunOf(w).mag = 3;
        const ev2 = hold(w, 0.05, { reload: true }).concat(hold(w, R.tac + 0.1));
        return { seq, empty, seq2: ev2.filter(e => /reload|magOut|magIn|bolt|cycle/.test(e.type)).map(e => e.type),
            kind2: ev2.find(e => e.type === 'reload').kind, mag2: gunOf(w).mag, full: Weapons.fullMag(gameConfig.weapons.m700) };
    })()`);
    assert.deepStrictEqual(r.seq, ['shot', 'reload', 'cycleBack:eject', 'magOut', 'magIn', 'bolt', 'reloadEnd']);
    assert.deepStrictEqual(r.empty, { mag: 5, act: 'idle' });
    assert.deepStrictEqual(r.seq2, ['reload', 'magOut', 'magIn', 'reloadEnd']);
    assert.strictEqual(r.kind2, 'tac');
    assert.strictEqual(r.mag2, 6);
    assert.strictEqual(r.full, 6);
});

test('M700 reload times follow the reference clip', () => {
    const R = run(`gameConfig.weapons.m700.reload`);
    // Empty, from 0.2 s after the last shot: bolt open ~0.72, magazine out
    // ~1.28, new one in ~2.33, bolt closed ~3.15, at rest ~3.8.
    const at = (k, m) => R[k + 'Marks'][m] * R[k];
    assert.ok(Math.abs(R.empty - 3.8) < 0.05);
    for (const [m, v] of [['boltOpen', 0.72], ['magOut', 1.28], ['magIn', 2.33], ['bolt', 3.15]]) assert.ok(Math.abs(at('empty', m) - v) < 0.05, m);
    // Tactical: out ~0.67, in ~2.11, at rest ~2.9.
    assert.ok(Math.abs(R.tac - 2.9) < 0.05);
    for (const [m, v] of [['magOut', 0.67], ['magIn', 2.11]]) assert.ok(Math.abs(at('tac', m) - v) < 0.05, m);
});

test('every part changes only numbers its gun has, and the first of each slot is the stock part', () => {
    const bad = run(`(() => {
        const out = [];
        for (const id in gameConfig.weapons) {
            const base = gameConfig.weapons[id];
            if (!base.parts) continue;
            const stock = Weapons.resolve(base, Weapons.normParts(base, {}));
            for (const k of ['kickUp', 'kickSide', 'adsTime', 'mag', 'speed', 'shot']) if (stock[k] !== base[k]) out.push(id + ' stock changes ' + k);
            for (const slot in base.parts) for (const pid in base.parts[slot]) {
                const a = base.parts[slot][pid];
                for (const k in a.mul || {}) if (k !== 'reload' && typeof base[k] !== 'number') out.push(id + ' ' + slot + '.' + pid + ' mul ' + k);
                for (const k in a.set || {}) if (typeof base[k] !== typeof a.set[k]) out.push(id + ' ' + slot + '.' + pid + ' set ' + k);
                if (!a.name) out.push(id + ' ' + slot + '.' + pid + ' has no name');
            }
        }
        return out;
    })()`);
    assert.deepStrictEqual(bad, []);
});

test('a part sets, then scales, the gun\'s numbers; reload scales both reload times', () => {
    const r = run(`(() => {
        const base = gameConfig.weapons.pistol, P = base.parts;
        const d = Weapons.resolve(base, Weapons.normParts(base, { muzzle: 'supp', mag: 'ext' }));
        return { d: { mag: d.mag, tac: d.reload.tac, empty: d.reload.empty, ads: d.adsTime, kickUp: d.kickUp, shot: d.shot },
            want: { mag: P.mag.ext.set.mag, tac: base.reload.tac * P.mag.ext.mul.reload, empty: base.reload.empty * P.mag.ext.mul.reload,
                ads: base.adsTime * P.muzzle.supp.mul.adsTime * P.mag.ext.mul.adsTime, kickUp: base.kickUp * P.muzzle.supp.mul.kickUp, shot: P.muzzle.supp.shot },
            baseTac: base.reload.tac, odd: Weapons.normParts(base, { muzzle: 'nonesuch' }).muzzle };
    })()`);
    for (const k in r.want) {
        if (typeof r.want[k] === 'number') assert.ok(Math.abs(r.d[k] - r.want[k]) < 1e-9, k);
        else assert.strictEqual(r.d[k], r.want[k], k);
    }
    assert.strictEqual(r.d.mag, 33);
    assert.strictEqual(r.baseTac, run(`gameConfig.weapons.pistol.reload.tac`), 'the config is left alone');
    assert.strictEqual(r.odd, 'none', 'an unknown part falls back to the stock one');
});

test('fitting a part at the bench refits the gun, fills its magazine and drops a reload under way', () => {
    const r = run(`(() => {
        const w = ready('pistol'), s = slotOf('pistol');
        hold(w, 0.3, { fire: true, firePressed: true });
        hold(w, 0.3);
        Sim.step(w, input({ reload: true }), DT);
        const during = w.arsenal.action.type;
        Sim.equip(w, s, { mag: 'ext' });
        const ev = w.events.filter(e => e.type === 'equip');
        const g = gunOf(w);
        return { during, after: w.arsenal.action.type, mag: g.mag, full: g.def.mag + (g.def.chamber ? 1 : 0), parts: g.parts, ev: ev.length };
    })()`);
    assert.strictEqual(r.during, 'reload');
    assert.strictEqual(r.after, 'idle');
    assert.strictEqual(r.mag, r.full);
    assert.ok(r.full >= 33);
    assert.strictEqual(r.parts.mag, 'ext');
    assert.strictEqual(r.parts.muzzle, 'none', 'the other slots keep their parts');
    assert.strictEqual(r.ev, 1);
});

test('the M870\'s longer tube holds 8: an empty one loads shell by shell up to it; the choke tightens the pellets', () => {
    const r = run(`(() => {
        const w = ready('shotgun'), s = slotOf('shotgun'), R = gameConfig.weapons.shotgun.reload;
        Sim.equip(w, s, { mag: 'ext', muzzle: 'choke' });
        const full = gunOf(w).mag;
        gunOf(w).mag = 0;
        let t = 0, ins = 0;
        while (t < gameConfig.autoReload + R.open + R.port + R.close + R.insert * 8 + R.end + 0.5) {
            Sim.step(w, input(), DT); t += DT;
            ins += w.events.filter(e => e.type === 'shellIn').length;
        }
        const P = gameConfig.weapons.shotgun.parts;
        return { full, mag: gunOf(w).mag, ins, act: w.arsenal.action.type, cone: gunOf(w).def.pelletSpread, want: P.muzzle.choke.set.pelletSpread,
            stock: gameConfig.weapons.shotgun.pelletSpread };
    })()`);
    assert.strictEqual(r.full, 8);
    assert.strictEqual(r.mag, 8);
    assert.strictEqual(r.ins, 8, 'one through the port, seven into the tube');
    assert.strictEqual(r.act, 'idle');
    assert.deepStrictEqual(r.cone, r.want);
    assert.ok(r.cone[0] < r.stock[0] && r.cone[1] < r.stock[1]);
});

test('a world starts with the parts kept from last time', () => {
    const r = run(`(() => {
        const w = Sim.create(gameConfig, 7, { mp5: { stock: 'none', optic: 'holo' } }, { soldiers: false });
        const g = w.arsenal.slots[slotOf('mp5')], base = gameConfig.weapons.mp5;
        return { parts: g.parts, kickUp: g.def.kickUp, want: base.kickUp * base.parts.stock.none.mul.kickUp };
    })()`);
    assert.strictEqual(r.parts.stock, 'none');
    assert.strictEqual(r.parts.optic, 'holo');
    assert.strictEqual(r.parts.muzzle, 'none');
    assert.ok(Math.abs(r.kickUp - r.want) < 1e-9);
});

test('the indoor range: each of its targets can be shot from its booth, and its walls stop bullets', () => {
    const r = run(`(() => {
        const H = gameConfig.range.hall, out = [];
        for (const tg0 of Sim.create(gameConfig, 7).targets) {
            if (tg0.x < H.x[0] || (tg0.kind !== 'dummy' && tg0.kind !== 'steel')) continue;
            const w = ready('pistol'), tg = w.targets.find(t => t.id === tg0.id);
            const keep = aimAt(w, tg, tg.kind === 'steel' ? Targets.PLATE_Y : 1.25);
            let hit = false;
            for (let i = 0; i < 6 && !hit; i++) {
                Sim.step(w, input({ ads: true, firePressed: i === 0, fire: i === 0 }), DT);
                hit = w.events.some(e => e.type === 'hit' && e.target === tg.id);
                keep();
            }
            out.push({ id: tg.id, x: +tg.x.toFixed(2), hit });
        }
        const map = Range.build(gameConfig.range);
        // From a booth: through the end wall's sand trap; sideways into the outer wall.
        const back = Range.raycast(map, { x: 33.5, y: 1.6, z: -2 }, M.dir(0, 0), 200);
        const side = Range.raycast(map, { x: 38.5, y: 1.6, z: -10 }, M.dir(-90, 0), 200);
        return { out, back: back && [back.mat, +back.t.toFixed(1)], side: side && [side.mat, +side.t.toFixed(1)] };
    })()`);
    assert.ok(r.out.length >= 8, 'indoor targets: ' + r.out.length);
    for (const t of r.out) assert.ok(t.hit, 'missed target at x ' + t.x);
    assert.ok(r.back && r.back[1] < 30, 'the shot downrange stops in the hall: ' + JSON.stringify(r.back));
    assert.ok(r.side && r.side[1] < 4, 'the shot sideways stops at the wall: ' + JSON.stringify(r.side));
});

test('an inspection runs from idle for its time, then the gun is ready; not while aiming, sprinting or reloading', () => {
    const r = run(`(() => {
        const I = gameConfig.inspect, out = {};
        for (const id of gameConfig.loadout) {
            const w = ready(id);
            const ev = hold(w, 0.02, { inspect: true });
            const started = count(ev, 'inspect'), during = w.arsenal.action.type;
            hold(w, I.dur - 0.1);
            const still = w.arsenal.action.type;
            hold(w, 0.2);
            out[id] = { started, during, still, after: w.arsenal.action.type, shot: count(hold(w, 0.05, { firePressed: true }), 'shot') };
        }
        const aim = ready('m4a1'); hold(aim, 0.5, { ads: true });
        const aimed = count(hold(aim, 0.05, { ads: true, inspect: true }), 'inspect');
        const run = ready('m4a1'); hold(run, 0.5, { move: { f: 1, s: 0 }, sprint: true });
        const sprinting = count(hold(run, 0.05, { move: { f: 1, s: 0 }, sprint: true, inspect: true }), 'inspect');
        const rl = ready('m4a1'); gunOf(rl).mag = 5; hold(rl, 0.2, { reload: true });
        const reloading = count(hold(rl, 0.05, { inspect: true }), 'inspect');
        return { out, aimed, sprinting, reloading };
    })()`);
    for (const id in r.out) {
        const o = r.out[id];
        assert.deepStrictEqual([o.started, o.during, o.still, o.after, o.shot], [1, 'inspect', 'inspect', 'idle', 1], id + ' ' + JSON.stringify(o));
    }
    assert.deepStrictEqual([r.aimed, r.sprinting, r.reloading], [0, 0, 0]);
});

test('a shot, aim, reload, sprint or switch cuts an inspection short: the gun comes back first, then does it', () => {
    const r = run(`(() => {
        const I = gameConfig.inspect;
        // Steps (o on the first, o.hold after) until the first event of type, seconds.
        const until = (w, o, type, max) => {
            for (let t = 0, i = 0; t < max; t += DT, i++) {
                Sim.step(w, input(i === 0 ? o : o.hold || {}), DT);
                if (w.events.some(e => e.type === type)) return t;
            }
            return -1;
        };
        const w1 = ready('pistol'); hold(w1, 2, { inspect: true });
        const semi = until(w1, { firePressed: true }, 'shot', 1);
        const w2 = ready('m4a1'); hold(w2, 4, { inspect: true });
        const auto = until(w2, { fire: true, hold: { fire: true } }, 'shot', 1);
        const w3 = ready('m4a1'); hold(w3, 1, { inspect: true });
        hold(w3, 0.05, { ads: true });
        const cutByAim = w3.arsenal.action.phase, adsDuring = w3.arsenal.ads;
        hold(w3, I.cancel + 0.3, { ads: true });
        const adsAfter = w3.arsenal.ads;
        const w4 = ready('akm'); gunOf(w4).mag = 10; hold(w4, 3, { inspect: true });
        const reload = until(w4, { reload: true }, 'reload', 1);
        const w5 = ready('akm'); hold(w5, 3, { inspect: true });
        const holster = until(w5, { slot: slotOf('pistol') }, 'holster', 1);
        hold(w5, 2);
        const switched = gunOf(w5).id;
        const w6 = ready('m4a1'); hold(w6, 1, { inspect: true });
        hold(w6, 0.05, { move: { f: 1, s: 0 }, sprint: true });
        const sprint = w6.arsenal.action.phase;
        return { cancel: I.cancel, semi, auto, cutByAim, adsDuring, adsAfter, reload, holster, switched, sprint };
    })()`);
    for (const k of ['semi', 'auto', 'reload', 'holster']) assert.ok(r[k] >= r.cancel - 0.02 && r[k] <= r.cancel + 0.03, `${k} after ${r[k]} s`);
    assert.strictEqual(r.cutByAim, 'out');
    assert.strictEqual(r.adsDuring, 0, 'no aiming while the gun comes back');
    assert.ok(r.adsAfter > 0.5, 'then it aims');
    assert.strictEqual(r.switched, 'pistol');
    assert.strictEqual(r.sprint, 'out');
});

test('fitting parts at the bench ends an inspection', () => {
    const r = run(`(() => {
        const w = ready('m4a1'); hold(w, 1, { inspect: true });
        Sim.equip(w, slotOf('m4a1'), { optic: 'm68' });
        return w.arsenal.action.type;
    })()`);
    assert.strictEqual(r, 'idle');
});

test('the M700 goes through dummies and thin wood, losing damage; steel, concrete, thick wood and the other guns stop the bullet', () => {
    const r = run(`(() => {
        // One bullet of gun \`id\` from o along d, with dummies put at \`at\` ([x, z]).
        function fire(id, o, d, at) {
            const w = ready('m700'), dummies = w.targets.filter(t => t.kind === 'dummy' && !t.rail);
            at.forEach(([x, z], i) => { dummies[i].x = x; dummies[i].z = z; });
            const hits0 = w.stats.hits;
            w.shots.push({ origin: o, dir: d, def: gameConfig.weapons[id], ev: {}, group: 999, pellet: 0 });
            Sim.step(w, input(), DT);
            const ev = w.events.filter(e => e.type === 'hit' || e.type === 'impact')
                .map(e => e.type === 'hit' ? ['hit', dummies.indexOf(w.targets[e.target]), e.zone, e.damage, e.through] : [e.mat, !!e.exit]);
            return { ev, hits: w.stats.hits - hits0 };
        }
        const ahead = M.dir(0, 0), right = M.dir(-90, 0);
        return {
            // Two dummies one behind the other, 7 and 12 m out.
            two: fire('m700', { x: 0.5, y: 1.25, z: -3 }, ahead, [[0.5, -10], [0.5, -15]]),
            twoAkm: fire('akm', { x: 0.5, y: 1.25, z: -3 }, ahead, [[0.5, -10], [0.5, -15]]),
            // Sideways along the indoor booths: through a 20 cm divider into a dummy (its arm).
            divider: fire('m700', { x: 23.5, y: 1.25, z: -2 }, right, [[28.5, -2]]),
            // Lane 1's cover is a metre deep; a lane divider is concrete; lane 4's 50 m plate is steel.
            cover: fire('m700', { x: -12.8, y: 1.25, z: -3 }, ahead, [[-12.8, -16]]),
            concrete: fire('m700', { x: -2, y: 1.0, z: -10 }, right, [[1.5, -10]]),
            steel: fire('m700', { x: 13, y: Targets.PLATE_Y, z: -3 }, ahead, [[13, -56]])
        };
    })()`);
    const P = run(`gameConfig.weapons.m700.pen`);
    const thru = Math.round(110 * P.target), arm = Math.round(110 * 0.8 * (1 - (1 - P.wood[1]) * 0.2 / P.wood[0]));
    assert.deepStrictEqual(r.two.ev, [['dummy', false], ['dummy', true], ['dummy', false], ['dummy', true], ['dirt', false],
        ['hit', 0, 'body', 100, false], ['hit', 1, 'body', thru, true]]);
    assert.equal(r.two.hits, 1, 'one shot is one hit in the stats');
    assert.deepStrictEqual(r.twoAkm.ev, [['dummy', false], ['hit', 0, 'body', 35, false]]);
    assert.deepStrictEqual(r.divider.ev.slice(0, 3), [['wood', false], ['wood', true], ['dummy', false]]);
    assert.deepStrictEqual(r.divider.ev.filter(e => e[0] === 'hit'), [['hit', 0, 'limb', arm, true]]);
    assert.deepStrictEqual(r.cover.ev, [['wood', false]]);
    assert.deepStrictEqual(r.concrete.ev, [['concrete', false]]);
    assert.deepStrictEqual(r.steel.ev, [['steel', false], ['hit', -1, 'steel', 0, false]]);
});

test('Q / E lean: the eye eases out to the side and a little lower, and back up straight when let go', () => {
    const r = run(`(() => {
        const w = ready(), p = w.player, L = gameConfig.player.lean;
        p.x = 5; p.z = 2; p.yaw = 0;
        hold(w, 0.1);
        const e0 = Player.eye(p, gameConfig.player);
        hold(w, 0.05, { lean: 1 });
        const early = p.lean;
        hold(w, 0.8, { lean: 1 });
        const right = Player.eye(p, gameConfig.player), full = p.lean;
        hold(w, 0.8, { lean: -1 });
        const left = Player.eye(p, gameConfig.player);
        hold(w, 1.0);
        const back = Player.eye(p, gameConfig.player);
        return { L, e0, early, full, right, left, back, lean: p.lean };
    })()`);
    assert.ok(r.early > 0.1 && r.early < 0.8, 'eases over: ' + r.early);
    assert.ok(r.full > 0.99);
    // Yaw 0 looks along -z: right is +x.
    assert.ok(Math.abs(r.right.x - (r.e0.x + r.L.side)) < 0.01 && Math.abs(r.right.z - r.e0.z) < 1e-6);
    assert.ok(Math.abs(r.right.y - (r.e0.y - r.L.down)) < 0.01);
    assert.ok(Math.abs(r.left.x - (r.e0.x - r.L.side)) < 0.01);
    assert.strictEqual(r.lean, 0);
    assert.ok(Math.abs(r.back.x - r.e0.x) < 1e-9 && Math.abs(r.back.y - r.e0.y) < 1e-9);
});

test('a wall holds a lean back, so the eye stays clear of it; sprinting stands up straight', () => {
    const r = run(`(() => {
        const w = ready(), p = w.player, L = gameConfig.player.lean;
        // The outdoor range's left wall has its face at x = -20; facing -z, left is -x.
        p.x = -19.6; p.z = -10; p.yaw = 0;
        hold(w, 0.8, { lean: -1 });
        const wall = { lean: p.lean, x: Player.eye(p, gameConfig.player).x };
        // Turned round (facing +z, left is +x), the same lean has room.
        p.yaw = 180;
        hold(w, 0.8, { lean: -1 });
        const room = p.lean;
        p.x = 5; p.z = 2; p.yaw = 0;
        hold(w, 0.8, { lean: 1 });
        hold(w, 0.6, { lean: 1, sprint: true, move: { f: 1, s: 0 } });
        return { L, wall, room, sprint: p.sprinting, lean: p.lean };
    })()`);
    // 0.4 m from the wall: room for (0.4 - clear) / side of a full lean.
    assert.ok(Math.abs(r.wall.lean + (0.4 - r.L.clear) / r.L.side) < 0.01, 'part way: ' + r.wall.lean);
    assert.ok(r.wall.x >= -20 + r.L.clear - 1e-6, 'clear of the wall: ' + r.wall.x);
    assert.ok(r.room < -0.99);
    assert.ok(r.sprint);
    assert.ok(Math.abs(r.lean) < 0.01, 'sprinting stands up: ' + r.lean);
});

test('a shot from a lean starts at the leaned eye', () => {
    const r = run(`(() => {
        const w = ready('m700'), p = w.player;
        // Facing the back wall (face at z = 13, 8 m off); facing +z, right is -x.
        p.x = -15; p.z = 5; p.yaw = 180; p.pitch = 0;
        hold(w, 1.0, { ads: true, lean: 1 });
        const eye = Player.eye(p, gameConfig.player);
        Sim.step(w, input({ ads: true, lean: 1, firePressed: true, fire: true }), DT);
        const imp = w.events.find(e => e.type === 'impact');
        return { eye, x: p.x, imp };
    })()`);
    assert.ok(r.imp && r.imp.mat === 'concrete' && Math.abs(r.imp.point.z - 13) < 1e-6, JSON.stringify(r.imp));
    assert.ok(r.eye.x < r.x - 0.3);
    assert.ok(Math.abs(r.imp.point.x - r.eye.x) < 0.12, 'from the eye: ' + r.imp.point.x + ' vs ' + r.eye.x);
});

// ---- soldiers ----
vm.runInContext(`
    // A world with no range soldiers, gun \`id\` ready, and soldiers standing
    // still where asked: [{ side, x, z, yaw, brain }].
    function withSoldiers(id, list) {
        const w = Sim.create(gameConfig, 7, undefined, { soldiers: false });
        const us = list.map(o => Soldiers.create(w, { side: o.side || 'east', spawn: { x: o.x, z: o.z, yaw: o.yaw === undefined ? 180 : o.yaw }, brain: o.brain }));
        if (id) Sim.step(w, input({ slot: slotOf(id) }), DT);
        for (let i = 0; i < 240; i++) Sim.step(w, input(), DT);
        return { w, us };
    }
    // Aim down sights (keep() holding the aim), fire once, let the gun settle.
    function fireOnce(w, keep) {
        for (let i = 0; i < 0.6 / DT; i++) { keep(); Sim.step(w, input({ ads: true }), DT); }
        keep();
        Sim.step(w, input({ ads: true, fire: true, firePressed: true }), DT);
        const ev = w.events.slice();
        for (let i = 0; i < 0.3 / DT; i++) Sim.step(w, input({ ads: true }), DT);
        return ev;
    }
`, g);

test('the range soldiers walk their paths and, stopped, turn to the player', () => {
    const r = run(`(() => {
        const w = Sim.create(gameConfig, 7);
        const start = w.soldiers.map(u => ({ x: u.body.x, z: u.body.z }));
        const best = w.soldiers.map(() => 180), moved = w.soldiers.map(() => 0);
        for (let i = 0; i < 12 / DT; i++) {
            Sim.step(w, input(), DT);
            w.soldiers.forEach((u, k) => {
                const p = u.body, pl = w.player;
                const want = Math.atan2(-(pl.x - p.x), -(pl.z - p.z)) / M.RAD;
                if (u.input.ads) best[k] = Math.min(best[k], Math.abs(((want - p.yaw + 540) % 360) - 180));
                moved[k] = Math.max(moved[k], Math.hypot(p.x - start[k].x, p.z - start[k].z));
            });
        }
        return { n: w.soldiers.length, sides: w.soldiers.map(u => u.side), guns: w.soldiers.map(u => u.arsenal.slots[0].id), best, moved };
    })()`);
    assert.strictEqual(r.n, 4);
    assert.deepStrictEqual(r.guns, r.sides.map(s => s === 'west' ? 'm4a1' : 'akm'));
    for (let k = 0; k < r.n; k++) {
        assert.ok(r.moved[k] > 3, 'walked: ' + r.moved[k]);
        assert.ok(r.best[k] < 3, 'faced the player: ' + r.best[k]);
    }
});

test('a soldier takes hits by zone, falls when its health runs out and stands up again later', () => {
    const r = run(`(() => {
        const { w, us } = withSoldiers('m4a1', [{ x: 15, z: -20 }]), u = us[0];
        const at = { x: u.body.x, z: u.body.z }, hits = [];
        hits.push(fireOnce(w, aimAt(w, at, 1.45)).find(e => e.type === 'hit'));
        hits.push(fireOnce(w, aimAt(w, at, 0.6)).find(e => e.type === 'hit'));
        const left = u.hp;
        for (let i = 0; i < 5 && u.alive; i++) hits.push(fireOnce(w, aimAt(w, at, 1.67)).find(e => e.type === 'hit'));
        const dead = { alive: u.alive, kills: w.stats.kills, hits: w.stats.hits };
        // Down: shots go by.
        const past = fireOnce(w, aimAt(w, at, 1.45)).find(e => e.type === 'hit');
        const ev = hold(w, gameConfig.soldiers.respawn, {});
        return { hits, left, dead, past: !!past, respawn: ev.some(e => e.type === 'respawn' && e.actor === u.id), alive: u.alive, hp: u.hp, x: u.body.x, z: u.body.z, mag: u.arsenal.slots[0].mag };
    })()`);
    const def = run(`gameConfig.weapons.m4a1`);
    assert.deepStrictEqual(r.hits.slice(0, 3).map(h => h && h.zone), ['body', 'limb', 'head']);
    assert.ok(r.hits.every(h => h && h.kind === 'soldier' && !h.by));
    assert.strictEqual(r.hits[0].damage, def.damage);
    assert.strictEqual(r.left, 100 - def.damage - Math.round(def.damage * def.limb));
    assert.ok(r.hits[r.hits.length - 1].kill && !r.dead.alive);
    assert.strictEqual(r.dead.kills, 1);
    assert.strictEqual(r.dead.hits, r.hits.length);
    assert.ok(!r.past, 'a fallen soldier is not hit');
    assert.ok(r.respawn && r.alive && r.hp === 100 && r.x === 15 && r.z === -20);
});

test('crouched, a soldier\'s head is lower: a shot at its standing head height goes over', () => {
    const r = run(`(() => {
        const { w, us } = withSoldiers('m4a1', [{ x: 15, z: -20, brain: () => Object.assign(Soldiers.idle(), { crouch: true }) }]), u = us[0];
        const at = { x: u.body.x, z: u.body.z };
        const over = fireOnce(w, aimAt(w, at, 1.67)).find(e => e.type === 'hit');
        const head = fireOnce(w, aimAt(w, at, 1.12)).find(e => e.type === 'hit');
        return { crouch: u.body.crouch, over: !!over, head: head && head.zone };
    })()`);
    assert.strictEqual(r.crouch, 1);
    assert.ok(!r.over);
    assert.strictEqual(r.head, 'head');
});

test('a soldier\'s shots pass itself and hit the soldier in front, counted as its own', () => {
    const r = run(`(() => {
        let pull = false;
        const shooter = () => Object.assign(Soldiers.idle(), { fire: pull, firePressed: pull });
        const { w, us } = withSoldiers(null, [{ side: 'west', x: 15, z: -20, brain: shooter }, { x: 15, z: -12 }]);
        pull = true;
        Sim.step(w, input(), DT);
        pull = false;
        const ev = w.events.slice();
        return { shot: ev.find(e => e.type === 'shot'), hit: ev.find(e => e.type === 'hit'), ids: us.map(u => u.id),
            own: us[0].stats.hits, player: w.stats.hits, playerShots: w.stats.shots, ownShots: us[0].stats.shots };
    })()`);
    assert.ok(r.shot && r.shot.actor === r.ids[0]);
    assert.ok(r.hit && r.hit.target === r.ids[1] && r.hit.by === r.ids[0], JSON.stringify(r.hit));
    assert.deepStrictEqual([r.own, r.ownShots, r.player, r.playerShots], [1, 1, 0, 0]);
});

test('the M700 goes through one soldier into the next, with less damage', () => {
    const r = run(`(() => {
        const { w, us } = withSoldiers('m700', [{ x: 15, z: -20 }, { x: 15, z: -24 }]);
        const ev = fireOnce(w, aimAt(w, { x: 15, z: -20 }, 1.42)).filter(e => e.type === 'hit');
        return ev.map(e => ({ t: e.target, through: e.through, damage: e.damage, kill: e.kill })).concat([us.map(u => u.id)]);
    })()`);
    const ids = r.pop();
    assert.strictEqual(r.length, 2);
    assert.deepStrictEqual(r.map(h => h.t), ids);
    assert.ok(!r[0].through && r[1].through);
    assert.ok(r[0].kill, 'the M700 kills with one shot to the body');
    assert.ok(r[1].damage < r[0].damage);
});

// ---- the player as a soldier ----
vm.runInContext(`
    // A soldier that keeps its aim on the player's chest (aiming down its
    // sights) and fires while pull() says so.
    function gunner(pull, y) {
        return (w, u) => {
            const p = u.body, pl = w.player, eye = Player.eye(p, gameConfig.player);
            const dx = pl.x - eye.x, dz = pl.z - eye.z;
            p.yaw = -Math.atan2(dx, -dz) / M.RAD;
            p.pitch = Math.atan2(pl.y + (y || 1.25) - eye.y, Math.hypot(dx, dz)) / M.RAD;
            const on = pull();
            return Object.assign(Soldiers.idle(), { ads: true, fire: on, firePressed: on });
        };
    }
    // The village with no soldiers but those asked for, gun \`id\` ready.
    function inVillage(id, list) {
        const w = Sim.create(gameConfig, 7, undefined, { map: 'village', soldiers: false });
        const us = list.map(o => Soldiers.create(w, { side: o.side || 'east', spawn: { x: o.x, z: o.z, yaw: o.yaw === undefined ? 180 : o.yaw }, brain: o.brain }));
        if (id) Sim.step(w, input({ slot: slotOf(id) }), DT);
        for (let i = 0; i < 240; i++) Sim.step(w, input(), DT);
        return { w, us };
    }
    // Put the player at (x, z) looking along yaw, pitch.
    function place(w, x, z, yaw, pitch) {
        const p = w.player;
        p.x = x; p.z = z; p.vx = p.vz = 0; p.yaw = yaw || 0; p.pitch = pitch || 0;
    }
`, g);

test('the player is a soldier: a soldier\'s bullet hits it by zone and takes its health', () => {
    const r = run(`(() => {
        let on = false;
        // At the belly: higher, the arms are in front of the chest.
        const { w, us } = withSoldiers('m4a1', [{ side: 'east', x: 0, z: -8, brain: gunner(() => on, 1.05) }]), u = us[0];
        place(w, 0, 3);
        for (let i = 0; i < 0.6 / DT; i++) Sim.step(w, input(), DT);
        on = true; Sim.step(w, input(), DT); on = false;
        const ev = w.events.slice();
        return { me: { id: w.me.id, hp: w.me.hp, human: w.me.human, team: w.me.team }, isPlayer: w.me.body === w.player && w.me.arsenal === w.arsenal,
            hit: ev.find(e => e.type === 'hit'), shot: ev.find(e => e.type === 'shot'), uid: u.id, eye: Player.eye(u.body, gameConfig.player),
            player: { shots: w.stats.shots, hits: w.stats.hits }, own: u.stats.hits, units: w.units.map(q => q.id) };
    })()`);
    const akm = run(`gameConfig.weapons.akm`);
    assert.ok(r.isPlayer && r.me.human && r.me.id === 0 && r.me.team === -1);
    assert.deepStrictEqual(r.units, [0, r.uid]);
    assert.ok(r.shot && r.shot.actor === r.uid);
    assert.ok(r.hit && r.hit.target === 0 && r.hit.kind === 'soldier' && r.hit.by === r.uid, JSON.stringify(r.hit));
    assert.strictEqual(r.hit.zone, 'body');
    assert.strictEqual(r.hit.weapon, 'akm');
    assert.ok(Math.hypot(r.hit.from.x - r.eye.x, r.hit.from.z - r.eye.z) < 0.05, 'from the shooter\'s eye');
    assert.strictEqual(r.hit.damage, akm.damage);
    assert.strictEqual(r.me.hp, 100 - akm.damage);
    assert.deepStrictEqual(r.player, { shots: 0, hits: 0 });
    assert.strictEqual(r.own, 1);
});

test('the player goes down when its health runs out, lies still, and stands up at its spawn with its gun and parts', () => {
    const r = run(`(() => {
        let on = false;
        const { w } = withSoldiers('m4a1', [{ side: 'east', x: 0, z: -8, brain: gunner(() => on) }]);
        Sim.equip(w, slotOf('m4a1'), { muzzle: 'supp' });
        place(w, 0, 3);
        const ev = [];
        for (let i = 0; i < 3 / DT && w.me.alive; i++) {
            on = i % 18 === 0;
            Sim.step(w, input(), DT);
            ev.push(...w.events);
        }
        on = false;
        const kill = ev.filter(e => e.type === 'hit' && e.target === 0).pop();
        const at = { x: w.player.x, z: w.player.z, yaw: w.player.yaw };
        // Down: walking, turning and shooting do nothing.
        const down = [];
        Sim.look(w, 30, 10);
        for (let i = 0; i < 1 / DT; i++) { Sim.step(w, input({ move: { f: 1, s: 0 }, fire: true, firePressed: i === 0 }), DT); down.push(...w.events); }
        const still = { x: w.player.x, z: w.player.z, yaw: w.player.yaw, shots: down.filter(e => e.type === 'shot' && !e.actor).length };
        const rest = hold(w, gameConfig.soldiers.respawn, {});
        const back = rest.find(e => e.type === 'respawn' && !e.actor);
        const cur = w.arsenal.slots[w.arsenal.cur];
        return { kill, alive: w.me.alive, hp: w.me.hp, at, still, back: !!back,
            pos: { x: w.player.x, z: w.player.z }, gun: cur.id, parts: cur.parts, mag: cur.mag, full: cur.def.mag,
            same: w.me.body === w.player && w.me.arsenal === w.arsenal && w.me.stats === w.stats };
    })()`);
    assert.ok(r.kill && r.kill.kill, 'killed by a hit');
    assert.deepStrictEqual([r.still.x, r.still.z, r.still.yaw], [r.at.x, r.at.z, r.at.yaw]);
    assert.strictEqual(r.still.shots, 0);
    assert.ok(r.back && r.alive && r.hp === 100);
    const spawn = run(`gameConfig.range.spawn`);
    assert.ok(Math.abs(r.pos.x - spawn.x) < 0.01 && Math.abs(r.pos.z - spawn.z) < 0.01, JSON.stringify(r.pos));
    assert.strictEqual(r.gun, 'm4a1');
    assert.strictEqual(r.parts.muzzle, 'supp');
    assert.strictEqual(r.mag, r.full);
    assert.ok(r.same);
});

test('health comes back to full after soldiers.regen.delay without a hit', () => {
    const r = run(`(() => {
        const { w, us } = withSoldiers('m4a1', [{ side: 'east', x: 0, z: -8 }]), u = us[0], R = gameConfig.soldiers.regen;
        const hurt = q => Soldiers.hit(w, q, 'body', 60, { x: q.body.x, y: 1.2, z: q.body.z }, 10, false, q === u ? w.me : u, { x: 0, y: 0, z: 1 }, 'akm', { x: 0, y: 1.6, z: -8 });
        hurt(w.me); hurt(u);
        const at = [];
        hold(w, R.delay - 0.1, {}); at.push([w.me.hp, u.hp]);
        hold(w, 0.6, {}); at.push([w.me.hp, u.hp]);
        hold(w, 3, {}); at.push([w.me.hp, u.hp]);
        return { at, rate: R.rate };
    })()`);
    assert.deepStrictEqual(r.at[0], [40, 40]);
    assert.ok(r.at[1][0] > 40 + r.rate * 0.4 && r.at[1][0] < 40 + r.rate * 0.6, String(r.at[1]));
    assert.ok(Math.abs(r.at[1][1] - r.at[1][0]) < 1e-9);
    assert.deepStrictEqual(r.at[2], [100, 100]);
});

test('a teammate stops a bullet and takes no harm; on the range the player shoots either side', () => {
    const r = run(`(() => {
        const out = {};
        for (const id of ['m4a1', 'm700']) {
            const { w, us } = inVillage(id, [{ side: 'west', x: -2, z: 16 }, { side: 'east', x: -2, z: 12 }]);
            const aim = () => place(w, -2, 22, 0, Math.atan2(1.3 - 1.62, 6) / M.RAD);
            const ev = fireOnce(w, aim);
            out[id] = { imp: ev.filter(e => e.type === 'impact').map(e => ({ target: e.target, look: e.look })), hits: ev.filter(e => e.type === 'hit').length,
                hp: us.map(u => u.hp), ids: us.map(u => u.id), team: w.me.team, side: w.me.side };
        }
        // A west soldier's shot at a west soldier in front stops there too.
        let pull = false;
        const { w, us } = inVillage(null, [{ side: 'west', x: -2, z: 16, yaw: 0, brain: () => Object.assign(Soldiers.idle(), { ads: true, fire: pull, firePressed: pull }) },
            { side: 'west', x: -2, z: 12 }, { side: 'east', x: -2, z: 8 }]);
        for (let i = 0; i < 0.6 / DT; i++) Sim.step(w, input(), DT);
        pull = true; Sim.step(w, input(), DT); pull = false;
        out.soldier = { imp: w.events.filter(e => e.type === 'impact').map(e => e.target), hits: w.events.filter(e => e.type === 'hit').length, hp: us.map(u => u.hp), ids: us.map(u => u.id) };
        // The range: the player has no side; a west soldier takes the hit.
        const R = withSoldiers('m4a1', [{ side: 'west', x: 15, z: -20 }]);
        out.range = fireOnce(R.w, aimAt(R.w, { x: 15, z: -20 }, 1.3)).filter(e => e.type === 'hit').map(e => e.damage);
        return out;
    })()`);
    for (const id of ['m4a1', 'm700']) {
        const o = r[id];
        assert.strictEqual(o.team, 0); assert.strictEqual(o.side, 'west');
        assert.deepStrictEqual(o.imp, [{ target: o.ids[0], look: 'cloth' }], id + ': ' + JSON.stringify(o.imp));
        assert.strictEqual(o.hits, 0);
        assert.deepStrictEqual(o.hp, [100, 100]);
    }
    assert.deepStrictEqual(r.soldier.imp, [r.soldier.ids[1]]);
    assert.strictEqual(r.soldier.hits, 0);
    assert.deepStrictEqual(r.soldier.hp, [100, 100, 100]);
    assert.strictEqual(r.range.length, 1);
    assert.ok(r.range[0] > 0);
});

test('bodies do not walk through each other: the player and soldiers stop at a touch, and two on one spot part', () => {
    const r = run(`(() => {
        const R2 = 2 * gameConfig.player.radius;
        // The player walks into a soldier standing in the way.
        const a = withSoldiers(null, [{ side: 'east', x: 0, z: 0 }]);
        place(a.w, 0, 3);
        hold(a.w, 2, { move: { f: 1, s: 0 } });
        const walked = Math.hypot(a.w.player.x - a.us[0].body.x, a.w.player.z - a.us[0].body.z);
        // A soldier sprints into the player.
        const b = withSoldiers(null, [{ side: 'east', x: 0, z: -1, yaw: 180, brain: () => Object.assign(Soldiers.idle(), { move: { f: 1, s: 0 }, sprint: true }) }]);
        place(b.w, 0, 3);
        hold(b.w, 2, {});
        const pushed = { d: Math.hypot(b.w.player.x - b.us[0].body.x, b.w.player.z - b.us[0].body.z), z: b.w.player.z };
        // Off to one side of it: slides past.
        const c = withSoldiers(null, [{ side: 'east', x: 0, z: 0 }]);
        place(c.w, 0.3, 3);
        hold(c.w, 2, { move: { f: 1, s: 0.3 } });
        // Two stood up on one spot.
        const d = withSoldiers(null, [{ side: 'west', x: 5, z: 5 }, { side: 'east', x: 5, z: 5 }]);
        hold(d.w, 1, {});
        const parted = Math.hypot(d.us[0].body.x - d.us[1].body.x, d.us[0].body.z - d.us[1].body.z);
        // A fallen one is no obstacle.
        const e = withSoldiers(null, [{ side: 'east', x: 0, z: 0 }]);
        e.us[0].alive = false;
        place(e.w, 0, 3);
        hold(e.w, 1, { move: { f: 1, s: 0 } });
        return { R2, walked, pushed, slid: c.w.player.z, parted, over: e.w.player.z };
    })()`);
    assert.ok(r.walked >= r.R2 - 1e-6 && r.walked < r.R2 + 0.15, 'stopped at a touch: ' + r.walked);
    assert.ok(r.pushed.d >= r.R2 - 1e-6 && Math.abs(r.pushed.z - 3) < 1e-6, JSON.stringify(r.pushed));
    assert.ok(r.slid < -2, 'slid past: ' + r.slid);
    assert.ok(r.parted > r.R2 - 0.01, 'parted: ' + r.parted);
    assert.ok(r.over < -1, 'walked over the fallen: ' + r.over);
});

test('the village: west against east, the same from both ends, spawns and patrols clear of its walls', () => {
    const r = run(`(() => {
        const w = Sim.create(gameConfig, 7, undefined, { map: 'village' }), m = w.map;
        const key = b => b.min.concat(b.max).map(v => Math.round(v * 1000)).join(',');
        const keys = new Set(m.boxes.map(key));
        const lone = m.boxes.filter(b => !keys.has(key({ min: [-b.max[0], b.min[1], -b.max[2]], max: [-b.min[0], b.max[1], -b.min[2]] }))).length;
        const clear = (x, z) => !Range.overlaps(m, x, 0.001, z, gameConfig.player.radius, gameConfig.player.height) &&
            x > m.bounds.x[0] && x < m.bounds.x[1] && z > m.bounds.z[0] && z < m.bounds.z[1];
        const spawns = ['west', 'east'].map(s => m.spawns[s].every(p => clear(p.x, p.z)));
        const paths = m.soldiers.every(s => s.path.every(([x, z]) => clear(x, z)));
        const turned = m.spawns.east.every((p, i) => p.x === -m.spawns.west[i].x && p.z === -m.spawns.west[i].z && Math.abs(Math.abs(p.yaw - m.spawns.west[i].yaw) - 180) < 1e-9);
        return { mapId: w.mapId, targets: w.targets.length, me: { side: w.me.side, team: w.me.team, yaw: w.player.yaw }, z: w.player.z,
            sides: w.soldiers.map(u => u.side + u.team), lone, spawns, paths, turned, bounds: m.bounds,
            whole: m.boxes.every(b => b.min.concat(b.max).every(Number.isFinite) && b.max.every((v, k) => v > b.min[k])) };
    })()`);
    assert.strictEqual(r.mapId, 'village');
    assert.strictEqual(r.targets, 0);
    assert.deepStrictEqual(r.me, { side: 'west', team: 0, yaw: 0 });
    assert.ok(r.z > 30, 'the player stands up at the west end');
    assert.deepStrictEqual(r.sides.sort(), ['east1', 'east1', 'east1', 'east1', 'west0', 'west0', 'west0']);
    assert.strictEqual(r.lone, 0, 'every box has its twin turned half round');
    assert.deepStrictEqual(r.spawns, [true, true]);
    assert.ok(r.paths && r.turned);
    assert.deepStrictEqual(r.bounds, { x: [-30, 30], z: [-40, 40] });
    assert.ok(r.whole, 'every box has a size (a gate leaves none without a top)');
});

test('the village houses: in through a door, not a window; bullets through a window, not a wall; stairs up to a roof', () => {
    const r = run(`(() => {
        const { w } = inVillage('m4a1', []);
        // House at x -14.5..-6, z 7..15: a door in its street wall at z 11,
        // windows at 8.6 and 13.4 (a back door behind the first).
        place(w, -4, 11, 90); hold(w, 1.5, { move: { f: 1, s: 0 } });
        const door = w.player.x;
        place(w, -4, 8.6, 90); hold(w, 1.5, { move: { f: 1, s: 0 } });
        const sill = w.player.x;
        const shoot = z => fireOnce(w, () => place(w, -3, z, 90, 0)).find(e => e.type === 'impact');
        const win = shoot(13.4), wall = shoot(10);
        // The back-row house with the roof: stairs up its back-lane side to the roof (3.25 m).
        place(w, -20.4, 11.4, 0);
        for (let i = 0; i < 4 / DT && w.player.z > 4.2; i++) Sim.step(w, input({ move: { f: 1, s: 0 } }), DT);
        hold(w, 0.3, {});
        const top = { y: w.player.y, z: w.player.z };
        w.player.yaw = 90; hold(w, 1, { move: { f: 1, s: 0 } });
        const roof = { x: w.player.x, y: w.player.y };
        return { door, sill, win: win.point, wall: wall.point, top, roof };
    })()`);
    assert.ok(r.door < -8, 'in through the door: ' + r.door);
    assert.ok(r.sill > -6, 'stopped by the sill: ' + r.sill);
    assert.ok(Math.abs(r.win.x + 14.2) < 0.01, 'through the window to the far wall: ' + r.win.x);
    assert.ok(Math.abs(r.wall.x + 6) < 0.01, 'stopped by the wall: ' + r.wall.x);
    assert.ok(Math.abs(r.top.y - 3.25) < 1e-6, 'up the stairs: ' + JSON.stringify(r.top));
    assert.ok(r.roof.x < -22 && Math.abs(r.roof.y - 3.25) < 1e-6, 'onto the roof: ' + JSON.stringify(r.roof));
});

// ---- the soldiers' minds (core/ai.js) ----
vm.runInContext(`
    // The village with only the AI soldiers listed ({ side, x, z, yaw,
    // lane, stay }) and the player at me { x, z, yaw }.
    function aiVillage(list, me) {
        const w = Sim.create(gameConfig, 7, undefined, { map: 'village', soldiers: false });
        const us = list.map(o => Soldiers.create(w, { side: o.side || 'east', spawn: { x: o.x, z: o.z, yaw: o.yaw === undefined ? 180 : o.yaw },
            brain: AI.brain(o.lane || [], { stay: o.stay }) }));
        if (me) place(w, me.x, me.z, me.yaw || 0, 0);
        return { w, us };
    }
    // Is the straight line from a to b blocked by the map, as bullets see it?
    function blocked(w, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
        const h = Range.raycast(w.map, a, { x: dx / l, y: dy / l, z: dz / l }, l);
        return !!h && h.t < l - 1e-3;
    }
`, g);

test('the soldiers\' map: free cells clear of walls, a way in through a door, sight as the bullets see it', () => {
    const r = run(`(() => {
        const w = Sim.create(gameConfig, 7, undefined, { map: 'village', soldiers: false }), K = AI.know(w), P = gameConfig.player;
        let bad = 0, free = 0;
        for (let k = 0; k < K.free.length; k += 5) {
            if (!K.free[k]) continue;
            free++;
            const x = K.x0 + ((k % K.nx) + 0.5) * K.c, z = K.z0 + (((k / K.nx) | 0) + 0.5) * K.c;
            if (Range.overlaps(w.map, x, P.stepHeight + 0.001, z, P.radius, P.height - P.stepHeight - 0.01)) bad++;
        }
        // A soldier sent from the street into the back of a house walks in through its door.
        const a = aiVillage([{ x: -3, z: 11, yaw: -90, lane: [[-3, 11], [-12.5, 13.5]], stay: true }], { x: 20, z: 38 });
        for (let i = 0; i < 8 / DT; i++) Sim.step(a.w, input(), DT);
        const inside = { x: a.us[0].body.x, z: a.us[0].body.z };
        // A long way: from the west spawn into the shed in the far yard
        // (through the yard's gate and the shed's door).
        const far = AI.path(K, -9, 36, 27, -25);
        let len = 0, x = -9, z = 36;
        for (const q of far || []) { len += Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; }
        const legs = (far || []).every((q, i) => AI.walkable(K, i ? far[i - 1].x : -9, i ? far[i - 1].z : 36, q.x, q.z));
        // Sight against the bullets' ray cast, on random lines.
        const rnd = M.rng(5);
        let differ = 0;
        for (let i = 0; i < 3000; i++) {
            const p = { x: -29 + 58 * rnd(), y: 0.3 + 3 * rnd(), z: -39 + 78 * rnd() }, q = { x: -29 + 58 * rnd(), y: 0.3 + 3 * rnd(), z: -39 + 78 * rnd() };
            const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, l = Math.hypot(dx, dy, dz);
            const h = Range.raycast(w.map, p, { x: dx / l, y: dy / l, z: dz / l }, l);
            if (!!(h && h.box) === AI.clear(K, p, q)) differ++;
        }
        return { bad, free, inside, end: far && far[far.length - 1], len, legs, differ, wall: AI.path(K, -9, 36, -10.25, 9.5) };
    })()`);
    assert.ok(r.free > 1000);
    assert.strictEqual(r.bad, 0, 'a body fits on every free cell');
    assert.ok(Math.hypot(r.inside.x + 12.5, r.inside.z - 13.5) < 0.5, 'walked into the house: ' + JSON.stringify(r.inside));
    assert.ok(r.end && Math.hypot(r.end.x - 27, r.end.z + 25) < 0.01, 'a way into the far shed');
    assert.ok(r.legs && r.len >= Math.hypot(36, 61) && r.len < 130, 'every leg walkable, ' + r.len.toFixed(1) + ' m');
    assert.strictEqual(r.differ, 0, 'sight agrees with the bullets');
    assert.ok(r.wall && r.wall.length, 'a point in a wall: the nearest free cell');
});

test('a soldier sees the player in the open and shoots it down; not through a truck; facing away, not until it hears a shot', () => {
    const r = run(`(() => {
        const out = {}, A = gameConfig.ai;
        out.least = A.notice[0] + 15 * A.notice[1] / A.moving + A.react[0];
        // In the open, 15 m ahead of it.
        let a = aiVillage([{ x: -3.6, z: 1, yaw: 180, stay: true }], { x: -3.6, z: 16 }), u = a.us[0];
        let first = -1, down = -1;
        for (let i = 0; i < 10 / DT && down < 0; i++) {
            Sim.step(a.w, input(), DT);
            if (first < 0 && a.w.events.some(e => e.type === 'shot' && e.actor === u.id)) first = a.w.time;
            if (!a.w.me.alive) down = a.w.time;
        }
        out.open = { first, down, by: a.w.me.lastHit && a.w.me.lastHit.by, id: u.id };
        // The truck between them (x -0.6..1.9, z 24..30.5, 2.9 m high); then the player steps out.
        a = aiVillage([{ x: 0.65, z: 20, yaw: 180, stay: true }], { x: 0.65, z: 34 }); u = a.us[0];
        for (let i = 0; i < 3 / DT; i++) Sim.step(a.w, input(), DT);
        const k = u.ai.know.get(0);
        out.truck = { shots: u.stats.shots, known: !!(k && k.spotted) };
        place(a.w, 6.5, 34, 0, 0);
        let seen = -1;
        for (let i = 0; i < 4 / DT && seen < 0; i++) { Sim.step(a.w, input(), DT); if (u.stats.shots) seen = a.w.time - 3; }
        out.truck.out = seen;
        // Its back to the player, 12 m off: nothing until the player fires (into the ground).
        a = aiVillage([{ x: -3.6, z: 4, yaw: 0, stay: true }], { x: -3.6, z: 16, yaw: 180 }); u = a.us[0];
        for (let i = 0; i < 3 / DT; i++) Sim.step(a.w, input(), DT);
        out.back = { before: u.stats.shots, known: u.ai.know.size };
        a.w.player.pitch = -40;
        Sim.step(a.w, input({ fire: true, firePressed: true }), DT);
        let back = -1;
        for (let i = 0; i < 5 / DT && back < 0; i++) { Sim.step(a.w, input(), DT); if (u.stats.shots) back = a.w.time - 3; }
        out.back.after = back;
        return out;
    })()`);
    assert.ok(r.open.first > r.least && r.open.first < 2, 'first shot after noticing and reacting: ' + r.open.first);
    assert.ok(r.open.down > 0 && r.open.down < 8 && r.open.by === r.open.id, JSON.stringify(r.open));
    assert.deepStrictEqual([r.truck.shots, r.truck.known], [0, false], 'nothing seen through the truck');
    assert.ok(r.truck.out > 0 && r.truck.out < 3, 'seen and shot at once out from behind it: ' + r.truck.out);
    assert.deepStrictEqual([r.back.before, r.back.known], [0, 0]);
    assert.ok(r.back.after > 0 && r.back.after < 4, 'turned on the shot it heard: ' + r.back.after);
});

test('cover: every spot judged hides a soldier from the threat and lets it see the threat from its peek', () => {
    const r = run(`(() => {
        const w = Sim.create(gameConfig, 7, undefined, { map: 'village', soldiers: false }), K = AI.know(w), P = gameConfig.player, L = P.lean, CV = gameConfig.ai.cover;
        const rnd = M.rng(11), kinds = { low: 0, stand: 0, lean: 0 }, bad = [];
        let judged = 0, tried = 0;
        for (let n = 0; n < 4000 && judged < 80; n++) {
            const c = K.cover[Math.floor(rnd() * K.cover.length)];
            const T = { x: c.x + (rnd() * 2 - 1) * 30, y: P.eye, z: c.z + (rnd() * 2 - 1) * 30 };
            if (!AI.walkable(K, T.x, T.z, T.x, T.z)) continue;
            tried++;
            const j = AI.judge(w, c, T);
            if (!j) continue;
            judged++;
            const at = y => ({ x: c.x, y, z: c.z }), chest = { x: T.x, y: T.y - 0.35, z: T.z };
            if (!CV.lowY.every(y => blocked(w, T, at(y)))) bad.push(['seen hiding', c, T]);
            const pk = j.peek, ey = (pk.crouch ? P.crouchEye : P.eye) - (pk.lean ? L.down : 0);
            const fx = T.x - c.x, fz = T.z - c.z, fl = Math.hypot(fx, fz);
            const eye = { x: c.x - fz / fl * L.side * pk.lean, y: ey, z: c.z + fx / fl * L.side * pk.lean };
            if (blocked(w, eye, chest)) bad.push(['blind peeking', c, T, j]);
            kinds[pk.lean ? 'lean' : pk.crouch ? 'low' : 'stand']++;
        }
        // In the open: none.
        const open = AI.judge(w, { x: -2, z: 18, i: 0 }, { x: -2, y: P.eye, z: 4 });
        // Behind the sandbags at the west spawn (x -8.5..-5.5, z 33..33.8, 1 m) from down the street.
        const bags = AI.judge(w, { x: -6, z: 34.3, i: 0 }, { x: -1.5, y: P.eye, z: 4 });
        return { judged, tried, kinds, bad, open, bags };
    })()`);
    assert.ok(r.judged >= 40, r.judged + ' of ' + r.tried);
    assert.deepStrictEqual(r.bad, []);
    assert.ok(r.kinds.lean > 0 && r.kinds.low + r.kinds.stand > 0, JSON.stringify(r.kinds));
    assert.strictEqual(r.open, null);
    assert.ok(r.bags && r.bags.hide.crouch && r.bags.peek.lean === 0, JSON.stringify(r.bags));
});

test('a soldier shot in the open takes cover where the player cannot see it hiding, and fights from it', () => {
    const r = run(`(() => {
        const a = aiVillage([{ x: -4, z: 30, yaw: 180, stay: true }], { x: -4, z: 10, yaw: 180 }), w = a.w, u = a.us[0], P = gameConfig.player;
        for (let i = 0; i < 0.5 / DT; i++) Sim.step(w, input(), DT);
        // The player (kept alive) hits it in the legs.
        const ev = fireOnce(w, () => {
            w.me.hp = 100;
            const p = w.player, eye = Player.eye(p, P), dx = u.body.x - eye.x, dz = u.body.z - eye.z;
            p.yaw = -Math.atan2(dx, -dz) / M.RAD; p.pitch = Math.atan2(u.body.y + 0.5 - eye.y, Math.hypot(dx, dz)) / M.RAD;
        });
        const hit = ev.find(e => e.type === 'hit' && e.target === u.id);
        let hid = 0, hiddenHiding = 0, peeks = 0;
        const shots0 = u.stats.shots;
        for (let i = 0; i < 8 / DT; i++) {
            w.me.hp = 100;
            Sim.step(w, input(), DT);
            const C = u.ai.cover;
            // Hiding (there and down, if it hides crouched): can the player see its body?
            if (C && C.phase === 'hide' && Math.hypot(C.x - u.body.x, C.z - u.body.z) < 0.5 && (u.body.crouch > 0.99) === C.hide.crouch && !u.body.lean) {
                hid++;
                const eye = Player.eye(w.player, P);
                if (gameConfig.ai.cover.lowY.every(y => blocked(w, eye, { x: u.body.x, y, z: u.body.z }))) hiddenHiding++;
            }
            if (C && C.phase === 'peek') peeks++;
        }
        return { hit: !!hit, kill: !!(hit && hit.kill), hid, hiddenHiding, peeks, shots: u.stats.shots - shots0 };
    })()`);
    assert.ok(r.hit && !r.kill, 'hit, not killed');
    assert.ok(r.hid > 30, 'hid behind cover a while: ' + JSON.stringify(r));
    assert.strictEqual(r.hiddenHiding, r.hid, 'hidden from the player whenever it hid');
    assert.ok(r.peeks > 0 && r.shots > 0, 'peeked and fired: ' + JSON.stringify(r));
});

test('the village fights itself: both sides advance, take cover and kill each other, no teammate hit, no one in a wall', () => {
    const r = run(`(() => {
        const w = Sim.create(gameConfig, 7, undefined, { map: 'village' });
        const kills = [0, 0], start = new Map(w.soldiers.map(u => [u.id, { x: u.body.x, z: u.body.z }])), far = new Map(), modes = {};
        let friendly = 0, inside = 0;
        for (let i = 0; i < 70 / DT; i++) {
            Sim.step(w, input(), DT);
            for (const e of w.events) {
                if (e.type !== 'hit' || e.kind !== 'soldier') continue;
                const by = w.units.find(v => v.id === e.by), t = w.units.find(v => v.id === e.target);
                if (by.team === t.team) friendly++;
                if (e.kill) kills[by.team]++;
            }
            for (const u of w.soldiers) {
                if (!u.alive) continue;
                if (Range.overlaps(w.map, u.body.x, u.body.y + 0.01, u.body.z, gameConfig.player.radius - 0.02, 1)) inside++;
                const s = start.get(u.id);
                far.set(u.id, Math.max(far.get(u.id) || 0, Math.hypot(u.body.x - s.x, u.body.z - s.z)));
                modes[u.ai.mode] = true;
            }
        }
        return { kills, friendly, inside, far: [...far.values()], modes: Object.keys(modes).sort() };
    })()`);
    assert.ok(r.kills[0] > 0 && r.kills[1] > 0, 'kills on both sides: ' + r.kills);
    assert.strictEqual(r.friendly, 0);
    assert.strictEqual(r.inside, 0);
    assert.ok(r.far.every(d => d > 10), 'every soldier went somewhere: ' + r.far.map(d => d.toFixed(0)));
    assert.deepStrictEqual(r.modes, ['advance', 'cover', 'fight', 'search']);
});

test('the range soldiers still only walk their paths (no shooting), and the range is built as before', () => {
    const r = run(`(() => {
        const w = Sim.create(gameConfig, 7);
        let shots = 0;
        for (let i = 0; i < 15 / DT; i++) { Sim.step(w, input(), DT); shots += w.events.filter(e => e.type === 'shot' && e.actor).length; }
        return { shots, ai: w.soldiers.some(u => u.ai), range: Range.build(gameConfig.range).boxes.length, cfg: gameConfig.range.boxes.length };
    })()`);
    assert.strictEqual(r.shots, 0);
    assert.strictEqual(r.ai, false);
    assert.strictEqual(r.range, r.cfg);
});
