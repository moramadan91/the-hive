"use client";
import { useEffect, useRef, useState } from "react";
import { setup } from "./glass.ts";
import { BALLS } from "./shader.ts";
import { BLUE_PATH, HEIGHT, PURPLE_PATHS, WIDTH } from "./symbol.ts";

export type JoinState = "idle" | "working" | "error" | "joined";

const FOCAL = 2.4;
const HIDDEN = -2;
// The round end of the blue part, and the free cell under it.
const DROP_Y = -0.21;
// `middle` and `tall` frame the scene: closer once everyone is in.
const REST: Record<
  JoinState,
  { y: number; r: number; link: number; middle: number; tall: number }
> = {
  idle: { y: -1.78, r: 0.34, link: 0, middle: -0.46, tall: 2.1 },
  error: { y: -1.92, r: 0.34, link: 0, middle: -0.46, tall: 2.1 },
  working: { y: -1.42, r: 0.32, link: 0.45, middle: -0.4, tall: 2 },
  joined: { y: -0.98, r: 0.27, link: 0.5, middle: 0, tall: 1.62 },
};

/** Your drop waits under the hive, reaches for it, and joins on sign-in. */
export function JoinScene({
  state,
  letter,
  onJoined,
}: {
  state: JoinState;
  letter: string;
  onJoined?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const you = useRef<HTMLSpanElement>(null);
  const live = useRef({ state, onJoined });
  live.current = { state, onJoined };
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    const view = canvas.current;
    const gl = view?.getContext("webgl2", { antialias: false });
    const u = gl && setup(gl);
    if (!u) setFlat(true);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = { ...REST[live.current.state], v: 0, x: 0, vx: 0 };
    const balls = new Float32Array(BALLS * 4);
    const tints = new Float32Array([0, 1, 1, 1, 0, 1, 0.1, 1]);
    let quality = Math.min(devicePixelRatio, 2);
    let slow = 0;
    let was: JoinState | null = null;
    let since = 0;
    let time = 0;
    let told = false;
    let last = performance.now();
    let id = 0;

    const paint = () => {
      if (!gl || !u || !view) return;
      const width = view.clientWidth;
      const height = view.clientHeight;
      const w = Math.round(width * quality);
      const h = Math.round(height * quality);
      if (!w || !h) return;
      if (view.width !== w || view.height !== h) {
        view.width = w;
        view.height = h;
        gl.viewport(0, 0, w, h);
      }
      // Both the symbol and the waiting drop fit, in any shape of canvas.
      const tall = Math.max(now.tall, (1.8 * height) / width);
      const { middle } = now;
      balls.fill(HIDDEN);
      const set = (i: number, ...ball: [number, number, number, number]) =>
        balls.set(ball, i * 4);
      set(1, 0, DROP_Y, 0, 0.05);
      set(2, now.x, now.y, 0, now.r);
      set(3, now.x, now.y, 0, 0.05);
      for (let i = 4; i < BALLS; i++) {
        const t = time * (0.3 + i * 0.04) + i * 2.1;
        const reach = 1.5 + (i % 2) * 0.14;
        set(
          i,
          Math.cos(t) * reach,
          0.25 + Math.sin(t * 1.2) * 1.15,
          Math.sin(t) * 0.7,
          0.11 + (i % 3) * 0.05,
        );
      }
      gl.uniform2f(u.uRes, w, h);
      gl.uniform1f(u.uUnit, quality);
      gl.uniform1f(u.uTime, time);
      gl.uniform3f(u.uCam, 0, middle, tall * FOCAL);
      gl.uniform3f(u.uLook, 0, middle, 0);
      gl.uniform4fv(u.uBall, balls);
      gl.uniform1fv(u.uTint, tints);
      gl.uniform1f(u.uLink, now.link);
      gl.uniform3f(u.uLogo, 0, 0, 0);
      gl.uniform1f(u.uLogoOn, 1);
      gl.uniform2f(
        u.uTurn,
        Math.sin(time * 0.5) * 0.16,
        Math.cos(time * 0.4) * 0.07,
      );
      gl.uniform1f(u.uClear, 1);
      // On joining, one band of light runs through the whole hive.
      gl.uniform1f(
        u.uSweep,
        was === "joined" && !still ? (since - 0.75) * 4 : -99,
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      const unit = height / (2 * tall);
      const label = you.current!;
      label.style.fontSize = `${now.r * unit}px`;
      label.style.transform = `translate(${width / 2 + now.x * unit}px, ${
        height / 2 - (now.y - middle) * unit
      }px) translate(-50%, -50%)`;
    };

    const frame = (at: number) => {
      const passed = (at - last) / 1000;
      const dt = Math.min(0.033, passed);
      last = at;
      since += dt;
      if (!still) time += dt;
      slow = passed > 0.024 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 30 && quality > 0.75) {
        quality = Math.max(0.75, quality * 0.8);
        slow = 0;
      }
      const { state, onJoined } = live.current;
      const changed = state !== was;
      if (changed) {
        if (state === "error" && was === "working") now.vx = 4;
        was = state;
        since = 0;
        told = false;
      }
      const rest = REST[state];
      if (still) Object.assign(now, rest, { x: 0 });
      else {
        const pull = state === "working" ? Math.sin(time * 4.2) : 0;
        const float = state === "idle" ? Math.sin(time * 1.4) * 0.05 : 0;
        now.v += (rest.y + float + pull * 0.08 - now.y) * 110 * dt;
        now.v *= Math.exp(-12 * dt);
        now.y += now.v * dt;
        now.vx = (now.vx - now.x * 900 * dt) * Math.exp(-9 * dt);
        now.x += now.vx * dt;
        const k = 1 - Math.exp(-7 * dt);
        now.r += (rest.r - now.r) * k;
        now.middle += (rest.middle - now.middle) * k * 0.4;
        now.tall += (rest.tall - now.tall) * k * 0.4;
        now.link += (rest.link + pull * 0.15 - now.link) * k;
      }
      if (!still || changed) paint();
      if (state === "joined" && !told && since > (still ? 0.1 : 1.3)) {
        told = true;
        onJoined?.();
      }
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    const resized = new ResizeObserver(paint);
    if (view) resized.observe(view);
    return () => {
      cancelAnimationFrame(id);
      resized.disconnect();
    };
  }, []);

  return (
    <div className="join-scene" data-state={state} aria-hidden="true">
      {flat ? (
        <svg viewBox={`-60 -60 ${WIDTH + 120} ${HEIGHT + 120}`}>
          <path d={BLUE_PATH} fill="#75bce8" />
          {PURPLE_PATHS.map((d) => (
            <path key={d} d={d} fill="#7868c6" />
          ))}
        </svg>
      ) : (
        <>
          <canvas ref={canvas} />
          <span ref={you} data-you="">
            {letter.slice(0, 1).toUpperCase()}
          </span>
        </>
      )}
    </div>
  );
}
