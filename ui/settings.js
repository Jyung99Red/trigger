// Player settings, kept in localStorage. Defaults come from gameConfig.settings
// (on a touch screen, with gameConfig.touch.settings over them).
const Settings = (() => {
    const KEY = 'trigger.settings.v1';
    let values = null;
    const listeners = [];

    const defaults = () => ({ ...gameConfig.settings, ...(Touch.on ? gameConfig.touch.settings : {}) });
    function load() {
        values = defaults();
        try { Object.assign(values, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) { /* storage blocked */ }
        return values;
    }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(values)); } catch (_) { /* storage blocked */ } }
    function get(k) { if (!values) load(); return values[k]; }
    function set(k, v) { if (!values) load(); values[k] = v; save(); for (const f of listeners) f(k, v); }
    function reset() { values = defaults(); save(); for (const k in values) for (const f of listeners) f(k, values[k]); }
    function onChange(f) { listeners.push(f); }

    // Attachments fitted at the mod bench ({ gunId: { slot: partId } }).
    function parts() { try { return JSON.parse(localStorage.getItem('trigger.parts') || '{}') || {}; } catch (_) { return {}; } }
    function setParts(p) { try { localStorage.setItem('trigger.parts', JSON.stringify(p)); } catch (_) { /* storage blocked */ } }

    // Best drill times survive reloads too.
    function best() { try { return +localStorage.getItem('trigger.drillBest') || 0; } catch (_) { return 0; } }
    function setBest(t) { try { localStorage.setItem('trigger.drillBest', String(t)); } catch (_) { /* storage blocked */ } }

    return { load, get, set, reset, onChange, best, setBest, parts, setParts };
})();
