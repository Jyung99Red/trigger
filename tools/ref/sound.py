# Reference sound analysis (numpy + scipy). Run with python -I.
#
#   python -I tools/ref/sound.py onsets <file.wav> <t0> <t1> [threshold dB=6]
#       Each click or knock in a window: time, level, and its level in four
#       bands (lows, mids, 2-6 kHz, air). Times of a reload's sounds come from here.
#   python -I tools/ref/sound.py envelope <file.wav> <t0> <t1>
#       Level every 20 ms after the loudest onset in the window, in dB under its
#       peak: shows echoes and what overlaps a shot.
#   python -I tools/ref/sound.py profile <file.wav> <o1,o2,...>
#       Octave bands x time windows after the given onsets (averaged), and the peak.
#   python -I tools/ref/sound.py compare <ref.wav> <o1,...> <synth.wav> <o1,...>
#       The reference's profile and the synth's difference from it.
#   python -I tools/ref/sound.py relative <refA.wav> <oA,...> <refB.wav> <oB,...> <synthA.wav> <synthB.wav> [synth onsets=0]
#       (synthA - synthB) against (refA - refB): matches a new gun against one
#       already done (the AKM) through the clip's compression and room.
#   python -I tools/ref/sound.py shot <synthA> <synthB> <refA.wav> <oA,...> <refB.wav> <oB,...>
#       `relative` for two synth shots, each over the three takes the game plays
#       (rendered into ref/out/ by render.cjs).
import sys, os, subprocess
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
CENT = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
WIN = [(0, 0.005), (0.005, 0.015), (0.015, 0.04), (0.04, 0.1), (0.1, 0.25), (0.25, 0.6), (0.6, 1.5)]


def load(f):
    sr, x = wavfile.read(f)
    x = x.astype(np.float64) / (32768 if x.dtype == np.int16 else 1)
    return sr, (x.mean(axis=1) if x.ndim > 1 else x)


def times(s):
    return [float(v) for v in s.split(',')]


def onsets(f, t0, t1, thr=6.0):
    sr, x = load(f)
    seg = x[int(t0 * sr):int(t1 * sr)]
    bands = {'lo<250': butter(4, 250, 'low', fs=sr, output='sos'), 'mid250-2k': butter(4, [250, 2000], 'band', fs=sr, output='sos'),
             'hi2k-6k': butter(4, [2000, 6000], 'band', fs=sr, output='sos'), 'air>6k': butter(4, 6000, 'high', fs=sr, output='sos')}
    hop = int(sr * 0.005)

    def env(y):
        n = len(y) // hop
        return 20 * np.log10(np.sqrt(np.mean(y[:n * hop].reshape(n, hop) ** 2, axis=1)) + 1e-9)
    E = env(seg)
    B = {k: env(sosfilt(s, seg)) for k, s in bands.items()}
    print(f"{'t':>7} {'all':>6} " + ' '.join(f'{k:>9}' for k in B))
    last = -99
    for i in range(4, len(E)):
        # A rise of more than thr dB over the last 20 ms, broadband or in 2-6 kHz.
        rise = max(E[i] - E[i - 4:i].min(), B['hi2k-6k'][i] - B['hi2k-6k'][i - 4:i].min())
        if rise > thr and E[i] > -55 and i - last > 6:
            j = i + int(np.argmax(E[i:i + 4]))
            last = i
            print(f"{t0 + i * 0.005:7.3f} {E[j]:6.1f} " + ' '.join(f'{B[k][i:i + 4].max():9.1f}' for k in B))


def envelope(f, t0, t1):
    sr, x = load(f)
    seg = x[int(t0 * sr):int(t1 * sr)]
    pk = np.abs(seg).max()
    o = int(np.argmax(np.abs(seg) > pk * 0.3))
    print(f"onset {t0 + o / sr:.3f} s, peak {20 * np.log10(pk):.1f} dBFS; dB under the peak every 20 ms:")
    y, W = seg[o:], int(0.02 * sr)
    cells = [f"{i / sr * 1000:4.0f}:{20 * np.log10(np.sqrt(np.mean(y[i:i + W] ** 2)) + 1e-9) - 20 * np.log10(pk):5.0f}"
             for i in range(0, min(len(y), int(1.2 * sr)), W)]
    for k in range(0, len(cells), 10):
        print('  '.join(cells[k:k + 10]))


def profile(f, ons, pre=0.0):
    sr, x = load(f)
    x = np.concatenate([np.zeros(int(0.1 * sr)), x, np.zeros(int(1.7 * sr))])
    acc, pk = np.zeros((len(WIN), len(CENT))), 0
    for o in ons:
        o += 0.1
        # Refine: the first sample within +-25 ms above a fifth of the local peak.
        w0 = int((o - 0.025) * sr)
        w = np.abs(x[w0:w0 + int(0.05 * sr)])
        o = (w0 + int(np.argmax(w > w.max() * 0.2))) / sr
        seg = x[int((o - pre) * sr):int((o - pre) * sr) + int(1.6 * sr)]
        pk += 20 * np.log10(np.abs(seg[:int(0.05 * sr)]).max() + 1e-9)
        pad = int(0.05 * sr)
        for j, c in enumerate(CENT):
            lo, hi = c / 1.414, min(c * 1.414, sr * 0.49)
            y = sosfilt(butter(4, [lo, hi], 'band', fs=sr, output='sos'), np.concatenate([np.zeros(pad), seg]))[pad:]
            for i, (a, b) in enumerate(WIN):
                acc[i, j] += np.mean(y[int(a * sr):int(b * sr)] ** 2)
    acc /= len(ons)
    return 10 * np.log10(acc + 1e-12), pk / len(ons)


def table(rows, fmt, extra=None, efmt=None):
    head = 'window(ms)  ' + ' '.join(f'{c:>6}' for c in CENT)
    print(head)
    for i, (a, b) in enumerate(WIN):
        line = f"{int(a * 1000):4}-{int(b * 1000):<5}  " + ' '.join(format(v, fmt) for v in rows[i])
        if extra is not None:
            line += '  |' + ' '.join(format(v, efmt) for v in extra[i])
        print(line)


def relative(ra, oa, rb, ob, sa, sb, so):
    RA, pa = profile(ra, oa)
    RB, pb = profile(rb, ob)
    SA, qa = profile(sa, so)
    SB, qb = profile(sb, so)
    D = RA - RB
    print(f"peak difference: reference {pa - pb:+.1f}, synth {qa - qb:+.1f}  (columns: reference A-B | synth error)")
    table(D, '+6.1f', (SA - SB) - D, '+6.1f')


if __name__ == '__main__':
    cmd, a = (sys.argv[1] if len(sys.argv) > 1 else ''), sys.argv[2:]
    if cmd == 'onsets':
        onsets(a[0], float(a[1]), float(a[2]), float(a[3]) if len(a) > 3 else 6.0)
    elif cmd == 'envelope':
        envelope(a[0], float(a[1]), float(a[2]))
    elif cmd == 'profile':
        P, pk = profile(a[0], times(a[1]))
        print(f"peak {pk:.1f} dBFS")
        table(P, '6.1f')
    elif cmd == 'compare':
        A, pa = profile(a[0], times(a[1]))
        B, pb = profile(a[2], times(a[3]))
        print(f"peak: reference {pa:.1f}, synth {pb:.1f}  (columns: reference | synth - reference)")
        table(A, '6.1f', B - A, '+6.1f')
    elif cmd == 'relative':
        relative(a[0], times(a[1]), a[2], times(a[3]), a[4], a[5], times(a[6]) if len(a) > 6 else [0.0])
    elif cmd == 'shot':
        out = os.path.join(ROOT, 'ref', 'out')
        os.makedirs(out, exist_ok=True)
        render = os.path.join(ROOT, 'tools', 'ref', 'render.cjs')
        for name, f in ((a[0], 'A.wav'), (a[1], 'B.wav')):
            subprocess.run(['node', render, 'seq', os.path.join(out, f), f'{name}@0.2', f'{name}@4.2', f'{name}@8.2'], check=True, stdout=subprocess.DEVNULL)
        relative(a[2], times(a[3]), a[4], times(a[5]), os.path.join(out, 'A.wav'), os.path.join(out, 'B.wav'), [0.2, 4.2, 8.2])
    else:
        print(''.join(l[2:] for l in open(__file__, encoding='utf-8') if l.startswith('#')))
        sys.exit(1 if cmd else 0)
