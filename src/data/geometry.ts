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

/**
 * Where two rays drawn on the plan meet: from `a` towards `yawA` and from `b` towards `yawB`.
 * Returns the distance from each origin to the meeting point, in plan units,
 * or null if the rays are (nearly) parallel or meet behind one of the origins.
 */
export function intersectBearings(
  a: PlanPoint,
  yawA: number,
  b: PlanPoint,
  yawB: number,
): { fromA: number; fromB: number } | null {
  const dir = (yaw: number) => ({ x: Math.sin((yaw * Math.PI) / 180), y: -Math.cos((yaw * Math.PI) / 180) });
  const u = dir(yawA);
  const v = dir(yawB);
  // a + s·u = b + t·v, solved with 2D cross products.
  const cross = u.x * v.y - u.y * v.x;
  if (Math.abs(cross) < Math.sin((2 * Math.PI) / 180)) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fromA = (dx * v.y - dy * v.x) / cross;
  const fromB = (dx * u.y - dy * u.x) / cross;
  return fromA > 0 && fromB > 0 ? { fromA, fromB } : null;
}
