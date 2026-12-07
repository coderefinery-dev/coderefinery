// Renders the forge shader's backup (OLD) and current (NEW) versions with identical uniforms at a fixed u_time,
// reports per pose the share of differing pixels outside the silhouette anti-aliasing band, and times one draw
// (draw + 1-px readback, as resolution.ts probes it; median of many) for both.
//   node scripts/shader-compare.mjs [--gpu] [--size 960x600] [--time-size 960x600] [--runs 15]
// --gpu tries Chromium's Metal ANGLE backend (headful-capable GPU); default is SwiftShader (CPU).
// Writes side-by-side PNGs to web/.visual/shader-compare/.
import { PNG } from "pngjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(web, "..");
// browsers live inside the repo; set before playwright loads
process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(repo, ".local/ms-playwright");
const { chromium } = await import("playwright");

const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? def : process.argv[i + 1];
};
const GPU = process.argv.includes("--gpu");
const [W, H] = arg("--size", "960x600").split("x").map(Number);
const [TW, TH] = arg("--time-size", "960x600").split("x").map(Number);
const RUNS = Number(arg("--runs", "15"));
const TIME = 7.3;
const outDir = resolve(web, ".visual/shader-compare");
mkdirSync(outDir, { recursive: true });

const OLD = readFileSync(resolve(repo, "designs/backup/molten-metal-2026-12-05-pre-perf.glsl"), "utf8");
const NEW = readFileSync(resolve(repo, "designs/shaders/molten-metal.glsl"), "utf8");
// mask variant of NEW: red = pixel in the anti-aliasing band (cover > 0), green = block hit
const MASK = NEW.replace(/gl_FragColor=vec4\(shadeBlock\(ro\+rd\*tt,rd,T,drain\),1\.0\);/, "gl_FragColor=vec4(0.0,1.0,0.0,1.0);").replace(
  /col=mix\(col,rim,cover\);\s*gl_FragColor=vec4\(col,1\.0\);/,
  "gl_FragColor=vec4(cover>0.0?1.0:0.0,0.0,0.0,1.0);",
);
if (MASK === NEW) throw new Error("mask variant: patterns not found");

// poses: base + overrides (+ the steps shape), as web/src/page/forge/poses.ts composes them
const data = JSON.parse(readFileSync(resolve(repo, "designs/exports/v4/poses.json"), "utf8"));
const hex = (c) => {
  const n = parseInt(c.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const parse = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "string" ? hex(v) : v]));
const pose = (names, extra = {}) => Object.assign({}, parse(data.base), ...names.map((n) => parse(data.poses[n])), parse(extra));
const steps = data.shapes?.steps ?? {};
const POSES = {
  "hero.top": pose(["hero.top"]),
  "hero.blobs": pose(["hero.blobs"]),
  "section.arrive": pose(["section.arrive"]),
  "section.stagger": pose(["section.stagger"]),
  "section.read": pose(["section.read"]),
  "steps.01": pose(["steps.01"], steps),
  "steps.02": pose(["steps.02"], steps),
  "steps.03": pose(["steps.03"], steps),
  "steps.04": pose(["steps.04"], steps),
  "steps.05": pose(["steps.05"], steps),
  release: pose(["release"]),
  "arrive@form0": pose(["section.arrive"], { u_form: 0 }),
  "arrive@form0.5": pose(["section.arrive"], { u_form: 0.5 }),
  "arrive@form0.9": pose(["section.arrive"], { u_form: 0.9 }),
  "arrive@form1": pose(["section.arrive"], { u_form: 1 }),
  "arrive@form0.9+autoSpin": pose(["section.arrive"], { u_form: 0.9, u_autoSpin: 0.7, u_tilt: 50, u_blockW: 1.4 }),
};

const page_js = `
window.makeGL = (w, h, src) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; document.body.appendChild(c);
  const gl = c.getContext('webgl', { alpha:false, antialias:false, depth:false, stencil:false, preserveDrawingBuffer:true, powerPreference:'high-performance' });
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a_pos;void main(){gl_Position=vec4(a_pos,0.0,1.0);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, src)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,3,-1,-1,3]), gl.STATIC_DRAW);
  const l = gl.getAttribLocation(p, 'a_pos'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, w, h);
  const set = (u, time) => {
    for (const m of src.matchAll(/uniform\\s+(float|vec2|vec3)\\s+(\\w+)\\s*;/g)) {
      const loc = gl.getUniformLocation(p, m[2]); if (!loc) continue;
      if (m[2] === 'u_res') gl.uniform2f(loc, w, h);
      else if (m[2] === 'u_time') gl.uniform1f(loc, time);
      else if (m[2] === 'u_mouse') gl.uniform2f(loc, -1e4, -1e4);
      else { const v = u[m[2]]; if (v === undefined) continue; if (m[1] === 'float') gl.uniform1f(loc, v); else gl.uniform3f(loc, v[0], v[1], v[2]); }
    }
  };
  const px = new Uint8Array(4);
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    pixels(u, time) { set(u, time); gl.drawArrays(gl.TRIANGLES, 0, 3); const out = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out); return Array.from(out); },
    time(u, time, runs) {
      set(u, time);
      const ms = [];
      for (let i = 0; i < runs + 3; i++) {
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // drain the queue
        const t0 = performance.now(); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (i >= 3) ms.push(performance.now() - t0);
      }
      ms.sort((a, b) => a - b); return ms[ms.length >> 1];
    },
  };
};`;

const args = GPU
  ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
  : ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"];
const browser = await chromium.launch({ headless: true, args });
const page = await (await browser.newContext({ viewport: { width: 400, height: 300 } })).newPage();
await page.setContent("<body></body>");
await page.addScriptTag({ content: page_js });

const render = (src, w, h, u) =>
  page.evaluate(({ src, w, h, u, time }) => {
    const g = window.makeGL(w, h, src);
    const px = g.pixels(u, time);
    document.body.lastChild.remove();
    return { px, renderer: g.renderer };
  }, { src, w, h, u, time: TIME });

const toPng = (w, h, ...imgs) => {
  // rows are bottom-up from readPixels: flip; images side by side
  const png = new PNG({ width: w * imgs.length, height: h });
  imgs.forEach((px, k) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const s = ((h - 1 - y) * w + x) * 4;
        const d = (y * w * imgs.length + k * w + x) * 4;
        for (let c = 0; c < 4; c++) png.data[d + c] = px[s + c];
      }
  });
  return PNG.sync.write(png);
};

let renderer = "";
const rows = [];
for (const [name, u] of Object.entries(POSES)) {
  const a = await render(OLD, W, H, u);
  const b = await render(NEW, W, H, u);
  const m = await render(MASK, W, H, u);
  renderer = a.renderer;
  // band = AA pixels (red) dilated by 1 px, plus hit pixels (green) bordering a non-hit pixel
  const band = new Uint8Array(W * H);
  const red = (i) => m.px[i * 4] > 127;
  const grn = (i) => m.px[i * 4 + 1] > 127;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let on = false;
      for (let dy = -1; dy <= 1 && !on; dy++)
        for (let dx = -1; dx <= 1 && !on; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const j = yy * W + xx;
          if (red(j) || (grn(i) !== grn(j))) on = true;
        }
      band[i] = on ? 1 : 0;
    }
  let out = 0, outAny = 0, outMax = 0, inBand = 0, bandChanged = 0;
  for (let i = 0; i < W * H; i++) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(a.px[i * 4 + c] - b.px[i * 4 + c]));
    if (band[i]) {
      inBand++;
      if (d > 2) bandChanged++;
    } else {
      out++;
      if (d > 2) outAny++;
      outMax = Math.max(outMax, d);
    }
  }
  const diffPx = a.px.map((v, i) => (i % 4 === 3 ? 255 : Math.min(255, Math.abs(v - b.px[i]) * 16)));
  writeFileSync(resolve(outDir, `${name}.png`), toPng(W, H, a.px, b.px, diffPx));
  rows.push({ pose: name, form: u.u_form, outsideBandDiffPct: +((100 * outAny) / out).toFixed(4), outsideMaxDelta: outMax, bandPct: +((100 * inBand) / (W * H)).toFixed(2), bandChangedPct: +((100 * bandChanged) / (W * H)).toFixed(2) });
  console.log(JSON.stringify(rows.at(-1)));
}

// timing: one GL context per shader, same size
const timeIt = (src, u) =>
  page.evaluate(({ src, w, h, u, time, runs }) => {
    const g = window.makeGL(w, h, src);
    const ms = g.time(u, time, runs);
    document.body.lastChild.remove();
    return ms;
  }, { src, w: TW, h: TH, u, time: TIME, runs: RUNS });
const timing = [];
for (const name of ["hero.top", "hero.blobs", "section.arrive", "steps.01", "steps.02", "steps.05", "release", "arrive@form0.9"]) {
  const u = POSES[name];
  const o = await timeIt(OLD, u);
  const n = await timeIt(NEW, u);
  timing.push({ pose: name, oldMs: +o.toFixed(2), newMs: +n.toFixed(2), speedup: +(o / n).toFixed(2) });
  console.log(JSON.stringify(timing.at(-1)));
}
console.log(`renderer: ${renderer}; diff size ${W}x${H}; timing size ${TW}x${TH}, median of ${RUNS}`);
writeFileSync(resolve(outDir, "report.json"), JSON.stringify({ renderer, size: [W, H], timeSize: [TW, TH], runs: RUNS, rows, timing }, null, 1));
await browser.close();
