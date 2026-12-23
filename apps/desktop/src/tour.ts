// The window on the website: the real interface on sample data, used by a
// script. The page around it sends { play } and gets { step, x, y } back.
import "./tour.css";

// The page around this one keeps the keyboard focus, and a made-up pointer
// has nothing to capture.
HTMLElement.prototype.focus = () => {};
Element.prototype.setPointerCapture = () => {};
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute("open", "");
};
localStorage.setItem("the-hive.theme", "dark");
await import("./preview");

const root = document.getElementById("root")!;
const pointer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
pointer.setAttribute("viewBox", "0 0 24 24");
pointer.classList.add("tour-pointer");
pointer.innerHTML =
  '<path d="M4 3v16l4.3-4 2.7 6 2.8-1.2-2.7-5.9H17z" fill="#fff" stroke="#15161d" stroke-width="1.4" stroke-linejoin="round"/>';

const at = { x: 760, y: 560 };
let playing = false;
addEventListener("message", (e) => {
  if (e.source === parent && e.origin === location.origin)
    playing = e.data.play === true;
});
const tell = (data: object) => parent.postMessage(data, location.origin);

/** Runs `paint` with 0 to 1 over `ms`. Time stands still while paused. */
const over = (ms: number, paint: (k: number) => void = () => {}) =>
  new Promise<void>((done) => {
    let spent = 0;
    let last = performance.now();
    const frame = (now: number) => {
      if (playing) spent += Math.min(50, now - last);
      last = now;
      paint(Math.min(1, spent / ms));
      if (spent < ms) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
  });

async function find(selector: string, text = "") {
  for (;;) {
    const el = [...document.querySelectorAll<HTMLElement>(selector)].find((e) =>
      `${e.ariaLabel ?? ""} ${e.textContent}`.includes(text),
    );
    if (el) return el;
    // Real time, not tour time: the page is only told to play once we are ready.
    await new Promise((done) => setTimeout(done, 50));
  }
}

const send = (el: Element, type: string) =>
  el.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      clientX: at.x,
      clientY: at.y,
      pointerId: 1,
    }),
  );

function place(x: number, y: number) {
  Object.assign(at, { x, y });
  // The drawing's own tip sits 5px in from its corner.
  pointer.style.transform = `translate(${x - 5}px, ${y - 4}px)`;
  const graph = document.querySelector(".graph");
  const box = graph?.getBoundingClientRect();
  if (graph && box)
    send(
      graph,
      x > box.left && x < box.right && y > box.top && y < box.bottom
        ? "pointermove"
        : "pointerout",
    );
}

async function go(x: number, y: number) {
  const from = { ...at };
  const far = Math.hypot(x - from.x, y - from.y);
  tell({ x, y });
  await over(320 + far * 0.75, (k) => {
    const t = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
    const bend = Math.sin(t * Math.PI) * far * 0.06;
    place(from.x + (x - from.x) * t, from.y + (y - from.y) * t - bend);
  });
}

async function moveTo(el: Element) {
  const b = el.getBoundingClientRect();
  await go(b.left + Math.min(b.width / 2, 120), b.top + b.height / 2);
}

async function click(selector: string, text?: string) {
  const el = await find(selector, text);
  await moveTo(el);
  await over(160);
  pointer.classList.add("down");
  await over(130);
  pointer.classList.remove("down");
  el.click();
  await over(420);
}

async function type(selector: string, text: string) {
  const el = (await find(selector)) as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(el),
    "value",
  )!.set!;
  for (let i = 1; i <= text.length; i++) {
    set.call(el, text.slice(0, i));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await over(text[i - 1] === "/" ? 90 : 42);
  }
  await over(260);
}

/** Types into the terminal, which listens for input and not for a value. */
async function keys(text: string) {
  const el = await find(".xterm-helper-textarea");
  await over(500);
  for (const data of [...text, "\r"]) {
    el.dispatchEvent(
      new InputEvent("input", { data, inputType: "insertText", bubbles: true }),
    );
    await over(70);
  }
}

async function add(name: string) {
  await click("#project-path");
  await type("#project-path", `/Users/sara/${name}`);
  await click(".inline-form .btn");
}

/** Pulls a circle of the map away and lets it spring back. */
async function pull(name: string, dx: number, dy: number) {
  const node = await find(".node", name);
  await moveTo(node);
  await over(160);
  pointer.classList.add("down");
  send(node, "pointerdown");
  const from = { ...at };
  await over(900, (k) => {
    const t = 1 - (1 - k) ** 3;
    place(from.x + dx * t, from.y + dy * t);
    send(node, "pointermove");
  });
  await over(600);
  pointer.classList.remove("down");
  send(node, "pointerup");
  await over(900);
}

const step = (text: string) => tell({ step: text });

async function tour() {
  await over(900);
  step("Add a project folder");
  await click(".right-rail .btn.primary");
  for (const name of ["storefront", "mobile-app"]) await add(name);
  step("Your agents and projects, on one map");
  await click("[data-nav]", "Command Center");
  await over(1300);
  await pull("mobile-app", 70, -60);
  await pull("Claude Code", -50, 50);
  step("Say what you need");
  await click(".composer input");
  await type(
    ".composer input",
    "Add a dark theme to the settings page, with tests",
  );
  await click(".composer .btn", "Plan it");
  step("One agent plans it and shares it out");
  await click(".task-form .btn.primary");
  await find(".plan-detail .btn", "Approve");
  await over(2600);
  step("Nothing runs until you approve");
  await click(".plan-detail .btn", "Approve");
  await find(".plan-detail .btn", "Add to my project");
  await over(1600);
  step("See what changed, line by line");
  await click(".plan-detail .btn", "View changes");
  await click(".rows button", "src/App.tsx");
  await over(2000);
  step("Make a picture for the project");
  await click("[data-nav]", "Images");
  await click(".task-form textarea");
  await type(".task-form textarea", "The Hive symbol on a light wall");
  await click(".btn", "Make picture");
  await find(".btn", "Download");
  await over(2000);
  step("Check a site, and let an agent fix it");
  await click("[data-nav]", "SEO");
  await click(".seo-form input");
  await type(".seo-form input", "storefront.example");
  await click(".btn", "Check site");
  await click(".btn", "Fix with an agent");
  await click(".btn", "Start");
  await find(".btn", "Copy answer");
  await over(2600);
  step("Open a terminal in the project");
  await click("[data-nav]", "Terminal");
  await over(1200);
  await click(".btn.primary", "New terminal");
  await keys("git status");
  await over(1800);
  step("See how much of each plan is left");
  await click("[data-nav]", "Usage");
  await over(3000);
  step("Back to work");
  await click("[data-nav]", "Command Center");
  await over(2600);
  root.style.opacity = "0";
  await over(450);
  // A fresh page is the cleanest way back to an empty window.
  location.reload();
}

document.body.append(pointer);
place(at.x, at.y);
await find(".right-rail");
tell({ ready: true });
void tour();
