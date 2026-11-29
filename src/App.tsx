import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Footer } from './components/Footer'
import { Instrument, InstrumentEmpty } from './components/Instrument'
import { DEFAULT_LAYERS, DEFAULT_LINES, isNarrow, type Dashboard } from './components/layers'
import { Overview } from './components/Overview'
import { PageHeader } from './components/PageHeader'
import { PastWeeks } from './components/PastWeeks'
import { Sidebar } from './components/Sidebar'
import { useIdleAfter } from './components/useIdleAfter'
import { useForecast } from './components/useForecast'
import { useSecondOpinion } from './components/useSecondOpinion'
import { WaterSwitch } from './components/WaterSwitch'

// The water behind the page starts once the readings are in and the browser is idle, so it never competes with them.
const Water = lazy(() => import('./components/Water'))

/** The dashboard lives in the URL (?dashboard=instrument), so a link opens the same one. */
const readDashboard = (): Dashboard =>
  new URLSearchParams(window.location.search).get('dashboard') === 'instrument' ? 'instrument' : 'overview'

function dashboardHref(d: Dashboard): string {
  const params = new URLSearchParams(window.location.search)
  if (d === 'overview') params.delete('dashboard')
  else params.set('dashboard', d)
  const query = params.toString()
  return `${window.location.pathname}${query ? `?${query}` : ''}`
}

function App() {
  const forecast = useForecast()
  const { latest } = forecast
  const second = useSecondOpinion(latest)
  const [menu, setMenu] = useState(() => !isNarrow())
  const [layers, setLayers] = useState(DEFAULT_LAYERS)
  const [lines, setLines] = useState(DEFAULT_LINES)
  const [dashboard, setDashboard] = useState<Dashboard>(readDashboard)
  const menuButton = useRef<HTMLButtonElement>(null)
  const waterOn = useIdleAfter((latest !== null && second.state.kind !== 'loading') || forecast.status === 'error')

  useEffect(() => {
    const onBack = () => setDashboard(readDashboard())
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [])

  // When the drawer closes on a phone, focus goes back to the Menu button.
  const wasOpen = useRef(menu)
  useEffect(() => {
    if (wasOpen.current && !menu && isNarrow()) menuButton.current?.focus()
    wasOpen.current = menu
  }, [menu])

  const toggleMenu = useCallback(() => setMenu((open) => !open), [])
  const choose = (d: Dashboard) => {
    window.history.pushState(null, '', dashboardHref(d))
    setDashboard(d)
    window.scrollTo(0, 0)
  }

  return (
    <>
      {waterOn && (
        <Suspense fallback={null}>
          <Water latest={latest} />
        </Suspense>
      )}
      <WaterSwitch />
      <div className={menu ? 'shell menu-open' : 'shell'}>
        <Sidebar
          open={menu}
          onToggle={toggleMenu}
          dashboard={dashboard}
          dashboardHref={dashboardHref}
          onDashboard={choose}
          layers={layers}
          onLayer={(key) => setLayers((l) => ({ ...l, [key]: !l[key] }))}
          lines={lines}
          onLine={(key) => setLines((l) => ({ ...l, [key]: !l[key] }))}
          opinionReady={second.ready}
          ready={latest !== null}
        />
        <main className="main">
          <PageHeader
            title={dashboard === 'overview' ? 'Overview' : 'Instrument'}
            time={latest?.current.time ?? null}
            status={forecast.status}
            updatedAt={forecast.updatedAt}
            nextAt={forecast.nextAt}
            onMenu={toggleMenu}
            menuButtonRef={menuButton}
          />
          {!latest ? (
            <InstrumentEmpty error={forecast.error} onRetry={forecast.retry} />
          ) : dashboard === 'overview' ? (
            <Overview latest={latest} past={forecast.past} pastHours={forecast.pastHours} layers={layers} second={second} lines={lines} motion={waterOn} />
          ) : (
            <>
              <Instrument latest={latest} showDew={layers.dew} second={second} />
              {forecast.past.length > 0 && <PastWeeks days={forecast.past} units={latest.daily_units} />}
            </>
          )}
          {/* Shown once the first reading has answered, so it never jumps down the page when the dashboard appears. */}
          {(latest || forecast.error) && <Footer />}
        </main>
      </div>
    </>
  )
}

export default App
