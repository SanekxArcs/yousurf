# Permission justifications

Copy each paragraph into the matching field of the Developer Dashboard (Privacy tab).

## Single purpose

YouSurf is a music game for YouTube Music: it turns the song that is playing into a 3D road that the user plays along to.

## `storage`

Saves the player's game settings (difficulty, keys, ship, world), the best score for each song and the history of finished songs in chrome.storage.local, on the device only, so they are still there next time. Nothing is synced or sent to the developer; there is no backend.

## Host permission: `https://music.youtube.com/*` (content scripts)

The game runs on top of the YouTube Music player and on no other site. It needs the page to add its button and game screen, to analyse the sound of the song that is playing (on the device, never recorded), to read the song's title, artist, cover and video id, and to send a like or dislike to YouTube Music when the player gives one in the game.

## Remote code

**No, I am not using remote code.** All code ships in the package. There is no eval, new Function, remote script or remote module.
