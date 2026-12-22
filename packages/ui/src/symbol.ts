// The brand symbol with softened corners: square ends crease when they are lit
// in 3D. The flat logo in brand/logo keeps its square ends.
export const BLUE_PATH =
  "M0 26A26 26 0 0 1 26 0L39.8 0A26 26 0 0 1 65.8 26L65.8 76.67C65.8 111.98 71.43 144.96 88.02 169.95C102.86 192.31 120.91 204.98 138.77 204.98L148.3 204.98C180.35 204.98 204.98 229.62 204.98 261.67C204.98 293.71 180.35 318.35 148.3 318.35C116.25 318.35 91.62 293.71 91.62 261.67C91.62 255.26 93.69 248 93.69 241.2C93.69 209.39 62.81 182.88 33.16 182.88C12 182.88 0 176 0 156L0 26Z";
export const PURPLE_PATHS = [
  "M0 420.1L0 261.55C0 251.68 2.4 229.91 6.43 219.19C12.78 202.27 29.21 200.6 33.77 200.6C53.05 200.6 71.41 213.59 71.41 229.51C71.41 234.81 65.8 247.34 65.8 264.94L65.8 420.1A26 26 0 0 1 39.8 446.1L26 446.1A26 26 0 0 1 0 420.1Z",
  "M230.9 420.1L230.9 264.54C230.9 201.76 181.6 179.36 149.94 179.36C135.21 179.36 134.89 180.81 124.89 182.25C108.48 176.79 98.48 158.81 98.48 144.97C98.48 130.69 108.71 122.27 120.68 119.58C130.61 117.35 139.28 116.02 152.93 116.02C228.85 116.02 296.55 173.85 296.55 262.46L296.55 420.1A26 26 0 0 1 270.55 446.1L256.9 446.1A26 26 0 0 1 230.9 420.1Z",
];
export const WIDTH = 296.6;
export const HEIGHT = 446.1;
// World units per symbol unit: the symbol stands 2.4 units tall.
export const SCALE = 2.4 / HEIGHT;
export const PAD = 70;
const BLUR_SIGMA = 0.035;

/** One solid piece: a filled outline, or a round tube along a line. */
export type Part = {
  d: string;
  blue?: boolean;
  /** Half the width of the tube. Leave it out to fill the outline. */
  tube?: number;
  x?: number;
  y?: number;
  scale?: number;
};
export type Art = { width: number; height: number; parts: Part[] };

export const symbol = (x = 0, y = 0, scale = 1): Part[] => [
  ...PURPLE_PATHS.map((d) => ({ d, x, y, scale })),
  { d: BLUE_PATH, blue: true, x, y, scale },
];
export const HIVE: Art = { width: WIDTH, height: HEIGHT, parts: symbol() };

// Signed distance to the purple and blue parts, measured from the vector
// outline itself so the 3D surface has no pixel steps.
export function symbolField(
  cols: number,
  rows: number,
  art: Art = HIVE,
): Float32Array {
  const svg = "http://www.w3.org/2000/svg";
  const ctx = document.createElement("canvas").getContext("2d")!;
  const field = new Float32Array(cols * rows * 2).fill(1e9);
  const worldWidth = (art.width + PAD * 2) * SCALE;
  const worldHeight = (art.height + PAD * 2) * SCALE;
  const sigma = Math.max(
    (BLUR_SIGMA * cols) / worldWidth,
    (BLUR_SIGMA * rows) / worldHeight,
  );
  const radius = Math.ceil(sigma * 3);
  const weights = Array.from({ length: radius * 2 + 1 }, (_, i) => {
    const x = i - radius;
    return Math.exp(-(x * x) / (2 * sigma * sigma));
  });
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const normalizedWeights = weights.map((weight) => weight / totalWeight);
  for (const {
    d,
    blue,
    tube,
    x: left = 0,
    y: top = 0,
    scale = 1,
  } of art.parts) {
    const channel = blue ? 1 : 0;
    const path = document.createElementNS(svg, "path");
    path.setAttribute("d", d);
    const n = 150;
    const length = path.getTotalLength();
    const xs = new Float32Array(n + 1);
    const ys = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const p = path.getPointAtLength((length * i) / n);
      xs[i] = left + p.x * scale;
      ys[i] = top + p.y * scale;
    }
    const shape = new Path2D(d);
    const raw = new Float32Array(cols * rows);
    const horizontal = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const x = ((c + 0.5) / cols) * (art.width + PAD * 2) - PAD;
        const y = ((r + 0.5) / rows) * (art.height + PAD * 2) - PAD;
        let best = 1e9;
        for (let i = 0; i < n; i++) {
          const ax = xs[i]!;
          const ay = ys[i]!;
          const bx = xs[i + 1]! - ax;
          const by = ys[i + 1]! - ay;
          const t = Math.max(
            0,
            Math.min(
              1,
              ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1),
            ),
          );
          const dx = x - ax - bx * t;
          const dy = y - ay - by * t;
          best = Math.min(best, dx * dx + dy * dy);
        }
        const away = Math.sqrt(best);
        const inside = () =>
          ctx.isPointInPath(shape, (x - left) / scale, (y - top) / scale);
        raw[r * cols + c] =
          (tube ? away - tube : inside() ? -away : away) * SCALE;
      }
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        let value = 0;
        for (let k = -radius; k <= radius; k++)
          value +=
            raw[r * cols + Math.max(0, Math.min(cols - 1, c + k))]! *
            normalizedWeights[k + radius]!;
        horizontal[r * cols + c] = value;
      }
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        let value = 0;
        for (let k = -radius; k <= radius; k++)
          value +=
            horizontal[Math.max(0, Math.min(rows - 1, r + k)) * cols + c]! *
            normalizedWeights[k + radius]!;
        const at = (r * cols + c) * 2 + channel;
        field[at] = Math.min(field[at]!, value);
      }
  }
  return field;
}
