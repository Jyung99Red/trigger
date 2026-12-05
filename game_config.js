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
        landSpeed: 3
    },

    // Player defaults; the pause menu changes them per player.
    settings: {
        sens: 2.5,          // x 0.022 degrees per mouse count (Source scale)
        adsSens: 1.0,       // on top of the zoom-matched ADS sensitivity
        fov: 95,            // horizontal at 16:9
        adsMode: 'hold', sprintMode: 'hold', crouchMode: 'toggle',
        volume: 0.8, damageNumbers: true, invertY: false,
        quality: 'medium'   // key of graphics.quality
    },
    look: { degPerCount: 0.022, spikeCounts: 600 },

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
            benchKey: { color: 0xfff6ec, intensity: 6, from: [0.7, 0.9, -0.75], angle: 0.5, penumbra: 0.7, distance: 4 } },
        // Emitters burn above white so they glow.
        flashHdr: 6, tracerHdr: 5, sparkHdr: 6,
        // scale: render resolution; samples: MSAA; ao: AO samples (0 = off),
        // aoHalf: AO at half resolution; shadow / gunShadow: map sizes (0 = off);
        // pixelRatio: cap on the screen's pixel ratio.
        quality: {
            low: { scale: 0.85, samples: 0, ao: 0, aoHalf: true, bloom: false, shadow: 1024, gunShadow: 0, pixelRatio: 1 },
            medium: { scale: 1, samples: 4, ao: 10, aoHalf: true, bloom: true, shadow: 2048, gunShadow: 1024, pixelRatio: 1.25 },
            high: { scale: 1, samples: 4, ao: 16, aoHalf: false, bloom: true, shadow: 4096, gunShadow: 2048, pixelRatio: 2 }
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
            draw: 0.5, holster: 0.24,
            // Attachments, fitted at the mod bench (see parts on the pistol).
            // An optic sits on a side mount clamped to the receiver's left rail.
            parts: {
                muzzle: {
                    slant: { name: '斜切制退器' },
                    supp: { name: '消音器', note: '枪声小，几乎没有枪口焰；枪头重', mul: { kickUp: 0.92, kickSide: 0.95, adsTime: 1.12, speed: 0.98 }, shot: 'akmShotSupp' },
                    brake: { name: '多孔制退器', note: '压住上跳和左右摆；枪口焰大', mul: { kickUp: 0.85, kickSide: 0.88, adsTime: 1.03 } }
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
            adsTime: 0.22, adsZoom: 1.35, adsMove: 0.62, sprintOut: 0.18,
            hipSpread: 2.4, adsSpread: 0.03, moveSpread: 1.5, jumpSpread: 4,
            bloom: 0.18, bloomMax: 1.5, bloomDecay: 6,
            kickUp: 0.25, upRamp: [1.3, 1.12, 1.05], kickSide: 0.11, kickJitter: 0.035,
            pattern: [0.1, 0.2, 0.25, 0.3, 0.25, 0.15, 0.1, 0.15, 0.25, 0.3, 0.2, 0, -0.15, -0.2, -0.1,
                0.1, 0.25, 0.3, 0.2, 0, -0.15, -0.2, -0.05, 0.15, 0.3, 0.3, 0.1, -0.1, -0.15, 0],
            hipKick: 1.1, crouchKick: 0.85,
            kickTime: 0.035, recover: 0.5, recoverDelay: 0.08, recoverRate: 13,
            vis: { back: 0.038, rise: 0.05, roll: 0.035, side: 0.005, adsBack: 0.042, cam: 0.4, camRoll: 0.35 },
            draw: 0.42, holster: 0.2,
            // Attachments, fitted at the mod bench (see parts on the pistol).
            // Without an optic the folded back-up sights stand up.
            parts: {
                muzzle: {
                    a2: { name: 'A2 消焰器' },
                    supp: { name: '消音器', note: '枪声小，几乎没有枪口焰；枪头重', mul: { kickUp: 0.92, kickSide: 0.95, adsTime: 1.12, speed: 0.98 }, shot: 'm4a1ShotSupp' },
                    brake: { name: '制退器', note: '压住上跳；枪口焰大', mul: { kickUp: 0.85, kickSide: 0.92, adsTime: 1.03 } }
                },
                optic: {
                    m68: { name: 'M68 红点' },
                    iron: { name: '机械瞄具', note: '立起备用机械瞄具；开镜快', mul: { adsTime: 0.92 } },
                    reddot: { name: 'T2 红点', note: '小而轻', mul: { adsTime: 0.96 } },
                    holo: { name: '全息瞄具', note: '圆圈加中心点', mul: { adsTime: 1.02 } }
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
            draw: 0.4, holster: 0.2,
            // Attachments, fitted at the mod bench (see parts on the pistol).
            parts: {
                muzzle: {
                    none: { name: '无' },
                    supp: { name: '消音器', note: '枪声小，几乎没有枪口焰；枪头重', mul: { kickUp: 0.9, kickSide: 0.95, adsTime: 1.12, speed: 0.98 }, shot: 'mp5ShotSupp' },
                    hider: { name: '消焰器', note: '枪口焰小，水平跳动小一点', mul: { kickSide: 0.9, adsTime: 1.02 } }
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
                    choke: { name: '收束器', note: '弹丸更集中，远一点也打得到', set: { pelletSpread: [3.3, 2.3] }, mul: { adsTime: 1.02 } }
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
            reload: { shells: true, start: 0.3, insert: 0.78, end: 0.5, port: 0.9, open: 0.7, close: 0.5,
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
        // detachable box magazine and a 5x scope. A tactical reload only
        // changes the magazine (the round in the chamber stays: 5 + 1); an
        // empty one opens the bolt first (throwing out the last case), keeps
        // it open through the magazine change and closes it at the end.
        m700: {
            name: 'M700 狙击步枪', kind: 'm700', mode: 'bolt', rpm: 70,
            shot: 'm700Shot',
            mag: 5, chamber: true, speed: 0.88,
            damage: 110, damageFar: 100, falloff: [80, 160], head: 2.0, limb: 0.8,
            adsTime: 0.38, adsZoom: 5, adsMove: 0.45, sprintOut: 0.32,
            hipSpread: 7, adsSpread: 0, moveSpread: 3, jumpSpread: 8,
            bloom: 0, bloomMax: 0, bloomDecay: 5,
            kickUp: 3.2, upRamp: [], kickSide: 0.6, kickJitter: 0.5, pattern: [0.3],
            hipKick: 1.2, crouchKick: 0.85,
            kickTime: 0.06, recover: 0.85, recoverDelay: 0.14, recoverRate: 6,
            vis: { back: 0.12, rise: 0.19, roll: 0.06, side: 0.01, adsBack: 0.1, cam: 1.7, camRoll: 1.0 },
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
            draw: 0.3, holster: 0.15,
            // Attachments, fitted at the mod bench in the indoor range: by
            // slot, the first of each fitted by default. name / note are
            // shown at the bench; mul multiplies the gun's numbers (reload:
            // both reload times), set replaces them, shot swaps the shot.
            parts: {
                muzzle: {
                    none: { name: '无' },
                    supp: { name: '消音器', note: '枪声小，几乎没有枪口焰；枪头重', mul: { kickUp: 0.92, adsTime: 1.12, sprintOut: 1.1 }, shot: 'g17ShotSupp' },
                    comp: { name: '补偿器', note: '压住枪口上跳', mul: { kickUp: 0.8, kickSide: 1.1, adsTime: 1.04 } }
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
    // A new spray starts after this long without a shot.
    sprayReset: 0.3,

    targets: {
        dummy: { hp: 100, regenDelay: 2.5, regenRate: 120, deadTime: 2.2, fallTime: 0.35, riseTime: 0.5 },
        popup: { riseTime: 0.15, fallTime: 0.2 },
        // A plate rings again only after this long (one shot can hit twice).
        steel: { ringGap: 0.05 },
        drill: { count: 8, countdown: 1.5, gap: 0.25 }
    },

    // The range. Boxes stand on the ground: x and z are spans, h the height
    // (y0 lifts one off the ground). mat picks the impact effect and sound.
    range: {
        spawn: { x: 0, z: 3, yaw: 0 },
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
    }
};
