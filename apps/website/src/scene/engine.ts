import { setup, uploadText } from "@the-hive/ui/glass.ts";
import { BALLS } from "@the-hive/ui/shader.ts";

const FOCAL = 2.4;
const HIDDEN = -2;
// Room around the headline for the glass to turn clear in.
const PAD = 56;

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
  title: HTMLElement,
  finale: HTMLElement,
  finaleTitle: HTMLElement,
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
  const qualityFloor = Math.min(0.75 * devicePixelRatio, 1);
  let quality = Math.min(devicePixelRatio, 2);
  let unit = 1;
  // The headline the glass bends right now, and where it sits in the page.
  let drawn: HTMLElement | null = null;
  let titleTop = 0;
  let titleBox: [number, number, number, number] = [0, 0, 1, 1];

  const drawTitle = (title: HTMLElement) => {
    drawn = title;
    const box = title.getBoundingClientRect();
    const wide = box.width + PAD * 2;
    const high = box.height + PAD * 2;
    const scale = Math.min(2, 2048 / Math.max(wide, high));
    const page = document.createElement("canvas");
    page.width = Math.ceil(wide * scale);
    page.height = Math.ceil(high * scale);
    const ctx = page.getContext("2d")!;
    const style = getComputedStyle(title);
    // Red holds the words, green how close they are.
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, page.width, page.height);
    ctx.globalCompositeOperation = "lighter";
    ctx.scale(scale, scale);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.letterSpacing = style.letterSpacing;
    ctx.textBaseline = "alphabetic";
    for (const line of title.querySelectorAll<HTMLElement>("[data-line]")) {
      const b = line.getBoundingClientRect();
      const m = ctx.measureText(line.textContent);
      const base =
        (line.firstElementChild!.clientHeight +
          m.fontBoundingBoxAscent -
          m.fontBoundingBoxDescent) /
        2;
      const left = b.left - box.left + PAD;
      const top = b.top - box.top + PAD;
      ctx.fillStyle = "#f00";
      ctx.shadowColor = "transparent";
      ctx.fillText(line.textContent, left, top + base);
      // Only the soft shadow lands on the page, the box stays outside it.
      ctx.fillStyle = ctx.shadowColor = "#0f0";
      ctx.shadowOffsetX = page.width * 2;
      ctx.shadowBlur = PAD * 0.8 * scale;
      ctx.fillRect(left - (page.width * 2) / scale, top, b.width, b.height);
    }
    uploadText(gl, page);
    titleTop = box.top + scrollY - PAD;
    titleBox = [box.left - PAD, box.top - PAD, wide, high];
  };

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
    drawn = null;
    if (still) hive.frame(0);
  };

  const pointer = { x: 0, y: 0, on: 0, seen: false };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    // Keep the drop and the bright dots off the controls.
    pointer.seen = !(e.target as Element).closest("a, form, header");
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
  const tints = new Float32Array([0.35, 0, 1, 0.1, 1, 0, 1, 0]);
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
      const page = sheet.getBoundingClientRect();
      const last = page.bottom < innerHeight;
      // The dive ends where the first slab reaches the middle of the screen.
      const s = still || last ? 0 : (scrollY / innerHeight) * 1.7;
      canvas.style.visibility =
        (page.top <= 0 && !last) ||
        (still && !last && scrollY > innerHeight * 0.9)
          ? "hidden"
          : "";
      if (canvas.style.visibility) return;
      if (drawn !== (last ? finaleTitle : title))
        drawTitle(last ? finaleTitle : title);
      // At the end of the page the symbol pours together again.
      const room = finale.getBoundingClientRect();
      const gather =
        still || !last
          ? 1
          : smooth(0.3, 0.95, (innerHeight - room.top) / room.height);

      // Drop resolution when the machine cannot keep up.
      slow = dt > 0.024 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 30 && quality > qualityFloor) {
        quality = Math.max(qualityFloor, quality * 0.8);
        slow = 0;
        resize();
      }

      const step = Math.min(dt, 0.05);
      if (!hive.paused) time += step;
      entered = Math.min(1, entered + step / 1.6);

      const tall = width / height < 0.8;
      const far = tall ? (last ? 10 : 10.4) : last ? 4.4 : 5.2;
      const h = far / FOCAL;
      const w = (h * width) / height;
      const arrive = 1 - Math.pow(1 - entered, 4);

      const merge = smooth(0.08, 0.8, s);
      const calm = 1 - merge;
      const job = last ? 1 - gather : hive.job * calm;
      const home: [number, number] = last
        ? tall
          ? [w * 0.1, h * 0.52]
          : [w * 0.57, 0]
        : tall
          ? [w * 0.42, h * 0.17]
          : [w * 0.62, h * 0.2];
      const x = mix(home[0], 0, merge);
      const y = mix(home[1], 0, merge) + Math.sin(time * 0.7) * 0.05 * calm;

      pointer.on = mix(pointer.on, pointer.seen ? 1 : 0, Math.min(1, step * 5));
      const px = ((pointer.x * 2 - width) / height) * h;
      const py = (1 - (pointer.y * 2) / height) * h;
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

      set(
        0,
        x,
        y,
        0, // Small enough to pass between the texts, then full size for the dive.
        merge > 0.001 ? merge * mix(0.72, 1.05, smooth(0.9, 1.5, s)) : HIDDEN,
      );
      const spots: [number, number][] = tall
        ? [
            [-0.6, 0.19],
            [0, 0.12],
            [0.6, 0.19],
          ]
        : [
            [0.2, -0.2],
            [0.51, 0.1],
            [0.84, 0.44],
          ];
      for (let i = 1; i < 4; i++) {
        const glow = mix(
          lit.get(i) ?? 0,
          hive.active === i ? 1 : 0,
          Math.min(1, step * 5),
        );
        lit.set(i, glow);
        const [sx, sy] = spots[i - 1]!;
        const bx = mix(x, sx * w + Math.sin(time * 0.9 + i * 2) * 0.08, job);
        const by = mix(y, sy * h + Math.cos(time * 0.8 + i * 3) * 0.08, job);
        const beat = 1 + glow * (0.22 + 0.06 * Math.sin(time * 7));
        const size = 0.36 * beat * Math.sqrt(job);
        set(i, bx, by, 0, job > 0.001 ? size : HIDDEN);
        const label = labels[i - 1]!;
        const k = height / (2 * h);
        label.style.transform = `translate(${width / 2 + bx * k}px, ${
          height / 2 - by * k + size * k + 14
        }px) translateX(-50%)`;
        label.style.opacity = last ? "0" : String(smooth(0.7, 1, job));
      }
      set(
        4,
        drop.x,
        drop.y,
        0.1,
        pointer.on > 0.02 ? 0.17 * pointer.on * calm - 0.02 : HIDDEN,
      );
      for (let i = 5; i < BALLS; i++) {
        const t = time * (0.34 + i * 0.05) + i * 2.1;
        const reach = (i === 6 ? 1.75 : 1.45) * arrive;
        set(
          i,
          x + Math.cos(t) * reach,
          y + Math.sin(t * 1.2) * reach * 0.85,
          Math.sin(t) * 0.7,
          calm * (1 - job) > 0.02
            ? (0.1 + (i % 3) * 0.05) * calm * arrive * (1 - job)
            : HIDDEN,
        );
      }

      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform1f(u.uUnit, unit);
      gl.uniform1f(u.uTime, time);
      gl.uniform3f(u.uCam, 0, 0, mix(far, 1.35, smooth(0.95, 1.8, s)));
      gl.uniform3f(u.uLook, 0, 0, 0);
      gl.uniform4fv(u.uBall, balls);
      gl.uniform1fv(u.uTint, tints);
      gl.uniform1f(u.uLink, smooth(0.6, 1, job));
      gl.uniform3f(u.uLogo, x, y, 0);
      gl.uniform1f(
        u.uLogoOn,
        arrive * (1 - Math.max(job, smooth(0, 0.55, merge))),
      );
      gl.uniform2f(
        u.uTurn,
        turn.x * 1.5 + Math.sin(time * 0.5) * 0.16 + (1 - arrive) * 2.6,
        turn.y * 0.9 + Math.cos(time * 0.4) * 0.07,
      );
      const top = titleTop - scrollY;
      gl.uniform4f(
        u.uTextRect,
        titleBox[0] * unit,
        top * unit,
        titleBox[2] * unit,
        titleBox[3] * unit,
      );
      gl.uniform1f(u.uTextOn, top + titleBox[3] > 0 ? 1 : 0);
      gl.uniform2f(u.uPointer, pointer.x, pointer.y);
      gl.uniform1f(u.uGlow, pointer.on);
      gl.uniform1f(u.uPortal, smooth(0.5, 1.15, s));
      gl.uniform1f(u.uInside, smooth(1.5, 1.85, s));
      gl.uniform1f(u.uDive, Math.max(0, s - 0.4) * 4.5 + time * 0.3);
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
