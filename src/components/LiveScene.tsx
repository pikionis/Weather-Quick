import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { dateTimeLabel, type Day } from '../lib/days'
import { rainLevel, type Hour, type RainLevel } from '../lib/hours'
import type { ForecastResponse } from '../lib/openMeteo'
import { isNight } from '../lib/water'
import { compassPoint16 } from '../lib/weatherCode'
import type { Moment } from './KosScene'
import type { Layers } from './layers'
import { ChartFallback, WhenNear } from './Swatches'

const KosScene = lazy(() => import('./KosScene'))
const LiveStrip = lazy(() => import('./LiveStrip'))

export type Measure = 'wind' | 'rain' | 'temp'

interface Props {
  /** Every hour we have: the past weeks, now and the next 7 days. */
  hours: Hour[]
  /** Index of the current hour in `hours`. */
  now: number
  current: ForecastResponse['current']
  /** The past days and the next 7, daily, with sunrise and sunset. */
  days: Day[]
  today: string
  units: ForecastResponse['hourly_units']
  dailyUnits: ForecastResponse['daily_units']
  layers: Layers
  /** The scene's sea and air may start: the page has loaded. */
  motion: boolean
}

const RAIN_WORD: Record<RainLevel, string> = { dry: 'dry', light: 'light rain', moderate: 'moderate rain', heavy: 'heavy rain' }

/**
 * The live scene: Kos from above, in the page's water (KosScene), with the wind, the rain and the temperature of
 * the hour on the timeline. The timeline runs from the past weeks to the next 7 days; play moves through it. Below,
 * the chosen measure day by day: the past and the forecast. Open-Meteo gives one reading for the Kos grid cell, so
 * the whole frame moves alike.
 */
export function LiveScene({ hours, now, current: c, days, today, units: u, dailyUnits, layers, motion }: Props) {
  const [index, setIndex] = useState(now)
  const [playing, setPlaying] = useState(false)
  const [measure, setMeasure] = useState<Measure>('wind')
  const isNow = index === now
  const h = hours[index]
  const time = isNow ? c.time : h.time
  const day = days.find((d) => d.date === time.slice(0, 10))
  const night = day !== undefined && isNight(time, day.sunrise, day.sunset)
  const m: Moment & { gust: number } = isNow
    ? { temp: c.temperature_2m, wind: c.wind_speed_10m, windDir: c.wind_direction_10m, gust: c.wind_gusts_10m, rain: h.rain, night }
    : { temp: h.temp, wind: h.wind, windDir: h.windDir, gust: h.gust, rain: h.rain, night }
  const level = rainLevel(m.rain)
  const kind = isNow ? 'Now' : index < now ? 'Past' : 'Forecast'

  // A new reading moves "now"; follow it unless the visitor has gone elsewhere.
  const lastNow = useRef(now)
  useEffect(() => {
    if (index === lastNow.current) setIndex(now)
    lastNow.current = now
  }, [now, index])

  // Play: one hour every 120 ms, from here to the last forecast hour.
  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => {
      setIndex((i) => {
        if (i + 1 >= hours.length) {
          setPlaying(false)
          return i
        }
        return i + 1
      })
    }, 120)
    return () => window.clearInterval(id)
  }, [playing, hours.length])

  const reading = `${Math.round(m.wind)} ${u.wind_speed_10m} from ${compassPoint16(m.windDir)}, gusts ${Math.round(m.gust)} · ${m.rain.toFixed(1)} ${u.precipitation}/h, ${RAIN_WORD[level]} · ${m.temp.toFixed(1)} ${u.temperature_2m}${m.night ? ' · night' : ''}`
  const pickDate = (date: string) => {
    const noon = hours.findIndex((x) => x.time === `${date}T12:00`)
    if (noon >= 0) {
      setPlaying(false)
      setIndex(noon)
    }
  }

  return (
    <section id="live" aria-labelledby="live-h" className="card live">
      <div className="card-head">
        <div>
          <h2 id="live-h">Live over Kos</h2>
          <p className="sub">The weather as it moves: wind, rain and temperature, now, in the past weeks and in the forecast.</p>
        </div>
        <p className="live-when" data-kind={kind}>
          <span className="live-kind">{kind}</span> {dateTimeLabel(time)}
        </p>
      </div>

      <Suspense fallback={<div className="scene" />}>
        <KosScene moment={m} layers={layers} reading={reading} motion={motion} />
      </Suspense>

      <div className="scene-controls">
        <button
          type="button"
          className="play"
          aria-pressed={playing}
          onClick={() => {
            if (!playing && index >= hours.length - 1) setIndex(0)
            setPlaying(!playing)
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="ghost" disabled={isNow} onClick={() => (setPlaying(false), setIndex(now))}>
          Now
        </button>
        <input
          type="range"
          min={0}
          max={hours.length - 1}
          value={index}
          aria-label="Time on the live scene"
          aria-valuetext={`${kind}, ${dateTimeLabel(time)}: ${reading}`}
          onChange={(e) => {
            setPlaying(false)
            setIndex(Number(e.target.value))
          }}
          style={{ '--now': `${(now / Math.max(1, hours.length - 1)) * 100}%` } as React.CSSProperties}
        />
      </div>

      <div className="measure">
        <div role="group" aria-label="Measure below" className="segs">
          {(['wind', 'rain', 'temp'] as const).map((k) => (
            <button key={k} type="button" className="seg" aria-pressed={measure === k} onClick={() => setMeasure(k)}>
              {k === 'wind' ? 'Wind' : k === 'rain' ? 'Rain' : 'Temperature'}
            </button>
          ))}
        </div>
        <p className="note">The past days and the forecast. Click a day to put the scene on its noon.</p>
      </div>
      {/* On a phone the strip starts below the screen: drawing it at load was the page's longest task. */}
      <WhenNear height={150} margin="0px">
        <Suspense fallback={<ChartFallback height={150} />}>
          <LiveStrip days={days} today={today} at={h.time.slice(0, 10)} measure={measure} units={dailyUnits} onPick={pickDate} />
        </Suspense>
      </WhenNear>
      <p className="note">
        One reading covers the whole frame: Open-Meteo gives the weather of the Kos grid cell. The glow around Kos is its
        temperature. Coastline: Natural Earth; place names: Open-Meteo Geocoding.
      </p>
    </section>
  )
}
