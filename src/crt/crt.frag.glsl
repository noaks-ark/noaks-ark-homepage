#version 300 es
// CRT post-process. The warp and scanline maths are ported from
// ~/.config/ghostty/shaders/bettercrt.glsl (shadertoy.com/view/WsVSzV),
// with bloom, aberration, vignette, flicker, grain and a power-on sweep added.
// All the lowercase uniforms are the knobs in config.ts.
precision highp float;

uniform sampler2D uTex; // the painted DOM, with mipmaps
uniform vec2 uRes;      // drawing buffer size in device pixels
uniform float uDpr;
uniform float uTime;    // seconds
uniform float uPower;   // 0 = off, 1 = fully on
uniform vec3 uBg;       // the page's background colour
uniform vec3 uFg;       // the page's text colour
uniform float uFade;    // 0 = black, 1 = full brightness (fade-in on load)
uniform float uSaver;   // 0 = page, 1 = screensaver

uniform float warp;
uniform float scan;
uniform float scanSize;
uniform float glow;
uniform float aberration;
uniform float vignette;
uniform float flicker;
uniform float noise;
uniform float roll;
uniform float corner;
uniform float blackLevel;
uniform float reflection;
uniform float mask;
uniform float hum;
uniform float jitter;
uniform vec3 bezel;

out vec4 fragColor;

const float PI = 3.14159265;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Screensaver: columns of falling characters. Each character is a random
// 5x7 dot pattern, so no font is needed.
vec3 rain(vec2 uv) {
  vec2 cell = vec2(14.0, 24.0) * uDpr;
  vec2 px = vec2(uv.x, 1.0 - uv.y) * uRes; // top row first
  vec2 id = floor(px / cell);
  vec2 f = fract(px / cell);

  float speed = 5.0 + 12.0 * hash(vec2(id.x, 1.0)); // rows per second
  float len = 6.0 + 18.0 * hash(vec2(id.x, 2.0));
  float period = uRes.y / cell.y + len + 30.0 * hash(vec2(id.x, 5.0));
  float head = mod(uTime * speed + period * hash(vec2(id.x, 3.0)), period);
  float behind = floor(head) - id.y; // rows between this cell and the head
  float tail = step(0.0, behind) * max(0.0, 1.0 - behind / len);
  float isHead = step(0.0, behind) * step(behind, 0.5);

  vec2 dot5x7 = floor(f * vec2(7.0, 9.0)) - 1.0; // one dot of margin all round
  float inside = step(0.0, dot5x7.x) * step(dot5x7.x, 4.0) * step(0.0, dot5x7.y) * step(dot5x7.y, 6.0);
  // Each cell swaps its character now and then.
  float swap = mod(floor(uTime * (0.5 + 2.0 * hash(id))), 64.0);
  float lit = step(0.55, hash(id * 7.0 + dot5x7 * 1.3 + swap * 11.0));

  return mix(uFg * tail * tail, vec3(1.0), isHead) * lit * inside * max(tail, isHead);
}

void main() {
  vec2 fragCoord = gl_FragCoord.xy;

  // --- bettercrt: squared distance from centre, then warp ---
  vec2 uv = fragCoord / uRes;
  vec2 dc = abs(0.5 - uv);
  dc *= dc;
  uv.x -= 0.5; uv.x *= 1.0 + (dc.y * (0.3 * warp)); uv.x += 0.5;
  uv.y -= 0.5; uv.y *= 1.0 + (dc.x * (0.4 * warp)); uv.y += 0.5;

  // --- glass shape: rounded rectangle in warped space ---
  float r = corner * uDpr;
  vec2 q = abs(uv - 0.5) * uRes - uRes * 0.5 + r;
  float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  float glass = 1.0 - smoothstep(-1.5 * uDpr, 0.0, dist);

  // --- power-on: a dot widens into a line, the line opens into the picture ---
  float p = clamp(uPower, 0.0, 1.0);
  float sx = smoothstep(0.0, 0.3, p);
  float sy = mix(0.004, 1.0, smoothstep(0.25, 1.0, p) * smoothstep(0.25, 1.0, p));
  vec2 beam = (uv - 0.5) / vec2(max(sx, 1e-4), sy) + 0.5;
  float lit = step(0.0, beam.x) * step(beam.x, 1.0) * step(0.0, beam.y) * step(beam.y, 1.0);
  lit *= step(1e-4, p);

  // --- unstable signal: about once a second one thin row slips sideways
  // for a twelfth of a second ---
  vec2 pic = beam;
  float tick = mod(floor(uTime * 12.0), 1024.0);
  float slip = step(0.92, hash(vec2(tick, 7.0)));
  float slipRow = hash(vec2(tick, 3.0));
  pic.x += jitter * slip * (1.0 - smoothstep(0.0, 0.012, abs(uv.y - slipRow)));

  // --- picture, with red and blue pulled apart towards the edges ---
  vec2 off = (pic - 0.5) * aberration * 0.01;
  vec3 color = vec3(
    textureLod(uTex, pic + off, 0.0).r,
    textureLod(uTex, pic, 0.0).g,
    textureLod(uTex, pic - off, 0.0).b
  );

  // --- bloom from the blurred mip levels ---
  vec3 bloom =
    textureLod(uTex, pic, 2.0).rgb * 0.3 +
    textureLod(uTex, pic, 3.5).rgb * 0.4 +
    textureLod(uTex, pic, 5.0).rgb * 0.3;
  // Only what is brighter than the page background glows.
  color += max(bloom - uBg, 0.0) * glow;

  // --- screensaver, in place of the page ---
  if (uSaver > 0.0) color = mix(color, rain(uv), uSaver);

  // --- a tube is never fully black: the empty raster glows faintly ---
  color += uFg * blackLevel;

  // --- bettercrt: scanlines (measured in CSS pixels, following the curve) ---
  float line = sin(uv.y * uRes.y / uDpr * PI / scanSize);
  float apply = abs(line * 0.25 * scan);
  color = mix(color, vec3(0.0), apply);

  // --- slow rolling band, hum bar, flicker, grain ---
  float band = fract(uv.y + uTime * 0.07) - 0.5;
  color *= 1.0 + roll * exp(-band * band * 140.0);
  // The hum bar is darker and drifts the other way, up the screen.
  float bar = fract(uv.y - uTime * 0.11);
  color *= 1.0 - hum * smoothstep(0.0, 0.12, bar) * (1.0 - smoothstep(0.12, 0.3, bar));
  color *= 1.0 - flicker * hash(vec2(floor(uTime * 60.0), 1.0));
  color += (hash(fragCoord + fract(uTime) * 100.0) - 0.5) * noise;

  // --- vignette ---
  float v = 16.0 * uv.x * uv.y * (1.0 - uv.x) * (1.0 - uv.y);
  color *= mix(1.0, pow(clamp(v, 0.0, 1.0), 0.35), vignette);

  // --- phosphor mask: red, green and blue stripes, one device pixel each ---
  vec3 grille = vec3(1.0 - mask);
  grille[int(mod(fragCoord.x, 3.0))] = 1.0;
  color *= grille * (1.0 + mask * 0.5);

  // the squashed beam burns white-hot until the picture has opened
  float hot = 1.0 - smoothstep(0.3, 0.6, p);
  color = mix(color, vec3(0.85, 0.9, 0.85), hot * 0.7) * (1.0 + hot);
  color *= lit * uFade;

  // --- room light on the glass: stays when the tube is off ---
  vec2 g = uv - vec2(0.22, 0.8); // upper left
  vec2 along = vec2(g.x + g.y, g.x - g.y);
  float streak = exp(-(along.x * along.x * 4.0 + along.y * along.y * 40.0));
  float sheen = exp(dist / (60.0 * uDpr)); // brightest at the edge of the glass
  color += vec3(0.75, 0.85, 1.0) * reflection * (streak + 0.5 * sheen) * uFade;

  fragColor = vec4(mix(bezel, color, glass), 1.0);
}
