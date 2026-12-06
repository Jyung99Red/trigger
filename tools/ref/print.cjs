// Measure a reference clip into a print (ui/sfx_synth.js: its level in
// third-octave bands over time) and write it to ui/sfx_prints.js, where a
// sound's { k: 'print' } layer plays it back as noise through the same bands.
//
//   node tools/ref/print.cjs <name> <clip.wav> <onset s> <length s> <split s> [rounds=4]
//       name: the print's name (a sound's layer names it); onset: where the
//       sound starts in the clip (found again to the sample nearby); length:
//       how much of it; split: where the sound gives way to its own room (the
//       echoes and reverb in the clip), which goes into the sound's outdoor
//       tail (dropped indoors).
//       Rounds: render the print, measure it, correct the levels by what it
//       missed, again; prints the error left each round.
//   node tools/ref/print.cjs list
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.resolve(__dirname, '..', '..'), SR = 48000, OUT = path.join(root, 'ui', 'sfx_prints.js');

function load() {
    const ctx = vm.createContext({ Math, Float32Array });
    for (const f of ['game_config.js', 'ui/sfx_prints.js', 'ui/sfx_synth.js']) {
        const p = path.join(root, f);
        if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: f });
    }
    return vm.runInContext('({ Syn: SfxSynth, prints: typeof SfxPrints === "undefined" ? {} : SfxPrints })', ctx);
}
// 16-bit or float WAV at 48 kHz, channels averaged.
function readWav(file) {
    const b = fs.readFileSync(file);
    let i = 12, fmt = null;
    while (i < b.length) {
        const id = b.toString('ascii', i, i + 4), size = b.readUInt32LE(i + 4), d = i + 8;
        if (id === 'fmt ') fmt = { tag: b.readUInt16LE(d), ch: b.readUInt16LE(d + 2), sr: b.readUInt32LE(d + 4), bits: b.readUInt16LE(d + 14) };
        if (id === 'data') {
            if (fmt.sr !== SR) throw new Error(`${file}: ${fmt.sr} Hz, want ${SR} (ffmpeg -i in -ar ${SR} out.wav)`);
            const bytes = fmt.bits / 8, n = Math.floor(size / bytes / fmt.ch), x = new Float32Array(n);
            for (let k = 0; k < n; k++) {
                let s = 0;
                for (let c = 0; c < fmt.ch; c++) {
                    const o = d + (k * fmt.ch + c) * bytes;
                    s += fmt.tag === 3 ? b.readFloatLE(o) : fmt.bits === 16 ? b.readInt16LE(o) / 32768 : b.readInt32LE(o) / 2147483648;
                }
                x[k] = s / fmt.ch;
            }
            return x;
        }
        i = d + size + (size & 1);
    }
    throw new Error(file + ': no data');
}
function write(prints) {
    let s = '// Prints of reference clips, made by tools/ref/print.cjs (do not edit by\n' +
        '// hand): levels in third-octave bands (SfxSynth.print.bands) per frame of\n' +
        '// grid ([step s, count] runs), one character a level: code 126 + dB under\n' +
        '// top (dB RMS); split, where the clip\'s own room begins; check, the\n' +
        '// clip\'s own levels per window (SfxSynth.print.windows) per band, for tests.\n' +
        'const SfxPrints = {\n';
    const names = Object.keys(prints);
    names.forEach((name, k) => {
        const P = prints[name], line = 28 * 6, parts = [];
        for (let i = 0; i < P.db.length; i += line) parts.push(JSON.stringify(P.db.slice(i, i + line)));
        s += `    ${name}: {\n        src: ${JSON.stringify(P.src)},\n        grid: ${JSON.stringify(P.grid)}, top: ${P.top}, split: ${P.split},\n` +
            (P.check ? `        check: [\n${P.check.map(r => '            ' + JSON.stringify(r)).join(',\n')}\n        ],\n` : '') +
            `        db: ${parts.join(' +\n            ')}\n    }${k < names.length - 1 ? ',' : ''}\n`;
    });
    fs.writeFileSync(OUT, s + '};\n');
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'list') {
    const { prints } = load();
    for (const name in prints) console.log(name, prints[name].src, 'split', prints[name].split, 'frames', prints[name].db.length / 28);
} else if (cmd && args.length >= 4) {
    const [file, onsetS, lenS, splitS, roundsS] = args, len = +lenS, rounds = +(roundsS || 4);
    const { Syn, prints } = load(), M = Syn.print, nb = M.bands.length;
    const clip = readWav(file);
    // The onset to the sample: the first from 5 ms before the one given over -20 dB of the peak near it, less 1 ms.
    let pk = 0;
    const w0 = Math.max(0, Math.round((+onsetS - 0.005) * SR)), w1 = Math.round((+onsetS + 0.05) * SR);
    for (let i = w0; i < w1; i++) pk = Math.max(pk, Math.abs(clip[i]));
    let on = w0;
    while (on < w1 && Math.abs(clip[on]) < pk * 0.1) on++;
    on = Math.max(0, on - Math.round(0.001 * SR));
    const n = Math.round(len * SR), x = new Float32Array(n), fade = Math.round(0.05 * SR);
    for (let i = 0; i < n && on + i < clip.length; i++) x[i] = clip[on + i] * Math.min(1, (n - i) / fade);
    // Frames: 1 ms over the blast, 5 ms to half a second, 20 ms after.
    const late = Math.max(0, Math.ceil((len - 0.5) / 0.02)), grid = [[0.001, 100], [0.005, 80]];
    if (late) grid.push([0.02, late]);
    const nf = M.frames(grid).length, ref = M.measure(x, SR, grid);
    const top = Math.ceil(Math.max(...ref.flat())), floor = top - 92;
    let lev = ref.map(r => r.map(v => Math.max(floor, Math.min(top, v))));
    // The clip's own levels by window: the print's are corrected for what the
    // bands spill into each other, so a check of a render goes against these.
    const check = M.windows(ref, grid).map(r => r.map(v => Math.round(Math.max(floor, v) * 10) / 10));
    const encode = L => ({ src: `${path.basename(file)} @${(on / SR).toFixed(3)} s, ${len} s`, grid, top, split: +splitS, check,
        db: L.flat().map(v => String.fromCharCode(M.top + Math.round(Math.max(floor, Math.min(top, v)) - top))).join('') });
    for (let r = 0; r <= rounds; r++) {
        const P = encode(lev), pow = ref.map(row => row.map(() => 0));
        for (let seed = 1; seed <= 3; seed++) {
            const m = M.measure(M.render(P, SR, seed), SR, grid);
            m.forEach((row, f) => row.forEach((v, b) => { pow[f][b] += Math.pow(10, v / 10) / 3; }));
        }
        // The error where it is heard (within 50 dB of the top), weighted by level.
        let e = 0, w = 0;
        for (let f = 0; f < nf; f++) for (let b = 0; b < nb; b++) {
            const have = 10 * Math.log10(pow[f][b] + 1e-20), want = ref[f][b];
            if (want > top - 50) { const k = Math.pow(10, (want - top) / 20); e += k * Math.abs(want - have); w += k; }
            if (r < rounds) lev[f][b] = Math.max(floor, Math.min(top, lev[f][b] + Math.max(-12, Math.min(12, want - have))));
        }
        console.log(`round ${r}: off by ${(e / w).toFixed(2)} dB on average (level-weighted, within 50 dB of the top)`);
        if (r === rounds) { prints[cmd] = P; write(prints); console.log(`${OUT}: ${cmd}, ${nf} frames, top ${top} dB`); }
    }
} else {
    console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n'));
}
