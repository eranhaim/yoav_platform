import { env, isProduction } from './env.ts'

// Operational e-mail (payments, event changes, reminders). Marketing mail is separate and needs consent.
// EMAIL_MODE=rehearsal only logs the subject: no addresses and no bodies in the log.
// EMAIL_MODE=live sends through Resend.

export type EmailInput = {
  to: string
  subject: string
  title: string
  body: string
  /** An in-app path (for example "/app/events") or a full URL. */
  link?: string
  /** The button text. Default: "לפרטים". */
  linkLabel?: string
}

const CLUB = 'הבריחה מהמטריקס'

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function absoluteLink(link: string | undefined): string | null {
  if (!link) return null
  if (/^https?:\/\//i.test(link)) return link
  const base = env.APP_URL.replace(/\/+$/, '')
  return `${base}${link.startsWith('/') ? '' : '/'}${link}`
}

function renderHtml(input: EmailInput, url: string | null): string {
  const paragraphs = input.body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;color:#d9d2c5;">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('')
  const button = url
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:28px 0 8px;"><tr><td style="border-radius:999px;background:#c9a45c;background-image:linear-gradient(135deg,#f1d79a,#c9a45c 55%,#9c7a3c);">
<a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:600;color:#14110b;text-decoration:none;border-radius:999px;">${escapeHtml(input.linkLabel ?? 'לפרטים')}</a>
</td></tr></table>`
    : ''
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${escapeHtml(input.subject)}</title></head>
<body style="margin:0;padding:0;background:#07070a;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#07070a;">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" dir="rtl" style="max-width:560px;font-family:Rubik,'Segoe UI',Arial,sans-serif;text-align:right;">
<tr><td style="padding:0 4px 24px;font-size:13px;letter-spacing:.18em;color:#c9a45c;">${CLUB}</td></tr>
<tr><td style="background:#101015;border:1px solid #2a2620;border-radius:20px;padding:36px 32px;">
<h1 style="margin:0 0 20px;font-family:'Frank Ruhl Libre',Georgia,serif;font-weight:500;font-size:26px;line-height:1.35;color:#f3ede2;">${escapeHtml(input.title)}</h1>
<div style="height:1px;background:linear-gradient(90deg,transparent,#c9a45c,transparent);margin:0 0 24px;"></div>
${paragraphs}
${button}
</td></tr>
<tr><td style="padding:24px 4px 0;font-size:12px;line-height:1.6;color:#7d776c;">
${CLUB} · הודעה תפעולית הקשורה לחשבון שלכם. זו אינה הודעה שיווקית.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

function renderText(input: EmailInput, url: string | null): string {
  return [input.title, '', input.body, ...(url ? ['', `לפרטים: ${url}`] : []), '', '—', `${CLUB} · הודעה תפעולית הקשורה לחשבון שלכם.`].join('\n')
}

export async function sendEmail(input: EmailInput): Promise<void> {
  if (env.EMAIL_MODE !== 'live') {
    console.log('[email rehearsal]', input.subject)
    // On a developer machine only: show the link, so flows such as password reset can be tested.
    if (!isProduction && input.link) console.log('[email rehearsal] link:', absoluteLink(input.link))
    return
  }
  if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set')
  const url = absoluteLink(input.link)
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [input.to],
      subject: input.subject,
      html: renderHtml(input, url),
      text: renderText(input, url),
    }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`Resend responded ${res.status}`)
}
