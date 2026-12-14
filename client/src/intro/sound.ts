// The sound of the opening sting, synthesized in the browser (no audio file):
// two low hits as the sign is drawn, a coin ring on the second, a rush when the picture breaks into light.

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

  // two low hits: the second is higher, and a coin rings with it
  tone(62, 0, 1.1, 0.95, 'sine', 36)
  tone(124, 0, 0.35, 0.22, 'triangle', 62)
  tone(82, 0.42, 1.6, 0.95, 'sine', 41)
  tone(164, 0.42, 0.4, 0.24, 'triangle', 82)
  for (const [f, v] of [
    [1568, 0.16],
    [2349, 0.12],
    [3136, 0.08],
    [4699, 0.04],
  ] as const) {
    tone(f, 0.43, 1.9, v)
    tone(f * 1.005, 0.43, 1.6, v * 0.6)
  }
  // a quiet chord that swells under the finished sign
  for (const f of [164.8, 246.9, 329.6]) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const lp = ctx.createBiquadFilter()
    o.type = 'sawtooth'
    o.frequency.value = f
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(300, t0 + 0.5)
    lp.frequency.exponentialRampToValueAtTime(2400, t0 + 2.7)
    g.gain.setValueAtTime(0.0001, t0 + 0.5)
    g.gain.exponentialRampToValueAtTime(0.05, t0 + 2.5)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.5)
    o.connect(lp).connect(g).connect(master)
    o.start(t0 + 0.5)
    o.stop(t0 + 3.6)
  }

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
  filter.frequency.setValueAtTime(300, t0 + 2.0)
  filter.frequency.exponentialRampToValueAtTime(5200, t0 + 2.8)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, t0 + 2.0)
  ng.gain.exponentialRampToValueAtTime(0.4, t0 + 2.7)
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.3)
  noise.connect(filter).connect(ng).connect(master)
  noise.start(t0 + 2.0)
  noise.stop(t0 + 3.35)
  tone(55, 2.7, 0.9, 0.8, 'sine', 30)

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
