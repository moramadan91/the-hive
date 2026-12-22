import { fragment, vertex } from "./shader.ts";
import { type Art, HIVE, PAD, SCALE, symbolField } from "./symbol.ts";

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
  "uPortal",
  "uInside",
  "uDive",
  "uClear",
  "uSweep",
  "uTextRect",
  "uTextOn",
  "uPointer",
  "uGlow",
] as const;

/** Loads the glass program. Returns its uniforms, or null when it cannot run. */
export function setup(
  gl: WebGL2RenderingContext,
  art: Art = HIVE,
): Record<(typeof names)[number], WebGLUniformLocation | null> | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn(gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  const at = (name: string) => gl.getUniformLocation(program, name);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const a = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);

  // The hive symbol gets 96 by 128 cells; other art keeps the same density.
  const cols = Math.round(((art.width + PAD * 2) * 96) / 436.6);
  const rows = Math.round(((art.height + PAD * 2) * 128) / 586.1);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RG16F,
    cols,
    rows,
    0,
    gl.RG,
    gl.FLOAT,
    symbolField(cols, rows, art),
  );
  gl.uniform1i(at("uSymbol"), 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 0]),
  );
  gl.uniform1i(at("uText"), 1);
  gl.uniform1f(at("uSweep"), -99);
  gl.uniform2f(
    at("uSymbolSize"),
    (art.width + PAD * 2) * SCALE,
    (art.height + PAD * 2) * SCALE,
  );
  return Object.fromEntries(names.map((n) => [n, at(n)])) as Record<
    (typeof names)[number],
    WebGLUniformLocation | null
  >;
}

export function uploadText(
  gl: WebGL2RenderingContext,
  image: HTMLCanvasElement,
) {
  gl.activeTexture(gl.TEXTURE1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
}
