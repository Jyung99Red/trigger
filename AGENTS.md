# AGENTS.md

TRIGGER (扳机): a browser first-person shooting range, a prototype for gun
feel in the style of modern military shooters: recoil that moves the aim
(learnable patterns, partial recovery), aiming down sights, tactical and
empty reloads, holster/draw weapon switching, sprint-out delay, hit
feedback. Desktop only (pointer lock). No vehicles, no slide. Rules
decided with the user are in `docs/design.md` (Chinese). Networking, if it
comes, borrows the host-authority PeerJS layer from the Block Knight
project (`E:\block-knight\net\`); the simulation is kept DOM-free for that.

No bundler: `index.html` imports three.js (vendored, `vendor/three/`,
0.186.1, MIT) as the global `THREE`, then loads plain global-scope scripts
in the order listed there; each defines one global. Serve over http
(`Run-Game.bat`, or `python -m http.server 8450`); `file://` cannot load
the module.

- `game_config.js` every tunable number: movement, each gun (fire rate,
  damage falloff, spread, recoil pattern, ADS, reload timings and marks,
  view kick; `parts`: the attachments per slot, muzzle / optic / under /
  mag / stock, the first of each the stock part, each with `set` (numbers
  replaced), `mul` (numbers scaled; `reload` scales both reload times)
  and `shot` (another shot sound)), targets, the range layout (the
  outdoor lanes; the indoor range `hall` behind a door in the right wall;
  the mod `bench` in it), `graphics` (sun, sky, fog, shadow box, AO,
  bloom, colour grade, `indoor` lighting, the low/medium/high presets)
  and `audio` (the synth sounds' level, takes and pitch spread; `room`,
  the indoor range's reverb: rt60 per band, early reflections, its
  return and each kind of sound's send).
- `core/` the simulation, no DOM and no three.js. `range.js` boxes and ray
  casts, `player.js` body and movement, `weapons.js` the gun state machine
  (idle / draw / holster / reload / shells / cycle; a reload is timed by
  marks magOut / magIn / bolt, plus boltOpen for a bolt action that opens
  first; `marksOf` gives any action's marks, shared with the foley; each
  slot holds its fitted `parts` and its `def`, the config gun with them
  applied by `resolve`; `equip` refits a slot at the bench and refills it),
  shotgun pellets,
  recoil applied to the look angles, scope sway and breath, `targets.js` dummies, steel, pop-ups and
  the drill, `sim.js` steps it all (`Sim.create(cfg, seed, parts)` starts
  with the parts kept from last time, `Sim.equip` fits parts). One input
  object in, `world.events` out. Boxes carry a `look` (the surface they
  are drawn with) beside `mat` (what a bullet hits).
- `render/rig/` the view framework, reusable in other games (no game
  rules, no `gameConfig`): `weapon_anim.js` turns action state + events
  into a gun pose (kick springs, sway, bob, sprint; reload choreography by
  named anchors, timed in seconds from the game's marks so the push lands
  on `magIn` and the bolt on `bolt`; per-gun `style` in `guns.js` picks the
  tilt and bolt poses, `boltMove` rack / slap / cycle and `tacMag`; with
  boltOpen the bolt opens first and stays open through the change; action
  poses settle through springs), `fps_camera.js` the camera, `viewmodel.js` hands,
  forearms, gun (built once per kind and set of parts), flash and cases in their own scene drawn over the world
  (that scene is in world space: a rig follows the camera, so reflections
  and the sun stay put as you turn), `procgen.js` tiling noise textures
  with normal and roughness maps, rounded-edge boxes and side / top / front
  extrusions (a profile is the part's outline: bevels are inset, a
  window's outline too, so keep the wall round a window over twice the
  bevel or the window closes; nothing is loaded from image files), `sky.js` the sky shader and the environment
  map baked from it, `post.js` the frame: world and view model each into
  a multisampled HDR target, then AO (world only), bloom, tone mapping
  and colour grading.
- `render/` game-specific drawing: `materials.js` the procedural surfaces
  (ground, concrete, planks, berm, the indoor range's painted block,
  acoustic ceiling and floor, gun finishes including a stippled
  grip, sight paint and a matte pistol slide, the AKM's black steel, plum
  grip and orange-brown magazine, cloth), `guns.js` the six gun models at
  real size with their anchors (`kit()` builds a gun from parts:
  extrusions, lathes, knurling, rails, merged into one mesh per material;
  `o.warp` bends a shape, palm swells or a slant brake; the AKM's line of
  sight runs just over its rear sight, so aiming shows the whole front
  sight, '( | )', ears and post; the M4A1 has an M68-style red
  dot, a stencil-masked reflex dot hung far out along the bore, and
  folded back-up sights; the M700 has a chassis, a scope and a lifting
  bolt, the M870 a ghost-ring sight and its bolt in the ejection port,
  riding on the pump; every gun but the M700 is split into named part
  groups, receiver, barrel, sights, mag and so on, with `mount*` anchors
  for attachments; `make(kind, parts)` builds the parts that
  replace a gun's own, a longer mag, another stock, the MP5's railed
  handguard with a vertical grip, the M4A1's grip on its bottom rail and
  its back-up sights standing up (no optic; a ring aperture), the AKM's
  side mount for an optic, the M870's longer tube, a muzzle device in
  place of a stock one, and moves the anchors they change),
  `attachments.js` the parts mounted on a gun: muzzle devices (move the
  muzzle, scale the flash: suppressors, the rifles' on a QD hub, a brake,
  a compensator, a flash hider, the M870's choke) and optics (RMR on the
  pistol's slide, T2 and holographic on a rail; the sight moves to the
  glass, the ADS eye stays where it was), with what each gun's
  `userData.fit` tells them,
  `world_view.js` the range,
  lights, shadow box and targets; the indoor range (lamps; the sky light
  fades down by `indoor`, 0 outside to 1 inside, which also lights the
  view model, whose sun turns into a light from the lamps overhead) and
  the mod bench with its `display` stand and the spot on it, `fx.js` impacts,
  bullet holes, tracers.
- `ui/` DOM and input: `input.js` pointer lock (raw input where offered)
  and latched presses, `sfx.js` procedural sound (WebAudio; in the
  indoor range, `setRoom(view.indoor)`, the sounds' outdoor tails fade
  out and their sends into a convolver with the room's response fade
  in), `sfx_synth.js`
  sounds built as sample arrays from recipes (pure maths, also runs in
  Node; the shots and foley of the pistol (G17), M4A1, AKM, MP5, M700
  and M870,
  modelled on reference clips, and indoor-hall rifle shots kept as an
  option, and suppressed shots for the G17, MP5, AKM and M4A1 (no
  reference; the rifles keep the bullet's crack); played
  by `sfx.js` from buffers rendered at unlock, `render(..., true)` giving
  the dry sound and its outdoor tail apart; `room` the indoor range's
  stereo impulse response), `hud.js`,
  `settings.js` (also the fitted parts, kept in localStorage), `app.js`
  (frame loop, events to effects, the foley clock:
  cues of `reload.foley` per reload kind or shell phase and `cycleFoley`
  for the bolt or pump after a shot, anchored on the action's marks, menu;
  the mod bench: F near it unlocks the pointer, the camera moves from the
  eye to the stand, the gun on it turns about the screen's axes as it is
  dragged (any way round, a flick spins on), pivoted on its stock build's
  middle so a part swap moves nothing, the view widening (eased) only for
  a longer gun (numbers in `range.bench.view`); the panel lists the parts
  per slot and the stats against the stock gun. Esc in the pause menu
  tries to lock the pointer; a browser refuses that on Esc after the
  player's own Esc, so the menu closes to a "click or press a key" hint).
- `tests/` Node tests: `node --test tests/sim.test.cjs tests/anim.test.cjs tests/sfx.test.cjs`
  (the simulation, the reload choreography against the reload marks, and
  the rendered sounds with the foley tables and the indoor room).
- `ref/` local reference clips for animation and sound (git-ignored, not
  shipped); `ref/README.md` has the source video's path, the times found
  in it and what was measured.
- `tools/ref/` the reference workflow's tools (run one without arguments
  for its usage): `video.cjs` finds a gun in the source video by its
  on-screen name label, makes frame sheets and cuts clips (ffmpeg),
  `render.cjs` renders the game's synth sounds and foley tables to WAV
  and lists every take's peak, `sound.py` (numpy, scipy) onsets, echo
  envelopes and band profiles against a reference. The whole procedure
  for a new gun (find it, cut, time the reload, match the sounds, model,
  check) is `docs/reference.md`; follow it.

Console helpers: `App.debug.play()` (play without pointer lock),
`App.debug.hold({ ads: true, fire: true })`, `App.debug.once({ slot: 2 })`,
`App.debug.run(seconds)` (step frames by hand, e.g. in a hidden tab),
`App.debug.vm.placement` (tune a gun's hip/ADS placement live),
`App.debug.post.targets` (the post-processing targets, to inspect a pass),
`App.debug.openBench()`, `App.debug.fit('optic', 'holo')` (on the gun on
the bench), `App.debug.closeBench()`, `App.debug.bench` (its state).

Rendering note: on Windows, Chrome draws through Direct3D (ANGLE), where
resolving a multisampled depth-stencil buffer is very slow; `post.js` turns
that off for the view-model target (only its colour is read).

## Rules

- Tunable numbers live only in `game_config.js` (view-model placement of a
  gun model lives with the model in `render/guns.js`).
- Code comments and this file in English; UI text and `docs/` in Chinese.
- Ask the user before adding a feature they did not ask for, or changing
  a rule in `docs/design.md`.
