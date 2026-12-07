// The heads-up display: crosshair that opens with spread, hit markers,
// floating damage numbers, ammo and weapon slots, reload bar, scope
// overlay, breath meter, range statistics and the drill timer.
const Hud = (() => {
    const $ = id => document.getElementById(id);
    let el = {}, dmgPool = [], dmgIdx = 0, hitT = 0, hitKind = '', lastKey = '';
    const MODE = { auto: '全自动', semi: '半自动', bolt: '栓动', pump: '泵动' };

    function init() {
        el = {
            hud: $('hud'), ch: $('crosshair'), chLines: ['ch-t', 'ch-b', 'ch-l', 'ch-r'].map($), hit: $('hitmarker'),
            scope: $('scope'), breath: $('breath'), breathFill: $('breath-fill'),
            name: $('wpn-name'), mode: $('wpn-mode'), mag: $('ammo-mag'), reserve: $('ammo-res'), slots: $('slots'),
            reload: $('reload-bar'), reloadFill: $('reload-fill'), hint: $('hint'), prompt: $('prompt'),
            stats: $('stats'), drill: $('drill'), fps: $('fps'), dmg: $('dmg-layer')
        };
        if (Touch.on) el.breath.querySelector('span').textContent = '按住 屏息';
        for (let i = 0; i < 24; i++) {
            const d = document.createElement('div'); d.className = 'dmg'; el.dmg.appendChild(d);
            dmgPool.push({ d, t: 0, x: 0, y: 0, p: null });
        }
    }

    // A hit: marker style by zone, red on a kill.
    function hitmarker(zone, kill) {
        hitT = kill ? 0.4 : 0.22; hitKind = kill ? 'kill' : zone === 'head' ? 'head' : 'hit';
        el.hit.className = '';
        void el.hit.offsetWidth;
        el.hit.className = 'on ' + hitKind;
    }
    function damage(point, amount, head, kill) {
        if (!Settings.get('damageNumbers')) return;
        const n = dmgPool[dmgIdx++ % dmgPool.length];
        n.t = 0.8; n.p = { x: point.x, y: point.y, z: point.z }; n.x = (Math.random() - 0.5) * 30; n.y = 0;
        n.d.textContent = amount;
        n.d.className = 'dmg on' + (kill ? ' kill' : head ? ' head' : '');
    }

    // s: everything to show this frame (see App).
    function update(dt, s) {
        // Crosshair gap from the spread cone, faded out as the sights come up.
        const gap = 6 + Math.tan(s.spread * Math.PI / 180) / Math.tan(s.fov * Math.PI / 360) * (s.h / 2);
        const show = 1 - Math.min(1, s.ads * 3);
        el.ch.style.opacity = s.sprinting || s.lowered ? 0 : show;
        el.ch.style.setProperty('--gap', gap.toFixed(1) + 'px');

        hitT = Math.max(0, hitT - dt);
        if (hitT <= 0 && el.hit.className) el.hit.className = '';

        el.scope.style.opacity = s.scope.toFixed(3);
        el.scope.hidden = s.scope <= 0.001;
        el.breath.hidden = !(s.scope > 0.5 && s.breathMax > 0);
        if (!el.breath.hidden) {
            el.breathFill.style.width = (100 * s.breath / s.breathMax).toFixed(1) + '%';
            el.breath.className = s.gasp ? 'gasp' : s.holding ? 'hold' : '';
        }

        const key = s.slot + '|' + s.mag + '|' + s.name;
        if (key !== lastKey) {
            lastKey = key;
            el.name.textContent = s.name; el.mode.textContent = MODE[s.mode] || '';
            el.mag.textContent = s.mag; el.reserve.textContent = '/ ∞';
            el.mag.className = s.mag === 0 ? 'empty' : s.mag <= s.magSize * 0.3 ? 'low' : '';
            el.slots.innerHTML = s.slots.map((n, i) => `<span class="${i === s.slot ? 'cur' : ''}"><b>${i + 1}</b>${n}</span>`).join('');
        }
        el.reload.hidden = !s.reloading;
        if (s.reloading) el.reloadFill.style.width = (s.reloadP * 100).toFixed(1) + '%';
        const R = Touch.on ? '' : ' [R]';
        el.hint.textContent = !s.reloading && s.mag === 0 ? '换弹' + R : !s.reloading && s.mag <= s.magSize * 0.3 ? '弹药不足' + R : '';
        el.hint.className = s.mag === 0 ? 'empty' : '';
        if (el.prompt.textContent !== s.prompt) el.prompt.textContent = s.prompt;

        const st = s.stats, acc = st.shots ? Math.round(100 * st.hits / st.shots) : 0, hs = st.hits ? Math.round(100 * st.heads / st.hits) : 0;
        el.stats.innerHTML = `<div>射击 <b>${st.shots}</b>　命中 <b>${acc}%</b>　爆头 <b>${hs}%</b></div>` +
            (st.lastTTK >= 0 ? `<div>上次击杀 <b>${st.lastTTK.toFixed(2)} 秒</b> · ${st.lastTTKShots} 发 · ${Math.round(st.lastKillDist)} 米</div>` : '<div class="dim">打倒人形靶会显示击杀用时 (TTK)</div>');

        const D = s.drill;
        if (D.state === 'idle') el.drill.innerHTML = s.best ? `<div class="dim">反应训练最佳 ${s.best.toFixed(2)} 秒</div>` : '';
        else if (D.state === 'count') el.drill.innerHTML = `<div class="big">准备</div>`;
        else if (D.state === 'run') el.drill.innerHTML = `<div class="big">${D.t.toFixed(2)}</div><div>${D.idx} / ${D.order.length}</div>`;
        else el.drill.innerHTML = `<div class="big">${D.time.toFixed(2)} 秒</div><div>${s.newBest ? '新纪录！' : '最佳 ' + s.best.toFixed(2) + ' 秒'}</div>`;

        for (const n of dmgPool) {
            if (n.t <= 0) continue;
            n.t -= dt;
            const q = s.project(n.p);
            if (n.t <= 0 || !q) { n.d.className = 'dmg'; n.t = 0; continue; }
            n.y -= dt * 40;
            n.d.style.transform = `translate(${(q.x + n.x).toFixed(1)}px, ${(q.y + n.y).toFixed(1)}px)`;
            n.d.style.opacity = Math.min(1, n.t * 3).toFixed(2);
        }
        el.fps.textContent = s.fps ? `${s.fps} fps${s.raw ? ' · 原始输入' : ''}` : '';
    }

    function show(on) { el.hud.hidden = !on; }
    return { init, update, hitmarker, damage, show };
})();
