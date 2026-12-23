# Palermo

The Mafia party game for 5-14 players, without a moderator and without closing your eyes. At night the mafia picks a victim, the doctor protects someone, the detective checks someone, and citizens mark a suspect as cover. By day everyone argues and votes someone out. The citizens win when all the mafia is out, the mafia wins when it is at least as many as the rest.

Play: https://surikman.github.io/palermo/

The interface is in English, Slovak and Russian. Every player picks their own language: on their own phone, or next to their name when one phone is shared. The game is a PWA: add it to the home screen (iPhone: Share, then Add to Home Screen).

## Two modes

- **Everyone has a phone.** One player creates a game, the others open the page and enter the 4-letter code or scan the QR code.
- **One phone.** The phone is passed around and shows each player only their own screen. Works offline.

There is no build and no server of our own, only static files. With many phones, the phone that created the game runs the rules, so its page must stay open. The phones talk directly over WebRTC. The public [PeerJS](https://peerjs.com/) broker is used only to set up the connection, plus its TURN relay when a direct link is impossible, so this mode needs internet access.

## Files

| Path | Content |
|---|---|
| `index.html`, `css/styles.css` | Page shell and look |
| `js/i18n.js` | All texts in English, Slovak and Russian |
| `js/engine.js` | Rules: roles, nights, votes, winner, and what each player may see |
| `js/net.js` | Connection between phones |
| `js/sound.js` | Sound, vibration, keeping the screen on |
| `js/art.js` | The town and the role emblems (SVG) |
| `js/app.js` | Screens, saving, both modes |
| `js/vendor/` | PeerJS and qrcode-generator (MIT) |
| `sw.js`, `manifest.webmanifest`, `icons/`, `fonts/` | PWA and the Rubik font (OFL) |

## Tests

```sh
node scripts/test-engine.mjs
```

## Release

Before every deploy that changes files, run:

```sh
scripts/bump-version.sh
```

It raises `VERSION` and updates `index.html` and `sw.js`, so phones download the new files and drop the old cache.

## Shared origin

Other games run on the same origin. Every `localStorage` key and cache name starts with `palermo-`, and the service worker deletes only caches with that prefix.
