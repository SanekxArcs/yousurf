# Privacy practices (Developer Dashboard, Privacy tab)

Tick **Website content** and nothing else.

| Dashboard data type | Tick? | Why |
| --- | --- | --- |
| Website content | **Yes** | The game reads the song's title, artist, cover and video id. Title and artist are saved on the device with the best score; for songs played to the end the game also keeps the cover's address, the score and the date in its History list, which the user can clear. The video id is sent to YouTube Music only when the player likes or dislikes a song. The sound is analysed on the device and never saved. |
| Authentication information | No | Ratings use the page's own signed-in session. YouSurf doesn't read passwords, cookies or tokens. |
| Web history, user activity | No | It runs on one site and records no pages, clicks or keys. The History list holds only songs finished in the game, on the device, and is never sent. |
| Everything else | No | Not requested or read. |

Tick all three certifications: data is not sold, not used for unrelated purposes, not used for creditworthiness.

Privacy policy URL: https://github.com/SanekxArcs/yousurf/blob/main/docs/privacy-policy.md

## Things a reviewer may ask about

- Ratings go through YouTube Music's own page code, which is not a public API. If it changes, ratings stop working and the rest of the game keeps running.
- The "Leave a tip" link opens https://pay.o-d.dev in a new tab when the player clicks it. The address only names the project (`?project=yousurf`). There are no payment forms in the extension and a tip unlocks nothing, so "Financial and payment information" stays off.
- YouSurf is not affiliated with YouTube or Google. The site's name is used only to say where the game works.
