import { useEffect, useRef, type ReactNode } from "react";
import { setup } from "@the-hive/ui/glass.ts";
import { BALLS } from "@the-hive/ui/shader.ts";
import { SCALE, symbol, type Art, type Part } from "@the-hive/ui/symbol.ts";

// A drop: x and y in the units of the art, radius, and its color (blue is 1).
type Drop = [x: number, y: number, r: number, tint: number];
// Drops 1, 2 and 3 are joined by a liquid neck as thick as `link`.
type Scene = Art & {
  drops: (t: number) => Drop[];
  link?: (t: number) => number;
};

const tube = (d: string, half: number, blue = false): Part => ({
  d,
  tube: half,
  blue,
});
const frame = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
const wave = (t: number, speed: number, shift = 0) =>
  0.5 + 0.5 * Math.sin(t * speed + shift);
const ease = (k: number) => k * k * (3 - 2 * k);

// In every scene the hive symbol does the job of the page.
const scenes: Record<string, Scene> = {
  // The symbol is the prompt, and the cursor is a drop that types.
  Terminal: {
    width: 960,
    height: 446,
    parts: [...symbol(), tube("M430 90L570 223L430 356", 38)],
    link: () => 1,
    drops: (t) => {
      const typed = ease(
        Math.min(1, Math.max(0, 0.5 + 1.6 * Math.sin(t * 1.5))),
      );
      const end = 740 + 180 * typed;
      return [
        [660, 410, 0.12, 1],
        [end, 410, 0.12, 1],
        [end, 410, 0.12, 1],
      ];
    },
  },
  // The symbol is the page in the browser, and a drop taps on it.
  Preview: {
    width: 780,
    height: 580,
    parts: [
      tube(frame(0, 0, 780, 580, 90), 30),
      tube("M10 128H770", 17),
      ...symbol(284, 182, 0.72),
    ],
    drops: (t) => {
      const tap = ease(wave(t, 1.3));
      return [[690 + 60 * tap, 470 + 90 * tap, 0.26 + 0.04 * tap, 1]];
    },
  },
  Projects: {
    width: 760,
    height: 560,
    parts: [
      tube(
        "M0 80A80 80 0 0 1 80 0H230A60 60 0 0 1 280 26L322 84H680A80 80 0 0 1 760 164V480A80 80 0 0 1 680 560H80A80 80 0 0 1 0 480Z",
        32,
      ),
      ...symbol(272, 160, 0.72),
    ],
    drops: (t) => [[600, 20 + 26 * Math.sin(t * 1.4), 0.24, 1]],
  },
  // One goal at the symbol, shared out to three workers.
  Plans: {
    width: 960,
    height: 446,
    parts: [
      ...symbol(),
      tube("M440 223H880", 28),
      tube("M560 223C660 223 640 60 760 60H880", 28, true),
      tube("M560 223C660 223 640 386 760 386H880", 28, true),
    ],
    drops: (t) =>
      [60, 223, 386].map((y, i) => [
        890,
        y,
        0.24 + 0.09 * Math.pow(wave(t, 1.4, -i * 2.1), 4),
        (i + 1) % 2,
      ]),
  },
  "Task Queue": {
    width: 960,
    height: 446,
    parts: [
      ...symbol(),
      tube("M560 60H930", 32),
      tube("M560 223H820", 32, true),
      tube("M560 386H890", 32),
    ],
    drops: (t) =>
      [60, 223, 386].map((y, i) => [
        436,
        y,
        0.22 + 0.09 * Math.pow(wave(t, 1.6, -i * 2.1), 4),
        i % 2,
      ]),
  },
  // The symbol is on the film, and a drop runs along its progress.
  Renders: {
    width: 860,
    height: 600,
    parts: [
      tube(frame(0, 0, 860, 470, 80), 30),
      tube("M150 10V460", 17),
      tube("M710 10V460", 17),
      ...symbol(312, 133, 0.72),
      tube("M20 572H840", 24, true),
    ],
    drops: (t) => [[60 + 740 * ((t * 0.12) % 1), 572, 0.25, 0]],
  },
  // The symbol stands in the landscape, and a drop is the sun.
  Images: {
    width: 860,
    height: 600,
    parts: [
      tube(frame(0, 0, 860, 600, 90), 30),
      tube("M40 500L210 340L330 450", 24, true),
      tube("M560 450L660 350L820 500", 24, true),
      ...symbol(325, 200, 0.84),
    ],
    drops: (t) => [[690, 150 + 22 * wave(t, 0.9), 0.34, 1]],
  },
  // The symbol is under the glass, and a drop climbs the bars beside it.
  SEO: {
    width: 900,
    height: 600,
    parts: [
      tube("M20 250A230 230 0 1 1 480 250A230 230 0 1 1 20 250Z", 30),
      tube("M420 420L570 580", 34, true),
      ...symbol(163, 155, 0.72),
      tube("M650 580V430", 28),
      tube("M760 580V300", 28),
      tube("M870 580V150", 28),
    ],
    drops: (t) => {
      const k = wave(t, 0.9);
      return [[650 + 220 * k, 350 - 280 * k, 0.26, 1]];
    },
  },
  "Git and Diff": {
    width: 700,
    height: 446,
    parts: [
      ...symbol(),
      tube("M450 30V416", 28),
      tube("M450 330C450 210 660 270 660 110", 28, true),
    ],
    drops: (t) => [
      [450, 30, 0.27, 0],
      [450, 416, 0.27, 0],
      [660, 96, 0.27 + 0.05 * wave(t, 1.8), 1],
    ],
  },
  "Agent Manager": {
    width: 800,
    height: 560,
    parts: symbol(252, 57),
    link: (t) => 0.7 + 0.5 * wave(t, 1.1),
    drops: (t) => [
      [70, 130 + 30 * Math.sin(t), 0.36, 0],
      [400, 230, 0.1, 0.5],
      [730, 190 + 34 * Math.sin(t * 0.9 + 2), 0.4, 1],
      [650, 500 + 20 * Math.sin(t * 1.2 + 4), 0.24, 0],
      [130, 460 + 24 * Math.sin(t * 1.1 + 1), 0.28, 1],
    ],
  },
  // Your own key, with the symbol in its head.
  "AI Providers and Model Router": {
    width: 1000,
    height: 560,
    parts: [
      tube(frame(0, 0, 560, 560, 279), 34),
      ...symbol(174, 118, 0.72),
      tube("M590 280H980V400", 34, true),
      tube("M820 280V380", 34, true),
    ],
    drops: (t) => [[700, 120 + 30 * Math.sin(t * 1.3), 0.2, 0]],
  },
  // The bars climb to the symbol.
  Usage: {
    width: 700,
    height: 446,
    parts: [
      tube("M36 410V350", 38, true),
      tube("M156 410V240", 38),
      tube("M276 410V130", 38, true),
      ...symbol(400),
    ],
    drops: (t) => {
      const step = (t * 0.7) % 3;
      const i = Math.floor(step);
      const k = ease(step - i);
      const tops = [350, 240, 130, 350];
      const x = i === 2 ? 276 - 240 * k : 36 + 120 * (i + k);
      const y = tops[i]! + (tops[i + 1]! - tops[i]!) * k;
      return [[x, y - 100 - 90 * Math.sin(Math.PI * k), 0.2, 1 - (i % 2)]];
    },
  },
  // A plug reaches for the symbol.
  Integrations: {
    width: 980,
    height: 446,
    parts: [
      ...symbol(),
      {
        d: "M610 100H690A123 123 0 0 1 690 346H610A26 26 0 0 1 584 320V126A26 26 0 0 1 610 100Z",
      },
      tube("M490 160H600", 25, true),
      tube("M490 286H600", 25, true),
      tube("M800 223H950", 28),
    ],
    link: (t) => 1.3 * ease(wave(t, 1.2)),
    drops: (t) => {
      const near = ease(wave(t, 1.2));
      return [
        [290, 223, 0.08, 0],
        [330 + 60 * near, 223, 0.17, 1],
        [430 + 40 * near, 223, 0.08, 1],
      ];
    },
  },
  "Devices and Remote Access": {
    width: 960,
    height: 500,
    parts: [
      tube(frame(60, 0, 560, 400, 60), 28),
      tube("M0 480H690", 30),
      ...symbol(248, 67, 0.6),
      tube(frame(780, 130, 180, 350, 54), 26, true),
    ],
    link: (t) => 0.9 * wave(t, 1.4),
    drops: (t) => [
      [640, 240, 0.1, 0],
      [700 + 24 * Math.sin(t * 1.4), 240 + 16 * Math.sin(t * 2), 0.17, 0.5],
      [765, 260, 0.1, 1],
    ],
  },
};

function Emblem({ scene }: { scene: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const art = scenes[scene]!;
    const gl = canvas.getContext("webgl2", { antialias: false });
    const u = gl && setup(gl, art);
    if (!gl || !u) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let quality = Math.min(devicePixelRatio, 2);
    let slow = 0;
    let time = 1.2;
    let last = 0;
    let id = 0;
    const lean = { x: 0, y: 0, toX: 0, toY: 0 };

    const paint = () => {
      const { clientWidth: width, clientHeight: height } = canvas;
      const w = Math.round(width * quality);
      const h = Math.round(height * quality);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      const tall = Math.max(
        art.height * SCALE * 0.5 + 0.45,
        ((art.width * SCALE * 0.5 + 0.7) * height) / width,
      );
      const balls = new Float32Array(BALLS * 4).fill(-2);
      const tints = new Float32Array(BALLS);
      art.drops(time).forEach(([x, y, r, tint], i) => {
        balls.set(
          [(x - art.width / 2) * SCALE, (art.height / 2 - y) * SCALE, 0, r],
          (i + 1) * 4,
        );
        tints[i + 1] = tint;
      });
      gl.uniform2f(u.uRes, w, h);
      gl.uniform1f(u.uUnit, quality);
      gl.uniform1f(u.uTime, time);
      gl.uniform3f(u.uCam, lean.x * 1.1, 0.1 + lean.y * 0.8, tall * 2.4);
      gl.uniform3f(u.uLook, 0, 0, 0);
      gl.uniform4fv(u.uBall, balls);
      gl.uniform1fv(u.uTint, tints);
      gl.uniform1f(u.uLink, art.link?.(time) ?? 0);
      gl.uniform1f(u.uLogoOn, 1);
      gl.uniform1f(u.uClear, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const move = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      lean.toX = (e.clientX - box.left - box.width / 2) / innerWidth;
      lean.toY = (box.top + box.height / 2 - e.clientY) / innerHeight;
    };
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      const passed = last ? (now - last) / 1000 : 0;
      last = now;
      const dt = Math.min(0.033, passed);
      time += dt;
      slow = passed > 0.024 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 30 && quality > 0.75) {
        quality = Math.max(0.75, quality * 0.8);
        slow = 0;
      }
      const k = 1 - Math.exp(-4 * dt);
      lean.x += (lean.toX + 0.35 * Math.sin(time * 0.5) - lean.x) * k;
      lean.y += (lean.toY + 0.15 * Math.sin(time * 0.4) - lean.y) * k;
      paint();
    };
    const resized = new ResizeObserver(paint);
    resized.observe(canvas);
    if (!still) {
      addEventListener("pointermove", move);
      id = requestAnimationFrame(tick);
    }
    return () => {
      cancelAnimationFrame(id);
      removeEventListener("pointermove", move);
      resized.disconnect();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [scene]);
  return <canvas ref={ref} className="emblem" aria-hidden="true" />;
}

/** The words of a page next to its emblem. */
export function Stage({
  scene,
  children,
}: {
  scene: string;
  children: ReactNode;
}) {
  return (
    <div className="page-scene">
      <div className="words">{children}</div>
      <Emblem key={scene} scene={scene} />
    </div>
  );
}
