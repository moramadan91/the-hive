// The opening: one drop of glass splits into a working hive, then closes into
// the symbol. The window behind it is clear, so it plays over the desktop.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { setup } from "@the-hive/ui/glass.ts";
import { BALLS } from "@the-hive/ui/shader.ts";
import "./splash.css";

const REVEAL = 2.55;
const END = 3.05;
const canvas = document.querySelector("canvas")!;
const title = document.querySelector("h1")!;
const letters = [..."The Hive"].map((letter) => {
  const span = document.createElement("span");
  span.textContent = letter;
  span.ariaHidden = "true";
  title.append(span);
  return span;
});

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const part = (t: number, from: number, to: number) =>
  clamp((t - from) / (to - from));
const inOut = (k: number) => k * k * (3 - 2 * k);
const out = (k: number) => 1 - Math.pow(1 - k, 4);
const back = (k: number) =>
  1 + 2.6 * Math.pow(k - 1, 3) + 1.6 * Math.pow(k - 1, 2);

const gl = canvas.getContext("webgl2", { antialias: false });
const u = gl && setup(gl);

/** Paints the opening at `t` seconds. Nothing is kept between frames. */
function render(t: number) {
  if (!gl || !u) return;
  const scale = Math.min(devicePixelRatio, 2);
  canvas.width = innerWidth * scale;
  canvas.height = innerHeight * scale;
  gl.viewport(0, 0, canvas.width, canvas.height);

  const born = back(part(t, 0, 0.4));
  const spread = inOut(part(t, 0.3, 0.8)) * (1 - inOut(part(t, 1.1, 1.5)));
  const whole = part(t, 1.2, 1.65);
  const spin = 5.4 * inOut(part(t, 0.25, 1.5));
  const leave = inOut(part(t, REVEAL, END));

  const balls = new Float32Array(BALLS * 4).fill(-2);
  for (let i = 1; i < 4; i++) {
    const angle = spin + ((i - 1) * Math.PI * 2) / 3 + 0.5;
    const size = (0.52 - 0.17 * spread) * born * (1 - inOut(whole));
    balls.set(
      [
        Math.cos(angle) * spread * 0.98,
        0.24 + Math.sin(angle) * spread * 0.82,
        Math.sin(angle * 0.7) * spread * 0.4,
        size > 0.01 ? size : -2,
      ],
      i * 4,
    );
  }
  gl.uniform2f(u.uRes, canvas.width, canvas.height);
  gl.uniform1f(u.uUnit, scale);
  gl.uniform1f(u.uTime, t);
  gl.uniform3f(u.uCam, 0, 0, 5.3 - 1.7 * leave);
  gl.uniform3f(u.uLook, 0, 0, 0);
  gl.uniform4fv(u.uBall, balls);
  gl.uniform1fv(u.uTint, new Float32Array([0, 0, 1, 0.1, 1]));
  gl.uniform1f(u.uLink, spread);
  gl.uniform3f(u.uLogo, 0, 0.24, 0);
  gl.uniform1f(u.uLogoOn, out(whole));
  gl.uniform2f(
    u.uTurn,
    4.2 * (1 - out(part(t, 1.2, 2.3))) + 0.35 * leave,
    0.25 * (1 - out(part(t, 1.2, 2.2))),
  );
  gl.uniform1f(u.uPortal, 0);
  gl.uniform1f(u.uInside, 0);
  gl.uniform1f(u.uDive, 0);
  gl.uniform1f(u.uClear, 1);
  gl.uniform1f(u.uSweep, (t - 2.15) * 5);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  letters.forEach((letter, i) => {
    const k = out(part(t, 1.6 + i * 0.035, 2.05 + i * 0.035));
    letter.style.opacity = String(k);
    letter.style.transform = `translateY(${(1 - k) * 22}px)`;
  });
  document.body.style.opacity = String(1 - leave);
}

const tell = (command: string) =>
  isTauri() ? invoke(command) : Promise.resolve();

async function play() {
  if (!u) return tell("splash_done");
  await document.fonts.load('500 38px "Inter Variable"').catch(() => null);
  render(0);
  await tell("splash_show");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    render(REVEAL);
    await new Promise((done) => setTimeout(done, 700));
    return tell("splash_done");
  }
  let start = 0;
  let shown = false;
  const frame = (now: number) => {
    start ||= now;
    const t = (now - start) / 1000;
    render(Math.min(t, END));
    if (t >= REVEAL && !shown) {
      shown = true;
      void tell("splash_reveal");
    }
    if (t < END) requestAnimationFrame(frame);
    else void tell("splash_done");
  };
  requestAnimationFrame(frame);
}

// In a browser, seek(t) paints one moment for checking.
if (isTauri()) void play();
else Object.assign(window, { seek: render, play });
