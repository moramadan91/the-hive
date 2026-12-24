"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { APP_STORE, VERSION } from "../lib/release.ts";
import { createHive, type Hive } from "../scene/engine.ts";
import { AppWindow } from "./app-window.tsx";
import { Network } from "./network.tsx";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const agents = [
  { name: "Lead", work: "Plans it and shares it out" },
  { name: "Worker", work: "Writes the change" },
  { name: "Reviewer", work: "Checks the change" },
];

const steps = [
  {
    title: "Install it",
    text: "The Hive is a desktop app. The part that runs agents lives on your computer.",
  },
  {
    title: "Connect your accounts",
    text: "Sign in to Claude Code, Codex, Muse Code or Antigravity, each in its own program.",
  },
  {
    title: "Describe the work",
    text: "Create a task and choose which agent does it.",
  },
  {
    title: "Review the result",
    text: "See what agents did on your computer before anything is kept.",
  },
];

function DownloadLinks() {
  return (
    <p className="actions downloads">
      <a className="primary" href="/download/mac">
        <svg viewBox="1.7 0 18 18" aria-hidden="true">
          <path
            fill="currentColor"
            d="M14.9 9.7c0-2 1.6-3 1.7-3.1a3.7 3.7 0 0 0-2.9-1.6c-1.2-.1-2.3.7-2.9.7-.6 0-1.5-.7-2.5-.7a3.8 3.8 0 0 0-3.2 1.9c-1.4 2.3-.4 5.7 1 7.6.7.9 1.4 1.9 2.4 1.8 1 0 1.4-.6 2.6-.6 1.2 0 1.5.6 2.6.6 1.1 0 1.8-.9 2.4-1.8.8-1 1.1-2.1 1.1-2.2 0 0-2.3-.9-2.3-2.6ZM12.9 3.7c.5-.6.9-1.5.8-2.4-.8 0-1.7.5-2.2 1.1-.5.5-.9 1.4-.8 2.2.9.1 1.7-.4 2.2-.9Z"
          />
        </svg>
        <span>
          Download
          <br />
          for Mac
        </span>
      </a>
      <a className="primary" href="/download/windows">
        <svg viewBox="0 0 18 18" aria-hidden="true">
          <path
            fill="currentColor"
            d="M1 3.2 7.7 2.3v6.3H1V3.2Zm7.7-1L17 1v7.6H8.7V2.2ZM1 9.1h6.7v6.3L1 14.5V9.1Zm7.7 0H17V17l-8.3-1.1V9.1Z"
          />
        </svg>
        <span>
          Download
          <br />
          for Windows
        </span>
      </a>
      <a className="primary" href={APP_STORE}>
        <svg viewBox="0 0 18 18" aria-hidden="true">
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M6 .5h6A2.5 2.5 0 0 1 14.5 3v12a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 15V3A2.5 2.5 0 0 1 6 .5ZM6 2a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1h-.8a1 1 0 0 1-1 .8H7.8a1 1 0 0 1-1-.8H6Z"
          />
        </svg>
        <span>
          App Store
          <br />
          for iPhone
        </span>
      </a>
    </p>
  );
}

export function Home() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const finale = useRef<HTMLElement>(null);
  const finaleTitle = useRef<HTMLHeadingElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const hive = useRef<Hive | null>(null);
  const run = useRef<gsap.core.Timeline | null>(null);
  const [task, setTask] = useState("Fix the login bug and add a test");
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const page = document.documentElement;
    const lenis = still
      ? null
      : new Lenis({ autoRaf: false, lerp: 0.09, anchors: true });
    lenis?.on("scroll", ScrollTrigger.update);
    let gone = false;
    let last = 0;
    const tick = (time: number) => {
      lenis?.raf(time * 1000);
      hive.current?.frame(last ? time - last : 0);
      last = time;
    };
    document.fonts.ready.then(() => {
      if (gone) return;
      hive.current = createHive(
        canvas.current!,
        title.current!,
        finale.current!,
        finaleTitle.current!,
        sheet.current!,
        [...labels.current!.children] as HTMLElement[],
        still,
      );
      page.classList.toggle("no-scene", !hive.current);
      if (hive.current && still) {
        hive.current.paused = true;
        setPaused(true);
      }
      gsap.ticker.add(tick);
      ScrollTrigger.refresh();
    });
    gsap.ticker.lagSmoothing(0);
    return () => {
      gone = true;
      gsap.ticker.remove(tick);
      run.current?.kill();
      hive.current?.destroy();
      hive.current = null;
      lenis?.destroy();
      page.classList.remove("no-scene");
    };
  }, []);

  useGSAP(
    () => {
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".hero [data-line] > span", {
          yPercent: 110,
          duration: 0.9,
          ease: "expo.out",
          stagger: 0.1,
        });
        gsap.fromTo(
          ".shot",
          { rotateX: 18, scale: 0.94 },
          {
            rotateX: 0,
            scale: 1,
            ease: "none",
            scrollTrigger: {
              trigger: ".shot-stage",
              start: "top bottom",
              end: "top 20%",
              scrub: true,
            },
          },
        );
        // Each step pours into the next one.
        const chain = gsap.timeline({
          defaults: { ease: "power2.out" },
          scrollTrigger: {
            trigger: ".steps",
            start: "top 85%",
            end: "top 35%",
            scrub: true,
          },
        });
        gsap.utils.toArray<HTMLElement>(".steps li").forEach((li) => {
          chain.from(li.querySelector(".node"), { scale: 0 }, "-=0.2");
          const neck = li.querySelector(".neck");
          if (neck) chain.from(neck, { scaleX: 0 }, "-=0.1");
        });
      });
    },
    { scope: root },
  );

  function start(e: FormEvent) {
    e.preventDefault();
    const scene = hive.current;
    if (running) return;
    const name = task.trim() || "Untitled task";
    const state = scene ?? { job: 0, active: 0 };
    setRunning(true);
    setStatus(`Lead is planning: ${name}`);
    const wake = scene?.paused;
    const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (scene && !quick) {
      scene.paused = false;
      setPaused(false);
    }
    run.current = gsap
      .timeline({
        onComplete: () => {
          setRunning(false);
          setStatus("Done. In the app, nothing is kept until you approve it");
          if (scene && wake && !quick) {
            scene.paused = true;
            setPaused(true);
          }
        },
      })
      .to(state, {
        job: 1,
        duration: quick ? 0.01 : 1.5,
        ease: "elastic.out(1, 0.75)",
      })
      .set(state, { active: 1 }, 0.5)
      .call(() => setStatus("Worker is writing the change"), [], 3)
      .set(state, { active: 2 }, 3)
      .call(() => setStatus("Reviewer is checking the change"), [], 5.6)
      .set(state, { active: 3 }, 5.6)
      .set(state, { active: 0 }, 8)
      .to(
        state,
        { job: 0, duration: quick ? 0.01 : 1.1, ease: "power3.inOut" },
        8.2,
      );
  }

  function togglePause() {
    const next = !paused;
    setPaused(next);
    if (hive.current) hive.current.paused = next;
  }

  return (
    <div className="home" ref={root}>
      <canvas ref={canvas} className="scene" aria-hidden="true" />

      <section className="hero">
        <h1 ref={title}>
          {["Many agents", "One hive"].map((row) => (
            <span className="row" key={row}>
              {row.split(" ").map((word) => (
                <span data-line key={word}>
                  <span>{word}</span>{" "}
                </span>
              ))}
            </span>
          ))}
        </h1>
        <div className="labels" ref={labels} aria-hidden="true">
          {agents.map((a) => (
            <div key={a.name} className="label">
              <b>{a.name}</b>
              <span>{a.work}</span>
            </div>
          ))}
        </div>
        <div className="hero-foot">
          <div className="pitch">
            <p className="lead">
              The Hive is a free, open source desktop app. One agent plans the
              work, others write and check it, on your computer and on your own
              accounts.
            </p>
            <DownloadLinks />
            <p className="note">
              Version {VERSION}. Connects Claude Code, Codex, Muse Code and
              Antigravity
            </p>
          </div>
          <form className="demo" onSubmit={start}>
            <label htmlFor="task">See how a task gets shared out</label>
            <div>
              <input
                id="task"
                value={task}
                maxLength={90}
                autoComplete="off"
                onChange={(e) => setTask(e.target.value)}
              />
              <button className="quiet" type="submit" disabled={running}>
                {running ? "Working" : "Run demo"}
              </button>
              <button
                className="quiet pause"
                type="button"
                onClick={togglePause}
                aria-label={
                  paused ? "Play background motion" : "Pause background motion"
                }
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d={paused ? "M4 2.5v11l9-5.5z" : "M4 3h3v10H4zM9 3h3v10H9z"}
                  />
                </svg>
              </button>
            </div>
            <p role="status">
              {status || "An animation on this page. Nothing you type is sent"}
            </p>
          </form>
        </div>
      </section>

      <div className="gate" aria-hidden="true" />

      <section
        className="inside wrap"
        aria-label="How The Hive treats your work"
      >
        <article className="slab">
          <h2>Your accounts stay yours</h2>
          <p>
            You sign in with each provider, in its own CLI or browser page. The
            Hive never asks for your provider password, and its servers never
            receive provider credentials.
          </p>
        </article>
        <article className="slab">
          <h2>It runs where your code lives</h2>
          <p>
            Agents work on your computer, through a small runner that comes with
            the app. Usage counts against your own plan or bill.
          </p>
        </article>
        <article className="slab">
          <h2>Nothing is kept until you review it</h2>
          <p>
            You choose which connection each task uses. The Hive asks before a
            task moves from a plan to paid usage.
          </p>
        </article>
      </section>

      <div className="sheet" ref={sheet}>
        <section className="wrap">
          <div className="head">
            <h2>One window for the whole crew</h2>
            <p className="intro">
              The Command Center shows your computer, your projects and what is
              running. Watch someone use it.
            </p>
          </div>
          <AppWindow />
        </section>

        <section className="wrap">
          <div className="head">
            <h2>Pull a project and its link stretches</h2>
            <p className="intro">
              This is the map from the app. Drag any circle.
            </p>
          </div>
          <Network />
        </section>

        <section className="wrap">
          <div className="head">
            <h2>From a sentence to a reviewed change</h2>
            <p className="intro">
              All four steps work today with Claude Code, Codex and Muse Code.
              Antigravity is new and still being tested.
            </p>
          </div>
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={s.title}>
                <span className="node" aria-hidden="true">
                  {i + 1}
                </span>
                {i < steps.length - 1 ? (
                  <svg
                    className="neck"
                    viewBox="0 0 100 60"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path d="M0 0C18 22 32 24 50 24S82 22 100 0V60C82 38 68 36 50 36S18 38 0 60Z" />
                  </svg>
                ) : null}
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="wrap">
          <h2>What you get in version {VERSION}</h2>
          <div className="columns">
            <div>
              <h3>Works now</h3>
              <ul>
                <li>The desktop app and its runner on macOS</li>
                <li>Adding projects and seeing them in the Command Center</li>
                <li>Running commands, with logs, in a separate Git copy</li>
                <li>A terminal in every project, and changes line by line</li>
                <li>
                  Connecting Claude Code, Codex, Muse Code and Antigravity with
                  your own accounts
                </li>
                <li>Giving an agent a task, with its answer and log</li>
                <li>Choosing the exact model and effort for each task</li>
                <li>
                  A lead agent that plans the work and shares it out, after you
                  approve
                </li>
                <li>Plan limits and counted work for each agent</li>
                <li>
                  Making and changing pictures with your own Antigravity account
                </li>
                <li>
                  Rendering videos with Remotion, Blender or FFmpeg, one after
                  another
                </li>
                <li>
                  Speaking a task instead of typing it, in Arabic or English
                </li>
                <li>A Windows version, tried on test machines only</li>
                <li>
                  An iPhone app that sends tasks to your computer and shows the
                  answers
                </li>
              </ul>
            </div>
            <div className="later">
              <h3>Still being built</h3>
              <ul>
                <li>The phone app for Android</li>
                <li>Previews of your running project</li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      <section className="finale" ref={finale}>
        <div className="wrap">
          <h2 ref={finaleTitle}>
            <span data-line>
              <span>Free, with</span>
            </span>{" "}
            <span data-line>
              <span>nothing to sell you</span>
            </span>
          </h2>
          <p className="intro">
            No paid plan, no ads, no resale of AI usage. The Hive is licensed
            under Apache 2.0.
          </p>
          <DownloadLinks />
        </div>
      </section>
    </div>
  );
}
