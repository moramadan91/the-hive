export const BALLS = 8;

export const vertex = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

// The whole hive is one liquid: the symbol, the agents and the drops are
// distance fields blended together, then lit as tinted glass that bends the
// dot grid behind it.
export const fragment = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 frag;

uniform vec2 uRes;
uniform float uUnit; // canvas pixels per CSS pixel
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uLook;
uniform vec4 uBall[${BALLS}];
uniform float uTint[${BALLS}];
uniform float uLink;
uniform vec3 uLogo;
uniform float uLogoOn;
uniform vec2 uTurn;
uniform sampler2D uSymbol;
uniform vec2 uSymbolSize;
uniform sampler2D uText;
uniform vec4 uTextRect;
uniform float uTextOn;
uniform vec2 uPointer;
uniform float uGlow;
uniform float uPortal;
uniform float uInside;
uniform float uDive;
uniform float uClear; // 1 leaves out the dot grid, where there is no page behind
uniform float uSweep; // where the band of light is that crosses the glass

const float FOCAL = 2.4;
const vec3 GROUND = vec3(0.055, 0.057, 0.085);
const vec3 PURPLE = vec3(0.471, 0.408, 0.776);
const vec3 BLUE = vec3(0.459, 0.737, 0.910);

float smin(float a, float b, float k, out float h) {
  h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float capsule(vec3 p, vec3 a, vec3 b, out float h) {
  vec3 ab = b - a;
  h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  return length(p - a - ab * h);
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

bool smoothSymbol = false;
vec2 symbolSample(vec2 uv) {
  if (!smoothSymbol) return texture(uSymbol, uv).xy;
  vec2 size = vec2(textureSize(uSymbol, 0));
  vec2 p = uv * size - 0.5;
  vec2 base = floor(p);
  vec2 f = p - base;
  vec2 f2 = f * f, f3 = f2 * f;
  vec4 wx = vec4(pow(1.0 - f.x, 3.0) / 6.0, (3.0 * f3.x - 6.0 * f2.x + 4.0) / 6.0, (-3.0 * f3.x + 3.0 * f2.x + 3.0 * f.x + 1.0) / 6.0, f3.x / 6.0);
  vec4 wy = vec4(pow(1.0 - f.y, 3.0) / 6.0, (3.0 * f3.y - 6.0 * f2.y + 4.0) / 6.0, (-3.0 * f3.y + 3.0 * f2.y + 3.0 * f.y + 1.0) / 6.0, f3.y / 6.0);
  float gx0 = wx.x + wx.y, gx1 = wx.z + wx.w;
  float gy0 = wy.x + wy.y, gy1 = wy.z + wy.w;
  float x0 = (base.x - 1.0 + wx.y / gx0 + 0.5) / size.x;
  float x1 = (base.x + 1.0 + wx.w / gx1 + 0.5) / size.x;
  float y0 = (base.y - 1.0 + wy.y / gy0 + 0.5) / size.y;
  float y1 = (base.y + 1.0 + wy.w / gy1 + 0.5) / size.y;
  return texture(uSymbol, vec2(x0, y0)).xy * gx0 * gy0 + texture(uSymbol, vec2(x1, y0)).xy * gx1 * gy0 + texture(uSymbol, vec2(x0, y1)).xy * gx0 * gy1 + texture(uSymbol, vec2(x1, y1)).xy * gx1 * gy1;
}

vec2 extrude(vec3 p) {
  vec2 half2 = uSymbolSize * 0.5;
  vec2 q = clamp(p.xy, -half2, half2);
  vec2 d = symbolSample(vec2(q.x, -q.y) / uSymbolSize + 0.5) + length(p.xy - q);
  const float r = 0.168;
  vec2 a = vec2(d.x + r, abs(p.z) - 0.02);
  vec2 b = vec2(d.y + r, abs(p.z) - 0.02);
  float da = length(max(a, 0.0)) + min(max(a.x, a.y), 0.0) - r;
  float db = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - r;
  return vec2(da, db);
}

// x: distance, y: tint from purple 0 to blue 1
vec2 map(vec3 p) {
  float d = 1e3, tint = 0.0, h;
  for (int i = 0; i < ${BALLS}; i++) {
    float b = length(p - uBall[i].xyz) - uBall[i].w;
    d = smin(d, b, 0.34, h);
    tint = mix(uTint[i], tint, h);
  }
  if (uLink > 0.01) {
    float t;
    for (int i = 1; i < 3; i++) {
      float c = capsule(p, uBall[i].xyz, uBall[i + 1].xyz, t) - 0.12 * uLink;
      d = smin(d, c, 0.42, h);
      tint = mix(mix(uTint[i], uTint[i + 1], smoothstep(0.2, 0.8, t)), tint, h);
    }
  }
  if (uLogoOn > 0.01) {
    vec3 q = p - uLogo;
    q.xz = rot(uTurn.x) * q.xz;
    q.yz = rot(uTurn.y) * q.yz;
    float far = length(max(abs(q) - vec3(uSymbolSize * 0.5, 0.2), 0.0));
    if (far > 0.5) d = min(d, far);
    else {
      vec2 s = extrude(q) + (1.0 - uLogoOn) * 0.24;
      float g = min(s.x, s.y);
      float t = smoothstep(-0.02, 0.02, s.x - s.y);
      d = smin(d, g, 0.2, h);
      tint = mix(t, tint, h);
    }
  }
  return vec2(d, tint);
}

float hash(vec3 p) { return fract(sin(dot(p, vec3(12.7, 78.2, 37.7))) * 43758.5); }

// Inside: the brand pattern in three dimensions, without end.
vec2 field(vec3 p) {
  vec3 id = floor(p / 2.6);
  vec3 q = p - (id + 0.5) * 2.6;
  float k = hash(id);
  if (k > 0.5) q.x = -q.x;
  if (k > 0.78) q.yz = q.zy;
  vec3 a = vec3(-0.62, -0.62, 0.0), b = -a;
  float wobble = 0.05 * sin(uTime * 0.8 + k * 20.0);
  float h, t;
  float da = length(q - a) - 0.36 - wobble;
  float db = length(q - b) - 0.36 + wobble;
  float d = min(da, db);
  if (fract(k * 7.0) > 0.35) d = smin(d, capsule(q, a, b, t) - 0.07, 0.42, h);
  float tint = smoothstep(-0.6, 0.6, dot(q, normalize(b)) * (fract(k * 13.0) > 0.5 ? 1.0 : -1.0) + (fract(k * 29.0) - 0.5) * 2.0);
  return vec2(d, tint);
}

vec3 studio(vec3 r) {
  vec3 c = mix(vec3(0.10, 0.09, 0.19), vec3(0.17, 0.30, 0.42), smoothstep(-0.6, 0.9, r.y));
  c += vec3(1.0, 0.97, 1.0) * smoothstep(0.80, 0.93, dot(r, normalize(vec3(-0.45, 0.78, 0.45)))) * 1.5;
  c += vec3(0.75, 0.85, 1.0) * smoothstep(0.90, 0.97, dot(r, normalize(vec3(0.85, 0.15, 0.35)))) * 0.8;
  c += BLUE * smoothstep(0.55, 1.0, dot(r, normalize(vec3(0.3, -0.85, -0.1)))) * 0.5;
  return c;
}

// What sits behind the glass, in screen pixels from the top left: the same dot
// grid the app draws its network on.
vec4 behind(vec2 px, float words) {
  vec2 q = px / uUnit;
  vec2 cell = mod(q, 28.0) - 14.0;
  vec2 away = q - uPointer;
  float near = exp(-dot(away, away) / 16000.0) * uGlow;
  float dotv = smoothstep(0.6, -0.6, length(cell) - 0.9 - near * 4.5);
  vec3 dotc = mix(vec3(0.34, 0.35, 0.46), mix(PURPLE, BLUE, smoothstep(0.2, 0.8, px.x / uRes.x)), min(near * 3.0, 1.0));
  vec4 c = vec4(dotc, 1.0) * dotv * (0.65 + 0.6 * min(near * 2.0, 1.0)) * (1.0 - uClear);
  vec2 t = (px - uTextRect.xy) / uTextRect.zw;
  if (uTextOn > 0.5 && t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) c = mix(c, vec4(0.97, 0.97, 0.985, 1.0), texture(uText, t).r * words);
  return c;
}

// How close the headline is, from 0 to 1. The texture keeps it in green.
float nearText(vec2 px) {
  vec2 t = (px - uTextRect.xy) / uTextRect.zw;
  if (uTextOn < 0.5 || t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) return 0.0;
  return smoothstep(0.05, 0.6, texture(uText, t).g);
}

vec3 glass(vec3 n, vec3 rd, float tint, vec2 px, float thick) {
  vec3 base = mix(PURPLE, BLUE, tint);
  float face = clamp(-dot(n, rd), 0.0, 1.0);
  float rim = pow(1.0 - face, 3.0);
  // Over the headline the color drains out and the words stay readable.
  float clear = nearText(px);
  vec2 bend = n.xy * vec2(-1.0, 1.0) * uUnit * mix(22.0 + 80.0 * (1.0 - face), 7.0 * (1.0 - face) * (1.0 - face), clear);
  vec4 r = behind(px + bend * 0.92, clear);
  vec4 g = behind(px + bend, clear);
  vec4 b = behind(px + bend * 1.08, clear);
  vec3 seen = vec3(r.r * r.a, g.g * g.a, b.b * b.a);
  float wrap = 0.5 + 0.5 * dot(n, normalize(vec3(-0.4, 0.8, 0.5)));
  vec3 body = base * mix(0.95, 0.42, face) * (0.45 + 0.65 * wrap);
  // Light that crossed the glass pools on the side away from the lamp.
  body += (base * 0.9 + 0.12) * pow(clamp(dot(n, normalize(vec3(0.5, -0.7, 0.35))), 0.0, 1.0), 2.5) * 0.85;
  // Only what is brighter than the glass shows through, or dim dots look like dirt.
  vec3 tinted = mix(body, max(body, body * 0.55 + seen * (0.55 + 0.6 * base)), 0.62 * g.a * thick);
  vec3 water = GROUND + base * (0.20 + 0.6 * pow(1.0 - face, 1.4));
  vec3 c = mix(tinted, water * (1.0 - vec3(r.a, g.a, b.a)) + seen, clear);
  c += studio(reflect(rd, n)) * (0.10 + 0.85 * rim);
  c += mix(vec3(0.75, 0.6, 1.0), vec3(0.6, 0.9, 1.0), tint) * rim * 0.35;
  return c;
}

vec3 inside(vec2 uv) {
  vec3 ro = vec3(0.15 * sin(uTime * 0.2), 0.0, -uDive);
  vec3 rd = normalize(vec3(uv, -1.5));
  rd.xy = rot(0.12 * sin(uDive * 0.12)) * rd.xy;
  float t = 0.35;
  vec3 col = GROUND;
  for (int i = 0; i < 80; i++) {
    vec3 at = ro + rd * t;
    vec2 m = field(at);
    if (m.x < 0.004 * t) {
      vec3 p = ro + rd * t;
      vec2 e = vec2(0.004, -0.004);
      vec3 n = normalize(e.xyy * field(p + e.xyy).x + e.yyx * field(p + e.yyx).x + e.yxy * field(p + e.yxy).x + e.xxx * field(p + e.xxx).x);
      vec3 base = mix(PURPLE, BLUE, m.y);
      float rim = pow(1.0 - clamp(-dot(n, rd), 0.0, 1.0), 3.0);
      float wrap = 0.5 + 0.5 * dot(n, normalize(vec3(-0.4, 0.8, 0.5)));
      vec3 c = base * (0.25 + 0.85 * wrap) + studio(reflect(rd, n)) * (0.03 + 0.3 * rim);
      col = mix(GROUND, c, exp(-t * t * 0.011) * smoothstep(0.6, 1.8, t));
      break;
    }
    // Each cell only knows its own shape, so never step past its wall.
    vec3 wall = ((floor(at / 2.6) + step(0.0, rd)) * 2.6 - at) / rd;
    t += min(m.x, min(wall.x, min(wall.y, wall.z)) + 0.002);
    if (t > 20.0) break;
  }
  return col;
}

vec4 tracePixel(vec2 px, out bool edge) {
  edge = false;
  vec2 uv = vec2(2.0 * px.x - uRes.x, uRes.y - 2.0 * px.y) / uRes.y;
  if (uInside > 0.999) return vec4(inside(uv), 1.0);
  vec3 f = normalize(uLook - uCam);
  vec3 r = normalize(cross(f, vec3(0.0, 1.0, 0.0)));
  vec3 rd = normalize(uv.x * r + uv.y * cross(r, f) + FOCAL * f);
  float t = 0.0;
  vec2 m = vec2(1.0, 0.0);
  float closest = 1e3;
  float previous = 1e3, beforePrevious = 1e3;
  bool hit = false;
  for (int i = 0; i < 64; i++) {
    m = map(uCam + rd * t);
    float clearance = m.x / max(t, 0.2);
    // A dip that grows again is a surface this ray only brushed past.
    if (previous < beforePrevious && previous < clearance) closest = min(closest, previous);
    if (m.x < 0.0012 * max(t, 0.4)) { hit = true; break; }
    beforePrevious = previous;
    previous = clearance;
    t += m.x * 0.9;
    if (t > 14.0) break;
  }
  vec4 back = behind(px, 1.0);
  vec2 tr = (px - uTextRect.xy) / uTextRect.zw;
  if (uTextOn > 0.5 && tr.x > 0.0 && tr.x < 1.0 && tr.y > 0.0 && tr.y < 1.0 && texture(uText, tr).r > 0.02) back = vec4(0.0);
  vec4 col = vec4(back.rgb * back.a, back.a);
  float pixelMargin = 1.5 * FOCAL / uRes.y;
  if (hit) {
    vec3 p = uCam + rd * t;
    vec2 e = vec2(0.011, -0.011);
    smoothSymbol = true;
    vec3 n = normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
    smoothSymbol = false;
    vec3 view = vec3(dot(n, r), dot(n, cross(r, f)), -dot(n, f));
    vec3 c = glass(view, vec3(uv, -FOCAL) / length(vec3(uv, FOCAL)), m.y, px, 1.0);
    if (uPortal > 0.001) c = mix(c, inside(uv + view.xy * 0.35 * (1.0 - uPortal)), uPortal * smoothstep(0.15, 0.75, view.z));
    c += 0.7 * smoothstep(0.2, 0.0, abs(p.x + p.y * 0.45 - uSweep));
    col = vec4(c, 1.0);
    edge = closest < pixelMargin || dot(n, -rd) < 0.3;
  } else {
    edge = min(closest, previous) < pixelMargin;
  }
  if (uInside > 0.001) col = mix(col, vec4(inside(uv), 1.0), smoothstep(1.0 - uInside - 0.25, 1.0 - uInside + 0.25, 1.0 - length(uv) * 0.45));
  return col;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  bool edge = false;
  vec4 col = tracePixel(px, edge);
  if (edge) {
    bool ignored;
    col = 0.25 * (tracePixel(px + vec2(-0.125, -0.375), ignored) + tracePixel(px + vec2(0.375, -0.125), ignored) + tracePixel(px + vec2(0.125, 0.375), ignored) + tracePixel(px + vec2(-0.375, 0.125), ignored));
  }
  frag = col;
}`;
