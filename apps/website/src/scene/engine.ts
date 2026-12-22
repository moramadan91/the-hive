import { setup } from "@the-hive/ui/glass.ts";
import { BALLS } from "@the-hive/ui/shader.ts";

const FOCAL = 2.4;
const HIDDEN = -2;

export type Hive = {
  /** 0: the symbol is whole. 1: it has split into three agents. */
  job: number;
  /** Which agent is working, 1 to 3. 0 for none. */
  active: number;
  paused: boolean;
  /** Paint one frame. Returns false when the page hides the canvas. */
  frame: (dt: number) => void;
  destroy: () => void;
};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Returns null when the browser cannot run the scene. */
export function createHive(
  canvas: HTMLCanvasElement,
  stage: HTMLElement,
  gate: HTMLElement,
  sheet: HTMLElement,
  labels: HTMLElement[],
  still: boolean,
): Hive | null {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    powerPreference: "high-performance",
  });
  const u = gl && setup(gl);
  if (!gl || !u) return null;

  let width = 0;
  let height = 0;
  let quality = Math.min(devicePixelRatio, 1.5);
  let unit = 1;

  const resize = () => {
    width = innerWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * quality);
    canvas.height = Math.round(height * quality);
    unit = canvas.width / width;
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const onResize = () => {
    resize();
    if (still) hive.frame(0);
  };

  const pointer = { x: 0, y: 0, on: 0, seen: false };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.seen = true;
  };
  const onLeave = () => (pointer.seen = false);
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    document.documentElement.classList.add("no-scene");
  };
  let lost = false;

  addEventListener("resize", onResize);
  addEventListener("pointermove", onPointer, { passive: true });
  document.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("webglcontextlost", onLost);

  const balls = new Float32Array(BALLS * 4);
  const tints = new Float32Array([0.35, 0, 1, 0.1, 1]);
  const turn = { x: 0, y: 0 };
  const drop = { x: 0, y: 0, vx: 0, vy: 0 };
  const lit = new Map<number, number>();
  let time = 0;
  let entered = still ? 1 : 0;
  let slow = 0;

  const set = (i: number, x: number, y: number, z: number, r: number) =>
    balls.set([x, y, z, r], i * 4);

  const hive: Hive = {
    job: 0,
    active: 0,
    paused: false,
    frame(dt) {
      if (lost) return;
      const covered = sheet.getBoundingClientRect().top <= 0;
      const box = stage.getBoundingClientRect();
      // 0 when the gate enters the screen, 1 when it reaches the top.
      const s = still
        ? 0
        : Math.max(0, 1 - gate.getBoundingClientRect().top / innerHeight);
      canvas.style.visibility =
        covered || (still && box.bottom < 0) ? "hidden" : "";
      if (canvas.style.visibility) return;

      // Drop resolution when the machine cannot keep up.
      slow = dt > 0.024 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 30 && quality > 0.5) {
        quality = Math.max(0.5, quality * 0.8);
        slow = 0;
        resize();
      }

      const step = Math.min(dt, 0.05);
      if (!hive.paused) time += step;
      entered = Math.min(1, entered + step / 1.6);

      // The symbol fills its place in the page and scrolls with it.
      const k = (box.height * 0.84) / 2.4;
      const h = height / (2 * k);
      const far = h * FOCAL;
      const arrive = 1 - Math.pow(1 - entered, 4);

      const merge = smooth(0.4, 0.95, s);
      const job = hive.job;
      const x = (box.left + box.width / 2 - width / 2) / k;
      const y =
        (height / 2 - box.top - box.height / 2) / k +
        Math.sin(time * 0.7) * 0.04;
      const seen = Math.abs(y) < h + 1.6;

      const px = (pointer.x - width / 2) / k;
      const py = (height / 2 - pointer.y) / k;
      const close = pointer.seen && Math.hypot(px - x, py - y) < 1.9;
      pointer.on = mix(pointer.on, close ? 1 : 0, Math.min(1, step * 5));
      const ease = Math.min(1, step * 4);
      turn.x = mix(
        turn.x,
        pointer.on * clamp(0.5 + (px - x) / 8) - pointer.on * 0.5,
        ease,
      );
      turn.y = mix(
        turn.y,
        pointer.on * clamp(0.5 - (py - y) / 8) - pointer.on * 0.5,
        ease,
      );

      // A drop of the hive chases the pointer and sticks to what it touches.
      if (step) {
        drop.vx = (drop.vx + (px - drop.x) * 60 * step) * Math.exp(-9 * step);
        drop.vy = (drop.vy + (py - drop.y) * 60 * step) * Math.exp(-9 * step);
        drop.x += drop.vx * step;
        drop.y += drop.vy * step;
      }

      set(0, 0, 0, 0, merge > 0.001 ? merge * 1.05 : HIDDEN);
      const spots: [number, number][] = [
        [-0.34, -0.02],
        [0, 0.14],
        [0.34, -0.02],
      ];
      for (let i = 1; i < 4; i++) {
        const glow = mix(
          lit.get(i) ?? 0,
          hive.active === i ? 1 : 0,
          Math.min(1, step * 5),
        );
        lit.set(i, glow);
        const [sx, sy] = spots[i - 1]!;
        const bx = mix(
          x,
          x + (sx * box.width) / k + Math.sin(time * 0.9 + i * 2) * 0.05,
          job,
        );
        const by = mix(
          y,
          y + (sy * box.height) / k + Math.cos(time * 0.8 + i * 3) * 0.05,
          job,
        );
        const beat = 1 + glow * (0.22 + 0.06 * Math.sin(time * 7));
        const size = 0.36 * beat * Math.sqrt(job);
        set(i, bx, by, 0, job > 0.001 ? size : HIDDEN);
        const label = labels[i - 1]!;
        label.style.transform = `translate(${width / 2 + bx * k}px, ${
          height / 2 - by * k + size * k + 14
        }px) translateX(-50%)`;
        label.style.opacity = String(smooth(0.7, 1, job));
      }
      set(
        4,
        drop.x,
        drop.y,
        0.1,
        pointer.on > 0.02 ? 0.17 * pointer.on - 0.02 : HIDDEN,
      );
      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform1f(u.uUnit, unit);
      gl.uniform1f(u.uTime, time);
      gl.uniform3f(u.uCam, 0, 0, mix(far, 1.35, smooth(0.8, 1.3, s)));
      gl.uniform3f(u.uLook, 0, 0, 0);
      gl.uniform4fv(u.uBall, balls);
      gl.uniform1fv(u.uTint, tints);
      gl.uniform1f(u.uLink, smooth(0.6, 1, job));
      gl.uniform3f(u.uLogo, x, y, 0);
      gl.uniform1f(u.uLogoOn, seen ? arrive * (1 - job) : 0);
      gl.uniform2f(
        u.uTurn,
        turn.x * 1.5 + Math.sin(time * 0.5) * 0.16 + (1 - arrive) * 2.6,
        turn.y * 0.9 + Math.cos(time * 0.4) * 0.07,
      );
      gl.uniform1f(u.uPortal, smooth(0.6, 1, s));
      gl.uniform1f(u.uInside, smooth(1.05, 1.35, s));
      gl.uniform1f(u.uDive, Math.max(0, s - 0.4) * 2.6 + time * 0.15);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() {
      removeEventListener("resize", onResize);
      removeEventListener("pointermove", onPointer);
      document.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("webglcontextlost", onLost);
    },
  };
  resize();
  return hive;
}
