# Chapter 1 map v2 — Sector Zero (easy layout)

Replaces the v1 layout (4 corner gates, 2 doors into a centre core), which was too hard for the opening chapter.
Chapter 2 keeps the v1 layout (4 corners + 2 doors) as the harder step.

Grid: 96×54 tiles, 40 px tiles (3840×2160). Coordinates below are in tile units (continuous; `.5` = tile centre).

## Flow

4 gates on the WEST edge (one per player; solo opens P1 only)
→ each pair merges into a 2-tile-wide boulevard (north / south)
→ both boulevards merge into ONE 2-tile-wide core axis
→ single door on the west face of the Reactor Core on the EAST side.

Every creep passes the core axis, so the whole team can stack towers on one shared kill zone.

## Lanes

```js
const P1 = [[0,2.5],[28.5,2.5],[28.5,7.5],[4.5,7.5],[4.5,11.5],[32.5,11.5],[32.5,13.5],[36,13.5]];
const P2 = P1.map(([x, y]) => [x, 27 - y]);  // gate y = 24.5
const P3 = P1.map(([x, y]) => [x, 27 + y]);  // gate y = 29.5
const P4 = P1.map(([x, y]) => [x, 54 - y]);  // gate y = 51.5
const boulevardN = [[36,13.5],[44,13.5],[44,6],[54,6],[54,20],[62,20],[62,27]];  // P1 + P2
const boulevardS = boulevardN.map(([x, y]) => [x, 54 - y]);                       // P3 + P4
const coreAxis = [[62,27],[70,27],[70,19],[78,19],[78,35],[84,35],[84,27],[86,27]];
// Core: cols 86–89, rows 25–28 (centre 88,27). Door: west face, rows 26–27.
```

| Segment | Width | Length (tiles) | Share |
|---|---|---|---|
| Private lane | 1 | 95 | 46% |
| Boulevard | 2 | 54.5 | 27% |
| Core axis | 2 | 56 | 27% |
| **Total per creep** | | **205.5** | |

Build pads: free tiles within 2 tiles of any lane. Zones: P1 rows 0–13, P2 rows 13–27, P3 rows 27–40, P4 rows 40–54 (west of col 37); everything east of col 37 is shared.

## Art

- Vector map (exact grid): Figma page `01 · Style Tile & Maps`, component `Ch1 Sector Zero/Map 96×54 · v2 (1 cửa)`.
- Painted concept: `art/ch1-sector-zero-v2-painted.png` (v1 kept as `art/ch1-sector-zero-painted.png` for reference).
- Painted sprite direction: `art/towers-painted.png` (rows Kinetic/Plasma/Chemical/EMP, columns T1/T2/T3/T4A/T4B), `art/creeps-painted.png`, `art/bosses-painted.png`.

Not yet in game code: `games/bastion-protocol/assembly/map.ts` still uses the 32×18 map. Porting needs a camera, a minimap, 3-stage lane merging and a balance re-run.
