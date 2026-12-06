// Reload choreography tests (render/rig/weapon_anim.js has no three.js):
// the hands and the magazine must line up with the game's own marks.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');

// guns.js only needs three.js to build models; its STYLES table is plain data.
const ctx = vm.createContext({ Math, Materials: { GUN_TILE: 0.25, gun() {} } });
for (const f of ['game_config.js', 'render/rig/weapon_anim.js', 'render/guns.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
const { gameConfig: cfg, WeaponAnim: WA, Guns } = vm.runInContext('({ gameConfig, WeaponAnim, Guns })', ctx);
const styleOf = id => Guns.STYLES[cfg.weapons[id].kind] || {};

// Where the left hand is: the anchor it has reached (or is at).
const at = h => (h.a === h.b || h.t > 0.999 ? h.b : h.t < 0.001 ? h.a : null);
const mags = Object.entries(cfg.weapons).filter(([, d]) => d.reload && !d.reload.shells);
// Each gun's own style, and the same with every way of ending an empty reload.
const styles = id => [styleOf(id), ...['rack', 'slap', 'cycle'].map(boltMove => ({ ...styleOf(id), boltMove }))];

test('the new magazine is pushed home exactly on the magIn mark', () => {
    for (const [id, d] of mags) for (const kind of ['tac', 'empty']) {
        const dur = d.reload[kind], mk = d.reload[kind + 'Marks'], mi = mk.magIn * dur;
        for (const s of styles(id)) {
            const before = WA.reloadPose(mi - 0.02, dur, kind, mk, s), after = WA.reloadPose(mi + 0.001, dur, kind, mk, s);
            assert.equal(before.mag.mode, 'hand', `${id} ${kind}: carried in by hand`);
            assert.equal(after.mag.mode, 'home', `${id} ${kind}: seated after the mark`);
            assert.equal(at(after.left), 'magwell', `${id} ${kind} ${s.boltMove}: hand at the well on the mark`);
        }
    }
});

test('the old magazine stays put until the magOut mark, then drops or leaves in the hand', () => {
    for (const [id, d] of mags) for (const kind of ['tac', 'empty']) {
        const dur = d.reload[kind], mk = d.reload[kind + 'Marks'], mo = mk.magOut * dur;
        const s = styleOf(id), how = kind === 'empty' ? s.emptyMag || 'drop' : s.tacMag || 'keep';
        const first = !!(s.newFirst && s.newFirst[kind]);
        assert.equal(WA.reloadPose(mo - 0.01, dur, kind, mk, s).mag.mode, 'home', id);
        const r = WA.reloadPose(mo + 0.05, dur, kind, mk, s);
        // New first, the old magazine is the second one from the mark on.
        assert.equal(first ? r.mag2.mode : r.mag.mode, how === 'drop' ? 'drop' : 'hand', `${id} ${kind} (${how})`);
        if (first) assert.equal(r.mag.mode, 'hand', `${id} ${kind}: the new one in the hand`);
    }
});

test('new magazine first: in the hand before the old one comes out; the old one dropped, tossed or put away', () => {
    const cases = { m4a1: ['tac'], pistol: ['tac', 'empty'] };
    for (const [id, kinds] of Object.entries(cases)) for (const kind of kinds) {
        const d = cfg.weapons[id].reload, dur = d[kind], mk = d[kind + 'Marks'], s = styleOf(id);
        assert.ok(s.newFirst && s.newFirst[kind], `${id} ${kind} brings the new magazine first`);
        const mo = mk.magOut * dur, mi = mk.magIn * dur, how = kind === 'empty' ? s.emptyMag : s.tacMag;
        const before = WA.reloadPose(mo - 0.02, dur, kind, mk, s);
        assert.equal(before.mag.mode, 'home', `${id} ${kind}: old one still in`);
        assert.equal(before.mag2.mode, 'hand', `${id} ${kind}: new one in the hand`);
        if (how !== 'drop') assert.equal(at(before.left), 'magwell', `${id} ${kind}: the hand is on the old one to pull it`);
        const after = WA.reloadPose(mi + 0.2, dur, kind, mk, s);
        assert.equal(after.mag.mode, 'home', `${id} ${kind}: new one in`);
        assert.equal(after.mag2.mode, how === 'keep' ? 'hand' : 'drop', `${id} ${kind}: old one ${how}`);
        if (how === 'toss') assert.ok(after.mag2.at, `${id} ${kind}: tossed from the hand`);
        const end = WA.reloadPose(dur, dur, kind, mk, s).mag2;
        assert.ok(end.mode === 'hidden' || end.mode === 'drop', `${id} ${kind}: nothing left in the hand at the end (${end.mode})`);
    }
    // As in the clips: the M4A1 drops the old one, the pistol throws it down, the MP5 keeps it.
    assert.deepStrictEqual(['m4a1', 'pistol', 'mp5'].map(id => styleOf(id).tacMag), ['drop', 'toss', 'keep']);
});

test('a racked handle is pulled back before the bolt mark and home on it', () => {
    for (const [id, d] of mags) {
        const dur = d.reload.empty, mk = d.reload.emptyMarks, bo = mk.bolt * dur;
        const rack = { boltMove: 'rack' };
        assert.ok(WA.reloadPose(bo - 0.07, dur, 'empty', mk, rack).bolt > 0.9, `${id}: pulled back`);
        assert.equal(WA.reloadPose(bo + 0.001, dur, 'empty', mk, rack).bolt, 0, `${id}: home on the mark`);
        assert.equal(at(WA.reloadPose(bo - 0.02, dur, 'empty', mk, rack).left), 'bolt', `${id}: hand on the handle`);
        assert.equal(at(WA.reloadPose(bo, dur, 'empty', mk, { boltMove: 'slap' }).left), 'release', `${id}: slap lands on the mark`);
        // A slide locked back (pistol) stays back until it is released.
        assert.equal(WA.reloadPose(0.1, dur, 'empty', mk, rack, true).bolt, 1, `${id}: locked back`);
    }
});

test('every reload ends with the hand back on the forend and the gun at rest', () => {
    for (const [id, d] of mags) for (const kind of ['tac', 'empty']) for (const s of styles(id)) {
        const dur = d.reload[kind], r = WA.reloadPose(dur, dur, kind, d.reload[kind + 'Marks'], s);
        assert.equal(at(r.left), 'gripL', `${id} ${kind} ${s.boltMove}`);
        assert.ok(r.wTilt < 1e-6 && r.wBolt < 1e-6, `${id} ${kind} ${s.boltMove}: weights ${r.wTilt} ${r.wBolt}`);
        assert.equal(at(r.right), 'gripR');
        assert.equal(r.mag.mode, 'home');
    }
});

test('HK style (MP5, both reloads): lever locked back before the magazine comes out, slapped home on the bolt mark', () => {
    const d = cfg.weapons.mp5, hk = styleOf('mp5');
    assert.equal(hk.boltMove, 'hk');
    for (const kind of ['tac', 'empty']) {
        const dur = d.reload[kind], mk = d.reload[kind + 'Marks'], mo = mk.magOut * dur, mi = mk.magIn * dur, bo = mk.bolt * dur;
        assert.ok(bo !== undefined, kind + ' has a bolt mark');
        assert.equal(WA.reloadPose(mo, dur, kind, mk, hk).bolt, 1, kind + ': locked back when the magazine comes out');
        assert.equal(WA.reloadPose(bo - 0.05, dur, kind, mk, hk).bolt, 1, kind + ': still locked before the slap');
        assert.equal(WA.reloadPose(bo + 0.001, dur, kind, mk, hk).bolt, 0, kind + ': home on the mark');
        assert.equal(at(WA.reloadPose(bo, dur, kind, mk, hk).left), 'bolt', kind + ': the hand lands on the lever');
        assert.equal(at(WA.reloadPose(mo, dur, kind, mk, hk).left), 'magwell', kind + ': the hand pulls the old magazine out');
        // As in the showcase clip, the old one comes out first, in the hand;
        // tactical, the hand takes it away; empty, it throws it down from the
        // hand on the way to a fresh one.
        const r = WA.reloadPose(mo + 0.05, dur, kind, mk, hk);
        assert.equal(r.mag.mode, 'hand', kind + ': carried');
        assert.equal(r.mag2.mode, 'hidden', kind + ': no second magazine yet');
        const later = WA.reloadPose(mo + 0.3, dur, kind, mk, hk);
        assert.equal(later.mag.mode, 'hidden', kind + ': the old one gone from the well and the hand');
        if (kind === 'empty') assert.ok(later.mag2.mode === 'drop' && later.mag2.at, 'empty: thrown from the hand');
        else assert.equal(later.mag2.mode, 'hidden', 'tac: taken away');
        assert.equal(WA.reloadPose(mi - 0.1, dur, kind, mk, hk).mag.mode, 'hand', kind + ': the new one comes up');
    }
});

test('M4A1 empty reload: the palm slap lands as the gun comes back, with no roll for it', () => {
    const d = cfg.weapons.m4a1.reload, s = styleOf('m4a1'), dur = d.empty, mk = d.emptyMarks, bo = mk.bolt * dur;
    assert.equal(s.boltMove, 'slap');
    assert.equal(s.emptyMag, 'keep', 'the hand pulls the empty magazine out');
    assert.ok(Math.abs(s.boltPose.roll || 0) < 0.1, 'no roll for the slap');
    const r = WA.reloadPose(bo, dur, 'empty', mk, s);
    assert.equal(at(r.left), 'release');
    assert.ok(r.wTilt < 0.05, 'out of the magazine tilt by the slap');
});

test('a bolt action fed through the top: bolt open while loading, the right hand feeds, bolt closed at the end', () => {
    const a = WA.create(), style = { shellHand: 'right', shellBolt: true };
    const st = (phase, p) => ({ ads: 0, stepRate: 0, grounded: true, style, action: { type: 'shells', phase, p, dur: 0.5 } });
    const ins = a.update(1 / 60, st('insert', 0.35));
    assert.equal(ins.bolt, 1);
    assert.equal(at(ins.right), 'pouchR');
    assert.equal(at(ins.left), 'gripL');
    assert.equal(a.update(1 / 60, st('insert', 0.6)).rightItem, 'shell');
    const end = a.update(1 / 60, st('pump', 1));
    assert.equal(end.bolt, 0);
    assert.equal(at(end.right), 'gripR');
});

test('shotgun chambering through the ejection port: pump back, a shell into the port, pump forward', () => {
    const a = WA.create(), style = styleOf('shotgun');
    const st = (phase, p) => ({ ads: 0, stepRate: 0, grounded: true, style, action: { type: 'shells', phase, p, dur: 0.6 } });
    assert.ok(a.update(1 / 60, st('open', 0.4)).bolt > 0.99, 'the pump comes back first');
    const port = a.update(1 / 60, st('port', 0.6));
    assert.equal(port.bolt, 1, 'held open while the shell goes in');
    assert.equal(port.leftItem, 'shell');
    assert.equal(at(a.update(1 / 60, st('port', 1)).left), 'ejPort');
    const close = a.update(1 / 60, st('close', 1));
    assert.equal(close.bolt, 0, 'closed on the round');
    assert.equal(at(close.left), 'port', 'the hand ends at the loading port, ready for the tube');
    assert.equal(at(a.update(1 / 60, st('insert', 0)).left), 'port');
});

test('M700: empty opens the bolt on boltOpen, keeps it open through the magazine change, closes it on bolt; tactical leaves it shut', () => {
    const d = cfg.weapons.m700.reload, s = styleOf('m700');
    assert.equal(s.boltMove, 'cycle');
    const dur = d.empty, mk = d.emptyMarks, ob = mk.boltOpen * dur, mo = mk.magOut * dur, mi = mk.magIn * dur, bo = mk.bolt * dur;
    const pose = t => WA.reloadPose(t, dur, 'empty', mk, s);
    assert.equal(pose(ob - 0.2).bolt, 0, 'shut before the mark');
    assert.equal(at(pose(ob).right), 'bolt', 'the right hand on the handle as it opens');
    for (const t of [ob + 0.01, mo, (mo + mi) / 2, mi, bo - 0.15]) assert.equal(pose(t).bolt, 1, `open at ${t.toFixed(2)} s`);
    assert.equal(at(pose(mo).right), 'gripR', 'back on the grip while the magazine changes');
    assert.equal(at(pose(bo).right), 'bolt', 'the right hand pushes it home');
    assert.equal(pose(bo + 0.001).bolt, 0, 'home on the mark');
    const tac = d.tac, tmk = d.tacMarks;
    assert.equal(tmk.bolt, undefined, 'a tactical reload has no bolt mark');
    for (let t = 0; t <= tac; t += 0.05) {
        const r = WA.reloadPose(t, tac, 'tac', tmk, s);
        assert.equal(r.bolt, 0, `tac: bolt shut at ${t.toFixed(2)} s`);
        assert.equal(at(r.right), 'gripR', `tac: right hand on the grip at ${t.toFixed(2)} s`);
    }
});

test('an inspection starts and ends at rest, shows the right side then the left, and a cut eases back from where it was', () => {
    const I = cfg.inspect, dur = I.dur, mk = I.marks;
    const size = o => Math.max(...['x', 'y', 'z', 'pitch', 'yaw', 'roll'].map(k => Math.abs(o[k])));
    for (const id of cfg.loadout) {
        const s = styleOf(id), pose = (t, back) => WA.inspectPose(t, dur, mk, s, back);
        assert.ok(size(pose(0).off) < 1e-9 && size(pose(dur).off) < 1e-9, `${id}: at rest at both ends`);
        assert.equal(at(pose(0).left), 'gripL', `${id}: left hand on the forend at the start`);
        assert.equal(at(pose(dur).left), 'gripL', `${id}: and at the end`);
        const a = pose((mk.up + mk.turn) / 2 * dur), b = pose((mk.turned + mk.down) / 2 * dur);
        // First pose: muzzle up and left, rolled over to the left (right side out).
        assert.ok(a.off.pitch > 0.5 && a.off.yaw > 0.1 && a.off.roll > 1, `${id}: first pose ${JSON.stringify(a.off)}`);
        // Second: across the view, muzzle left, near level, upright.
        assert.ok(b.off.yaw > 1.1 && Math.abs(b.off.pitch) < 0.3 && Math.abs(b.off.roll) < 0.4, `${id}: second pose ${JSON.stringify(b.off)}`);
        const H = s.inspectHand || WA.DEFAULTS.inspectHand;
        assert.equal(at(a.left), H[0], `${id}: first hold`);
        assert.equal(at(b.left), H[H.length - 1], `${id}: last hold`);
        // Smooth: no jump between frames (the turn rolls the gun over at up to ~9 rad/s).
        for (let t = 0; t < dur; t += 1 / 120) {
            const p0 = pose(t).off, p1 = pose(t + 1 / 120).off;
            for (const k in p0) assert.ok(Math.abs(p1[k] - p0[k]) < 0.1, `${id}: ${k} jumps at ${t.toFixed(3)} s`);
        }
        // Cut short anywhere: starts where the look was, ends at rest with the hand on the forend.
        for (const t of [0.3, 1.5, 2.5, 4, 5.3]) {
            assert.deepStrictEqual(pose(t, 0).off, pose(t).off, `${id}: cut at ${t} starts in place`);
            const end = pose(t, 1);
            assert.ok(size(end.off) < 1e-9, `${id}: cut at ${t} ends at rest`);
            assert.equal(at(end.left), 'gripL', `${id}: cut at ${t}: hand back on the forend`);
        }
    }
});
