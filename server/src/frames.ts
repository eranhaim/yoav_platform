// Avatar frames by time in the club. A member gets frame n after FRAME_STEPS[n] months since joining:
// 0 none, 1 bronze, 2 silver, 3 gold, 4 diamond, 5 legend. The client draws them (see Avatar in parts.tsx).

export const FRAME_STEPS = [0, 1, 3, 6, 12, 24] as const

function addMonths(d: Date, months: number): Date {
  const r = new Date(d)
  r.setUTCMonth(r.getUTCMonth() + months)
  return r
}

/** The frame level, 0 to 5, of a member who joined at joinedAt. */
export function frameOf(joinedAt: Date, now = new Date()): number {
  let level = 0
  for (let i = 1; i < FRAME_STEPS.length; i++) if (addMonths(joinedAt, FRAME_STEPS[i]!) <= now) level = i
  return level
}

/** When the member gets the next frame, or null at the last frame. */
export function nextFrameAt(joinedAt: Date, now = new Date()): Date | null {
  const next = frameOf(joinedAt, now) + 1
  return next < FRAME_STEPS.length ? addMonths(joinedAt, FRAME_STEPS[next]!) : null
}
