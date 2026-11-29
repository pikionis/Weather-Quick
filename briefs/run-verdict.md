# Brief: best days to run (step 6b)

After the water design. Branch `feat/run-verdict`, from the updated `main`. The design is `docs/design/run-verdict.dc.html`, drawn light; here it takes the dark glass of the water design.

## Goal

A new box under the Now row, "Best days to run", and a View for it in the menu: a score from 0 to 100 for each day, from its best two hours in the time the runner picks, with a band, a window and one sentence.

## Files you own

- `src/lib/runScore.ts` and its tests (new): the score.
- `src/lib/openMeteo.ts` and `src/lib/forecastClient.ts`: `sunrise` and `sunset` in the daily block. Petros approved this change to the shared type.
- `src/lib/fixtures/kos-forecast.json`: the real `sunrise` and `sunset` of its 35 days, nothing else.
- `src/lib/water.ts`: the night colour, which the water design left for this step.
- `src/components/**`, `src/App.tsx`, `src/index.css`

Read only: the rest of `src/lib/**`.

## Rules

- Each hour starts at 100 and loses points for rain chance, rain, wind, gusts, temperature and dew point, as the design's "How we score" table sets out.
- A day's score is its best two hours in a row inside the window: Morning 07–10, Midday 11–15, Evening 16–20, Any time 07–20.
- Good from 75, OK from 50 to 74, Poor under 50, always with an icon and a word. Their green, amber and red are used for nothing else.
- One sentence per day from the same values, for example "No rain, light wind, 14 °C."
- A window that falls before sunrise or after sunset gets the label "Dark".
- Today counts only the hours still ahead.
- Tests on the fixture of 25 November: Thursday 26, Morning = 100 at 07:00–09:00; Monday 30, Morning = 44 with rain likely (68%).
- Never guess an API field: `sunrise` and `sunset` come from a real response first.

## Pull request

- Open a PR from `feat/run-verdict` to `main`. Merge only with Petros's OK.
- Update `NOTES.md` in the same PR: our choice from the brief is the second opinion, and the runner score came on top; decisions and rough edges.

## Done

Works in the browser on fixtures and live, at desktop and phone width; tests pass, lint passes, committed, `NOTES.md` updated, PR open.
