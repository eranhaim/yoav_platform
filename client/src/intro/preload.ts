// Load the opening sting (three.js scene) and the lesson page while the browser is idle, so "Play"
// starts the animation at once. Built files are cached for a year (see Caddyfile), so this runs once.
let started = false

export function preloadIntro() {
  if (started) return
  started = true
  const go = () => {
    void import('./coinScene').catch(() => undefined)
    void import('../watch/WatchPage').catch(() => undefined)
    void import('../watch/PlayPage').catch(() => undefined)
  }
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  if (idle) idle(go, { timeout: 4000 })
  else window.setTimeout(go, 1500)
}
