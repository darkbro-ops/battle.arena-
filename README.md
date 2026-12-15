# Battle Arena

A browser-based 3D arena shooter — Phase 1 of a gradual build toward a Free Fire-style game.

Built with [Three.js](https://threejs.org/), no build step required.

## Play

Serve the folder with any static server, e.g.:

```bash
npx serve .
# or
python3 -m http.server 8000
```

Then open `http://localhost:8000` (or `:3000` for `serve`) and click to play.

> A local server is required because the game uses ES modules.

## Controls

| Key | Action |
| --- | --- |
| WASD | Move |
| Mouse | Aim |
| Left click | Shoot |
| R | Reload |
| Shift | Sprint |
| Space | Jump |
| Esc | Pause |

## Roadmap

- [x] **Phase 1 — Core loop:** first-person movement, raycast shooting, chasing bots, waves, HUD
- [x] **Phase 2 — Weapons:** SMG, shotgun, sniper with viewmodels, ADS + sniper scope, recoil, procedural sound; bots shoot back with tracers and line-of-sight; shadows, textures, bigger map
- [ ] **Phase 3 — Map & loot:** bigger map, loot crates, health packs, armor
- [ ] **Phase 4 — Battle royale:** shrinking safe zone, bot-vs-bot fights, placement/rank
- [ ] **Phase 5 — Polish:** character models, animations, sound, minimap, mobile controls
