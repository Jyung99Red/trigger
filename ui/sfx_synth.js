// Procedural sound as sample arrays: pure maths, no WebAudio, so Node can
// render it too (tests, and A/B previews against the reference clips). Sfx
// turns each sound into a few AudioBuffers once and plays copies of them.
//
// A sound is a recipe: layers placed in time (seconds from its start),
//   noise   filtered noise { at, type: lowpass | highpass | bandpass, f, q,
//           attack, decay, gain, order (filter passes) }
//   modes   struck metal, damped sines { at, modes: [[freq, decay, gain]] }
//   thump   a falling sine { at, f0, f1, sweep, decay, gain }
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
    // The M700 (.308), from its reference clip (1:00:06 on, the same range),
    // deep, near a blast: shaped against the clip itself (the AKM, which
    // the other guns are matched through, is brighter than its own clip),
    // so from 15 to 100 ms 63-250 Hz stand as high against 1 kHz as in the
    // clip and 2-8 kHz stay low. A punch (120-250 Hz) and a pitched thump,
    // the same in every take; then a sub boom and a low rumble (90-130 Hz)
    // swelling over 50-150 ms and rolling on, below the foley's band. The
    // long layers are filtered twice: one pass leaks noise up to 8 kHz,
    // which read as fizz in the tail.
    const M700_OUT_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 1500, q: 0.7, attack: 0.0002, decay: 0.003, gain: 0.7 },
        { k: 'noise', at: 0, type: 'bandpass', f: 3500, q: 0.4, attack: 0.0005, decay: 0.022, gain: 3.2 },
        { k: 'noise', at: 0.001, type: 'bandpass', f: 1300, q: 0.9, attack: 0.001, decay: 0.085, gain: 4.5, order: 2 },
        { k: 'noise', at: 0.001, type: 'highpass', f: 5000, q: 0.7, attack: 0.001, decay: 0.012, gain: 0.18 },
        { k: 'noise', at: 0.001, type: 'bandpass', f: 700, q: 0.4, attack: 0.001, decay: 0.05, gain: 3.8, order: 2 },
        { k: 'noise', at: 0, type: 'bandpass', f: 220, q: 0.7, attack: 0.0006, decay: 0.04, gain: 30, order: 2 },
        { k: 'noise', at: 0, type: 'bandpass', f: 120, q: 0.8, attack: 0.004, decay: 0.05, gain: 20, order: 2 },
        { k: 'noise', at: 0.003, type: 'bandpass', f: 450, q: 0.5, attack: 0.004, decay: 0.1, gain: 5.5, order: 2 },
        { k: 'thump', at: 0.006, f0: 130, f1: 55, sweep: 0.025, decay: 0.07, gain: 1.5 },
        { k: 'thump', at: 0.006, f0: 100, f1: 45, sweep: 0.06, decay: 0.13, gain: 0.6 },
        { k: 'noise', at: 0.03, type: 'lowpass', f: 90, q: 0.7, attack: 0.11, decay: 0.2, gain: 6, order: 2 },
        { k: 'noise', at: 0.01, type: 'bandpass', f: 130, q: 0.8, attack: 0.04, decay: 0.12, gain: 7, order: 2 }
    ];
    // The M870 (12 gauge), from its reference clip (07:21 on, the same
    // range), deep as the M700: the low end centred higher (125 Hz rather
    // than 63), a mid blast (0.5-1 kHz) from the start, the highs coming
    // 10-20 ms later and kept low, then the same sub boom and rumble,
    // louder.
    const M870_OUT_LAYERS = [
        { k: 'noise', at: 0, type: 'highpass', f: 1500, q: 0.7, attack: 0.0002, decay: 0.002, gain: 0.25 },
        { k: 'noise', at: 0, type: 'bandpass', f: 700, q: 0.4, attack: 0.0006, decay: 0.03, gain: 6, order: 2 },
        { k: 'noise', at: 0.001, type: 'bandpass', f: 1300, q: 0.9, attack: 0.002, decay: 0.085, gain: 3.2, order: 2 },
        { k: 'noise', at: 0.011, type: 'bandpass', f: 3500, q: 0.5, attack: 0.006, decay: 0.02, gain: 3.2 },
        { k: 'noise', at: 0.012, type: 'highpass', f: 5000, q: 0.7, attack: 0.006, decay: 0.01, gain: 0.35 },
        { k: 'noise', at: 0, type: 'bandpass', f: 180, q: 0.7, attack: 0.0008, decay: 0.035, gain: 17, order: 2 },
        { k: 'noise', at: 0, type: 'bandpass', f: 120, q: 1.0, attack: 0.001, decay: 0.012, gain: 20, order: 2 },
        { k: 'noise', at: 0.002, type: 'bandpass', f: 380, q: 0.5, attack: 0.004, decay: 0.09, gain: 4.5, order: 2 },
        { k: 'thump', at: 0.001, f0: 130, f1: 70, sweep: 0.03, decay: 0.06, gain: 1.3 },
        { k: 'thump', at: 0.006, f0: 100, f1: 45, sweep: 0.06, decay: 0.14, gain: 0.3 },
        { k: 'noise', at: 0.03, type: 'lowpass', f: 90, q: 0.7, attack: 0.12, decay: 0.2, gain: 7.5, order: 2 },
        { k: 'noise', at: 0.01, type: 'bandpass', f: 130, q: 0.8, attack: 0.04, decay: 0.12, gain: 7, order: 2 }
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
    const SOUNDS = {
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
        // Outdoors like the rifles, heavier than the AKM: as loud a peak but
        // a louder first 50 ms and a far fuller 50-150 ms, driven hard
        // (crest: every take as loud), the far echoes soft and dark. From
        // 0.25 s everything above 250 Hz is 25 dB under the peak, clear of
        // the bolt and the pump (the clip's strong reflections, from its
        // hall, rattled on under them); only the low rumble rolls on.
        m700Shot: {
            layers: M700_OUT_LAYERS, drive: 2.6, norm: 3, crest: 3.8,
            echoes: [[0.21, 0.1, 600], [0.48, 0.07, 450]],
            reverb: { rt60: 1.5, damp: 1500, mix: 0.25, hp: 250 },
            gain: 0.68
        },
        m870Shot: {
            layers: M870_OUT_LAYERS, drive: 2.6, norm: 3, crest: 3.8,
            echoes: [[0.21, 0.1, 500], [0.48, 0.07, 400]],
            reverb: { rt60: 1.5, damp: 1400, mix: 0.25, hp: 150 },
            gain: 0.68
        },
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
        if (L.k === 'modes') return L.at + Math.max(...L.modes.map(m => m[1])) * 7 + 0.001;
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
    function addModes(out, L, sr, rnd, jit) {
        const at = Math.round((L.at + jit) * sr), atk = 0.0003;
        for (const [f0, decay, g] of L.modes) {
            const f = f0 * (0.98 + rnd() * 0.04), ph = rnd() * Math.PI * 2, n = Math.ceil((atk + decay * 7) * sr), w = 2 * Math.PI * f / sr;
            for (let i = 0; i < n && at + i < out.length; i++) out[at + i] += Math.sin(ph + w * i) * env(i / sr, atk, decay) * g;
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
        let len = Math.max(...S.layers.map(layerLen)) + 0.004;
        if (S.echoes) len += Math.max(...S.echoes.map(e => e[0]));
        if (S.reverb) len += S.reverb.rt60;
        const n = Math.ceil(len * sr), dry = new Float32Array(n);
        for (const L of S.layers) {
            const jit = L.at > 0.05 ? (rnd() - 0.5) * 0.01 : 0;
            if (L.k === 'noise') addNoise(dry, L, sr, rnd, jit);
            else if (L.k === 'modes') addModes(dry, L, sr, rnd, jit);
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
        }
        const g = S.gain === undefined ? 1 : S.gain;
        let tail = null;
        if (S.echoes || S.reverb) {
            tail = new Float32Array(n);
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
    return { render, room, has: name => !!SOUNDS[name], get names() { return Object.keys(SOUNDS); } };
})();
