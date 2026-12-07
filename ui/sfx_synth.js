// Procedural sound as sample arrays: pure maths, no WebAudio, so Node can
// render it too (tests, and A/B previews against the reference clips). Sfx
// turns each sound into a few AudioBuffers once and plays copies of them.
//
// A sound is a recipe: layers placed in time (seconds from its start),
//   noise   filtered noise { at, type: lowpass | highpass | bandpass, f, q,
//           attack, decay, gain, order (filter passes) }
//   modes   struck metal, damped sines { at, modes: [[freq, decay, gain]],
//           attack, spread (each mode's pitch per take, a fraction),
//           pitch (the whole layer's per take) }
//   thump   a falling sine { at, f0, f1, sweep, decay, gain }
//   whiz    something flying past: noise through a band { q } whose
//           centre falls from f0 to f1 round `pass` s (over about `width`
//           s, the Doppler shift), loudest then and fading either side as
//           1 / (1 + (t - pass)^2 / width^2), with a sine whistle at `tone`
//           x the centre (its own `toneGain`); `dur` s long, `gain`
// then optional drive (soft saturation keeping the peak, or setting it to
// norm so every take is as loud: drive 2-3 adds bite; crest sets the
// drive from the first 50 ms's RMS instead of the peak), early echoes (band-limited copies: [delay, gain, centre Hz]) and a
// reverb tail { rt60, damp (cutoff in the loop), mix, hp (send high-pass) }. Decays are time constants
// (seconds to fall to 1/e); gains are linear. Each render takes a seed, so
// variants differ a little (pitch, timing, noise) and repeat exactly.
const SfxSynth = (() => {
    // The M4A1 (5.56 mm). m4a1Shot (in the game) is outdoors: a hard crack
    // and a broadband blast with no resonant knock (that read as wood), a
    // low boom, driven for bite, and a small outdoor tail. m4a1ShotHall is
    // the reference clip's indoor range: these layers, modelled on the clip's
    // direct sound (its first ~40 ms), in the clip's room.
    const M4A1_OUT_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 1500, q: 0.7, attack: 0.0002, decay: 0.0025, gain: 1.0 },
        { k: 'noise', at: 0, type: 'bandpass', f: 3500, q: 0.4, attack: 0.0005, decay: 0.014, gain: 2.4 },
        { k: 'noise', at: 0.001, type: 'highpass', f: 5000, q: 0.7, attack: 0.001, decay: 0.02, gain: 0.15 },
        { k: 'noise', at: 0.001, type: 'bandpass', f: 650, q: 0.35, attack: 0.001, decay: 0.016, gain: 2.6 },
        { k: 'noise', at: 0.001, type: 'bandpass', f: 280, q: 0.35, attack: 0.0015, decay: 0.018, gain: 6 },
        { k: 'noise', at: 0.001, type: 'lowpass', f: 1200, q: 0.7, attack: 0.001, decay: 0.02, gain: 1.8 },
        { k: 'thump', at: 0.004, f0: 105, f1: 45, sweep: 0.03, decay: 0.045, gain: 0.45 },
        { k: 'noise', at: 0.006, type: 'lowpass', f: 160, q: 0.7, attack: 0.01, decay: 0.04, gain: 2.2, order: 2 }
    ];
    const M4A1_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0005, decay: 0.002, gain: 0.12 },
        { k: 'noise', at: 0.003, type: 'bandpass', f: 5500, q: 0.7, attack: 0.005, decay: 0.013, gain: 1.6 },
        { k: 'noise', at: 0.002, type: 'bandpass', f: 2500, q: 0.6, attack: 0.004, decay: 0.012, gain: 1.4 },
        { k: 'noise', at: 0.003, type: 'bandpass', f: 1000, q: 0.6, attack: 0.008, decay: 0.016, gain: 2.4 },
        { k: 'noise', at: 0.006, type: 'bandpass', f: 320, q: 0.6, attack: 0.016, decay: 0.02, gain: 11 },
        { k: 'thump', at: 0.018, f0: 110, f1: 45, sweep: 0.03, decay: 0.035, gain: 1.0 },
        { k: 'noise', at: 0.018, type: 'lowpass', f: 150, q: 0.7, attack: 0.015, decay: 0.03, gain: 5.6, order: 2 }
    ];
    // The AKM (7.62 mm), from the same range: heavier than the M4A1, with a
    // low boom that holds for ~150 ms and more low mids. akmShot (in the
    // game) is outdoors as for the M4A1; akmShotHall is the clip's room.
    const AKM_OUT_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 1500, q: 0.7, attack: 0.0002, decay: 0.0025, gain: 1.0 },
        { k: 'noise', at: 0, type: 'bandpass', f: 3200, q: 0.4, attack: 0.0005, decay: 0.014, gain: 3.2 },
        { k: 'noise', at: 0.001, type: 'highpass', f: 5000, q: 0.7, attack: 0.001, decay: 0.02, gain: 0.2 },
        { k: 'noise', at: 0.001, type: 'bandpass', f: 650, q: 0.35, attack: 0.001, decay: 0.02, gain: 5.0 },
        { k: 'noise', at: 0.001, type: 'bandpass', f: 260, q: 0.35, attack: 0.0015, decay: 0.022, gain: 6.5 },
        { k: 'noise', at: 0.001, type: 'lowpass', f: 1200, q: 0.7, attack: 0.001, decay: 0.022, gain: 1.8 },
        { k: 'thump', at: 0.006, f0: 95, f1: 42, sweep: 0.04, decay: 0.09, gain: 0.42 },
        { k: 'noise', at: 0.006, type: 'lowpass', f: 150, q: 0.7, attack: 0.015, decay: 0.08, gain: 1.8, order: 2 }
    ];
    const AKM_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0005, decay: 0.002, gain: 0.2 },
        { k: 'noise', at: 0.003, type: 'bandpass', f: 5500, q: 0.7, attack: 0.005, decay: 0.013, gain: 2.4 },
        { k: 'noise', at: 0.002, type: 'bandpass', f: 2500, q: 0.6, attack: 0.004, decay: 0.012, gain: 2.2 },
        { k: 'noise', at: 0.001, type: 'bandpass', f: 1000, q: 0.6, attack: 0.004, decay: 0.02, gain: 7 },
        { k: 'noise', at: 0.003, type: 'bandpass', f: 320, q: 0.6, attack: 0.008, decay: 0.04, gain: 9 },
        { k: 'thump', at: 0.016, f0: 100, f1: 55, sweep: 0.04, decay: 0.1, gain: 1.4 },
        { k: 'noise', at: 0.016, type: 'lowpass', f: 140, q: 0.7, attack: 0.02, decay: 0.07, gain: 6, order: 2 }
    ];
    // The G17 (9 mm pistol), from the long showcase clip (the same range as
    // the AKM): against the AKM's, a short, tight low punch in the first
    // 15 ms and less boom after 40 ms, the mids about as loud. Outdoors as
    // for the rifles.
    const G17_OUT_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 1800, q: 0.7, attack: 0.0002, decay: 0.002, gain: 1.0 },
        { k: 'noise', at: 0, type: 'bandpass', f: 3200, q: 0.45, attack: 0.0004, decay: 0.012, gain: 3.0 },
        { k: 'noise', at: 0.001, type: 'highpass', f: 5000, q: 0.7, attack: 0.001, decay: 0.01, gain: 0.2 },
        { k: 'noise', at: 0.0005, type: 'bandpass', f: 1000, q: 0.4, attack: 0.0008, decay: 0.03, gain: 5 },
        { k: 'noise', at: 0.001, type: 'bandpass', f: 250, q: 1.2, attack: 0.004, decay: 0.012, gain: 14 },
        { k: 'noise', at: 0.001, type: 'lowpass', f: 1200, q: 0.7, attack: 0.001, decay: 0.018, gain: 1.6 },
        { k: 'noise', at: 0.004, type: 'bandpass', f: 1800, q: 0.5, attack: 0.01, decay: 0.045, gain: 2.6 },
        { k: 'thump', at: 0.002, f0: 90, f1: 42, sweep: 0.03, decay: 0.09, gain: 0.45 },
        { k: 'noise', at: 0.006, type: 'lowpass', f: 120, q: 0.7, attack: 0.012, decay: 0.08, gain: 1.4, order: 2 }
    ];
    // The MP5 (9 mm), from the same clip: against the AKM's, a punch at
    // 125-250 Hz in the first 15 ms with little below it, then brighter
    // (2-16 kHz) from 15 to 40 ms: the roller bolt's clack over the blast.
    const MP5_OUT_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 2000, q: 0.7, attack: 0.0002, decay: 0.0018, gain: 1.0 },
        { k: 'noise', at: 0, type: 'bandpass', f: 3800, q: 0.45, attack: 0.0004, decay: 0.012, gain: 2.8 },
        { k: 'noise', at: 0.001, type: 'highpass', f: 6000, q: 0.7, attack: 0.001, decay: 0.02, gain: 1.8 },
        { k: 'noise', at: 0.0005, type: 'bandpass', f: 800, q: 0.4, attack: 0.0008, decay: 0.03, gain: 3.0 },
        { k: 'noise', at: 0.012, type: 'bandpass', f: 2500, q: 0.5, attack: 0.004, decay: 0.02, gain: 3.5 },
        { k: 'noise', at: 0.01, type: 'bandpass', f: 1500, q: 0.5, attack: 0.01, decay: 0.05, gain: 2.0 },
        { k: 'noise', at: 0.0005, type: 'bandpass', f: 190, q: 1.4, attack: 0.003, decay: 0.01, gain: 16 },
        { k: 'noise', at: 0.001, type: 'lowpass', f: 1200, q: 0.7, attack: 0.001, decay: 0.014, gain: 1.4 },
        { k: 'thump', at: 0.003, f0: 200, f1: 110, sweep: 0.02, decay: 0.02, gain: 0.6 },
        { k: 'noise', at: 0.01, type: 'lowpass', f: 100, q: 0.7, attack: 0.02, decay: 0.1, gain: 0.9, order: 2 },
        // The bolt group slamming back and home.
        { k: 'noise', at: 0.018, type: 'bandpass', f: 4500, q: 0.7, attack: 0.0003, decay: 0.006, gain: 2.0 },
        { k: 'modes', at: 0.018, modes: [[3200, 0.004, 0.06], [5200, 0.003, 0.06]] }
    ];
    // Suppressed (no reference clip yet): the can takes the crack and most
    // of the blast, leaving a dull pop round 300-700 Hz with a little gas
    // hiss, so the action's own clack stands out: the G17's slide going
    // back and slamming home, the MP5's bolt group. Rendered about 10 dB
    // under the open shot.
    const G17_SUPP_LAYERS = [
        { k: 'noise', at: 0, type: 'bandpass', f: 520, q: 0.6, attack: 0.0008, decay: 0.011, gain: 3.2 },
        { k: 'noise', at: 0, type: 'lowpass', f: 1400, q: 0.7, attack: 0.0006, decay: 0.006, gain: 1.4 },
        { k: 'noise', at: 0.0005, type: 'bandpass', f: 2600, q: 0.6, attack: 0.001, decay: 0.005, gain: 0.5 },
        { k: 'thump', at: 0.001, f0: 115, f1: 55, sweep: 0.02, decay: 0.035, gain: 0.25 },
        { k: 'noise', at: 0.009, type: 'bandpass', f: 4200, q: 0.8, attack: 0.0003, decay: 0.004, gain: 0.9 },
        { k: 'modes', at: 0.009, modes: [[2900, 0.006, 0.05], [4700, 0.004, 0.04]] },
        { k: 'noise', at: 0.024, type: 'bandpass', f: 3200, q: 0.8, attack: 0.0003, decay: 0.004, gain: 0.7 },
        { k: 'modes', at: 0.024, modes: [[2300, 0.007, 0.045], [3900, 0.004, 0.03]] }
    ];
    const MP5_SUPP_LAYERS = [
        { k: 'noise', at: 0, type: 'bandpass', f: 420, q: 0.6, attack: 0.0008, decay: 0.013, gain: 3.2 },
        { k: 'noise', at: 0, type: 'lowpass', f: 1200, q: 0.7, attack: 0.0006, decay: 0.007, gain: 1.3 },
        { k: 'noise', at: 0.0005, type: 'bandpass', f: 2200, q: 0.6, attack: 0.001, decay: 0.006, gain: 0.5 },
        { k: 'thump', at: 0.001, f0: 105, f1: 50, sweep: 0.02, decay: 0.04, gain: 0.25 },
        { k: 'noise', at: 0.016, type: 'bandpass', f: 4500, q: 0.7, attack: 0.0003, decay: 0.006, gain: 1.4 },
        { k: 'modes', at: 0.016, modes: [[3200, 0.005, 0.06], [5200, 0.003, 0.05]] },
        { k: 'noise', at: 0.04, type: 'bandpass', f: 3000, q: 0.8, attack: 0.0003, decay: 0.005, gain: 0.8 },
        { k: 'modes', at: 0.04, modes: [[2500, 0.006, 0.04]] }
    ];
    // Suppressed rifles (no reference clip either): the bullet is still
    // supersonic, so a short sharp crack stays over the can's dull pop;
    // then the action, louder than the shot now: the M4A1's carrier
    // running back onto the buffer (a faint twang of its spring) and home,
    // the AKM's heavier carrier slamming back and home, the pop lower and
    // longer. Rendered about 10 dB under the open shot.
    const M4A1_SUPP_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0001, decay: 0.0011, gain: 1.1 },
        { k: 'noise', at: 0.0004, type: 'bandpass', f: 480, q: 0.6, attack: 0.0008, decay: 0.013, gain: 3.4 },
        { k: 'noise', at: 0.0004, type: 'lowpass', f: 1300, q: 0.7, attack: 0.0006, decay: 0.007, gain: 1.4 },
        { k: 'thump', at: 0.001, f0: 110, f1: 50, sweep: 0.02, decay: 0.04, gain: 0.3 },
        { k: 'noise', at: 0.003, type: 'bandpass', f: 3000, q: 0.5, attack: 0.003, decay: 0.018, gain: 0.5 },
        { k: 'noise', at: 0.014, type: 'bandpass', f: 4200, q: 0.7, attack: 0.0003, decay: 0.005, gain: 1.2 },
        { k: 'modes', at: 0.014, modes: [[2800, 0.005, 0.05], [4600, 0.003, 0.04], [950, 0.05, 0.012]] },
        { k: 'noise', at: 0.046, type: 'bandpass', f: 3200, q: 0.8, attack: 0.0003, decay: 0.005, gain: 0.9 },
        { k: 'modes', at: 0.046, modes: [[2300, 0.006, 0.045], [3700, 0.004, 0.03]] }
    ];
    const AKM_SUPP_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 2200, q: 0.7, attack: 0.0001, decay: 0.0013, gain: 1.2 },
        { k: 'noise', at: 0.0004, type: 'bandpass', f: 400, q: 0.6, attack: 0.0008, decay: 0.017, gain: 3.6 },
        { k: 'noise', at: 0.0004, type: 'lowpass', f: 1100, q: 0.7, attack: 0.0006, decay: 0.008, gain: 1.5 },
        { k: 'thump', at: 0.001, f0: 100, f1: 45, sweep: 0.025, decay: 0.05, gain: 0.35 },
        { k: 'noise', at: 0.016, type: 'bandpass', f: 3500, q: 0.7, attack: 0.0003, decay: 0.006, gain: 1.4 },
        { k: 'modes', at: 0.016, modes: [[2400, 0.006, 0.06], [3800, 0.004, 0.04]] },
        { k: 'noise', at: 0.052, type: 'bandpass', f: 2800, q: 0.8, attack: 0.0003, decay: 0.006, gain: 1.1 },
        { k: 'modes', at: 0.052, modes: [[1900, 0.007, 0.05], [3100, 0.005, 0.035]] }
    ];
    // The suppressed M700 (no reference either): a bolt gun, so nothing of
    // the action in the shot (the player's bolt comes after). A .308 can
    // takes the blast down far less than a pistol's: the bullet's crack is
    // as sharp as ever and the can's report a loud, hard thwack, so it is
    // still plainly a rifle shot, its echoes off the range brighter but
    // clear (user, 2026-12-06: the first one was far too quiet). Rendered
    // about 4 dB under the open shot, the tail about 8 dB under.
    const M700_SUPP_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 1800, q: 0.7, attack: 0.0001, decay: 0.0022, gain: 2.2 },
        { k: 'noise', at: 0, type: 'bandpass', f: 4200, q: 0.6, attack: 0.0001, decay: 0.003, gain: 1.2 },
        { k: 'noise', at: 0.0002, type: 'bandpass', f: 1200, q: 0.7, attack: 0.0002, decay: 0.004, gain: 1.2 },
        { k: 'noise', at: 0.0005, type: 'bandpass', f: 300, q: 0.6, attack: 0.001, decay: 0.032, gain: 4.5 },
        { k: 'noise', at: 0.0005, type: 'lowpass', f: 1200, q: 0.7, attack: 0.0008, decay: 0.015, gain: 2.2 },
        { k: 'thump', at: 0.001, f0: 90, f1: 40, sweep: 0.03, decay: 0.08, gain: 0.6 },
        { k: 'noise', at: 0.004, type: 'bandpass', f: 2600, q: 0.5, attack: 0.004, decay: 0.03, gain: 0.6 },
        { k: 'modes', at: 0.002, modes: [[1650, 0.03, 0.01], [2950, 0.018, 0.006]] }
    ];
    // A hanging steel plate's ring, modal: the modes of a free circular
    // plate (ratios to its lowest, after Leissa), those not round the centre
    // split in two a little apart (split, a fraction) so they beat and
    // shimmer; the lowest rings `decay` s (to 1/e), higher ones shorter by
    // (f0 / f)^fall; a hard strike's spectrum, rising to `bright` Hz and
    // falling past it, with each mode's share varied.
    const PLATE = [[1, 1], [1.73, 0], [2.33, 1], [3.91, 1], [4.11, 1], [6.3, 1], [6.71, 1], [7.34, 0], [8.93, 1], [10.07, 1],
        [11.4, 1], [11.99, 1], [13.92, 1], [15.42, 1], [16.73, 0], [18.24, 1], [19.2, 1]];
    function plateModes(f0, decay, fall, bright, split) {
        const out = [];
        PLATE.forEach(([r, pair], i) => {
            const f = f0 * r, d = decay * Math.pow(f0 / f, fall), x = f / bright;
            const g = (x < 1 ? Math.sqrt(x) : 1 / x) * (0.55 + 0.45 * ((i * 0.618) % 1));
            if (pair) out.push([f * (1 - split), d, g * 0.62], [f * (1 + split), d * 0.92, g * 0.5]);
            else out.push([f, d, g]);
        });
        return out;
    }
    // A plate 0.25 m across the middle (range targets' `size`); ui/sfx.js
    // plays others faster or slower.
    const STEEL = plateModes(330, 0.42, 0.35, 1700, 0.0016);
    // Outdoors, what a bullet strikes downrange is heard with the range's
    // own faint echoes and a short reverb.
    const IMPACT_ROOM = { echoes: [[0.21, 0.14, 900], [0.48, 0.06, 600]], reverb: { rt60: 0.8, damp: 2200, mix: 0.16, hp: 200 } };

    const SOUNDS = {
        // Hit feedback, heard by the shooter at once and dry (2026-12-07: the
        // user found the old one, a 3.4 kHz tick and pure tones, cheap and
        // too crisp). A padded knock with weight: a faint snap, a low-mid
        // tock near 1.2 kHz, a body punch at 250-350 Hz and a short falling
        // thump, driven to one level for every take.
        hitBody: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.001, gain: 0.22 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2200, q: 1, attack: 0.0003, decay: 0.003, gain: 0.4 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1250, q: 1.1, attack: 0.0003, decay: 0.0045, gain: 1.5 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 330, q: 0.9, attack: 0.0008, decay: 0.016, gain: 2.2 },
                { k: 'thump', at: 0.001, f0: 220, f1: 110, sweep: 0.012, decay: 0.02, gain: 0.3 },
                { k: 'noise', at: 0.002, type: 'lowpass', f: 700, q: 0.7, attack: 0.002, decay: 0.02, gain: 0.35, order: 2 }
            ],
            drive: 1.8, norm: 0.75
        },
        // A head: a heavier thud than the body's, one blow (2026-12-07: the
        // user found the dull ring this had, as off a helmet, sounded like
        // iron). A hard front, a lower knock near 900 Hz, a deep punch round
        // 240 Hz and a falling thump held longer.
        hitHead: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0012, gain: 0.26 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1900, q: 1, attack: 0.0003, decay: 0.003, gain: 0.4 },
                { k: 'noise', at: 0, type: 'bandpass', f: 900, q: 1, attack: 0.0003, decay: 0.007, gain: 2.9 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 240, q: 0.9, attack: 0.0008, decay: 0.022, gain: 2.2 },
                { k: 'thump', at: 0.001, f0: 170, f1: 70, sweep: 0.016, decay: 0.036, gain: 0.33 },
                { k: 'noise', at: 0.002, type: 'lowpass', f: 500, q: 0.7, attack: 0.002, decay: 0.022, gain: 0.25, order: 2 }
            ],
            drive: 1.7, norm: 0.85
        },
        // A kill: heavier and lower, with a second, softer knock after it.
        hitKill: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0012, gain: 0.28 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2000, q: 1, attack: 0.0003, decay: 0.004, gain: 0.45 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1000, q: 1, attack: 0.0003, decay: 0.007, gain: 2.8 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 320, q: 1, attack: 0.001, decay: 0.022, gain: 2.2 },
                { k: 'thump', at: 0.001, f0: 200, f1: 80, sweep: 0.02, decay: 0.045, gain: 0.25 },
                { k: 'noise', at: 0.003, type: 'lowpass', f: 450, q: 0.7, attack: 0.004, decay: 0.04, gain: 0.3, order: 2 },
                { k: 'noise', at: 0.058, type: 'bandpass', f: 800, q: 1, attack: 0.0005, decay: 0.006, gain: 0.8 },
                { k: 'noise', at: 0.058, type: 'bandpass', f: 1900, q: 1, attack: 0.0003, decay: 0.003, gain: 0.25 },
                { k: 'thump', at: 0.058, f0: 150, f1: 75, sweep: 0.018, decay: 0.03, gain: 0.25 }
            ],
            drive: 2, norm: 1.05
        },

        // A bullet passing close by the player (the user's, 2026-12-07: a
        // "xiu", not a crack): a hiss falling from the high mids as it goes
        // by, a fainter whistle over it, and a breathier low band under it.
        whiz: {
            layers: [
                { k: 'whiz', at: 0, f0: 4800, f1: 1300, pass: 0.075, width: 0.03, q: 2.4, dur: 0.24, gain: 1, tone: 0.5, toneGain: 0.05 },
                { k: 'whiz', at: 0.004, f0: 1500, f1: 480, pass: 0.08, width: 0.04, q: 1.3, dur: 0.26, gain: 0.55 }
            ],
            drive: 1.4, norm: 0.7
        },

        // A bullet striking things downrange (ui/sfx.js plays them late by
        // the distance, quieter and duller farther off). steelRing: a hard
        // strike (lead splashing on armour plate), the plate's mass knocked
        // (a low thunk), its ring (STEEL), then the plate rattling on its
        // hook as it swings away and back.
        steelRing: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0001, decay: 0.0009, gain: 0.9 },
                { k: 'noise', at: 0, type: 'bandpass', f: 5000, q: 0.8, attack: 0.0002, decay: 0.003, gain: 0.45 },
                { k: 'noise', at: 0.0003, type: 'bandpass', f: 1800, q: 0.7, attack: 0.0003, decay: 0.004, gain: 0.6 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 260, q: 0.8, attack: 0.001, decay: 0.012, gain: 1.1 },
                { k: 'thump', at: 0.001, f0: 150, f1: 70, sweep: 0.015, decay: 0.03, gain: 0.3 },
                { k: 'modes', at: 0.0003, attack: 0.0002, spread: 0.003, pitch: 0.03, modes: STEEL },
                { k: 'noise', at: 0.12, type: 'bandpass', f: 2600, q: 1.5, attack: 0.0003, decay: 0.003, gain: 0.05 },
                { k: 'modes', at: 0.12, modes: [[2100, 0.012, 0.02], [3400, 0.007, 0.012]] },
                { k: 'noise', at: 0.31, type: 'bandpass', f: 2900, q: 1.5, attack: 0.0003, decay: 0.002, gain: 0.025 }
            ],
            ceil: 1.3,
            echoes: [[0.21, 0.3, 1600]],
            reverb: { rt60: 0.7, damp: 3000, mix: 0.25, hp: 300 }
        },
        // A soldier: a cloth snap and a meaty slap.
        impactFlesh: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.2 },
                { k: 'noise', at: 0, type: 'bandpass', f: 700, q: 0.8, attack: 0.0005, decay: 0.009, gain: 1.0 },
                { k: 'noise', at: 0.001, type: 'bandpass', f: 220, q: 0.8, attack: 0.001, decay: 0.025, gain: 1.6 },
                { k: 'thump', at: 0.001, f0: 130, f1: 60, sweep: 0.02, decay: 0.04, gain: 0.35 }
            ],
            drive: 1.5, norm: 0.7, ...IMPACT_ROOM
        },
        // A training dummy: a padded thup with a hollow knock in it.
        impactDummy: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0012, gain: 0.3 },
                { k: 'noise', at: 0, type: 'bandpass', f: 900, q: 0.9, attack: 0.0004, decay: 0.008, gain: 0.9 },
                { k: 'modes', at: 0.0005, spread: 0.05, modes: [[310, 0.02, 0.12], [540, 0.012, 0.07]] },
                { k: 'noise', at: 0.001, type: 'lowpass', f: 600, q: 0.7, attack: 0.002, decay: 0.022, gain: 1.0, order: 2 }
            ],
            drive: 1.4, norm: 0.6, ...IMPACT_ROOM
        },
        // A pop-up's board: a papery slap and the board's short boom.
        impactBoard: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0012, gain: 0.4 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1600, q: 0.8, attack: 0.0003, decay: 0.006, gain: 0.9 },
                { k: 'modes', at: 0.0005, spread: 0.05, modes: [[420, 0.018, 0.12], [1050, 0.01, 0.06]] },
                { k: 'noise', at: 0.001, type: 'lowpass', f: 700, q: 0.7, attack: 0.002, decay: 0.016, gain: 0.7, order: 2 }
            ],
            drive: 1.4, norm: 0.6, ...IMPACT_ROOM
        },
        // Wood: a crack, the planks' hollow knock, splinters after.
        impactWood: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.5 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1800, q: 0.9, attack: 0.0003, decay: 0.005, gain: 0.9 },
                { k: 'modes', at: 0.0005, spread: 0.04, modes: [[260, 0.028, 0.14], [610, 0.018, 0.1], [1150, 0.01, 0.06]] },
                { k: 'noise', at: 0.001, type: 'bandpass', f: 450, q: 0.8, attack: 0.001, decay: 0.014, gain: 1.1 },
                { k: 'noise', at: 0.012, type: 'bandpass', f: 3500, q: 1.2, attack: 0.0005, decay: 0.004, gain: 0.15 },
                { k: 'noise', at: 0.03, type: 'bandpass', f: 2600, q: 1.2, attack: 0.0005, decay: 0.003, gain: 0.08 }
            ],
            drive: 1.5, norm: 0.7, ...IMPACT_ROOM
        },
        // Concrete: a hard crack, a dull knock, grit pattering down.
        impactConcrete: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2000, q: 0.7, attack: 0.0001, decay: 0.0012, gain: 0.9 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3200, q: 0.8, attack: 0.0002, decay: 0.005, gain: 0.8 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 900, q: 0.8, attack: 0.0005, decay: 0.008, gain: 0.9 },
                { k: 'noise', at: 0.001, type: 'lowpass', f: 300, q: 0.7, attack: 0.002, decay: 0.015, gain: 0.7, order: 2 },
                { k: 'noise', at: 0.01, type: 'highpass', f: 3500, q: 0.7, attack: 0.01, decay: 0.05, gain: 0.04 },
                { k: 'noise', at: 0.018, type: 'bandpass', f: 4500, q: 1.5, attack: 0.0003, decay: 0.002, gain: 0.12 },
                { k: 'noise', at: 0.04, type: 'bandpass', f: 3800, q: 1.5, attack: 0.0003, decay: 0.0018, gain: 0.08 },
                { k: 'noise', at: 0.065, type: 'bandpass', f: 5200, q: 1.5, attack: 0.0003, decay: 0.0015, gain: 0.07 }
            ],
            drive: 1.6, norm: 0.7, ...IMPACT_ROOM
        },
        // Dirt and the berm: a thud and a spray of sand.
        impactDirt: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 1600, q: 0.7, attack: 0.0005, decay: 0.004, gain: 0.6 },
                { k: 'noise', at: 0, type: 'lowpass', f: 380, q: 0.7, attack: 0.002, decay: 0.025, gain: 1.4, order: 2 },
                { k: 'thump', at: 0.001, f0: 110, f1: 55, sweep: 0.02, decay: 0.03, gain: 0.25 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 2800, q: 0.6, attack: 0.008, decay: 0.035, gain: 0.25 }
            ],
            drive: 1.3, norm: 0.55, ...IMPACT_ROOM
        },
        // Sheet steel (a car, a truck): a hard clank and the panel's short ring.
        impactMetal: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0001, decay: 0.001, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2200, q: 1, attack: 0.0002, decay: 0.004, gain: 0.8 },
                { k: 'modes', at: 0.0003, spread: 0.06, modes: [[640, 0.05, 0.16], [1270, 0.04, 0.12], [2150, 0.03, 0.09], [3480, 0.02, 0.05]] },
                { k: 'noise', at: 0.001, type: 'lowpass', f: 350, q: 0.7, attack: 0.002, decay: 0.014, gain: 0.5, order: 2 }
            ],
            drive: 1.5, norm: 0.7, ...IMPACT_ROOM
        },
        // Another's bullet striking close by (ui/sfx.js snap), over the
        // surface's own sound: a sharp "pa", a bright crack with a little
        // body, slapping back off what is near.
        impactSnap: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0001, decay: 0.0012, gain: 1.2 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4200, q: 0.9, attack: 0.0001, decay: 0.0035, gain: 0.9 },
                { k: 'noise', at: 0.0003, type: 'bandpass', f: 1500, q: 0.8, attack: 0.0003, decay: 0.005, gain: 0.8 },
                { k: 'noise', at: 0.0008, type: 'lowpass', f: 450, q: 0.7, attack: 0.001, decay: 0.01, gain: 0.45, order: 2 }
            ],
            drive: 1.9, norm: 0.85,
            echoes: [[0.03, 0.22, 2400], [0.075, 0.1, 1600]],
            reverb: { rt60: 0.5, damp: 3000, mix: 0.12, hp: 300 }
        },
        // The indoor range's acoustic ceiling and baffles: a soft, dead thud.
        impactSoft: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 1100, q: 0.7, attack: 0.0006, decay: 0.004, gain: 0.5 },
                { k: 'noise', at: 0, type: 'lowpass', f: 450, q: 0.7, attack: 0.002, decay: 0.018, gain: 1.2, order: 2 }
            ],
            drive: 1.2, norm: 0.45, ...IMPACT_ROOM
        },

        // Outdoors like the rifles: two faint far echoes and a short tail.
        g17Shot: {
            layers: G17_OUT_LAYERS, drive: 2.2, norm: 3,
            echoes: [[0.21, 0.22, 900], [0.48, 0.11, 600]],
            reverb: { rt60: 1.2, damp: 1200, mix: 0.38, hp: 150 },
            gain: 0.66
        },
        mp5Shot: {
            layers: MP5_OUT_LAYERS, drive: 2.2, norm: 3,
            echoes: [[0.21, 0.22, 900], [0.48, 0.11, 600]],
            reverb: { rt60: 1.2, damp: 1200, mix: 0.36, hp: 200 },
            gain: 0.63
        },
        // Suppressed: the same outdoor tail, fainter and shorter.
        g17ShotSupp: {
            layers: G17_SUPP_LAYERS, drive: 1.4, norm: 0.95,
            echoes: [[0.21, 0.08, 800]],
            reverb: { rt60: 0.7, damp: 1500, mix: 0.22, hp: 200 },
            gain: 0.66
        },
        mp5ShotSupp: {
            layers: MP5_SUPP_LAYERS, drive: 1.4, norm: 0.95,
            echoes: [[0.21, 0.08, 800]],
            reverb: { rt60: 0.7, damp: 1500, mix: 0.22, hp: 200 },
            gain: 0.63
        },
        m4a1ShotSupp: {
            layers: M4A1_SUPP_LAYERS, drive: 1.4, norm: 1.05,
            echoes: [[0.21, 0.08, 800]],
            reverb: { rt60: 0.8, damp: 1800, mix: 0.24, hp: 200 },
            gain: 0.6
        },
        akmShotSupp: {
            layers: AKM_SUPP_LAYERS, drive: 1.4, norm: 1.05,
            echoes: [[0.21, 0.09, 800]],
            reverb: { rt60: 0.8, damp: 1600, mix: 0.24, hp: 150 },
            gain: 0.6
        },
        m700ShotSupp: {
            layers: M700_SUPP_LAYERS, drive: 1.8, norm: 2.2,
            echoes: [[0.21, 0.5, 1100], [0.48, 0.32, 800], [0.85, 0.16, 600]],
            reverb: { rt60: 2, damp: 2000, mix: 0.9, hp: 200 },
            gain: 0.6
        },
        // Gains keep the peak near the pistol's (2.3 as rendered) so both sit
        // under the mix ceiling; the longer blast still reads a little louder.
        m4a1Shot: {
            layers: M4A1_OUT_LAYERS, drive: 2.5,
            echoes: [[0.21, 0.22, 900], [0.48, 0.11, 600]],
            reverb: { rt60: 1.2, damp: 3000, mix: 0.38, hp: 200 },
            gain: 0.6
        },
        // The same shot in the clip's indoor range: early reflections off the
        // booth, then a hall about 3 s long in the low mids, darker above.
        m4a1ShotHall: {
            layers: M4A1_LAYERS,
            echoes: [[0.012, 0.4, 800], [0.028, 0.35, 2500], [0.045, 0.3, 4000], [0.058, 0.35, 3000], [0.075, 0.3, 1500], [0.1, 0.2, 600]],
            reverb: { rt60: 3, damp: 4500, mix: 0.5, hp: 60 },
            gain: 0.56
        },
        akmShot: {
            layers: AKM_OUT_LAYERS, drive: 2.5,
            echoes: [[0.21, 0.24, 800], [0.48, 0.12, 550]],
            reverb: { rt60: 1.4, damp: 2800, mix: 0.4, hp: 150 },
            gain: 0.6
        },
        // Prints of reference clips the user chose (2026-12-06; ui/sfx_prints.js,
        // tools/ref/print.cjs): the shot to its split, then the clip's own
        // outdoor room (the M700's strong echoes, the M870's long rumble) as
        // the outdoor tail. Drive with crest evens the takes' peaks.
        m700Shot: { layers: [{ k: 'print', print: 'm700', gain: 1 }], drive: 0.3, norm: 1, crest: 3.2, ceil: 2 },
        // The M870 in the other guns' style (2026-12-06, the user found the
        // clip's sustained, dark boom stood apart): its print's blast only,
        // dying away from 30 ms like the AKM's though a little heavier, the
        // lows 5 dB down and the highs up to 5 dB, and the shared outdoor
        // echoes and reverb in place of the clip's own room.
        m870Shot: {
            layers: [{ k: 'print', print: 'm870', gain: 1, room: false, fade: [0.03, 0.06], eq: [[63, -5], [250, -2], [1000, 0], [4000, 4], [8000, 5]] }],
            drive: 1.6, norm: 1, crest: 3.2, ceil: 2,
            echoes: [[0.21, 0.24, 700], [0.48, 0.12, 500]],
            reverb: { rt60: 1.5, damp: 2400, mix: 0.3, hp: 400 }
        },
        m700ShotDuck: { layers: [{ k: 'print', print: 'm700', gain: 1, duck: [0.2, 1000, -14] }], drive: 0.3, norm: 1, crest: 3.2, ceil: 2 },
        akmShotHall: {
            layers: AKM_LAYERS,
            echoes: [[0.012, 0.4, 800], [0.028, 0.35, 2500], [0.045, 0.4, 300], [0.045, 0.3, 1500], [0.08, 0.8, 4000], [0.1, 0.2, 600], [0.12, 0.4, 300], [0.11, 0.5, 120], [0.14, 0.3, 3000], [0.17, 0.2, 2000]],
            reverb: { rt60: 3, damp: 6000, mix: 0.65, hp: 220 },
            gain: 0.45
        },
        // Reload foley. As in the clip, each click is a burst of noise a few
        // milliseconds long with only a trace of pitch (pure ringing tones
        // read as glassy and too crisp), and almost dry.
        // The magazine release pressed and the magazine starting to slide.
        magRelease: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.35 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2800, q: 0.8, attack: 0.0003, decay: 0.003, gain: 0.5 },
                { k: 'modes', at: 0, modes: [[3300, 0.003, 0.05], [5600, 0.0025, 0.03]] },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 3500, q: 1.2, attack: 0.004, decay: 0.012, gain: 0.12 },
                { k: 'noise', at: 0.001, type: 'bandpass', f: 1100, q: 0.9, attack: 0.0005, decay: 0.008, gain: 0.3 }
            ],
            reverb: { rt60: 0.4, damp: 2500, mix: 0.06 },
            gain: 0.38
        },
        // The old magazine dropping into the hand.
        magCatch: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.35 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2600, q: 0.8, attack: 0.0003, decay: 0.003, gain: 0.5 },
                { k: 'modes', at: 0, modes: [[2900, 0.003, 0.05], [4800, 0.0025, 0.03]] },
                { k: 'noise', at: 0.001, type: 'bandpass', f: 1200, q: 0.8, attack: 0.0005, decay: 0.008, gain: 0.45 },
                { k: 'noise', at: 0.002, type: 'lowpass', f: 600, q: 0.7, attack: 0.002, decay: 0.015, gain: 0.12 }
            ],
            reverb: { rt60: 0.4, damp: 2500, mix: 0.06 },
            gain: 0.29
        },
        // A light tick: a magazine touching the grip, two in the hand.
        tick: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0008, gain: 0.15 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2600, q: 0.7, attack: 0.0002, decay: 0.002, gain: 0.35 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1200, q: 0.8, attack: 0.0003, decay: 0.004, gain: 0.25 },
                { k: 'modes', at: 0, modes: [[2600, 0.002, 0.03]] }
            ],
            reverb: { rt60: 0.35, damp: 2500, mix: 0.05 },
            gain: 0.44
        },
        // The magazine lips into the grip: a short scrape and a click.
        magEnter: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 3200, q: 1.5, attack: 0.006, decay: 0.012, gain: 0.2 },
                { k: 'noise', at: 0.012, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.25 },
                { k: 'noise', at: 0.012, type: 'bandpass', f: 2500, q: 0.8, attack: 0.0003, decay: 0.003, gain: 0.45 },
                { k: 'noise', at: 0.012, type: 'bandpass', f: 1200, q: 0.8, attack: 0.0005, decay: 0.006, gain: 0.25 },
                { k: 'modes', at: 0.012, modes: [[2700, 0.003, 0.05], [4500, 0.0025, 0.04]] }
            ],
            reverb: { rt60: 0.4, damp: 2500, mix: 0.06 },
            gain: 0.35
        },
        // Seated: a firm click with a little body behind it.
        magSeat: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.35 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2500, q: 0.7, attack: 0.0003, decay: 0.003, gain: 0.55 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1300, q: 0.8, attack: 0.0005, decay: 0.006, gain: 0.3 },
                { k: 'modes', at: 0, modes: [[1900, 0.004, 0.05], [3300, 0.003, 0.05]] },
                { k: 'thump', at: 0.001, f0: 240, f1: 120, sweep: 0.015, decay: 0.02, gain: 0.03 },
                { k: 'noise', at: 0.001, type: 'bandpass', f: 550, q: 0.7, attack: 0.001, decay: 0.015, gain: 0.4 }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.07 },
            gain: 0.36
        },
        // The left hand closing over the slide.
        slideGrab: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 1600, q: 0.7, attack: 0.002, decay: 0.014, gain: 0.3 },
                { k: 'noise', at: 0.003, type: 'bandpass', f: 5000, q: 1, attack: 0.0005, decay: 0.004, gain: 0.08 }
            ],
            reverb: { rt60: 0.35, damp: 2500, mix: 0.05 },
            gain: 0.32
        },
        // The slide drawn back: small clicks as it rides over the hammer.
        slideClick: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3500, q: 0.7, attack: 0.0002, decay: 0.0008, gain: 0.08 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2400, q: 0.8, attack: 0.0002, decay: 0.002, gain: 0.3 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1200, q: 0.8, attack: 0.0003, decay: 0.004, gain: 0.18 },
                { k: 'modes', at: 0, modes: [[2400, 0.002, 0.03]] }
            ],
            reverb: { rt60: 0.35, damp: 2500, mix: 0.05 },
            gain: 0.33
        },
        // The slide let go and slamming home: the loudest reload sound.
        slideSlam: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 1.0 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4000, q: 0.6, attack: 0.0002, decay: 0.004, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 6500, q: 0.8, attack: 0.0002, decay: 0.003, gain: 0.4 },
                { k: 'modes', at: 0, modes: [[2400, 0.006, 0.04], [3900, 0.005, 0.05], [6100, 0.004, 0.05]] },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 1200, q: 0.8, attack: 0.0006, decay: 0.01, gain: 0.3 },
                { k: 'thump', at: 0.001, f0: 300, f1: 150, sweep: 0.01, decay: 0.015, gain: 0.08 }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.08 },
            gain: 0.19
        },
        // Cloth and hands as the gun comes up or goes back.
        rustle: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 1800, q: 0.6, attack: 0.02, decay: 0.035, gain: 0.12 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4200, q: 0.8, attack: 0.01, decay: 0.02, gain: 0.05 }
            ],
            gain: 0.8
        },
        // A thrown magazine hitting the ground, with a small bounce.
        magGround: {
            layers: [
                { k: 'thump', at: 0, f0: 190, f1: 95, sweep: 0.02, decay: 0.03, gain: 0.04 },
                { k: 'noise', at: 0, type: 'bandpass', f: 700, q: 0.6, attack: 0.001, decay: 0.025, gain: 0.3 },
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0003, decay: 0.0015, gain: 0.25 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2500, q: 0.7, attack: 0.0003, decay: 0.004, gain: 0.25 },
                { k: 'modes', at: 0, modes: [[2100, 0.008, 0.02], [3700, 0.006, 0.02]] },
                { k: 'noise', at: 0.085, type: 'highpass', f: 2500, q: 0.7, attack: 0.0003, decay: 0.001, gain: 0.1 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 1200, q: 0.7, attack: 0.001, decay: 0.012, gain: 0.12 }
            ],
            reverb: { rt60: 0.6, damp: 2000, mix: 0.1 },
            gain: 0.25
        },
        // M4A1 reload foley, after its reference clip (an indoor range; its
        // hall is left out so they sit with the outdoor shot): bigger and
        // lower than the pistol's, the same short noise-burst clicks.
        // The magazine release pressed, the catch letting go.
        rifleMagRelease: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.15 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2500, q: 0.7, attack: 0.0003, decay: 0.003, gain: 0.5 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1800, q: 0.7, attack: 0.0003, decay: 0.004, gain: 0.4 },
                { k: 'noise', at: 0.001, type: 'bandpass', f: 1000, q: 0.8, attack: 0.0005, decay: 0.006, gain: 0.7 },
                { k: 'modes', at: 0, modes: [[2200, 0.003, 0.04], [3600, 0.0025, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.07 },
            gain: 0.28
        },
        // The old magazine sliding out of the well: a short scrape, a clack
        // as it clears, and a low knock.
        rifleMagOut: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 2800, q: 1.2, attack: 0.006, decay: 0.01, gain: 0.25 },
                { k: 'noise', at: 0.012, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.4 },
                { k: 'noise', at: 0.012, type: 'bandpass', f: 2600, q: 0.7, attack: 0.0003, decay: 0.004, gain: 0.6 },
                { k: 'noise', at: 0.012, type: 'bandpass', f: 1100, q: 0.8, attack: 0.0005, decay: 0.008, gain: 0.4 },
                { k: 'noise', at: 0.012, type: 'bandpass', f: 400, q: 0.7, attack: 0.0008, decay: 0.01, gain: 0.5 },
                { k: 'thump', at: 0.012, f0: 150, f1: 90, sweep: 0.015, decay: 0.02, gain: 0.1 },
                { k: 'modes', at: 0.012, modes: [[2300, 0.004, 0.04], [3800, 0.003, 0.03]] },
                { k: 'thump', at: 0.045, f0: 160, f1: 90, sweep: 0.015, decay: 0.02, gain: 0.08 },
                { k: 'noise', at: 0.045, type: 'lowpass', f: 300, q: 0.7, attack: 0.001, decay: 0.012, gain: 0.25 }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.07 },
            gain: 0.28
        },
        // The new magazine knocking against the well before it goes in.
        rifleMagTouch: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.001, gain: 0.15 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2200, q: 0.8, attack: 0.0003, decay: 0.003, gain: 0.45 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1000, q: 0.8, attack: 0.0005, decay: 0.005, gain: 0.35 }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.06 },
            gain: 0.22
        },
        // The magazine pushed up into the well: a scrape and a clack.
        rifleMagEnter: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 2600, q: 1.2, attack: 0.008, decay: 0.014, gain: 0.25 },
                { k: 'noise', at: 0.016, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.2 },
                { k: 'noise', at: 0.016, type: 'bandpass', f: 2400, q: 0.7, attack: 0.0003, decay: 0.004, gain: 0.55 },
                { k: 'noise', at: 0.016, type: 'bandpass', f: 1000, q: 0.8, attack: 0.0005, decay: 0.007, gain: 0.55 }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.07 },
            gain: 0.28
        },
        // Seated with the heel of the hand: a dull slap with a low thud, and
        // the catch clicking in.
        rifleMagSeat: {
            layers: [
                { k: 'thump', at: 0, f0: 130, f1: 70, sweep: 0.02, decay: 0.03, gain: 0.12 },
                { k: 'noise', at: 0, type: 'lowpass', f: 400, q: 0.7, attack: 0.001, decay: 0.012, gain: 0.2 },
                { k: 'noise', at: 0.002, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.45 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 3000, q: 0.6, attack: 0.0003, decay: 0.004, gain: 0.7 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 1200, q: 0.8, attack: 0.0005, decay: 0.006, gain: 0.4 }
            ],
            reverb: { rt60: 0.55, damp: 2500, mix: 0.08 },
            gain: 0.31
        },
        // The palm slapping the bolt catch on the left side.
        rifleBoltSlap: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.001, gain: 0.3 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4000, q: 0.7, attack: 0.0003, decay: 0.003, gain: 0.5 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1500, q: 0.5, attack: 0.0005, decay: 0.006, gain: 0.7 },
                { k: 'noise', at: 0.001, type: 'lowpass', f: 600, q: 0.7, attack: 0.001, decay: 0.008, gain: 0.15 }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.07 },
            gain: 0.28
        },
        // The bolt carrier running home: the loudest reload sound.
        rifleBoltHome: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 1.0 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4000, q: 0.6, attack: 0.0002, decay: 0.005, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 6500, q: 0.8, attack: 0.0002, decay: 0.003, gain: 0.25 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 1200, q: 0.8, attack: 0.0006, decay: 0.008, gain: 1.0 },
                { k: 'modes', at: 0, modes: [[2300, 0.006, 0.04], [3700, 0.005, 0.05], [5800, 0.004, 0.04]] },
                { k: 'thump', at: 0.001, f0: 220, f1: 120, sweep: 0.01, decay: 0.015, gain: 0.25 }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.08 },
            gain: 0.17
        },
        // AKM reload foley, after its reference clip (the same range; its
        // hall left out too). Steel catch and bolt, a polymer magazine: the
        // magazine knocks are duller, the latch and bolt brighter.
        // The magazine rocking out past the catch: a bright steel clack.
        akMagRock: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.45 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3500, q: 0.6, attack: 0.0003, decay: 0.004, gain: 0.7 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1500, q: 0.7, attack: 0.0004, decay: 0.006, gain: 1.4 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 500, q: 0.7, attack: 0.0008, decay: 0.008, gain: 0.5 },
                { k: 'thump', at: 0.001, f0: 150, f1: 90, sweep: 0.015, decay: 0.02, gain: 0.04 },
                { k: 'modes', at: 0, modes: [[2250, 0.005, 0.05], [3400, 0.004, 0.04]] }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.07 },
            gain: 0.28
        },
        // The polymer magazine knocking the well: dull, with a woody note near 1.1 kHz.
        akMagTouch: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 1150, q: 2.5, attack: 0.0005, decay: 0.008, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 400, q: 0.7, attack: 0.001, decay: 0.01, gain: 0.7 },
                { k: 'noise', at: 0, type: 'lowpass', f: 200, q: 0.7, attack: 0.001, decay: 0.012, gain: 0.45 }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.06 },
            gain: 0.28
        },
        // Rocked home: a low thud and a mid clack.
        akMagSeat: {
            layers: [
                { k: 'thump', at: 0, f0: 120, f1: 70, sweep: 0.02, decay: 0.035, gain: 0.16 },
                { k: 'noise', at: 0, type: 'lowpass', f: 500, q: 0.7, attack: 0.001, decay: 0.014, gain: 0.25 },
                { k: 'noise', at: 0, type: 'bandpass', f: 600, q: 0.7, attack: 0.0008, decay: 0.01, gain: 0.4 },
                { k: 'noise', at: 0.002, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.7 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 3000, q: 0.6, attack: 0.0003, decay: 0.004, gain: 1.0 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 1300, q: 0.8, attack: 0.0005, decay: 0.006, gain: 0.9 },
                { k: 'modes', at: 0.002, modes: [[2000, 0.005, 0.04], [2800, 0.004, 0.04]] }
            ],
            reverb: { rt60: 0.55, damp: 2500, mix: 0.08 },
            gain: 0.31
        },
        // The catch snapping over the magazine: a bright click.
        akMagLatch: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 6000, q: 0.7, attack: 0.0002, decay: 0.0012, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 7500, q: 0.8, attack: 0.0002, decay: 0.003, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3500, q: 0.7, attack: 0.0003, decay: 0.003, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1200, q: 0.8, attack: 0.0005, decay: 0.005, gain: 0.7 },
                { k: 'noise', at: 0, type: 'bandpass', f: 600, q: 0.7, attack: 0.0006, decay: 0.006, gain: 0.3 },
                { k: 'noise', at: 0, type: 'lowpass', f: 200, q: 0.7, attack: 0.001, decay: 0.015, gain: 0.25 },
                { k: 'modes', at: 0, modes: [[7400, 0.004, 0.04], [6600, 0.004, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 3000, mix: 0.07 },
            gain: 0.28
        },
        // The bolt carrier pulled back to its stop.
        akBoltBack: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.6 },
                { k: 'noise', at: 0, type: 'bandpass', f: 5500, q: 0.7, attack: 0.0002, decay: 0.003, gain: 0.5 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1700, q: 0.7, attack: 0.0004, decay: 0.006, gain: 0.8 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 500, q: 0.7, attack: 0.0008, decay: 0.006, gain: 0.15 },
                { k: 'modes', at: 0, modes: [[1680, 0.006, 0.04], [5400, 0.004, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.07 },
            gain: 0.4
        },
        // Let go: the carrier slams home, the loudest reload sound.
        akBoltHome: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 1.2 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4500, q: 0.6, attack: 0.0002, decay: 0.005, gain: 1.6 },
                { k: 'noise', at: 0, type: 'bandpass', f: 6500, q: 0.8, attack: 0.0002, decay: 0.004, gain: 0.8 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 1300, q: 0.8, attack: 0.0006, decay: 0.008, gain: 1.6 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 400, q: 0.7, attack: 0.0008, decay: 0.008, gain: 0.2 },
                { k: 'modes', at: 0, modes: [[1850, 0.006, 0.04], [3850, 0.005, 0.05], [6560, 0.004, 0.04]] },
                { k: 'thump', at: 0.001, f0: 200, f1: 110, sweep: 0.01, decay: 0.015, gain: 0.06 }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.08 },
            gain: 0.17
        },
        // M700 foley, after its reference clip: a heavy steel bolt in a steel
        // receiver, a steel box magazine.
        // The handle lifting (the cocking cam): a short mid scrape and a click.
        m700BoltLift: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 900, q: 0.6, attack: 0.001, decay: 0.012, gain: 0.6 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3500, q: 0.6, attack: 0.0005, decay: 0.008, gain: 0.5 },
                { k: 'noise', at: 0, type: 'highpass', f: 6000, q: 0.7, attack: 0.0003, decay: 0.003, gain: 0.25 },
                { k: 'noise', at: 0, type: 'lowpass', f: 250, q: 0.7, attack: 0.002, decay: 0.015, gain: 0.3 },
                { k: 'modes', at: 0, modes: [[2100, 0.006, 0.02], [3900, 0.005, 0.02]] }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.07 },
            gain: 0.345
        },
        // Drawn back: the bolt runs along the receiver and hits its stop, a
        // broadband steel clack (flat from 1 to 8 kHz) 25 ms in.
        m700BoltBack: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 2500, q: 0.5, attack: 0.015, decay: 0.008, gain: 0.12 },
                { k: 'noise', at: 0.025, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.4 },
                { k: 'noise', at: 0.025, type: 'bandpass', f: 1200, q: 0.6, attack: 0.0005, decay: 0.018, gain: 2.2 },
                { k: 'noise', at: 0.025, type: 'bandpass', f: 2600, q: 0.6, attack: 0.0004, decay: 0.009, gain: 1.2 },
                { k: 'noise', at: 0.025, type: 'bandpass', f: 5000, q: 0.6, attack: 0.0003, decay: 0.006, gain: 1.0 },
                { k: 'noise', at: 0.025, type: 'bandpass', f: 8500, q: 0.8, attack: 0.0002, decay: 0.004, gain: 0.5 },
                { k: 'noise', at: 0.025, type: 'bandpass', f: 450, q: 0.7, attack: 0.0008, decay: 0.01, gain: 0.8 },
                { k: 'noise', at: 0.025, type: 'bandpass', f: 260, q: 0.7, attack: 0.001, decay: 0.012, gain: 0.8 },
                { k: 'modes', at: 0.025, modes: [[1750, 0.008, 0.04], [2900, 0.006, 0.04], [4600, 0.005, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 3000, mix: 0.08 },
            gain: 0.252
        },
        // Pushed home: the bolt runs forward, picks up a round and locks, a
        // clack centred lower (1-2 kHz) 30 ms in.
        m700BoltFwd: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 3000, q: 0.5, attack: 0.02, decay: 0.01, gain: 0.1 },
                { k: 'noise', at: 0.03, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0012, gain: 0.35 },
                { k: 'noise', at: 0.03, type: 'bandpass', f: 1100, q: 0.7, attack: 0.0005, decay: 0.009, gain: 1.5 },
                { k: 'noise', at: 0.03, type: 'bandpass', f: 2200, q: 0.6, attack: 0.0004, decay: 0.007, gain: 1.0 },
                { k: 'noise', at: 0.03, type: 'bandpass', f: 4500, q: 0.6, attack: 0.0003, decay: 0.005, gain: 0.7 },
                { k: 'noise', at: 0.03, type: 'bandpass', f: 8000, q: 0.8, attack: 0.0002, decay: 0.003, gain: 0.4 },
                { k: 'noise', at: 0.03, type: 'bandpass', f: 500, q: 0.7, attack: 0.0008, decay: 0.008, gain: 0.6 },
                { k: 'modes', at: 0.03, modes: [[1300, 0.007, 0.05], [2450, 0.005, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 3000, mix: 0.08 },
            gain: 0.383
        },
        // The steel box magazine pulled past its latch: a clack with a body near 500 Hz.
        m700MagOut: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.5 },
                { k: 'noise', at: 0, type: 'bandpass', f: 520, q: 1.2, attack: 0.0008, decay: 0.014, gain: 1.4 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1500, q: 0.6, attack: 0.0005, decay: 0.01, gain: 0.9 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4500, q: 0.6, attack: 0.0003, decay: 0.008, gain: 0.8 },
                { k: 'modes', at: 0, modes: [[540, 0.012, 0.04], [1850, 0.006, 0.03], [3300, 0.005, 0.02]] }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.07 },
            gain: 0.314
        },
        // Seated: a low knock under a bright click.
        m700MagSeat: {
            layers: [
                { k: 'thump', at: 0.004, f0: 170, f1: 110, sweep: 0.015, decay: 0.02, gain: 0.12 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 230, q: 0.8, attack: 0.002, decay: 0.012, gain: 0.5 },
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.6 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2200, q: 0.6, attack: 0.0004, decay: 0.009, gain: 1.1 },
                { k: 'noise', at: 0, type: 'bandpass', f: 5500, q: 0.6, attack: 0.0003, decay: 0.008, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 900, q: 0.7, attack: 0.0006, decay: 0.008, gain: 0.5 },
                { k: 'modes', at: 0, modes: [[2050, 0.006, 0.03], [4300, 0.004, 0.02]] }
            ],
            reverb: { rt60: 0.55, damp: 2500, mix: 0.08 },
            gain: 0.264
        },
        // The magazine knocking the well on its way in.
        m700MagTouch: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 520, q: 1.2, attack: 0.0008, decay: 0.008, gain: 0.6 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3500, q: 0.6, attack: 0.0004, decay: 0.005, gain: 0.5 },
                { k: 'noise', at: 0, type: 'highpass', f: 6000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.25 }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.06 },
            gain: 0.166
        },
        // The fired case landing on concrete: a brass tick, a dull bounce.
        m700CaseDrop: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 8000, q: 0.8, attack: 0.0002, decay: 0.004, gain: 0.5 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 2600, q: 0.7, attack: 0.002, decay: 0.012, gain: 0.35 },
                { k: 'modes', at: 0, modes: [[6100, 0.012, 0.025], [8900, 0.008, 0.02], [3700, 0.01, 0.015]] },
                { k: 'noise', at: 0.03, type: 'bandpass', f: 250, q: 0.8, attack: 0.003, decay: 0.02, gain: 0.25 },
                { k: 'noise', at: 0.11, type: 'bandpass', f: 7000, q: 0.8, attack: 0.0002, decay: 0.003, gain: 0.15 },
                { k: 'modes', at: 0.11, modes: [[6100, 0.008, 0.008]] }
            ],
            reverb: { rt60: 0.5, damp: 4000, mix: 0.07 },
            gain: 0.53
        },
        // M870 foley, after its reference clip: a steel receiver and slide
        // bars, plastic hulls.
        // Pulled back: the action unlocks (a broad knock), the bars slide,
        // the bolt hits its rear stop 85 ms in (a bright 2-8 kHz clack) as the hull flies.
        m870PumpBack: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 1000, q: 0.5, attack: 0.001, decay: 0.015, gain: 0.7 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3000, q: 0.5, attack: 0.0005, decay: 0.01, gain: 0.6 },
                { k: 'noise', at: 0, type: 'lowpass', f: 300, q: 0.7, attack: 0.002, decay: 0.012, gain: 0.3 },
                { k: 'noise', at: 0, type: 'highpass', f: 6000, q: 0.7, attack: 0.0003, decay: 0.002, gain: 0.3 },
                { k: 'noise', at: 0.01, type: 'bandpass', f: 4000, q: 0.4, attack: 0.04, decay: 0.015, gain: 0.08 },
                { k: 'noise', at: 0.085, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.4 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 2200, q: 0.6, attack: 0.0004, decay: 0.012, gain: 2.0 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 4500, q: 0.6, attack: 0.0003, decay: 0.008, gain: 1.2 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 8000, q: 0.8, attack: 0.0002, decay: 0.006, gain: 0.7 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 1000, q: 0.7, attack: 0.0006, decay: 0.01, gain: 0.7 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 400, q: 0.7, attack: 0.0008, decay: 0.012, gain: 0.9 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 250, q: 0.7, attack: 0.001, decay: 0.012, gain: 0.6 },
                { k: 'modes', at: 0.085, modes: [[2100, 0.008, 0.04], [3300, 0.006, 0.04], [5100, 0.005, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 3500, mix: 0.08 },
            gain: 0.2
        },
        // Pushed forward: the bars slide, the bolt locks 85 ms in, very bright (8 kHz).
        m870PumpFwd: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 4000, q: 0.4, attack: 0.05, decay: 0.015, gain: 0.08 },
                { k: 'noise', at: 0.085, type: 'highpass', f: 4000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.45 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 2200, q: 0.6, attack: 0.0004, decay: 0.009, gain: 1.3 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 8000, q: 0.7, attack: 0.0002, decay: 0.008, gain: 1.2 },
                { k: 'noise', at: 0.085, type: 'bandpass', f: 1100, q: 0.7, attack: 0.0005, decay: 0.008, gain: 0.6 },
                { k: 'modes', at: 0.085, modes: [[2350, 0.007, 0.04], [4200, 0.005, 0.03], [7600, 0.005, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 4000, mix: 0.08 },
            gain: 0.3
        },
        // A shell pushed past the latch into the tube: a bright click (8 kHz).
        m870ShellIn: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 6000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.2 },
                { k: 'noise', at: 0, type: 'bandpass', f: 8000, q: 1.4, attack: 0.0002, decay: 0.006, gain: 1.3 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2200, q: 0.7, attack: 0.0004, decay: 0.007, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1000, q: 0.7, attack: 0.0005, decay: 0.006, gain: 0.4 },
                { k: 'noise', at: 0.002, type: 'lowpass', f: 250, q: 0.7, attack: 0.002, decay: 0.01, gain: 0.08 },
                { k: 'modes', at: 0, modes: [[7800, 0.004, 0.03], [2300, 0.005, 0.02]] }
            ],
            reverb: { rt60: 0.45, damp: 4000, mix: 0.06 },
            gain: 0.296
        },
        // The hull touching the loading port on its way in.
        m870ShellTouch: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 2200, q: 0.8, attack: 0.0004, decay: 0.004, gain: 0.4 },
                { k: 'noise', at: 0, type: 'bandpass', f: 8000, q: 0.8, attack: 0.0002, decay: 0.003, gain: 0.4 },
                { k: 'noise', at: 0, type: 'bandpass', f: 900, q: 0.7, attack: 0.0005, decay: 0.004, gain: 0.15 }
            ],
            reverb: { rt60: 0.4, damp: 3000, mix: 0.05 },
            gain: 0.3
        },
        // A shell dropped into the open port: a bright tick, then it settles on the lifter.
        m870PortDrop: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.6 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4200, q: 0.7, attack: 0.0003, decay: 0.005, gain: 0.9 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2000, q: 0.7, attack: 0.0004, decay: 0.005, gain: 0.4 },
                { k: 'noise', at: 0.075, type: 'bandpass', f: 2500, q: 0.6, attack: 0.0004, decay: 0.006, gain: 0.7 },
                { k: 'thump', at: 0.075, f0: 160, f1: 110, sweep: 0.01, decay: 0.02, gain: 0.1 },
                { k: 'noise', at: 0.075, type: 'lowpass', f: 300, q: 0.7, attack: 0.001, decay: 0.012, gain: 0.35 }
            ],
            reverb: { rt60: 0.45, damp: 3000, mix: 0.06 },
            gain: 0.26
        },
        // The ejected hull landing: a hollow plastic tap and a bounce.
        hullDrop: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 1800, q: 1.5, attack: 0.0005, decay: 0.01, gain: 0.3 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3600, q: 1.2, attack: 0.0004, decay: 0.008, gain: 0.2 },
                { k: 'noise', at: 0.09, type: 'bandpass', f: 1900, q: 1.5, attack: 0.0005, decay: 0.008, gain: 0.12 }
            ],
            reverb: { rt60: 0.45, damp: 3000, mix: 0.06 },
            gain: 0.23
        },
        // G17 foley, after the long showcase clip (its hall left out): a
        // polymer frame and magazine, a steel slide.
        // The release pressed and the magazine starting out: a bright click (1-8 kHz).
        g17MagRelease: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.5 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4000, q: 0.6, attack: 0.0003, decay: 0.004, gain: 0.8 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2000, q: 0.7, attack: 0.0004, decay: 0.008, gain: 1.0 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1000, q: 0.8, attack: 0.0005, decay: 0.005, gain: 0.5 },
                { k: 'noise', at: 0.018, type: 'lowpass', f: 150, q: 0.7, attack: 0.002, decay: 0.012, gain: 0.25 }
            ],
            reverb: { rt60: 0.4, damp: 2500, mix: 0.06 },
            gain: 0.13
        },
        // Empty, the magazine falling out of the grip: a dull polymer knock (125 Hz-1 kHz).
        g17MagDrop: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 450, q: 0.7, attack: 0.001, decay: 0.014, gain: 1.0 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1000, q: 0.8, attack: 0.0006, decay: 0.008, gain: 0.5 },
                { k: 'noise', at: 0.002, type: 'lowpass', f: 300, q: 0.7, attack: 0.002, decay: 0.02, gain: 0.6 },
                { k: 'thump', at: 0.002, f0: 160, f1: 100, sweep: 0.015, decay: 0.025, gain: 0.08 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2500, q: 0.8, attack: 0.0004, decay: 0.003, gain: 0.15 }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.07 },
            gain: 0.19
        },
        // The magazine's lips knocking the well: a short bright tick (2-16 kHz).
        g17MagTouch: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 6000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.4 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3000, q: 0.7, attack: 0.0003, decay: 0.003, gain: 0.6 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1500, q: 0.8, attack: 0.0004, decay: 0.003, gain: 0.25 }
            ],
            reverb: { rt60: 0.4, damp: 3000, mix: 0.05 },
            gain: 0.17
        },
        // Pushed into the grip: a click with a little low body.
        g17MagEnter: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 4000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.35 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2500, q: 0.7, attack: 0.0003, decay: 0.004, gain: 0.7 },
                { k: 'noise', at: 0, type: 'bandpass', f: 5000, q: 0.7, attack: 0.0003, decay: 0.003, gain: 0.4 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 250, q: 0.8, attack: 0.002, decay: 0.008, gain: 0.25 }
            ],
            reverb: { rt60: 0.4, damp: 2500, mix: 0.06 },
            gain: 0.17
        },
        // Seated: a bright clack (2-8 kHz) with some 1 kHz and a small thud.
        g17MagSeat: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.5 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4500, q: 0.6, attack: 0.0003, decay: 0.006, gain: 1.0 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2200, q: 0.7, attack: 0.0004, decay: 0.006, gain: 0.8 },
                { k: 'noise', at: 0.0005, type: 'bandpass', f: 1000, q: 0.8, attack: 0.0006, decay: 0.006, gain: 0.45 },
                { k: 'noise', at: 0.001, type: 'bandpass', f: 250, q: 0.8, attack: 0.001, decay: 0.01, gain: 0.3 },
                { k: 'modes', at: 0, modes: [[2300, 0.004, 0.03], [4400, 0.003, 0.03]] }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.07 },
            gain: 0.245
        },
        // The slide drawn to its stop: a 2-4 kHz scrape and clack, a low knock behind it.
        g17SlideBack: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 3000, q: 0.8, attack: 0.004, decay: 0.006, gain: 0.5 },
                { k: 'noise', at: 0.006, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.4 },
                { k: 'noise', at: 0.006, type: 'bandpass', f: 3500, q: 0.6, attack: 0.0003, decay: 0.01, gain: 1.2 },
                { k: 'noise', at: 0.006, type: 'bandpass', f: 2000, q: 0.7, attack: 0.0004, decay: 0.01, gain: 0.9 },
                { k: 'noise', at: 0.006, type: 'bandpass', f: 1000, q: 0.8, attack: 0.0005, decay: 0.008, gain: 0.35 },
                { k: 'noise', at: 0.018, type: 'lowpass', f: 160, q: 0.7, attack: 0.002, decay: 0.012, gain: 0.2 },
                { k: 'modes', at: 0.006, modes: [[2600, 0.005, 0.03], [3900, 0.004, 0.03]] }
            ],
            reverb: { rt60: 0.45, damp: 3000, mix: 0.07 },
            gain: 0.2
        },
        // Let go and slamming home: the loudest reload sound, very bright
        // (4-8 kHz), with a low thud as the frame takes it.
        g17SlideHome: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 4000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.8 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 7000, q: 0.7, attack: 0.0003, decay: 0.008, gain: 1.6 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 4000, q: 0.6, attack: 0.0003, decay: 0.008, gain: 1.4 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 1800, q: 0.7, attack: 0.0004, decay: 0.006, gain: 0.7 },
                { k: 'noise', at: 0.003, type: 'bandpass', f: 600, q: 0.7, attack: 0.0006, decay: 0.006, gain: 0.3 },
                { k: 'thump', at: 0.012, f0: 110, f1: 60, sweep: 0.015, decay: 0.03, gain: 0.08 },
                { k: 'modes', at: 0.002, modes: [[4100, 0.006, 0.04], [6300, 0.005, 0.04], [2500, 0.005, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 3500, mix: 0.08 },
            gain: 0.15
        },
        // MP5 foley, after the same clip: a stamped steel receiver, a steel
        // magazine, the HK cocking lever.
        // The lever pulled back and flicked up into its notch: a steel clack
        // that rings on through 40 ms (0.5-8 kHz).
        mp5LeverLock: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.5 },
                { k: 'noise', at: 0, type: 'bandpass', f: 4500, q: 0.6, attack: 0.0003, decay: 0.008, gain: 1.0 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1000, q: 0.7, attack: 0.0004, decay: 0.012, gain: 0.9 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 8000, q: 0.8, attack: 0.0003, decay: 0.006, gain: 0.8 },
                { k: 'noise', at: 0.012, type: 'bandpass', f: 600, q: 0.7, attack: 0.002, decay: 0.015, gain: 0.5 },
                { k: 'modes', at: 0, modes: [[2300, 0.008, 0.03], [4100, 0.006, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 3000, mix: 0.07 },
            gain: 0.16
        },
        // The paddle release: a short click centred on 1 kHz.
        mp5MagRelease: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 1000, q: 0.9, attack: 0.0004, decay: 0.006, gain: 1.2 },
                { k: 'noise', at: 0, type: 'bandpass', f: 2000, q: 0.8, attack: 0.0003, decay: 0.003, gain: 0.5 },
                { k: 'noise', at: 0, type: 'highpass', f: 3000, q: 0.7, attack: 0.0002, decay: 0.001, gain: 0.15 },
                { k: 'noise', at: 0.001, type: 'lowpass', f: 500, q: 0.7, attack: 0.001, decay: 0.006, gain: 0.2 }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.06 },
            gain: 0.38
        },
        // The steel magazine pulled out of the well: a bright scrape and clack (1-8 kHz) over 40 ms.
        mp5MagOut: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 5000, q: 0.7, attack: 0.0003, decay: 0.002, gain: 0.3 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 8000, q: 0.8, attack: 0.0003, decay: 0.006, gain: 0.9 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 2500, q: 0.6, attack: 0.0005, decay: 0.014, gain: 0.8 },
                { k: 'noise', at: 0.008, type: 'bandpass', f: 1000, q: 0.7, attack: 0.002, decay: 0.02, gain: 0.8 },
                { k: 'modes', at: 0.004, modes: [[2700, 0.01, 0.02], [5300, 0.008, 0.02]] }
            ],
            reverb: { rt60: 0.5, damp: 3000, mix: 0.07 },
            gain: 0.215
        },
        // The new one pushed into the well: a bright entry, then a 1 kHz scrape.
        mp5MagEnter: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 3000, q: 0.6, attack: 0.0004, decay: 0.008, gain: 0.6 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 8000, q: 0.8, attack: 0.0003, decay: 0.006, gain: 0.6 },
                { k: 'noise', at: 0.01, type: 'bandpass', f: 1100, q: 0.7, attack: 0.003, decay: 0.016, gain: 0.9 },
                { k: 'noise', at: 0.01, type: 'bandpass', f: 500, q: 0.8, attack: 0.003, decay: 0.012, gain: 0.25 }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.07 },
            gain: 0.38
        },
        // Seated: a bright broadband click, then the magazine body's low thud.
        mp5MagSeat: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.6 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3000, q: 0.6, attack: 0.0003, decay: 0.004, gain: 0.9 },
                { k: 'noise', at: 0, type: 'bandpass', f: 7000, q: 0.7, attack: 0.0003, decay: 0.003, gain: 0.7 },
                { k: 'noise', at: 0, type: 'bandpass', f: 1200, q: 0.8, attack: 0.0004, decay: 0.004, gain: 0.6 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 400, q: 0.7, attack: 0.001, decay: 0.01, gain: 0.35 },
                { k: 'thump', at: 0.006, f0: 110, f1: 60, sweep: 0.015, decay: 0.03, gain: 0.14 },
                { k: 'noise', at: 0.006, type: 'lowpass', f: 200, q: 0.7, attack: 0.002, decay: 0.02, gain: 0.35 }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.08 },
            gain: 0.3
        },
        // The palm slapping the lever out of its notch: a click, a 500 Hz
        // knock and a low thud as the bolt starts forward.
        mp5LeverSlap: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 2500, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.5 },
                { k: 'noise', at: 0, type: 'bandpass', f: 3500, q: 0.6, attack: 0.0003, decay: 0.004, gain: 0.8 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 500, q: 0.7, attack: 0.001, decay: 0.012, gain: 1.0 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 1000, q: 0.7, attack: 0.0008, decay: 0.01, gain: 0.7 },
                { k: 'thump', at: 0.008, f0: 120, f1: 65, sweep: 0.015, decay: 0.035, gain: 0.16 },
                { k: 'noise', at: 0.008, type: 'lowpass', f: 180, q: 0.7, attack: 0.003, decay: 0.025, gain: 0.4 }
            ],
            reverb: { rt60: 0.5, damp: 2500, mix: 0.08 },
            gain: 0.47
        },
        // The bolt running home and locking: bright (8 kHz) with 1 kHz, ringing on through 40 ms.
        mp5BoltHome: {
            layers: [
                { k: 'noise', at: 0, type: 'highpass', f: 5000, q: 0.7, attack: 0.0002, decay: 0.0015, gain: 0.4 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 8000, q: 0.7, attack: 0.0003, decay: 0.012, gain: 1.2 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 1000, q: 0.7, attack: 0.0006, decay: 0.016, gain: 1.0 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 3500, q: 0.6, attack: 0.0004, decay: 0.01, gain: 0.7 },
                { k: 'noise', at: 0.006, type: 'bandpass', f: 500, q: 0.7, attack: 0.001, decay: 0.012, gain: 0.35 },
                { k: 'modes', at: 0.004, modes: [[1700, 0.01, 0.03], [3900, 0.008, 0.03], [7200, 0.006, 0.03]] }
            ],
            reverb: { rt60: 0.5, damp: 3500, mix: 0.08 },
            gain: 0.17
        },
        // The hand closing on the handguard at the end: a polymer clack (1-8 kHz).
        mp5Grip: {
            layers: [
                { k: 'noise', at: 0, type: 'bandpass', f: 4000, q: 0.7, attack: 0.0003, decay: 0.005, gain: 0.8 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 1000, q: 0.7, attack: 0.0006, decay: 0.008, gain: 0.9 },
                { k: 'noise', at: 0.002, type: 'bandpass', f: 8000, q: 0.8, attack: 0.0003, decay: 0.004, gain: 0.5 },
                { k: 'noise', at: 0.004, type: 'bandpass', f: 450, q: 0.7, attack: 0.001, decay: 0.01, gain: 0.35 }
            ],
            reverb: { rt60: 0.45, damp: 2500, mix: 0.06 },
            gain: 0.33
        }
    };

    // A small seeded random source (mulberry32).
    function rng(seed) {
        let a = seed >>> 0 || 1;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    // Biquad coefficients (RBJ cookbook); bandpass has 0 dB at the peak.
    function biquad(type, f, q, sr) {
        const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
        let b0, b1, b2;
        if (type === 'lowpass') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
        else if (type === 'highpass') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
        else { b0 = al; b1 = 0; b2 = -al; }
        const a0 = 1 + al;
        return [b0 / a0, b1 / a0, b2 / a0, (-2 * cs) / a0, (1 - al) / a0];
    }
    function filter(x, c) {
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < x.length; i++) {
            const y = c[0] * x[i] + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
            x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y;
        }
    }
    // Attack (linear) then an exponential fall, out to about -60 dB.
    const envLen = (attack, decay) => attack + decay * 7;
    const env = (t, attack, decay) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));

    function layerLen(L) {
        if (L.k === 'whiz') return L.at + L.dur;
        if (L.k === 'modes') return L.at + (L.attack || 0.0003) + Math.max(...L.modes.map(m => m[1])) * 7 + 0.001;
        return L.at + envLen(L.attack || 0.001, L.decay);
    }
    function addNoise(out, L, sr, rnd, jit) {
        const at = Math.round((L.at + jit) * sr), n = Math.ceil(envLen(L.attack, L.decay) * sr);
        const x = new Float32Array(n);
        for (let i = 0; i < n; i++) x[i] = rnd() * 2 - 1;
        const c = biquad(L.type, L.f * (0.97 + rnd() * 0.06), L.q, sr);
        for (let p = 0; p < (L.order || 1); p++) filter(x, c);
        for (let i = 0; i < n && at + i < out.length; i++) out[at + i] += x[i] * env(i / sr, L.attack, L.decay) * L.gain;
    }
    // Per take each mode's pitch moves by up to `spread` (a fraction, 0.02
    // unless given) and, with `pitch`, the whole layer's by up to that.
    function addModes(out, L, sr, rnd, jit) {
        const at = Math.round((L.at + jit) * sr), atk = L.attack || 0.0003, sp = L.spread === undefined ? 0.02 : L.spread;
        const pk = L.pitch ? 1 + (rnd() * 2 - 1) * L.pitch : 1;
        for (const [f0, decay, g] of L.modes) {
            const f = f0 * pk * (1 + (rnd() * 2 - 1) * sp), ph = rnd() * Math.PI * 2, n = Math.ceil((atk + decay * 7) * sr), w = 2 * Math.PI * f / sr;
            for (let i = 0; i < n && at + i < out.length; i++) out[at + i] += Math.sin(ph + w * i) * env(i / sr, atk, decay) * g;
        }
    }
    // A whiz (see the top): the band's filter retuned every 16 samples as
    // its centre falls; the whole layer a little higher or lower per take.
    function addWhiz(out, L, sr, rnd, jit) {
        const at = Math.round((L.at + jit) * sr), n = Math.ceil(L.dur * sr), k = 0.93 + rnd() * 0.14, pass = L.pass * (0.9 + rnd() * 0.2);
        const fOf = t => (L.f1 + (L.f0 - L.f1) * 0.5 * (1 - Math.tanh((t - pass) / L.width))) * k;
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0, c = null, ph = rnd() * Math.PI * 2;
        for (let i = 0; i < n && at + i < out.length; i++) {
            const t = i / sr, f = fOf(t), u = (t - pass) / L.width;
            if (i % 16 === 0) c = biquad('bandpass', f, L.q, sr);
            const x = rnd() * 2 - 1, y = c[0] * x + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
            x2 = x1; x1 = x; y2 = y1; y1 = y;
            let v = y * L.gain;
            if (L.tone) { ph += 2 * Math.PI * f * L.tone / sr; v += Math.sin(ph) * L.toneGain; }
            // In from nothing over 20 ms and out over the last 30.
            out[at + i] += v / (1 + u * u) * Math.min(1, t / 0.02, (L.dur - t) / 0.03);
        }
    }
    function addThump(out, L, sr, rnd, jit) {
        const at = Math.round((L.at + jit) * sr), atk = 0.001, n = Math.ceil(envLen(atk, L.decay) * sr), k = 0.97 + rnd() * 0.06;
        let ph = 0;
        for (let i = 0; i < n && at + i < out.length; i++) {
            const t = i / sr, f = (L.f1 + (L.f0 - L.f1) * Math.exp(-t / L.sweep)) * k;
            ph += 2 * Math.PI * f / sr;
            out[at + i] += Math.sin(ph) * env(t, atk, L.decay) * L.gain;
        }
    }
    // Prints: a sound measured off a reference clip (tools/ref/print.cjs,
    // data in ui/sfx_prints.js) as its level in third-octave bands over
    // time, and played back as noise through the same bands following those
    // levels, so each take is new noise with the clip's colour and shape.
    // The bank and the measurement are the same here for both sides.
    const BANDS = Array.from({ length: 28 }, (_, k) => 31.5 * Math.pow(2, k / 3)), BAND_Q = 3;
    const DB_TOP = 126; // a print's levels: one character each, code DB_TOP + dB (under its top)
    // The centre time of each frame of a print's grid [[step s, count], ...].
    function frames(grid) {
        const t = [];
        let at = 0;
        for (const [step, count] of grid) for (let i = 0; i < count; i++) { t.push(at + step / 2); at += step; }
        return t;
    }
    // A band's share of a signal (filtered twice).
    function band(x, b, sr) {
        const y = Float32Array.from(x), c = biquad('bandpass', BANDS[b], BAND_Q, sr);
        filter(y, c); filter(y, c);
        return y;
    }
    // Levels (dB, RMS) of x per frame of grid per band: [frame][band].
    function measure(x, sr, grid) {
        const T = frames(grid), out = T.map(() => new Array(BANDS.length).fill(-200));
        const edges = [0];
        for (const [step, count] of grid) for (let i = 0; i < count; i++) edges.push(edges[edges.length - 1] + step);
        for (let b = 0; b < BANDS.length; b++) {
            if (BANDS[b] > sr * 0.45) continue;
            const y = band(x, b, sr);
            // Power, smoothed both ways over about a period (a low band cannot change faster).
            const a = Math.exp(-1 / (Math.min(0.02, 1 / BANDS[b]) * sr));
            for (let i = 0; i < y.length; i++) y[i] *= y[i];
            for (let i = 1; i < y.length; i++) y[i] = a * y[i - 1] + (1 - a) * y[i];
            for (let i = y.length - 2; i >= 0; i--) y[i] = a * y[i + 1] + (1 - a) * y[i];
            for (let f = 0; f < T.length; f++) {
                const i0 = Math.round(edges[f] * sr), i1 = Math.min(y.length, Math.max(i0 + 1, Math.round(edges[f + 1] * sr)));
                if (i0 >= y.length) break;
                let e = 0;
                for (let i = i0; i < i1; i++) e += y[i];
                out[f][b] = 10 * Math.log10(e / (i1 - i0) + 1e-20);
            }
        }
        return out;
    }
    // Plays a print P ({ grid, top, db, split }) into dry and, from split
    // on (a 30 ms crossfade), into tail: the clip's own room. duck [from s,
    // Hz, dB] lowers the bands from Hz up after from (over 30 ms), to clear
    // the foley that follows. A layer L may also shape the print: fade [from
    // s, tau s] dies it away after from, eq [[Hz, dB], ...] tilts it (by
    // band, between the points on a log scale), and room: false leaves out
    // the clip's own room (the sound's echoes and reverb stand in for it).
    function eqGain(eq, f) {
        if (!eq) return 1;
        const lf = Math.log2(f), pts = eq.map(([hz, db]) => [Math.log2(hz), db]);
        let db = pts[0][1];
        if (lf >= pts[pts.length - 1][0]) db = pts[pts.length - 1][1];
        else for (let i = 0; i < pts.length - 1; i++) if (lf >= pts[i][0] && lf < pts[i + 1][0]) db = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (lf - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
        return Math.pow(10, db / 20);
    }
    function addPrint(dry, tail, P, L, sr, rnd) {
        const gain = L.gain === undefined ? 1 : L.gain, duck = L.duck, fade = L.fade;
        if (L.room === false) tail = null;
        const T = frames(P.grid), nb = BANDS.length, n = Math.min(dry.length, Math.ceil((T[T.length - 1] + 0.01) * sr));
        // Each frame's level as an amplitude, once.
        const lev = new Float32Array(T.length * nb);
        for (let i = 0; i < lev.length; i++) lev[i] = Math.pow(10, (P.db.charCodeAt(i) - DB_TOP + P.top) / 20);
        const xf = 0.03, w = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const t = i / sr;
            w[i] = !tail || t < P.split ? 1 : t > P.split + xf ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * (t - P.split) / xf);
        }
        const x = new Float32Array(n);
        for (let b = 0; b < nb; b++) {
            if (BANDS[b] > sr * 0.45) continue;
            for (let i = 0; i < n; i++) x[i] = rnd() * 2 - 1;
            const y = band(x, b, sr);
            // Narrow noise swells and fades by itself (over about 1 / its
            // bandwidth: 50 ms at 63 Hz), which would put a take's boom in a
            // trough: its own envelope is divided out, so the print alone
            // sets the level and only the texture is new each take.
            const env = Float32Array.from(y, v => v * v), a = Math.exp(-1 / (Math.max(0.002, 0.5 * BAND_Q / BANDS[b]) * sr));
            for (let i = 1; i < n; i++) env[i] = a * env[i - 1] + (1 - a) * env[i];
            for (let i = n - 2; i >= 0; i--) env[i] = a * env[i + 1] + (1 - a) * env[i];
            for (let i = 0; i < n; i++) y[i] /= Math.sqrt(env[i] + 1e-12);
            let e = 0;
            for (let i = 0; i < n; i++) e += y[i] * y[i];
            const k = gain * eqGain(L.eq, BANDS[b]) / Math.sqrt(e / n), dk = duck && BANDS[b] >= duck[1] ? 1 - Math.pow(10, duck[2] / 20) : 0;
            let f = 0;
            for (let i = 0; i < n; i++) {
                const t = i / sr;
                while (f < T.length - 2 && T[f + 1] < t) f++;
                const u = Math.max(0, Math.min(1, (t - T[f]) / (T[f + 1] - T[f]))), a = (lev[f * nb + b] * (1 - u) + lev[(f + 1) * nb + b] * u) * k
                    * (dk && t > duck[0] ? 1 - dk * Math.min(1, (t - duck[0]) / xf) : 1)
                    * (fade && t > fade[0] ? Math.exp(-(t - fade[0]) / fade[1]) : 1);
                const v = y[i] * a;
                dry[i] += v * w[i];
                if (tail) tail[i] += v * (1 - w[i]);
            }
        }
    }
    const printOf = name => (typeof SfxPrints !== 'undefined' && SfxPrints[name]) || null;
    const printLen = P => { const T = frames(P.grid); return T[T.length - 1] + 0.01; };

    // Early echoes: band-limited, delayed copies of the dry sound.
    function addEchoes(out, dry, echoes, sr) {
        for (const [d, g, centre] of echoes) {
            const x = Float32Array.from(dry), c = biquad('bandpass', centre, 0.7, sr), at = Math.round(d * sr);
            filter(x, c);
            for (let i = 0; i < x.length && at + i < out.length; i++) out[at + i] += x[i] * g;
        }
    }
    // A four-line feedback delay network with damping in the loop.
    function addReverb(out, dry, R, sr) {
        if (R.hp) { dry = Float32Array.from(dry); filter(dry, biquad('highpass', R.hp, 0.7, sr)); }
        const lens = [0.0317, 0.0373, 0.0419, 0.0473].map(s => Math.round(s * sr));
        const fb = lens.map(n => Math.pow(10, -3 * (n / sr) / R.rt60));
        const lines = lens.map(n => new Float32Array(n)), pos = [0, 0, 0, 0], lp = [0, 0, 0, 0];
        const a = Math.exp(-2 * Math.PI * R.damp / sr), o = [0, 0, 0, 0];
        for (let i = 0; i < out.length; i++) {
            const x = i < dry.length ? dry[i] : 0;
            for (let j = 0; j < 4; j++) { const v = lines[j][pos[j]]; lp[j] = v * (1 - a) + lp[j] * a; o[j] = lp[j] * fb[j]; }
            // Hadamard mix keeps the energy.
            const h0 = 0.5 * (o[0] + o[1] + o[2] + o[3]), h1 = 0.5 * (o[0] - o[1] + o[2] - o[3]);
            const h2 = 0.5 * (o[0] + o[1] - o[2] - o[3]), h3 = 0.5 * (o[0] - o[1] - o[2] + o[3]);
            const h = [h0, h1, h2, h3];
            let y = 0;
            for (let j = 0; j < 4; j++) { lines[j][pos[j]] = x + h[j]; y += lines[j][pos[j]] * (j % 2 ? -1 : 1); pos[j] = (pos[j] + 1) % lens[j]; }
            out[i] += y * R.mix * 0.5;
        }
    }

    // Renders a sound: a Float32Array at sample rate sr. Unknown names give
    // null. With parts, { dry, tail } instead, which sum to the same: the
    // sound itself (cut where it falls silent) and its own room, the echoes
    // and the reverb (null if it has none), so a player can swap that room
    // for another (ui/sfx.js indoors).
    function render(name, sr = 48000, seed = 1, parts = false) {
        const S = SOUNDS[name];
        if (!S) return null;
        const rnd = rng(seed * 7919 + name.length);
        let len = Math.max(...S.layers.map(L => (L.k === 'print' ? printLen(printOf(L.print)) : layerLen(L)))) + 0.004;
        if (S.echoes) len += Math.max(...S.echoes.map(e => e[0]));
        if (S.reverb) len += S.reverb.rt60;
        const n = Math.ceil(len * sr), dry = new Float32Array(n);
        // A print's own room goes with the echoes and reverb.
        let ptail = null;
        for (const L of S.layers) {
            const jit = L.at > 0.05 ? (rnd() - 0.5) * 0.01 : 0;
            if (L.k === 'print') addPrint(dry, ptail = ptail || new Float32Array(n), printOf(L.print), L, sr, rnd);
            else if (L.k === 'noise') addNoise(dry, L, sr, rnd, jit);
            else if (L.k === 'modes') addModes(dry, L, sr, rnd, jit);
            else if (L.k === 'whiz') addWhiz(dry, L, sr, rnd, jit);
            else addThump(dry, L, sr, rnd, jit);
        }
        // Drive: soft saturation of the dry sound that keeps its peak (bite
        // and loudness, as in a hot recording).
        // With norm the driven peak is norm instead, so every take is as loud.
        // With crest the drive is set from the first 50 ms's RMS (times
        // crest) rather than the sample peak: a take whose noise happens to
        // spike saturates the spike instead of coming out quieter, so the
        // body of every take is as loud too.
        if (S.drive) {
            let pk = 0;
            for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(dry[i]));
            if (S.crest) {
                const m = Math.min(n, Math.round(0.05 * sr));
                let e = 0;
                for (let i = 0; i < m; i++) e += dry[i] * dry[i];
                pk = S.crest * Math.sqrt(e / m);
            }
            const d = S.drive, k = (S.norm || pk) / Math.tanh(d);
            if (pk > 0) for (let i = 0; i < n; i++) dry[i] = Math.tanh(d * dry[i] / pk) * k;
            // A print's room through the same curve (it carries on where the dry sound leaves off).
            if (pk > 0 && ptail) for (let i = 0; i < n; i++) ptail[i] = Math.tanh(d * ptail[i] / pk) * k;
        }
        // tail: a print's room raised or lowered (dB).
        if (ptail && S.tail) { const k = Math.pow(10, S.tail / 20); for (let i = 0; i < n; i++) ptail[i] *= k; }
        // ceil: every take's peak brought to it (a print's room with it).
        if (S.ceil) {
            let pk = 0;
            for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(dry[i] + (ptail ? ptail[i] : 0)));
            const k = S.ceil / pk;
            for (let i = 0; i < n; i++) { dry[i] *= k; if (ptail) ptail[i] *= k; }
        }
        const g = S.gain === undefined ? 1 : S.gain;
        let tail = ptail;
        if (S.echoes || S.reverb) {
            tail = tail || new Float32Array(n);
            if (S.echoes) addEchoes(tail, dry, S.echoes, sr);
            if (S.reverb) addReverb(tail, dry, S.reverb, sr);
        }
        if (!parts) {
            if (tail) for (let i = 0; i < n; i++) dry[i] += tail[i];
            if (g !== 1) for (let i = 0; i < n; i++) dry[i] *= g;
            return dry;
        }
        let end = n;
        while (end > 1 && Math.abs(dry[end - 1]) < 1e-6) end--;
        const d = dry.slice(0, end);
        if (g !== 1) {
            for (let i = 0; i < end; i++) d[i] *= g;
            if (tail) for (let i = 0; i < n; i++) tail[i] *= g;
        }
        return { dry: d, tail };
    }

    // A room as a stereo impulse response, for a player to convolve sends
    // with (ui/sfx.js: the indoor range, gameConfig.audio.room): a diffuse
    // tail of noise in three bands (under 300 Hz, 300 Hz-2.5 kHz, over
    // 2.5 kHz, levels R.bands) that builds up over R.rise s from
    // R.predelay and dies away in each band's R.rt60, scaled so each
    // channel's energy is about 1; then early reflections [delay s, gain,
    // pan -1 left to 1 right, surface lowpass Hz], each a copy of the sound
    // itself at that gain (the direct sound being 1), duller and without
    // its lowest octaves.
    function room(R, sr = 48000, seed = 1) {
        const rnd = rng(seed * 7919 + 4), tmax = R.predelay + Math.max(...R.rt60) * 1.1, n = Math.ceil(tmax * sr);
        const ch = [new Float32Array(n), new Float32Array(n)];
        const bands = [biquad('lowpass', 300, 0.7, sr), biquad('bandpass', 870, 0.4, sr), biquad('highpass', 2500, 0.7, sr)];
        // The lowest band starts at 90 Hz: a sub boom ringing on in the room is mud.
        const sub = biquad('highpass', 90, 0.7, sr), at = Math.round(R.predelay * sr), x = new Float32Array(n);
        for (const out of ch) {
            for (let b = 0; b < 3; b++) {
                for (let i = 0; i < n; i++) x[i] = rnd() * 2 - 1;
                filter(x, bands[b]); filter(x, bands[b]);
                if (b === 0) filter(x, sub);
                const tau = R.rt60[b] / 6.91;
                for (let i = at; i < n; i++) { const t = (i - at) / sr; out[i] += x[i] * (1 - Math.exp(-t / R.rise)) * Math.exp(-t / tau) * R.bands[b]; }
            }
        }
        // Tail to unit energy (per channel, on average), then the reflections on top.
        let e = 0;
        for (const out of ch) for (let i = 0; i < n; i++) e += out[i] * out[i];
        const k = 1 / Math.sqrt(e / 2);
        for (const out of ch) for (let i = 0; i < n; i++) out[i] *= k;
        ch.forEach((out, c) => {
            for (const [d, g, pan, f] of R.early) {
                // An impulse through the surface's lowpass, panned at equal
                // power; high-passed at 150 Hz, as within 15 ms the reflected
                // low boom would pile onto the shot's own and lift its peak.
                const w = Math.sqrt(1 + (c ? pan : -pan)), i0 = Math.round(d * sr), m = Math.round(0.012 * sr), y = new Float32Array(m);
                y[0] = 1;
                filter(y, biquad('lowpass', f, 0.7, sr));
                filter(y, biquad('highpass', 150, 0.7, sr));
                for (let i = 0; i < m && i0 + i < n; i++) out[i0 + i] += y[i] * g * w;
            }
        });
        return ch;
    }
    // For tools/ref/print.cjs: play a print (whole) and measure a sound with the same bank.
    function renderPrint(P, sr = 48000, seed = 1) {
        const x = new Float32Array(Math.ceil(printLen(P) * sr));
        addPrint(x, null, P, { gain: 1 }, sr, rng(seed * 7919 + 11));
        return x;
    }
    // Levels from measure() summed (power) over the blast (0-50 ms), the body
    // (to 150 ms), the tail (to 400 ms) and the rest: [window][band] dB.
    const WINDOWS = [[0, 0.05], [0.05, 0.15], [0.15, 0.4], [0.4, 1e9]];
    function windows(L, grid) {
        const T = frames(grid), steps = grid.flatMap(([step, count]) => Array(count).fill(step));
        return WINDOWS.map(([a, b]) => BANDS.map((_, k) => {
            let e = 0, w = 0;
            T.forEach((t, f) => { if (t >= a && t < b) { e += Math.pow(10, L[f][k] / 10) * steps[f]; w += steps[f]; } });
            return 10 * Math.log10(e / w + 1e-20);
        }));
    }
    return { render, room, has: name => !!SOUNDS[name], get names() { return Object.keys(SOUNDS); },
        print: { bands: BANDS, top: DB_TOP, frames, measure, windows, render: renderPrint } };
})();
