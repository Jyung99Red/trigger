// Keyboard and mouse under pointer lock (raw, unaccelerated mouse where the
// browser allows it). Quick presses are latched until the next frame reads
// them, so a click shorter than a frame still fires. Hold/toggle modes for
// aim, sprint, crouch and lean come from Settings. On a touch screen the
// on-screen controls (ui/touch.js) are merged in.
const Input = (() => {
    const keys = new Set();
    const edge = { firePressed: false, jump: false, reload: false, swap: false, inspect: false, slot: -1, cycle: 0 };
    let canvas = null, mouseL = false, mouseR = false, lookX = 0, lookY = 0, rawOk = false;
    let adsOn = false, sprintOn = false, crouchOn = false, wheelT = 0;
    // Lean: the side toggled on (toggle mode), or the last of Q / E pressed (held).
    let leanOn = 0, leanLast = 0;
    // scoped: whether the gun in hand has a scope (Shift holds breath there).
    let handlers = { onLockChange() {}, onKey() {}, scoped: () => false };

    const locked = () => document.pointerLockElement === canvas;

    function init(el, h) {
        canvas = el; handlers = { ...handlers, ...h };
        window.addEventListener('keydown', e => {
            if (!locked()) return;
            if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault();
            if (e.repeat) return;
            keys.add(e.code);
            switch (e.code) {
                case 'Space': edge.jump = true; break;
                case 'KeyR': edge.reload = true; break;
                case 'KeyX': edge.swap = true; break;
                case 'KeyQ': leanLast = -1; if (Settings.get('leanMode') === 'toggle') leanOn = leanOn === -1 ? 0 : -1; break;
                case 'KeyE': leanLast = 1; if (Settings.get('leanMode') === 'toggle') leanOn = leanOn === 1 ? 0 : 1; break;
                case 'KeyI': edge.inspect = true; break;
                case 'Digit1': edge.slot = 0; break;
                case 'Digit2': edge.slot = 1; break;
                case 'Digit3': edge.slot = 2; break;
                case 'Digit4': edge.slot = 3; break;
                case 'Digit5': edge.slot = 4; break;
                case 'Digit6': edge.slot = 5; break;
                case 'ShiftLeft': case 'ShiftRight': shiftDown(); break;
                case 'KeyC': if (Settings.get('crouchMode') === 'toggle') crouchOn = !crouchOn; break;
            }
            handlers.onKey(e.code);
        });
        window.addEventListener('keyup', e => keys.delete(e.code));
        window.addEventListener('blur', () => { keys.clear(); mouseL = mouseR = false; });

        document.addEventListener('mousemove', e => {
            if (!locked()) return;
            // Some browsers report a huge jump now and then under pointer lock.
            const lim = gameConfig.look.spikeCounts;
            if (Math.abs(e.movementX) > lim || Math.abs(e.movementY) > lim) return;
            lookX += e.movementX; lookY += e.movementY;
        });
        document.addEventListener('mousedown', e => {
            if (!locked()) return;
            if (e.button === 0) { mouseL = true; edge.firePressed = true; }
            // Aiming ends a toggled sprint.
            if (e.button === 2) { mouseR = true; sprintOn = false; if (Settings.get('adsMode') === 'toggle') adsOn = !adsOn; }
        });
        document.addEventListener('mouseup', e => {
            if (e.button === 0) mouseL = false;
            if (e.button === 2) mouseR = false;
        });
        document.addEventListener('contextmenu', e => e.preventDefault());
        window.addEventListener('wheel', e => {
            if (!locked()) return;
            const now = performance.now();
            if (now - wheelT < 90 || !e.deltaY) return;
            wheelT = now; edge.cycle = e.deltaY > 0 ? 1 : -1;
        }, { passive: true });
        document.addEventListener('pointerlockchange', () => {
            if (!locked()) { keys.clear(); mouseL = mouseR = false; adsOn = sprintOn = false; leanOn = 0; }
            handlers.onLockChange(locked());
        });
        // A stray Ctrl+W while playing asks before closing the tab.
        window.addEventListener('beforeunload', e => { if (locked()) { e.preventDefault(); e.returnValue = ''; } });
    }

    function lock() {
        try {
            const p = canvas.requestPointerLock({ unadjustedMovement: true });
            if (p && p.then) {
                p.then(() => { rawOk = true; }).catch(() => {
                    rawOk = false;
                    try { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (_) { /* not allowed now */ }
                });
            }
        } catch (_) {
            try { canvas.requestPointerLock(); } catch (__) { /* not allowed now */ }
        }
    }
    function unlock() { if (locked()) document.exitPointerLock(); }

    // Mouse counts since the last call.
    function takeLook() { const r = { dx: lookX, dy: lookY }; lookX = lookY = 0; return r; }

    // The input for one simulation step; quick presses are cleared after.
    function read() {
        const k = c => keys.has(c);
        const f = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0), s = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
        if (sprintOn && f <= 0) sprintOn = false;
        const shift = k('ShiftLeft') || k('ShiftRight');
        const inp = {
            move: { f, s },
            sprint: Settings.get('sprintMode') === 'toggle' ? sprintOn || (adsHeld() && shift) : shift,
            crouch: Settings.get('crouchMode') === 'toggle' ? crouchOn : k('KeyC'),
            ads: adsHeld(),
            lean: leanHeld(),
            fire: mouseL,
            firePressed: edge.firePressed, jump: edge.jump, reload: edge.reload, swap: edge.swap, inspect: edge.inspect, slot: edge.slot, cycle: edge.cycle
        };
        edge.firePressed = edge.jump = edge.reload = edge.swap = edge.inspect = false; edge.slot = -1; edge.cycle = 0;
        // The on-screen controls of a touch screen (ui/touch.js).
        return Touch.apply(inp);
    }
    function adsHeld() { return Settings.get('adsMode') === 'toggle' ? adsOn : mouseR; }
    // Shift: in a scope, hold breath (held, whatever the sprint mode);
    // otherwise sprint, which lets go of a toggled aim first.
    function shiftDown() {
        if (adsHeld() && handlers.scoped()) return;
        if (adsOn) adsOn = false;
        if (Settings.get('sprintMode') === 'toggle') sprintOn = !sprintOn;
    }
    // -1 left, 0, 1 right; holding both, the one pressed last.
    function leanHeld() {
        if (Settings.get('leanMode') === 'toggle') return leanOn;
        const q = keys.has('KeyQ'), e = keys.has('KeyE');
        return q && e ? leanLast : q ? -1 : e ? 1 : 0;
    }

    // The game ended a toggle (sprint cancelled by a shot, stood up to sprint, ...).
    function cancelSprint() { sprintOn = false; }
    function clearCrouch() { crouchOn = false; Touch.clearCrouch(); }
    function clearAds() { adsOn = false; Touch.clearAds(); }
    function clearLean() { leanOn = 0; Touch.clearLean(); }

    return { init, lock, unlock, locked, takeLook, read, cancelSprint, clearCrouch, clearAds, clearLean, get raw() { return rawOk; } };
})();
