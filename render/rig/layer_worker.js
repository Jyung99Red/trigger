// Builds Humanoid layers off the page (Humanoid.pool). The first message
// lists the scripts to load (sdf.js, humanoid.js, the game's builder); then
// { id, lib, args } builds lib.layer(...args) -> { sk, nodes, o } and posts
// back { id, layer } (Humanoid.build's result, its arrays handed over).
const libs = {};
onmessage = e => {
    const d = e.data;
    if (d.scripts) { importScripts(...d.scripts); return; }
    try {
        // The builders are top-level consts, not properties of self.
        if (!/^[A-Za-z_$][\w$]*$/.test(d.lib)) throw new Error('bad lib ' + d.lib);
        const lib = libs[d.lib] || (libs[d.lib] = new Function('return ' + d.lib)());
        const { sk, nodes, o } = lib.layer(...d.args);
        const layer = Humanoid.build(sk, nodes, o);
        layer.materials = o.materials || {};
        postMessage({ id: d.id, layer }, Humanoid.buffers(layer));
    } catch (err) {
        postMessage({ id: d.id, error: String((err && err.stack) || err) });
    }
};
