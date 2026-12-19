# Pop chain

Tap the falling items to send them flying. Each one pops at the top of its arc,
and anything it hits on the way up gets launched too, for chain bonus points.
Don't let them reach the bottom: you start with 100 hearts.

No build step, no login, no tracking. It's plain HTML, CSS and JavaScript modules,
installable as a PWA and playable offline.

## Controls

| Gesture | What it does |
| --- | --- |
| Tap | Moderate launch, aimed at the nearest falling item in reach |
| Swipe | Small launch for every item the finger crosses; each pops at the top of a short hop and scores |
| Flick | Starts exactly on an item; launches it at the finger's speed and direction |

Launched items pop at the top of their arc or the top of the screen, whichever comes first.

## Scoring

| Pop | Points |
| --- | --- |
| Item you tapped or flicked | 2 |
| Item you swiped | 1 |
| Item knocked up in a chain | 1 + chain depth (depth counts double if the chain began with a flick) |

Example: a flick that knocks up a second item, which knocks up a third, scores 2 + (1 + 2) + (1 + 4) = 10. The same chain from a tap scores 2 + 2 + 3 = 7.

## Files

| File | What it does |
| --- | --- |
| `public/index.html` | The page: canvas plus the menu, pause, settings and game-over screens |
| `public/game.js` | Physics, input, scoring, screens, saving best score and settings |
| `public/sound.js` | Sound effects synthesized with the Web Audio API, plus mute |
| `public/skins.js` | Every theme: item drawings, colours, backgrounds, and the dates "Seasonal" uses |
| `public/app.css` | Layout and menu styling |
| `public/sw.js` | Service worker for offline play. Bump `VERSION` when the file list changes |
| `public/manifest.webmanifest` | App name, icons and colours for installing |
| `public/_headers` | Tells Cloudflare not to cache `sw.js`, so updates roll out |
| `public/gallery.html` | Dev page that draws every item of every skin, for checking artwork |
| `wrangler.jsonc` | Cloudflare Worker config: serve `public/` as static assets |

## Run locally

Any static server works, for example `npx serve public` or
`python3 -m http.server -d public 8000`, then open http://localhost:8000.
Service workers only run on `localhost` or HTTPS.

## Seasonal calendar

"Seasonal" (the default setting) picks the first skin in `SKINS` whose dates match today:

| Dates | Skin |
| --- | --- |
| 2 weeks before Easter to the day after | Easter eggs (wins over Spring) |
| Jan 1 to 31 | Snow day |
| Feb 1 to 15 | Hearts |
| Feb 16 to Mar 9 | Outer space |
| Mar 10 to 17 | Lucky clovers |
| Mar 18 to May 31 | Spring garden |
| Jun 1 to 30 | School's out |
| Jul 1 to 7 | Fireworks |
| Jul 8 to Aug 31 | Beach day |
| Sep 1 to 30 | Autumn leaves |
| Oct 1 to 31 | Spooky night |
| Nov 1 to 30 | Harvest |
| Dec 1 to 31 | Holiday gifts |

Orbs is the fallback and can always be picked in Settings.

## Adding a skin

Add an object to `SKINS` in `public/skins.js`. Each item drawing gets
`(ctx, {x, y, r, rot, color})` and should fit inside a circle of radius `r`,
because physics and tapping always treat items as circles.

## Deploying to popchain.wilminator.com

Cloudflare Workers, built from GitHub: create the Worker from this repo with
Build command empty and Deploy command `npx wrangler deploy`, then add the
custom domain `popchain.wilminator.com` on the Worker's Domains tab.
The Worker name must be `popchain` to match `wrangler.jsonc`.

## Credits

Font: [Fredoka](https://fonts.google.com/specimen/Fredoka), SIL Open Font License 1.1.
