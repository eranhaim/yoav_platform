// "Add to calendar": a small .ics file made in the browser. It never carries the Zoom link;
// the link opens from the site after the entitlement check.

type IcsEvent = { id: string; version: number; title: string; description: string | null; startsAt: string; endsAt: string }

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** RFC 5545 folds lines longer than 75 octets (Hebrew letters take two). */
function fold(line: string): string {
  const enc = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let bytes = 0
  for (const ch of line) {
    const size = enc.encode(ch).length
    if (bytes + size > 73) {
      parts.push(current)
      current = ' '
      bytes = 1
    }
    current += ch
    bytes += size
  }
  parts.push(current)
  return parts.join('\r\n')
}

export function eventIcs(e: IcsEvent, pageUrl: string): string {
  const description = [e.description ?? '', `הקישור לשיעור נפתח באתר 30 דקות לפני ההתחלה: ${pageUrl}`].filter(Boolean).join('\n\n')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Escape the Matrix//Live classes//HE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.id}@escape-the-matrix`,
    `SEQUENCE:${Math.max(0, e.version - 1)}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(new Date(e.startsAt))}`,
    `DTEND:${stamp(new Date(e.endsAt))}`,
    `SUMMARY:${escapeText(e.title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `URL:${pageUrl}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT30M',
    `DESCRIPTION:${escapeText(e.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}

export function downloadIcs(e: IcsEvent): void {
  const pageUrl = `${window.location.origin}/app/events`
  const blob = new Blob([eventIcs(e, pageUrl)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'live-class.ics'
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}
