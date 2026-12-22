export type Point = { x: number; y: number };

const WIDE = (50 * Math.PI) / 180;

// The brand pattern's connector: two circles joined by a neck that thins as
// they move apart. `spread` is the half angle the link takes on circle a.
export function linkPath(
  a: Point,
  ra: number,
  b: Point,
  rb: number,
  spread = WIDE,
): string {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const s1 = Math.sin(spread);
  const c1 = Math.cos(spread);
  const s2 = Math.sin(WIDE);
  const c2 = Math.cos(WIDE);
  const x1 = ra * c1;
  const y1 = ra * s1;
  const x2 = d - rb * c2;
  const y2 = rb * s2;
  if (!(x2 - x1 >= 4)) return "";
  const neck = Math.max(3, Math.min(12, 1500 / d));
  let h = Math.max(
    0,
    Math.min(
      (4 * (y1 + y2) - 8 * neck) / (3 * (c1 + c2)),
      (0.95 * (x2 - x1)) / (s1 + s2),
    ),
  );
  const half = (t: number) => {
    const q = 1 - t;
    return (
      q ** 3 * y1 +
      3 * q * q * t * (y1 - h * c1) +
      3 * q * t * t * (y2 - h * c2) +
      t ** 3 * y2
    );
  };
  const thin = () => {
    for (let t = 0; t <= 1; t += 0.05) if (half(t) < 2) return true;
    return false;
  };
  for (let i = 0; i < 30 && thin(); i++) h *= 0.92;
  const ux = (b.x - a.x) / d;
  const uy = (b.y - a.y) / d;
  const p = (x: number, y: number) =>
    `${(a.x + ux * x - uy * y).toFixed(2)} ${(a.y + uy * x + ux * y).toFixed(2)}`;
  const m1 = [x1 + h * s1, y1 - h * c1] as const;
  const m2 = [x2 - h * s2, y2 - h * c2] as const;
  return `M${p(0, 0)}L${p(x1, y1)}C${p(m1[0], m1[1])} ${p(m2[0], m2[1])} ${p(x2, y2)}L${p(d, 0)}L${p(x2, -y2)}C${p(m2[0], -m2[1])} ${p(m1[0], -m1[1])} ${p(x1, -y1)}Z`;
}
