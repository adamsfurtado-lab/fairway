// Round half away from zero. JS Math.round rounds half toward +Infinity
// (so Math.round(-2.5) === -2), which is not what we want for negative
// handicaps. This helper enforces symmetric rounding across the number line.
export function roundHalfAwayFromZero(n: number): number {
  // `+ 0` normalizes -0 to +0 so downstream equality/Map keys behave.
  const r = n >= 0 ? Math.floor(n + 0.5) : -Math.floor(-n + 0.5);
  return r + 0;
}
