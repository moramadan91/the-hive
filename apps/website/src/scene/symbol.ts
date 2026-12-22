export const BLUE_PATH =
  "M0 0L65.8 0L65.8 76.67C65.8 111.98 71.43 144.96 88.02 169.95C102.86 192.31 120.91 204.98 138.77 204.98L148.3 204.98C180.35 204.98 204.98 229.62 204.98 261.67C204.98 293.71 180.35 318.35 148.3 318.35C116.25 318.35 91.62 293.71 91.62 261.67C91.62 255.26 93.69 248 93.69 241.2C93.69 209.39 62.81 182.88 33.16 182.88C27.31 182.88 17.62 181.92 0 191.3L0 0Z";
export const PURPLE_PATHS = [
  "M0 446.1L0 261.55C0 251.68 2.4 229.91 6.43 219.19C12.78 202.27 29.21 200.6 33.77 200.6C53.05 200.6 71.41 213.59 71.41 229.51C71.41 234.81 65.8 247.34 65.8 264.94L65.8 446.1L0 446.1Z",
  "M230.9 446.1L230.9 264.54C230.9 201.76 181.6 179.36 149.94 179.36C135.21 179.36 134.89 180.81 124.89 182.25C108.48 176.79 98.48 158.81 98.48 144.97C98.48 130.69 108.71 122.27 120.68 119.58C130.61 117.35 139.28 116.02 152.93 116.02C228.85 116.02 296.55 173.85 296.55 262.46L296.55 446.1L230.9 446.1Z",
];
export const WIDTH = 296.6;
export const HEIGHT = 446.1;
// World units per symbol unit: the symbol stands 2.4 units tall.
export const SCALE = 2.4 / HEIGHT;
export const PAD = 70;

// Signed distance to the purple and blue parts, measured from the vector
// outline itself so the 3D surface has no pixel steps.
export function symbolField(cols: number, rows: number): Float32Array {
  const svg = "http://www.w3.org/2000/svg";
  const ctx = document.createElement("canvas").getContext("2d")!;
  const field = new Float32Array(cols * rows * 2).fill(1e9);
  const parts: [string, number][] = [
    ...PURPLE_PATHS.map((d): [string, number] => [d, 0]),
    [BLUE_PATH, 1],
  ];
  for (const [d, channel] of parts) {
    const path = document.createElementNS(svg, "path");
    path.setAttribute("d", d);
    const n = 150;
    const length = path.getTotalLength();
    const xs = new Float32Array(n + 1);
    const ys = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const p = path.getPointAtLength((length * i) / n);
      xs[i] = p.x;
      ys[i] = p.y;
    }
    const shape = new Path2D(d);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const x = ((c + 0.5) / cols) * (WIDTH + PAD * 2) - PAD;
        const y = ((r + 0.5) / rows) * (HEIGHT + PAD * 2) - PAD;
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
        const inside = ctx.isPointInPath(shape, x, y) ? -1 : 1;
        const at = (r * cols + c) * 2 + channel;
        field[at] = Math.min(field[at]!, inside * Math.sqrt(best) * SCALE);
      }
  }
  return field;
}
