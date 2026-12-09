// Every tunable number of the game lives here. Plain data, no logic.
// Angles in degrees, distances in metres, times in seconds, speeds in m/s.
// Directions: the range runs toward -z; +x is to the right of a shooter
// standing on the firing line.
const gameConfig = {
    sim: { maxFrame: 1 / 20, maxRange: 400 },

    player: {
        radius: 0.32, height: 1.8, crouchHeight: 1.2,
        eye: 1.62, crouchEye: 1.08, crouchTime: 0.16,
        walk: 4.8, sprint: 7.0, crouchSpeed: 2.6, backMul: 0.85,
        // Ground acceleration toward the wanted speed, braking with no input,
        // and how much control is left in the air.
        accel: 48, brake: 60, airAccel: 9,
        jump: 4.7, gravity: 15, stepHeight: 0.36,
        pitchLimit: 88,
        // Sprint needs this much forward stick.
        sprintForward: 0.5,
        // Metres between footsteps.
        stride: 2.0, sprintStride: 2.7,
        // A fall faster than this makes a landing thud.
        landSpeed: 3,
        // Leaning round a corner (Q / E): at full lean the eye is `side` m
        // out to the side and `down` m lower and the view rolls `roll`
        // degrees; most of the way over in `time` s (eased). The head keeps
        // `clear` m off a wall (less room, less lean). Sprinting stands up.
        lean: { side: 0.38, down: 0.06, roll: 11, time: 0.22, clear: 0.16 }
    },

    // Player defaults; the pause menu changes them per player.
    settings: {
        sens: 2.5,          // x 0.022 degrees per mouse count (Source scale)
        adsSens: 1.0,       // on top of the zoom-matched ADS sensitivity
        fov: 95,            // horizontal at 16:9
        // Aim, sprint, crouch and lean toggle by default (the user's, 2026-12-07).
        adsMode: 'toggle', sprintMode: 'toggle', crouchMode: 'toggle', leanMode: 'toggle',
        volume: 0.8, damageNumbers: true, invertY: false,
        quality: 'medium',  // key of graphics.quality
        touchSens: 1.0,     // x touch.degPerPx
        map: 'range'        // 'range' | 'village' (Sim.MAPS)
    },
    look: { degPerCount: 0.022, spikeCounts: 600 },
    // Touch screens (ui/touch.js): degrees turned per CSS pixel dragged (x
    // the touchSens setting; aiming, matched to the zoom as for the mouse).
    // The stick: `radius` px; it starts where a thumb lands in the left
    // `zone` of the screen (a fraction of its width), resting at `home`
    // (fractions of the screen from its top left); `dead` (a fraction of
    // the radius) does nothing; pushed forward past `sprint` radii, a
    // sprint; a thumb past `follow` radii drags it along. `settings`: the
    // defaults that differ on a touch screen.
    touch: {
        degPerPx: 0.16,
        stick: { radius: 58, zone: 0.42, home: [0.18, 0.72], dead: 0.12, sprint: 1.2, follow: 1.6 },
        settings: { fov: 90 }
    },

    // Picture: light, sky, post-processing. Colours are hex (sRGB); light
    // intensities in three.js units; the sun direction points at the sun.
    graphics: {
        toneMapping: 'aces',        // 'aces' | 'agx' | 'neutral'
        exposure: 1.0,
        sun: { dir: [0.5, 0.78, 0.38], color: 0xfff0d8, intensity: 3.2 },
        env: 0.8,                   // sky light and reflections (image-based)
        hemi: { sky: 0xdfe8ff, ground: 0x6b5a42, intensity: 0.15 },
        sky: {
            zenith: 0x3d74c4, horizon: 0xbcd0e2, ground: 0x6f6650, sunDisk: 40,
            clouds: { cover: 0.56, amount: 0.9, scale: 1.1, bright: 1.25, wind: [0.004, 0.0015] }
        },
        fog: { color: 0xb9cad8, density: 0.0024 },
        // Sun shadow box around the player: half its width, metres covered
        // ahead (downrange) and behind; soft edge radius in texels.
        shadow: { halfWidth: 26, ahead: 62, behind: 14, bias: -0.0002, normalBias: 0.04, radius: 2 },
        // View model: hemisphere fill and how much of the sky light it gets
        // (enough that a black gun's shaded side keeps its shape).
        gun: { fill: 0.6, env: 0.9 },
        ao: { radius: 0.8, intensity: 3.2, bias: 0.1, fade: 70 },
        bloom: { strength: 0.9, threshold: 1.6, knee: 0.8, levels: 6 },
        grade: { contrast: 1.1, saturation: 1.08, warmth: 0.025, vignette: 0.22, grain: 0.018 },
        // Indoors (range.hall): sky light and fill turned down as you go in,
        // the gun's sun turned into the lamps overhead (gunKey); the lamps
        // (one point light per row of panels, candela; panels drawn this
        // bright) and the bench lamp.
        indoor: { env: 0.3, hemi: 0.05, gunEnv: 0.6, gunFill: 1.2, lamp: { color: 0xfff1de, intensity: 22, distance: 22, panel: 5 },
            // The gun's key light indoors, in place of its sun: the lamps
            // overhead (world direction toward them).
            gunKey: { dir: [0.1, 1, 0.15], color: 0xfff1de, intensity: 3 },
            benchLamp: { color: 0xfff4e6, intensity: 2.2, distance: 3 },
            // A spot on the bench's stand, so the gun shown there reads: from
            // in front, above and left as seen from it (offset from the
            // stand, metres).
            benchKey: { color: 0xfff6ec, intensity: 6, from: [0.7, 0.9, -0.75], angle: 0.5, penumbra: 0.7, distance: 4 },
            // What the gun on the bench reflects in place of the sky: a grey
            // room (5 m out; bright enough that a black gun turned any way
            // keeps its detail, dark enough that it stays black) with
            // softboxes, `at` metres from the stand (world axes; the bench's
            // camera looks along +z from a little above), w x h, colour
            // times k: one low in front (what the side turned to the camera
            // reflects), one overhead, a strip behind (glints along the
            // top) and one each side (edges).
            benchEnv: { intensity: 1, room: 0x959391, panels: [
                { at: [0, -1, -4.8], w: 9, h: 4, color: 0xfff6ee, k: 2.5 },
                { at: [0, 4.8, -0.5], w: 3, h: 1.5, color: 0xffffff, k: 2 },
                { at: [0, 1.1, 4.8], w: 9, h: 1, color: 0xffffff, k: 5 },
                { at: [-4.8, 1.5, 1], w: 0.8, h: 4, color: 0xfff2e4, k: 10 },
                { at: [4.8, 1.5, 1], w: 0.8, h: 4, color: 0xeef3ff, k: 7.5 }] },
            // The frame's look at the bench, eased in with its camera:
            // ambient occlusion only at the gun's own scale (radius m; at
            // the world's it darkens the board round the gun), a lighter
            // vignette.
            benchLook: { ao: { radius: 0.06, intensity: 1.5 }, vignette: 0.05 } },
        // Emitters burn above white so they glow.
        tracerHdr: 5, sparkHdr: 6,
        // Shots and hits (render/rig/muzzle_flash.js, render/fx.js); each
        // gun's own flash is its `flash` (weapons below).
        fx: {
            // Muzzle flash: how long it burns (it always shows for at least
            // one frame), the flame's brightness above white and its core's
            // (x the flame's), the colours of the core, the flame and the
            // flame's tips, its size aiming down sights
            // (share), the glow round it (glowNoBloom times brighter with
            // bloom off), its light (on the hands and gun: vm, vmRange m;
            // on the world, from the muzzle: world, worldRange; for `time` s) and
            // the burning powder grains it throws (m/s, s, m; stretch: s of
            // flight drawn as a streak; spread: sideways share).
            flash: { time: 0.05, hdr: 4, coreHdr: 2, core: 0xfff4d8, color: 0xffa03a, tip: 0xff4c10, adsScale: 0.85, glow: 0.25, glowNoBloom: 2.5,
                light: { color: 0xffb060, vm: 4, vmRange: 1.6, world: 2.5, worldRange: 8, time: 0.06 },
                sparks: { speed: [14, 34], life: [0.04, 0.12], size: 0.005, stretch: 0.01, spread: 0.12 } },
            // A soldier's muzzle flash (its gun's look, as fitted): `size` x
            // as big; it lights the world (the one muzzle light, the
            // player's own shot first) only within `light` m of the eye.
            soldierFlash: { size: 1, light: 30 },
            // Smoke after a shot, out of the muzzle as seen on screen (from
            // `at` metres in front of the eye), n puffs per unit of the
            // gun's flash.smoke.
            smoke: { color: 0xd6d4ce, n: 2, at: 0.85, size: [0.06, 0.6], life: [1.0, 2.2], speed: [0.4, 1.3], rise: 0.3, alpha: 0.26 },
            // Light on dust and smoke (they have no normals), outdoors and
            // indoors; their drift outdoors (m/s; none indoors).
            light: { outdoor: 1.15, indoor: 0.6 }, wind: [0.35, 0.04, 0.15],
            // A hit grows with distance so far ones stay visible: x (1 + d /
            // grow), at most max; a shotgun pellet's is smaller, throws half
            // as much and this share of a bullet's sparks.
            far: { grow: 60, max: 3 }, pellet: 0.5, pelletSparks: 0.25,
            // Sparks and hot points are kept at least this many pixels wide
            // (dimmer as they are widened), so far hits still show.
            sparkPx: 3,
            // Bullet holes and scuffs, projected on the surface as drawn;
            // past max the oldest goes.
            decals: { max: 400 },
            // What a hit throws, by what it hits: the box's look, else its
            // mat (base: start from that one and replace what is given).
            // Emitters: puff (dust that billows and drifts), spray (fast
            // streaks of dust), chunk (bits that fall and bounce), splinter
            // (long thin bits), spark (hot streaks), flash (a hot point
            // where it struck, a few hundredths of a second). n: how many
            // (a fraction: that chance of one more); size m ([start, end],
            // or one size; a spark's is its width); life [min, max] s;
            // speed [min, max] m/s out of the surface (half straight out,
            // half back toward the shooter); spread (0 a narrow jet, 1
            // every way out); up (more speed upward, at most, m/s); alpha;
            // drag (1/s); g (gravity, m/s2); stretch (s of flight drawn as
            // a streak). Sparks fly by how the bullet came in, not by
            // spread: lift [min, max] degrees up off the surface (a
            // glancing hit's lower: at most its own angle off the surface
            // plus the min); square on they splash out every way round,
            // glancing they go on the bullet's way within fan degrees either
            // side, glance times faster at a graze; color white-hot, cooling
            // to cool over their life; bounce off the ground. decal: kind
            // (the atlas in render/fx.js) and size, m (the mark itself is
            // about half as wide, its halo the rest).
            impacts: {
                concrete: {
                    flash: { n: 1, size: [0.07, 0.04], life: [0.03, 0.05], color: 0xfff2d8, alpha: 0.9 },
                    puff: { n: 4, color: 0xbcb7ad, size: [0.06, 0.5], life: [0.8, 1.4], speed: [0.8, 2.2], spread: 0.45, up: 0.3, alpha: 0.4, drag: 3.5 },
                    spray: { n: 7, color: 0xc9c4b9, size: [0.025, 0.06], life: [0.15, 0.3], speed: [4, 10], spread: 0.35, alpha: 0.55, drag: 4, g: 4, stretch: 0.025 },
                    chunk: { n: 7, color: 0x7d7970, size: 0.016, life: [0.6, 1.1], speed: [2, 5], spread: 0.6, up: 1.5, g: 9.8, drag: 0.4 },
                    spark: { n: 9, size: 0.018, life: [0.08, 0.26], speed: [5, 15], lift: [8, 50], fan: 40, glance: 0.5, g: 9.8, drag: 2, stretch: 0.02,
                        color: 0xffd49a, cool: 0xff5a14 },
                    decal: { kind: 'concrete', size: 0.15 }
                },
                paint: { base: 'concrete', puff: { color: 0xe2dfd8 }, spray: { color: 0xebe8e1 }, chunk: { color: 0xdcd9d1 }, decal: { kind: 'paint', size: 0.15 } },
                ceiling: { base: 'concrete', puff: { color: 0xd8d6d0, n: 5 }, chunk: { color: 0xd0cdc5, size: 0.012 }, spark: { n: 0 }, flash: { n: 0 }, decal: { kind: 'paint', size: 0.12 } },
                dirt: {
                    puff: { n: 5, color: 0xb6a284, size: [0.08, 0.75], life: [1.1, 2.0], speed: [0.6, 2], spread: 0.5, up: 1.2, alpha: 0.45, drag: 3 },
                    spray: { n: 10, color: 0x5e4b36, size: [0.035, 0.07], life: [0.25, 0.5], speed: [4, 9], spread: 0.35, up: 2, alpha: 0.8, drag: 2, g: 9.8, stretch: 0.03 },
                    chunk: { n: 9, color: 0x4f3e2c, size: 0.02, life: [0.6, 1.1], speed: [2, 5.5], spread: 0.5, up: 2.5, g: 9.8, drag: 0.4 },
                    // Now and then a stone.
                    spark: { n: 0.35, size: 0.012, life: [0.04, 0.12], speed: [4, 9], lift: [20, 60], fan: 50, g: 9.8, drag: 2, stretch: 0.018,
                        color: 0xffd49a, cool: 0xff5a14 },
                    decal: { kind: 'dirt', size: 0.26 }
                },
                wood: {
                    puff: { n: 3, color: 0xcdb289, size: [0.05, 0.38], life: [0.6, 1.1], speed: [0.6, 1.6], spread: 0.5, up: 0.2, alpha: 0.32, drag: 3.5 },
                    splinter: { n: 8, color: 0xc89e66, size: 0.035, life: [0.7, 1.2], speed: [2.5, 6], spread: 0.6, up: 1.5, g: 9.8, drag: 0.6 },
                    chunk: { n: 4, color: 0x8a6a44, size: 0.012, life: [0.5, 0.9], speed: [1.5, 4], spread: 0.6, up: 1, g: 9.8, drag: 0.5 },
                    decal: { kind: 'wood', size: 0.12 }
                },
                steel: {
                    flash: { n: 1, size: [0.08, 0.05], life: [0.035, 0.055], color: 0xfff6e0, alpha: 1 },
                    spark: { n: 26, size: 0.016, life: [0.15, 0.5], speed: [6, 16], lift: [2, 22], fan: 22, glance: 0.6, g: 9.8, drag: 1.4, stretch: 0.02,
                        color: 0xffdca8, cool: 0xff5010 },
                    puff: { n: 2, color: 0x9c9b98, size: [0.04, 0.3], life: [0.5, 0.9], speed: [0.5, 1.5], spread: 0.6, alpha: 0.25, drag: 3.5 }
                },
                start: { base: 'steel' },
                // The village: lime plaster over brick, stone, roof slabs, asphalt.
                plaster: { base: 'paint', puff: { color: 0xd6cbb8 }, spray: { color: 0xdccfba }, chunk: { color: 0xa8674a, n: 6 }, decal: { kind: 'paint', size: 0.17 } },
                ochre: { base: 'plaster', puff: { color: 0xd4b88f }, spray: { color: 0xd9bd92 } },
                white: { base: 'plaster', puff: { color: 0xe4e0d6 }, spray: { color: 0xece8de } },
                stone: { base: 'concrete', puff: { color: 0xb3a890 }, spray: { color: 0xc0b59c }, chunk: { color: 0x8a8068, n: 9 }, spark: { n: 12 } },
                well: { base: 'stone' },
                roof: { base: 'concrete' },
                asphalt: { base: 'concrete', puff: { color: 0x8e8b86, n: 3 }, spray: { color: 0x55534f }, chunk: { color: 0x2f2f30, n: 8 }, spark: { n: 5 }, decal: { kind: 'concrete', size: 0.13 } },
                // A teammate in the way (the bullet stops, no harm): a scuff of cloth.
                cloth: {
                    puff: { n: 2, color: 0x8b8670, size: [0.04, 0.2], life: [0.3, 0.6], speed: [0.4, 1.2], spread: 0.6, alpha: 0.3, drag: 5 },
                    chunk: { n: 3, color: 0x6b6450, size: 0.008, life: [0.3, 0.6], speed: [1, 3], spread: 0.7, up: 0.5, g: 9.8, drag: 1.5 }
                },
                dummy: {
                    puff: { n: 3, color: 0xd8c49a, size: [0.04, 0.3], life: [0.5, 0.9], speed: [0.6, 1.5], spread: 0.6, alpha: 0.35, drag: 4 },
                    chunk: { n: 5, color: 0xb59c6e, size: 0.012, life: [0.4, 0.8], speed: [1.5, 3.5], spread: 0.7, up: 1, g: 9.8, drag: 1.5 }
                },
                popup: { base: 'dummy', puff: { color: 0xe2d2ae }, chunk: { color: 0xa88f63 } },
                // A soldier: a dark mist, drops, threads of cloth; no mark.
                soldier: {
                    puff: { n: 4, color: 0x7a241b, size: [0.06, 0.36], life: [0.3, 0.6], speed: [0.5, 1.6], spread: 0.6, alpha: 0.6, drag: 5 },
                    spray: { n: 6, color: 0x4a130e, size: [0.012, 0.03], life: [0.2, 0.45], speed: [2, 5], spread: 0.5, alpha: 0.85, drag: 2, g: 9.8, stretch: 0.02 },
                    chunk: { n: 3, color: 0x6b6450, size: 0.008, life: [0.3, 0.6], speed: [1, 3], spread: 0.7, up: 0.5, g: 9.8, drag: 1.5 }
                }
            }
        },
        // Resolution: the screen's pixel ratio, at most pixelRatio, but on a
        // small dense screen (a phone) raised until its short side draws at
        // least `rows` pixels (never past the screen's own); samples: MSAA;
        // ao: AO samples (0 = off), aoHalf: AO at half resolution; shadow /
        // gunShadow: map sizes (0 = off). Every preset keeps the light's
        // basics, the sun's shadow, the gun's own and AO; low has them
        // coarser and no bloom.
        quality: {
            low: { pixelRatio: 1, rows: 540, samples: 2, ao: 6, aoHalf: true, bloom: false, shadow: 2048, gunShadow: 512 },
            medium: { pixelRatio: 1.25, rows: 720, samples: 4, ao: 10, aoHalf: true, bloom: true, shadow: 2048, gunShadow: 1024 },
            high: { pixelRatio: 2, rows: 1080, samples: 4, ao: 16, aoHalf: false, bloom: true, shadow: 4096, gunShadow: 2048 }
        }
    },

    // Slot order on keys 1-6.
    loadout: ['akm', 'm4a1', 'mp5', 'shotgun', 'm700', 'pistol'],

    // The view model and camera react to these (no effect on where bullets go):
    //   back/rise/roll/side   gun kick at the hip (metres, radians)
    //   adsBack               kick toward the face aiming down sights (no rise
    //                         there: the sight stays on where bullets go)
    //   cam/camRoll           camera punch in degrees (nearly none in ADS)
    weapons: {
        // AKM: heavy hitter (3 to the body up close), slow and violent; the
        // first shots jump, then the muzzle wanders left and right.
        akm: {
            name: 'AKM 突击步枪', kind: 'akm', mode: 'auto', rpm: 600,
            // Outdoors, as for the M4A1 but heavier; 'akmShotHall' is the
            // reference clip's indoor range.
            shot: 'akmShot',
            mag: 30, chamber: true, speed: 0.93,
            damage: 35, damageFar: 27, falloff: [25, 50], head: 1.5, limb: 0.85,
            adsTime: 0.27, adsZoom: 1.25, adsMove: 0.58, sprintOut: 0.22,
            hipSpread: 2.9, adsSpread: 0.07, moveSpread: 1.8, jumpSpread: 4.5,
            bloom: 0.28, bloomMax: 2.2, bloomDecay: 5,
            // Aim recoil: degrees per shot. upRamp scales the first shots up;
            // pattern is the sideways path (x kickSide, + = right), learnable
            // because it is the same every spray.
            kickUp: 0.46, upRamp: [1.55, 1.3, 1.2, 1.1, 1.05], kickSide: 0.26, kickJitter: 0.07,
            pattern: [0.1, 0.2, 0.3, 0.2, 0, -0.3, -0.6, -0.8, -0.6, -0.2, 0.3, 0.7, 0.9, 0.7, 0.3,
                -0.2, -0.6, -0.8, -0.5, 0, 0.5, 0.8, 0.6, 0.2, -0.3, -0.7, -0.6, -0.2, 0.3, 0.6],
            hipKick: 1.2, crouchKick: 0.85,
            kickTime: 0.045, recover: 0.35, recoverDelay: 0.1, recoverRate: 10,
            vis: { back: 0.055, rise: 0.085, roll: 0.06, side: 0.008, adsBack: 0.06, cam: 0.75, camRoll: 0.7 },
            // Muzzle flash (render/rig/muzzle_flash.js), metres: size (the
            // star seen end on), length and width (the flame along the
            // bore), petals (points of the star; 0: a ragged ball), jets
            // [x, y, z, length] (flame out of side ports; gun space, x right,
            // y up, -z forward), light (share of graphics.fx.flash.light),
            // sparks (burning powder grains), smoke (x graphics.fx.smoke.n).
            // A muzzle part's flash replaces what it gives (sizes as in
            // docs/design.md: a brake 1.35x the stock star, plus its side
            // jets; a hider half; a suppressor almost none). The slant brake
            // vents up and a little right.
            flash: { size: 0.2, length: 0.3, width: 0.1, petals: 0, jets: [[0.3, 0.95, 0, 0.11]], light: 1, sparks: 4, smoke: 1 },
            draw: 0.5, holster: 0.24,
            // Attachments, fitted at the mod bench (see parts on the pistol).
            // An optic sits on a side mount clamped to the receiver's left rail.
            parts: {
                muzzle: {
                    slant: { name: '斜切制退器' },
                    supp: { name: '消音器', note: '枪声小，几乎没有枪口焰；枪头重', mul: { kickUp: 0.92, kickSide: 0.95, adsTime: 1.12, speed: 0.98 }, shot: 'akmShotSupp',
                        flash: { size: 0.045, length: 0.04, width: 0.025, petals: 0, jets: [], light: 0.12, sparks: 0, smoke: 1.6 } },
                    brake: { name: '多孔制退器', note: '压住上跳和左右摆；枪口焰大', mul: { kickUp: 0.85, kickSide: 0.88, adsTime: 1.03 },
                        flash: { size: 0.27, length: 0.2, petals: 0, jets: [[1, 0.05, 0, 0.2], [-1, 0.05, 0, 0.2], [0, 1, 0, 0.08]], light: 1.1, sparks: 4 } }
                },
                optic: {
                    iron: { name: '机械瞄具' },
                    reddot: { name: 'T2 红点', note: '装在左侧的侧装座上，比机械瞄具高', mul: { adsTime: 1.08 } },
                    holo: { name: '全息瞄具', note: '圆圈加中心点；装在侧装座上', mul: { adsTime: 1.1 } }
                },
                mag: {
                    std: { name: '30 发弹匣' },
                    ext: { name: '40 发弹匣', note: 'RPK 弹匣，更长更弯', set: { mag: 40 }, mul: { adsTime: 1.08, reload: 1.08, speed: 0.98 } }
                },
                stock: {
                    wood: { name: '木托' },
                    fold: { name: '下折叠托', note: '钢托架，轻，开镜快；后坐大一点', mul: { kickUp: 1.08, kickSide: 1.06, adsTime: 0.93 } }
                }
            },
            reload: { tac: 2.3, empty: 2.9, tacMarks: { magOut: 0.22, magIn: 0.58 }, emptyMarks: { magOut: 0.16, magIn: 0.48, bolt: 0.78 },
                // Reload foley from the AK reference clip: the catch pressed and
                // the magazine rocking out around magOut, the new one knocking,
                // rocked home and latched around magIn, the bolt pulled to its
                // stop and slamming home on bolt.
                foley: {
                    tac: [
                        ['start', 0.05, 'rustle', -24],
                        ['magOut', -0.2, 'rifleMagRelease', -6], ['magOut', -0.12, 'akMagRock', 0], ['magOut', -0.08, 'akMagRock', -6],
                        ['magOut', 0, 'akMagRock', 0], ['magOut', 0.224, 'tick', -17],
                        ['magIn', -0.212, 'akMagTouch', 0], ['magIn', -0.16, 'akMagTouch', -8], ['magIn', -0.104, 'rifleMagEnter', 3],
                        ['magIn', -0.04, 'akMagRock', -1], ['magIn', 0, 'akMagSeat', 0], ['magIn', 0.06, 'akMagLatch', 1],
                        ['magIn', 0.388, 'tick', -14], ['magIn', 0.388, 'akMagTouch', -16], ['magIn', 0.488, 'tick', -10], ['magIn', 0.488, 'akMagTouch', -14],
                        ['magIn', 0.532, 'rustle', -18]
                    ],
                    empty: [
                        ['start', 0.05, 'rustle', -10],
                        ['magOut', -0.092, 'akMagTouch', -2], ['magOut', -0.052, 'tick', -10], ['magOut', 0, 'rifleMagRelease', -1], ['magOut', 0, 'akMagTouch', -8],
                        ['magOut', 0.08, 'rifleMagRelease', 0], ['magOut', 0.08, 'akMagTouch', -6], ['magOut', 0.248, 'rustle', -10],
                        ['magIn', -0.212, 'akMagTouch', 0], ['magIn', -0.16, 'akMagTouch', -8], ['magIn', -0.084, 'rifleMagEnter', 4],
                        ['magIn', -0.04, 'akMagRock', -1], ['magIn', 0, 'akMagSeat', 0], ['magIn', 0.06, 'akMagLatch', 1], ['magIn', 0.136, 'rifleMagRelease', -10],
                        ['bolt', -0.196, 'rifleMagRelease', -10], ['bolt', -0.164, 'tick', -8], ['bolt', -0.088, 'akBoltBack', 0], ['bolt', -0.052, 'akBoltBack', -4],
                        ['bolt', 0, 'akBoltHome', 0], ['bolt', 0.344, 'rifleMagRelease', -12],
                        ['end', -0.05, 'rustle', -10]
                    ]
                } },
            tracerEvery: 3
        },
        // M4A1: the steady one. Faster, lighter hits (4 to the body), low
        // climb, a small rightward drift, quick to settle.
        m4a1: {
            name: 'M4A1 卡宾枪', kind: 'm4a1', mode: 'auto', rpm: 800,
            // Outdoors: sharp, with a small tail; 'm4a1ShotHall' is the reference
            // clip's indoor range (long hall reverb).
            shot: 'm4a1Shot',
            mag: 30, chamber: true, speed: 0.96,
            damage: 27, damageFar: 21, falloff: [30, 55], head: 1.5, limb: 0.85,
            adsTime: 0.2, adsZoom: 1.35, adsMove: 0.62, sprintOut: 0.18,
            hipSpread: 2.4, adsSpread: 0.03, moveSpread: 1.5, jumpSpread: 4,
            bloom: 0.18, bloomMax: 1.5, bloomDecay: 6,
            kickUp: 0.25, upRamp: [1.3, 1.12, 1.05], kickSide: 0.11, kickJitter: 0.035,
            pattern: [0.1, 0.2, 0.25, 0.3, 0.25, 0.15, 0.1, 0.15, 0.25, 0.3, 0.2, 0, -0.15, -0.2, -0.1,
                0.1, 0.25, 0.3, 0.2, 0, -0.15, -0.2, -0.05, 0.15, 0.3, 0.3, 0.1, -0.1, -0.15, 0],
            hipKick: 1.1, crouchKick: 0.85,
            kickTime: 0.035, recover: 0.5, recoverDelay: 0.08, recoverRate: 13,
            vis: { back: 0.038, rise: 0.05, roll: 0.035, side: 0.005, adsBack: 0.042, cam: 0.4, camRoll: 0.35 },
            // The A2 hider's slots (top and sides) cut the flash into a small star.
            flash: { size: 0.16, length: 0.2, width: 0.07, petals: 5, jets: [], light: 0.85, sparks: 2, smoke: 0.8 },
            draw: 0.42, holster: 0.2,
            // Attachments, fitted at the mod bench (see parts on the pistol).
            // Stock: the back-up iron sights, standing; any optic folds them down.
            parts: {
                muzzle: {
                    a2: { name: 'A2 消焰器' },
                    supp: { name: '消音器', note: '枪声小，几乎没有枪口焰；枪头重', mul: { kickUp: 0.92, kickSide: 0.95, adsTime: 1.12, speed: 0.98 }, shot: 'm4a1ShotSupp',
                        flash: { size: 0.045, length: 0.04, width: 0.025, petals: 0, jets: [], light: 0.12, sparks: 0, smoke: 1.6 } },
                    brake: { name: '制退器', note: '压住上跳；枪口焰大', mul: { kickUp: 0.85, kickSide: 0.92, adsTime: 1.03 },
                        flash: { size: 0.22, length: 0.18, petals: 0, jets: [[1, 0.05, 0, 0.2], [-1, 0.05, 0, 0.2]], light: 1.1, sparks: 3 } }
                },
                optic: {
                    iron: { name: '机械瞄具' },
                    m68: { name: 'M68 红点', note: '筒形红点，装在导轨座上；备用机械瞄具折下', mul: { adsTime: 1.1 } },
                    reddot: { name: 'T2 红点', note: '小而轻', mul: { adsTime: 1.06 } },
                    holo: { name: '全息瞄具', note: '圆圈加中心点', mul: { adsTime: 1.12 } }
                },
                under: {
                    none: { name: '无' },
                    vgrip: { name: '垂直握把', note: '装在下导轨上，左手握在握把上', mul: { kickSide: 0.8, kickUp: 0.95, adsTime: 1.05 } }
                },
                mag: {
                    std: { name: '30 发弹匣' },
                    ext: { name: '40 发弹匣', set: { mag: 40 }, mul: { adsTime: 1.06, reload: 1.06, speed: 0.98 } }
                }
            },
            reload: { tac: 2.0, empty: 2.2, tacMarks: { magOut: 0.4, magIn: 0.53 }, emptyMarks: { magOut: 0.18, magIn: 0.79, bolt: 0.9 },
                // Reload foley from the M4A1 reference clip (as for the pistol):
                // the release and pull-out around magOut, the new magazine's
                // knocks, entry and seat slap around magIn, the bolt catch
                // slap and the bolt running home after bolt.
                foley: {
                    tac: [
                        ['start', 0.05, 'rustle', -29],
                        ['magOut', -0.128, 'tick', -20], ['magOut', -0.084, 'rifleMagRelease', 3], ['magOut', -0.052, 'tick', -19],
                        ['magOut', -0.012, 'rifleMagOut', 3], ['magOut', 0.076, 'tick', -25], ['magOut', 0.128, 'tick', -25],
                        ['magIn', -0.36, 'rifleMagTouch', -10], ['magIn', -0.324, 'rifleMagTouch', -8], ['magIn', -0.24, 'rifleMagEnter', 0],
                        ['magIn', -0.168, 'tick', -19], ['magIn', -0.132, 'tick', -19], ['magIn', -0.092, 'tick', -17], ['magIn', -0.048, 'tick', -17],
                        ['magIn', 0, 'rifleMagSeat', 2], ['magIn', 0.044, 'tick', -7],
                        ['end', -0.1, 'rustle', -21]
                    ],
                    empty: [
                        ['start', 0.05, 'rustle', -5],
                        ['magOut', -0.04, 'rifleMagRelease', -3], ['magOut', -0.012, 'rifleMagOut', 0],
                        ['magIn', -0.804, 'tick', -15], ['magIn', -0.8, 'rustle', -5], ['magIn', -0.532, 'tick', -13], ['magIn', -0.4, 'tick', -11],
                        ['magIn', -0.252, 'rifleMagTouch', 0], ['magIn', -0.168, 'rifleMagEnter', 0], ['magIn', -0.064, 'tick', -1],
                        ['magIn', 0, 'rifleMagSeat', 0],
                        ['bolt', 0, 'rifleBoltSlap', 0], ['bolt', 0.06, 'rifleBoltHome', 0], ['bolt', 0.108, 'rifleBoltHome', 3],
                        ['end', -0.05, 'rustle', -7]
                    ]
                } },
            tracerEvery: 3
        },
        // MP5: 9 mm, smooth and easy to hold on target. Every reload, as in
        // the reference clip: lock the cocking lever back, change the
        // magazine, slap the lever home. Locking the bolt back throws out the
        // round in the chamber, so it holds 30, never 30 + 1. The hand pulls
        // the old magazine out first: a tactical reload takes it away, an
        // empty one throws it down; then it fetches a new one.
        mp5: {
            name: 'MP5 冲锋枪', kind: 'mp5', mode: 'auto', rpm: 800,
            // The shot rendered from its recipe in ui/sfx_synth.js (modelled on
            // the showcase clip, as is the reload foley); outdoors.
            shot: 'mp5Shot',
            mag: 30, chamber: false, speed: 1.03,
            damage: 25, damageFar: 18, falloff: [12, 26], head: 1.4, limb: 0.85,
            adsTime: 0.19, adsZoom: 1.2, adsMove: 0.72, sprintOut: 0.14,
            hipSpread: 1.9, adsSpread: 0.2, moveSpread: 1.0, jumpSpread: 3,
            bloom: 0.14, bloomMax: 1.3, bloomDecay: 6,
            kickUp: 0.22, upRamp: [1.25, 1.1], kickSide: 0.16, kickJitter: 0.1,
            pattern: [0.2, -0.1, 0.3, -0.2, 0.3, -0.1, 0.1, -0.3, 0.2, 0.4, -0.1, -0.4, 0.2, 0.3, -0.2, -0.1],
            hipKick: 1.1, crouchKick: 0.85,
            kickTime: 0.035, recover: 0.5, recoverDelay: 0.08, recoverRate: 12,
            vis: { back: 0.03, rise: 0.04, roll: 0.05, side: 0.006, adsBack: 0.035, cam: 0.35, camRoll: 0.5 },
            // A bare barrel: a round burst.
            flash: { size: 0.14, length: 0.2, width: 0.065, petals: 0, jets: [], light: 0.8, sparks: 2, smoke: 0.7 },
            draw: 0.4, holster: 0.2,
            // Attachments, fitted at the mod bench (see parts on the pistol).
            parts: {
                muzzle: {
                    none: { name: '无' },
                    supp: { name: '消音器', note: '枪声小，几乎没有枪口焰；枪头重', mul: { kickUp: 0.9, kickSide: 0.95, adsTime: 1.12, speed: 0.98 }, shot: 'mp5ShotSupp',
                        flash: { size: 0.045, length: 0.04, width: 0.025, petals: 0, jets: [], light: 0.12, sparks: 0, smoke: 1.6 } },
                    hider: { name: '消焰器', note: '枪口焰小，水平跳动小一点', mul: { kickSide: 0.9, adsTime: 1.02 },
                        flash: { size: 0.075, length: 0.1, width: 0.04, petals: 3, light: 0.5, sparks: 0 } }
                },
                optic: {
                    iron: { name: '机械瞄具' },
                    reddot: { name: 'T2 红点', mul: { adsTime: 1.05 } },
                    holo: { name: '全息瞄具', note: '圆圈加中心点', mul: { adsTime: 1.08 } }
                },
                under: {
                    none: { name: '无' },
                    vgrip: { name: '垂直握把', note: '换成带导轨的护木', mul: { kickSide: 0.78, kickUp: 0.95, adsTime: 1.05 } }
                },
                mag: {
                    std: { name: '30 发弹匣' },
                    ext: { name: '40 发加长弹匣', set: { mag: 40 }, mul: { adsTime: 1.08, reload: 1.08, speed: 0.98 } }
                },
                stock: {
                    a2: { name: 'A2 固定枪托' },
                    a3: { name: 'A3 伸缩枪托', note: '轻，开镜快；后坐大一点', mul: { kickUp: 1.08, kickSide: 1.05, adsTime: 0.93 } },
                    none: { name: '无枪托', note: '最快、最灵活；后坐大很多', mul: { kickUp: 1.35, kickSide: 1.3, recover: 0.8, adsTime: 0.82, hipSpread: 0.9, speed: 1.03 } }
                }
            },
            // Times from the showcase clip (12:27 and 12:35; the empty one from
            // 0.2 s after the last shot): bolt is the palm slapping the lever.
            reload: { tac: 2.55, empty: 2.6, tacMarks: { magOut: 0.28, magIn: 0.637, bolt: 0.773 }, emptyMarks: { magOut: 0.281, magIn: 0.652, bolt: 0.817 },
                // Reload foley, onset by onset from the same clip: the lever
                // locked back (on the animation's clock, where the hand gets it
                // there), the paddle and the magazine pulled, the new one
                // knocking, entering and seated, the slap and the bolt running
                // home, the hand closing on the handguard.
                foley: {
                    tac: [
                        ['start', 0.05, 'rustle', -6],
                        ['start', 0.28, 'tick', -4], ['start', 0.325, 'tick', -5], ['start', 0.36, 'mp5LeverLock', 0], ['start', 0.445, 'tick', -12],
                        ['magOut', -0.105, 'mp5MagRelease', 0], ['magOut', 0, 'mp5MagOut', 0], ['magOut', 0.3, 'rustle', -8],
                        ['magIn', -0.3, 'tick', -8], ['magIn', -0.23, 'tick', -10], ['magIn', -0.195, 'tick', -13],
                        ['magIn', -0.11, 'mp5MagEnter', 0], ['magIn', -0.035, 'tick', -16], ['magIn', 0, 'mp5MagSeat', 0],
                        ['bolt', 0, 'mp5LeverSlap', -4], ['bolt', 0.09, 'tick', 0], ['bolt', 0.125, 'mp5BoltHome', 0], ['bolt', 0.17, 'tick', -6],
                        ['end', -0.2, 'tick', -12], ['end', -0.08, 'tick', -10], ['end', -0.045, 'mp5Grip', 0]
                    ],
                    empty: [
                        ['start', 0.05, 'rustle', -6],
                        ['start', 0.28, 'tick', -4], ['start', 0.325, 'tick', -5], ['start', 0.36, 'mp5LeverLock', 0], ['start', 0.395, 'tick', -2],
                        ['start', 0.54, 'tick', -10],
                        ['magOut', -0.115, 'mp5MagRelease', 0], ['magOut', 0, 'mp5MagOut', 0], ['magOut', 0.46, 'magGround', -10],
                        ['magIn', -0.325, 'tick', -16], ['magIn', -0.29, 'tick', -11], ['magIn', -0.22, 'tick', -10], ['magIn', -0.13, 'tick', -16],
                        ['magIn', -0.095, 'mp5MagEnter', 0], ['magIn', 0, 'mp5MagSeat', 0],
                        ['bolt', -0.035, 'mp5Grip', -8], ['bolt', 0, 'mp5LeverSlap', 0], ['bolt', 0.105, 'mp5BoltHome', 0], ['bolt', 0.15, 'tick', -6],
                        ['end', -0.145, 'tick', -6], ['end', -0.03, 'mp5Grip', -5], ['end', 0.01, 'mp5Grip', -4]
                    ]
                } },
            tracerEvery: 3
        },
        // Pump shotgun: 8 pellets per shell, deadly up close, falls off fast.
        // A pump after every shot; loads one shell at a time and a shot
        // interrupts the loading (with a shell in the tube).
        shotgun: {
            name: 'M870 霰弹枪', kind: 'shotgun', mode: 'pump', rpm: 120,
            mag: 6, chamber: false, speed: 0.95,
            pellets: 8, pelletSpread: [4.6, 3.2],
            damage: 16, damageFar: 5, falloff: [7, 22], head: 1.25, limb: 0.9,
            adsTime: 0.24, adsZoom: 1.15, adsMove: 0.65, sprintOut: 0.2,
            hipSpread: 1.0, adsSpread: 0.3, moveSpread: 0.8, jumpSpread: 2,
            bloom: 0, bloomMax: 0, bloomDecay: 5,
            kickUp: 2.4, upRamp: [], kickSide: 0.5, kickJitter: 0.4, pattern: [0.2],
            hipKick: 1.15, crouchKick: 0.85,
            kickTime: 0.05, recover: 0.8, recoverDelay: 0.1, recoverRate: 8,
            vis: { back: 0.1, rise: 0.16, roll: 0.07, side: 0.01, adsBack: 0.1, cam: 1.5, camRoll: 1.0 },
            // A big ball of fire, burning powder and a lot of smoke.
            flash: { size: 0.3, length: 0.48, width: 0.16, petals: 0, jets: [], light: 1.3, sparks: 12, smoke: 2.2 },
            // The shot rendered from its recipe in ui/sfx_synth.js (modelled on
            // the M870 reference clip, as are the pump and loading sounds).
            shot: 'm870Shot',
            cycle: 0.6,
            // Pump foley on the cycle's clock (back and fwd are where the pump
            // stops): the unlock a moment before the rear stop, the hull
            // landing, the lock as it closes.
            cycleFoley: [['back', -0.085, 'm870PumpBack', 0], ['back', 0.345, 'hullDrop', 0], ['fwd', -0.085, 'm870PumpFwd', 0]],
            draw: 0.45, holster: 0.24,
            // Attachments, fitted at the mod bench (see parts on the pistol).
            // An optic goes on the receiver's rail in place of the ghost ring.
            // (pelletSpread is a pair, so a choke sets it rather than scaling it.)
            parts: {
                muzzle: {
                    none: { name: '无' },
                    choke: { name: '收束器', note: '弹丸更集中，远一点也打得到', set: { pelletSpread: [3.3, 2.3] }, mul: { adsTime: 1.02 },
                        flash: { jets: [[0, 1, 0, 0.07]] } }
                },
                optic: {
                    ghost: { name: '觇孔照门' },
                    reddot: { name: 'T2 红点', mul: { adsTime: 1.05 } },
                    holo: { name: '全息瞄具', note: '圆圈加中心点', mul: { adsTime: 1.08 } }
                },
                mag: {
                    std: { name: '6 发弹仓' },
                    ext: { name: '8 发延长管', note: '弹仓管加长到枪口', set: { mag: 8 }, mul: { adsTime: 1.05, speed: 0.98 } }
                }
            },
            // Shell by shell: lift, one insert per shell, then lower. Empty, it
            // first opens the action (open), drops a shell into the ejection
            // port (port) and closes the pump on it (close), then loads the tube.
            reload: { shells: true, start: 0.3, insert: 0.7, end: 0.5, port: 0.9, open: 0.7, close: 0.5,
                // Foley per phase, on that phase's clock (insert: each shell),
                // from the reference clip: two touches of the shell against
                // the loading port, the push past the shell latch, a tick as
                // the thumb comes off; empty, the hull thrown out and a shell
                // dropped into the ejection port before the pump closes.
                foley: {
                    start: [['start', 0.05, 'rustle', 0]],
                    insert: [['start', 0.1, 'rustle', -6], ['end', -0.16, 'm870ShellTouch', 0], ['end', -0.07, 'm870ShellTouch', -2],
                        ['end', 0, 'm870ShellIn', 0], ['end', 0.065, 'tick', -6]],
                    end: [['start', 0.12, 'rustle', -2], ['start', 0.2, 'tick', -8]],
                    open: [['back', -0.085, 'm870PumpBack', 0], ['back', 0.345, 'hullDrop', 0]],
                    port: [['start', 0.1, 'rustle', -4], ['end', -0.075, 'm870PortDrop', 0]],
                    close: [['fwd', -0.085, 'm870PumpFwd', 0]]
                } },
            tracerEvery: 0
        },
        // M700: bolt-action .308 in an aluminium chassis, a five-round
        // detachable box magazine and a 3x scope (stock; see its parts). A tactical reload only
        // changes the magazine (the round in the chamber stays: 5 + 1); an
        // empty one opens the bolt first (throwing out the last case), keeps
        // it open through the magazine change and closes it at the end.
        m700: {
            name: 'M700 狙击步枪', kind: 'm700', mode: 'bolt', rpm: 70,
            shot: 'm700Shot',
            mag: 5, chamber: true, speed: 0.88,
            damage: 110, damageFar: 100, falloff: [80, 160], head: 2.0, limb: 0.8,
            // Penetration (the user's, 2026-12-06): the .308 goes on through
            // dummies and pop-ups (keeping `target` of its damage) and wood no
            // thicker than wood[0] metres along its line (keeping 1 down to
            // wood[1], by the thickness), at most `max` of them; steel,
            // concrete and earth stop it.
            pen: { max: 2, target: 0.75, wood: [0.4, 0.5] },
            adsTime: 0.38, adsZoom: 3, adsMove: 0.45, sprintOut: 0.32,
            hipSpread: 7, adsSpread: 0, moveSpread: 3, jumpSpread: 8,
            bloom: 0, bloomMax: 0, bloomDecay: 5,
            kickUp: 3.2, upRamp: [], kickSide: 0.6, kickJitter: 0.5, pattern: [0.3],
            hipKick: 1.2, crouchKick: 0.85,
            kickTime: 0.06, recover: 0.85, recoverDelay: 0.14, recoverRate: 6,
            vis: { back: 0.12, rise: 0.19, roll: 0.06, side: 0.01, adsBack: 0.1, cam: 1.7, camRoll: 1.0 },
            // A long tongue of flame out of the bare barrel.
            flash: { size: 0.26, length: 0.55, width: 0.13, petals: 0, jets: [], light: 1.2, sparks: 6, smoke: 1.8 },
            // Bolt cycle after each shot: no fire until it ends; it may stay scoped.
            cycle: 0.95,
            // Bolt foley on the cycle's clock (back and fwd are where the bolt
            // stops), from the reference clip: the handle lifting, the bolt
            // hitting its rear stop, the case landing, the bolt run home.
            cycleFoley: [['back', -0.055, 'm700BoltLift', 0], ['back', -0.025, 'm700BoltBack', 0], ['back', 0.45, 'm700CaseDrop', -4],
                ['fwd', -0.03, 'm700BoltFwd', 0]],
            // Scope sway in degrees, and holding breath (sprint key while scoped).
            scope: true, sway: 0.32, breath: 4, breathRecover: 2.5, gasp: 1.5,
            draw: 0.6, holster: 0.3,
            // Attachments, fitted at the mod bench (see parts on the pistol).
            // The can goes on a QD hub where the brake was: it kicks a little
            // more than the brake (a real can takes the flash too, so there
            // is no fitting a hider with it). The four-prong hider, threaded
            // on in place of the brake, only takes the flash down: no
            // brake, so it kicks like the bare barrel. The 6x's sway is the same in degrees, so it
            // looks bigger in the scope.
            parts: {
                muzzle: {
                    brake: { name: '三孔制退器' },
                    supp: { name: '消音器', note: '枪声小一些（还是很响），几乎没有枪口焰；比制退器后坐大一点，枪头重', mul: { kickUp: 1.06, adsTime: 1.1, speed: 0.98 }, shot: 'm700ShotSupp',
                        flash: { size: 0.05, length: 0.045, width: 0.03, petals: 0, jets: [], light: 0.14, sparks: 0, smoke: 1.8 } },
                    hider: { name: '四爪消焰器', note: '枪口焰小，枪声不变；不压后坐，比制退器跳得高', mul: { kickUp: 1.15, kickSide: 1.05, adsTime: 1.02 },
                        flash: { size: 0.09, length: 0.12, width: 0.05, petals: 4, jets: [], light: 0.55, sparks: 0 } }
                },
                optic: {
                    scope3: { name: '3 倍镜' },
                    scope6: { name: '6 倍镜', note: '大物镜，看得更远；开镜慢一点，放大后晃动也更明显', set: { adsZoom: 6 }, mul: { adsTime: 1.1, speed: 0.99 } }
                },
                mag: {
                    std: { name: '5 发弹匣' },
                    ext: { name: '10 发弹匣', note: '双排弹匣，更长', set: { mag: 10 }, mul: { adsTime: 1.04, reload: 1.06, speed: 0.98 } }
                }
            },
            // Times from the reference clip (an empty reload from 0.2 s after
            // the last shot; the tactical one from the clip the user pointed
            // to): boltOpen opens the bolt, bolt closes it.
            reload: { tac: 2.9, empty: 3.8, tacMarks: { magOut: 0.23, magIn: 0.73 },
                emptyMarks: { boltOpen: 0.19, magOut: 0.337, magIn: 0.613, bolt: 0.828 },
                // Reload foley, onset by onset from the same clips: the bolt
                // lifted and drawn, the case landing, the release pressed and
                // the magazine pulled, the new one knocking on the well and
                // seated, the bolt run home.
                foley: {
                    tac: [
                        ['start', 0.05, 'rustle', -6],
                        ['magOut', -0.397, 'm700MagTouch', -2], ['magOut', -0.327, 'tick', -2], ['magOut', -0.292, 'm700MagTouch', -4],
                        ['magOut', -0.037, 'tick', -6], ['magOut', 0.003, 'm700MagOut', 0], ['magOut', 0.038, 'm700MagOut', -6], ['magOut', 0.073, 'tick', -8],
                        ['magIn', -0.437, 'm700MagTouch', 6], ['magIn', -0.402, 'tick', -4], ['magIn', -0.102, 'm700MagTouch', 0],
                        ['magIn', -0.037, 'm700MagTouch', 4], ['magIn', 0, 'm700MagSeat', -2],
                        ['end', 0.03, 'rustle', -2], ['end', 0.065, 'tick', -5], ['end', 0.1, 'tick', -5]
                    ],
                    empty: [
                        ['start', 0.1, 'rustle', -6],
                        ['boltOpen', -0.09, 'm700BoltLift', 0], ['boltOpen', -0.045, 'm700BoltLift', -2], ['boltOpen', -0.025, 'm700BoltBack', 0],
                        ['boltOpen', 0.25, 'm700CaseDrop', 3],
                        ['magOut', 0.044, 'm700MagTouch', -5], ['magOut', 0.104, 'm700MagTouch', -5], ['magOut', 0.139, 'm700MagOut', 0],
                        ['magOut', 0.174, 'm700MagOut', 1], ['magOut', 0.229, 'tick', -4], ['magOut', 0.38, 'rustle', 0], ['magOut', 0.56, 'tick', -4],
                        ['magIn', -0.119, 'm700MagTouch', 0], ['magIn', -0.079, 'm700MagTouch', -5], ['magIn', -0.044, 'm700MagSeat', 0],
                        ['bolt', -0.1, 'm700BoltFwd', 0], ['bolt', 0.12, 'tick', -6],
                        ['end', -0.16, 'rustle', -6], ['end', 0.05, 'rustle', -4]
                    ]
                } },
            tracerEvery: 1
        },
        pistol: {
            name: 'G17 手枪', kind: 'pistol', mode: 'semi', rpm: 480,
            // The shot rendered from its recipe in ui/sfx_synth.js (modelled on the
            // G17 in the showcase clip, as is the reload foley; outdoors); guns
            // without one use the layered shot in ui/sfx.js.
            shot: 'g17Shot',
            mag: 17, chamber: true, speed: 1.05, lockBack: true,
            damage: 34, damageFar: 24, falloff: [12, 28], head: 1.6, limb: 0.85,
            adsTime: 0.14, adsZoom: 1.1, adsMove: 0.8, sprintOut: 0.1,
            hipSpread: 1.6, adsSpread: 0.12, moveSpread: 0.9, jumpSpread: 2.5,
            bloom: 0.35, bloomMax: 1.6, bloomDecay: 6,
            kickUp: 1.05, upRamp: [1.1], kickSide: 0.25, kickJitter: 0.2,
            pattern: [0.3, -0.2, 0.4, -0.3, 0.1, 0.4, -0.4, 0.2],
            hipKick: 1.1, crouchKick: 0.85,
            kickTime: 0.035, recover: 0.75, recoverDelay: 0.05, recoverRate: 12,
            vis: { back: 0.05, rise: 0.22, roll: 0.05, side: 0.004, adsBack: 0.045, cam: 0.6, camRoll: 0.5 },
            flash: { size: 0.12, length: 0.12, width: 0.06, petals: 0, jets: [], light: 0.7, sparks: 1, smoke: 0.5 },
            draw: 0.3, holster: 0.15,
            // Attachments, fitted at the mod bench in the indoor range: by
            // slot, the first of each fitted by default. name / note are
            // shown at the bench; mul multiplies the gun's numbers (reload:
            // both reload times), set replaces them, shot swaps the shot.
            parts: {
                muzzle: {
                    none: { name: '无' },
                    supp: { name: '消音器', note: '枪声小，几乎没有枪口焰；枪头重', mul: { kickUp: 0.92, adsTime: 1.12, sprintOut: 1.1 }, shot: 'g17ShotSupp',
                        flash: { size: 0.045, length: 0.04, width: 0.025, petals: 0, jets: [], light: 0.12, sparks: 0, smoke: 1.6 } },
                    comp: { name: '补偿器', note: '压住枪口上跳', mul: { kickUp: 0.8, kickSide: 1.1, adsTime: 1.04 },
                        flash: { size: 0.14, length: 0.1, jets: [[0, 1, 0, 0.1], [0.15, 1, 0, 0.07]], light: 0.8 } }
                },
                optic: {
                    iron: { name: '机械瞄具' },
                    rmr: { name: 'RMR 红点', note: '装在套筒上，随套筒动', mul: { adsTime: 1.06 } }
                },
                mag: {
                    std: { name: '17 发弹匣' },
                    ext: { name: '33 发加长弹匣', set: { mag: 33 }, mul: { adsTime: 1.1, reload: 1.12, speed: 0.98, draw: 1.1 } }
                }
            },
            // bolt: the slide slams home where the reference clip's audio has it.
            reload: { tac: 1.5, empty: 2.0, tacMarks: { magOut: 0.45, magIn: 0.75 }, emptyMarks: { magOut: 0.17, magIn: 0.57, bolt: 0.855 },
                // Reload foley, onset by onset from the G17 in the showcase clip:
                // [mark (start, magOut, magIn, bolt, end), seconds from it,
                // sound (ui/sfx_synth.js), level in dB]. Played as the reload
                // clock passes each one; those after the end (the thrown
                // magazine landing) play once the reload is over.
                foley: {
                    tac: [
                        ['start', 0.06, 'rustle', -4],
                        ['magOut', -0.01, 'g17MagRelease', 0], ['magOut', 0.08, 'tick', -20], ['magOut', 0.135, 'tick', -15],
                        ['magOut', 0.175, 'tick', -15], ['magOut', 0.265, 'tick', -18],
                        ['magIn', -0.235, 'g17MagTouch', 0], ['magIn', -0.2, 'tick', -22], ['magIn', -0.13, 'tick', -18],
                        ['magIn', -0.035, 'g17MagEnter', 0], ['magIn', 0, 'g17MagSeat', 0],
                        ['end', -0.07, 'rustle', -8], ['end', -0.03, 'g17MagDrop', -12], ['end', 0.12, 'magGround', -4]
                    ],
                    empty: [
                        ['start', 0.05, 'rustle', -4],
                        ['magOut', 0, 'g17MagDrop', 0], ['magOut', 0.045, 'g17MagDrop', -3], ['magOut', 0.09, 'g17MagDrop', -4],
                        ['magIn', -0.4, 'g17MagTouch', -14], ['magIn', -0.275, 'tick', -20], ['magIn', -0.24, 'g17MagEnter', 0],
                        ['magIn', -0.155, 'tick', -14], ['magIn', -0.105, 'tick', -18], ['magIn', -0.07, 'g17MagTouch', -6],
                        ['magIn', -0.035, 'g17MagEnter', 0], ['magIn', 0, 'g17MagSeat', -2], ['magIn', 0.18, 'tick', -14],
                        ['bolt', -0.335, 'slideGrab', -4], ['bolt', -0.195, 'tick', -10], ['bolt', -0.16, 'slideClick', -4], ['bolt', -0.12, 'slideClick', -4],
                        ['bolt', -0.085, 'g17SlideBack', 0], ['bolt', -0.04, 'tick', -2], ['bolt', 0, 'g17SlideHome', 0],
                        ['end', -0.03, 'tick', -10], ['end', 0.0, 'g17MagDrop', -14]
                    ]
                } },
            tracerEvery: 0
        }
    },
    // Sounds rendered from recipes (ui/sfx_synth.js: a gun's shot, reload
    // foley): their level into the mix (the pistol's shot peaks at 2.3 as
    // rendered, the foley sits under it as in the reference clip), takes of
    // each so repeats differ, and the random pitch spread per play.
    audio: { synthLevel: 0.38, takes: 3, pitch: 0.02,
        // Hit feedback (ui/sfx.js hitmark: hitBody, hitHead, hitKill), dB each.
        hit: { body: 0, head: 0, kill: 0 },
        // A bullet striking something downrange (ui/sfx.js impact, steel):
        // dB at the mix level; past `near` m, `fall` dB quieter for each
        // doubling of the distance, unheard past `far` m; the air's lowpass
        // air / (1 + dist / airDist) Hz. steel: the plate's ring, its own dB,
        // falling off at a share (`fall`) of the others' rate (it carries),
        // energyDb dB for each doubling of the blow's damage over `ref`
        // (within energyRange), pitch (0.25 / size)^sizePitch. snap: another's
        // bullet striking within `near` m of the player's head (on `mats`):
        // a sharp crack over that, dB within `close` m, `fall` dB quieter
        // for each doubling past it, panned up to `pan` toward its side.
        impact: { db: 0, near: 6, fall: 4.5, far: 120, air: 20000, airDist: 40,
            steel: { db: 2, fall: 0.5, ref: 30, energyDb: 2.5, energyRange: [-5, 3], sizePitch: 0.6 },
            snap: { near: 8, close: 2, db: 1, fall: 5, pan: 0.7, mats: ['concrete', 'wood', 'steel'] } },
        // Another soldier's footsteps (ui/sfx.js step; none crouched): dB
        // within `near` m, `fall` dB quieter for each doubling past it,
        // unheard past `far` m, panned up to `pan` toward their side.
        steps: { db: -2, near: 2, fall: 6, far: 30, pan: 0.8 },
        // A bullet passing within `near` m of the player's head (not the
        // player's own; ui/sfx.js whiz): dB within `close` m, falling as
        // the distance grows (6 dB a doubling), panned up to `pan` toward
        // the side it passed on, heard as it gets there (`speed` m/s from
        // the muzzle).
        whiz: { near: 2.5, close: 0.5, db: -3, pan: 0.85, speed: 800 },
        // The indoor range's room (SfxSynth.room, convolved in ui/sfx.js):
        // going in (view.indoor, 0 to 1) fades the sends up and the
        // outdoor tails baked into the shots out. From range.hall, 20 x 43
        // x 4 m, painted block walls, a concrete floor and an acoustic
        // ceiling, heard from a booth on the firing line: rt60 per band
        // (under 300 Hz, the mids, over 2.5 kHz), the tail's band levels,
        // early reflections [delay s, gain, pan -1 left to 1 right, surface
        // lowpass Hz] off the booth's bench, the floor, the dividers, the
        // ceiling, the left and right walls, the back wall and the far end
        // (sand trap); level is the return, send each kind of sound's share
        // (shot: the shots; foley: reload, handling and the player's steps
        // and breath; world: impacts, pop-ups and the drill's beeps; hit
        // markers and menu clicks stay dry).
        room: {
            predelay: 0.003, rise: 0.012, rt60: [1.6, 1.4, 0.8], bands: [0.4, 0.8, 0.4],
            early: [[0.004, 0.2, 0, 2000], [0.0095, 0.3, 0, 2500], [0.0145, 0.2, -0.7, 3000], [0.0147, 0.2, 0.7, 3000],
                [0.015, 0.06, 0, 900], [0.044, 0.12, -0.85, 3000], [0.073, 0.1, 0.85, 3000], [0.082, 0.09, 0, 2500],
                [0.12, 0.06, -0.4, 1800], [0.175, 0.04, 0, 1000]],
            level: 0.7, send: { shot: 1, foley: 0.4, world: 0.5 }
        }
    },
    // An empty gun reloads by itself after this long (trigger released or not).
    autoReload: 0.2,
    // Inspecting the gun (I; one for every gun), from the showcase video at
    // 1:01:16 (an R93): it comes up muzzle high and left, its right side to
    // the eye, the left hand under the well (up); after a moment it is taken
    // away, the muzzle swinging a little further left (away .. far), and
    // held there; turns across the view out there (turn .. turned), muzzle
    // left, its left side shown; after a moment is brought back close (back
    // .. near) and held; comes back from down to the end. marks are
    // fractions of dur (0.5, 1.3 .. 1.6, 3.15 .. 3.55, 3.8 .. 4.1, 5.33 s).
    // The raise, turn and return take the clip's time (0.5, 0.4 and 0.47 s);
    // the holds are shorter than in the clip (7.15 s in all there), to make
    // it 5.8 s: 0.8 s close and 1.55 s away before the turn, 1.23 s close
    // after it (the user's, 2026-12-06); the moves away and back take
    // 0.3 s, also the user's (a slow drift over the whole hold looked wrong). Fire,
    // aim, reload, sprint or a switch cuts it short: the gun comes back in
    // `cancel` seconds, then does that.
    inspect: {
        dur: 5.8, marks: { up: 0.0862, away: 0.2241, far: 0.2759, turn: 0.5431, turned: 0.6121, back: 0.6552, near: 0.7069, down: 0.919 }, cancel: 0.2,
        // Onset by onset from the same clip, against its magazine change
        // (look: the inspection; out: the gun coming back when cut short).
        foley: {
            look: [
                ['start', 0.23, 'rustle', -12],
                ['up', -0.065, 'slideGrab', -3], ['up', -0.03, 'tick', -10], ['up', 0.005, 'tick', -11],
                ['up', 0.075, 'rustle', -11], ['up', 0.15, 'tick', -17], ['up', 0.185, 'slideGrab', -7],
                ['turn', 0.24, 'slideGrab', -5], ['turn', 0.31, 'mp5Grip', -9],
                ['turned', 0.01, 'tick', -12], ['turned', 0.165, 'tick', -12],
                ['down', 0.22, 'rustle', -10], ['down', 0.34, 'slideGrab', -2], ['down', 0.38, 'mp5Grip', -8],
                ['end', -0.045, 'mp5Grip', -6]
            ],
            out: [['start', 0, 'rustle', -10], ['end', -0.02, 'mp5Grip', -8]]
        }
    },
    // A new spray starts after this long without a shot.
    sprayReset: 0.3,

    targets: {
        dummy: { hp: 100, regenDelay: 2.5, regenRate: 120, deadTime: 2.2, fallTime: 0.35, riseTime: 0.5 },
        popup: { riseTime: 0.15, fallTime: 0.2 },
        // A hanging plate (render/world_view.js) is a pendulum on its arm
        // (hinge to the plate's middle), swinging under gravity, slowed by
        // `damp` (1/s). A blow sets it swinging away along the bullet,
        // `swing` rad/s for each `ref` of the blow's damage (a shotgun's
        // pellets add up), and twisting about its arm, `twist` rad/s a
        // `ref` for a blow at its edge (none in its middle), the arm turning
        // it back (`twistK`, 1/s², `twistDamp`, 1/s). Never past `max` degrees.
        steel: { damp: 0.9, swing: 0.8, ref: 30, twist: 1.2, twistK: 60, twistDamp: 1.6, max: 55 },
        drill: { count: 8, countdown: 1.5, gap: 0.25 }
    },

    // Being hit and going down, as the player sees it (ui/app.js, ui/hud.js):
    // red at the screen's edges for a hit (`edge` a point of damage, at
    // most `max`, fading over `fade` s) and while health is under `low`;
    // where a hit came from, an arc round the crosshair for `arrow` s; a
    // shot by a soldier heard `quiet` dB down every doubling of distance
    // past `near` m, a teammate's `friend` dB quieter still (the user's,
    // 2026-12-07). Down: the gun lowered over `lower` s, the eye falling
    // to `eye` m over the feet in `fall` s and rolling `roll` degrees the
    // way the bullet went, the picture easing to `look` (Post.blend) over
    // `grey` s.
    hurt: { edge: 0.02, max: 0.7, fade: 0.8, low: 40, arrow: 2.2, near: 8, quiet: 5, friend: 4,
        down: { lower: 0.35, fall: 0.7, eye: 0.35, roll: 24, grey: 1.2, look: { saturation: 0.12, contrast: 1.08, vignette: 0.75 } } },

    // The kill feed (ui/hud.js, top right; the user's, 2026-12-07): the
    // last `max` soldiers killed (the player among them), each shown
    // `time` s, fading over its last `fade` s.
    feed: { max: 5, time: 6, fade: 0.8 },

    // Soldiers (core/soldiers.js): the two sides' people, AI now, players
    // online later. Their bodies move by `player` above.
    soldiers: {
        hp: 100,
        respawn: 6,     // seconds down before standing up again (the player too)
        // Health comes back to full (the user's, 2026-12-06): after `delay`
        // seconds without a hit, `rate` a second.
        regen: { delay: 4, rate: 60 },
        // Bodies that ended up inside each other part at most this fast, m/s.
        push: 1.5,
        turn: 220,      // how fast a soldier turns its body and aim, degrees a second
        loadout: { west: ['m4a1', 'pistol'], east: ['akm', 'pistol'] },
        // Hit zones in the soldier's frame (x right, y up, z ahead; metres
        // over its feet), standing and fully crouched, eased between by the
        // crouch; `lean` is how much of the lean's sideways shift a zone
        // takes. Aiming, the right arm is folded by the shoulder and the
        // left reaches ahead across the chest under the gun.
        zones: [
            { zone: 'head', stand: [[-0.11, 1.53, -0.12], [0.11, 1.82, 0.13]], crouch: [[-0.11, 0.96, -0.04], [0.11, 1.25, 0.21]], lean: 1 },
            { zone: 'body', stand: [[-0.22, 0.98, -0.16], [0.22, 1.53, 0.19]], crouch: [[-0.22, 0.52, -0.16], [0.22, 1.0, 0.24]], lean: 0.55 },
            { zone: 'limb', stand: [[0.14, 1.12, -0.08], [0.3, 1.48, 0.28]], crouch: [[0.14, 0.64, -0.04], [0.3, 0.98, 0.32]], lean: 0.8 },
            { zone: 'limb', stand: [[-0.22, 1.14, 0.1], [0.04, 1.32, 0.55]], crouch: [[-0.22, 0.66, 0.14], [0.04, 0.84, 0.58]], lean: 0.8 },
            { zone: 'limb', stand: [[-0.2, 0, -0.14], [0.2, 0.98, 0.15]], crouch: [[-0.24, 0, -0.38], [0.24, 0.52, 0.42]], lean: 0 }
        ],
        // Soldiers on patrol walk their path's points in turn and at each
        // stop a while (hold, seconds), turned to their enemy, aiming until
        // `lower` seconds are left; sometimes crouched or reloading. Walking
        // slower than stuck[0] m/s for stuck[1] s, they step aside for
        // stuck[2] s.
        patrol: { reach: 0.35, hold: [2.5, 5], lower: 0.7, crouch: 0.35, reload: 0.25, pace: 0.45, stuck: [0.3, 0.5, 0.6] },
        range: [
            { side: 'west', path: [[12, -14], [18, -16]] },
            { side: 'east', path: [[17.5, -22], [12, -24.5]] },
            { side: 'west', path: [[12.5, -33], [17.5, -35.5]] },
            { side: 'east', path: [[17, -42], [12.5, -45]] }
        ],
        // Drawn: the detail they are built at per quality preset (1 full,
        // 2 half), and the body animation (render/rig/body_anim.js, over
        // its DEFAULTS).
        res: { low: 3, medium: 2, high: 1.5 },
        anim: {},
        // The player's own arms in first person (the user's, 2026-12-09):
        // the sleeves and gloves of its side's soldier, built finer than
        // the soldiers per quality preset (sleeve, hand: 1 the viewer's
        // detail, 0.5 twice as fine), posed onto the gun (render/rig/fp_arms.js,
        // `anim` over its DEFAULTS).
        arms: {
            res: { low: { sleeve: 1, hand: 1.4 }, medium: { sleeve: 0.7, hand: 1.15 }, high: { sleeve: 0.5, hand: 1 } },
            anim: {}
        }
    },

    // The soldiers' minds (core/ai.js), in the village. Distances in
    // metres, times in seconds, angles in degrees.
    ai: {
        // The map as they know it: a grid of `cell` squares, free where a
        // body (its radius + margin) stands on the ground; a cell by a wall
        // costs wallCost more to walk (paths keep off walls); boxes
        // bucketed in `bucket` squares for sight.
        cell: 0.3, margin: 0.03, wallCost: 0.6, bucket: 4,
        // Seeing, every `sense` s: within `fov` of where it faces (or `near`
        // any way), out to `sight`, nothing solid in between. Noticing takes
        // notice[0] + notice[1] x distance s, faster `moving` x when the foe
        // moves and `firing` x just after it fires, slower (`side` x) off the
        // middle half of the view. One in sight `recall` s ago is known again
        // at once; out of sight, what was noticed fades over `forget` s; where
        // a foe was is remembered `memory` s; one noticed `glance` of the way
        // is looked at. It fights the nearest in sight (or out of it less
        // than `keep` s), the one it fights counted `stick` m nearer than it
        // is (twice that for one that just hit it).
        sense: 0.1, fov: 150, near: 3, sight: 100, notice: [0.2, 0.012], moving: 1.6, firing: 3, side: 0.55,
        recall: 2.5, forget: 1.5, memory: 10, glance: 0.3, keep: 0.5, stick: 4,
        // Hearing: a shot within shot[0] (suppressed shot[1]), a footstep
        // within step[0] (sprinting step[1]), known to within `guess` x the
        // distance; noticed by notice[0] (a step), [1] (a shot), [2] (hit,
        // or a bullet past its head). Noises last `keep` s.
        hear: { shot: [80, 25], step: [8, 16], guess: 0.15, notice: [0.3, 0.5, 0.75], keep: 1 },
        // A bullet within fire.near of a soldier's head puts it under fire.
        fire: { near: 1.6 },
        // It holds fire with a teammate within `friend` of the line.
        friend: 0.45,
        // A new target is first shot at after react[0..1] s.
        react: [0.3, 0.55],
        // Aim: off by `first` on a new target, settling to `track` (time
        // constant `settle`); x (1 + move x its own speed share + cross x the
        // target's speed across its view, m/s); + flinch for flinchT s after a
        // hit. The error drifts a new way every `wander` s, eased at `ease`
        // a second, pitch `flat` x yaw. It turns closing `gain` of the gap a
        // second on a target (`look` otherwise; soldiers.turn at most), and
        // looks `low` below the eye line when not aiming; it leads a moving
        // target by its velocity x `lead` s (the turn's lag). It fires within
        // `cone` (+ the target's half width) of where it means to aim; a
        // burst at the head `head` of the time.
        aim: { first: 4, track: 0.6, settle: 0.8, move: 1.0, cross: 0.12, flat: 0.6, wander: [0.3, 0.7], ease: 5,
            gain: 10, look: 5, low: 6, lead: 0.08, cone: 1.2, head: 0.15, flinch: 1.5, flinchT: 0.35 },
        // Trigger: bursts of `near` rounds (closer than range[0]), `mid`, `far`
        // (past range[1]), then a pause of `pause` x (1 + distance / slow);
        // a pistol a shot every `semi` x the same.
        burst: { near: [5, 9], mid: [3, 6], far: [2, 4], range: [12, 30], pause: [0.25, 0.6], slow: 30, semi: [0.25, 0.45] },
        // Aims down sights past adsNear; reloads at `reload` x the magazine
        // with nothing in sight.
        adsNear: 6, reload: 0.35,
        // In the open: crouched `crouch` of the fights (not within `close`);
        // closes in on one past `far`; steps side to side `strafe` of the
        // time, for strafeT s at a time, at `pace`.
        open: { crouch: 0.35, close: 6, far: 45, strafe: 0.6, strafeT: [0.6, 1.5], pace: 0.8 },
        // Cover: cells within `reach` of a box at least minH high. Hidden
        // crouched: lines from the threat's eye to lowY over the spot are
        // blocked (tallY too: hidden standing). Looked for within `radius`,
        // best `best` from the threat, `keep` from a teammate's (`room` from
        // anyone standing), the
        // `tries` likeliest judged, + `seen` for each other known foe that
        // sees it, a path at most `detour` x straight. Sought when hit or
        // shot at in the last `hurt` s, under `low` health, reloading, or
        // (`chance` of the fights) a target farther than `near`; again
        // after `retry` s; left for a target within `close`. Sprints there
        // past `dash` when hurt, stops within `at` of it, gives up after
        // `give` s. There: hides `hide` s, peeks `peek` s; judged again when
        // the threat moves `shift` or where it is becomes better known; left
        // when seen hiding, or after `wait` s seeing no one.
        // Reloads hidden under reload x the magazine. After `hold` s there
        // unhurt it moves up to cover at least `step` nearer the threat.
        cover: { minH: 0.9, reach: 0.6, lowY: [0.6, 0.95], tallY: [1.3, 1.75], radius: 14, best: [8, 30], keep: 2.2, room: 1, tries: 30,
            seen: 8, detour: 1.8, chance: 0.65, near: 12, close: 5, hurt: 1.5, low: 60, retry: [1, 2], dash: 3, give: 6,
            hide: [0.9, 2.0], peek: [1.5, 3.2], shift: 2.5, wait: 7, reload: 0.6, hold: [6, 14], step: 6, at: 0.12 },
        // Walking: a waypoint is reached within `reach`, slowing over the
        // last `slow` m to the goal; searching at
        // `search` x a walk, done within `found`; sprints when no foe was
        // known for `calm` s and the way is longer than `sprint`; a new path
        // every `repath` s or when the goal moves `regoal` (A* gives up after
        // `limit` cells; `budget` searches a step among them all); slower
        // than stuck[0] m/s for stuck[1] s, a step aside for stuck[2] s.
        move: { reach: 0.45, slow: 0.8, search: 0.7, found: 2.5, sprint: 10, calm: 4, repath: 2.5, regoal: 3, limit: 40000, budget: 2, stuck: [0.35, 0.6, 0.5] },
        // Once its lane is walked: where the team saw a foe in the last
        // `intel` s (within `near`), else a cover cell `band` of the way from
        // its side's spawn to the other's, up to `wide` off the line; a new
        // one every `keep` s.
        roam: { keep: [15, 30], intel: 12, near: 3, band: [0.35, 0.8], wide: 18 }
    },

    // The range. Boxes stand on the ground: x and z are spans, h the height
    // (y0 lifts one off the ground). mat picks the impact effect and sound.
    range: {
        spawn: { x: 0, z: 3, yaw: 0 },
        // Patches of ground with their own surface, drawn just above it
        // (mat: what a bullet hits there; elsewhere the ground is dirt):
        // the concrete pad under the firing line.
        ground: [{ x: [-20, 20], z: [-3.3, 13], mat: 'concrete', look: 'pad' }],
        // The walls keep the player in; bounds only stop a runaway.
        bounds: { x: [-20, 41], z: [-175, 14] },
        boxes: [
            { x: [-21, 42], z: [13, 14], h: 4, mat: 'concrete' },
            { x: [-21, -20], z: [-176, 14], h: 4, mat: 'concrete' },
            // The right wall, with the door into the indoor range (and its lintel).
            { x: [20, 21], z: [-176, 5], h: 4, mat: 'concrete' },
            { x: [20, 21], z: [8, 14], h: 4, mat: 'concrete' },
            { x: [20, 21], z: [5, 8], h: 1.4, y0: 2.6, mat: 'concrete' },
            { x: [-20, 20], z: [-176, -168], h: 9, mat: 'dirt' },
            // Benches on the firing line, one per lane, gaps between to walk downrange.
            { x: [-17, -13], z: [-3.3, -2.7], h: 0.95, mat: 'wood' },
            { x: [-7, -3], z: [-3.3, -2.7], h: 0.95, mat: 'wood' },
            { x: [3, 7], z: [-3.3, -2.7], h: 0.95, mat: 'wood' },
            { x: [13, 17], z: [-3.3, -2.7], h: 0.95, mat: 'wood' },
            // Lane dividers.
            { x: [-10.2, -9.8], z: [-54, -4], h: 1.3, mat: 'concrete' },
            { x: [-0.2, 0.2], z: [-54, -4], h: 1.3, mat: 'concrete' },
            { x: [9.8, 10.2], z: [-54, -4], h: 1.3, mat: 'concrete' },
            // Close-quarters lane cover.
            { x: [-18.2, -17], z: [-9.6, -8.6], h: 1.1, mat: 'wood' },
            { x: [-13.4, -12.2], z: [-14.2, -13.2], h: 1.7, mat: 'wood' },
            { x: [-17.6, -16.4], z: [-19.5, -18.5], h: 0.9, mat: 'wood' },
            // Behind the line: a table and ammo crates.
            { x: [-6, -2], z: [10, 11], h: 0.9, mat: 'wood' },
            { x: [3, 4.2], z: [10, 11], h: 0.6, mat: 'wood' },
            { x: [4.4, 5.6], z: [10, 11], h: 0.6, mat: 'wood' },
            { x: [3.6, 4.8], z: [10, 11], h: 0.6, y0: 0.6, mat: 'wood' },

            // The indoor range (range.hall), its floor a slab: right and end
            // walls, the roof, a sand trap at the end, baffles hung from the
            // roof, four booths on the firing line (as outdoors, z -3), and
            // the mod bench against the back wall. look picks the surface
            // drawn (the impact still goes by mat).
            { x: [21, 41], z: [-30, 13], h: 0.02, mat: 'concrete', look: 'floor' },
            { x: [41, 42], z: [-31, 14], h: 4, mat: 'concrete', look: 'paint' },
            { x: [21, 41], z: [-31, -30], h: 4, mat: 'concrete', look: 'paint' },
            { x: [20, 42], z: [-31, 14], h: 0.3, y0: 4, mat: 'concrete', look: 'ceiling' },
            { x: [21, 41], z: [-30, -28.6], h: 2.6, mat: 'dirt' },
            { x: [21, 41], z: [-12.15, -12], h: 0.7, y0: 3.3, mat: 'wood', look: 'baffle' },
            { x: [21, 41], z: [-21.15, -21], h: 0.9, y0: 3.1, mat: 'wood', look: 'baffle' },
            { x: [21.6, 25.4], z: [-3.3, -2.7], h: 0.95, mat: 'wood' },
            { x: [26.6, 30.4], z: [-3.3, -2.7], h: 0.95, mat: 'wood' },
            { x: [31.6, 35.4], z: [-3.3, -2.7], h: 0.95, mat: 'wood' },
            { x: [36.6, 40.4], z: [-3.3, -2.7], h: 0.95, mat: 'wood' },
            { x: [25.9, 26.1], z: [-3.6, -0.8], h: 2.0, mat: 'wood' },
            { x: [30.9, 31.1], z: [-3.6, -0.8], h: 2.0, mat: 'wood' },
            { x: [35.9, 36.1], z: [-3.6, -0.8], h: 2.0, mat: 'wood' },
            { x: [29.4, 32.6], z: [12.15, 13], h: 0.92, mat: 'wood', look: 'bench' }
        ],
        // d is metres downrange of the benches (z = -2.5 - d).
        targets: [
            // Lane 1: close quarters.
            { kind: 'dummy', x: -16, d: 5 },
            { kind: 'dummy', x: -14.4, d: 10 },
            { kind: 'dummy', x: -16.8, d: 15 },
            { kind: 'dummy', x: -12.4, d: 18 },
            // Lane 2: mid range, one on a rail.
            { kind: 'dummy', x: -6, d: 20 },
            { kind: 'dummy', x: -4, d: 35 },
            { kind: 'dummy', x: -5.5, d: 50 },
            { kind: 'dummy', x: -5, d: 27, rail: [-8.6, -1.4], speed: 2.4 },
            // Lane 3: reaction drill, started by shooting the red plate.
            { kind: 'start', x: 5, d: 6 },
            { kind: 'popup', x: 2.2, d: 12 }, { kind: 'popup', x: 7.6, d: 14 },
            { kind: 'popup', x: 4.4, d: 18 }, { kind: 'popup', x: 1.8, d: 23 },
            { kind: 'popup', x: 8.2, d: 26 }, { kind: 'popup', x: 5.6, d: 31 },
            { kind: 'popup', x: 3, d: 36 }, { kind: 'popup', x: 7, d: 42 },
            // Lane 4: long range steel and dummies.
            { kind: 'steel', x: 13, d: 50, size: 0.25 },
            { kind: 'steel', x: 16.5, d: 75, size: 0.28 },
            { kind: 'steel', x: 13.5, d: 100, size: 0.32 },
            { kind: 'steel', x: 16, d: 150, size: 0.4 },
            { kind: 'dummy', x: 18, d: 75 },
            { kind: 'dummy', x: 12, d: 120 },
            // Indoor range: dummies at 5 to 25 m, one on a rail, steel at 10 to 20 m.
            { kind: 'dummy', x: 23.5, d: 5 },
            { kind: 'dummy', x: 22.6, d: 12 },
            { kind: 'dummy', x: 28.5, d: 15, rail: [27, 30], speed: 1.6 },
            { kind: 'steel', x: 32.6, d: 10, size: 0.2 },
            { kind: 'steel', x: 34.4, d: 15, size: 0.22 },
            { kind: 'steel', x: 33.5, d: 20, size: 0.25 },
            { kind: 'dummy', x: 38.5, d: 25 },
            { kind: 'dummy', x: 39.6, d: 8 }
        ],
        // Distance signs (metres downrange) on the dividers and the right wall.
        markers: [10, 25, 50, 75, 100, 150],
        // The indoor range's inside (the interior lighting fades in over
        // `fade` metres around it), and its lamps: a row of panels over each
        // lane centre at these z, a light for each pair.
        hall: { x: [21, 41], z: [-30, 13], h: 4, fade: 1.5, lanes: [23.5, 28.5, 33.5, 38.5], lamps: [9, 1, -7, -15, -23] },
        // The mod bench: F within reach (metres from its front edge, while
        // looking at it) opens it; the gun lies at `at`, seen from `eye`
        // with a field of view of `fov` degrees.
        bench: { x: [29.4, 32.6], z: [12.15, 13], top: 0.92, reach: 1.6, at: [31, 1.17, 12.45], eye: [31, 1.5, 11.25], fov: 30,
            // Looking at a gun on it: turn (radians per pixel dragged), ease
            // (how fast the gun catches up with the drag, 1/s), a flick's
            // spin (most rad/s, dying away at spinDecay 1/s), fill (share of
            // the free width the gun reaches across), the wheel's zoom
            // (step, range, ease 1/s), reachEase (the view widening for a
            // longer gun, 1/s).
            view: { turn: 0.008, ease: 22, maxSpin: 6, spinDecay: 6, fill: 0.88, zoomStep: 1.12, zoom: [0.7, 3], zoomEase: 12, reachEase: 6 } }
    },

    // The village (the user's, 2026-12-06: a village street, about 60 x
    // 80 m), west against east, for up to 4 a side. A street runs the
    // length of it (along z), with a square in the middle and flat-roofed
    // houses either side (doors and windows to fight through), back lanes
    // behind them, walled yards, and one roof reached by outside stairs.
    // West stands up at the +z end facing -z, east at the -z end. Listed
    // is the west half and the middle; `mirror` builds it all again turned
    // half round (core/range.js), so both sides have the same map. Box,
    // wall, house and stairs fields as in core/range.js; look picks the
    // surface drawn (and the impact), mat what a bullet hits.
    village: {
        bounds: { x: [-30, 30], z: [-40, 40] },
        mirror: true,
        // Where the west side stands up (east: these turned half round).
        spawns: { west: [{ x: -9, z: 36, yaw: 0 }, { x: -5, z: 38, yaw: 0 }, { x: -1.5, z: 36, yaw: 0 },
            { x: 2.5, z: 38, yaw: 0 }, { x: 6, z: 36, yaw: 0 }, { x: 10, z: 38, yaw: 0 }] },
        // The sun's shadow box round the player (graphics.shadow's, here).
        shadow: { halfWidth: 42, ahead: 46, behind: 46 },
        ground: [
            { x: [-4, 4], z: [-40, 40], mat: 'concrete', look: 'asphalt', one: true },
            { x: [-9, 9], z: [-6, 6], mat: 'concrete', look: 'pad', one: true }
        ],
        // Every house: walls t thick, a roof slab `roof` thick; doors are
        // door[0] wide and door[1] high, windows window[0] wide from
        // window[1] to window[2] up (unless an opening says otherwise).
        houses: [
            // Front row, left of the street (seen from the west end).
            { x: [-14.5, -6], z: [7, 15], h: 3.0, t: 0.3, roof: 0.25, door: [1.1, 2.2], window: [1.0, 1.0, 2.0], look: 'plaster',
                doors: [{ wall: 'x1', at: 11 }, { wall: 'x0', at: 9 }],
                windows: [{ wall: 'x1', at: 8.6 }, { wall: 'x1', at: 13.4 }, { wall: 'z0', at: -10.25 }, { wall: 'z1', at: -12 }] },
            { x: [-14.5, -6], z: [19, 27], h: 3.4, t: 0.3, roof: 0.25, door: [1.1, 2.2], window: [1.0, 1.0, 2.0], look: 'ochre',
                doors: [{ wall: 'x1', at: 23 }, { wall: 'z0', at: -12.5 }],
                windows: [{ wall: 'x1', at: 20.6 }, { wall: 'x1', at: 25.4 }, { wall: 'x0', at: 23 }, { wall: 'z0', at: -8.5 }] },
            // Back row, left: the house with the roof, its stairs up the
            // back lane side; a shed in the walled yard behind the front row.
            { x: [-29, -21], z: [3, 11], h: 3.0, t: 0.3, roof: 0.25, door: [1.1, 2.2], window: [1.0, 1.0, 2.0], look: 'white',
                parapet: { h: 0.9, t: 0.2, gaps: [{ wall: 'x1', at: 4.2, w: 2.0 }] },
                doors: [{ wall: 'z1', at: -25 }],
                windows: [{ wall: 'z0', at: -26.5 }, { wall: 'z0', at: -23 }, { wall: 'z1', at: -27.5 }] },
            { x: [-29.5, -25], z: [22, 27.5], h: 2.6, t: 0.25, roof: 0.2, door: [1.1, 2.1], window: [0.8, 1.1, 1.8], look: 'stone', roofLook: 'roof',
                doors: [{ wall: 'x1', at: 24.5 }] },
            // Front row, right of the street.
            { x: [6, 15], z: [5, 13], h: 3.2, t: 0.3, roof: 0.25, door: [1.1, 2.2], window: [1.0, 1.0, 2.0], look: 'white',
                doors: [{ wall: 'x0', at: 9 }, { wall: 'x1', at: 11.5 }],
                windows: [{ wall: 'x0', at: 6.6 }, { wall: 'x0', at: 11.4 }, { wall: 'z0', at: 10.5 }, { wall: 'z1', at: 9 }, { wall: 'x1', at: 7.5 }] },
            { x: [6, 13.5], z: [18, 26], h: 3.0, t: 0.3, roof: 0.25, door: [1.1, 2.2], window: [1.0, 1.0, 2.0], look: 'plaster',
                doors: [{ wall: 'x0', at: 22 }, { wall: 'z0', at: 10 }],
                windows: [{ wall: 'x0', at: 19.8 }, { wall: 'x0', at: 24.2 }, { wall: 'x1', at: 22 }, { wall: 'z1', at: 9.75 }] },
            // Back row, right.
            { x: [21, 29.5], z: [2, 10], h: 3.0, t: 0.3, roof: 0.25, door: [1.1, 2.2], window: [1.0, 1.0, 2.0], look: 'ochre',
                doors: [{ wall: 'x0', at: 6 }, { wall: 'z1', at: 25 }],
                windows: [{ wall: 'x0', at: 3.6 }, { wall: 'x0', at: 8.4 }, { wall: 'z0', at: 25 }] }
        ],
        // Garden and yard walls, cut by gates (openings, as for walls in core/range.js).
        walls: [
            // The walled yard behind the left front row, its gate on the back lane.
            { x: [-21.4, -21], z: [14, 28], h: 2.2, mat: 'concrete', look: 'stone', openings: [{ at: 18.5, w: 2.4 }] },
            { x: [-30, -21.4], z: [14, 14.4], h: 2.2, mat: 'concrete', look: 'stone' },
            { x: [-30, -21.4], z: [27.6, 28], h: 2.2, mat: 'concrete', look: 'stone' },
            // The orchard on the right: low walls with gaps, a high wall at the back.
            { x: [21, 30], z: [12, 12.4], h: 1.0, mat: 'concrete', look: 'stone', openings: [{ at: 24.5, w: 1.6 }] },
            { x: [21, 21.4], z: [12.4, 27.6], h: 1.0, mat: 'concrete', look: 'stone', openings: [{ at: 16.5, w: 1.6 }, { at: 23.5, w: 1.6 }] },
            { x: [21, 30], z: [27.6, 28], h: 2.2, mat: 'concrete', look: 'stone' }
        ],
        stairs: [{ x: [-21, -19.8], z: [3.7, 10.5], up: '-z', to: 3.25, steps: 11, mat: 'concrete', look: 'stone' }],
        boxes: [
            // The edge: stone walls round it all.
            { x: [-31, -30], z: [-41, 41], h: 3.6, mat: 'concrete', look: 'stone' },
            { x: [-30, 30], z: [40, 41], h: 3.6, mat: 'concrete', look: 'stone' },
            // The well in the square, market stalls, wrecks on the street.
            { x: [-0.9, 0.9], z: [-0.9, 0.9], h: 0.9, mat: 'concrete', look: 'well', one: true },
            { x: [-9, -6.6], z: [1, 4.6], h: 0.95, mat: 'wood', look: 'stall' },
            // A car: its body (look 'car') and its cabin on it ('cab').
            { x: [1.4, 3.2], z: [9, 13.4], h: 0.95, mat: 'steel', look: 'car' },
            { x: [1.5, 3.1], z: [10.2, 12.6], y0: 0.95, h: 0.5, mat: 'steel', look: 'cab' },
            { x: [9, 13.3], z: [13.5, 15.3], h: 0.95, mat: 'steel', look: 'car' },
            { x: [10.1, 12.4], z: [13.6, 15.2], y0: 0.95, h: 0.5, mat: 'steel', look: 'cab' },
            { x: [-0.6, 1.9], z: [24, 30.5], h: 2.9, mat: 'steel', look: 'truck' },
            // Cover near the spawn: sandbags, a low wall, crates.
            { x: [-8.5, -5.5], z: [33, 33.8], h: 1.0, mat: 'dirt', look: 'sandbags' },
            { x: [5.5, 8.5], z: [29, 29.8], h: 1.0, mat: 'dirt', look: 'sandbags' },
            { x: [-14.5, -6], z: [30.5, 31], h: 1.1, mat: 'concrete', look: 'stone' },
            { x: [-24, -22.8], z: [16, 17.2], h: 1.1, mat: 'wood', look: 'crate' },
            { x: [-23.9, -22.9], z: [16.1, 17.1], h: 0.9, y0: 1.1, mat: 'wood', look: 'crate' },
            { x: [11, 12.2], z: [31, 32.2], h: 1.1, mat: 'wood', look: 'crate' },
            { x: [12.4, 13.6], z: [31.2, 32.4], h: 1.1, mat: 'wood', look: 'crate' },
            // Telegraph poles along the street (wires drawn between them).
            { x: [-5.85, -5.6], z: [29.9, 30.15], h: 7, mat: 'wood', look: 'pole' },
            { x: [-5.85, -5.6], z: [16.9, 17.15], h: 7, mat: 'wood', look: 'pole' },
            { x: [-5.85, -5.6], z: [3.9, 4.15], h: 7, mat: 'wood', look: 'pole' }
        ],
        // Trees, drawn only (no box): the orchard.
        trees: [{ x: 24, z: 15.5 }, { x: 27.3, z: 18.5 }, { x: 24.4, z: 21.5 }, { x: 27.6, z: 24.8 }],
        // Drawn round it, not solid (render/village_view.js): the ground
        // plane `plane` metres across; hills, conifers and houses, each
        // [count, from, to] metres from the middle (none within 4 m of the
        // walls); `sag`, m, of the wires between the poles.
        scenery: { plane: 700, hills: [18, 130, 230], trees: [170, 38, 110], houses: [14, 48, 85], sag: 0.45 },
        // The soldiers (AI.brain): each walks its lane (`path`) first, then
        // fights as the AI sees fit. West ones, turned half round for east;
        // the player is a fourth on its side, so east has one more of its
        // own (`one`).
        soldiers: [
            { side: 'west', path: [[-3, 35], [-5, 17], [-5, 4]] },
            { side: 'west', path: [[3, 35], [4.5, 16.5], [13, 16.5]] },
            { side: 'west', path: [[-10, 37], [-17.5, 30], [-17.5, 13]] },
            { side: 'east', path: [[2, -37], [5, -18], [-1, -6]], one: true }
        ]
    }
};
