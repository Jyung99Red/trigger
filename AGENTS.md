# AGENTS.md

TRIGGER (扳机): a browser first-person shooting range, a prototype for gun
feel in the style of modern military shooters: recoil that moves the aim
(learnable patterns, partial recovery), aiming down sights, tactical and
empty reloads, holster/draw weapon switching, sprint-out delay, hit
feedback. Two maps, chosen in the menu: the range, and a village street
where the player is one of four west soldiers against four east ones
(health, death and respawn for everyone; the other seven fight on an AI
that moves, takes cover and shoots, `core/ai.js`). Desktop (pointer lock) and
touch screens (on-screen controls, `ui/touch.js`). No vehicles, no
slide. Rules
decided with the user are in `docs/design.md` (Chinese). Networking, if it
comes, borrows the host-authority PeerJS layer from the Block Knight
project (`E:\block-knight\net\`); the simulation is kept DOM-free for that.

No bundler: `index.html` imports three.js (vendored, `vendor/three/`,
0.186.1, MIT) as the global `THREE`, then loads plain global-scope scripts
in the order listed there (all fetched at once by preload links, then run
one by one); each defines one global. Serve over http
(`Run-Game.bat`, or `python -m http.server 8450`); `file://` cannot load
the module. `characters.html` (same server) is the character viewer: the
two sides' soldiers (in the game they patrol lane 4 of the range).

- `game_config.js` every tunable number: movement (and `lean`), `touch`
  (the on-screen controls: look degrees per pixel, the stick, the
  defaults that differ on a touch screen), each gun (fire rate,
  damage falloff, spread, recoil pattern, ADS, reload timings and marks,
  view kick, `flash` (the muzzle flash's look: size, flame length and
  width, petals, side `jets`, light, burning grains, smoke); `pen`
  (penetration, the M700's: through dummies, pop-ups and thin wood);
  `parts`: the
  attachments per slot, muzzle / optic / under / mag / stock, the first of
  each the stock part, each with `set` (numbers replaced), `mul` (numbers
  scaled; `reload` scales both reload times), `shot` (another shot sound)
  and `flash` (merged over the gun's: a suppressor all but hides it, a
  brake throws it sideways)), targets, `hurt` (being hit and going down
  as the player sees it: red edges, hit arcs, a soldier's shot heard by
  distance, the view falling and greying), `soldiers` (health, respawn,
  `regen`, `push` (how fast bodies on one spot part), turn
  rate, each side's guns, hit zones, the patrol, the range's four, the
  detail they are built at per quality, `anim` over BodyAnim's defaults;
  `arms`, the player's own in first person: their detail per quality,
  `anim` over FpArms' defaults),
  `settings.map` (the map played, kept with the settings),
  the range layout (the outdoor
  lanes; `ground` patches, the concrete pad under the firing line; the
  indoor range `hall` behind a door in the right wall; the mod `bench` in
  it), `village` (the combat map, built by core/range.js: `bounds`,
  `mirror` (everything not marked `one` built again turned half round,
  sides swapped), `spawns.west`, `ground` patches, `houses` (walls, flat
  roof, doors and windows, a parapet), `walls` with gates, `stairs`,
  `boxes` (props by `look`: car and cab, truck, sandbags, well, stall,
  crate, pole), orchard `trees`, the soldiers' lanes, `shadow` (the
  sun's shadow box there) and `scenery` drawn round it), `graphics` (sun, sky, fog, shadow box, AO, bloom, colour grade,
  `indoor` lighting, the low/medium/high presets (resolution: a cap on
  the pixel ratio, raised on a small dense screen, a phone, until its
  short side draws `rows` pixels; every preset keeps the sun's shadow,
  the gun's own and AO); `fx`: the muzzle flash's
  colours, glow and light, `soldierFlash` (a soldier's: its size, and
  how near its light is used), muzzle smoke, and `impacts`, one recipe per
  surface (by `look`, else `mat`; `base` inherits one) of emitters, flash
  (a hot point), puff, spray, chunk, splinter, spark (thrown by the angle
  the bullet came in at: `lift`, `fan`, `glance`; cooling from `color` to
  `cool`), and a `decal`; `sparkPx`, `pelletSparks`)
  and `audio` (the synth sounds' level, takes and pitch spread; `room`,
  the indoor range's reverb: rt60 per band, early reflections, its
  return and each kind of sound's send; `hit`, the hit feedback's levels;
  `impact`, a bullet striking downrange: level, fall with distance, the
  air's lowpass, and the steel ring's own; `snap`, another's bullet
  striking close by; `steps`, another soldier's
  footsteps by distance; `whiz`, a bullet going by the player's head),
  `feed` (the kill feed), `ai` (the soldiers' minds, core/ai.js: the
  grid, sight and noticing, hearing, aim error and turning, bursts,
  fighting in the open, cover, walking, roaming), and `inspect`, the inspection
  every gun shares (its time, marks up / turn / turned / down, `cancel`,
  the time the gun takes to come back when cut short, and its foley).
- `core/` the simulation, no DOM and no three.js. `range.js` a map as
  data: `build(cfg)` turns a map's config into boxes (walls cut round
  openings, houses with their roof, parapet and floor patch, stairs as
  steps, a gate an opening with no top; with `mirror`, each item turned
  half round), `openings` (doors and windows, for the view, with their
  house), `spawns` per side; ray casts and box tests, `player.js` body and movement (and the lean, Q / E: `eye()`,
  where bullets start, moves out with it; a wall holds it back,
  `leanRoom`; sprinting stands it up; a step that would bring it closer
  into another living body it touches is undone, `shove` moves it
  without going into a wall), `weapons.js` the gun state machine
  (idle / draw / holster / reload / shells / cycle / inspect; an
  inspection starts from idle at the hip, and a shot, aim, reload, sprint
  or switch cuts it short: phase out brings the gun back, then that
  happens; a reload is timed by
  marks magOut / magIn / bolt, plus boltOpen for a bolt action that opens
  first; `marksOf` gives any action's marks, shared with the foley; each
  slot holds its fitted `parts` and its `def`, the config gun with them
  applied by `resolve`; `equip` refits a slot at the bench and refills it),
  shotgun pellets,
  recoil applied to the look angles, scope sway and breath, `targets.js` dummies, steel, pop-ups and
  the drill (a hit keeps its blow on the target, `lastBlow`, `lastPoint`,
  `lastDir`, for the view: a plate swings away), `soldiers.js` every
  person in the world: the player is one
  too, `world.me` (`human`: id 0, its view the world itself, so
  world.player / arsenal / stats are its), the rest soldiers (AI now,
  players online later), all in `world.units`; a `team` each (west 0,
  east 1; -1 none, everyone's enemy: the player on the range), `foes`;
  each its own Player body, Weapons arsenal, stats, random
  numbers and health, stepped through `view`, the world seen as its own
  (`Object.create(world, ...)` with its player, arsenal, stats, events and
  `actor`), so the player and gun code runs for it unchanged; its events
  go out into world.events with `actor` (its id), its shots carry `by`
  and pass itself; hit zones are boxes in its own frame
  (`soldiers.zones`, standing and crouched, moved by its lean), a ray
  turned into that frame; `hit` (from the player or another soldier;
  `lastHit` keeps who, the zone, the bullet's way, the gun and where it
  came from), death (the input ignored while down), health back to full
  (`regen`) after a while unhit, respawn after `soldiers.respawn` s where
  it started, or at the spawn of its side free of bodies and farthest
  from the nearest enemy, with a new body and its guns as fitted, full;
  a body that goes down stops (its velocity zeroed: it is no longer
  stepped); `separate` eases bodies on one spot apart; a brain gives its input each step
  (`patrol`, the range's: walk a path, stop and aim at its enemy (the player if one,
  else the nearest), crouch or reload now and then, step aside when stuck;
  the village's is `AI.brain`), `ai.js` the soldiers' minds (`AI.brain(lane, { stay })`,
  the state on `u.ai`, `mode` advance / fight / cover / search): `know`
  the map as they know it, built once per world (`map.nav`): a grid of
  cells a body fits on (`cell`), costlier along walls, cover cells by
  boxes at least `cover.minH` high, boxes bucketed for `clear(K, a, b)`,
  sight as the bullets see it; `path` weighted A* (typed heap) smoothed
  by `walkable`, a budget of searches a step among all of them; `listen`
  (after the shots are resolved) turns the step's shots and steps into
  noises and marks who a bullet passed near (`fire.near`); per soldier:
  sense (field of view, noticing over time by distance, faster for a foe
  moving or firing; memory; heard noises place a foe roughly, a hit
  exactly, `err`), a target, then a plan: walk the lane, then roam (to
  where the team saw a foe, `world.ai.intel`, or a cover cell between
  the spawns); fight in the open (strafe, crouch, close in from far);
  cover (`findCover`: cells near it hidden from the threat (`judge`:
  crouched, or standing too, and a way to see it: standing up, or
  leaning out), at a good distance, not a teammate's, not in sight of
  other foes, a path not much longer than straight; go, then hide and
  peek in turn, judged again when the threat moves or is better known,
  left when hit or seen hiding, moved up after a while); search where a
  foe was last known; then aim (error easing from `first` to `track`,
  more when moving, a flinch when hit, a lead on a moving target, a
  turn rate), bursts by distance, never with a friend in the line,
  reloads; `sim.js` steps it all (bullets: a gun with `pen` goes on
  through what it can pass, an impact with `exit` where it comes out;
  soldiers are hit by zone like targets, a hit event `kind: 'soldier'`
  with `by` (0 the player), `target` (0 the player hit), `weapon` and
  `from`; a bullet stops at a teammate of its shooter's, harmless (an
  impact with look 'cloth'); an impact carries `by` and `from`, the
  shooter's id and where the bullet started;
  `Sim.create(cfg, seed, parts, { map, side, soldiers })` starts on a map
  of `Sim.MAPS` ('range', 'village'; the player's side there, west by
  default; soldiers: false leaves out the map's)
  with the parts kept from last time, `Sim.equip` fits parts). One input
  object in, `world.events` out. Boxes carry a `look` (the surface they
  are drawn with) beside `mat` (what a bullet hits); a ray on the ground
  takes the patch it lands on (else dirt), and impact events carry both.
- `render/rig/` the view framework, reusable in other games (no game
  rules, no `gameConfig`): `weapon_anim.js` turns action state + events
  into a gun pose (kick springs, sway (and a lag as the view rolls into
  a lean, `turnRoll`), bob, sprint; reload choreography by
  named anchors, timed in seconds from the game's marks so the push lands
  on `magIn` and the bolt on `bolt`; per-gun `style` in `guns.js` picks the
  tilt and bolt poses, `boltMove` rack / slap / cycle and `tacMag`; with
  boltOpen the bolt opens first and stays open through the change; an
  inspection, `inspectPose`, holds the gun up with its right side out
  and takes it away (`inspectA` to `A2`, marks away .. far), turns it
  across the view with its left out there and brings it back close
  (`inspectB` to `B2`, marks back .. near), holding still between moves,
  with a style's poses and `inspectHand` holds (the pistol and the M700 have their own),
  and eases back from wherever it was cut; action
  poses settle through springs), `fps_camera.js` the camera (its `roll`
  is the lean; the view model follows it), `viewmodel.js` hands,
  forearms (rounded boxes until `setArms` gives it modelled ones, an
  FpArms), gun (built once per kind and set of parts), muzzle flash and cases in their own scene drawn over the world
  (that scene is in world space: a rig follows the camera, so reflections
  and the sun stay put as you turn), `muzzle_flash.js` the flash: a
  star end on, flames along the bore and out of side ports, a glow,
  burning grains and a light on the hands and gun, shapes drawn once on
  canvases and coloured by a heat ramp that cools over its few
  hundredths of a second, added without touching the overlay's alpha;
  each shot varies, and it always shows for at least one frame,
  `particles.js` instanced billboards (soft puffs, wisps, dots, chunks,
  splinters, spark streaks from one atlas; lit, or added for sparks),
  stretched along their velocity (keep the quad's winding: mirrored it
  faces away and is culled), colour over life (a spark cooling), at
  least `minPx` wide (dimmer as widened), with drag, gravity, wind, a
  bounce off the floor, fog,
  `decals.js` marks projected onto the mesh that was hit (its triangles
  clipped to the decal's box, so they wrap rounded edges and lie on the
  surface; one ring buffer, one draw call), `procgen.js` tiling noise textures
  with normal and roughness maps (and alpha), rounded-edge boxes and side / top / front
  extrusions (a profile is the part's outline: bevels are inset, a
  window's outline too, so keep the wall round a window over twice the
  bevel or the window closes; nothing is loaded from image files;
  `surfaceHR` a colour map with height and roughness packed beside it,
  `triplanar(mat, ...)` maps one onto a mesh by its rest position, no
  UVs, skinned or not, bump from the height, a `look` attribute mixing
  to a plain fabric), `sky.js` the sky shader and the environment
  map baked from it, `post.js` the frame: world and view model each into
  a multisampled HDR target (MSAA no more than the GPU takes for half
  float, none if it takes none), then AO (world only), bloom, tone mapping
  and colour grading; `blend(k, look)` eases toward another look (AO
  radius and intensity, contrast, saturation, warmth, vignette), e.g. a
  close-up or the grey view while down; `compile` builds
  every shader ahead, hidden ones too, so the first shot does not stall;
  `compileAsync` the same and the passes' own, in the background where
  the browser links in parallel (KHR_parallel_shader_compile), a promise;
  `compileFor(objects, scene, camera)` objects not drawn yet.
  `fp_arms.js` first-person arms from a Humanoid rig wearing only
  sleeves and gloves (Characters.arms): the root faces ahead with the
  right eye at the camera; each hand goes where the WeaponAnim pose puts
  it (between two anchors), turned and closed by a table per anchor
  (`hands`: the palm's middle, the way the fingers point and the palm
  faces, the grip; `touch` brings a palm onto the gun, found once per gun
  by a ray; a gun's `style.hands` overrides), the trigger finger along the
  guard, on the trigger aimed or just after a shot, pulled on `fire`; the
  arm by two-bone IK from its shoulder (slid toward a hand out of reach),
  the forearm taking a share of the hand's twist.
  `sdf.js` signed-distance shapes (spheres, round cones, ellipsoids,
  rounded boxes and extruded outlines, both bendable, planes and slabs)
  in groups that blend, carve, intersect, grow (`offset`), hollow
  (`shell`) and ripple (`disp`); a `fan` group blends each kid into a base
  but not into each other (fingers into a palm); `mesh` polygonises with
  surface nets on three grid levels, refining only blocks the surface can
  cross, each with the shapes pruned to those that reach it, vertices
  projected onto the surface; runs in Node too. `humanoid.js` a person
  for rigging: a skeleton with Mixamo's bone names (52 bones; rest is an
  A-pose, arms 47 degrees down, palms to the thighs; `setJoint` x flexes,
  y twists, z swings, the right side mirrored), an anatomy of distance
  shapes (the head on an adult man's proportions, lids wrapping the
  eyeballs, the hand), `build` a layer with no three.js: its surface,
  skin weights from the shapes each vertex lies on (softmin over the
  bones' distances, or from other shapes, e.g. the body under a vest),
  per-vertex `look` and `color`, parts (`split`) and material groups;
  `pool` builds layers in workers (`layer_worker.js` loads sdf.js,
  humanoid.js and the game's builder); `rig` the bones, `add` a built
  layer as skinned meshes, `grip(side, ...)` bends a hand as three parts:
  palm, the four fingers together (each still has its own bones), thumb;
  `rig(sk, from)` a new skeleton wearing a built rig's meshes (shared).
  `body_anim.js` a third-person body for such a rig, posed each frame from
  a state (position, yaw, pitch, velocity, crouch, lean, sprint, ads,
  reload, alive): a gait cycle with feet planted by two-bone IK and the
  hips bobbing, kneeling on the right knee when crouched and still,
  running (`run`: leaning forward going ahead, the shoulders swinging
  round against the feet, the hips the other way, the neck and head
  keeping the aim), the lean (the upper body over as one piece from the
  waist, the head in line; aiming, the gun comes to the eye, `toEye`,
  rather than the head to the gun), a long gun with its butt in the
  shoulder pocket and its bore on the aim (lower at the ready, across
  the chest sprinting), the upper
  back, neck and head turned (capped) to bring the right eye onto the
  sight line, the right shoulder shrugged and the left forward, both
  hands on the grips by IK and closed round them, a kick per shot
  (`fire`), a flinch per hit (`hit`), a reload (left hand to the well
  and a pouch), a fall along the killing bullet (down, it walks no more
  whatever velocity it is given: the stride closes up as the knees give,
  then the feet stay put); tunables in its
  DEFAULTS, the game's own over them in `soldiers.anim`.
- `render/` game-specific drawing: `materials.js` the procedural surfaces
  (ground, concrete, planks, berm, the indoor range's painted block,
  acoustic ceiling and floor, gun finishes including a stippled
  grip, sight paint and a matte pistol slide, the AKM's black steel, plum
  grip and orange-brown magazine, cloth; the soldiers' `soldier(kind)`:
  multicam, EMR pixel camouflage, nylon, knit, suede, leather, rubber,
  mapped triplanar, and `skin`, painted per vertex),
  `characters.js` the two sides' soldiers, west special forces (multicam
  shirt and trousers, plate carrier with magazines and a radio, high-cut
  helmet with rails and a headset, glasses, beard, tan gloves with hard
  knuckles, suede boots, knee pads) and east Russian-style infantry (EMR,
  vest with a collar, closed pouches and a groin flap, round helmet in a
  cover with goggles, balaclava, black boots), every piece shaped from
  distance shapes over the anatomy and skinned to the bones under it, the
  headgear to the head; `layer(side, name)` one layer for
  `Humanoid.build`, `make(side, { pool, wait })` builds them all (in
  workers about 6 s for both; the materials and meshes on the page wait
  for `wait`; `names` and a `res` per layer build part of one); each hand is three meshes: palm (with the glove's
  cuff), fingers, thumb, `instance(made)` another soldier wearing the
  same meshes, `arms(side, o)` the first-person arms alone: the sleeves
  (`sleeve_L` / `_R`, the uniform clipped off near the shoulder, carried
  by the arm bones only) and the gloves, `soldiers_view.js` the soldiers in the world: both sides
  built once in workers at `soldiers.res` (per quality preset) and
  shared (the workers start with the game, the page's part after its
  first frame; they show once their shaders are compiled, `warm`),
  each soldier its rig, a clone of its gun and a BodyAnim,
  posed from the simulation each frame, `event` for a soldier's own
  events (a shot's kick), `shot(id, look)` its muzzle flash (each
  soldier one MuzzleFlash in the world, kept by id, its light taken out
  so the world's shaders keep their light count) and where its muzzle
  is, `reset` (another map); it builds the player's side's first-person
  arms first in the same workers (`arms(side)` once made, another side's
  started when asked for), `guns.js` the six gun models at
  real size with their anchors (`kit()` builds a gun from parts:
  extrusions, lathes, knurling, rails, merged into one mesh per material;
  `o.warp` bends a shape, palm swells or a slant brake; the AKM's line of
  sight runs just over its rear sight, so aiming shows the whole front
  sight, '( | )', ears and post (squashed from their foot, `EK`; the
  line of sight, rear sight and upper handguard come down with the
  post's tip); the M4A1
  stands on its back-up sights (a ring aperture), folded down under its
  optic part 'm68', an M68-style red dot with a stencil-masked reflex
  dot hung far out along the bore; the M700 has a chassis, a scope and a lifting
  bolt, the M870 a ghost-ring sight and its bolt in the ejection port,
  riding on the pump; every gun is split into named part
  groups, receiver, barrel, sights, mag and so on, with `mount*` anchors
  for attachments; a style's `hands` gives the first-person hands their
  own holds (the pistol's support hand round the right, a vertical
  grip's); `make(kind, parts)` builds the parts that
  replace a gun's own, a longer mag, another stock, the MP5's railed
  handguard with a vertical grip, the M4A1's grip on its bottom rail and
  its M68 (the back-up sights folding down under any optic), the AKM's
  side mount for an optic, the M870's longer tube, the M700's 6x scope
  (bigger objective, higher rings), a muzzle device in
  place of a stock one, and moves the anchors they change),
  `attachments.js` the parts mounted on a gun: muzzle devices (move the
  muzzle; the flash they make is the part's `flash` in the config: suppressors, the rifles' (and the M700's) on a QD hub, a brake,
  a compensator, flash hiders (the MP5's three prongs on its lugs, the
  M700's four threaded on), the M870's choke) and optics (RMR on the
  pistol's slide, T2 and holographic on a rail; the sight moves to the
  glass, the ADS eye stays where it was), with what each gun's
  `userData.fit` tells them,
  `world_view.js` the world: renderer, sky, sun, lights (and the muzzle
  flash's light on the world) shared by every map, then `setMap(world)`
  builds the map into a group of its own (the last one's thrown away;
  materials of render/materials.js, marked `userData.shared`, kept):
  the ground and its patches, the shadow box (a map's `shadow`), and for
  the range its boxes, signs, scenery and the targets (a steel plate a
  damped pendulum on its arm, `targets.steel`: a blow swings it away
  along the bullet and, off its middle, twists it); the indoor range (lamps; the sky light
  fades down by `indoor`, 0 outside to 1 inside, which also lights the
  view model, whose sun turns into a light from the lamps overhead) and
  the mod bench with its `display` stand and the spot on it, and
  `benchEnv`, a studio (grey room, softboxes) baked into an environment
  map for the gun on the stand to reflect (`surfaces`: the meshes
  bullets mark, refilled in place; `targets` and `display` follow the
  map), `village_view.js` the village: its blocks (walls, roofs, stairs)
  merged by surface and block of the map with UVs in world metres, so a
  wall cut round a window reads as one surface (square edges); the
  props its boxes stand for, by look; frames, sills, shutters and door
  leaves in the openings; the orchard; hills, woods and more houses
  outside the walls; `materials.js` `village()` its plaster (three
  washes, chipped to the brick), stone, roof and asphalt, `fx.js` impacts by surface (concrete dust and
  chips with a few sparks, dirt thrown up, wood splinters, sparks off
  steel, paint flakes, a hot point where it struck; sparks fly by the
  bullet's angle: square on a flat splash every way round, glancing a
  fan on along its way, lower and faster; fewer and smaller for shotgun
  pellets; the hit is
  found again on the drawn surface and marked with a decal from an atlas
  painted at start: concrete craters, wood holes, dirt holes, chipped
  paint; an exit is marked on the far side, its debris thrown on along
  the bullet), muzzle smoke drifting on the wind, tracers.
- `ui/` DOM and input: `input.js` pointer lock (raw input where offered)
  and latched presses (I inspects; F by the mod bench opens it; X the
  last gun; Q / E lean, held or toggled by `leanMode`), merging in
  `touch.js`, the touch screen's controls (on by a coarse pointer, or
  `?touch=1` / `?touch=0`): a floating stick in the left part of the
  screen (pushed forward past its ring, a sprint), the rest dragged to
  look (the fire button too while held), buttons for fire, aim and crouch
  (toggles), reload, jump, inspect and hold breath (scoped) on the right,
  lean left / right (toggles) and a small fire button on the left, the
  bench (in reach) and pause, the guns by name (no last-gun button); `apply` into the input, `takeLook` in CSS pixels, `sfx.js`
  procedural sound (WebAudio; `play` takes a `rate` and a distance
  lowpass `lp` and a `pan`; `step(sprint, { db, pan })` the player's footstep or,
  panned, another's; `whiz(d, pan, delay)` a bullet going by; `snap(d, pan)` another's bullet striking close by; hit feedback `hitmark`, impacts by material (steel that is
  not a target, a car, is sheet metal) and the steel
  ring by size and blow, late by the speed of sound; in the
  indoor range, `setRoom(view.indoor)`, the sounds' outdoor tails fade
  out and their sends into a convolver with the room's response fade
  in), `sfx_synth.js`
  sounds built as sample arrays from recipes (pure maths, also runs in
  Node; the shots and foley of the pistol (G17), M4A1, AKM, MP5, M700
  and M870,
  modelled on reference clips, the hit feedback (`hitBody`, `hitHead`,
  `hitKill`: a padded knock with weight, a heavier thud for a head, no
  ring), `whiz` (a bullet going by: a `whiz` layer, noise through a band
  whose centre falls round the pass, loudest then, a faint whistle), the
  impacts per material (`impactMetal` sheet steel's clank and short
  ring), `impactSnap` (the sharp crack of another's bullet striking
  close by, played over those) and `steelRing`, a modal plate (free circular
  plate modes, split pairs that beat), and indoor-hall rifle shots kept as an
  option, and suppressed shots for the G17, MP5, AKM, M4A1 and M700 (no
  reference; the rifles keep the bullet's crack); played
  by `sfx.js` from buffers rendered at unlock, `render(..., true)` giving
  the dry sound and its outdoor tail apart; `room` the indoor range's
  stereo impulse response; a `print` layer plays a print of a clip,
  `sfx_prints.js` (generated: third-octave band levels over time, played
  as noise through the same bands; the M870 and M700 shots), with
  `duck` to clear the foley after it, `fade`, `eq` and `room: false`
  to bring it into the other shots' style, as the M870's), `sfx_worker.js` (renders the
  takes off the page), `char_viewer.js` (characters.html: both soldiers
  on a pad under the range's sky, orbit / pan / zoom, pose presets, hand
  presets and sliders, the hand's three parts coloured, bones,
  wireframe, a walk in place), `hud.js` (also the player's health, red
  at the edges for a hit and under `hurt.low`, arcs round the crosshair
  toward where hits came from, the overlay while down: who, with what,
  how far, a headshot, the countdown; the kill feed, `kill(by, gun, to,
  head)`, top right, the player 你 and the others by side and number,
  coloured by whose side they are on; on a touch screen under the gun
  buttons, the last two),
  `settings.js` (also the fitted parts, kept in localStorage; `reset`
  keeps the map), `app.js`
  (`start` in steps under the loading text: the range's textures, the
  effects and guns, then every shader compiled in the background and the
  first frame drawn before the text goes; the player's first-person arms
  handed to the view model once built and compiled, `updateArms`; frame loop; on a touch screen
  the start button plays without the
  pointer lock and the pause button pauses; events to effects (the shot: the flash, its light on the
  world, smoke from the muzzle as drawn; impacts), the foley clock:
  cues of `reload.foley` per reload kind or shell phase, `cycleFoley`
  for the bolt or pump after a shot and `inspect.foley`, anchored on the
  action's marks; an event with `actor` is a soldier's, handed to the
  soldiers view (its shot heard from where it stands, a teammate's
  `hurt.friend` dB quieter; one passing the player's head within
  `audio.whiz.near` whizzes (`nearMiss`); its flash, smoke
  and tracer from its muzzle as drawn, the world lit by it when near
  unless the player's own shot lit it; its steps heard by distance and
  side), and only the player's own hits are marked (every soldier
  killed goes to the kill feed); impacts of a
  soldier's bullet thrown off its way (`from`), sized and heard by the
  distance from the player (within `audio.impact.snap.near` of its head,
  on a hard surface, a snap too, `snapNear`), none drawn on the player itself; a hit on the player (`target` 0) its
  hurt cue (`Sfx.hurt`); while the player is down the gun lowers, the eye
  falls to the ground rolling the way the bullet went and the frame
  greys (`hurt.down`), its `respawn` event puts the gun back; menu, with
  the map (switching builds a new world there, keeping the parts, and
  sets the view's map; the bench is the range's only);
  the mod bench: F near it unlocks the pointer, the camera moves from the
  eye to the stand, the gun on it turns about the screen's axes as it is
  dragged, mouse or finger (any way round, a flick spins on; two fingers
  pinch to zoom), pivoted on its stock build's
  middle so a part swap moves nothing, the view widening (eased) only for
  a longer gun (numbers in `range.bench.view`); the gun there wears
  copies of its materials reflecting `benchEnv`, and the frame eases to
  `graphics.indoor.benchLook` (AO at the gun's scale, so no halo on the
  board behind it; a light vignette); the panel lists the parts
  per slot and the stats against the stock gun. Esc in the pause menu
  tries to lock the pointer; a browser refuses that on Esc after the
  player's own Esc, so the menu closes to a "click or press a key" hint).
- `tests/` Node tests: `node --test tests/sim.test.cjs tests/anim.test.cjs tests/sfx.test.cjs tests/char.test.cjs`
  (the simulation and its soldiers, the player hit, down and up again,
  health back, teammates stopping bullets, bodies not passing through
  each other, the village built and walked, the AI: the soldiers' map
  (free cells, a way through a door, sight against the bullets' ray
  cast), seeing and shooting the player (not through a truck, not
  facing away until it hears a shot), cover judged right, a soldier
  shot in the open hiding where the player cannot see it and fighting
  from there, the village fighting itself (kills on both sides, no
  teammate hit, no one in a wall); a body killed mid-stride keeping its
  feet still and out of the ground; the whiz; the snap and sheet steel;
  the reload choreography against the
  reload marks, the rendered sounds with the foley tables, the indoor
  room, the hit feedback's bands and the steel ring, and the character builder: the mesher, the skeleton, the hands'
  three parts, and the third-person body with three.js imported into
  Node: wrists on the grips, butt at the shoulder, eye on the sight line,
  feet on the ground, kneeling, the fall, the lean's upper body with
  the head in line, running's lean forward and shoulder swing; the
  first-person arms: sleeves clear of the torso, hands turned as their
  table says with the palms on the gun, a shoulder coming forward to a
  far handguard).
- `ref/` local reference clips for animation and sound (git-ignored, not
  shipped); `ref/README.md` has the source video's path, the times found
  in it and what was measured.
- `tools/ref/` the reference workflow's tools (run one without arguments
  for its usage): `video.cjs` finds a gun in the source video by its
  on-screen name label, makes frame sheets and cuts clips (ffmpeg),
  `render.cjs` renders the game's synth sounds and foley tables to WAV
  and lists every take's peak, `sound.py` (numpy, scipy) onsets, echo
  envelopes and band profiles against a reference, `print.cjs` measures
  a clip into a print (rendering and correcting it a few rounds) and
  writes `ui/sfx_prints.js`. The whole procedure
  for a new gun (find it, cut, time the reload, match the sounds, model,
  check) is `docs/reference.md`; follow it.

Console helpers: `App.debug.play()` (play without pointer lock; `?touch=1`
in the address for the touch controls on a desktop),
`App.debug.hold({ ads: true, fire: true })`, `App.debug.hold({ lean: 1 })`, `App.debug.once({ slot: 2 })`,
`App.debug.once({ inspect: true })`,
`App.debug.run(seconds)` (step frames by hand, e.g. in a hidden tab),
`App.debug.freeze()` (stop the frame loop, to step it with `run` and look
at one frame; `freeze(false)` resumes), `App.debug.fx` (the effects; `live`
counts the particles),
`App.debug.vm.placement` (tune a gun's hip/ADS placement live),
`App.debug.vm.arms` (the first-person arms, null until built),
`App.debug.post.targets` (the post-processing targets, to inspect a pass),
`App.debug.map('village')` (another map, as the menu),
`App.debug.openBench()`, `App.debug.fit('optic', 'holo')` (on the gun on
the bench), `App.debug.closeBench()`, `App.debug.bench` (its state),
`App.debug.soldiers` (the soldiers view: `ready`, `units` by id, each
{ rig, anim }, `stats.buildMs`); a village soldier's mind is
`App.debug.world.soldiers[i].ai` (`mode`, `target`, `know`, `cover`);
its input can be set by hand,
`App.debug.world.soldiers[0].brain = () => Object.assign(Soldiers.idle(), { crouch: true, ads: true })`.
In characters.html: `CharViewer.debug` { `chars`, `pose(name)`,
`grip({ curl, thumb, thumbIn, spread })`, `frame('hand')`, `cam` (where the
camera eases to) and `snap()` (go there now, e.g. when the pane is
throttled), `camera` }.

Rendering note: on Windows, Chrome draws through Direct3D (ANGLE), where
resolving a multisampled depth-stencil buffer is very slow; `post.js` turns
that off for the view-model target (only its colour is read).

## Rules

- Tunable numbers live only in `game_config.js` (view-model placement of a
  gun model lives with the model in `render/guns.js`; the soldiers'
  shapes with them in `render/characters.js` and `render/rig/humanoid.js`).
- Code comments and this file in English; UI text and `docs/` in Chinese.
- Ask the user before adding a feature they did not ask for, or changing
  a rule in `docs/design.md`.
