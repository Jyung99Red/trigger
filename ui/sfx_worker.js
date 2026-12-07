// Renders the synth sounds (ui/sfx_synth.js) off the page for ui/sfx.js:
// { name, sr, seed } in, { name, dry, tail } (SfxSynth.render in parts) out.
// Its scripts load with its own query (the page's cache-buster), so a cached
// older synth never answers for a newer page.
importScripts('sfx_prints.js' + location.search, 'sfx_synth.js' + location.search);
onmessage = e => {
    const { name, sr, seed } = e.data, p = SfxSynth.render(name, sr, seed, true);
    postMessage({ name, dry: p.dry, tail: p.tail }, p.tail ? [p.dry.buffer, p.tail.buffer] : [p.dry.buffer]);
};
