#version 300 es
// Phosphor persistence. Keeps the brighter of the new page and the faded
// previous frame, so anything that disappears leaves a short trail.
precision highp float;

uniform sampler2D uPage; // the painted DOM
uniform sampler2D uPrev; // the output of this pass one frame ago
uniform float uDecay;    // how much of the previous frame is left

out vec4 fragColor;

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec3 page = texelFetch(uPage, at, 0).rgb;
  vec3 prev = texelFetch(uPrev, at, 0).rgb;
  // The subtraction makes the trail reach zero. Without it, 8-bit rounding
  // holds a faint ghost for ever.
  fragColor = vec4(max(page, prev * uDecay - 1.5 / 255.0), 1.0);
}
