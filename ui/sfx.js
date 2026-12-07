// Procedural sound with WebAudio, no sound files: layered gunshots (snap,
// crack, body, low punch, mechanism, tail into an outdoor reverb with the
// range walls' slap-back), reload and handling foley, footsteps, and hit
// feedback (rendered from recipes, as the shots: ui/sfx_synth.js). Sounds
// downrange arrive late, at the speed of sound. In the
// indoor range (setRoom) the outdoor tails fade out and each sound's send
// into the room's reverb (SfxSynth.room, gameConfig.audio.room) fades in.
const Sfx = (() => {
    let ctx = null, master = null, gunBus = null, revIn = null, noiseBuf = null, volume = 0.8;
    // The room: roomIn (the sends, times how far indoors) into its
    // convolver; outdoor (one minus that) on the outdoor tails and reverb.
    let roomIn = null, outdoor = null, roomK = 0, roomBuilt = false;
    const SPEED_OF_SOUND = 343;

    function unlock() {
        if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC({ latencyHint: 'interactive' });
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.18;
        master = ctx.createGain(); master.gain.value = volume;
        master.connect(comp); comp.connect(ctx.destination);

        // Gentle saturation on guns for grit.
        gunBus = ctx.createWaveShaper();
        const curve = new Float32Array(1024);
        for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8); }
        gunBus.curve = curve; gunBus.connect(master);
        outdoor = ctx.createGain(); outdoor.gain.value = 1 - roomK; outdoor.connect(master);
        roomIn = ctx.createGain(); roomIn.gain.value = roomK;
        buildRoom();

        // Outdoor reverb: a short diffuse tail plus reflections off the range walls.
        const sr = ctx.sampleRate, len = Math.floor(sr * 2.2), ir = ctx.createBuffer(2, len, sr);
        for (let c = 0; c < 2; c++) {
            const d = ir.getChannelData(c);
            for (let i = 0; i < len; i++) { const t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 3.4) * 0.35; }
            for (const [at, g] of [[0.085, 0.8], [0.13, 0.5], [0.21, 0.45], [0.34, 0.3], [0.52, 0.18]]) {
                const i0 = Math.floor((at + c * 0.007) * sr);
                for (let k = 0; k < 220; k++) d[i0 + k] += (Math.random() * 2 - 1) * g * Math.exp(-k / 60);
            }
        }
        const conv = ctx.createConvolver(); conv.buffer = ir;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
        const rg = ctx.createGain(); rg.gain.value = 0.55;
        revIn = ctx.createGain();
        revIn.connect(conv); conv.connect(lp); lp.connect(rg); rg.connect(outdoor);

        noiseBuf = ctx.createBuffer(1, sr * 2, sr);
        const nd = noiseBuf.getChannelData(0);
        for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
        startWorker();
        if (wanted.length) setTimeout(drain, 0);
    }
    function setVolume(v) { volume = v; if (master) master.gain.value = v; }
    const ready = () => ctx && ctx.state === 'running';

    // The room's reverb, once both the audio and the room's numbers are here.
    function buildRoom() {
        if (roomBuilt || !ctx || !syn.room) return;
        roomBuilt = true;
        const R = syn.room, ir = SfxSynth.room(R, ctx.sampleRate), b = ctx.createBuffer(2, ir[0].length, ctx.sampleRate);
        b.copyToChannel(ir[0], 0); b.copyToChannel(ir[1], 1);
        const conv = ctx.createConvolver(); conv.normalize = false; conv.buffer = b;
        const g = ctx.createGain(); g.gain.value = R.level;
        roomIn.connect(conv); conv.connect(g); g.connect(master);
    }
    // How far into the indoor range the listener is, 0 (outside) to 1.
    function setRoom(k) {
        if (k === roomK || Math.abs(k - roomK) < 1e-3 && k > 0 && k < 1) return;
        roomK = k;
        if (!ctx) return;
        roomIn.gain.setTargetAtTime(k, ctx.currentTime, 0.05);
        outdoor.gain.setTargetAtTime(1 - k, ctx.currentTime, 0.05);
    }
    // A sound's share of the room: a kind of sound in audio.room.send, or a
    // number. Nothing is sent outdoors, so the convolver idles there.
    function send(from, kind) {
        const amt = roomK > 1e-3 && syn.room ? (typeof kind === 'number' ? kind : syn.room.send[kind] || 0) : 0;
        if (!amt) return;
        const s = ctx.createGain(); s.gain.value = amt;
        from.connect(s); s.connect(roomIn);
    }

    // Sounds rendered from recipes (ui/sfx_synth.js) into buffers, a few
    // takes of each so repeats differ. preload() names them; they render
    // after unlock in a worker (ui/sfx_worker.js: a print takes a fifth of a
    // second), or where there is none one take per task, so the page never
    // stalls for long; a sound played before any take is ready renders here.
    // They carry their own outdoor room (echoes and reverb), kept apart from
    // the sound itself so that it can give way to the indoor one.
    const takes = {}, wanted = [], asked = {};
    let syn = { level: 1, takes: 3, pitch: 0, room: null }, worker = null;
    function buffer(x) {
        const b = ctx.createBuffer(1, x.length, ctx.sampleRate);
        b.copyToChannel(x, 0);
        return b;
    }
    function addTake(name, p) {
        (takes[name] || (takes[name] = [])).push({ dry: buffer(p.dry), tail: p.tail && buffer(p.tail) });
        return takes[name];
    }
    function renderTake(name) {
        asked[name] = (asked[name] || 0) + 1;
        return addTake(name, SfxSynth.render(name, ctx.sampleRate, asked[name], true));
    }
    function startWorker() {
        try {
            // With the page's query (a cache-buster), which the worker hands
            // on to its scripts, so it never renders from an older synth.
            const s = document.querySelector('script[src*="ui/sfx.js"]');
            worker = new Worker('ui/sfx_worker.js' + (s ? new URL(s.src).search : ''));
            worker.onmessage = e => addTake(e.data.name, e.data);
            // No worker after all: the takes not yet back render here.
            worker.onerror = () => {
                worker = null;
                for (const n in asked) asked[n] = takes[n] ? takes[n].length : 0;
                setTimeout(drain, 0);
            };
        } catch (err) { worker = null; }
    }
    function drain() {
        if (!ctx) return;
        if (worker) {
            for (const name of wanted) while ((asked[name] || 0) < syn.takes) {
                asked[name] = (asked[name] || 0) + 1;
                worker.postMessage({ name, sr: ctx.sampleRate, seed: asked[name] });
            }
            return;
        }
        const name = wanted.find(n => (asked[n] || 0) < syn.takes);
        if (!name) return;
        renderTake(name);
        setTimeout(drain, 0);
    }
    function preload(names, opts = {}) {
        syn = Object.assign(syn, opts);
        for (const n of names) if (SfxSynth.has(n) && !wanted.includes(n)) wanted.push(n);
        if (ctx) { buildRoom(); setTimeout(drain, 0); }
    }
    // room: the sound's kind for the room's sends (audio.room.send); rate:
    // played that much faster (higher); lp: through a lowpass at that many
    // Hz (a sound from far off, the air taking its highs); pan: -1 left ..
    // 1 right (the dry sound only).
    function play(name, { db = 0, delay = 0, room = 'foley', rate = 1, lp = 0, pan = 0 } = {}) {
        if (!ready() || !SfxSynth.has(name)) return;
        const list = takes[name] && takes[name].length ? takes[name] : renderTake(name);
        const take = list[Math.floor(Math.random() * list.length)], t = ctx.currentTime + 0.003 + Math.max(0, delay);
        const r = rate * (syn.pitch ? 1 + (Math.random() * 2 - 1) * syn.pitch : 1), vol = syn.level * Math.pow(10, db / 20);
        // Each part through its own lowpass (if any) into its gain.
        const into = (node, gain) => {
            if (!(lp && lp < 18000)) { node.connect(gain); return; }
            const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.6;
            node.connect(f); f.connect(gain);
        };
        const src = ctx.createBufferSource();
        src.buffer = take.dry; src.playbackRate.value = r;
        const g = ctx.createGain(); g.gain.value = vol;
        into(src, g);
        if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = M.clamp(pan, -1, 1); g.connect(p); p.connect(master); }
        else g.connect(master);
        send(g, room);
        src.start(t);
        // The outdoor tail, unless all the way indoors.
        if (take.tail && roomK < 0.999) {
            const ts = ctx.createBufferSource();
            ts.buffer = take.tail; ts.playbackRate.value = r;
            const tg = ctx.createGain(); tg.gain.value = vol;
            into(ts, tg); tg.connect(outdoor);
            ts.start(t);
        }
    }

    // A gain node into `to` (master by default), panned, with optional
    // outdoor reverb send, and its share of the room (room: a kind of sound
    // in audio.room.send, or a number; 0 for what only the player hears).
    function out(vol = 1, { pan = 0, rev = 0, to = null, room = 'world' } = {}) {
        const g = ctx.createGain(); g.gain.value = vol;
        let node = g;
        if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); node = p; }
        node.connect(to || master);
        if (rev) { const s = ctx.createGain(); s.gain.value = rev; g.connect(s); s.connect(revIn); }
        send(node, room);
        return g;
    }
    function noise(dest, t, dur, { type = 'bandpass', freq = 1000, q = 1, gain = 1, attack = 0.002, sweep = 0, rate = 1 } = {}) {
        const src = ctx.createBufferSource(); src.buffer = noiseBuf;
        src.playbackRate.value = rate * (0.9 + Math.random() * 0.2);
        const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
        if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(30, sweep), t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(f); f.connect(g); g.connect(dest);
        src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
    }
    function tone(dest, t, dur, { type = 'sine', freq = 440, to = 0, gain = 0.5, attack = 0.002 } = {}) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
        if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
    }
    // A short metallic click: two resonant noise bursts.
    function clack(dest, t, freq, gain, dur = 0.03) {
        noise(dest, t, dur, { freq, q: 7, gain });
        noise(dest, t, dur * 0.6, { type: 'highpass', freq: freq * 1.6, gain: gain * 0.6 });
    }

    // AKM: deep and loud with a long tail; M4A1: sharper, tighter; MP5: a light
    // 9 mm snap; shotgun: a boom; M700: a heavy .308 crack with a long tail.
    const GUN = {
        akm: { crack: 2500, body: 780, bodyDur: 0.16, punch: 120, punchDur: 0.15, sub: 0.75, tail: 0.7, mech: 3500, gain: 0.82, rev: 0.48 },
        m4a1: { crack: 3300, body: 1080, bodyDur: 0.11, punch: 165, punchDur: 0.1, sub: 0.4, tail: 0.5, mech: 4700, gain: 0.68, rev: 0.38 },
        mp5: { crack: 3600, body: 1300, bodyDur: 0.08, punch: 185, punchDur: 0.08, sub: 0.3, tail: 0.38, mech: 5200, gain: 0.56, rev: 0.3 },
        shotgun: { crack: 1700, body: 520, bodyDur: 0.3, punch: 78, punchDur: 0.32, sub: 1.3, tail: 1.1, mech: 0, gain: 1.0, rev: 0.6 },
        m700: { crack: 2200, body: 600, bodyDur: 0.25, punch: 96, punchDur: 0.27, sub: 1.05, tail: 1.35, mech: 0, gain: 0.97, rev: 0.66 },
        pistol: { crack: 3700, body: 1350, bodyDur: 0.08, punch: 190, punchDur: 0.08, sub: 0.3, tail: 0.45, mech: 5400, gain: 0.62, rev: 0.32 }
    };
    function gun(kind) {
        if (!ready()) return;
        const p = GUN[kind] || GUN.m4a1, t = ctx.currentTime + 0.003, k = 0.96 + Math.random() * 0.08;
        const d = out(p.gain, { rev: p.rev, to: gunBus, room: 'shot' });
        noise(d, t, 0.008, { type: 'highpass', freq: 5500, gain: 0.9, attack: 0.0005 });
        noise(d, t, 0.045, { freq: p.crack * k, q: 0.9, gain: 0.85, attack: 0.0008 });
        noise(d, t, p.bodyDur, { type: 'lowpass', freq: p.body * k, gain: 1.0, sweep: p.body * 0.35, attack: 0.001 });
        tone(d, t, p.punchDur, { freq: p.punch * k, to: 42, gain: 1.1, attack: 0.001 });
        tone(d, t, 0.18 * (0.6 + p.sub), { freq: 58, to: 30, gain: 0.55 * p.sub, attack: 0.002 });
        if (p.mech) clack(d, t + 0.012, p.mech * k, 0.12, 0.018);
        noise(d, t + 0.01, p.tail, { type: 'lowpass', freq: 1500, sweep: 260, gain: 0.22, attack: 0.015 });
    }
    function dry() {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.5, { room: 'foley' });
        clack(d, t, 3800, 0.5, 0.02);
        clack(d, t + 0.03, 2400, 0.25, 0.015);
    }

    // Handling foley.
    // Pump: rack back (fwd false) and slam home (fwd true).
    function pump(fwd) {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.7, { room: 'foley' });
        if (!fwd) {
            noise(d, t, 0.09, { freq: 1500, q: 1.6, gain: 0.45, sweep: 900 });
            clack(d, t + 0.06, 1900, 0.75, 0.04);
            tone(d, t + 0.06, 0.06, { freq: 160, to: 90, gain: 0.3 });
        } else {
            noise(d, t, 0.07, { freq: 1100, q: 1.6, gain: 0.4, sweep: 1900 });
            clack(d, t + 0.05, 2400, 0.9, 0.045);
            tone(d, t + 0.05, 0.07, { freq: 200, to: 100, gain: 0.35 });
        }
    }
    // A shell pushed into a shotgun tube, or (round) a rifle cartridge pressed
    // down into a magazine through the open bolt: a brighter, smaller click.
    function shellIn(round) {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.55, { room: 'foley' });
        if (round) {
            noise(d, t, 0.03, { freq: 4200, q: 3, gain: 0.25, sweep: 2600 });
            clack(d, t + 0.03, 5200, 0.45, 0.015);
            clack(d, t + 0.05, 3600, 0.3, 0.015);
            return;
        }
        noise(d, t, 0.05, { freq: 2600, q: 2, gain: 0.3, sweep: 1500 });
        clack(d, t + 0.04, 3000, 0.55, 0.03);
        tone(d, t + 0.04, 0.04, { freq: 260, to: 150, gain: 0.2 });
    }
    function magOut(kind) {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.55, { room: 'foley' }), pistol = kind === 'pistol';
        clack(d, t, pistol ? 4200 : 3200, 0.45);
        noise(d, t + 0.02, 0.12, { freq: 1800, q: 1.5, gain: 0.25, sweep: 700 });
    }
    function magIn(kind) {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.65, { room: 'foley' }), pistol = kind === 'pistol';
        noise(d, t, 0.06, { freq: 1500, q: 1.2, gain: 0.2, sweep: 2600 });
        clack(d, t + 0.05, pistol ? 3600 : 2600, 0.7, 0.035);
        tone(d, t + 0.05, 0.06, { freq: 180, to: 90, gain: 0.35 });
        clack(d, t + 0.09, 4500, 0.25, 0.015);
    }
    function bolt(kind) {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.65, { room: 'foley' }), pistol = kind === 'pistol';
        if (!pistol) { noise(d, t, 0.07, { freq: 2200, q: 2, gain: 0.3, sweep: 3600 }); clack(d, t + 0.06, 2900, 0.55); }
        clack(d, t + (pistol ? 0 : 0.11), pistol ? 3300 : 2300, 0.8, 0.04);
        tone(d, t + (pistol ? 0 : 0.11), 0.05, { freq: 220, to: 110, gain: 0.3 });
    }
    function cycleBack() {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.6, { room: 'foley' });
        clack(d, t, 2600, 0.45);
        noise(d, t + 0.02, 0.08, { freq: 2000, q: 2, gain: 0.3, sweep: 1200 });
        clack(d, t + 0.1, 3400, 0.3, 0.02);
    }
    function cycleFwd() {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.6, { room: 'foley' });
        noise(d, t, 0.07, { freq: 1400, q: 2, gain: 0.3, sweep: 2400 });
        clack(d, t + 0.07, 2200, 0.7, 0.04);
        clack(d, t + 0.13, 3000, 0.4, 0.02);
    }
    function holster() {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.35, { room: 'foley' });
        noise(d, t, 0.18, { type: 'lowpass', freq: 900, gain: 0.35, attack: 0.04 });
        clack(d, t + 0.08, 3000, 0.12, 0.02);
    }
    function draw(kind) {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.45, { room: 'foley' });
        noise(d, t, 0.16, { type: 'lowpass', freq: 1100, gain: 0.35, attack: 0.03 });
        clack(d, t + 0.1, kind === 'pistol' ? 3800 : 2800, 0.3, 0.025);
        clack(d, t + 0.16, 4500, 0.12, 0.015);
    }
    function ads(on) {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.22, { room: 'foley' });
        noise(d, t, on ? 0.12 : 0.1, { type: 'lowpass', freq: on ? 1300 : 900, gain: 0.35, attack: 0.03 });
        if (on) clack(d, t + 0.07, 3600, 0.06, 0.012);
    }
    // A footstep, the player's own; another's (pan given, -1 left .. 1
    // right): `db` quieter, in the world.
    function step(sprint, { db = 0, pan = null } = {}) {
        if (!ready()) return;
        const own = pan === null, g = Math.pow(10, db / 20);
        const t = ctx.currentTime, d = out((sprint ? 0.32 : 0.22) * g, { pan: own ? (Math.random() - 0.5) * 0.2 : pan, room: own ? 'foley' : 'world' });
        noise(d, t, sprint ? 0.09 : 0.07, { type: 'lowpass', freq: 600 + Math.random() * 300, gain: 0.8 });
        noise(d, t, 0.03, { freq: 2600 + Math.random() * 900, q: 2, gain: 0.18 });
        if (sprint) clack(d, t + 0.02, 3800, 0.04, 0.015);
    }
    function jump() {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.3, { room: 'foley' });
        noise(d, t, 0.12, { type: 'lowpass', freq: 800, gain: 0.5, attack: 0.02 });
    }
    function land(speed) {
        if (!ready()) return;
        const t = ctx.currentTime, k = Math.min(1, speed / 7), d = out(0.3 + 0.4 * k, { room: 'foley' });
        noise(d, t, 0.12, { type: 'lowpass', freq: 500, gain: 0.9 });
        tone(d, t, 0.1, { freq: 90, to: 45, gain: 0.5 * k + 0.1 });
        clack(d, t + 0.02, 3200, 0.08, 0.02);
    }
    function breath(kind) {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(kind === 'gasp' ? 0.4 : 0.22, { room: 'foley' });
        const dur = kind === 'in' ? 0.35 : kind === 'out' ? 0.5 : 0.9;
        noise(d, t, dur, { freq: kind === 'in' ? 1800 : 1200, q: 0.8, gain: 0.5, attack: dur * 0.4, sweep: kind === 'in' ? 2600 : 700 });
    }

    // Hit feedback (the shooter's ears: no delay, dry): a knock with weight
    // (rendered, ui/sfx_synth.js), a heavier thud for a head, heavier and
    // doubled on a kill.
    function hitmark(zone, kill) {
        if (!ready()) return;
        const H = syn.hit || {};
        if (kill) play('hitKill', { db: H.kill || 0, room: 0 });
        if (zone === 'head') play('hitHead', { db: (H.head || 0) + (kill ? -5 : 0), room: 0 });
        else if (!kill) play('hitBody', { db: H.body || 0, room: 0 });
    }
    // Being hit: a dull thump through the body, heavier for k up to 1 (a kill).
    function hurt(k = 0.5) {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.7, { room: 0 });
        tone(d, t, 0.16 + 0.1 * k, { freq: 90, to: 42, gain: 0.45 + 0.5 * k });
        noise(d, t, 0.09, { type: 'lowpass', freq: 650, gain: 0.3 + 0.35 * k });
        noise(d, t, 0.025, { freq: 2400, q: 2, gain: 0.14 });
    }
    // The sound of the bullet arriving, heard after dist / speed of sound,
    // quieter (audio.impact.fall dB a doubling of distance past `near` m) and
    // duller (lowpass) farther off. mat: what it struck; look: its surface
    // (the indoor range's acoustic ceiling and baffles are soft). Steel
    // here is sheet metal (a car); a target plate rings instead (steel).
    const IMPACT = { soldier: 'impactFlesh', dummy: 'impactDummy', popup: 'impactBoard', wood: 'impactWood', concrete: 'impactConcrete', dirt: 'impactDirt', steel: 'impactMetal' };
    const farDb = (dist, I) => -I.fall * Math.log2(Math.max(1, dist / I.near));
    const farLp = (dist, I) => I.air / (1 + dist / I.airDist);
    function impact(mat, dist, look) {
        if (!ready()) return;
        const I = syn.impact;
        if (!I || dist > I.far) return;
        const name = look === 'ceiling' || look === 'baffle' ? 'impactSoft' : IMPACT[mat] || 'impactDirt';
        play(name, { db: I.db + farDb(dist, I), delay: dist / SPEED_OF_SOUND, room: 'world', lp: farLp(dist, I) });
    }
    // Another's bullet striking d m from the head, on side `pan` (-1 left
    // .. 1 right): the sharp snap over the impact's own sound (audio.impact.snap).
    function snap(d, pan) {
        const S = syn.impact && syn.impact.snap;
        if (!ready() || !S || d > S.near) return;
        play('impactSnap', { db: S.db - S.fall * Math.log2(Math.max(1, d / S.close)), pan: pan * S.pan, delay: d / SPEED_OF_SOUND, room: 'world' });
    }
    // A bullet going by d m from the head, on side `pan` (-1 left .. 1
    // right), heard `delay` s from now (audio.whiz).
    function whiz(d, pan, delay = 0) {
        const W = syn.whiz;
        if (!W) return;
        play('whiz', { db: W.db - 20 * Math.log10(Math.max(1, d / W.close)), pan: pan * W.pan, delay, room: 'world' });
    }
    // A steel plate struck: its ring, lower for a bigger plate (size, its
    // half width; the rendered ring is a 0.25 m one), louder for a heavier
    // blow (energy, the blow's damage over audio.impact.steel.ref; a shotgun's
    // pellets add up), heard late and duller far off as above.
    function steel(dist, size = 0.25, energy = 1) {
        if (!ready()) return;
        const I = syn.impact;
        if (!I) return;
        const S = I.steel, e = M.clamp(Math.log2(Math.max(1e-3, energy)) * S.energyDb, S.energyRange[0], S.energyRange[1]);
        play('steelRing', { db: S.db + e + farDb(dist, I) * S.fall, delay: dist / SPEED_OF_SOUND, room: 'world',
            rate: Math.pow(0.25 / size, S.sizePitch), lp: farLp(dist, I) });
    }
    function popup(up, dist) {
        if (!ready()) return;
        const t = ctx.currentTime + dist / SPEED_OF_SOUND, d = out(0.35 * Math.max(0.2, 1 - dist / 60));
        if (up) { noise(d, t, 0.15, { freq: 900, q: 3, gain: 0.3, sweep: 1400 }); clack(d, t + 0.13, 1600, 0.4); }
        else clack(d, t, 900, 0.6, 0.06);
    }
    function beep(freq, dur = 0.12, room = 'world') {
        if (!ready()) return;
        const t = ctx.currentTime, d = out(0.3, { room });
        tone(d, t, dur, { type: 'square', freq, gain: 0.25, attack: 0.004 });
    }
    function ui() { beep(1400, 0.04, 0); }

    return { get state() { return ctx ? ctx.state : 'none'; }, get room() { return roomK; }, unlock, setVolume, setRoom, preload, play, gun, dry, pump, shellIn, magOut, magIn, bolt, cycleBack, cycleFwd, holster, draw, ads, step, jump, land, breath, hitmark, hurt, impact, snap, whiz, steel, popup, beep, ui };
})();
