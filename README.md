# YouSurf

A chill 3D rhythm runner for YouTube Music. The road is built live from the song you're playing: faceted gems appear on the beats, the road climbs, dives and bends with the music, and it all runs through a low-poly 3D world with arches, light beams and flashes that pulse with the song.

Built with [WXT](https://wxt.dev), TypeScript and [three.js](https://threejs.org).

## Install

```sh
npm install
npm run build
```

Then in `chrome://extensions` turn on **Developer mode**, **Load unpacked** and pick `.output/chrome-mv3`. Open (or reload) https://music.youtube.com, start a song and press the **YouSurf** button (bottom right), the toolbar icon or `Alt+Shift+G`.

`npm run dev` starts WXT in watch mode with its own browser profile; `npm run zip` makes a store-ready zip.

## Controls

- `←` `→` or `A` `D`: change lane; `1` `2` `3`: jump straight to a lane, Guitar Hero style (the colored pads under the ship)
- `↑` / `W` / `Space`: jump to the upper level (tap = short jump, hold = keep flying); `↓` / `S`: land. With the upper level turned off there is no jumping: the ship stays on the road.
- `P`: pause menu (the song pauses too; pausing from the player or media keys pauses the game). `↑` `↓` and `Enter` pick Resume, Settings, Full screen, Back to menu or Close; the row with Previous / Restart / Next (`←` `→` to pick) changes the song or starts it again without leaving the game
- Mouse: left/right picks the lane, above the ship flies
- `[` `]`: sync offset, if gems feel early or late (saved)
- `O`: settings, `F`: full screen, `Esc`: close settings, resume from pause, or close the game
- On the title menu: `↑` `↓` pick a row (start, difficulty, world, ship, paint, lights, buttons), `←` `→` change it, `Enter` starts
- The corner buttons (pause, settings, full screen, close) hide while you play and come back when the mouse moves

### Gamepad

Any controller with the standard mapping (Xbox, DualShock/DualSense, Switch Pro via Chrome). Press a button once so Chrome exposes it. If a racing wheel or a flight stick is plugged in too, the game ignores it and listens to the real controller; with several controllers it follows the one whose buttons you press.

- Left stick (analog) or D-pad: lane
- A, RT, D-pad ↑ or stick ↑: jump, hold to fly · B, D-pad ↓ or stick ↓: land
- Y: pause · LB / RB: audio sync · Start: settings · Back / View: close
- In menus: D-pad or stick to choose, A to select, B to go back
- Rumble on catches, combo milestones and crashes (can be turned off)

## What you see

- **Title menu**: a glass console standing in the scene next to your ship. Pick Easy, Medium or Hard, a world, and build the ship: three hulls (Dart, Manta, Needle), six paints and the color of its lights (a fixed one, or the color of the last gem). The camera comes round the ship so you see the changes at once. Settings, Full screen and Close are in the console too.
- **Worlds**, all solid low-poly 3D lit by the sun, planet or moon in the sky: Sunset (red mesas and rock spires), Cosmos (an asteroid field by a ringed planet), Night city (towers whose windows light up with the song) and Aurora (a fjord of snow peaks and ice shards under northern lights). Each has its own lane colors, sky, landscape, road pattern and arch shape. Auto gives every song its own world.
- **The road** follows the music: louder-than-usual parts dive, calm parts climb, rolling hills and left/right bends grow with the energy. The sun and sky swing as you turn.
- **Gems**: faceted 3D crystals with an orbiting ring, a different cut per lane color (or by sound). Floating gems on the upper level come in short runs with a rest on the road in between; each stands on a stem with a ring on the road. Catching one shatters it into shards and sparks.
- **HUD in the world**, nothing in the corners: two plates fly beside the ship (score and your best on the left; multiplier, combo and accuracy on the right), and the ten light bars on the wings fill towards the next multiplier.
- **Portals**: every new song arrives as a ring on the road carrying its cover, title and artist. Fly through it and the score of the last song is saved, the new one starts from zero and, with the world on Auto, you come out in another world.
- **Difficulty**: Easy keeps few gems in long calm lines and moves one lane at a time; Medium has more gems and shorter lines; Hard is dense, jumps between lanes and adds barriers. On Easy and Medium a lane change never comes together with a level change, and far lanes are reached through the middle one.
- **Barriers** (Hard): solid blocks to dodge or jump over.
- **Light show**: massive arches you fly through, painted in the color of the last beat, and light beams on both sides, flashing with bass, mids and highs; an equalizer on the horizon.
- **Results** when you pass the portal to the next song: grade S / A / B / C / D by accuracy, score, best combo and "New best!".

## Settings (`O`)

Everything applies instantly and is saved. Four tabs:

- **Game**: difficulty, upper level, barriers, note density, speed, lane shuffling
- **World**: world, hills, bends, arches over the road, light show (off / calm / full), horizon equalizer
- **Visuals**: gem colors (by lane / by sound), dive effects, screen shake, hints, graphics quality (low turns off the glow pass)
- **Controls**: mouse control, gamepad rumble, audio sync, and the full list of keys and gamepad buttons

## How it works

- The page's `<video>` is routed through Web Audio. While the game is open the music you hear is delayed by 3 s, so the analyser sees the song 3 s ahead: that's how notes can travel towards you and land on the beat. Opening the game starts a 3 s countdown (silence); closing it rewinds the song 3 s, so nothing is skipped. Pausing freezes the audio graph, so the delayed seconds wait for you.
- Onsets come from spectral flux in three bands (bass, mids, highs) with an adaptive threshold.
- The road is a 3D curve sampled from loudness, re-meshed every frame around a floating origin so long sessions keep their precision.
- Best score per song is stored in `chrome.storage.local`.

## Project layout

- `entrypoints/`: WXT entrypoints (background, the game content script and a small page-world bridge for gamepads)
- `src/audio/engine.ts`: audio capture, delay line, onset detection
- `src/game/`: rules and state (`state.ts`), the road profile (`track.ts`), tuning and options (`config.ts`)
- `src/render/`: the three.js world. `world.ts` owns the camera, ship and post-processing; `themes.ts` describes the worlds; `sky.ts`, `road.ts`, `scenery.ts`, `notes.ts`, `fx.ts`, `hud.ts` (score plates) and `portal.ts` (song change) are the parts of the scene; `space.ts` places things on the road; `assets.ts` has procedural geometry, the ship hulls, paints and lights
- `src/ui/`: overlay, menus, settings, input (`overlay.ts`), styles (`styles.ts`) and the gamepad bridge protocol (`padbridge.ts`)
- `dev/`: a one-file bundle for injecting into an open YouTube Music tab while developing (`npm run dev:serve`)

## Known limits

- Only one Web Audio graph can own the player: equalizer / volume booster extensions on the same tab will conflict.
- Very large windows are rendered a little below native resolution to keep the frame rate up.
