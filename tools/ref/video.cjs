// Reference video helpers (ffmpeg on PATH). Times are seconds or h:mm:ss.
//
//   node tools/ref/video.cjs labels <video> <from> <to> <out.png> [--step=15] [--crop=240:44:0:4] [--cols=6]
//       One crop of the weapon-name corner every `step` seconds, stamped with
//       its time, tiled into one sheet: read it to see which gun is on screen when.
//   node tools/ref/video.cjs sheet <video> <from> <dur> <out.png> [--fps=1] [--cols=8] [--width=320] [--crop=w:h:x:y]
//       Frames at `fps` over a window, stamped with the source time, tiled:
//       fps=1 to find a section's edges, fps=5 to time a reload.
//   node tools/ref/video.cjs frames <video> <t1,t2,...> <out.png> [--cols=2] [--width=640] [--crop=w:h:x:y]
//       Chosen frames side by side (compare a model, read a label).
//   node tools/ref/video.cjs cut <video> <start> <dur> <ref/gun/gun_stem>
//       A window of the source as <stem>.mkv (H.264 + PCM) and <stem>.wav
//       (mono, 48 kHz, 16-bit) for the sound tools.
//
// A clip cut by `cut` starts at 0: pass --at=<its start> to `sheet` so the
// stamps show the source video's time.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const [cmd, ...rest] = process.argv.slice(2);
const opt = {}, args = [];
for (const a of rest) { const m = /^--(\w+)=(.*)$/.exec(a); if (m) opt[m[1]] = m[2]; else args.push(a); }

// "1:01:24" / "61:24" / "3684.5" -> seconds.
const sec = s => String(s).split(':').reduce((t, v) => t * 60 + parseFloat(v), 0);
const hms = t => {
    const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t - Math.floor(t / 60) * 60;
    const ss = (s < 10 ? '0' : '') + (Number.isInteger(s) ? s : s.toFixed(1));
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + ss;
};
const ff = a => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: ['ignore', 'ignore', 'inherit'] });
// drawtext's own escaping: the colon separates options. A font file by path
// (on Windows ffmpeg has no fontconfig setup and warns on every frame).
const FONT = ['C:/Windows/Fonts/arial.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find(f => fs.existsSync(f));
const esc = t => t.replace(/:/g, '\\:');
const stamp = (text, size, x = 'w-tw-6', y = 6) =>
    `drawtext=${FONT ? `fontfile='${esc(FONT)}':` : ''}text='${esc(text)}':x=${x}:y=${y}:fontcolor=yellow:fontsize=${size}:box=1:boxcolor=black@0.5`;

// Grab one frame per time (filtered), then tile them in time order.
function tiles(video, times, out, { crop, width, cols, size = 18, at = 0 }) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trigger-ref-'));
    try {
        times.forEach((t, i) => {
            const vf = [crop && `crop=${crop}`, width && `scale=${width}:-2`, stamp(hms(t + at), size)].filter(Boolean).join(',');
            ff(['-ss', String(t), '-i', video, '-frames:v', '1', '-vf', vf, path.join(dir, String(i).padStart(4, '0') + '.png')]);
        });
        const c = Math.min(cols, times.length), r = Math.ceil(times.length / c);
        ff(['-framerate', '1', '-i', path.join(dir, '%04d.png'), '-vf', `tile=${c}x${r}`, '-frames:v', '1', out]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    console.log(`${out}: ${times.length} frames`);
}
const range = (a, b, step) => { const t = []; for (let x = a; x <= b + 1e-6; x += step) t.push(+x.toFixed(3)); return t; };

if (cmd === 'labels') {
    const [video, from, to, out] = args;
    tiles(video, range(sec(from), sec(to), +(opt.step || 15)), out, { crop: opt.crop || '240:44:0:4', cols: +(opt.cols || 6), size: 16 });
} else if (cmd === 'sheet') {
    const [video, from, dur, out] = args, f = sec(from);
    tiles(video, range(f, f + sec(dur), 1 / +(opt.fps || 1)), out,
        { crop: opt.crop, width: +(opt.width || 320), cols: +(opt.cols || 8), at: sec(opt.at || 0) });
} else if (cmd === 'frames') {
    const [video, list, out] = args;
    tiles(video, list.split(',').map(sec), out, { crop: opt.crop, width: +(opt.width || 640), cols: +(opt.cols || 2), size: 22, at: sec(opt.at || 0) });
} else if (cmd === 'cut') {
    const [video, start, dur, stem] = args;
    fs.mkdirSync(path.dirname(stem), { recursive: true });
    ff(['-ss', String(sec(start)), '-t', String(sec(dur)), '-i', video, '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-c:a', 'pcm_s16le', stem + '.mkv']);
    ff(['-i', stem + '.mkv', '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', stem + '.wav']);
    console.log(`${stem}.mkv, ${stem}.wav`);
} else {
    console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).join('\n'));
    process.exit(cmd ? 1 : 0);
}
