# YouSurf

A chill rhythm runner for YouTube Music. The road is built live from the song you're playing: orbs appear on beats, and you glide between three lanes to catch them.

## Install (dev)

1. Open `chrome://extensions`, turn on **Developer mode**.
2. **Load unpacked** and pick this folder.
3. Open (or reload) https://music.youtube.com, start a song, press the **Surf** button (bottom right) or `Alt+Shift+G`.

## Controls

- `←` `→` or `A` `D`: change lane
- `1` `2` `3`: jump straight to a lane, Guitar Hero style (the colored pads on the catch line)
- `↑` / `W` / `Space`: jump to the upper level (tap = short jump, hold = keep flying); `↓` / `S`: land
- Mouse: left/right picks the lane, moving it above the ship flies
- `[` `]`: sync offset, if orbs feel early or late (saved)
- `P`: pause (the song pauses too; pausing from the player or media keys pauses the game)
- `O` or the ⚙ button: settings
- `Esc`: close settings, then the game

## Gamepad

Any controller with the standard mapping (Xbox, DualShock/DualSense, Switch Pro via Chrome). Press a button once so Chrome exposes it.

- Left stick (analog) or D-pad: lane
- A, RT, D-pad ↑ or stick ↑: jump, hold to fly
- B, D-pad ↓ or stick ↓: land
- LB / RB: audio sync -/+ 10 ms
- Y: pause · Start: settings · Back / View: close
- Rumble on catches, combo milestones and crashes (can be turned off in settings)

## Screens

- **Title screen**: pick Chill or Flow (`←` `→`, D-pad or click), start with `Enter`, A or the button. Shows the song and your best on it.
- **Results**: when a song ends, a card shows the grade (S / A / B / C / D by accuracy), score, accuracy, best combo and "New best!".

## Settings (⚙)

Everything applies instantly and is saved: mode, upper level on/off, glass gates (auto / on / off), note density, speed, lane shuffling, hills (flat / soft / normal / steep), bends (straight / soft / normal / strong), orb colors (by lane / by sound), glass or neon orbs, dive effects, screen shake, horizon equalizer, album art background, hints, mouse control and audio sync.
- **Mode** button: *Chill* (orbs only, nothing can hurt you) or *Flow* (denser notes, steeper hills, more flying, gates you can dodge or jump over)

## The road

- Hills follow the music: louder-than-usual parts (drops) dive downhill, calm parts climb, and rolling hills on top grow with the energy. Diving brings speed lines and a warmer sky.
- Some orbs float on an upper level (a light beam and a ring on the road mark them), Beat Saber style. An arrow at the ship hints when the next orb is on the other level.
- The road bends left and right; the swing grows with the energy, and the sun and sky slide as you turn.
- Orbs are colored per lane by default (left pink, middle cyan, right yellow), or by sound in settings.
- The band-to-lane layout changes every 16 notes.

## How it works

- The page's `<video>` is routed through Web Audio. While the game is open the music you hear is delayed by 3 s, so the analyser sees the song 3 s ahead: that's how notes can travel towards you and land on the beat. When you open the game there's a 3 s countdown (silence) and when you close it the song rewinds 3 s, so nothing is skipped.
- Onsets come from spectral flux in three bands (bass, mids, highs) with an adaptive threshold. Bass goes to the middle lane, mids left, highs right.
- Best score per song is stored in `chrome.storage.local`.

## Known limits

- Only one Web Audio graph can own the player: equalizer / volume booster extensions on the same tab will conflict.
