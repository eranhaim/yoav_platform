import { api } from './api'

// First-party metrics and campaign attribution. No personal data leaves the site.

const ATTR_KEY = 'mx:attribution'
const ANON_KEY = 'mx:anon'

export type Attribution = {
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  utmContent?: string
  utmTerm?: string
  referrer?: string
  landingPath?: string
  ref?: string
}

/** Saves the first-touch UTM/referral data of this visit. Call once at startup. */
export function captureAttribution(): void {
  try {
    if (localStorage.getItem(ATTR_KEY)) return
    const q = new URLSearchParams(window.location.search)
    const a: Attribution = {
      utmSource: q.get('utm_source') ?? undefined,
      utmMedium: q.get('utm_medium') ?? undefined,
      utmCampaign: q.get('utm_campaign') ?? undefined,
      utmContent: q.get('utm_content') ?? undefined,
      utmTerm: q.get('utm_term') ?? undefined,
      ref: q.get('ref') ?? undefined,
      referrer: document.referrer && !document.referrer.startsWith(window.location.origin) ? document.referrer.slice(0, 500) : undefined,
      landingPath: window.location.pathname.slice(0, 300),
    }
    localStorage.setItem(ATTR_KEY, JSON.stringify(a))
  } catch {
    // Private mode: no attribution.
  }
}

export function getAttribution(): Attribution | undefined {
  try {
    const raw = localStorage.getItem(ATTR_KEY)
    if (!raw) return undefined
    const a = JSON.parse(raw) as Attribution
    // Drop empty values so the server's validation stays simple.
    return Object.fromEntries(Object.entries(a).filter(([, v]) => typeof v === 'string' && v)) as Attribution
  } catch {
    return undefined
  }
}

function anonId(): string {
  try {
    let id = localStorage.getItem(ANON_KEY)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(ANON_KEY, id)
    }
    return id
  } catch {
    return 'anon'
  }
}

export function beacon(name: 'page_view' | 'teaser_cta', path = window.location.pathname): void {
  const a = getAttribution()
  void api('/metrics', { body: { name, anonId: anonId(), source: a?.utmSource, path }, keepalive: true }).catch(() => {})
}
