# Brief: water design

Between step 6 and step 6b. Branch `feat/water-design`, from the updated `main`.

Petros chose the look of `docs/design/water-ripples.html` on 2026-11-29: water over the whole page, ripples from the rain and the wind of now and from the pointer, and the boxes as dark glass on top. This step gives the dashboard that look. It adds no feature and removes none.

## Goal

Both dashboards in the water design, with every box, switch, chart and table working as before.

## Files you own

- `src/components/**`, `src/App.tsx`, `src/index.css`
- `src/lib/water.ts` and its tests (new): the water's pure logic.
- `docs/design/water-ripples.html` and a row in `docs/design/README.md`

Read only: the rest of `src/lib/**`. Need a change there? Ask Petros.

## Rules

- No new library: the water is WebGL from the browser.
- The water follows now: the rain of the current reading makes drops, its wind makes chop, its weather sets the colour. Night waits for sunrise and sunset in step 6b.
- The water loads after the page, stops when the tab is hidden, and with reduced motion moves only where it is touched. Without WebGL the page shows a still gradient.
- Text keeps WCAG 2.2 AA contrast on the glass, whatever the water does under it.
- Chart colours change for the dark surface, and pass the `dataviz` validator there.
- Performance: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 (`principal-architect`, quality attributes).

## Pull request

- Open a PR from `feat/water-design` to `main`. Merge only with Petros's OK.
- Update `NOTES.md` in the same PR: the decision, the checks and the rough edges.

## Done

Works in the browser on fixtures and live, at desktop and phone width; tests pass, lint passes, committed, `NOTES.md` updated, PR open.
