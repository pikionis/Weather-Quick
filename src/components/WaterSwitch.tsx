import { WATER_OPTIONS, waterOption, type WaterOption } from './waterPreview'

const LABEL: Record<WaterOption, string> = { '0.5': '0.5×', '0.75': '0.75×', '1': '1×', screen: 'main' }

/** PREVIEW ONLY, not for main: links that reload the page with another water resolution. */
export function WaterSwitch() {
  const now = waterOption()
  const href = (o: WaterOption) => {
    const params = new URLSearchParams(window.location.search)
    params.set('water', o)
    return `${window.location.pathname}?${params}`
  }
  return (
    <nav className="water-switch" aria-label="Water resolution (preview)">
      <span>Water</span>
      {WATER_OPTIONS.map((o) => (
        <a key={o} href={href(o)} aria-current={o === now ? 'true' : undefined}>
          {LABEL[o]}
        </a>
      ))}
    </nav>
  )
}
