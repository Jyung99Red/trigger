// Tests for the character builder (no browser): the distance-shape mesher
// and the hands' three parts. node --test tests/char.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');

global.Sdf = require('../render/rig/sdf.js');
global.Humanoid = require('../render/rig/humanoid.js');
global.performance = global.performance || require('perf_hooks').performance;
const Characters = new Function(fs.readFileSync(path.join(__dirname, '..', 'render/characters.js'), 'utf8') + '\nreturn Characters;')();

// Every edge of a closed surface is shared by exactly two triangles.
function openEdges(index) {
    const count = new Map();
    for (let i = 0; i < index.length; i += 3)
        for (let e = 0; e < 3; e++) {
            const a = index[i + e], b = index[i + (e + 1) % 3], k = a < b ? a * 4294967296 + b : b * 4294967296 + a;
            count.set(k, (count.get(k) || 0) + 1);
        }
    let open = 0;
    for (const n of count.values()) if (n !== 2) open++;
    return open;
}

test('mesher: a blended capsule and sphere is closed, its vertices on the surface', () => {
    const nodes = [Sdf.cone([0, 0, 0], [0.1, 0.05, 0], 0.03, 0.02), Sdf.sphere([0.1, 0.05, 0.02], 0.025, { k: 0.01 })];
    const [lo, hi] = Sdf.extent(nodes, 0.01);
    const m = Sdf.mesh(nodes, { res: 0.003, min: lo, max: hi });
    assert.ok(m.vcount > 500);
    assert.strictEqual(openEdges(m.index), 0);
    let worst = 0;
    for (let v = 0; v < m.vcount; v++) worst = Math.max(worst, Math.abs(Sdf.eval(nodes, m.position[v * 3], m.position[v * 3 + 1], m.position[v * 3 + 2])));
    assert.ok(worst < 0.0015, 'off the surface by ' + worst);
});

test('extent: a group with its own bound is boxed by it', () => {
    const big = Sdf.sphere([0, 0, 0], 1);
    const band = Sdf.group([Sdf.group([big], { shell: 0.01 }), Sdf.slab([0, 1, 0], -0.05, 0.05)], { bound: { c: [0, 0, 0], r: 1.02 } });
    const [lo, hi] = Sdf.extent([band]);
    assert.ok(hi[0] - lo[0] < 2.1 && hi[0] - lo[0] > 2);
});

test('skeleton: 52 bones with Mixamo names', () => {
    const sk = Humanoid.skeleton();
    assert.strictEqual(sk.order.length, 52);
    for (const n of ['Hips', 'Spine2', 'Head', 'LeftHand', 'LeftHandThumb1', 'LeftHandIndex3', 'RightHandPinky1', 'RightToeBase']) assert.ok(sk.order.includes(n), n);
});

test('hands: three parts (palm, fingers, thumb), skinned to their bones, weights summing to 1', () => {
    for (const side of Characters.SIDES) {
        const { sk, nodes, o } = Characters.layer(side, 'hand_L');
        const L = Humanoid.build(sk, nodes, o);
        assert.deepStrictEqual(L.parts.map(p => p.name).sort(), ['fingers_L', 'palm_L', 'thumb_L']);
        for (const p of L.parts) {
            const bones = new Set();
            for (let v = 0; v < p.skinWeight.length / 4; v++) {
                let w = 0;
                for (let k = 0; k < 4; k++) { w += p.skinWeight[v * 4 + k]; if (p.skinWeight[v * 4 + k] > 0.5) bones.add(sk.order[p.skinIndex[v * 4 + k]]); }
                assert.ok(Math.abs(w - 1) < 1e-4);
            }
            const want = { fingers_L: /Index|Middle|Ring|Pinky/, thumb_L: /Thumb/, palm_L: /^LeftHand$|ForeArm/ }[p.name];
            assert.ok([...bones].some(b => want.test(b)), p.name + ': ' + [...bones].join(' '));
            assert.ok([...bones].every(b => p.name !== 'fingers_L' || !/Thumb/.test(b)), 'fingers carry no thumb vertex');
        }
    }
});

test('layers: every layer of both sides has shapes and materials; the belt and knee pads build with them', () => {
    for (const side of Characters.SIDES)
        for (const name of Characters.layerNames(side)) {
            const { sk, nodes, o } = Characters.layer(side, name);
            assert.ok(nodes.length > 0 && Object.keys(o.materials).length > 0, side + ' ' + name);
            // Meshing the rest takes seconds; the viewer builds them all.
            if (name !== 'kneepad_L' && name !== 'belt') continue;
            const L = Humanoid.build(sk, nodes, o);
            assert.ok(L.verts > 1000, side + ' ' + name);
            for (const p of L.parts) for (const g of p.groups) assert.ok(g.key in o.materials, side + ' ' + name + ' ' + g.key);
        }
});

// ---- the third-person body (render/rig/body_anim.js, three.js in Node) ----
async function bodyKit() {
    global.THREE = global.THREE || await import('../vendor/three/three.module.min.js');
    const BodyAnim = new Function(fs.readFileSync(path.join(__dirname, '..', 'render/rig/body_anim.js'), 'utf8') + '\nreturn BodyAnim;')();
    const sk = Humanoid.skeleton(), rig = Humanoid.rig(sk);
    // A stand-in rifle: grip at the origin, stock back to +0.28, barrel to -0.5.
    const gun = new THREE.Group();
    gun.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.78).translate(0, 0.0, -0.11)));
    const at = (name, x, y, z) => { const a = new THREE.Object3D(); a.name = name; a.position.set(x, y, z); gun.add(a); };
    at('gripR', 0, -0.005, 0.012); at('gripL', 0, 0.01, -0.335); at('sight', 0, 0.09, 0.05); at('muzzle', 0, 0.03, -0.5); at('magwell', 0, -0.03, -0.1);
    const anim = BodyAnim.create(rig, sk, {});
    anim.setGun(gun);
    const state = o => Object.assign({ x: 2, y: 0, z: -3, yaw: 0, pitch: 0, vx: 0, vz: 0, crouch: 0, lean: 0, sprint: false, ads: 1, onGround: true, alive: true, reload: -1 }, o);
    const pose = (o, frames = 90) => { for (let i = 0; i < frames; i++) anim.update(1 / 60, state(o)); rig.root.updateMatrixWorld(true); };
    const W = name => new THREE.Vector3().setFromMatrixPosition(rig.bones[name].matrixWorld);
    const G = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(gun.matrixWorld);
    return { BodyAnim, sk, rig, gun, anim, pose, W, G };
}

test('body: aiming, the wrists reach their grips, the butt sits at the shoulder and the eye near the sight line; feet on the ground', async () => {
    const { BodyAnim, rig, gun, pose, W, G } = await bodyKit();
    pose({});
    const D = BodyAnim.DEFAULTS, q = gun.quaternion;
    const hy = new THREE.Vector3(0, -Math.sin(D.handR.down * Math.PI / 180), -Math.cos(D.handR.down * Math.PI / 180)).applyQuaternion(q).applyQuaternion(rig.root.quaternion);
    const wantR = G(D.handR.palm[0], -0.005 + D.handR.palm[1], 0.012 + D.handR.palm[2]).addScaledVector(hy, -D.handR.wrist);
    assert.ok(W('RightHand').distanceTo(wantR) < 0.005, 'right wrist off by ' + W('RightHand').distanceTo(wantR));
    assert.ok(W('LeftHand').distanceTo(G(0, 0.01, -0.335)) < 0.16, 'left hand by the handguard');
    // The butt in the shoulder pocket, square to the chest.
    const butt = G(0, 0.03 - D.buttBelowBore, 0.28);
    assert.ok(butt.distanceTo(W('RightArm')) < 0.12, 'butt to shoulder ' + butt.distanceTo(W('RightArm')));
    // The right eye close to the line over the sight, along the bore.
    const head = rig.bones.Head, eye = new THREE.Vector3().fromArray(D.eye);
    const restHead = new THREE.Quaternion();
    { const m = new THREE.Matrix4(), f = Humanoid.skeleton().F.Head; m.makeBasis(new THREE.Vector3(...f.x), new THREE.Vector3(...f.y), new THREE.Vector3(...f.z)); restHead.setFromRotationMatrix(m); }
    const hq = head.getWorldQuaternion(new THREE.Quaternion()).multiply(restHead.invert());
    eye.applyQuaternion(hq).add(W('Head'));
    const s0 = G(0, 0.09 + D.weld.over, 0.05), f = new THREE.Vector3(0, 0, -1).applyQuaternion(gun.getWorldQuaternion(new THREE.Quaternion()));
    const off = eye.clone().sub(s0); off.addScaledVector(f, -off.dot(f));
    assert.ok(off.length() < 0.04, 'eye off the sight line by ' + off.toArray().map(v => v.toFixed(3)));
    for (const s of ['Left', 'Right']) assert.ok(Math.abs(W(s + 'Foot').y - 0.088) < 0.012, s + ' foot at ' + W(s + 'Foot').y);
});

test('body: crouched and still, down on the right knee; turned left, the gun points the way', async () => {
    const { rig, gun, pose, W } = await bodyKit();
    pose({ crouch: 1 });
    assert.ok(W('RightLeg').y < 0.16, 'right knee at ' + W('RightLeg').y);
    assert.ok(W('LeftLeg').y > 0.35, 'left knee up at ' + W('LeftLeg').y);
    assert.ok(W('Hips').y < 0.62);
    pose({ yaw: 90 });
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(gun.getWorldQuaternion(new THREE.Quaternion()));
    assert.ok(f.x < -0.97, 'bore ' + f.toArray());
    void rig;
});

test('body: killed, it ends lying along the bullet', async () => {
    const { pose, W } = await bodyKit();
    pose({ alive: false, dead: 2, fall: { x: 0, z: -1 } });
    const head = W('Head'), hips = W('Hips');
    assert.ok(head.y < 0.4 && hips.y < 0.4, 'down: head ' + head.y + ' hips ' + hips.y);
    assert.ok(head.z < hips.z - 0.4, 'head the way the bullet went');
});

test('body: killed mid-stride, its feet draw in as the knees give, then stay put as it falls and lies there, none in the ground', async () => {
    const { pose, W, rig } = await bodyKit();
    pose({ vz: -2.5 }, 37);
    // Feet in the body's own frame (it turns over as it falls).
    const feet = () => ['Left', 'Right'].map(s => rig.root.worldToLocal(W(s + 'Foot')));
    // (The first moments: the knees give and the stride closes up.)
    pose({ vz: -2.5, alive: false, dead: 0.3, fall: { x: 0, z: -1 } }, 45);
    const at = feet();
    // Still carrying its last velocity (as a view might pass it), and with none.
    for (const [o, n] of [[{ vz: -2.5 }, 120], [{ vz: 0 }, 60]]) {
        pose({ ...o, alive: false, dead: 2, fall: { x: 0, z: -1 } }, n);
        feet().forEach((f, i) => assert.ok(f.distanceTo(at[i]) < 0.03, 'foot ' + i + ' moved ' + f.distanceTo(at[i]).toFixed(3) + ' m'));
    }
    for (const s of ['Left', 'Right']) assert.ok(W(s + 'Foot').y > -0.05, s + ' foot in the ground at ' + W(s + 'Foot').y.toFixed(3));
});

test('body: leaning, the upper body goes over as one piece (the head in line with the chest) and the head out about as far as the hit zones move', async () => {
    const { pose, W, rig } = await bodyKit();
    const tilt = (a, b) => { const d = W(b).sub(W(a)); return Math.atan2(-d.x, d.y) * 180 / Math.PI; };
    for (const side of [1, -1]) {
        pose({ lean: side }, 120);
        const chest = tilt('Hips', 'Spine2'), neck = tilt('Spine2', 'Neck'), head = tilt('Neck', 'Head');
        // (Leaning right, the body tips toward world +x: the rig faces -z.)
        assert.ok(-side * chest > 12, 'chest over ' + chest.toFixed(1));
        assert.ok(Math.abs(neck - chest) < 9 && Math.abs(head - neck) < 9, 'chest ' + chest.toFixed(1) + ' neck ' + neck.toFixed(1) + ' head ' + head.toFixed(1));
        const out = side * (W('Head').x - rig.root.position.x);
        assert.ok(out > 0.28 && out < 0.42, 'head out ' + out.toFixed(3));
    }
});

test('body: running ahead, the chest leans forward and the shoulders swing against the feet; the head stays on the aim', async () => {
    const { pose, W, rig } = await bodyKit();
    const H = new THREE.Quaternion();
    { const m = new THREE.Matrix4(), f = Humanoid.skeleton().F.Head; m.makeBasis(new THREE.Vector3(...f.x), new THREE.Vector3(...f.y), new THREE.Vector3(...f.z)); H.setFromRotationMatrix(m).invert(); }
    // The chest's lean forward (the rig faces -z), the head's look.
    const lean = () => { const d = W('Spine2').sub(W('Hips')); return Math.atan2(-d.z, d.y) * 180 / Math.PI; };
    const look = () => new THREE.Vector3(0, 0, 1).applyQuaternion(rig.bones.Head.getWorldQuaternion(new THREE.Quaternion()).multiply(H));
    pose({ ads: 0 });
    const still = lean(), look0 = look();
    pose({ ads: 0, vz: -4.8 }, 120);
    let both = 0, swing = 0, worst = 0, sum = 0, n = 0;
    for (let i = 0; i < 40; i++) {
        pose({ ads: 0, vz: -4.8 }, 1);
        // Right shoulder ahead (smaller z) as the left foot is ahead.
        const sh = W('RightArm').z - W('LeftArm').z, ft = W('LeftFoot').z - W('RightFoot').z;
        both += sh * ft; swing = Math.max(swing, Math.abs(sh));
        worst = Math.max(worst, look().angleTo(look0) * 180 / Math.PI);
        sum += lean(); n++;
    }
    assert.ok(sum / n - still > 5, 'leans forward ' + (sum / n - still).toFixed(1) + ' degrees more');
    assert.ok(both > 0.3, 'shoulders against the feet: ' + both.toFixed(3));
    assert.ok(worst < 6, 'head off the aim by ' + worst.toFixed(1) + ' degrees');
    // Walking backward: no lean forward.
    pose({ ads: 0, vz: 4 }, 120);
    assert.ok(lean() - still < 1.5, 'backward leans ' + (lean() - still).toFixed(1));
});
