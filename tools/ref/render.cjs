// Render the game's synth sounds (ui/sfx_synth.js) to 16-bit WAV at the mix
// level (audio.synthLevel), to compare with reference clips.
//
//   node tools/ref/render.cjs sound <name> <out.wav> [seed]
//   node tools/ref/render.cjs foley <gunId> <tac|empty|cycle|shell phase> <out.wav>
//       A foley table on its action's clock (as ui/app.js plays it), 0.2 s in.
//   node tools/ref/render.cjs seq <out.wav> <name>@<t>[@dB] ...
//       Sounds mixed at given times; each cue takes the next seed (1, 2, 3, 1 ...),
//       so name@0.2 name@4.2 name@8.2 renders the three takes the game plays.
//   node tools/ref/render.cjs peaks [name ...]
//       Peak dBFS of each take the game plays (audio.takes) and length.
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.resolve(__dirname, '..', '..');
const ctx = vm.createContext({ Math, Float32Array });
for (const f of ['game_config.js', 'core/weapons.js', 'ui/sfx_prints.js', 'ui/sfx_synth.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const { gameConfig: cfg, SfxSynth: Syn, Weapons } = vm.runInContext('({ gameConfig, SfxSynth, Weapons })', ctx);
const SR = 48000, lvl = cfg.audio.synthLevel;

function wav(file, x) {
    const n = x.length, b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
    b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28);
    b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    let clip = 0;
    for (let i = 0; i < n; i++) { let v = x[i]; if (Math.abs(v) > 1) clip++; v = Math.max(-1, Math.min(1, v)); b.writeInt16LE(Math.round(v * 32767), 44 + i * 2); }
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, b);
    console.log(`${file}: ${(n / SR).toFixed(2)} s` + (clip ? `, ${clip} samples clipped` : ''));
}
function mix(cues, len) {
    const out = new Float32Array(Math.ceil(len * SR)); let k = 0;
    for (const [name, t, db] of cues) {
        if (!Syn.has(name)) throw new Error('no sound ' + name);
        const x = Syn.render(name, SR, k++ % cfg.audio.takes + 1), g = lvl * Math.pow(10, (db || 0) / 20), at = Math.round(t * SR);
        for (let i = 0; i < x.length && at + i < out.length; i++) if (at + i >= 0) out[at + i] += x[i] * g;
    }
    return out;
}
const peakDb = x => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return 20 * Math.log10(p * lvl); };

const [mode, ...a] = process.argv.slice(2);
if (mode === 'sound') {
    const x = Syn.render(a[0], SR, +(a[2] || 1));
    wav(a[1], x.map(v => v * lvl));
} else if (mode === 'foley') {
    const def = cfg.weapons[a[0]], R = def.reload, key = a[1];
    const act = key === 'cycle' ? { type: 'cycle', dur: def.cycle }
        : R.shells ? { type: 'shells', phase: key, dur: R[key] } : { type: 'reload', kind: key, dur: R[key], marks: R[key + 'Marks'] };
    const list = key === 'cycle' ? def.cycleFoley : R.foley && R.foley[key];
    if (!list) throw new Error(`${a[0]} has no ${key} foley`);
    const mk = Weapons.marksOf(act), at = m => (m === 'start' ? 0 : m === 'end' ? act.dur : mk[m] * act.dur);
    wav(a[2], mix(list.map(([m, dt, name, db]) => [name, at(m) + dt + 0.2, db]), act.dur + 1.2));
} else if (mode === 'seq') {
    const cues = a.slice(1).map(s => { const [n, t, db] = s.split('@'); return [n, +t, +(db || 0)]; });
    wav(a[0], mix(cues, Math.max(...cues.map(c => c[1])) + 2));
} else if (mode === 'peaks') {
    for (const n of a.length ? a : Syn.names) {
        const takes = []; let len = 0;
        for (let s = 1; s <= cfg.audio.takes; s++) { const x = Syn.render(n, SR, s); len = x.length; takes.push(peakDb(x).toFixed(1)); }
        console.log(n.padEnd(18), takes.map(v => v.padStart(6)).join(''), ' dBFS', (len / SR).toFixed(2) + ' s');
    }
} else {
    console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).join('\n'));
    process.exit(mode ? 1 : 0);
}
