// Player settings, kept in localStorage. Defaults come from gameConfig.settings
// (on a touch screen, with gameConfig.touch.settings over them).
const Settings = (() => {
    const KEY = 'trigger.settings.v1';
    let values = null;
    const listeners = [];

    const defaults = () => ({ ...gameConfig.settings, ...(Touch.on ? gameConfig.touch.settings : {}) });
    // Settings kept before version 2 hold the old defaults for aim and
    // sprint (hold) as if chosen, before version 3 the lean's: they give
    // way to the new ones (toggle) once. Before version 4 a touch screen
    // started on low quality: it gives way to medium once.
    const VERSION = 4;
    function load() {
        values = defaults();
        try {
            const kept = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
            if ((kept._v || 1) < 2) { delete kept.adsMode; delete kept.sprintMode; }
            if ((kept._v || 1) < 3) delete kept.leanMode;
            if ((kept._v || 1) < 4 && Touch.on) delete kept.quality;
            delete kept._v;
            Object.assign(values, kept);
        } catch (_) { /* storage blocked */ }
        return values;
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify({ ...values, _v: VERSION })); } catch (_) { /* storage blocked */ } }
    function get(k) { if (!values) load(); return values[k]; }
    function set(k, v) { if (!values) load(); values[k] = v; save(); for (const f of listeners) f(k, v); }
    // (The map played on is a choice, not a setting: it stays.)
    function reset() { values = { ...defaults(), map: get('map') }; save(); for (const k in values) for (const f of listeners) f(k, values[k]); }
    function onChange(f) { listeners.push(f); }

    // Attachments fitted at the mod bench ({ gunId: { slot: partId } }).
    function parts() { try { return JSON.parse(localStorage.getItem('trigger.parts') || '{}') || {}; } catch (_) { return {}; } }
    function setParts(p) { try { localStorage.setItem('trigger.parts', JSON.stringify(p)); } catch (_) { /* storage blocked */ } }

    // Best drill times survive reloads too.
    function best() { try { return +localStorage.getItem('trigger.drillBest') || 0; } catch (_) { return 0; } }
    function setBest(t) { try { localStorage.setItem('trigger.drillBest', String(t)); } catch (_) { /* storage blocked */ } }

    return { load, get, set, reset, onChange, best, setBest, parts, setParts };
})();
