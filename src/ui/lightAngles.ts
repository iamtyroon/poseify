// The light ball is the scene seen from above: the front is at the bottom, the
// centre is overhead and the rim is the horizon.

/** Lowest the pad goes; at 0 the light would skim along the floor. */
export const MIN_ELEVATION = 5;

export interface LightAngles { azimuth: number; elevation: number }

/** Position on a unit disc (x right, y down) for a light direction. */
export function toPad({ azimuth, elevation }: LightAngles): { x: number; y: number } {
  const radius = (90 - Math.min(90, Math.max(0, elevation))) / 90;
  const angle = (azimuth * Math.PI) / 180;
  return { x: Math.sin(angle) * radius, y: Math.cos(angle) * radius };
}

/** Light direction for a point on the disc; points outside clamp to the rim. */
export function fromPad(x: number, y: number): LightAngles {
  const radius = Math.min(1, Math.hypot(x, y));
  const azimuth = Math.round((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
  return { azimuth, elevation: Math.max(MIN_ELEVATION, Math.round(90 - radius * 90)) };
}
