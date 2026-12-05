// A first-person view model: hands, forearms and the held gun drawn in
// their own small scene over the world (they never clip into walls), posed
// every frame from a WeaponAnim pose. Muzzle flash, its light and ejected
// cases live here too.
//
// The scene is in world space: a rig follows the world camera, and the gun
// hangs off the rig, so the sky reflects in the metal as you turn, the sun
// stays where it is in the world and cases fall to the real floor.
//
// Reusable: give it a gun factory `makeGun(kind, parts)` (parts: the
// attachments fitted, passed through as given to setWeapon)
// returning an Object3D laid along -z with the grip at the origin and:
//   userData.hip [x,y,z], hipRot [pitch,yaw,roll], adsDist (eye to `sight`),
//   flash (size), flashLight (its light, 0..1, default 1), style (WeaponAnim overrides), manualEject (cases only on eject()),
//   caseColor / caseScale (the ejected case), boltOnFire (the bolt part cycles per shot)
//   named anchors: gripR gripL magwell bolt eject muzzle sight (port for shell loading);
//     an anchor may be a child of a moving part and the hand follows it
//   named parts: mag (drops on reload; a copy is made for a second magazine
//     in the hand), boltPart (userData.travel metres back; userData.lift:
//     radians it first turns about its own z axis, over the first liftPart
//     (default 0.3) of the way, as a bolt-action handle lifts before it slides),
//     shellItem (shown in the left hand while pose.leftItem is 'shell')
//   derived anchors (a gun may define its own instead): magwellLow (under
//     the well, lining a magazine up), portLow, boltOff, boltUp, release
//     (falls back to bolt), releaseOff, and pouch / pouchR: points off
//     screen low left / low right in view space, where a hand fetches
//     magazines and rounds
// Options: makeGun, fov, adsFov, sleeveMat, gloveMat, flashHdr (flash brightness),
//   pouch, pouchR [x,y,z] (view space).
// Draw it with post.render(..., vm.scene, vm.camera) or renderer.render().
const Viewmodel = (() => {
    function create(opts = {}) {
        const o = { fov: 50, adsFov: 40, flashHdr: 1, pouch: [-0.17, -0.42, -0.22], pouchR: [0.22, -0.42, -0.16], ...opts };
        const pouch = new THREE.Vector3().fromArray(o.pouch), pouchR = new THREE.Vector3().fromArray(o.pouchR);
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(o.fov, 1, 0.01, 10);
        const rig = new THREE.Group(); scene.add(rig);
        const fill = new THREE.HemisphereLight(0xdfe8ff, 0x4a4036, 1.1); scene.add(fill);
        const sun = new THREE.DirectionalLight(0xfff2de, 2.2); scene.add(sun, sun.target);
        // The gun's own shadow (hands on the gun, the magazine on the hand):
        // a tight box around the rig.
        const sc = sun.shadow.camera; sc.left = sc.bottom = -0.5; sc.right = sc.top = 0.5; sc.near = 0.05; sc.far = 3;
        sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.004; sun.shadow.radius = 2;
        const sunDir = new THREE.Vector3(0.3, 0.8, 0.5).normalize();
        const flashLight = new THREE.PointLight(0xffb060, 0, 1.6, 2); scene.add(flashLight);

        const root = new THREE.Group(); root.rotation.order = 'YXZ'; rig.add(root);
        const sleeveMat = o.sleeveMat || new THREE.MeshStandardMaterial({ color: 0x4b5541, roughness: 0.95 });
        const gloveMat = o.gloveMat || new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.8 });
        // Unit boxes scaled into shape; rounded so they read as cloth, not crates.
        const unit = Procgen.roundBox(1, 1, 1, 0.22, 1 / 3);
        const mkArm = () => {
            const fore = new THREE.Mesh(unit, sleeveMat), cuff = new THREE.Mesh(unit, gloveMat), hand = new THREE.Mesh(unit, gloveMat);
            for (const m of [fore, cuff, hand]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
            return { fore, cuff, hand };
        };
        const arms = { L: mkArm(), R: mkArm() };

        const flashTex = (() => {
            const c = document.createElement('canvas'); c.width = c.height = 128;
            const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
            gr.addColorStop(0, 'rgba(255,255,235,1)'); gr.addColorStop(0.25, 'rgba(255,210,120,0.95)'); gr.addColorStop(1, 'rgba(255,120,20,0)');
            g.fillStyle = gr; g.beginPath();
            for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, r = i % 2 ? 16 + Math.random() * 10 : 64; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
            g.fill();
            const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
        })();
        const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false }));
        flash.material.color.setScalar(o.flashHdr);
        flash.visible = false;

        // Ejected cases (world space: they keep the rig's speed and fall).
        const shellGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 8); shellGeo.rotateX(Math.PI / 2);
        const shellMat = new THREE.MeshStandardMaterial({ color: 0xd8ad58, metalness: 1, roughness: 0.3 });
        const shells = [];
        for (let i = 0; i < 24; i++) {
            const m = new THREE.Mesh(shellGeo, shellMat); m.visible = false; scene.add(m);
            shells.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0 });
        }
        let shellIdx = 0;
        const rigVel = new THREE.Vector3(), lastRig = new THREE.Vector3(), scl = new THREE.Vector3();
        let rigInit = false;

        // Each gun is built once per set of parts and kept (only the latest
        // set of each kind), with its moving parts' rest poses.
        const built = {};
        let gun = null, anchors = {}, mag = null, mag2 = null, magHome = null, boltPart = null, boltHome = 0, flashT = 0, visible = true;
        let hip = new THREE.Vector3(), hipRot = [0, 0, 0], adsPos = new THREE.Vector3(), style = {};
        const sightLocal = new THREE.Vector3(), pivot = new THREE.Vector3();
        const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q = new THREE.Quaternion();
        const Z = new THREE.Vector3(0, 0, 1);

        function build(kind, parts) {
            const g = opts.makeGun(kind, parts), a = {};
            g.traverse(c => { if (c.name) a[c.name] = c; if (c.isMesh) c.castShadow = c.receiveShadow = true; });
            // The second magazine (the new one held beside the old, or the old one after the swap).
            let m2 = null;
            if (a.mag) { m2 = a.mag.clone(); m2.name = 'mag2'; m2.visible = false; a.mag.parent.add(m2); }
            return {
                gun: g, anchors: a, mag: a.mag || null, mag2: m2, magHome: a.mag ? { p: a.mag.position.clone(), r: a.mag.rotation.clone() } : null,
                boltPart: a.boltPart || null, boltHome: a.boltPart ? a.boltPart.position.z : 0
            };
        }
        function setWeapon(kind, parts = {}) {
            if (gun) root.remove(gun);
            const key = JSON.stringify(parts);
            let b = built[kind];
            if (b && b.key !== key) {
                // The parts changed: the old build goes (its geometry; materials are shared).
                if (flash.parent) flash.parent.remove(flash);
                b.gun.traverse(c => { if (c.isMesh) c.geometry.dispose(); });
                b = null;
            }
            if (!b) { b = built[kind] = build(kind, parts); b.key = key; }
            ({ gun, anchors, mag, mag2, magHome, boltPart, boltHome } = b);
            root.add(gun);
            const u = gun.userData;
            hip.fromArray(u.hip); hipRot = u.hipRot || [0, 0, 0]; style = u.style || {};
            const s = anchors.sight ? anchors.sight.position : new THREE.Vector3(0, 0.08, 0);
            adsPos.set(-s.x, -s.y, -u.adsDist - s.z);
            sightLocal.copy(s);
            const fs = u.flash || 0.2; flash.scale.set(fs, fs, fs);
            if (anchors.muzzle) { anchors.muzzle.add(flash); flash.position.set(0, 0, -fs * 0.3); }
        }

        // Light to match the world: sun direction (world, toward the sun),
        // colour and intensity, the world's environment map, a hemisphere
        // fill, and the gun's shadow map size (0 = none).
        function setLighting(l) {
            if (l.dir) sunDir.fromArray(l.dir).normalize();
            if (l.color !== undefined) sun.color.set(l.color);
            if (l.intensity !== undefined) sun.intensity = l.intensity;
            if (l.env !== undefined) scene.environment = l.env;
            if (l.envIntensity !== undefined) scene.environmentIntensity = l.envIntensity;
            if (l.fill !== undefined) fill.intensity = l.fill;
            if (l.shadow !== undefined) {
                sun.castShadow = l.shadow > 0;
                if (l.shadow > 0 && sun.shadow.mapSize.x !== l.shadow) {
                    sun.shadow.mapSize.set(l.shadow, l.shadow);
                    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
                }
            }
        }

        // Position of anchor `name` in gun space. An anchor may sit on a moving
        // part (a pump forend, a bolt knob) so the hand follows the part.
        function anchor(name, out) {
            if (!anchors[name]) switch (name) {
                case 'pouch': return gun.worldToLocal(rig.localToWorld(out.copy(pouch)));
                case 'pouchR': return gun.worldToLocal(rig.localToWorld(out.copy(pouchR)));
                case 'magwellLow': return anchor('magwell', out).add(v3.set(0, -0.075, 0.012));
                case 'portLow': return anchor('port', out).add(v3.set(-0.012, -0.06, 0.02));
                case 'boltOff': return anchor('bolt', out).add(v3.set(0, 0.03, 0.06));
                case 'boltUp': return anchor('bolt', out).add(v3.set(-0.015, 0.06, 0.02));
                case 'releaseOff': return anchor('release', out).add(v3.set(-0.05, -0.01, 0.01));
                case 'release': return anchor('bolt', out);
            }
            const a = anchors[name] || anchors.gripL;
            if (!a) return out.set(0, 0, 0);
            if (a.parent === gun) return out.copy(a.position);
            a.getWorldPosition(out);
            return gun.worldToLocal(out);
        }
        const tB = new THREE.Vector3();
        function handLocal(h, out) {
            anchor(h.a, out);
            if (h.t > 0 && h.b !== h.a) out.lerp(anchor(h.b, tB), h.t);
            return out;
        }

        function placeArm(arm, handPosLocal, elbow) {
            const hp = gun.localToWorld(v1.copy(handPosLocal));
            gun.getWorldQuaternion(q);
            arm.hand.position.copy(hp); arm.hand.quaternion.copy(q); arm.hand.scale.set(0.052, 0.075, 0.1);
            // Forearm from a little behind the hand to the elbow (off screen).
            const dir = v2.copy(elbow).sub(hp), len = dir.length(); dir.divideScalar(len);
            const start = v3.copy(hp).addScaledVector(dir, 0.05);
            arm.cuff.position.copy(start).addScaledVector(dir, 0.03);
            arm.cuff.quaternion.setFromUnitVectors(Z, dir); arm.cuff.scale.set(0.066, 0.066, 0.06);
            arm.fore.position.copy(start).addScaledVector(dir, (len - 0.05) / 2 + 0.03);
            arm.fore.quaternion.copy(arm.cuff.quaternion); arm.fore.scale.set(0.072, 0.068, Math.max(0.01, len - 0.05));
        }

        // A magazine: home in the well, hidden, in the left hand (off: where
        // in the hand), or dropped (from the well, or from the hand at path
        // `at`, t seconds ago).
        function placeMag(obj, m, pose) {
            obj.visible = m.mode !== 'hidden' && !(m.mode === 'drop' && m.t >= 0.7);
            obj.position.copy(magHome.p); obj.rotation.copy(magHome.r);
            const held = m.mode === 'hand' ? pose.left : m.mode === 'drop' ? m.at : null;
            if (held) obj.position.add(handLocal(held, v2).sub(anchor('magwell', v3)));
            if (held && m.off) obj.position.add(v4.fromArray(m.off));
            if (m.mode === 'drop') {
                // Slides out of the well, then falls under real gravity
                // (world down, whatever the gun's tilt), tumbling a little.
                obj.position.y -= 0.3 * m.t; obj.rotation.x += 1.2 * m.t;
                gun.getWorldQuaternion(q).invert();
                obj.position.addScaledVector(v2.set(0, -1, 0).applyQuaternion(q), 4.9 * m.t * m.t);
            }
        }

        const elbowR = new THREE.Vector3(), elbowL = new THREE.Vector3(), hl = new THREE.Vector3(), hr = new THREE.Vector3();

        // pose: WeaponAnim pose. aspect: width / height. eye: the world camera
        // (its matrixWorld up to date).
        function update(pose, dt, aspect, eye) {
            const fov = o.fov + (o.adsFov - o.fov) * pose.ads;
            if (camera.aspect !== aspect || camera.fov !== fov) { camera.aspect = aspect; camera.fov = fov; camera.updateProjectionMatrix(); }
            eye.matrixWorld.decompose(rig.position, rig.quaternion, scl);
            camera.position.copy(rig.position); camera.quaternion.copy(rig.quaternion); camera.updateMatrixWorld();
            if (rigInit && dt > 0) rigVel.subVectors(rig.position, lastRig).divideScalar(dt);
            if (!rigInit || rigVel.lengthSq() > 400) rigVel.set(0, 0, 0);
            lastRig.copy(rig.position); rigInit = true;
            sun.position.copy(rig.position).addScaledVector(sunDir, 1.5); sun.target.position.copy(rig.position);
            if (!gun) return;
            const a = pose.ads, h = 1 - a;
            // The gun turns about its grip at the hip and about the line of
            // sight when aimed, so a roll never drags the sights off the aim.
            pivot.set(0, 0, 0).lerp(sightLocal, a);
            gun.position.copy(pivot).negate();
            root.position.copy(hip).lerp(adsPos, a).add(v1.set(pose.x, pose.y, pose.z)).add(pivot);
            root.rotation.set(hipRot[0] * h + pose.pitch, hipRot[1] * h + pose.yaw, hipRot[2] * h + pose.roll);
            if (boltPart) {
                const u = boltPart.userData, lp = u.lift ? u.liftPart || 0.3 : 0, b = pose.bolt;
                boltPart.position.z = boltHome + (lp ? Math.max(0, (b - lp) / (1 - lp)) : b) * (u.travel || 0.05);
                if (u.lift) boltPart.rotation.z = u.lift * Math.min(1, b / lp);
            }
            scene.updateMatrixWorld();

            if (mag) {
                placeMag(mag, pose.mag || { mode: 'home' }, pose);
                placeMag(mag2, pose.mag2 || { mode: 'hidden' }, pose);
            }
            const item = anchors.shellItem;
            if (item) {
                const right = pose.rightItem === 'shell', hand = right ? pose.right : pose.leftItem === 'shell' ? pose.left : null;
                item.visible = !!hand;
                if (hand) item.position.copy(handLocal(hand, v2)).add(v3.set(right ? -0.005 : 0.005, 0.03, -0.01));
            }

            scene.updateMatrixWorld();
            // Each elbow hangs a forearm's length below and behind its hand
            // (offsets in the rig's frame: x right, y up, z back).
            gun.localToWorld(handLocal(pose.right, hr)); gun.localToWorld(handLocal(pose.left, hl));
            elbowR.copy(hr).add(v1.set(0.07, -0.22, 0.2).applyQuaternion(rig.quaternion));
            elbowL.copy(hl).add(v1.set(-0.1, -0.24, 0.16).applyQuaternion(rig.quaternion));
            placeArm(arms.R, handLocal(pose.right, hr), elbowR);
            placeArm(arms.L, handLocal(pose.left, hl), elbowL);

            flashT = Math.max(0, flashT - dt);
            flash.visible = flashT > 0;
            flashLight.intensity = Math.max(0, flashLight.intensity - dt * 70);
            if (anchors.muzzle) anchors.muzzle.getWorldPosition(flashLight.position);

            for (const s of shells) {
                if (s.life <= 0) continue;
                s.life -= dt;
                s.v.y -= 7 * dt;
                s.m.position.addScaledVector(s.v, dt);
                s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt;
                if (s.life <= 0) s.m.visible = false;
            }
        }

        // A shot: flash, light and a case out of the port.
        function fire(ads) {
            flashT = 0.04;
            flash.material.rotation = Math.random() * Math.PI * 2;
            const fs = (gun ? gun.userData.flash || 0.2 : 0.2) * (1 - ads * 0.45) * (0.85 + Math.random() * 0.3);
            flash.scale.set(fs, fs, fs);
            flashLight.intensity = 4 * (gun && gun.userData.flashLight !== undefined ? gun.userData.flashLight : 1);
            if (gun && !gun.userData.manualEject) eject();
        }
        // A case out of the ejection port (by itself for a bolt action or a pump).
        // userData.caseColor / caseScale turn it into, say, a shotgun hull.
        const caseMats = {};
        function eject() {
            if (!gun || !anchors.eject) return;
            const s = shells[shellIdx++ % shells.length], u = gun.userData;
            if (u.caseColor) {
                s.m.material = caseMats[u.caseColor] || (caseMats[u.caseColor] = new THREE.MeshStandardMaterial({ color: u.caseColor, roughness: 0.5 }));
            } else s.m.material = shellMat;
            const cs = u.caseScale || 1; s.m.scale.set(cs * 1.1, cs * 1.1, cs);
            anchors.eject.getWorldPosition(s.m.position);
            gun.getWorldQuaternion(q);
            s.v.set(1.1 + Math.random() * 0.6, 0.9 + Math.random() * 0.6, 0.3 + Math.random() * 0.3).applyQuaternion(q).add(rigVel);
            s.w.set(Math.random() * 30 - 15, Math.random() * 30 - 15, 0);
            s.m.quaternion.copy(q);
            s.life = 0.7; s.m.visible = true;
        }

        // The muzzle in normalised screen coordinates (-1..1).
        function muzzleNdc() {
            if (!anchors.muzzle) return { x: 0.3, y: -0.3 };
            anchors.muzzle.getWorldPosition(v1).project(camera);
            return { x: v1.x, y: v1.y };
        }
        return {
            scene, camera, setWeapon, setLighting, update, fire, eject, muzzleNdc,
            // The gun's WeaponAnim overrides (userData.style), and its userData.
            get style() { return style; },
            get data() { return gun ? gun.userData : {}; },
            // Live placement, for tuning from the console: { hip, hipRot, adsPos, options }.
            get placement() { return { hip, hipRot, adsPos, options: o }; },
            // Whether there is anything to draw this frame.
            get active() { return visible && !!gun; },
            set visible(v) { visible = v; }, get visible() { return visible; }
        };
    }
    return { create };
})();
