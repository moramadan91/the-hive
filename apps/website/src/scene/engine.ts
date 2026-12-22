import { BALLS, fragment, vertex } from "./shader.ts";
import { HEIGHT, PAD, SCALE, WIDTH, symbolField } from "./symbol.ts";

const FOCAL = 2.4;
const HIDDEN = -2;

export type Hive = {
  /** 0: the symbol is whole. 1: it has split into three agents. */
  job: number;
  /** Which agent is working, 1 to 3. 0 for none. */
  active: number;
  paused: boolean;
  /** Paint one frame. Returns false when the page hides the canvas. */
  frame: (dt: number) => void;
  destroy: () => void;
};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function compile(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (
      process.env.NODE_ENV !== "production" &&
      !gl.getShaderParameter(shader, gl.COMPILE_STATUS)
    )
      console.error(gl.getShaderInfoLog(shader));
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** Returns null when the browser cannot run the scene. */
export function createHive(
  canvas: HTMLCanvasElement,
  title: HTMLElement,
  sheet: HTMLElement,
  labels: HTMLElement[],
  still: boolean,
): Hive | null {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    powerPreference: "high-performance",
  });
  const program = gl && compile(gl);
  if (!gl || !program) return null;
  gl.useProgram(program);

  const at = (name: string) => gl.getUniformLocation(program, name);
  const names = [
    "uRes",
    "uUnit",
    "uTime",
    "uCam",
    "uLook",
    "uBall",
    "uTint",
    "uLink",
    "uLogo",
    "uLogoOn",
    "uTurn",
    "uSymbolSize",
    "uTextRect",
    "uTextOn",
    "uPointer",
    "uGlow",
    "uPortal",
    "uInside",
    "uDive",
  ] as const;
  const u = Object.fromEntries(names.map((n) => [n, at(n)])) as Record<
    (typeof names)[number],
    WebGLUniformLocation | null
  >;

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const a = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);

  const texture = (unit: number, name: string) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    gl.uniform1i(at(name), unit);
  };
  texture(0, "uSymbol");
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RG16F,
    96,
    128,
    0,
    gl.RG,
    gl.FLOAT,
    symbolField(96, 128),
  );
  gl.uniform2f(
    u.uSymbolSize,
    (WIDTH + PAD * 2) * SCALE,
    (HEIGHT + PAD * 2) * SCALE,
  );
  texture(1, "uText");

  let width = 0;
  let height = 0;
  let quality = Math.min(devicePixelRatio, 1.5);
  let unit = 1;
  let titleTop = 0;
  let titleBox: [number, number, number, number] = [0, 0, 1, 1];

  const drawTitle = () => {
    const box = title.getBoundingClientRect();
    const scale = Math.min(2, 2048 / Math.max(box.width, 1));
    const page = document.createElement("canvas");
    page.width = Math.ceil(box.width * scale);
    page.height = Math.ceil(box.height * scale);
    const ctx = page.getContext("2d")!;
    const style = getComputedStyle(title);
    ctx.scale(scale, scale);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.letterSpacing = style.letterSpacing;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#fff";
    for (const line of title.querySelectorAll<HTMLElement>("[data-line]")) {
      const b = line.getBoundingClientRect();
      const m = ctx.measureText(line.textContent);
      const base =
        (line.firstElementChild!.clientHeight +
          m.fontBoundingBoxAscent -
          m.fontBoundingBoxDescent) /
        2;
      ctx.fillText(line.textContent, b.left - box.left, b.top - box.top + base);
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page);
    titleTop = box.top + scrollY;
    titleBox = [box.left, box.top, box.width, box.height];
  };

  const resize = () => {
    width = innerWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * quality);
    canvas.height = Math.round(height * quality);
    unit = canvas.width / width;
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const onResize = () => {
    resize();
    drawTitle();
    if (still) hive.frame(0);
  };

  const pointer = { x: 0, y: 0, on: 0, seen: false };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.seen = true;
  };
  const onLeave = () => (pointer.seen = false);
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    document.documentElement.classList.add("no-scene");
  };
  let lost = false;

  addEventListener("resize", onResize);
  addEventListener("pointermove", onPointer, { passive: true });
  document.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("webglcontextlost", onLost);

  const balls = new Float32Array(BALLS * 4);
  const tints = new Float32Array([0.35, 0, 1, 0.1, 1, 0, 1, 0]);
  const turn = { x: 0, y: 0 };
  const drop = { x: 0, y: 0, vx: 0, vy: 0 };
  const lit = new Map<number, number>();
  let time = 0;
  let entered = still ? 1 : 0;
  let slow = 0;

  const set = (i: number, x: number, y: number, z: number, r: number) =>
    balls.set([x, y, z, r], i * 4);

  const hive: Hive = {
    job: 0,
    active: 0,
    paused: false,
    frame(dt) {
      if (lost) return;
      const covered = sheet.getBoundingClientRect().top <= 0;
      const s = still ? 0 : scrollY / innerHeight;
      canvas.style.visibility =
        covered || (still && scrollY > innerHeight * 0.9) ? "hidden" : "";
      if (canvas.style.visibility) return;

      // Drop resolution when the machine cannot keep up.
      slow = dt > 0.024 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 30 && quality > 0.5) {
        quality = Math.max(0.5, quality * 0.8);
        slow = 0;
        resize();
      }

      const step = Math.min(dt, 0.05);
      if (!hive.paused) time += step;
      entered = Math.min(1, entered + step / 1.6);

      const tall = width / height < 0.8;
      const far = tall ? 10.4 : 5.2;
      const h = far / FOCAL;
      const w = (h * width) / height;
      const arrive = 1 - Math.pow(1 - entered, 4);

      const merge = smooth(0.08, 0.8, s);
      const calm = 1 - merge;
      const job = hive.job * calm;
      const home: [number, number] = tall
        ? [w * 0.3, h * 0.14]
        : [w * 0.56, h * 0.12];
      const x = mix(home[0], 0, merge);
      const y = mix(home[1], 0, merge) + Math.sin(time * 0.7) * 0.05 * calm;

      pointer.on = mix(pointer.on, pointer.seen ? 1 : 0, Math.min(1, step * 5));
      const px = ((pointer.x * 2 - width) / height) * h;
      const py = (1 - (pointer.y * 2) / height) * h;
      const ease = Math.min(1, step * 4);
      turn.x = mix(
        turn.x,
        pointer.on * clamp(0.5 + (px - x) / 8) - pointer.on * 0.5,
        ease,
      );
      turn.y = mix(
        turn.y,
        pointer.on * clamp(0.5 - (py - y) / 8) - pointer.on * 0.5,
        ease,
      );

      // A drop of the hive chases the pointer and sticks to what it touches.
      if (step) {
        drop.vx = (drop.vx + (px - drop.x) * 60 * step) * Math.exp(-9 * step);
        drop.vy = (drop.vy + (py - drop.y) * 60 * step) * Math.exp(-9 * step);
        drop.x += drop.vx * step;
        drop.y += drop.vy * step;
      }

      set(0, x, y, 0, merge > 0.001 ? merge * 1.05 : HIDDEN);
      const spots: [number, number][] = tall
        ? [
            [-0.6, 0.19],
            [0, 0.12],
            [0.6, 0.19],
          ]
        : [
            [0.2, -0.2],
            [0.51, 0.1],
            [0.84, 0.44],
          ];
      for (let i = 1; i < 4; i++) {
        const glow = mix(
          lit.get(i) ?? 0,
          hive.active === i ? 1 : 0,
          Math.min(1, step * 5),
        );
        lit.set(i, glow);
        const [sx, sy] = spots[i - 1]!;
        const bx = mix(x, sx * w + Math.sin(time * 0.9 + i * 2) * 0.08, job);
        const by = mix(y, sy * h + Math.cos(time * 0.8 + i * 3) * 0.08, job);
        const beat = 1 + glow * (0.22 + 0.06 * Math.sin(time * 7));
        const size = 0.36 * beat * Math.sqrt(job);
        set(i, bx, by, 0, job > 0.001 ? size : HIDDEN);
        const label = labels[i - 1]!;
        const k = height / (2 * h);
        label.style.transform = `translate(${width / 2 + bx * k}px, ${
          height / 2 - by * k + size * k + 14
        }px) translateX(-50%)`;
        label.style.opacity = String(smooth(0.7, 1, job));
      }
      set(
        4,
        drop.x,
        drop.y,
        0.1,
        pointer.on > 0.02 ? 0.17 * pointer.on * calm - 0.02 : HIDDEN,
      );
      for (let i = 5; i < BALLS; i++) {
        const t = time * (0.34 + i * 0.05) + i * 2.1;
        const reach = (i === 6 ? 1.75 : 1.45) * arrive;
        set(
          i,
          x + Math.cos(t) * reach,
          y + Math.sin(t * 1.2) * reach * 0.85,
          Math.sin(t) * 0.7,
          calm * (1 - job) > 0.02
            ? (0.1 + (i % 3) * 0.05) * calm * arrive * (1 - job)
            : HIDDEN,
        );
      }

      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform1f(u.uUnit, unit);
      gl.uniform1f(u.uTime, time);
      gl.uniform3f(u.uCam, 0, 0, mix(far, 1.35, smooth(0.95, 1.8, s)));
      gl.uniform3f(u.uLook, 0, 0, 0);
      gl.uniform4fv(u.uBall, balls);
      gl.uniform1fv(u.uTint, tints);
      gl.uniform1f(u.uLink, smooth(0.6, 1, job));
      gl.uniform3f(u.uLogo, x, y, 0);
      gl.uniform1f(
        u.uLogoOn,
        arrive * (1 - Math.max(job, smooth(0, 0.55, merge))),
      );
      gl.uniform2f(
        u.uTurn,
        turn.x * 1.5 + Math.sin(time * 0.5) * 0.16 + (1 - arrive) * 2.6,
        turn.y * 0.9 + Math.cos(time * 0.4) * 0.07,
      );
      const top = titleTop - scrollY;
      gl.uniform4f(
        u.uTextRect,
        titleBox[0] * unit,
        top * unit,
        titleBox[2] * unit,
        titleBox[3] * unit,
      );
      gl.uniform1f(u.uTextOn, top + titleBox[3] > 0 ? 1 : 0);
      gl.uniform2f(u.uPointer, pointer.x, pointer.y);
      gl.uniform1f(u.uGlow, pointer.on);
      gl.uniform1f(u.uPortal, smooth(0.5, 1.15, s));
      gl.uniform1f(u.uInside, smooth(1.5, 1.85, s));
      gl.uniform1f(u.uDive, Math.max(0, s - 0.4) * 4.5 + time * 0.3);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() {
      removeEventListener("resize", onResize);
      removeEventListener("pointermove", onPointer);
      document.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("webglcontextlost", onLost);
    },
  };
  resize();
  drawTitle();
  return hive;
}
