// The sound of the opening sting, synthesized in the browser (no audio file):
// a low hit when the coin appears, a bright coin ring when it lands, a rush on the dive.

const KEY = 'mx:intro-sound'

export function introSoundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setIntroSound(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // private mode
  }
}

export function playIntroSound(): () => void {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx || !introSoundOn()) return () => {}
  let ctx: AudioContext
  try {
    ctx = new Ctx()
  } catch {
    return () => {}
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  const t0 = ctx.currentTime + 0.02
  const master = ctx.createGain()
  master.gain.value = 0.5
  master.connect(ctx.destination)

  const tone = (freq: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine', glideTo?: number) => {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t0 + at)
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + at + dur)
    g.gain.setValueAtTime(0.0001, t0 + at)
    g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur)
    o.connect(g).connect(master)
    o.start(t0 + at)
    o.stop(t0 + at + dur + 0.05)
  }

  // low hit
  tone(74, 0, 1.3, 0.9, 'sine', 38)
  tone(148, 0, 0.5, 0.25, 'triangle', 70)
  // coin ring at the landing: a few bright, slightly detuned partials
  for (const [f, v] of [
    [2093, 0.2],
    [3136, 0.14],
    [4186, 0.09],
    [5274, 0.05],
  ] as const) {
    tone(f, 1.6, 1.5, v)
    tone(f * 1.004, 1.6, 1.3, v * 0.6)
  }
  tone(98, 1.6, 0.9, 0.55, 'sine', 49)

  // rush on the dive: filtered noise that opens up
  const len = Math.floor(ctx.sampleRate * 1.2)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource()
  noise.buffer = buf
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = 0.8
  filter.frequency.setValueAtTime(300, t0 + 2.2)
  filter.frequency.exponentialRampToValueAtTime(5200, t0 + 3.0)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, t0 + 2.2)
  ng.gain.exponentialRampToValueAtTime(0.5, t0 + 2.9)
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.4)
  noise.connect(filter).connect(ng).connect(master)
  noise.start(t0 + 2.2)
  noise.stop(t0 + 3.45)
  tone(55, 2.85, 0.9, 0.8, 'sine', 30)

  let closed = false
  const stop = () => {
    if (closed) return
    closed = true
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.04)
    window.setTimeout(() => void ctx.close().catch(() => {}), 250)
  }
  window.setTimeout(stop, 4200)
  return stop
}
