import { useEffect, useRef } from "react";

const PURPLE = "#7868C6";
const BLUE = "#75BCE8";
const GAP = 26;
const REACH = 150;
// Dots this close to a word stay dark, so the word is easy to read.
const CLEAR = 30;

type Box = { left: number; top: number; right: number; bottom: number };
const away = (b: Box, x: number, y: number) =>
  Math.hypot(
    Math.max(b.left - x, 0, x - b.right),
    Math.max(b.top - y, 0, y - b.bottom),
  );

/** The lines of text around a point of the window. */
function wordsNear(root: Element, x: number, y: number) {
  const boxes: Box[] = [];
  const near = (b: Box) => away(b, x, y) < REACH + CLEAR;
  const walk = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    (node) => {
      if (!(node instanceof Element))
        return node.nodeValue?.trim()
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      // Logs, diffs and terminals cover the dots and can hold a lot of text.
      if (node.matches("pre, .xterm, canvas")) return NodeFilter.FILTER_REJECT;
      const b = node.getBoundingClientRect();
      return near(b) || !(b.width || b.height)
        ? NodeFilter.FILTER_SKIP
        : NodeFilter.FILTER_REJECT;
    },
  );
  const range = document.createRange();
  while (walk.nextNode()) {
    range.selectNodeContents(walk.currentNode);
    for (const b of range.getClientRects()) if (near(b)) boxes.push(b);
  }
  return boxes;
}

/**
 * Paints the dot grid one step closer to its goal: dots near `at` swell and
 * take the brand colors. `sizes` holds how far each dot has grown. Returns true
 * while anything still moves. Dots behind the text of `root` stay dark.
 */
export function paintDots(
  canvas: HTMLCanvasElement | null,
  sizes: { current: Float32Array },
  at: { x: number; y: number } | null,
  root: Element | null,
) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return false;
  const { clientWidth: w, clientHeight: h } = canvas;
  const dpr = devicePixelRatio || 1;
  if (
    canvas.width !== Math.round(w * dpr) ||
    canvas.height !== Math.round(h * dpr)
  ) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const cols = Math.ceil(w / GAP);
  const rows = Math.ceil(h / GAP);
  if (sizes.current.length !== cols * rows)
    sizes.current = new Float32Array(cols * rows);
  const base = getComputedStyle(canvas).color;
  const box = canvas.getBoundingClientRect();
  const words =
    at && root ? wordsNear(root, at.x + box.left, at.y + box.top) : [];
  const clear = (x: number, y: number) =>
    words.reduce(
      (least, b) => Math.min(least, away(b, x + box.left, y + box.top) / CLEAR),
      1,
    );
  // On a word, the whole light goes down too.
  const light = at ? 0.45 + 0.55 * clear(at.x, at.y) : 0;
  let moving = false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  for (let i = 0; i < sizes.current.length; i++) {
    const x = (i % cols) * GAP + GAP / 2;
    const y = Math.floor(i / cols) * GAP + GAP / 2;
    const near = at
      ? Math.max(0, 1 - Math.hypot(x - at.x, y - at.y) / REACH)
      : 0;
    const goal =
      near && near * near * (3 - 2 * near) * light * clear(x, y) ** 2;
    const now = sizes.current[i];
    const next =
      Math.abs(goal - now) < 0.004 ? goal : now + (goal - now) * 0.16;
    sizes.current[i] = next;
    if (next !== goal) moving = true;
    ctx.globalAlpha = 0.5 + next * 0.5;
    ctx.fillStyle = next < 0.06 ? base : x < w / 2 ? PURPLE : BLUE;
    ctx.beginPath();
    ctx.arc(x, y, 1 + next * 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  return moving;
}

/** The dot grid of the Command Center, behind any scrolling page. */
export function Dots() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const page = canvas.closest<HTMLElement>(".content")!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sizes = { current: new Float32Array(0) };
    let at: { x: number; y: number } | null = null;
    let id = 0;
    const tick = () => {
      id = paintDots(canvas, sizes, at, page) ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (!id) id = requestAnimationFrame(tick);
    };
    const move = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      at = { x: e.clientX - box.left, y: e.clientY - box.top };
      wake();
    };
    const leave = () => {
      at = null;
      wake();
    };
    const resized = new ResizeObserver(() => {
      canvas.style.height = `${page.clientHeight}px`;
      wake();
    });
    resized.observe(page);
    const theme = new MutationObserver(wake);
    theme.observe(document.documentElement, {
      attributeFilter: ["data-theme"],
    });
    if (!calm) {
      page.addEventListener("pointermove", move);
      page.addEventListener("pointerleave", leave);
    }
    return () => {
      cancelAnimationFrame(id);
      resized.disconnect();
      theme.disconnect();
      page.removeEventListener("pointermove", move);
      page.removeEventListener("pointerleave", leave);
    };
  }, []);
  return (
    <div className="page-dots" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
}
