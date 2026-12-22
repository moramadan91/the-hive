"use client";
import { useEffect, useRef } from "react";
import { BLUE_PATH, HEIGHT, PURPLE_PATHS, WIDTH } from "./symbol.ts";

export type JoinState = "idle" | "working" | "error" | "joined";

const HUB = { x: 240, y: 186, r: 62 };
const YOU = { x: 240, r: 36 };
const CELLS = [
  { x: 88, y: 118, r: 24, blue: true },
  { x: 178, y: 46, r: 17, blue: false },
  { x: 334, y: 58, r: 22, blue: true },
  { x: 408, y: 170, r: 28, blue: false },
];

type Cell = { x: number; y: number; r: number };

/**
 * The link of the brand pattern between two cells. `reach` is how far each side
 * stretches towards the other, `hold` how thick the finished link is.
 */
export function neckPath(a: Cell, b: Cell, reach: number, hold: number) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const gap = d - a.r - b.r;
  const ux = (b.x - a.x) / d;
  const uy = (b.y - a.y) / d;
  const side = (s: number, r: number) => {
    const from = r * 0.6;
    const u = (s - from) / (r + (gap / 2) * reach - from);
    return u >= 1 ? 0 : r * 0.8 * Math.pow(1 - Math.max(0, u), 2.4);
  };
  const left: string[] = [];
  const right: string[] = [];
  const steps = 32;
  for (let i = 0; i <= steps; i++) {
    const s = a.r * 0.6 + ((d - a.r * 0.6 - b.r * 0.6) * i) / steps;
    const w = Math.max(side(s, a.r), side(d - s, b.r), hold);
    const x = a.x + ux * s;
    const y = a.y + uy * s;
    left.push(`${(x - uy * w).toFixed(1)} ${(y + ux * w).toFixed(1)}`);
    right.unshift(`${(x + uy * w).toFixed(1)} ${(y - ux * w).toFixed(1)}`);
  }
  return `M${left.join("L")}L${right.join("L")}Z`;
}

const REST: Record<JoinState, { y: number; reach: number; hold: number }> = {
  idle: { y: 404, reach: 0, hold: 0 },
  error: { y: 412, reach: 0, hold: 0 },
  working: { y: 372, reach: 0.72, hold: 0 },
  joined: { y: 346, reach: 1, hold: 7 },
};

/** Your cell waits outside the hive, reaches for it, and joins on sign-in. */
export function JoinScene({
  state,
  letter,
  onJoined,
}: {
  state: JoinState;
  letter: string;
  onJoined?: () => void;
}) {
  const root = useRef<SVGSVGElement>(null);
  const live = useRef({ state, onJoined });
  live.current = { state, onJoined };

  useEffect(() => {
    const svg = root.current!;
    const you = svg.querySelector<SVGGElement>("[data-you]")!;
    const neck = svg.querySelector<SVGPathElement>("[data-neck]")!;
    const pulse = svg.querySelector<SVGCircleElement>("[data-pulse]")!;
    const cells = [...svg.querySelectorAll<SVGGElement>("[data-cell]")];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = { ...REST[live.current.state], v: 0, x: 0, vx: 0 };
    let was: JoinState | null = null;
    let since = 0;
    let time = 0;
    let told = false;
    let last = performance.now();
    let id = 0;

    const frame = (at: number) => {
      const dt = Math.min(0.033, (at - last) / 1000);
      last = at;
      time += dt;
      since += dt;
      const { state, onJoined } = live.current;
      if (state !== was) {
        if (state === "error" && was === "working") now.vx = 420;
        was = state;
        since = 0;
        told = false;
      }
      const rest = REST[state];
      const pull = state === "working" ? Math.sin(time * 4.2) : 0;
      const float = state === "idle" ? Math.sin(time * 1.4) * 5 : 0;
      const y = rest.y + float + pull * 9;
      if (still) {
        Object.assign(now, rest, { x: 0 });
      } else {
        now.v = (now.v + (y - now.y) * 150 * dt) * Math.exp(-13 * dt);
        now.y += now.v * dt;
        now.vx = (now.vx - now.x * 900 * dt) * Math.exp(-9 * dt);
        now.x += now.vx * dt;
        const k = 1 - Math.exp(-(state === "joined" ? 16 : 7) * dt);
        now.reach += (rest.reach - pull * 0.16 - now.reach) * k;
        now.hold += ((now.reach > 0.9 ? rest.hold : 0) - now.hold) * k;
      }
      const at2 = { x: YOU.x + now.x, y: now.y, r: YOU.r };
      you.setAttribute("transform", `translate(${at2.x} ${at2.y})`);
      neck.setAttribute("d", neckPath(HUB, at2, now.reach, now.hold));

      // On joining, one beat runs from your cell through the whole hive.
      const beat = state === "joined" && !still ? since : -1;
      const p = Math.min(1, Math.max(0, (beat - 0.2) / 0.3));
      pulse.setAttribute("cy", String(at2.y + (HUB.y - at2.y) * p));
      pulse.setAttribute("opacity", beat > 0.2 && p < 1 ? "0.9" : "0");
      cells.forEach((cell, i) => {
        const t = beat - (i === 0 ? 0.48 : 0.56 + i * 0.06);
        const swell =
          t > 0 && t < 0.5 ? Math.sin((t / 0.5) * Math.PI) * 0.16 : 0;
        const c = i === 0 ? HUB : CELLS[i - 1]!;
        cell.setAttribute(
          "transform",
          `translate(${c.x} ${c.y}) scale(${1 + swell})`,
        );
      });
      if (state === "joined" && !told && since > (still ? 0.1 : 1.15)) {
        told = true;
        onJoined?.();
      }
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, []);

  const mark = 66 / HEIGHT;
  const first = REST[state];
  return (
    <svg
      ref={root}
      className="join-scene"
      data-state={state}
      viewBox="40 16 412 448"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="join-neck"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1={HUB.y + HUB.r}
          x2="0"
          y2="330"
        >
          <stop stopColor="#7868c6" />
          <stop offset="1" stopColor="#75bce8" />
        </linearGradient>
        {CELLS.map((c, i) => (
          <linearGradient
            key={i}
            id={`join-${i}`}
            gradientUnits="userSpaceOnUse"
            x1={HUB.x}
            y1={HUB.y}
            x2={c.x}
            y2={c.y}
          >
            <stop offset="0.3" stopColor="#7868c6" />
            <stop offset="0.8" stopColor={c.blue ? "#75bce8" : "#7868c6"} />
          </linearGradient>
        ))}
      </defs>
      {CELLS.map((c, i) => (
        <path key={i} d={neckPath(HUB, c, 1, 5)} fill={`url(#join-${i})`} />
      ))}
      <path
        data-neck=""
        d={neckPath(HUB, { x: YOU.x, y: first.y, r: YOU.r }, first.reach, 0)}
        fill="url(#join-neck)"
      />
      <circle data-pulse="" cx={YOU.x} r="4" fill="#fff" opacity="0" />
      <g data-cell="" transform={`translate(${HUB.x} ${HUB.y})`}>
        <circle r={HUB.r} fill="#7868c6" />
        <g
          transform={`scale(${mark}) translate(${-WIDTH / 2} ${-HEIGHT / 2})`}
          fill="#fff"
        >
          <path d={BLUE_PATH} fill="#cfeafb" />
          {PURPLE_PATHS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </g>
      {CELLS.map((c, i) => (
        <g key={i} data-cell="" transform={`translate(${c.x} ${c.y})`}>
          <circle r={c.r} fill={c.blue ? "#75bce8" : "#7868c6"} />
        </g>
      ))}
      <g data-you="" transform={`translate(${YOU.x} ${first.y})`}>
        <circle r={YOU.r} fill="#75bce8" />
        <text
          y="1"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="30"
          fontWeight="500"
          fill="#0e1a24"
        >
          {letter.slice(0, 1).toUpperCase()}
        </text>
      </g>
    </svg>
  );
}
