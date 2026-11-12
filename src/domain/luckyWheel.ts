/** Final clockwise rotation that places an equal-sized segment's center under the 3 o'clock pointer. */
export function luckyWheelRotation(segmentCount: number, selectedIndex: number, fullTurns = 5): number {
  if (!Number.isInteger(segmentCount) || segmentCount < 1) throw new Error('A kerékhez legalább egy szegmens szükséges.')
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= segmentCount) throw new Error('Érvénytelen kerékszegmens.')
  if (!Number.isInteger(fullTurns) || fullTurns < 0) throw new Error('Érvénytelen fordulatszám.')
  const step = 360 / segmentCount
  const offset = ((90 - (selectedIndex + 0.5) * step) % 360 + 360) % 360
  return fullTurns * 360 + offset
}

/** Segment index seen by the fixed right-side pointer after clockwise rotation. */
export function luckyWheelSegmentAtPointer(segmentCount: number, rotationDegrees: number): number {
  if (!Number.isInteger(segmentCount) || segmentCount < 1 || !Number.isFinite(rotationDegrees)) throw new Error('Érvénytelen kerékpozíció.')
  const step = 360 / segmentCount
  const localAngle = (((90 - rotationDegrees) % 360) + 360) % 360
  return Math.floor(localAngle / step) % segmentCount
}

/** Replay adds full rotations from the current stop without changing the selected segment. */
export function luckyWheelReplayRotation(currentRotation: number, segmentCount: number, selectedIndex: number, fullTurns = 5): number {
  if (!Number.isFinite(currentRotation) || luckyWheelSegmentAtPointer(segmentCount, currentRotation) !== selectedIndex) throw new Error('A kerék nincs a mentett eredményen megállítva.')
  if (!Number.isInteger(fullTurns) || fullTurns < 1) throw new Error('Az újrajátszáshoz legalább egy teljes fordulat szükséges.')
  return currentRotation + fullTurns * 360
}

/** Per-name SVG label layout, keeping labels within the wheel's radial text lane. */
export function luckyWheelLabelLayout(segmentCount: number, name: string): { fontSize: number; text: string } {
  if (!Number.isInteger(segmentCount) || segmentCount < 1 || name.length < 1) throw new Error('Érvénytelen kerékfelirat.')
  const base = segmentCount <= 5 ? 16 : segmentCount <= 8 ? 14 : segmentCount <= 12 ? 12 : 10
  const fontSize = Math.max(7.5, Math.min(base, 96 / (name.length * 0.58)))
  const maxChars = Math.max(1, Math.floor(96 / (fontSize * 0.58)))
  return { fontSize, text: name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name }
}

export const LUCKY_WHEEL_SPIN_MS = 5200
export const luckyWheelDuration = (reducedMotion: boolean) => reducedMotion ? 0 : LUCKY_WHEEL_SPIN_MS
