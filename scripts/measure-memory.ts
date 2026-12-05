/// <reference lib="dom" />

// Memory used by the site during a visit (Nuit de l'Info "Prends tes ailes !" challenge: at most 300 MB).
//   npm run build && npm run preview          then, in another terminal:
//   npm run measure:memory                    desktop window, against http://localhost:4173
//   npm run measure:memory -- --mobile        phone screen (390 x 844, touch)
//   npm run measure:memory -- --url http://localhost:5173 --json out.json
//
// A headless Chromium starts in the hall with a game of the slot machine, visits every position of the museum in data
// order (through the URL hash, as a visitor following a shared link) and opens an exhibit sheet. Memory is sampled
// every 200 ms and the peak of each step is kept:
//   - tab: proportional set size (PSS) of the page's renderer process (JS heap, DOM, decoded images, canvases);
//   - gpu: PSS of the GPU process. Headless Chromium draws WebGL with SwiftShader, on the CPU: textures live there;
//   - site: tab + gpu, the memory the visit costs (the browser process itself is left out);
//   - js: used JS heap of the page;
//   - textures: bytes of the WebGL textures alive, counted in the page (what a real GPU would hold).
// The first step measures a blank WebGL page: Chromium's own cost, subtracted on the last line of the report.
// Linux only (reads /proc). Chromium: the one installed by Playwright, or --chrome <path>.

import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium, type CDPSession } from 'playwright-core';

const MB = 1024 * 1024;
const SAMPLE_MS = 200;
/** Time given to each step once its move is over or its panel open: pictures framed, memory settled. */
const STEP_MS = 7000;

const { values: args } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:4173' },
    mobile: { type: 'boolean', default: false },
    chrome: { type: 'string' },
    json: { type: 'string' },
  },
});

type Step = { step: string; tab: number; gpu: number; site: number; js: number; textures: number };

/** Node ids in data order: museum.json gives the rooms, each room file its nodes. */
function nodeIds(): string[] {
  const data = new URL('../src/data/', import.meta.url);
  const index = JSON.parse(readFileSync(new URL('museum.json', data), 'utf8')) as { rooms: string[] };
  return index.rooms.flatMap((room) => {
    const file = JSON.parse(readFileSync(new URL(`rooms/${room}.json`, data), 'utf8')) as { nodes: { id: string }[] };
    return file.nodes.map((node) => node.id);
  });
}

/** Proportional set size of a process (bytes), 0 if it is gone. */
function pss(pid: number): number {
  try {
    const match = /^Pss:\s+(\d+) kB/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'));
    return match ? Number(match[1]) * 1024 : 0;
  } catch {
    return 0;
  }
}

/**
 * Counts the bytes of the WebGL textures alive in the page: texImage2D / texStorage2D / compressed uploads are
 * tallied per texture object (level 0 of each face, plus a third for the mipmaps when they are generated).
 */
function countTextures() {
  const bytes = new WeakMap<WebGLTexture, Map<string, number>>();
  const alive = new Set<WeakRef<WebGLTexture>>();
  const bound = new WeakMap<object, Map<number, WebGLTexture | null>>();
  const mipmapped = new WeakSet<WebGLTexture>();
  const record = (gl: WebGLRenderingContext, target: number, level: number, width: number, height: number, depth = 1) => {
    // Cube map faces are bound through TEXTURE_CUBE_MAP (0x8513); their targets are 0x8515..0x851a.
    const bindTarget = target >= 0x8515 && target <= 0x851a ? 0x8513 : target;
    const texture = bound.get(gl)?.get(bindTarget);
    if (!texture || level !== 0) return;
    let faces = bytes.get(texture);
    if (!faces) {
      faces = new Map();
      bytes.set(texture, faces);
      alive.add(new WeakRef(texture));
    }
    faces.set(String(target), width * height * depth * 4);
  };
  const size = (source: unknown): [number, number] => {
    const s = source as { width?: number; height?: number; videoWidth?: number; naturalWidth?: number; naturalHeight?: number };
    return [s.naturalWidth || s.videoWidth || s.width || 0, s.naturalHeight || s.height || 0];
  };
  for (const Context of [WebGLRenderingContext, WebGL2RenderingContext]) {
    const proto = Context.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const bind = proto.bindTexture;
    proto.bindTexture = function (this: object, target: unknown, texture: unknown) {
      let map = bound.get(this);
      if (!map) bound.set(this, (map = new Map()));
      map.set(target as number, texture as WebGLTexture | null);
      return bind.call(this, target, texture);
    };
    const image = proto.texImage2D;
    proto.texImage2D = function (this: WebGLRenderingContext, ...a: unknown[]) {
      // (target, level, internalformat, width, height, border, format, type, pixels) or (target, level, internalformat, format, type, source)
      const [w, h] = a.length >= 8 ? [a[3] as number, a[4] as number] : size(a[5]);
      record(this, a[0] as number, a[1] as number, w, h);
      return image.apply(this, a);
    };
    const storage = proto.texStorage2D;
    if (storage) {
      proto.texStorage2D = function (this: WebGLRenderingContext, ...a: unknown[]) {
        // (target, levels, internalformat, width, height)
        record(this, a[0] as number, 0, a[3] as number, a[4] as number);
        if ((a[1] as number) > 1) mipmapped.add(bound.get(this)!.get(a[0] as number)!);
        return storage.apply(this, a);
      };
    }
    const mipmap = proto.generateMipmap;
    proto.generateMipmap = function (this: WebGLRenderingContext, target: unknown) {
      const texture = bound.get(this)?.get(target as number);
      if (texture) mipmapped.add(texture);
      return mipmap.call(this, target);
    };
    const remove = proto.deleteTexture;
    proto.deleteTexture = function (this: object, texture: unknown) {
      bytes.delete(texture as WebGLTexture);
      return remove.call(this, texture);
    };
  }
  (window as unknown as { __textureBytes: () => number }).__textureBytes = () => {
    let total = 0;
    for (const ref of alive) {
      const texture = ref.deref();
      const faces = texture && bytes.get(texture);
      if (!faces) {
        alive.delete(ref);
        continue;
      }
      let sum = 0;
      for (const b of faces.values()) sum += b;
      total += mipmapped.has(texture) ? (sum * 4) / 3 : sum;
    }
    return total;
  };
}

async function main() {
  const browser = await chromium.launch({
    executablePath: args.chrome,
    // WebGL in headless mode, without a GPU.
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext(
    args.mobile
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
      : { viewport: { width: 1280, height: 720 } },
  );
  await context.addInitScript(countTextures);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const system = await browser.newBrowserCDPSession();
  await cdp.send('Performance.enable');

  const nodes = nodeIds();

  const processes = async () => {
    const { processInfo } = (await system.send('SystemInfo.getProcessInfo')) as { processInfo: { type: string; id: number }[] };
    return processInfo;
  };
  const sample = async (): Promise<Omit<Step, 'step'>> => {
    const list = await processes();
    // One tab: the renderer is the only one (Playwright keeps no other page open).
    const tab = list.filter((p) => p.type === 'renderer').reduce((s, p) => s + pss(p.id), 0);
    const gpu = list.filter((p) => p.type === 'GPU').reduce((s, p) => s + pss(p.id), 0);
    return { tab, gpu, site: tab + gpu, js: await jsHeap(cdp), textures: await page.evaluate(() => (window as unknown as { __textureBytes: () => number }).__textureBytes()) };
  };

  const steps: Step[] = [];
  /** Runs an action, then keeps the peak of every measure until the step is over. */
  async function step(name: string, action: () => Promise<unknown>) {
    const peak: Omit<Step, 'step'> = { tab: 0, gpu: 0, site: 0, js: 0, textures: 0 };
    let sampling = true;
    const sampler = (async () => {
      while (sampling) {
        const s = await sample().catch(() => null);
        if (s) for (const key of Object.keys(peak) as (keyof typeof peak)[]) peak[key] = Math.max(peak[key], s[key]);
        await new Promise((r) => setTimeout(r, SAMPLE_MS));
      }
    })();
    await action();
    await page.waitForTimeout(STEP_MS);
    sampling = false;
    await sampler;
    steps.push({ step: name, ...peak });
    console.log(row({ step: name, ...peak }));
  }

  console.log(`${args.mobile ? 'Mobile 390x844' : 'Desktop 1280x720'} — ${args.url} — peak per step (MB)`);
  console.log(row(null));
  // What Chromium costs on its own with a WebGL page, to tell the site's share apart.
  await step('blank WebGL page', () =>
    page.setContent('<canvas></canvas><script>document.querySelector("canvas").getContext("webgl").clear(16384)</script>'),
  );
  /** Turns the view (dragging it) until a point of the panorama can be clicked, uncovered by the panels, and clicks it. */
  async function clickPoint(selector: string) {
    await page.locator(selector).first().waitFor({ state: 'attached', timeout: 60_000 });
    const { width, height } = page.viewportSize()!;
    for (let turn = 0; turn < 40; turn++) {
      const centre = await page.evaluate((sel) => {
        for (const el of document.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect();
          const x = r.x + r.width / 2;
          const y = r.y + r.height / 2;
          if (r.width && el.contains(document.elementFromPoint(x, y))) return { x, y };
        }
        return null;
      }, selector);
      if (centre) return page.mouse.click(centre.x, centre.y);
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.down();
      await page.mouse.move(width / 4, height / 2, { steps: 5 });
      await page.mouse.up();
      await page.waitForTimeout(600);
    }
    throw new Error(`no ${selector} in view`);
  }
  /** Waits until the position is shown: its points are placed once the move is over. */
  const shown = (id: string) =>
    page
      .waitForSelector(`[id^="psv-marker-${id}::"]`, { state: 'attached', timeout: 120_000 })
      .catch(() => console.warn(`  ${id}: still not shown after 2 min, measured anyway`));
  const moveTo = async (id: string) => {
    await page.evaluate((hash) => (location.hash = hash), id);
    await shown(id);
  };
  await step(`load ${nodes[0]}`, async () => {
    await page.goto(`${args.url}/#${nodes[0]}`);
    await shown(nodes[0]);
  });
  await step('slot machine', async () => {
    await clickPoint('.hotspot--slot');
    await page.locator('.slot__spin').click();
  });
  // The game may have sent the visitor anywhere: the visit starts again from the hall.
  await moveTo(nodes[0]);
  for (const id of nodes.slice(1)) await step(id, () => moveTo(id));
  await step('exhibit sheet', () => clickPoint('.hotspot:not(.hotspot--slot)'));

  const visit = steps.slice(1);
  const max = (key: keyof Omit<Step, 'step'>) => Math.max(...visit.map((s) => s[key]));
  const peak = { tab: max('tab'), gpu: max('gpu'), site: max('site'), js: max('js'), textures: max('textures') };
  console.log(row({ step: 'PEAK', ...peak }));
  const blank = steps[0];
  console.log(row({ step: 'PEAK - blank', tab: peak.tab - blank.tab, gpu: peak.gpu - blank.gpu, site: peak.site - blank.site, js: peak.js - blank.js, textures: peak.textures - blank.textures }));
  if (args.json) writeFileSync(args.json, JSON.stringify({ mobile: args.mobile, url: args.url, steps }, null, 2) + '\n');
  await browser.close();
}

async function jsHeap(cdp: CDPSession): Promise<number> {
  const { metrics } = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] };
  return metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0;
}

function row(s: Step | null): string {
  const cells = s
    ? [s.step, ...[s.site, s.tab, s.gpu, s.js, s.textures].map((v) => (v / MB).toFixed(0))]
    : ['step', 'site', 'tab', 'gpu', 'js', 'textures'];
  return `${cells[0].padEnd(20)}${cells.slice(1).map((c) => c.padStart(9)).join('')}`;
}

await main();
