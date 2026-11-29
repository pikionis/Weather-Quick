# Brief: the live scene

After step 6b, before step 7. Branch `feat/live-scene`, from the updated `main`.

Petros found the "Live over Kos" picture out of place in the water design (a light, tilted map with grey wedges at its corners) and chose the concept `docs/design/live-scene.html` on 2026-11-29. This step draws the scene that way. It adds no feature and removes none.

## Goal

The same box, the same timeline, Play and Now, the same day strip and layers, with the concept's scene:
- the sea is the page's water, and the ripples stop and reflect at the coast;
- dark land with a lit coastline, seen from above, and the names of the places around;
- wind as swaying lines, rain as short streaks that ring the sea;
- the temperature as a glow around Kos (the town's lights at night);
- the name and the reading on glass.

## Files you own

- `src/components/**`, `src/index.css`
- `src/lib/water.ts`, `src/lib/scene.ts` (new) and their tests: the wall at the coast, the frame on Kos, the glow's colour, the scene's mood.
- `src/lib/days.ts` and its test: each day keeps its sunrise and sunset, for night on the timeline.
- `docs/design/live-scene.html` and a row in `docs/design/README.md`

Read only: the rest of `src/lib/**`.

## Rules

- One water: the background and the scene share the same WebGL code.
- No new request: the scene reads the page's forecast. Place names come from the Open-Meteo Geocoding API.
- The layers keep their jobs: Temperature is the glow, Wind the lines, Rain the streaks.
- Under reduced motion nothing moves by itself. Off screen, the scene stops.
- Text keeps AA contrast; the scene loads without a layout shift.

## Pull request

- Open a PR from `feat/live-scene` to `main`. Petros asked for it to go live, so it is merged once every check passes.
- Update `NOTES.md` in the same PR.

## Done

Works in the browser on fixtures and live, at desktop and phone width; tests pass, lint passes, committed, `NOTES.md` updated, merged and checked live.
