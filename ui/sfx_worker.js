// Renders the synth sounds (ui/sfx_synth.js) off the page for ui/sfx.js:
// { name, sr, seed } in, { name, dry, tail } (SfxSynth.render in parts) out.
importScripts('sfx_prints.js', 'sfx_synth.js');
onmessage = e => {
    const { name, sr, seed } = e.data, p = SfxSynth.render(name, sr, seed, true);
    postMessage({ name, dry: p.dry, tail: p.tail }, p.tail ? [p.dry.buffer, p.tail.buffer] : [p.dry.buffer]);
};
