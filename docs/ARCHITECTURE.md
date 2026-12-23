# Architecture

LOWPASS is a Three.js game (WebGL2, ES modules, Vite) that also ships as an Electron desktop app.
No binary assets: every model, texture and sound is generated in code.

## Conventions

- Metres, seconds, radians. Y is up, the water is y = 0. The jet flies towards **-Z**; distance is `d = -z`.
- Jet models point their nose to -Z, wingspan about 9 to 11 m, centred on the origin.
- Cruise speed is 85 m/s at the start and about 150 late, boost goes up to about 220. The river is
  34 to 105 m wide on each side of the centre line (`canyon.halfWidth(d)`), the rim is about 120 m high.
- The world's shape is `src/world/canyon.js`. Rendering, collisions and placement all read it.
- World-shaping randomness comes from `src/core/rng.js` with the run's seed. `Math.random` only for pure visuals.
- `z` grows without limit (100+ km). Keep geometry in chunk-local coordinates, and wrap any
  world position used in a shader pattern, so float32 precision never shows.
- No allocations in per-frame code (reuse vectors). Dispose of everything that is recycled.
  Creating a chunk must not cost more than about 4 ms in one frame: spread the work.
- Budget: 60 fps at 1080p on an integrated GPU with "low" quality, on a mid GPU with "high".
  Under 350 draw calls and 900k triangles on high.

## Modules

`game` below is the `Game` object in `src/core/Game.js`. `quality` is `'low' | 'medium' | 'high'`.

### world/World.js
```js
new World({ scene, renderer, canyon, quality })
world.update(dt, { position, d, time, camera })   // stream chunks, move sky/water/sun with the jet
world.prime(d)           // build everything visible around d right now (loading, restart)
world.reset(canyon)      // new seed
world.setQuality(q)
world.biomeAt(d)         // -> { id, name:{en,es}, palette… } see biomes.js; `rock`, `rockDark`, `ground`, `fog` are THREE.Color
world.currentBiome       // blended palette at the camera; obstacles tint themselves from it
world.sunDirection       // THREE.Vector3, normalised, towards the sun
world.sun                // DirectionalLight (shadows follow the jet)
world.exposure           // tone-mapping exposure wanted by the biome
world.dispose()
```
### obstacles/Obstacles.js
```js
new Obstacles({ scene, canyon, world, quality })
obstacles.configure({ rocks, structures, gates, pickups, startAt })  // density multipliers per mode; 0 disables
obstacles.reset(canyon)
obstacles.update(dt, { position, velocity, d, time, difficulty })
obstacles.collide(points, radius) // points: Vector3[] around the jet, world space.
  // -> { hit: null | {type,id,point:Vector3,normal:Vector3}, near: [{type,id,dist}] } near = surfaces closer than 14 m. Reused object.
obstacles.events         // array filled in update(), emptied by the Game each frame:
  // {type:'pass', kind:'bridge'|'arch'|'tunnel'|..., id, clearance, position}   flew through or under something
  // {type:'gate', index, id, perfect:boolean, position} | {type:'gateMissed', index, id}
  // {type:'pickup', kind:'energy'|'repair'|'coin', position}
  // {type:'rockfall', position, strength}  a rock hits water or ground (sound, shake) | {type:'rockWarning', position}
obstacles.clearAround(d, radius)  // remove dangers near d (respawn)
obstacles.setQuality(q); obstacles.dispose()
```
### jets/jets.js
```js
export const JETS = [{ id, name, tagline:{en,es}, unlock:{type:'free'|'score'|'distance'|'coins', value}, stats:{speed,agility,boost,hull}, liveries:[{id,name,primary,secondary,accent}] }]
export function createJet(id, liveryId, { quality }) // -> THREE.Group with
  // group.userData = { nozzles:[Vector3…], wingtips:[Vector3,Vector3], length, span, hitPoints:[Vector3…],
  //                    setThrottle(0..1.5), setControls(roll,pitch,yaw), update(dt), dispose() }
```
stats are 1 to 5; the Game turns them into physics.
### fx/FX.js
```js
new FX({ scene, camera, renderer, quality })
fx.setJet(jetGroup)
fx.update(dt, { jet, position, velocity, speed, speedRatio, boost:boolean, altitude, surfaceY, overWater, turn, time, world })
fx.explode(position, velocity); fx.sparks(position, normal); fx.splash(position, strength); fx.dust(position, strength)
fx.pickup(position, kind); fx.nearMiss(position, strength); fx.shake(amount); fx.flash(colorHex, amount)
fx.render(scene, camera, dt)   // post-processing and final draw
fx.resize(w, h, dpr); fx.setQuality(q); fx.reset()
fx.shakeOffset           // Vector3 + roll, applied by the camera rig
```
### ui/UI.js (DOM overlay on #ui), ui/i18n.js, core/Save.js
```js
new UI({ root, save, jets: JETS, modes: MODES })
ui.on(event, fn)         // 'play'{mode}, 'resume', 'restart', 'menu', 'pause', 'select-jet'{jet,livery}, 'setting'{key,value}, 'ui-sound'{kind}
ui.show(screen, data)    // 'loading' 'menu' 'hangar' 'modes' 'settings' 'help' 'hud' 'pause' 'gameover'(data = run result) 
ui.updateHud(state)      // every frame, see Game.hudState(); must be cheap (touch the DOM only when a value changes)
ui.popup(text, kind, points)   // 'near' 'bridge' 'gate' 'combo' 'biome' 'warning' 'record'
ui.navigate(action)      // 'up' 'down' 'left' 'right' 'confirm' 'back' from the gamepad
save.data / save.set(key, value) / save.recordRun(result) -> { newRecords, unlocked:[jetId] }
```
### audio/Audio.js
```js
new GameAudio(save); audio.unlock()  // first user gesture
audio.update(dt, { speedRatio, throttle, boost, altitude, proximity, inGame, paused, intensity })
audio.play(name, { volume, pitch, pan }) // near bridge gate perfect gateMissed pickup coin repair hit explode splash rockWarning rockfall radar missile combo record boostStart roll uiMove uiSelect uiBack countdown go
audio.music(track)       // 'menu' | 'game' | 'zen' | null
audio.setVolumes({ master, music, sfx })
```
