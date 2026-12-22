# Store images

Made from the demo page with a made-up song: no real songs, covers or YouTube interface.

| Dashboard field | File | Size |
| --- | --- | --- |
| Store icon | `assets/store-icon-128.png` | 128×128, 96×96 artwork + 16 px transparent padding |
| Screenshot 1 | `assets/en/screenshot-01-surf-the-song.png` | 1280×800 |
| Screenshot 2 | `assets/en/screenshot-02-calm-to-insane.png` | 1280×800 |
| Screenshot 3 | `assets/en/screenshot-03-rate-at-the-portal.png` | 1280×800 |
| Screenshot 4 | `assets/en/screenshot-04-worlds-and-ships.png` | 1280×800 |
| Screenshot 5 | `assets/en/screenshot-05-your-controls.png` | 1280×800 |
| Small promo tile | `assets/en/promo-small-440x280.png` | 440×280 |
| Marquee promo tile | `assets/en/promo-marquee-1400x560.png` | 1400×560 |

## Regenerate

```sh
npx playwright-core install chromium    # once, or set CHROME_PATH
npm run store:assets                    # captures the game and composes the images, about 2 minutes
npm run store:assets -- --compose       # new text or layout on the last capture
```

The text of the images and the frames they use are in `dev/store.mjs`.
