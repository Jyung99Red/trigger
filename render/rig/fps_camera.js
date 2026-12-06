// A first-person camera: look angles (degrees, yaw 0 looks along -z, yaw > 0
// turned left, pitch > 0 up), a roll (a lean), field of view, head bob, and
// the punch and landing dip from a WeaponAnim pose. The punch is only seen: where bullets
// go is the game's business.
//
// Reusable: needs a three.js PerspectiveCamera and numbers.
const FpsCamera = (() => {
    const DEFAULTS = { bobY: 0.018, bobX: 0.008, sprintRoll: 0.006, near: 0.03 };
    const D = Math.PI / 180;

    function create(camera, opts = {}) {
        const o = { ...DEFAULTS, ...opts };
        let phase = 0, amp = 0;
        camera.rotation.order = 'YXZ';
        camera.near = o.near;
        return {
            // st: { x, eyeY, z, yaw, pitch, roll (degrees, > 0 tips the view's top left), fov (vertical degrees),
            //   stepRate, grounded, sprint, ads, pose }
            update(dt, st) {
                if (Math.abs(camera.fov - st.fov) > 1e-3) { camera.fov = st.fov; camera.updateProjectionMatrix(); }
                const moving = st.grounded ? Math.min(1.4, (st.stepRate || 0) / 2.4) : 0;
                amp += (moving - amp) * Math.min(1, dt * 8);
                phase += dt * Math.PI * Math.max(0.6, st.stepRate || 0);
                const k = amp * (1 - (st.ads || 0) * 0.8);
                const bobY = (-Math.abs(Math.cos(phase)) * 2 + 1) * o.bobY * k, bobX = Math.sin(phase) * o.bobX * k;
                const pose = st.pose;
                const yaw = st.yaw * D + (pose ? pose.camYaw : 0), pitch = st.pitch * D + (pose ? pose.camPitch : 0);
                const rx = Math.cos(yaw), rz = -Math.sin(yaw);
                camera.position.set(st.x + rx * bobX, st.eyeY + bobY + (pose ? pose.camY : 0), st.z + rz * bobX);
                camera.rotation.set(pitch, yaw, (st.roll || 0) * D + (pose ? pose.camRoll : 0) + Math.sin(phase) * o.sprintRoll * k * (st.sprint ? 1 : 0.3));
            }
        };
    }
    return { create, DEFAULTS };
})();
