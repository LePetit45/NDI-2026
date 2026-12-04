// Angle helpers, in degrees. On the plan: yaw 0 = top of the plan, positive = clockwise.

export type PlanPoint = { x: number; y: number };

/** Direction from `from` to `to` on the plan, in ]-180, 180]. The plan's y axis grows downwards. */
export function bearing(from: PlanPoint, to: PlanPoint): number {
  const deg = (Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI;
  return deg === -180 ? 180 : deg;
}

/** Smallest absolute difference between two angles, in [0, 180]. */
export function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}
