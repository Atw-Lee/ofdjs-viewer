import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { unzipSync, zipSync, strToU8 } from 'fflate';
test('renders pixels, navigates, zooms, rotates, and opens a file', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Canvas · 本地渲染');
  const canvas = page.locator('canvas'); await expect(canvas).toBeVisible();
  const stats = await canvas.evaluate((c: HTMLCanvasElement) => {
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height); let dark = 0, green = 0;
    for (let i = 0; i < data.length; i += 4) { if (data[i] < 120 && data[i+1] < 150 && data[i+2] < 150) dark++; if (data[i+1] > data[i] + 20 && data[i] < 80) green++; }
    return { width: c.width, height: c.height, dark, green };
  });
  expect(stats.dark).toBeGreaterThan(5000); expect(stats.green).toBeGreaterThan(500);
  await page.getByRole('button', { name: '下一页' }).click();
  await expect(canvas).toHaveAttribute('aria-label', '第 2 页');
  await expect(page.getByRole('status')).toHaveText('Canvas · 本地渲染');
  await page.getByRole('button', { name: '放大', exact: true }).click();
  await expect(page.getByText('125%')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Canvas · 本地渲染');
  await page.getByRole('button', { name: '旋转页面' }).click();
  await expect(page.getByRole('status')).toHaveText('Canvas · 本地渲染');
  expect(await canvas.evaluate((c: HTMLCanvasElement) => c.width > c.height)).toBe(true);
  await page.locator('input[type=file]').setInputFiles('public/sample.ofd');
  await expect(canvas).toHaveAttribute('aria-label', '第 1 页');
  await expect(page.getByRole('status')).toHaveText('Canvas · 本地渲染');
  expect(errors).toEqual([]);
  for (let n = 0; n < 3; n++) await page.getByRole('button', { name: '旋转页面' }).click();
  await page.getByRole('button', { name: '适合宽度' }).click();
  await expect(page.getByRole('status')).toHaveText('Canvas · 本地渲染');
  await page.screenshot({ path: 'test-results/viewer.png', fullPage: true });
});
test('reports invalid files and recovers', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: 'bad.ofd', mimeType: 'application/ofd', buffer: Buffer.from('bad') });
  await expect(page.getByRole('alert')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles('public/sample.ofd');
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
test('cancels rendering and isolates two documents', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    // @ts-expect-error Browser imports the source through Vite.
    const { getDocument } = await import('/dist/browser/ofdjs.js');
    const a = await getDocument('/sample.ofd'), b = await getDocument('/sample.ofd');
    const p = await a.getPage(1), canvas = document.createElement('canvas');
    const task = p.render({ canvasContext: canvas.getContext('2d'), viewport: p.getViewport() }); task.cancel();
    let cancelled = false; try { await task.promise; } catch (e) { cancelled = (e as Error).name === 'AbortError'; }
    a.destroy();
    const bp = await b.getPage(2); await bp.render({ canvasContext: canvas.getContext('2d'), viewport: bp.getViewport(), pixelRatio: 1 }).promise;
    if (b.diagnostics.some((d: { code: string }) => d.code === 'IMAGE_DECODE')) throw new Error('Sample image failed to decode');
    const out = { cancelled, width: canvas.width, pages: b.numPages }; b.destroy(); return out;
  });
  expect(result).toEqual({ cancelled: true, width: 794, pages: 2 });
});
test('renders zero-boundary text at its transformed position and continues painting', async ({ page }) => {
  const entries = unzipSync(new Uint8Array(readFileSync('public/sample.ofd')));
  const text = (id: number, boundary: string, y: number) => `<ofd:TextObject ID="${id}" Boundary="${boundary}" Font="1" Size="5" CTM="2 0 0 2 0 0"><ofd:TextCode X="10" Y="${y}">Visible text</ofd:TextCode></ofd:TextObject>`;
  const makePage = (boundary: string) => strToU8(`<ofd:Page xmlns:ofd="http://www.ofdspec.org/2016"><ofd:Content><ofd:Layer ID="10">${text(11, boundary, 20)}${text(12, '0 0 0 40', 30)}${text(13, '0 0 80 0', 40)}<ofd:PathObject ID="14" Boundary="80 80 10 10" Fill="true" Stroke="false"><ofd:FillColor Value="255 0 0"/><ofd:AbbreviatedData>M 0 0 L 10 0 L 10 10 L 0 10 C</ofd:AbbreviatedData></ofd:PathObject><ofd:PathObject ID="15" Boundary="0 0 0 0" Fill="true"><ofd:AbbreviatedData>M 0 0 L 100 0 L 100 100 C</ofd:AbbreviatedData></ofd:PathObject></ofd:Layer></ofd:Content></ofd:Page>`);
  entries['Doc_0/Pages/1.xml'] = makePage('0 0 0 0');
  const zero = zipSync(entries);
  entries['Doc_0/Pages/1.xml'] = makePage('0 0 100 100');
  await page.goto('/');
  const result = await page.evaluate(async ({ zero, normal }) => {
    // @ts-expect-error Browser imports source through Vite.
    const { getDocument } = await import('/dist/browser/ofdjs.js');
    const render = async (bytes: number[]) => {
      const doc = await getDocument(new Uint8Array(bytes)), p = await doc.getPage(1);
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, viewport = p.getViewport();
      await p.render({ canvasContext: ctx, viewport, pixelRatio: 1 }).promise;
      const pixels = [...ctx.getImageData(0, 0, canvas.width, canvas.height).data];
      const ink = (y: number) => {
        const data = ctx.getImageData(Math.round(20 * viewport.unit), Math.round(y * viewport.unit), Math.round(60 * viewport.unit), Math.round(10 * viewport.unit)).data;
        let count = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 120) count++;
        return count;
      };
      const out = { pixels, ink: [ink(30), ink(50), ink(70)], red: [...ctx.getImageData(Math.round(85 * viewport.unit), Math.round(85 * viewport.unit), 1, 1).data], warnings: doc.diagnostics.filter((d: { code: string }) => d.code === 'ZERO_TEXT_BOUNDARY').length, text: (await p.getTextContent()).items.map((i: { text: string }) => i.text) };
      doc.destroy(); return out;
    };
    const a = await render(zero), b = await render(normal);
    return { identical: a.pixels.every((v, i) => v === b.pixels[i]), ink: a.ink, red: a.red, warnings: a.warnings, text: a.text };
  }, { zero: [...zero], normal: [...zipSync(entries)] });
  expect(result.identical).toBe(true);
  for (const ink of result.ink) expect(ink).toBeGreaterThan(100);
  expect(result.red).toEqual([255, 0, 0, 255]);
  expect(result.warnings).toBe(1);
  expect(result.text).toEqual(['Visible text', 'Visible text', 'Visible text']);
  await page.locator('input[type=file]').setInputFiles({ name: 'zero-boundary.ofd', mimeType: 'application/ofd', buffer: Buffer.from(zero) });
  await expect(page.getByRole('status')).toHaveText('Canvas · 本地渲染');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

const references = (process.env.OFD_REFERENCE_FILES || process.env.OFD_REFERENCE_FILE || '').split(',');
for (const reference of references) test(`renders all pages of external sample ${reference.split('/').pop() || '(not supplied)'}`,  async ({ page }, testInfo) => {
  test.skip(!reference || !existsSync(reference), 'Set OFD_REFERENCE_FILE to a local OFD fixture.');
  await page.goto('/');
  const data = [...readFileSync(reference!)];
  const result = await page.evaluate(async bytes => {
    // @ts-expect-error Browser imports the source through Vite.
    const { getDocument } = await import('/src/index.ts');
    const doc = await getDocument(new Uint8Array(bytes)); let textCount = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const p = await doc.getPage(n), canvas = document.createElement('canvas');
      await p.render({ canvasContext: canvas.getContext('2d'), viewport: p.getViewport({ scale: .75 }), pixelRatio: 1 }).promise;
      textCount += (await p.getTextContent()).items.length;
    }
    const result = { pages: doc.numPages, textCount, diagnostics: doc.diagnostics }; doc.destroy(); return result;
  }, data);
  expect(result.pages).toBeGreaterThan(0); expect(result.textCount).toBeGreaterThanOrEqual(0);
  console.log('Reference sample:', JSON.stringify(result));
  await page.locator('input[type=file]').setInputFiles(reference);
  await expect(page.getByRole('status')).toHaveText('Canvas · 本地渲染');
  await expect(page.getByRole('alert')).toHaveCount(0);
  const canvas = page.locator('canvas'); await expect(canvas).toBeVisible();
  const ink = await canvas.evaluate((c: HTMLCanvasElement) => {
    const bytes = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let ink = 0; for (let i = 0; i < bytes.length; i += 4) if (Math.min(bytes[i], bytes[i+1], bytes[i+2]) < 200) ink++;
    return ink;
  });
  expect(ink).toBeGreaterThan(100);
  const png = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png').split(',')[1]);
  writeFileSync(testInfo.outputPath('reference-page.png'), Buffer.from(png, 'base64'));
});

test('renders hexadecimal colors and path clipping into expected pixels', async ({ page }) => {
  const entries = unzipSync(new Uint8Array(readFileSync('public/sample.ofd')));
  entries['Doc_0/Pages/1.xml'] = strToU8(`<ofd:Page xmlns:ofd="http://www.ofdspec.org/2016"><ofd:Content><ofd:Layer ID="10"><ofd:PathObject ID="20" Boundary="10 10 40 20" Fill="true" Stroke="false"><ofd:FillColor Value="#ee #20 #25"/><ofd:Clips><ofd:Clip><ofd:Area><ofd:Path Boundary="0 0 40 20"><ofd:AbbreviatedData>M 0 0 L 20 0 L 20 20 L 0 20 C</ofd:AbbreviatedData></ofd:Path></ofd:Area></ofd:Clip></ofd:Clips><ofd:AbbreviatedData>M 0 0 L 40 0 L 40 20 L 0 20 C</ofd:AbbreviatedData></ofd:PathObject></ofd:Layer></ofd:Content></ofd:Page>`);
  await page.goto('/');
  const pixels = await page.evaluate(async bytes => {
    // @ts-expect-error Browser imports source through Vite.
    const { getDocument } = await import('/src/index.ts');
    const doc = await getDocument(new Uint8Array(bytes)), p = await doc.getPage(1);
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, viewport = p.getViewport();
    await p.render({ canvasContext: ctx, viewport, pixelRatio: 1 }).promise;
    const sample = (x: number) => [...ctx.getImageData(Math.round(x * viewport.unit), Math.round(15 * viewport.unit), 1, 1).data];
    const out = [sample(15), sample(35)]; doc.destroy(); return out;
  }, [...zipSync(entries)]);
  expect(pixels).toEqual([[238, 32, 37, 255], [255, 255, 255, 255]]);
});

test('switches between continuous and single page rendering', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('checkbox', { name: '连续显示全部页' });
  const sheets = page.locator('.ofd-canvas');
  await expect(sheets).toHaveCount(1);
  await toggle.check();
  await expect(sheets.nth(1)).toBeVisible();
  await expect(sheets.first()).toHaveAttribute('aria-label', '第 1 页');
  await toggle.uncheck();
  await expect(sheets).toHaveCount(1);
  await expect(page.getByLabel('下一页')).toBeEnabled();
});

test('virtual scrolling recycles canvases across 100 pages', async ({ page }) => {
  const entries = unzipSync(new Uint8Array(readFileSync('public/sample.ofd')));
  const path = 'Doc_0/Document.xml';
  const pages = Array.from({ length: 100 }, (_, i) =>
    `<ofd:Page ID="${100 + i}" BaseLoc="Pages/1.xml"/>`).join('');
  entries[path] = strToU8(new TextDecoder().decode(entries[path]).replace(/<ofd:Pages>.*?<\/ofd:Pages>/s, `<ofd:Pages>${pages}</ofd:Pages>`));
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'long.ofd', mimeType: 'application/ofd', buffer: Buffer.from(zipSync(entries))
  });
  const toggle = page.getByLabel('连续显示全部页');
  await toggle.check();
  await expect(page.locator('.ofd-slot')).toHaveCount(100);
  const stage = page.locator('.ofd-stage');
  const first = page.locator('canvas[aria-label="第 1 页"]');
  const last = page.locator('canvas[aria-label="第 100 页"]');
  await expect(first).toBeVisible();
  await expect(last).toHaveCount(0);
  const old = await first.elementHandle();
  await stage.evaluate(el => el.scrollTop = el.scrollHeight);
  await expect(last).toBeInViewport();
  await expect(first).toHaveCount(0);
  expect(await old!.evaluate(el => (el as HTMLCanvasElement).width)).toBe(0);
  expect(await stage.locator('canvas').count()).toBeLessThan(5);
  await stage.evaluate(el => el.scrollTop = 0);
  await expect(first).toBeInViewport();
  await expect(last).toHaveCount(0);
  await page.locator('.ofd-slot').nth(49).evaluate(el => el.scrollIntoView());
  await expect(page.locator('canvas[aria-label="第 50 页"]')).toBeInViewport();
  await toggle.uncheck();
  await expect(page.getByLabel('页码')).toHaveValue('50');
});

test('virtual prop switches modes without losing the current page', async ({ page }) => {
  await page.goto('/');
  await page.addScriptTag({ type: 'module', url: '/tests/browser/virtual-prop.tsx' });
  const toggle = page.getByRole('button', { name: 'Toggle virtual' });
  const second = page.locator('.ofd-slot').nth(1);
  await expect(second).toBeAttached();
  await second.evaluate(el => el.scrollIntoView());
  await expect(second.locator('canvas')).toBeInViewport();
  await toggle.click();
  await expect(page.getByLabel('页码')).toHaveValue('2');
  await toggle.click();
  await expect(second.locator('canvas')).toBeInViewport();
});

test('external ref and custom toolbar share navigation state', async ({ page }) => {
  await page.goto('/');
  await page.addScriptTag({ type: 'module', url: '/tests/browser/toolbar.tsx' });
  await expect(page.locator('output')).toHaveText('1');
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('.ofd-toolbar')).toHaveCount(0);
  await page.getByText('External next').click();
  await expect(page.locator('output')).toHaveText('2');
  await page.getByText('Show custom').click();
  await page.getByText('Back 2/2').click();
  await expect(page.getByText('Back 1/2')).toBeDisabled();
  await expect(page.locator('output')).toHaveText('1');
  await expect(page.locator('canvas')).toHaveAttribute('aria-label', '第 1 页');
});

test('standalone browser viewer navigates, unsubscribes and disposes', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const path = '/dist/browser/ofdjs.js';
    const { createViewer }: typeof import('../../src/index') = await import(path);
    const container = document.createElement('div');
    container.style.height = '400px';
    document.body.replaceChildren(container);
    const viewer = createViewer({ container, virtual: true });
    const events: number[] = [];
    const off = viewer.on('pageChange', state => events.push(state.pageNumber));
    await viewer.load('/sample.ofd');
    viewer.nextPage();
    const idle = () => new Promise<void>(resolve => {
      if (!viewer.getState().rendering) return resolve();
      const stop = viewer.on('change', state => {
        if (!state.rendering) { stop(); resolve(); }
      });
    });
    await idle();
    const scroll = container.firstElementChild!.scrollTop;
    off();
    viewer.prevPage();
    viewer.setVirtual(false);
    viewer.rotateRight();
    viewer.zoomIn();
    await idle();
    const { pageNumber, rotation, scale } = viewer.getState();
    const canvas = container.querySelector('canvas')!;
    const landscape = canvas.width > canvas.height;
    viewer.destroy();
    return { events, scroll, pageNumber, rotation, scale, landscape, width: canvas.width, children: container.childElementCount };
  });
  expect(result.scroll).toBeGreaterThan(0);
  expect(result).toMatchObject({ events: [2], pageNumber: 1, rotation: 90, scale: 1.25, landscape: true, width: 0, children: 0 });
});
