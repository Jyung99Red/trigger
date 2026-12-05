// Tests for the rendered sounds (ui/sfx_synth.js) and the foley tables
// that use them (no browser): node --test tests/sfx.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');

const ctx = vm.createContext({ Math, Float32Array });
for (const f of ['game_config.js', 'core/weapons.js', 'ui/sfx_synth.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
const { gameConfig: cfg, SfxSynth: Syn, Weapons } = vm.runInContext('({ gameConfig, SfxSynth, Weapons })', ctx);

// Every foley table with the action it rides on, as ui/app.js reads them:
// a magazine reload (reload.foley.tac / .empty), a phase of a shell reload
// (reload.foley[phase]) and the bolt or pump cycle (cycleFoley).
function foleyTables() {
    const out = [];
    for (const id in cfg.weapons) {
        const def = cfg.weapons[id], R = def.reload, F = R && R.foley;
        if (F) for (const key in F) {
            const act = R.shells ? { type: 'shells', phase: key, dur: R[key] } : { type: 'reload', kind: key, dur: R[key], marks: R[key + 'Marks'] };
            out.push({ id, key, act, cues: F[key] });
        }
        if (def.cycleFoley) out.push({ id, key: 'cycle', act: { type: 'cycle', dur: def.cycle }, cues: def.cycleFoley });
    }
    return out;
}

test('every gun shot and foley cue names a sound that exists, on a mark its action has', () => {
    let n = 0;
    for (const id in cfg.weapons) if (cfg.weapons[id].shot) { assert.ok(Syn.has(cfg.weapons[id].shot), `${id} shot`); n++; }
    // Parts that change the shot (suppressors).
    for (const id in cfg.weapons) for (const slot in cfg.weapons[id].parts || {}) for (const pid in cfg.weapons[id].parts[slot]) {
        const shot = cfg.weapons[id].parts[slot][pid].shot;
        if (shot) { assert.ok(Syn.has(shot), `${id} ${slot}.${pid} shot`); n++; }
    }
    for (const { id, key, act, cues } of foleyTables()) {
        assert.ok(Number.isFinite(act.dur) && act.dur > 0, `${id} ${key}: no such action (duration ${act.dur})`);
        const marks = Weapons.marksOf(act);
        assert.ok(marks, `${id} ${key}: no marks`);
        for (const [anchor, dt, name, db] of cues) {
            if (anchor !== 'start' && anchor !== 'end') assert.ok(marks[anchor] !== undefined, `${id} ${key}: no ${anchor} mark`);
            assert.ok(Syn.has(name), `${id} ${key}: sound ${name}`);
            assert.ok(Number.isFinite(dt) && Number.isFinite(db), `${id} ${key}: ${name} timing or level`);
            n++;
        }
    }
    assert.ok(n > 0);
    // The guns modelled on reference clips have their own foley throughout.
    for (const id of ['m700', 'shotgun', 'mp5', 'pistol']) {
        const def = cfg.weapons[id];
        assert.ok(def.shot && (def.cycleFoley || def.mode !== 'bolt' && def.mode !== 'pump') && def.reload.foley, `${id} foley`);
    }
    for (const phase of ['start', 'insert', 'end', 'open', 'port', 'close']) assert.ok(cfg.weapons.shotgun.reload.foley[phase], `shotgun ${phase}`);
});

test('foley cues fall inside their action (a thrown magazine or a case may land just after)', () => {
    for (const { id, key, act, cues } of foleyTables()) {
        const mk = Weapons.marksOf(act);
        for (const [a, dt, name] of cues) {
            const t = (a === 'start' ? 0 : a === 'end' ? act.dur : mk[a] * act.dur) + dt;
            assert.ok(t >= 0 && t <= act.dur + 0.3, `${id} ${key} ${name} at ${t.toFixed(3)} s of ${act.dur}`);
        }
    }
});

test('the bolt and pump foley lands where the sim moves the bolt', () => {
    // The empty M700 reload: the bolt is opened before the magazine comes
    // out and closed after the new one is in.
    const R = cfg.weapons.m700.reload, mk = R.emptyMarks;
    assert.ok(mk.boltOpen < mk.magOut && mk.magOut < mk.magIn && mk.magIn < mk.bolt);
    const at = (a, dt) => (a === 'start' ? 0 : a === 'end' ? R.empty : mk[a] * R.empty) + dt;
    const back = R.foley.empty.find(c => c[2] === 'm700BoltBack'), fwd = R.foley.empty.find(c => c[2] === 'm700BoltFwd');
    assert.ok(Math.abs(at(back[0], back[1]) - mk.boltOpen * R.empty) < 0.1, 'bolt back at boltOpen');
    assert.ok(Math.abs(at(fwd[0], fwd[1]) - mk.bolt * R.empty) < 0.15, 'bolt home at bolt');
    // A tactical reload leaves the bolt closed (the round stays chambered).
    assert.ok(!R.foley.tac.some(c => /Bolt/.test(c[2])), 'no bolt in the tactical reload');
    assert.ok(cfg.weapons.m700.chamber);
});

test('every sound renders finite, audible and the same for the same seed', () => {
    for (const name of Syn.names) {
        const a = Syn.render(name, 48000, 1), b = Syn.render(name, 48000, 1), c = Syn.render(name, 48000, 2);
        assert.ok(a.length > 4800 && a.length < 48000 * 4, `${name}: length ${a.length}`);
        let peak = 0, same = true, differs = false;
        for (let i = 0; i < a.length; i++) {
            assert.ok(Number.isFinite(a[i]), `${name}: sample ${i} is ${a[i]}`);
            peak = Math.max(peak, Math.abs(a[i]));
            if (a[i] !== b[i]) same = false;
            if (i < c.length && a[i] !== c[i]) differs = true;
        }
        assert.ok(peak > 0.01, `${name}: peak ${peak}`);
        assert.ok(same, `${name}: not repeatable for one seed`);
        assert.ok(differs, `${name}: two seeds give the same take`);
        // Rendered at the mix level, none of the takes the game plays clips on its own.
        for (let seed = 1; seed <= cfg.audio.takes; seed++) {
            const x = seed === 1 ? a : seed === 2 ? c : Syn.render(name, 48000, seed);
            let p = 0; for (const v of x) p = Math.max(p, Math.abs(v));
            assert.ok(p * cfg.audio.synthLevel < 1, `${name} take ${seed}: peak ${(p * cfg.audio.synthLevel).toFixed(2)} at the mix level`);
        }
    }
});

test('the outdoor rifle shots have only a short tail; their hall versions ring on for seconds', () => {
    const tail = (x, t) => { let e = 0; for (let i = Math.round(t * 48000); i < x.length; i++) e = Math.max(e, Math.abs(x[i])); return e; };
    for (const name of ['m4a1Shot', 'akmShot']) {
        const dry = Syn.render(name, 48000, 1), hall = Syn.render(name + 'Hall', 48000, 1);
        assert.ok(dry.length < 48000 * 2.6, `${name} outdoor length ${dry.length / 48000}`);
        // Past its last echo (0.48 s), outdoors is far quieter than the hall.
        assert.ok(tail(dry, 0.65) < tail(hall, 0.65) / 3, `${name} outdoor tail ${tail(dry, 0.65)} vs hall ${tail(hall, 0.65)}`);
        assert.ok(hall.length > 48000 * 2, `${name} hall length ${hall.length / 48000}`);
        // Half a second on, the hall is still well above a whisper.
        assert.ok(tail(hall, 0.5) > 0.03, `${name} hall tail ${tail(hall, 0.5)}`);
    }
});

test('the AKM shot is heavier than the M4A1: louder blast, longer low boom', () => {
    const rms = (x, a, b) => { let e = 0; for (let i = a * 48; i < b * 48; i++) e += x[i] ** 2; return Math.sqrt(e / ((b - a) * 48)); };
    const ak = Syn.render('akmShot', 48000, 1), m4 = Syn.render('m4a1Shot', 48000, 1);
    assert.ok(rms(ak, 0, 50) > rms(m4, 0, 50), 'blast');
    assert.ok(rms(ak, 50, 150) > rms(m4, 50, 150) * 1.4, 'boom');
});

test('the 9 mm shots are far louder than their reload foley', () => {
    const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    for (const id of ['pistol', 'mp5']) {
        const def = cfg.weapons[id], shot = peak(Syn.render(def.shot, 48000, 1));
        for (const kind of ['tac', 'empty']) for (const [, , name, db] of def.reload.foley[kind]) {
            const p = peak(Syn.render(name, 48000, 1)) * Math.pow(10, db / 20);
            assert.ok(p < shot / 4, `${id} ${kind} ${name}: ${(20 * Math.log10(p / shot)).toFixed(1)} dB under the shot`);
        }
    }
});

test('every take of the 9 mm shots peaks alike, a little under the mix ceiling, and the tail is short', () => {
    for (const name of ['g17Shot', 'mp5Shot']) {
        const peaks = [];
        for (let seed = 1; seed <= cfg.audio.takes; seed++) {
            const x = Syn.render(name, 48000, seed);
            let p = 0; for (const v of x) p = Math.max(p, Math.abs(v));
            peaks.push(20 * Math.log10(p * cfg.audio.synthLevel));
            // From a quarter second on (to the far echo), every 20 ms is 25 dB
            // under the peak (RMS, as tools/ref/sound.py envelope measures it).
            for (let w = 0.25; w < 0.45; w += 0.02) {
                let e = 0; for (let i = Math.round(w * 48000); i < Math.round((w + 0.02) * 48000); i++) e += x[i] * x[i];
                const db = 10 * Math.log10(e / 960) - 20 * Math.log10(p);
                assert.ok(db < -25, `${name} take ${seed}: ${db.toFixed(1)} dB at ${w.toFixed(2)} s`);
            }
        }
        for (const p of peaks) assert.ok(p > -4 && p < -2, `${name}: ${p.toFixed(1)} dBFS`);
        assert.ok(Math.max(...peaks) - Math.min(...peaks) < 0.5, `${name}: takes ${peaks.map(p => p.toFixed(1))}`);
    }
});
