# RaceGPT Riviera

[Play Riviera](https://pazneria.github.io/racegpt/) · [Driver’s guide](https://pazneria.github.io/racegpt/wiki/)

## Where things live

- The website, Starlite Arcade and the guide all launch /racegpt/. Use the bare URL. The garage owns course selection, ghosts, controls and multiplayer.
- index.html and src/solaro/entry.js load Riviera. src/solaro/routes.js removes retired Classic flags from bookmarks while preserving room invites.
- src/solaro/game.js handles input and play. motion.js defines courses and simulation, records.js owns personal bests, and friends.js handles multiplayer.
- public/solaro contains game artwork and public/wiki is the driver’s guide.
- The old TypeScript simulation, its tests and cabinet preview remain as reference code outside the production entry graph. Do not use them as a second launcher.

## Arcade integration

Starlite loads the same page in a frame named starlite-arcade after the player inserts a coin. The game starts muted in that frame. Sound toggles there apply to that session only. The game signals racegpt:riviera:ready and takes over Escape for pause and menus. From the garage, Escape or the Arcade link sends racegpt:riviera:exit back to the host.

## Development

Run npm ci and npm run dev, then open http://127.0.0.1:5178/. Run npm run test:riviera for the current game, rooms, routes and guide. The full repository checks also exercise the older simulation.

Before publishing, run npm test, npm run typecheck, npm run smoke:sim and npm run build. GitHub Pages deploys dist from main with the /racegpt/ base path.
