/** A flying piece's offset from its square's center, its size relative to the square, and its turn in degrees. */
export interface FlightPose {
  x: number;
  y: number;
  scale: number;
  rotate: number;
}

export interface FlightEnds {
  /** From the square's center to the rail piece's center, in px. */
  dx: number;
  dy: number;
  /** The rail piece's size relative to the square. */
  scale: number;
  /** The rail piece's tilt in degrees. */
  tilt: number;
  /** True when the piece comes off the rail onto the square (a promotion winning it back). */
  inward: boolean;
  /** Extra turns (degrees) at the far end, unwinding on the way: a promoted piece twirling in. */
  spin?: number;
  /** Highest the arc may lift the piece, in px; default 48. */
  maxArc?: number;
}

/** Highest the arc lifts a piece above the straight line by default, in px. */
const MAX_ARC = 48;

/**
 * Where a piece is `t` (0 to 1) into a flight between its square and a capture rail: tossed in an arc that
 * lifts it a little (and grows it, as if picked up) halfway, easing in and out, turning to the rail piece's tilt.
 */
export function flightPose(t: number, { dx, dy, scale, tilt, inward, spin = 0, maxArc = MAX_ARC }: FlightEnds): FlightPose {
  const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
  // Share of the way from the square to the rail.
  const f = inward ? 1 - eased : eased;
  const lift = Math.sin(Math.PI * t);
  const arc = Math.min(maxArc, 0.25 * Math.hypot(dx, dy));
  return {
    x: dx * f,
    y: dy * f - arc * lift,
    scale: (1 + (scale - 1) * f) * (1 + 0.15 * lift),
    rotate: (tilt + spin) * f,
  };
}
