# YouSurf

A chill 3D rhythm runner for YouTube Music. Open it over the song you are listening to and the road is built live from the music: gems land on the beats, the road climbs, dives and bends with the energy, and every song carries you through a portal into its own low-poly world.

![Flying through a tunnel in the Aurora world](docs/screenshots/visualizer.jpg)

Built with [WXT](https://wxt.dev), TypeScript and [three.js](https://threejs.org). Runs as a Chrome extension (Manifest V3) on music.youtube.com.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/title-menu.jpg" alt="Title menu with ship customization"></td>
    <td width="50%"><img src="docs/screenshots/portal.jpg" alt="Portal with the next song's cover"></td>
  </tr>
  <tr>
    <td><b>Title menu.</b> Pick difficulty and world, build your ship, or press Watch and let it fly itself. The camera follows the menu: far back for the worlds, close up for the ship.</td>
    <td><b>Portals.</b> Every new song arrives as a ring on the road with its cover, title and artist. Fly through it into the next world.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/night-city.jpg" alt="Night city world"></td>
    <td><img src="docs/screenshots/pause.jpg" alt="Pause menu in the Golden mesas world"></td>
  </tr>
  <tr>
    <td><b>Worlds.</b> Night city: towers whose windows light up with the song, wet streets with traffic far below.</td>
    <td><b>Pause.</b> Resume, settings, or skip to the previous / next song and restart this one without leaving the game.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/clouds.jpg" alt="Above the clouds world"></td>
    <td><img src="docs/screenshots/cosmos.jpg" alt="Cosmos world"></td>
  </tr>
  <tr>
    <td><b>Above the clouds.</b> A bright morning over a sea of clouds.</td>
    <td><b>Cosmos.</b> An asteroid field by a ringed planet.</td>
  </tr>
</table>

![The eight ships](docs/screenshots/ships.jpg)

Eight ships, each with a part that moves with the music: Dart, Manta, Needle, Talon, Biplane, Paper, Halo and Vinyl. And four cars: Rotor, Formula, Muscle and Wedge.

![Score and multiplier flying beside the ship](docs/screenshots/hud.jpg)

No corner HUD: score and multiplier fly beside the ship, a ring around the multiplier shows how close the next one is, and the light bars on the wings fill towards the next multiplier.

![X, Y and B inside the pads](docs/screenshots/frets.jpg)

Guitar Hero style frets: the button that picks each lane sits inside its pad.

## Install

```sh
npm install
npm run build
```

Then in `chrome://extensions` turn on **Developer mode**, **Load unpacked** and pick `.output/chrome-mv3`. Open (or reload) https://music.youtube.com, start a song and press the **YouSurf** button (bottom right), the toolbar icon or `Alt+Shift+G`.

`npm run dev` starts WXT in watch mode with its own browser profile; `npm run zip` makes a store-ready zip. After a rebuild, reload the extension in `chrome://extensions` and then the YouTube Music tab.

## Features

- **Three lanes, two levels.** Move between lanes or jump straight to one with `1` `2` `3`, Guitar Hero style. Floating gems sit on an upper level: tap to hop, hold to fly.
- **The road follows the music.** Louder-than-usual parts dive, calm parts climb, hills and bends grow with the energy. The sun and sky swing as you turn.
- **Road events** that follow the song:
  - **Glide**: when the music goes quiet, the road ramps up and ends, and the ship flies an arc by itself over a line of gems. It lands when the music comes back, with a burst of sparks.
  - **Rush**: about once a song, a loud drop makes the road pick up speed and ease off again, with light streaks and a wider view. Gems come less often, so each one stays reachable.
  - **Tunnel**: a steady groove runs through a tunnel of rings lit by the bass.
  - **Corkscrew**: rarely, on a build-up, the road twists a full turn to the left or right and the world rolls over.

  The game hears the song 3 s ahead, so the road knows where a quiet part ends before you get there. Road events can be turned off in the World settings.
- **Rate songs at the portal.** When a song ends the road clears and the portal splits in three: fly through the left side to like the song that just played, the right side to dislike it, or stay in the middle to do nothing. The rating is saved to your YouTube Music account. Can be turned off in the Game settings.
- **Gems**: faceted 3D crystals with an orbiting ring, a different cut per lane. Catching one shatters it into shards and sparks.
- **Worlds**, solid low-poly and lit by a sun, planet or moon: Golden mesas (red rock and long shadows), Above the clouds (a bright morning over a sea of clouds), Cosmos (an asteroid field by a ringed planet), Night city and Aurora (snow peaks and ice shards under northern lights). Each has its own lane colors, sky, landscape, road pattern and arch shape. Auto gives every song its own world.
- **Difficulty**: Easy keeps few gems in long calm lines and moves one lane at a time; Medium has more gems and shorter lines; Hard is dense, keeps you changing lanes and adds barriers to dodge or jump over; Insane turns every sound the game hears into a gem, faster than all the others.
- **Visualizer** (Watch in the title menu, `V`, or X on a gamepad): the ship flies itself on Hard, at full speed, with nearly every onset turned into a gem. It takes every gem, rises for the floating ones and hops over barriers. Good as a screensaver for your playlist. Its scores are not saved as bests, and your own settings come back when you return to the menu.
- **Your ship**: eight ships and four cars, seven two-tone paints and the color of its lights (fixed, or the color of the last gem). Each hull has a part that moves with the music:
  - **Dart**: a jet that folds its wings back in a rush.
  - **Manta**: a ray that flaps to the bass and drags a glowing tail.
  - **Needle**: a long racer whose engine opens on every kick.
  - **Talon**: four claws that spread as the multiplier grows.
  - **Biplane**: the propeller follows the volume, the pilot's scarf takes the color of your lights.
  - **Paper**: a paper plane folded from sheet music.
  - **Halo**: a pod inside a gyroscope that spins up with the volume.
  - **Vinyl**: a flying turntable with the cover of the song as its label.

  - **Rotor**, **Formula**, **Muscle** and **Wedge**: cars. The wheels turn, steer into lane changes and fold flat in the air; the Formula's rear wing opens in a rush, the Muscle's blower gulps on every kick, and the Wedge's headlights pop up with the multiplier.
  The camera circles the ship in the menu so you see each change.
- **Light show**: gates you fly through with lights in the color of the last beat, light beams flashing with bass, mids and highs, and an equalizer along both edges of the road. The picture gets richer as the multiplier grows, and loses its color for a moment when a long combo breaks.
- **Results** when you pass the portal to the next song: grade S / A / B / C / D by accuracy, score, best combo and "New best!". Best score per song is saved.
- **Play styles mix freely**: step with the arrows or jump straight to a lane with 1 2 3, Guitar Hero style, and switch any time mid-song. On a gamepad X, Y and B are the frets for lanes 1, 2 and 3 while the stick and D-pad steer too. Each pad on the road shows its key or button (the shapes on a PlayStation controller, the letters on a Switch Pro). Every key can be changed.
- **Jump: Hold or Toggle**. Hold: tap to hop, hold to fly. Toggle: press once to go up and stay there, press again to land.
- **Stick: hold for lanes** (default): hold the stick left for lane 1, right for lane 3, let go and the ship returns to the middle. Analog mode instead follows the stick freely. A sensitivity slider (1 to 10) sets how far you have to push.
- **Gamepad** support with rumble.

## Controls

| Action | Keyboard / mouse | Gamepad |
| --- | --- | --- |
| Change lane | `←` `→` or `A` `D` | Hold the left stick left / right (let go: middle), or D-pad |
| Jump to a lane | `1` `2` `3` | X, Y, B |
| Steer with the mouse (can be turned off) | pointer left/right of the ship, above it to fly | |
| Jump (tap), fly (hold) | `Space` or `↑` | A, D-pad ↑ or left stick ↑ |
| Land | `↓` or `S` | D-pad ↓ or left stick ↓ (or let go of A) |
| Pause menu | `P` | Menu (Start) |
| Settings | `O` | View (Back): pauses and opens them, again to go back to the game |
| Previous / next song | in the pause menu | LT / RT |
| Look around the ship | | Right stick (let go: look ahead) |
| Full screen | `F` | |
| Audio sync, if gems feel early or late | `[` `]` | LB / RB |
| Close settings, resume | `Esc` | B |
| Close the game | `Esc` while playing or on the title menu | B on the title menu, or from the pause menu |
| Visualizer (title menu) | `V` | X |

The keys themselves (two per action), mouse control, the jump style and the stick (hold for lanes or analog, and its sensitivity) are in Settings → Controls. The keys in the table are the defaults; `[` `]`, `O`, `F`, `Esc` and `Enter` stay fixed. With **Jump: Toggle** a press goes up and stays there, the next press lands.

In menus `↑` `↓` (or the D-pad / stick) choose a row, `←` `→` change it, `Enter` (or A) selects. With the upper level turned off there is no jumping: the ship stays on the road. The corner buttons (pause, settings, full screen, close) hide while you play and come back when the mouse moves.

Any controller with the standard mapping works (Xbox, DualShock/DualSense, Switch Pro via Chrome). Press a button once so Chrome exposes it. A racing wheel or flight stick plugged in at the same time is ignored; with several controllers the game follows the one whose buttons you press.

### Touch (Android app)

Two ways to steer, in Settings under Controls:

- **Tap the lanes** (default): the lower part of the screen is two rows of three fields. The lower row takes a lane on the road, the upper row takes the same lane in the air, so a jump and a turn are one tap. Hold to keep flying. Sliding the finger between the fields works too.
- **Hold and drag**: the ship follows your finger. Raise it to fly, lower it to land, or tap with a second finger to jump.

Faint marks show where to touch and can be turned off. The song and the time left are at the top. The phone has its own menu: swipe the picture to change the ship. Gamepads work as on the desktop, and so do the player buttons in the notification, on the lock screen and on headphones.

## Apps for Android and desktop

The same game also runs without the extension: a small app opens YouTube Music and adds the game to its page.

| Command | Result in `.output/` |
| --- | --- |
| `npm run app:android` | `yousurf-<version>.apk` (needs Android Studio) |
| `npm run app:desktop` | Windows: `desktop/YouSurf-<version>-setup.exe` and `-portable.exe`. On Linux an AppImage, on macOS a dmg |

The page is YouTube Music itself, so songs, ads and the account work as in a browser. Google may refuse to sign in inside an app; the game works without an account too. The apps are unofficial and not in any store.

## Settings (`O`)

Everything applies instantly and is saved. The sheet works from a gamepad too: LB / RB switch tabs, the D-pad or stick chooses a row and changes it (hold to keep going), A toggles, B closes. On the keyboard: arrows, `Enter` and `Esc`. Six tabs:

- **Game**: difficulty, upper level, barriers, note density, speed, lane shuffling
- **World**: world, hills, bends, road events, gates over the road, light show (off / calm / full), equalizer along the road
- **Visuals**: gem colors (by lane / by sound), dive effects, screen shake, hints, graphics quality (low turns off the glow pass)
- **Controls**: mouse control (on a phone: how to touch and the touch marks), jump (Hold / Toggle), stick (Hold for lanes / Analog) and its sensitivity, gamepad rumble, audio sync, changeable keys, and the list of gamepad buttons
- **History**: the songs you played from start to end (at most 10 seconds missing), newest first, with score, accuracy, grade and date. Skipped songs and Watch don't count; the latest 500 are kept
- **About**: version, author, links

## How it works

- The page's `<video>` is routed through Web Audio. While the game is open the music you hear is delayed by 3 s, so the analyser hears the song 3 s ahead: that is how gems can travel towards you and land on the beat. Opening the game starts a 3 s countdown; closing it rewinds the song 3 s, so nothing is skipped. Pausing freezes the audio graph, so the delayed seconds wait for you.
- Onsets come from spectral flux in three bands (bass, mids, highs) with an adaptive threshold.
- The road is a 3D curve sampled from loudness, re-meshed every frame around a floating origin so long sessions keep their precision.
- Road events are decided at the front of the road, 3 s before you hear them: a quiet stretch starts a glide, and when the music comes back the last moments of the flight (still ahead of the ship) are bent into a landing.
- Each road sample also carries the glide height, the corkscrew roll, the rush and the tunnel level, so the ship, the gems and the camera follow them without knowing about events.
- A new song opens a portal at the moment its audio enters the delay line, so you fly through it exactly when you start hearing the song.
- Best scores and the history are stored in `chrome.storage.local`.

## Project layout

- `entrypoints/`: WXT entrypoints (background, the game content script and a small page-world bridge for gamepads)
- `src/audio/engine.ts`: audio capture, delay line, onset detection
- `src/game/`: rules, state and the visualizer autopilot (`state.ts`), the road profile (`track.ts`), what counts as a finished song (`listen.ts`), tuning and options (`config.ts`)
- `src/render/`: the three.js world. `world.ts` owns the camera, ship and post-processing; `themes.ts` describes the worlds; `air.ts` is the sky color that everything fades into and reflects; `gates.ts` builds the gates and rocks; `ships.ts` builds the ships and `cars.ts` the cars; `sky.ts`, `road.ts`, `scenery.ts`, `notes.ts`, `fx.ts`, `hud.ts` (score plates) and `portal.ts` (song change) and `events.ts` (tunnel rings, rush streaks) are the parts of the scene; `space.ts` places things on the road; `assets.ts` has procedural geometry, the ship hulls, paints and lights
- `src/ui/`: overlay, menus, settings, input (`overlay.ts`), styles (`styles.ts`) and the gamepad bridge protocol (`padbridge.ts`)
- `dev/`: a one-file bundle for injecting into an open YouTube Music tab while developing (`npm run dev:serve`), and a page with a made-up song for working on the game without YouTube Music (`npm run dev:demo`)
- `docs/screenshots/`: the pictures in this README

## Known limits

- Only one Web Audio graph can own the player: equalizer or volume booster extensions on the same tab will conflict.
- Very large windows are rendered a little below native resolution to keep the frame rate up.
- Works on music.youtube.com only.
- During ads (without Premium) the road goes on without gems. The portal to the next song opens when the ad ends.

## About the author

Made by Oleksandr Dzisiak ([SanekxArcs](https://github.com/SanekxArcs)), a front-end developer from Ukraine who builds small tools for the browser. If you like the game, you can [support the author](https://tunerfest.app/support).

More extensions: [Fix Errors AI](https://chromewebstore.google.com/detail/fix-errors-ai/ajciieiekaghgpjemofeemhfmiihgbao), [Gemini Bookmark Manager](https://chromewebstore.google.com/detail/gemini-bookmark-manager/bncacagpbpilhncmlmlfihkpkcnpilff).

## License

[MIT](LICENSE). Third-party licenses are in [public/licenses.txt](public/licenses.txt). See also the [privacy policy](docs/privacy-policy.md).
