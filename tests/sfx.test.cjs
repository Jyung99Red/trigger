// Tests for the rendered sounds (ui/sfx_synth.js) and the foley tables
// that use them (no browser): node --test tests/sfx.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');

const ctx = vm.createContext({ Math, Float32Array });
for (const f of ['game_config.js', 'core/weapons.js', 'ui/sfx_prints.js', 'ui/sfx_synth.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
const { gameConfig: cfg, SfxSynth: Syn, SfxPrints, Weapons } = vm.runInContext('({ gameConfig, SfxSynth, SfxPrints, Weapons })', ctx);

// Every foley table with the action it rides on, as ui/app.js reads them:
// a magazine reload (reload.foley.tac / .empty), a phase of a shell reload
// (reload.foley[phase]), the bolt or pump cycle (cycleFoley) and the
// inspection (inspect.foley.look / .out).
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
    // The inspection, every gun's: the look, and the gun coming back when it is cut short.
    const I = cfg.inspect;
    out.push({ id: 'inspect', key: 'look', act: { type: 'inspect', phase: 'look', dur: I.dur, marks: I.marks }, cues: I.foley.look });
    out.push({ id: 'inspect', key: 'out', act: { type: 'inspect', phase: 'out', dur: I.cancel }, cues: I.foley.out });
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

// Energy share of x over f Hz (filtered twice by a high-pass).
const shareOver = (x, f) => { const y = filtered(x, 'high', f); let a = 0, b = 0; for (let i = 0; i < x.length; i++) { a += y[i] * y[i]; b += x[i] * x[i]; } return a / b; };
const firstMs = (x, ms) => x.slice(0, Math.round(ms * 48));

test('hit feedback has weight but carries on a small speaker: low-mid body, a mid tock, little hiss; a head and a kill are heavier', () => {
    for (const name of ['hitBody', 'hitHead', 'hitKill']) {
        for (let seed = 1; seed <= cfg.audio.takes; seed++) {
            const x = firstMs(Syn.render(name, 48000, seed), 150);
            const mids = shareOver(x, 600), highs = shareOver(x, 4000);
            // Audible on a phone: a good share over 600 Hz; not crisp: little over 4 kHz.
            assert.ok(mids > 0.15, `${name} take ${seed}: ${(mids * 100).toFixed(0)}% over 600 Hz`);
            assert.ok(highs < 0.12, `${name} take ${seed}: ${(highs * 100).toFixed(0)}% over 4 kHz`);
        }
    }
    const body = firstMs(Syn.render('hitBody', 48000, 1), 150), kill = firstMs(Syn.render('hitKill', 48000, 1), 150);
    assert.ok(1 - shareOver(kill, 250) > 1 - shareOver(body, 250), 'a kill has more low end');
    // A head is a heavier thud, with no ring over it (the user heard the
    // old one's helmet ring as iron).
    const head = firstMs(Syn.render('hitHead', 48000, 1), 150);
    assert.ok(1 - shareOver(head, 250) > 1 - shareOver(body, 250), 'a head has more low end');
    for (let seed = 1; seed <= cfg.audio.takes; seed++) {
        const s = shareOver(firstMs(Syn.render('hitHead', 48000, seed), 150), 1500);
        assert.ok(s < 0.15, `hitHead take ${seed}: ${(s * 100).toFixed(0)}% over 1.5 kHz`);
    }
});

test('a bullet going by whizzes: short, falling from the highs as it passes, audible on a small speaker', () => {
    for (let seed = 1; seed <= cfg.audio.takes; seed++) {
        const x = Syn.render('whiz', 48000, seed), part = (a, b) => x.slice(Math.round(a * 48), Math.round(b * 48));
        assert.ok(x.length < 0.4 * 48000, `take ${seed}: ${(x.length / 48).toFixed(0)} ms`);
        // Coming (the first 50 ms) it is far brighter than going (100-200 ms).
        const come = shareOver(part(0, 50), 2500), go = shareOver(part(100, 200), 2500);
        assert.ok(come > go + 0.25, `take ${seed}: over 2.5 kHz ${(come * 100).toFixed(0)}% coming, ${(go * 100).toFixed(0)}% going`);
        // Loudest round the pass, not at the start.
        const rms = y => Math.sqrt(y.reduce((e, v) => e + v * v, 0) / y.length);
        assert.ok(rms(part(50, 100)) > 2 * rms(part(0, 25)), `take ${seed}: builds to the pass`);
        assert.ok(shareOver(x, 600) > 0.6, `take ${seed}: ${(shareOver(x, 600) * 100).toFixed(0)}% over 600 Hz`);
    }
});

test('a steel plate rings: a strike, many partials that beat, ringing on for over a second; the impacts are short', () => {
    const x = Syn.render('steelRing', 48000, 1, true).dry, rms = (a, b) => { let e = 0; for (let i = a * 48; i < b * 48; i++) e += x[i] ** 2; return Math.sqrt(e / ((b - a) * 48)); };
    assert.ok(rms(0, 30) > rms(300, 330) * 2, 'it falls away');
    assert.ok(rms(1000, 1100) > rms(0, 30) / 100, 'still ringing at one second');
    // Bright as struck steel is, not a single tone: energy over 1.5 kHz and under it.
    const s = shareOver(firstMs(x, 200), 1500);
    assert.ok(s > 0.4 && s < 0.95, 'over 1.5 kHz ' + s.toFixed(2));
    for (const name of ['impactFlesh', 'impactDummy', 'impactBoard', 'impactWood', 'impactConcrete', 'impactDirt', 'impactSoft', 'impactMetal', 'impactSnap']) {
        const d = Syn.render(name, 48000, 1, true).dry;
        assert.ok(d.length < 48000 * 0.4, `${name} dry length ${d.length / 48000}`);
    }
});

test('a bullet striking close by snaps: its peak in the first milliseconds, bright, over almost at once; sheet steel rings a little', () => {
    for (let seed = 1; seed <= cfg.audio.takes; seed++) {
        const x = Syn.render('impactSnap', 48000, seed, true).dry;
        let peak = 0, at = 0;
        for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > peak) { peak = Math.abs(x[i]); at = i; }
        assert.ok(at < 0.004 * 48000, `take ${seed}: peak at ${(at / 48).toFixed(1)} ms`);
        assert.ok(shareOver(x, 2000) > 0.5, `take ${seed}: ${(shareOver(x, 2000) * 100).toFixed(0)}% over 2 kHz`);
        const rms = (a, b) => { let e = 0; for (let i = a * 48; i < b * 48; i++) e += (x[i] || 0) ** 2; return Math.sqrt(e / ((b - a) * 48)); };
        assert.ok(rms(0, 5) > 10 * rms(20, 40), `take ${seed}: over at once`);
    }
    // Snappier than the concrete impact it plays over: more of it in the first 3 ms.
    const early = x => { let a = 0, b = 0; for (let i = 0; i < x.length; i++) { b += x[i] * x[i]; if (i < 3 * 48) a += x[i] * x[i]; } return a / b; };
    assert.ok(early(Syn.render('impactSnap', 48000, 1, true).dry) > early(Syn.render('impactConcrete', 48000, 1, true).dry), 'sharper than concrete');
    // The panel still rings 30 ms on (the concrete has stopped).
    const tail = name => { const x = Syn.render(name, 48000, 1, true).dry; let e0 = 0, e1 = 0; for (let i = 0; i < 5 * 48; i++) e0 += x[i] ** 2; for (let i = 30 * 48; i < 40 * 48; i++) e1 += x[i] ** 2; return Math.sqrt(e1 / e0); };
    assert.ok(tail('impactMetal') > 2 * tail('impactConcrete'), `metal ${tail('impactMetal').toFixed(3)}, concrete ${tail('impactConcrete').toFixed(3)}`);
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

// A copy filtered twice by an RBJ biquad (high- or low-pass, Q 0.707): 24 dB an octave.
function filtered(x, type, f, sr = 48000) {
    const w = 2 * Math.PI * f / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2), a0 = 1 + al;
    const b = type === 'high' ? [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2] : [(1 - cs) / 2, 1 - cs, (1 - cs) / 2];
    const c = [b[0] / a0, b[1] / a0, b[2] / a0, -2 * cs / a0, (1 - al) / a0], y = Float32Array.from(x);
    for (let pass = 0; pass < 2; pass++) {
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < y.length; i++) { const v = c[0] * y[i] + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; y[i] = v; }
    }
    return y;
}
// The loudest 20 ms RMS from 0.25 to 0.45 s (to the far echo), in dB under p.
function tailDb(x, p) {
    let worst = -Infinity;
    for (let w = 0.25; w < 0.45; w += 0.02) {
        let e = 0; for (let i = Math.round(w * 48000); i < Math.round((w + 0.02) * 48000); i++) e += x[i] * x[i];
        worst = Math.max(worst, 10 * Math.log10(e / 960) - 20 * Math.log10(p));
    }
    return worst;
}

test('every take of the 9 mm, M870 and M700 shots peaks alike, a little under the mix ceiling, and the 9 mm tail is short', () => {
    for (const name of ['g17Shot', 'mp5Shot', 'm870Shot', 'm700Shot']) {
        // The M700 carries its clip's own outdoor room (a print): no short tail.
        const print = name === 'm700Shot', peaks = [];
        for (let seed = 1; seed <= cfg.audio.takes; seed++) {
            const x = Syn.render(name, 48000, seed);
            let p = 0; for (const v of x) p = Math.max(p, Math.abs(v));
            peaks.push(20 * Math.log10(p * cfg.audio.synthLevel));
            // From a quarter second on, every 20 ms is 25 dB under the peak
            // (RMS, as tools/ref/sound.py envelope measures it).
            const db = tailDb(x, p);
            assert.ok(print || db < -25, `${name} take ${seed}: ${db.toFixed(1)} dB after 0.25 s`);
        }
        for (const p of peaks) assert.ok(p > -4 && p < -2, `${name}: ${p.toFixed(1)} dBFS`);
        assert.ok(Math.max(...peaks) - Math.min(...peaks) < 0.5, `${name}: takes ${peaks.map(p => p.toFixed(1))}`);
    }
});

test('the M700 shot follows its clip: band levels over the blast, body and tail within 2.5 dB on average, take by take, and the clip room in the tail', () => {
    const M = Syn.print;
    for (const [name, pn] of [['m700Shot', 'm700']]) {
        // check: the clip's own levels per window and band, kept with the print.
        const P = SfxPrints[pn], want = P.check, top = Math.max(...want.flat());
        for (let seed = 1; seed <= cfg.audio.takes; seed++) {
            const x = Syn.render(name, 48000, seed), have = M.windows(M.measure(x, 48000, P.grid), P.grid);
            // Within 40 dB of the top, weighted by level, around one offset (the mix level).
            const d = [], w = [];
            want.forEach((r, i) => r.forEach((v, b) => { if (v > top - 40) { d.push(have[i][b] - v); w.push(Math.pow(10, (v - top) / 20)); } }));
            const W = w.reduce((a, v) => a + v, 0), mean = d.reduce((a, v, i) => a + v * w[i], 0) / W;
            const off = d.reduce((a, v, i) => a + Math.abs(v - mean) * w[i], 0) / W;
            const worst = Math.max(...d.map((v, i) => (w[i] > 0.3 ? Math.abs(v - mean) : 0)));
            assert.ok(off < 2.5 && worst < 10, `${name} take ${seed}: ${off.toFixed(2)} dB off on average, ${worst.toFixed(1)} dB in a loud band`);
            const p = Syn.render(name, 48000, seed, true);
            let e = 0; for (const v of p.tail) e += v * v;
            assert.ok(Math.sqrt(e / p.tail.length) > 0.01, `${name} take ${seed}: no room in the tail`);
        }
    }
});

test('the M870 shot is in the same style as the rifles but heavier: its blast dies away like the AKM shot, with more low end', () => {
    const rms = (x, a, b) => { let e = 0; for (let i = a * 48; i < b * 48; i++) e += x[i] ** 2; return 10 * Math.log10(e / ((b - a) * 48)); };
    const peak = x => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return 20 * Math.log10(p); };
    const ak = Syn.render('akmShot', 48000, 1), akL = filtered(ak, 'low', 150);
    for (let seed = 1; seed <= cfg.audio.takes; seed++) {
        const x = Syn.render('m870Shot', 48000, seed), p = peak(x), a = peak(ak);
        // At 100-120 ms and 250-270 ms, within 5 dB (under each one's peak) of the AKM's.
        for (const t of [100, 250]) {
            const d = (rms(x, t, t + 20) - p) - (rms(ak, t, t + 20) - a);
            assert.ok(Math.abs(d) < 5, `m870Shot take ${seed} at ${t} ms: ${d.toFixed(1)} dB against the AKM`);
        }
        // Under 150 Hz over the first 150 ms, louder against the peak than the AKM.
        assert.ok(rms(filtered(x, 'low', 150), 0, 150) - p > rms(akL, 0, 150) - a, `m870Shot take ${seed}: low end`);
    }
});

test('rendered in parts, every sound is its dry sound plus its outdoor tail (echoes and reverb)', () => {
    for (const name of Syn.names) {
        const whole = Syn.render(name, 48000, 1), p = Syn.render(name, 48000, 1, true);
        assert.ok(p.dry.length <= whole.length && (!p.tail || p.tail.length === whole.length), name);
        let err = 0, top = 0;
        for (let i = 0; i < whole.length; i++) {
            const v = (i < p.dry.length ? p.dry[i] : 0) + (p.tail ? p.tail[i] : 0);
            err = Math.max(err, Math.abs(v - whole[i])); top = Math.max(top, Math.abs(whole[i]));
        }
        assert.ok(err <= top * 1e-5, `${name}: off by ${err}`);
    }
});

test('the indoor room: a stereo tail, lows ringing longer than highs as configured, reflections from their side', () => {
    const R = cfg.audio.room, sr = 48000, [l, r] = Syn.room(R, sr, 1);
    assert.strictEqual(l.length, r.length);
    const en = (x, a, b) => { let e = 0; for (let i = Math.round(a * sr); i < Math.min(x.length, Math.round(b * sr)); i++) e += x[i] * x[i]; return e; };
    // The channels are each near unit energy and nearly uncorrelated (a wide room).
    for (const x of [l, r]) assert.ok(Math.abs(en(x, 0, 9) - 1) < 0.2, `energy ${en(x, 0, 9)}`);
    let xy = 0; for (let i = 0; i < l.length; i++) xy += l[i] * r[i];
    assert.ok(Math.abs(xy) / Math.sqrt(en(l, 0, 9) * en(r, 0, 9)) < 0.1, 'channels correlated');
    // rt60 from the drop between 0.1-0.2 s and 0.4-0.5 s, under 300 Hz and over 2.5 kHz.
    const rt = (type, f) => { const y = filtered(l, type, f); return -18 / (10 * Math.log10(en(y, 0.4, 0.5) / en(y, 0.1, 0.2))); };
    const low = rt('low', 300), high = rt('high', 2500);
    assert.ok(low > high * 1.3, `low ${low.toFixed(2)} s, high ${high.toFixed(2)} s`);
    assert.ok(Math.abs(low / R.rt60[0] - 1) < 0.3 && Math.abs(high / R.rt60[2] - 1) < 0.3, `low ${low.toFixed(2)} s, high ${high.toFixed(2)} s`);
    // The reflections alone (the same tail without them, taken away): a
    // wall's, 3 ms of it clear of the others, is louder on its side.
    const [l0, r0] = Syn.room(Object.assign({}, R, { early: [] }), sr, 1);
    let n = 0;
    for (const [d, , pan] of R.early) if (Math.abs(pan) > 0.5 && R.early.every(e => e[0] === d || Math.abs(e[0] - d) > 0.003)) {
        n++;
        const side = x => { let e = 0; for (let i = Math.round(d * sr); i < Math.round((d + 0.003) * sr); i++) e += x[i] * x[i]; return e; };
        const el = side(l.map((v, i) => v - l0[i])), er = side(r.map((v, i) => v - r0[i]));
        assert.ok(pan < 0 ? el > er * 3 : er > el * 3, `reflection at ${d} s, pan ${pan}: left ${el}, right ${er}`);
    }
    assert.ok(n >= 2, 'the side walls');
});
