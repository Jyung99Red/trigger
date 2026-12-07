// Touch screens (phones and tablets, held sideways; no pointer lock):
// on-screen controls over the game. A stick appears where the left thumb
// lands (pushed well past its ring forward, a sprint; it follows a thumb
// that runs away); the rest of the screen is dragged to look, and so is
// the fire button while it is held. Buttons: fire (right, and a smaller one
// on the left), aim, crouch and lean left / right (toggles), reload, jump,
// the last gun and the guns by name, inspect, hold breath (in a scope), the
// mod bench (in reach of it) and pause. Input.read merges it (apply), App
// turns the view by takeLook (CSS pixels; gameConfig.touch.degPerPx).
const Touch = (() => {
    // On by a coarse pointer that can touch; ?touch=1 / ?touch=0 force it.
    const on = (() => {
        try {
            const q = new URLSearchParams(location.search).get('touch');
            if (q === '1') return true;
            if (q === '0') return false;
            return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);
        } catch (_) { return false; }
    })();

    let root = null, base = null, knob = null, shown = false, handlers = { onPause() {}, onBench() {} };
    const btn = {};
    // Fingers down: pointerId -> { role, x, y } (role: stick, look, or a button's name).
    const ptr = new Map();
    let lookX = 0, lookY = 0;
    // The stick: its centre, the vector (-1..1 each way, y down) and whether pushed to a sprint.
    const stick = { id: -1, cx: 0, cy: 0, x: 0, y: 0, sprint: false };
    let fireN = 0, breath = false, ads = false, crouch = false, lean = 0;
    const edge = { firePressed: false, jump: false, reload: false, swap: false, inspect: false, slot: -1 };
    let slotKey = '';

    // [name, label, class]
    const BUTTONS = [
        ['fire', '开火', 't-fire'], ['fire', '开火', 't-fire2'], ['ads', '开镜', 't-ads'], ['reload', '换弹', 't-reload'],
        ['jump', '跳', 't-jump'], ['crouch', '蹲', 't-crouch'], ['leanL', '左探', 't-leanl'], ['leanR', '右探', 't-leanr'],
        ['swap', '上一把', 't-swap'], ['inspect', '检视', 't-inspect'], ['breath', '屏息', 't-breath'],
        ['bench', '改装台', 't-bench'], ['pause', 'Ⅱ', 't-pause']
    ];

    function init(h) {
        if (!on) return;
        handlers = { ...handlers, ...h };
        document.body.classList.add('touch');
        root = document.createElement('div'); root.id = 'touch'; root.hidden = true;
        base = document.createElement('div'); base.className = 't-stick';
        base.innerHTML = '<i class="t-sprint">冲刺</i>';
        knob = document.createElement('b'); base.appendChild(knob);
        root.appendChild(base);
        for (const [name, label, cls] of BUTTONS) {
            const b = document.createElement('div');
            b.className = 't-btn ' + cls; b.dataset.b = name; b.textContent = label;
            root.appendChild(b);
            (btn[name] || (btn[name] = [])).push(b);
        }
        const slots = document.createElement('div'); slots.className = 't-slots'; root.appendChild(slots);
        btn.slots = slots;
        document.body.appendChild(root);
        const rot = document.createElement('div'); rot.id = 'rotate'; rot.textContent = '请把手机横过来';
        document.body.appendChild(rot);

        root.addEventListener('pointerdown', down);
        root.addEventListener('pointermove', move);
        root.addEventListener('pointerup', up);
        root.addEventListener('pointercancel', up);
        root.addEventListener('contextmenu', e => e.preventDefault());
        // Gone to the background: pause.
        document.addEventListener('visibilitychange', () => { if (document.hidden && shown) handlers.onPause(); });
        placeStick();
    }

    const T = () => gameConfig.touch;
    function placeStick(x, y) {
        const S = T().stick, r = root.getBoundingClientRect();
        stick.cx = x === undefined ? r.left + S.home[0] * r.width : x;
        stick.cy = y === undefined ? r.top + S.home[1] * r.height : y;
        base.style.width = base.style.height = S.radius * 2 + 'px';
        base.style.transform = `translate(${stick.cx - S.radius}px, ${stick.cy - S.radius}px)`;
        knob.style.transform = 'translate(0px, 0px)';
    }
    function setStick(px, py) {
        const S = T().stick, R = S.radius;
        let dx = px - stick.cx, dy = py - stick.cy, d = Math.hypot(dx, dy);
        // A thumb running away drags the stick along behind it.
        if (d > R * S.follow) {
            const k = (d - R * S.follow) / d;
            stick.cx += dx * k; stick.cy += dy * k; dx -= dx * k; dy -= dy * k; d = R * S.follow;
            base.style.transform = `translate(${stick.cx - R}px, ${stick.cy - R}px)`;
        }
        const m = Math.min(1, d / R), live = m <= S.dead ? 0 : (m - S.dead) / (1 - S.dead);
        stick.x = d ? dx / d * live : 0; stick.y = d ? dy / d * live : 0;
        stick.sprint = -dy > R * S.sprint && -dy > Math.abs(dx) * 1.2;
        knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        base.classList.toggle('sprint', stick.sprint);
        // Sprinting ends aiming.
        if (stick.sprint && ads) setAds(false);
    }

    function down(e) {
        e.preventDefault();
        const b = e.target.closest('[data-b]'), s = e.target.closest('[data-slot]');
        let role;
        if (s) { role = 'slot'; edge.slot = +s.dataset.slot; }
        else if (b) { role = b.dataset.b; press(role, b); }
        else if (e.clientX < root.getBoundingClientRect().width * T().stick.zone && stick.id < 0) {
            role = 'stick'; stick.id = e.pointerId; base.classList.add('on');
            placeStick(e.clientX, e.clientY);
        } else role = 'look';
        ptr.set(e.pointerId, { role, x: e.clientX, y: e.clientY, el: b || s });
        try { root.setPointerCapture(e.pointerId); } catch (_) { /* gone already */ }
    }
    function move(e) {
        const p = ptr.get(e.pointerId);
        if (!p) return;
        e.preventDefault();
        if (p.role === 'stick') setStick(e.clientX, e.clientY);
        else if (p.role === 'look' || p.role === 'fire') { lookX += e.clientX - p.x; lookY += e.clientY - p.y; }
        p.x = e.clientX; p.y = e.clientY;
    }
    function up(e) {
        const p = ptr.get(e.pointerId);
        if (!p) return;
        ptr.delete(e.pointerId);
        if (p.role === 'stick') { stick.id = -1; stick.x = stick.y = 0; stick.sprint = false; base.classList.remove('on', 'sprint'); placeStick(); }
        else if (p.role === 'fire') { fireN = Math.max(0, fireN - 1); if (p.el) p.el.classList.remove('on'); }
        else if (p.role === 'breath') { breath = false; if (p.el) p.el.classList.remove('on'); }
        else if (p.el && !['ads', 'crouch', 'leanL', 'leanR'].includes(p.role)) p.el.classList.remove('on');
    }
    function press(name, el) {
        switch (name) {
            case 'fire': fireN++; edge.firePressed = true; el.classList.add('on'); break;
            case 'ads': setAds(!ads); break;
            case 'crouch': crouch = !crouch; break;
            case 'leanL': lean = lean === -1 ? 0 : -1; break;
            case 'leanR': lean = lean === 1 ? 0 : 1; break;
            case 'reload': edge.reload = true; el.classList.add('on'); break;
            case 'jump': edge.jump = true; el.classList.add('on'); break;
            case 'swap': edge.swap = true; el.classList.add('on'); break;
            case 'inspect': edge.inspect = true; el.classList.add('on'); break;
            case 'breath': breath = true; el.classList.add('on'); break;
            case 'bench': handlers.onBench(); break;
            case 'pause': handlers.onPause(); break;
        }
        syncToggles();
    }
    function setAds(v) { ads = v; syncToggles(); }
    function syncToggles() {
        if (!root) return;
        btn.ads.forEach(b => b.classList.toggle('on', ads));
        btn.crouch.forEach(b => b.classList.toggle('on', crouch));
        btn.leanL.forEach(b => b.classList.toggle('on', lean === -1));
        btn.leanR.forEach(b => b.classList.toggle('on', lean === 1));
    }

    // The controls shown while playing (not in a menu or at the bench).
    function show(v) {
        if (!root) return;
        shown = v; root.hidden = !v;
        if (!v) reset();
        else placeStick();
    }
    // Every finger lifted, the toggles kept.
    function reset() {
        ptr.clear(); fireN = 0; breath = false; lookX = lookY = 0;
        stick.id = -1; stick.x = stick.y = 0; stick.sprint = false;
        if (base) base.classList.remove('on', 'sprint');
        if (root) root.querySelectorAll('.t-btn.on').forEach(b => b.classList.remove('on'));
        syncToggles();
    }

    // Into one simulation step's input (Input.read), quick presses cleared after.
    function apply(inp) {
        if (!on) return inp;
        if (stick.x || stick.y) inp.move = { f: -stick.y, s: stick.x };
        // Hold breath is the sprint key in a scope.
        inp.sprint = inp.sprint || stick.sprint || breath;
        inp.crouch = inp.crouch || crouch;
        inp.ads = inp.ads || ads;
        inp.lean = lean || inp.lean;
        inp.fire = inp.fire || fireN > 0;
        for (const k of ['firePressed', 'jump', 'reload', 'swap', 'inspect']) { inp[k] = inp[k] || edge[k]; edge[k] = false; }
        if (edge.slot >= 0) { inp.slot = edge.slot; edge.slot = -1; }
        return inp;
    }
    // CSS pixels dragged since the last call.
    function takeLook() { const r = { dx: lookX, dy: lookY }; lookX = lookY = 0; return r; }

    // Each frame: which buttons apply now (s: scoped, nearBench) and the
    // guns to pick from (slots: short names, slot: the one in hand).
    function update(s) {
        if (!shown) return;
        btn.breath.forEach(b => { b.hidden = !s.scoped; });
        btn.bench.forEach(b => { b.hidden = !s.nearBench; });
        const key = s.slot + '|' + s.slots.join(',');
        if (key !== slotKey) {
            slotKey = key;
            btn.slots.innerHTML = s.slots.map((n, i) => `<div class="t-slot${i === s.slot ? ' cur' : ''}" data-slot="${i}">${n}</div>`).join('');
        }
    }

    // The game ended a toggle (as for Input's).
    function clearAds() { setAds(false); }
    function clearCrouch() { crouch = false; syncToggles(); }
    function clearLean() { if (lean) { lean = 0; syncToggles(); } }

    return { get on() { return on; }, get shown() { return shown; }, init, show, reset, apply, takeLook, update, clearAds, clearCrouch, clearLean };
})();
