import fragment from "../../gl/molten-metal.glsl?raw";
import type { Uniforms } from "./poses";

/**
 * The forge canvas: one fixed, full-viewport WebGL1 canvas behind every section (pointer-events none) running the
 * owner's shader (copy of designs/shaders/molten-metal.glsl, synced by scripts/sync-forge.mjs) unchanged.
 * The backing store is the canvas's CSS size x a render scale (buffer px per CSS px, chosen by resolution.ts), rounded;
 * the browser upscales it with its default smooth (bilinear) filtering. Draws only when asked (states.ts); between
 * draws the browser keeps showing the last frame. Returns null when WebGL or the shader is unavailable.
 */
export interface ForgeCanvas {
  el: HTMLCanvasElement;
  /** backing store = round(css size x k) (call on resize and when the render scale changes) */
  resize(cssW: number, cssH: number, k: number): void;
  /** draw one frame; `time` seconds (u_time), `mouse` viewport px (top-left origin) or null */
  draw(u: Uniforms, time: number, mouse: { x: number; y: number } | null): void;
  /** wait for the GPU to finish the queued work (the draw-cost probe: time a draw + finish) */
  finish(): void;
  /** buffer size, px */
  readonly width: number;
  readonly height: number;
  dispose(): void;
}

/** hard cap of the backing store width (very wide windows), px */
export const MAX_BUFFER_W = 2880;

const VERTEX = "attribute vec2 a_pos;void main(){gl_Position=vec4(a_pos,0.0,1.0);}";

export function createForgeCanvas(onLost: () => void): ForgeCanvas | null {
  const el = document.createElement("canvas");
  el.className = "forge-canvas";
  el.dataset.forge = "";
  el.setAttribute("aria-hidden", "true");
  const gl = el.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: "high-performance" });
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`forge shader: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  let program: WebGLProgram;
  try {
    program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`forge link: ${gl.getProgramInfoLog(program)}`);
  } catch (err) {
    console.warn(String(err));
    return null;
  }
  gl.useProgram(program);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one full-screen triangle
  const loc = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  // every `uniform <type> <name>;` of the shader
  const uniforms = new Map<string, { loc: WebGLUniformLocation; type: string }>();
  for (const m of fragment.matchAll(/uniform\s+(float|vec2|vec3)\s+(\w+)\s*;/g)) {
    const l = gl.getUniformLocation(program, m[2]!);
    if (l) uniforms.set(m[2]!, { loc: l, type: m[1]! });
  }

  let width = 0;
  let height = 0;
  let shownH = 1;
  const probe = new Uint8Array(4);
  const canvas: ForgeCanvas = {
    el,
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    resize(cssW, cssH, k) {
      const kk = Math.min(k, MAX_BUFFER_W / Math.max(1, cssW));
      const w = Math.max(1, Math.round(cssW * kk));
      const h = Math.max(1, Math.round(cssH * kk));
      shownH = cssH;
      if (w === width && h === height) return;
      width = w;
      height = h;
      el.width = width;
      el.height = height;
      gl.viewport(0, 0, width, height);
    },
    finish() {
      // gl.finish() returns early in Chrome; reading one pixel back waits for the frame's GPU work
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
    },
    draw(u, time, mouse) {
      if (gl.isContextLost()) return;
      for (const [name, { loc: l, type }] of uniforms) {
        if (name === "u_res") gl.uniform2f(l, width, height);
        else if (name === "u_time") gl.uniform1f(l, time);
        else if (name === "u_mouse") {
          // shadertoy convention: bottom-left origin, buffer px
          const k = height / shownH;
          gl.uniform2f(l, mouse ? mouse.x * k : -1e4, mouse ? (shownH - mouse.y) * k : -1e4);
        } else {
          const v = u[name];
          if (v === undefined) continue;
          if (type === "float" && typeof v === "number") gl.uniform1f(l, v);
          else if (type === "vec3" && typeof v !== "number") gl.uniform3f(l, v[0], v[1], v[2]);
        }
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      el.removeEventListener("webglcontextlost", lost);
      el.remove();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
  const lost = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  el.addEventListener("webglcontextlost", lost);
  return canvas;
}
