// The shooter's body: look angles, walking, sprinting, crouching, jumping,
// leaning round a corner, and collision with boxes and with the other
// bodies (world.units: none walks into another). Look angles are degrees; yaw 0
// faces -z, yaw > 0 is turned left, pitch > 0 looks up.
const Player = (() => {
    function create(cfg, spawn) {
        return {
            x: spawn.x, y: 0, z: spawn.z, vx: 0, vy: 0, vz: 0,
            yaw: spawn.yaw || 0, pitch: 0,
            onGround: true, crouched: false, crouch: 0, height: cfg.height,
            sprinting: false, sprintLock: false, speed01: 0, stepDist: 0, airTime: 0,
            // -1 leaned fully left .. 1 fully right (eased toward the input).
            lean: 0
        };
    }

    function look(p, cfg, dYaw, dPitch) {
        p.yaw += dYaw;
        if (p.yaw > 180) p.yaw -= 360; else if (p.yaw < -180) p.yaw += 360;
        p.pitch = M.clamp(p.pitch + dPitch, -cfg.pitchLimit, cfg.pitchLimit);
    }

    // Where the eye is (bullets start there): over the feet, out to the side
    // and a little lower when leaning.
    function eye(p, cfg) {
        const l = p.lean || 0, L = cfg.lean, y = p.yaw * M.RAD;
        return { x: p.x + Math.cos(y) * L.side * l, y: p.y + M.lerp(cfg.eye, cfg.crouchEye, M.smooth(0, 1, p.crouch)) - L.down * Math.abs(l),
            z: p.z - Math.sin(y) * L.side * l };
    }

    // How much of a full lean to side `dir` (1 right, -1 left) fits before
    // the head comes within cfg.lean.clear of a wall, 0..1.
    function leanRoom(p, map, cfg, dir) {
        const L = cfg.lean, y = p.yaw * M.RAD;
        const o = { x: p.x, y: p.y + M.lerp(cfg.eye, cfg.crouchEye, M.smooth(0, 1, p.crouch)), z: p.z };
        const h = Range.raycast(map, o, { x: Math.cos(y) * dir, y: 0, z: -Math.sin(y) * dir }, L.side + L.clear);
        return h ? M.clamp((h.t - L.clear) / L.side, 0, 1) : 1;
    }

    // input: { move: {f, s}, sprint, crouch, jump, ads, lean (-1 left, 0, 1 right) }
    // gun: { speed, adsMove } of the weapon in hand; ads: 0..1 aim blend.
    function step(world, input, dt, gun, ads) {
        const cfg = world.cfg.player, p = world.player, map = world.map, ev = world.events;
        const f = input.move.f, s = input.move.s;

        // Crouch, unless there is no room to stand up.
        let wantCrouch = !!input.crouch;
        if (!wantCrouch && p.crouched && Range.overlaps(map, p.x, p.y, p.z, cfg.radius - 0.01, cfg.height)) wantCrouch = true;

        // Sprint: forward, not aiming, not locked out by a shot until the key is let go.
        if (!input.sprint) p.sprintLock = false;
        const canSprint = input.sprint && !p.sprintLock && f >= cfg.sprintForward && !input.ads && (p.onGround || p.sprinting);
        if (canSprint && !p.sprinting) {
            if (p.crouched) { wantCrouch = false; ev.push({ type: 'standUp' }); }
        }
        p.sprinting = canSprint;
        if (p.sprinting) wantCrouch = false;
        p.crouched = wantCrouch;
        p.crouch = M.approach(p.crouch, p.crouched ? 1 : 0, dt / cfg.crouchTime);
        p.height = M.lerp(cfg.height, cfg.crouchHeight, p.crouch);

        // Wanted velocity.
        const yaw = p.yaw * M.RAD, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
        let wx = fx * f + rx * s, wz = fz * f + rz * s;
        const wl = Math.hypot(wx, wz);
        if (wl > 1) { wx /= wl; wz /= wl; }
        let speed = p.sprinting ? cfg.sprint : p.crouched ? cfg.crouchSpeed : cfg.walk;
        if (f < 0 && !p.sprinting) speed *= cfg.backMul;
        speed *= (gun ? gun.speed : 1) * (gun && !p.sprinting ? M.lerp(1, gun.adsMove, ads) : 1);
        wx *= speed; wz *= speed;

        const moving = wl > 0.01;
        if (p.onGround) {
            const dx = wx - p.vx, dz = wz - p.vz, dl = Math.hypot(dx, dz);
            const stepV = (moving ? cfg.accel : cfg.brake) * dt;
            if (dl <= stepV) { p.vx = wx; p.vz = wz; } else { p.vx += dx / dl * stepV; p.vz += dz / dl * stepV; }
        } else if (moving) {
            const dx = wx - p.vx, dz = wz - p.vz, dl = Math.hypot(dx, dz), stepV = cfg.airAccel * dt;
            if (dl <= stepV) { p.vx = wx; p.vz = wz; } else { p.vx += dx / dl * stepV; p.vz += dz / dl * stepV; }
        }

        if (input.jump && p.onGround) {
            p.vy = cfg.jump; p.onGround = false;
            if (p.crouched) { p.crouched = false; ev.push({ type: 'standUp' }); }
            ev.push({ type: 'jump' });
        }

        // Horizontal move, one axis at a time, stepping up low boxes.
        const r = cfg.radius;
        moveAxis(world, p, map, cfg, 'x', p.vx * dt, r);
        moveAxis(world, p, map, cfg, 'z', p.vz * dt, r);
        p.x = M.clamp(p.x, map.bounds.x[0] + r, map.bounds.x[1] - r);
        p.z = M.clamp(p.z, map.bounds.z[0] + r, map.bounds.z[1] - r);

        // Vertical.
        const wasGround = p.onGround, fallV = p.vy;
        const floor = Range.groundUnder(map, p.x, p.y, p.z, r, 0.001);
        if (p.onGround) {
            if (p.y - floor > cfg.stepHeight) p.onGround = false;
            else { p.y = floor; p.vy = 0; }
        }
        if (!p.onGround) {
            p.vy -= cfg.gravity * dt;
            const ny = p.y + p.vy * dt;
            const below = Range.groundUnder(map, p.x, Math.max(p.y, ny), p.z, r, 0.001);
            if (ny <= below) { p.y = below; p.onGround = true; p.vy = 0; }
            else if (p.vy > 0 && Range.overlaps(map, p.x, ny, p.z, r, p.height)) p.vy = 0;
            else p.y = ny;
            p.airTime += dt;
        }
        if (p.onGround && !wasGround) {
            ev.push({ type: 'land', speed: Math.max(0, -fallV) });
            p.airTime = 0;
        }

        // Footsteps.
        const hs = Math.hypot(p.vx, p.vz);
        p.speed01 = M.clamp(hs / cfg.walk, 0, 1.6);
        if (p.onGround && hs > 1 && !p.crouched) {
            p.stepDist += hs * dt;
            const stride = p.sprinting ? cfg.sprintStride : cfg.stride;
            if (p.stepDist >= stride) { p.stepDist -= stride; ev.push({ type: 'step', sprint: p.sprinting }); }
        } else if (hs < 0.5) p.stepDist = cfg.stride * 0.6;

        // Lean: eases over, stands straight to sprint, and a wall holds the
        // head back (at once, if the body moved or turned up to one).
        const want = p.sprinting ? 0 : M.clamp(input.lean || 0, -1, 1);
        p.lean += ((want ? want * leanRoom(p, map, cfg, Math.sign(want)) : 0) - p.lean) * M.expK(dt, 3 / cfg.lean.time);
        if (Math.abs(p.lean) < 1e-4 && !want) p.lean = 0;
        else if (p.lean) p.lean = Math.sign(p.lean) * Math.min(Math.abs(p.lean), leanRoom(p, map, cfg, Math.sign(p.lean)));
    }

    function moveAxis(world, p, map, cfg, axis, delta, r) {
        if (!delta) return;
        const old = p[axis];
        p[axis] += delta;
        // Another body in the way stops this axis, as a wall would.
        if (pressed(world, p, r, axis === 'x' ? old : p.x, axis === 'z' ? old : p.z)) {
            p[axis] = old;
            if (axis === 'x') p.vx = 0; else p.vz = 0;
            return;
        }
        const b = Range.overlaps(map, p.x, p.y + 0.001, p.z, r, p.height);
        if (!b) return;
        // Step up onto something low enough with room above it.
        if (p.onGround && b.max[1] - p.y <= cfg.stepHeight && !Range.overlaps(map, p.x, b.max[1] + 0.001, p.z, r, p.height)) {
            p.y = b.max[1];
            return;
        }
        p[axis] = old;
        if (axis === 'x') p.vx = 0; else p.vz = 0;
    }

    // Is body `p`, moved from (ox, oz), now closer into another living
    // body (world.units, same radius) it overlaps? Moving apart is free,
    // so bodies that ended up inside each other can still part.
    function pressed(world, p, r, ox, oz) {
        const us = world.units;
        if (!us) return false;
        const R = 2 * r;
        for (const u of us) {
            const q = u.body;
            if (q === p || !u.alive || !q) continue;
            if (p.y >= q.y + q.height || q.y >= p.y + p.height) continue;
            const d2 = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
            if (d2 < R * R && d2 < (ox - q.x) ** 2 + (oz - q.z) ** 2 - 1e-9) return true;
        }
        return false;
    }
    // Push body `p` by (dx, dz) unless that puts it into a box (each axis
    // on its own) or out of the map.
    function shove(p, map, cfg, dx, dz) {
        const r = cfg.radius;
        for (const [k, v] of [['x', dx], ['z', dz]]) {
            if (!v) continue;
            const old = p[k];
            p[k] += v;
            if (Range.overlaps(map, p.x, p.y + 0.001, p.z, r, p.height)) p[k] = old;
        }
        p.x = M.clamp(p.x, map.bounds.x[0] + r, map.bounds.x[1] - r);
        p.z = M.clamp(p.z, map.bounds.z[0] + r, map.bounds.z[1] - r);
    }

    return { create, look, eye, leanRoom, step, shove };
})();
