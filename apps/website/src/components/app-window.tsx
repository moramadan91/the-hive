"use client";
import { useEffect, useRef, useState } from "react";
import styles from "./app-window.module.css";

const WIDTH = 1280;
const HEIGHT = 820;

/** The real app on sample data, used by a script. See apps/desktop/src/tour.ts */
export function AppWindow() {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [live, setLive] = useState(false);
  const [near, setNear] = useState(false);
  const [seen, setSeen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [step, setStep] = useState("");
  const play = seen && !paused;
  const latest = useRef(play);
  latest.current = play;

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
    const el = box.current!;
    const load = new IntersectionObserver(
      ([entry]) => entry!.isIntersecting && setNear(true),
      { rootMargin: "100% 0px" },
    );
    const view = new IntersectionObserver(
      ([entry]) => setSeen(entry!.intersectionRatio >= 0.3),
      { threshold: [0, 0.3] },
    );
    load.observe(el);
    view.observe(el);

    // Small screens show part of the window and follow the pointer.
    const at = { x: WIDTH / 2, y: HEIGHT / 2 };
    const fit = () => {
      const scale = Math.max(el.clientWidth / WIDTH, 0.56);
      const shift = (point: number, room: number, size: number) =>
        Math.min(0, Math.max(room - size * scale, room / 2 - point * scale));
      el.style.setProperty("--scale", String(scale));
      el.style.setProperty("--x", `${shift(at.x, el.clientWidth, WIDTH)}px`);
      el.style.setProperty("--y", `${shift(at.y, el.clientHeight, HEIGHT)}px`);
    };
    const size = new ResizeObserver(fit);
    size.observe(el);
    const send = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      if (e.data.ready) {
        setLive(true);
        setStep("");
        frame.current.contentWindow!.postMessage(
          { play: latest.current },
          location.origin,
        );
      }
      if (e.data.step) setStep(e.data.step);
      if (e.data.x) {
        Object.assign(at, e.data);
        fit();
      }
    };
    addEventListener("message", send);
    return () => {
      load.disconnect();
      view.disconnect();
      size.disconnect();
      removeEventListener("message", send);
    };
  }, []);

  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ play }, location.origin);
  }, [play]);

  return (
    <figure className="shot-stage">
      <div className={`shot ${styles.window}`} ref={box}>
        <img
          src="/command-center.webp"
          width="2560"
          height="1640"
          alt="The Hive in use: project folders are added, join a map around this computer, and the computer joins an account."
          loading="lazy"
        />
        {near && (live || !paused) ? (
          <iframe
            ref={frame}
            className={live ? styles.live : ""}
            src="/app/tour.html"
            title="The Hive on sample data"
            width={WIDTH}
            height={HEIGHT}
            tabIndex={-1}
            aria-hidden="true"
          />
        ) : null}
      </div>
      <figcaption className={styles.caption}>
        <span>
          <b>{step || "The real app on sample data"}</b>
          Sample projects, plans and usage numbers
        </span>
        <button
          className="quiet"
          type="button"
          onClick={() => setPaused(!paused)}
        >
          {paused ? "Play" : "Pause"}
        </button>
      </figcaption>
    </figure>
  );
}
