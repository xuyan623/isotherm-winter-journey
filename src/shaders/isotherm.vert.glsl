#version 300 es
/*
 * ISOTHERM — full-bleed isothermal field, vertex stage.
 * OGL Triangle supplies a single oversized cover triangle; no camera or
 * matrices are involved. uv carries bottom-left (0,0) → (1,1) for the
 * fragment stage, which flips it to a screen-space top-left origin.
 */
precision highp float;

in vec2 position;
in vec2 uv;

out vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
