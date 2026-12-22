import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Project } from "./types";
import { Icon, Mark } from "./icons";
import { linkPath } from "@the-hive/ui/link.ts";

const PURPLE = "#7868C6";
const BLUE = "#75BCE8";
const MAX_PROJECTS = 5;

type Node = {
  id: string;
  kind: "hub" | "runner" | "idle" | "agent" | "project" | "add";
  label: string;
  sub?: string;
  x: number;
  y: number;
  r: number;
  color?: string;
  linked?: boolean;
  open: () => void;
};
// Position, scale (s) and their speeds. `wait` delays the entrance.
type Body = {
  x: number;
  y: number;
  s: number;
  vx: number;
  vy: number;
  vs: number;
  wait: number;
};

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function layout(
  size: { w: number; h: number },
  projects: Project[],
  status: string,
  open: (area: string) => void,
  onAdd: () => void,
): Node[] {
  const { w } = size;
  const H = size.h - 104; // the composer covers the bottom
  const k = Math.max(0.7, Math.min(1.25, w / 700, H / 330));
  const hub = { x: w / 2, y: H * 0.46 };
  const running = status === "running";
  const shown = projects.slice(0, MAX_PROJECTS);
  const right: Node[] = shown.map((p, i) => ({
    id: `project:${p.id}`,
    kind: "project",
    label: p.name,
    x: 0,
    y: 0,
    r: 24 * k,
    color: i % 2 ? BLUE : PURPLE,
    linked: true,
    open: () => open("Projects"),
  }));
  if (projects.length > MAX_PROJECTS)
    right.push({
      id: "more",
      kind: "project",
      label: `${projects.length - MAX_PROJECTS} more`,
      x: 0,
      y: 0,
      r: 18 * k,
      color: PURPLE,
      linked: true,
      open: () => open("Projects"),
    });
  right.push({
    id: "add",
    kind: "add",
    label: "Add project",
    x: 0,
    y: 0,
    r: 18 * k,
    open: onAdd,
  });
  const rx = Math.min(230 * k, w / 2 - 140);
  const ry = Math.min(150 * k, H * 0.44);
  const spread = right.length === 1 ? 0 : right.length === 2 ? 26 : 56;
  right.forEach((n, i) => {
    const step = right.length === 1 ? 0 : i / (right.length - 1);
    const angle = ((-spread + 2 * spread * step) * Math.PI) / 180;
    n.x = hub.x + rx * Math.cos(angle);
    n.y = hub.y + (ry * Math.sin(angle)) / Math.sin((56 * Math.PI) / 180);
  });
  return [
    {
      id: "hub",
      kind: "hub",
      label: "This computer",
      ...hub,
      r: 54 * k,
      color: PURPLE,
      open: () => open("Settings"),
    },
    {
      id: "runner",
      kind: running ? "runner" : "idle",
      label: running ? "Runner" : `Runner ${status}`,
      x: hub.x - 112 * k,
      y: hub.y + 112 * k,
      r: 32 * k,
      color: BLUE,
      linked: running,
      open: () => open("Settings"),
    },
    ...["Lead", "Worker", "Reviewer"].map((label, i): Node => ({
      id: label,
      kind: "agent",
      label,
      sub: "Not connected",
      x: Math.max(30, hub.x - 285 * k),
      y: hub.y + (i * 66 - 104) * k,
      r: 11 * k,
      open: () => open("AI Providers and Model Router"),
    })),
    ...right,
  ];
}

export function Graph({
  projects,
  status,
  onNavigate,
  onAdd,
}: {
  projects: Project[];
  status: string;
  onNavigate: (area: string) => void;
  onAdd: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState<Node[]>([]);
  const bodies = useRef(new Map<string, Body>());
  const els = useRef(new Map<string, HTMLElement>());
  const shapes = useRef(new Map<string, SVGGElement>());
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const press = useRef({ x: 0, y: 0, moved: false });
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const dots = useRef<Float32Array>(new Float32Array(0));
  const frame = useRef(0);
  const live = useRef({ nodes: [] as Node[], leaving, paused });

  const nodes = size.w ? layout(size, projects, status, onNavigate, onAdd) : [];
  const previous = useRef<Node[]>([]);
  const ids = nodes.map((n) => n.id).join("|");
  const drawn = [...nodes, ...leaving.filter((n) => !ids.includes(n.id))];
  live.current = { nodes, leaving, paused };

  function paintDots(still: boolean) {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return false;
    const { clientWidth: w, clientHeight: h } = c;
    const dpr = devicePixelRatio || 1;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const gap = 26;
    const cols = Math.ceil(w / gap);
    const rows = Math.ceil(h / gap);
    if (dots.current.length !== cols * rows)
      dots.current = new Float32Array(cols * rows);
    const base = getComputedStyle(c).color;
    const at = still ? null : pointer.current;
    let moving = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < dots.current.length; i++) {
      const x = (i % cols) * gap + gap / 2;
      const y = Math.floor(i / cols) * gap + gap / 2;
      const near = at
        ? Math.max(0, 1 - Math.hypot(x - at.x, y - at.y) / 150)
        : 0;
      const goal = near * near * (3 - 2 * near);
      const now = dots.current[i];
      const next =
        Math.abs(goal - now) < 0.004 ? goal : now + (goal - now) * 0.16;
      dots.current[i] = next;
      if (next !== goal) moving = true;
      ctx.globalAlpha = 0.5 + next * 0.5;
      ctx.fillStyle = next < 0.06 ? base : x < w / 2 ? PURPLE : BLUE;
      ctx.beginPath();
      ctx.arc(x, y, 1 + next * 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return moving;
  }

  function step(dt: number) {
    const { nodes, leaving } = live.current;
    const hub = nodes[0];
    if (!hub) return false;
    const instant = calm();
    const held = drag.current;
    const heldBody = held && bodies.current.get(held.id);
    const heldNode = held && nodes.find((n) => n.id === held.id);
    const pull =
      heldBody && heldNode
        ? { x: heldBody.x - heldNode.x, y: heldBody.y - heldNode.y }
        : { x: 0, y: 0 };
    let moving = false;
    const gone: string[] = [];
    const all = [
      ...nodes.map((n) => ({ n, out: false })),
      ...leaving
        .filter((l) => !nodes.some((n) => n.id === l.id))
        .map((n) => ({ n, out: true })),
    ];
    for (const { n, out } of all) {
      const b = bodies.current.get(n.id);
      if (!b) continue;
      const tied =
        held && held.id !== n.id && n.linked && held.id === "hub"
          ? 0.35
          : held && n.id === "hub" && heldNode?.linked
            ? 0.08
            : 0;
      const hx = out ? hub.x : n.x + pull.x * tied;
      const hy = out ? hub.y : n.y + pull.y * tied;
      const hs = out ? 0 : 1;
      if (instant) {
        if (held?.id !== n.id) Object.assign(b, { x: hx, y: hy });
        Object.assign(b, { s: hs, vx: 0, vy: 0, vs: 0, wait: 0 });
      } else if (b.wait > 0) {
        b.wait -= dt;
        moving = true;
      } else {
        if (held?.id !== n.id) {
          b.vx += (120 * (hx - b.x) - 12 * b.vx) * dt;
          b.vy += (120 * (hy - b.y) - 12 * b.vy) * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
        }
        b.vs += (150 * (hs - b.s) - 15 * b.vs) * dt;
        b.s = Math.max(0, b.s + b.vs * dt);
        const rest =
          Math.abs(b.vx) + Math.abs(b.vy) < 0.4 &&
          Math.abs(b.vs) < 0.01 &&
          Math.abs(hs - b.s) < 0.004 &&
          (held?.id === n.id || Math.hypot(hx - b.x, hy - b.y) < 0.2);
        if (rest && held?.id !== n.id)
          Object.assign(b, { x: hx, y: hy, s: hs, vx: 0, vy: 0, vs: 0 });
        if (!rest) moving = true;
      }
      if (out && b.s < 0.03) gone.push(n.id);
    }
    if (gone.length) {
      gone.forEach((id) => bodies.current.delete(id));
      setLeaving((old) => old.filter((n) => !gone.includes(n.id)));
    }
    const h = bodies.current.get("hub");
    // Links share the hub's edge, so neighbours never cross into a sharp corner.
    const angles = all
      .filter(({ n }) => n.linked && bodies.current.has(n.id))
      .map(({ n }) => {
        const b = bodies.current.get(n.id)!;
        return { id: n.id, at: h ? Math.atan2(b.y - h.y, b.x - h.x) : 0 };
      });
    const spread = (id: string) => {
      const me = angles.find((a) => a.id === id)!;
      const gaps = angles
        .filter((a) => a !== me)
        .map((a) =>
          Math.abs(Math.atan2(Math.sin(a.at - me.at), Math.cos(a.at - me.at))),
        );
      return Math.max(0.2, Math.min(0.87, 0.42 * Math.min(Math.PI, ...gaps)));
    };
    for (const { n } of all) {
      const b = bodies.current.get(n.id);
      const el = els.current.get(n.id);
      if (!b || !el) continue;
      el.style.transform = `translate(${b.x - n.r}px, ${b.y - n.r}px)`;
      el.style.setProperty("--s", b.s.toFixed(3));
      const g = shapes.current.get(n.id);
      if (!g || !h) continue;
      const [gradient, path, line] = Array.from(g.children);
      const r = n.r * Math.min(1, b.s);
      const d = Math.hypot(b.x - h.x, b.y - h.y) || 1;
      path.setAttribute(
        "d",
        linkPath(h, hub.r * Math.min(1, h.s), b, r, spread(n.id)),
      );
      const ends = { x1: h.x, y1: h.y, x2: b.x, y2: b.y };
      for (const [name, v] of Object.entries(ends))
        gradient.setAttribute(name, String(v));
      const a = Math.min(1, hub.r / d);
      const z = Math.max(a, 1 - r / d);
      const at = (t: number) => ({
        x: h.x + (b.x - h.x) * t,
        y: h.y + (b.y - h.y) * t,
      });
      line.setAttribute("x1", String(at(a).x));
      line.setAttribute("y1", String(at(a).y));
      line.setAttribute("x2", String(at(z).x));
      line.setAttribute("y2", String(at(z).y));
    }
    return moving;
  }

  function wake() {
    if (frame.current) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(1 / 30, Math.max(0.001, (now - last) / 1000));
      last = now;
      const moving = step(dt);
      const glowing = paintDots(live.current.paused || calm());
      frame.current = moving || glowing ? requestAnimationFrame(tick) : 0;
    };
    frame.current = requestAnimationFrame(tick);
  }

  useLayoutEffect(() => {
    const el = host.current!;
    const resize = new ResizeObserver(() =>
      setSize({ w: el.clientWidth, h: el.clientHeight }),
    );
    resize.observe(el);
    const theme = new MutationObserver(() => wake());
    theme.observe(document.documentElement, {
      attributeFilter: ["data-theme"],
    });
    return () => {
      resize.disconnect();
      theme.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, []);

  // Give new nodes a body inside the hub, and send removed ones back to it.
  useLayoutEffect(() => {
    if (!nodes.length) return;
    const first = bodies.current.size === 0;
    nodes.forEach((n, i) => {
      if (!bodies.current.has(n.id))
        bodies.current.set(n.id, {
          x: nodes[0].x,
          y: nodes[0].y,
          s: 0,
          vx: 0,
          vy: 0,
          vs: 0,
          wait: first && i ? 0.18 + i * 0.07 : 0,
        });
    });
    const out = previous.current.filter(
      (p) => !nodes.some((n) => n.id === p.id),
    );
    previous.current = nodes;
    if (out.length) setLeaving((old) => [...old, ...out]);
    wake();
  }, [ids]);
  useEffect(() => wake(), [size, status, paused, leaving]);

  const local = (e: React.PointerEvent) => {
    const box = host.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const release = () => {
    drag.current = null;
    wake();
  };

  return (
    <div
      className="graph"
      ref={host}
      onPointerMove={(e) => {
        pointer.current = local(e);
        wake();
      }}
      onPointerLeave={() => {
        pointer.current = null;
        wake();
      }}
    >
      <canvas className="graph-dots" ref={canvas} aria-hidden="true" />
      <svg className="graph-links" aria-hidden="true">
        {drawn
          .filter((n) => n.linked)
          .map((n) => (
            <g
              key={n.id}
              ref={(g) => {
                if (g) shapes.current.set(n.id, g);
                else shapes.current.delete(n.id);
              }}
            >
              <linearGradient
                id={`link-${n.id}`}
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0.3" stopColor={PURPLE} />
                <stop offset="0.85" stopColor={n.color} />
              </linearGradient>
              <path fill={`url("#link-${n.id}")`} />
              <line
                className="flow"
                pathLength={1}
                visibility={
                  status === "running" && !paused ? "visible" : "hidden"
                }
              />
            </g>
          ))}
      </svg>
      {drawn.map((n) => (
        <button
          key={n.id}
          ref={(el) => {
            if (el) els.current.set(n.id, el);
            else els.current.delete(n.id);
          }}
          className={`node node-${n.kind}`}
          aria-label={n.sub ? `${n.label}, ${n.sub}` : n.label}
          style={{ width: n.r * 2, height: n.r * 2 }}
          onPointerDown={(e) => {
            if (e.button) return;
            const b = bodies.current.get(n.id);
            if (!b) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const p = local(e);
            press.current = { ...p, moved: false };
            drag.current = { id: n.id, dx: b.x - p.x, dy: b.y - p.y };
          }}
          onPointerMove={(e) => {
            const held = drag.current;
            const b = bodies.current.get(n.id);
            if (held?.id !== n.id || !b) return;
            const p = local(e);
            if (Math.hypot(p.x - press.current.x, p.y - press.current.y) > 4)
              press.current.moved = true;
            if (!press.current.moved) return;
            Object.assign(b, {
              x: p.x + held.dx,
              y: p.y + held.dy,
              vx: 0,
              vy: 0,
            });
            wake();
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onClick={(e) => {
            // detail is 0 for a keyboard click, which never follows a drag.
            if (e.detail && press.current.moved) return;
            n.open();
          }}
        >
          <span
            className={`node-circle${n.color === PURPLE ? " on-dark" : ""}`}
            style={{ background: n.kind === "idle" ? undefined : n.color }}
          >
            {n.kind === "hub" ? (
              <Mark light />
            ) : n.kind === "agent" ? null : (
              <Icon
                name={
                  n.kind === "add"
                    ? "Plus"
                    : n.kind === "project"
                      ? "Projects"
                      : "Runner"
                }
              />
            )}
          </span>
          <span className="node-text">
            <b>{n.label}</b>
            {n.sub && <small>{n.sub}</small>}
          </span>
        </button>
      ))}
      <button
        className="icon-button small graph-pause"
        aria-label={paused ? "Resume motion" : "Pause motion"}
        onClick={() => setPaused(!paused)}
      >
        <Icon name={paused ? "Play" : "Pause"} />
      </button>
    </div>
  );
}
