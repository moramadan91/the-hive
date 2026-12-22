"use client";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { linkPath } from "@the-hive/ui/link.ts";
import styles from "./network.module.css";

const PURPLE = "#7868C6";
const BLUE = "#75BCE8";
const FOLDER =
  "M3 7.5A2.5 2.5 0 0 1 5.5 5h3.2l2.3 2.5h7.5A2.5 2.5 0 0 1 21 10v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17z";
const CHIP =
  "M7 7h10v10H7zM10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5";

// The hub is first: every other circle hangs from it.
const nodes = [
  { name: "This computer", color: PURPLE },
  { name: "Runner", color: BLUE },
  ...["storefront", "mobile-app", "docs-site", "api-server", "design-kit"].map(
    (name, i) => ({ name, color: i % 2 ? BLUE : PURPLE }),
  ),
];

type Spot = { x: number; y: number; r: number };
type Body = Spot & { s: number; vx: number; vy: number; vs: number };

function layout(w: number, h: number): Spot[] {
  const small = w < 560;
  const k = small ? 0.72 : Math.min(1.3, w / 860, h / 440);
  const hub = small
    ? { x: 76, y: h * 0.4, r: 44 }
    : { x: w * 0.4, y: h * 0.47, r: 62 * k };
  const runner = small
    ? { x: 76, y: h * 0.78, r: 28 }
    : { x: hub.x - 170 * k, y: hub.y + 108 * k, r: 36 * k };
  return [
    hub,
    runner,
    ...nodes.slice(2).map((_, i) => {
      const angle = ((i - 2) * 28 * Math.PI) / 180;
      const reach = small ? w - 200 : Math.min(320 * k, w * 0.36);
      return {
        x:
          hub.x +
          reach * (small ? 0.7 + 0.3 * Math.cos(angle) : Math.cos(angle)),
        y: h * (small ? 0.5 : 0.48) + ((i - 2) / 2) * h * 0.37,
        r: small ? 22 : 28 * k,
      };
    }),
  ];
}

/** The project map of the app, with sample projects, to pull around. */
export function Network() {
  const host = useRef<HTMLDivElement>(null);
  const links = useRef<SVGSVGElement>(null);
  const wake = useRef(() => {});
  const bodies = useRef<Body[]>([]);
  const held = useRef<{ i: number; dx: number; dy: number } | null>(null);
  const still = useRef(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const el = host.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const buttons = [...el.querySelectorAll<HTMLElement>("[data-node]")];
    const shapes = [...links.current!.querySelectorAll("g")];
    let spots: Spot[] = [];
    let seen = false;
    let out = false;
    let frame = 0;
    let last = 0;

    const tick = (now: number) => {
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      const quiet = still.current || calm.matches;
      const grip = held.current;
      let moving = !!grip || !quiet;
      bodies.current.forEach((b, i) => {
        const spot = spots[i]!;
        b.r = spot.r;
        const sway = quiet ? 0 : 4;
        let x = spot.x + Math.sin(now / 1300 + i * 2) * sway;
        let y = spot.y + Math.cos(now / 1500 + i * 3) * sway;
        if (grip && grip.i !== i) {
          // What is tied to the held circle leans after it.
          const pull = grip.i === 0 ? 0.35 : i === 0 ? 0.08 : 0;
          x += (bodies.current[grip.i]!.x - spots[grip.i]!.x) * pull;
          y += (bodies.current[grip.i]!.y - spots[grip.i]!.y) * pull;
        }
        if (calm.matches) {
          if (grip?.i !== i) Object.assign(b, { x, y });
          b.s = 1;
          return;
        }
        if (grip?.i !== i) {
          b.vx += (120 * (x - b.x) - 12 * b.vx) * dt;
          b.vy += (120 * (y - b.y) - 12 * b.vy) * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
        }
        b.vs += (110 * (1 - b.s) - 15 * b.vs) * dt;
        b.s += b.vs * dt;
        if (Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(x - b.x) > 0.3)
          moving = true;
      });
      const hub = bodies.current[0]!;
      bodies.current.forEach((b, i) => {
        const button = buttons[i]!;
        button.style.width = button.style.height = `${b.r * 2}px`;
        button.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px) scale(${b.s})`;
        if (!i) return;
        const [gradient, path, line] = shapes[i - 1]!.children;
        path!.setAttribute(
          "d",
          linkPath(hub, hub.r * hub.s, b, b.r * b.s, i === 1 ? 0.6 : 0.24),
        );
        for (const part of [gradient!, line!]) {
          part.setAttribute("x1", String(hub.x));
          part.setAttribute("y1", String(hub.y));
          part.setAttribute("x2", String(b.x));
          part.setAttribute("y2", String(b.y));
        }
      });
      frame = seen && moving ? requestAnimationFrame(tick) : 0;
    };
    wake.current = () => {
      if (frame || !out) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const size = new ResizeObserver(() => {
      spots = layout(el.clientWidth, el.clientHeight);
      const hub = spots[0]!;
      if (!bodies.current.length)
        bodies.current = spots.map((p) => ({
          ...hub,
          r: p.r,
          s: 0,
          vx: 0,
          vy: 0,
          vs: 0,
        }));
      wake.current();
    });
    size.observe(el);
    // The circles pour out of the hub the first time the map is in view.
    const view = new IntersectionObserver(
      ([entry]) => {
        seen = entry!.isIntersecting;
        out ||= entry!.intersectionRatio >= 0.35;
        if (seen) wake.current();
      },
      { threshold: [0, 0.35] },
    );
    view.observe(el);
    return () => {
      size.disconnect();
      view.disconnect();
      cancelAnimationFrame(frame);
      wake.current = () => {};
    };
  }, []);

  const at = (e: PointerEvent) => {
    const box = host.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const release = () => {
    held.current = null;
    wake.current();
  };
  const grab = (e: PointerEvent, i: number) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e);
    const b = bodies.current[i]!;
    held.current = { i, dx: b.x - p.x, dy: b.y - p.y };
    wake.current();
  };
  const drag = (e: PointerEvent) => {
    const p = at(e);
    host.current!.style.setProperty("--x", `${p.x}px`);
    host.current!.style.setProperty("--y", `${p.y}px`);
    const grip = held.current;
    if (!grip) return;
    Object.assign(bodies.current[grip.i]!, {
      x: p.x + grip.dx,
      y: p.y + grip.dy,
      vx: 0,
      vy: 0,
    });
  };
  // Arrow keys pull a circle too. It springs back when the key is let go.
  const nudge = (e: KeyboardEvent, i: number) => {
    const way = {
      ArrowLeft: [-24, 0],
      ArrowRight: [24, 0],
      ArrowUp: [0, -24],
      ArrowDown: [0, 24],
    }[e.key];
    if (!way) return;
    e.preventDefault();
    const b = bodies.current[i]!;
    held.current = { i, dx: 0, dy: 0 };
    b.x += way[0]!;
    b.y += way[1]!;
    wake.current();
  };

  return (
    <div
      ref={host}
      className={`${styles.map} ${paused ? styles.still : ""}`}
      role="group"
      aria-label="Map of sample projects linked to this computer"
      onPointerMove={drag}
    >
      <svg ref={links} className={styles.links} aria-hidden="true">
        {nodes.slice(1).map((n, i) => (
          <g key={n.name}>
            <linearGradient id={`map-${i}`} gradientUnits="userSpaceOnUse">
              <stop offset="0.3" stopColor={PURPLE} />
              <stop offset="0.85" stopColor={n.color} />
            </linearGradient>
            <path fill={`url(#map-${i})`} />
            <line pathLength={1} />
          </g>
        ))}
      </svg>
      {nodes.map((n, i) => (
        <button
          key={n.name}
          type="button"
          data-node
          className={`${styles.node} ${n.color === BLUE ? styles.dark : ""} ${i > 1 ? styles.beside : i ? "" : styles.hub}`}
          style={{ background: n.color }}
          onPointerDown={(e) => grab(e, i)}
          onPointerUp={release}
          onPointerCancel={release}
          onKeyDown={(e) => nudge(e, i)}
          onKeyUp={release}
          onBlur={release}
        >
          {i ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={i === 1 ? CHIP : FOLDER} />
            </svg>
          ) : (
            <svg viewBox="0 0 296.6 446.1" fill="#fff" aria-hidden="true">
              <path
                fill="#a9dcf7"
                d="M0 0L65.8 0L65.8 76.67C65.8 111.98 71.43 144.96 88.02 169.95C102.86 192.31 120.91 204.98 138.77 204.98L148.3 204.98C180.35 204.98 204.98 229.62 204.98 261.67C204.98 293.71 180.35 318.35 148.3 318.35C116.25 318.35 91.62 293.71 91.62 261.67C91.62 255.26 93.69 248 93.69 241.2C93.69 209.39 62.81 182.88 33.16 182.88C27.31 182.88 17.62 181.92 0 191.3L0 0Z"
              />
              <path d="M0 446.1L0 261.55C0 251.68 2.4 229.91 6.43 219.19C12.78 202.27 29.21 200.6 33.77 200.6C53.05 200.6 71.41 213.59 71.41 229.51C71.41 234.81 65.8 247.34 65.8 264.94L65.8 446.1L0 446.1Z" />
              <path d="M230.9 446.1L230.9 264.54C230.9 201.76 181.6 179.36 149.94 179.36C135.21 179.36 134.89 180.81 124.89 182.25C108.48 176.79 98.48 158.81 98.48 144.97C98.48 130.69 108.71 122.27 120.68 119.58C130.61 117.35 139.28 116.02 152.93 116.02C228.85 116.02 296.55 173.85 296.55 262.46L296.55 446.1L230.9 446.1Z" />
            </svg>
          )}
          <span className={styles.label}>{n.name}</span>
        </button>
      ))}
      <button
        type="button"
        className={styles.pause}
        aria-label={paused ? "Play map motion" : "Pause map motion"}
        onClick={() => {
          still.current = !paused;
          setPaused(!paused);
          wake.current();
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path
            fill="currentColor"
            d={paused ? "M4 2.5v11l9-5.5z" : "M4 3h3v10H4zM9 3h3v10H9z"}
          />
        </svg>
      </button>
    </div>
  );
}
