// Logic tests for the simulation (no browser): node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');

const FILES = ['game_config.js', 'core/math.js', 'core/range.js', 'core/player.js', 'core/weapons.js', 'core/targets.js', 'core/sim.js'];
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
        const w = Sim.create(gameConfig, 7);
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
        return { mag: gunOf(w).mag, act: w.arsenal.action.type, portIn, closed, end: end - gameConfig.autoReload,
            eject: ev.find(e => e.type === 'cycleBack').eject,
            seq: ev.filter(e => /reload|shellIn|cycle/.test(e.type)).map(e => e.type + (e.port ? ':port' : '')) };
    })()`);
    assert.strictEqual(r.mag, 6);
    assert.strictEqual(r.act, 'idle');
    assert.deepStrictEqual(r.seq, ['reload', 'cycleBack', 'shellIn:port', 'cycleFwd', 'shellIn', 'shellIn', 'shellIn', 'shellIn', 'shellIn', 'reloadEnd']);
    assert.strictEqual(r.portIn, 1, 'the port shell counts');
    assert.strictEqual(r.closed, 1, 'the pump closes on it before the tube is loaded');
    assert.ok(r.eject, 'opening the empty gun throws out the spent hull');
    // About 6.5 s from the start of the reload to the gun back up, as in the clip.
    assert.ok(Math.abs(r.end - 6.5) < 0.1, 'empty reload length ' + r.end);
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

test('a shotgun top-up loads the tube only, about 3.9 s for four shells as in the clip', () => {
    const r = run(`(() => {
        const w = ready('shotgun');
        gunOf(w).mag = 2;
        const ev = []; let t = 0, end = -1;
        Sim.step(w, input({ reload: true }), DT);
        while (t < 6) { Sim.step(w, input(), DT); t += DT; for (const e of w.events) { ev.push(e); if (e.type === 'reloadEnd') end = t; } }
        return { end, seq: ev.filter(e => /shellIn|cycle/.test(e.type)).map(e => e.type + (e.port ? ':port' : '')) };
    })()`);
    assert.deepStrictEqual(r.seq, ['shellIn', 'shellIn', 'shellIn', 'shellIn']);
    assert.ok(Math.abs(r.end - 3.92) < 0.1, 'top-up length ' + r.end);
});

test('bullets stop at walls and the ground', () => {
    const r = run(`(() => {
        const map = Range.build(gameConfig.range);
        const down = Range.raycast(map, { x: 0, y: 1.6, z: 0 }, M.dir(0, -45), 100);
        const wall = Range.raycast(map, { x: 0, y: 1.6, z: 0 }, M.dir(180, 0), 100);
        const bench = Range.raycast(map, { x: -5, y: 0.5, z: 0 }, M.dir(0, 0), 100);
        return { down: [down.mat, +down.t.toFixed(2)], wall: [wall.mat, +wall.t.toFixed(2), wall.nz], bench: [bench.mat, +bench.t.toFixed(2)] };
    })()`);
    assert.deepStrictEqual(r.down, ['dirt', 2.26]);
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
        const w = Sim.create(gameConfig, 7, { mp5: { stock: 'none', optic: 'holo' } });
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
