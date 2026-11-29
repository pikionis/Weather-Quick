import { useState } from 'react'
import { weekdayLabel } from '../lib/days'
import type { ForecastResponse } from '../lib/openMeteo'
import { toHours } from '../lib/hours'
import { runDays, runSummary, WINDOWS, type Band, type RunWindow } from '../lib/runScore'
import { Section } from './Section'

const BAND_WORD: Record<Band, string> = { good: 'Good', ok: 'OK', poor: 'Poor' }

/** A number keeps its unit on the same line: "14 °C", "28 km/h". */
const nbsp = (text: string) => text.replace(/ (°C|km\/h)/g, '\u00a0$1')

/** The band's icon: a tick, a dash or a cross, so the band never rests on colour alone. */
function BandIcon({ band, size = 12 }: { band: Band; size?: number }) {
  const path = band === 'good' ? 'M5 12.5l4.5 4.5L19 7.5' : band === 'ok' ? 'M6 12h12' : 'M7 7l10 10M17 7L7 17'
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="stroke-icon band-icon">
      <path d={path} />
    </svg>
  )
}

/** "Best days to run" (docs/design/run-verdict.dc.html): each day's best two hours in the time the runner picks. */
export function RunVerdict({ latest }: { latest: ForecastResponse }) {
  const [when, setWhen] = useState<RunWindow>('any')
  const now = latest.current.time
  const today = now.slice(0, 10)
  const days = runDays(toHours(latest.hourly), latest.daily, when, now)
  const summary = runSummary(days)

  return (
    <Section
      id="run"
      title="Best days to run"
      subtitle="A score from 0 to 100 for each day: rain, wind, heat and humidity in its best two hours."
      actions={
        <div className="run-ctrl">
          <p id="run-when">When do you run?</p>
          <div role="group" aria-labelledby="run-when" className="segs">
            {(Object.keys(WINDOWS) as RunWindow[]).map((w) => (
              <button key={w} type="button" className="seg" aria-pressed={when === w} onClick={() => setWhen(w)}>
                {WINDOWS[w].label}
              </button>
            ))}
          </div>
        </div>
      }
    >
      <div className={summary.anyGood ? 'run-verdict good' : 'run-verdict ok'} aria-live="polite">
        <BandIcon band={summary.anyGood ? 'good' : 'ok'} size={28} />
        <div>
          <p className="run-head">{summary.head}</p>
          {summary.sub && <p className="run-sub">{nbsp(summary.sub)}</p>}
        </div>
      </div>
      {summary.avoid && <p className="run-avoid">{nbsp(summary.avoid)}</p>}

      <ul className="run-days" aria-label="Score per day">
        {days.map((d) => (
          <li key={d.date} className="run-day">
            <div className="run-top">
              <p>{d.date === today ? 'Today' : weekdayLabel(d.date)}</p>
              <span className={`band band-${d.band}`}>
                <BandIcon band={d.band} />
                {BAND_WORD[d.band]}
              </span>
            </div>
            <p className="run-score">
              {d.score}
              <span> / 100</span>
            </p>
            <div className="run-bar" aria-hidden="true">
              <i className={`bar-${d.band}`} style={{ width: `${d.score}%` }} />
            </div>
            <p className="run-when">
              Best <strong>{d.start}–{d.end}</strong>
              {d.dark && (
                <span className="dark-tag" title="An hour of this run is mostly before sunrise or after sunset">
                  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" className="stroke-icon">
                    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
                  </svg>
                  Dark
                </span>
              )}
            </p>
            <div className="chips">
              {d.chips.map((c) => (
                <span key={c} className="chip">
                  {c}
                </span>
              ))}
            </div>
            <p className="run-sentence">{nbsp(d.sentence)}</p>
          </li>
        ))}
      </ul>

      <details className="how">
        <summary>How we score</summary>
        <div className="how-body">
          <div className="how-text">
            <p>For someone who runs 30 to 90 minutes outdoors in Kos.</p>
            <p>
              Each hour starts at 100 and loses points for rain, wind, heat and humidity. The day&apos;s score is its best two
              hours in the time you chose.
            </p>
            <p>Good is 75 and up, OK 50 to 74, Poor under 50.</p>
            <p>Dark: an hour of the run is mostly before sunrise or after sunset.</p>
          </div>
          <div className="table-wrap how-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">What</th>
                  <th scope="col">No points off</th>
                  <th scope="col">Points off</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Rain chance</th>
                  <td>up to 20%</td>
                  <td>0.8 per % up to 50%, then 1.2. Another 20 if it rains more than 0.5 mm.</td>
                </tr>
                <tr>
                  <th scope="row">Wind</th>
                  <td>up to 15 km/h</td>
                  <td>1.5 per km/h up to 30, then 3</td>
                </tr>
                <tr>
                  <th scope="row">Gusts</th>
                  <td>up to 40 km/h</td>
                  <td>1 per km/h above 40</td>
                </tr>
                <tr>
                  <th scope="row">Temperature</th>
                  <td>8 to 16 °C</td>
                  <td>4 per °C above 16, 3 per °C below 8</td>
                </tr>
                <tr>
                  <th scope="row">Humidity (dew point)</th>
                  <td>up to 12 °C</td>
                  <td>4 per °C up to 16, then 8</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </details>
      <p className="note">
        From the source&apos;s hourly forecast for Kos, the same as the charts. The temperature is the source&apos;s, not our
        correction. Today counts only the hours still ahead.
      </p>
    </Section>
  )
}
