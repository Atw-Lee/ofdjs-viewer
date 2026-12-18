# OFD.js

纯浏览器 OFD 解析与 Canvas 2D 渲染引擎，提供无框架依赖的通用阅读器和 React 组件。TypeScript 开发，构建输出标准 JavaScript ES Modules 和类型声明；核心入口不依赖 React。

这是可运行的 **0.2.0 版本**，API 参考 PDF.js 的文档/页面/渲染任务分层，目前不具备 PDF.js 同等的格式覆盖率与成熟度。无需服务端转换，本地文件不上传。

## 安装

```bash
npm install @ofdjs/viewer
# 使用 React 阅读器时，还需在应用中安装 React
npm install react react-dom
```

[npm 包](https://www.npmjs.com/package/@ofdjs/viewer) · [GitHub 仓库](https://github.com/Atw-Lee/ofdjs-viewer)

## 启动与构建

需要 Node.js 20.19+。

```bash
npm install
npm run dev             # http://127.0.0.1:5173
npm run build           # dist/，用于集成的库
npm run build:demo      # demo-dist/，静态演示应用
npm pack                # 生成可安装的 npm 压缩包
```

仓库自带两页 `public/sample.ofd`，通过 `npm run sample` 重新生成。演示支持打开文件、拖放、翻页、缩放、适合宽度、旋转与兼容性提示。

## GitHub Pages 部署

在仓库 **Settings → Pages → Build and deployment → Source** 中选择 **GitHub Actions**，然后推送 `main`，或在 Actions 中手动运行 **Deploy OFD demo to GitHub Pages**。

工作流检查类型、运行核心测试，并将 `demo-dist/` 发布到 Pages。部署根路径从 Pages 配置获取，页面资源、首页链接和示例 OFD 使用同一个路径前缀。

本仓库的预览地址为 https://atw-lee.github.io/ofdjs-viewer/ 。自行 fork 后请使用自己仓库 Pages 设置显示的地址。

本地验证子路径构建：

```bash
VITE_BASE_PATH=/ofdjs-viewer/ npm run build:demo
VITE_BASE_PATH=/ofdjs-viewer/ npx vite preview
# 打开 http://localhost:4173/ofdjs-viewer/
```

普通根目录部署执行 `npm run build:demo` 即可。此工作流仅发布预览站点，npm 包使用独立发布流程。

## 如何选择预览接口

| 使用场景 | 推荐入口 | 页面绘制与资源释放 |
| --- | --- | --- |
| 提取文字、读取元数据或在自己的 Canvas 上绘制指定页 | `getDocument(file)` | 按需调用 `doc.getPage(n)` 和 `page.render()`，用完调用 `doc.destroy()` |
| 业务已有工具栏，需要翻页、缩放或滚动懒加载 | `createViewer({ container, virtual: true })` | 阅读器管理画布和文档，卸载时调用 `viewer.destroy()` |
| React 18+ 项目需要现成的预览组件 | `<OFDViewer source={file} virtual />` | 组件管理生命周期，工具栏可隐藏或替换 |

`getDocument` 和 `createViewer` 都从 `@ofdjs/viewer` 导入。前者打开文档，后者创建不含工具栏的阅读器。`viewer.load(file)` 内部会调用 `getDocument`，无需先打开同一文件，也不能将 `doc` 直接传给 `viewer.load()`。

阅读器默认分页显示。`virtual: true` 开启连续滚动，按需绘制可见页和相邻页。懒加载只针对页面绘制，文件仍整体读取。

## 原生 JavaScript

使用 `getDocument` 自行控制绘制时，准备一个 Canvas 和文件来源。只读取文字或元数据时可以跳过绘制。

```js
import { getDocument } from '@ofdjs/viewer';

// 支持 File/Blob、URL/string、ArrayBuffer、Uint8Array。
const doc = await getDocument(file);
const page = await doc.getPage(1); // 页码从 1 开始
const viewport = page.getViewport({ scale: 1.25, rotation: 0 });
const task = page.render({
  canvasContext: canvas.getContext('2d'),
  viewport,
  pixelRatio: window.devicePixelRatio,
});
await task.promise;

console.log(doc.numPages, doc.metadata, doc.diagnostics);
console.log(await page.getTextContent());
// task.cancel();          // 取消渲染，promise 以 AbortError 拒绝
// doc.destroy();          // 用完后释放字体、图片、解压缓存并取消任务
```

渲染器设置 Canvas 的像素尺寸与 CSS 尺寸。`scale: 1` 使用 96 DPI，将 OFD 毫米换算为 CSS 像素；`rotation` 支持 90 的整数倍。渲染同一个 Canvas 前，应取消并等待上一个任务结束；不同 Canvas 可独立渲染。

加载与渲染均支持 `signal: AbortSignal`。URL 使用浏览器 `fetch`，跨域资源需要服务端允许 CORS。无构建工具时，直接在 `<script type="module">` 中从 `./dist/browser/ofdjs.js` 导入 `getDocument`；此文件已经打包 ZIP 依赖。通过 HTTP 服务访问即可。

## 通用阅读器

原生 JavaScript、Vue 等应用可直接调用 `createViewer`。容器需要有明确的高度，例如 `<div id="reader" style="height:80vh"></div>`。阅读器会在容器内创建滚动区域，无需 React 或额外样式表。

```js
import { createViewer } from '@ofdjs/viewer';

const viewer = createViewer({
  container: document.getElementById('reader'),
  virtual: true,
  scale: 1,
});
const unsubscribe = viewer.on('pageChange', ({ pageNumber, numPages }) => {
  console.log(pageNumber, numPages);
});
// 如需元数据，直接使用阅读器已打开的文档。它由阅读器负责释放。
viewer.on('load', doc => console.log(doc.metadata));
await viewer.load('/sample.ofd');

// 在按钮事件中调用 viewer.nextPage()、viewer.fitToWidth() 等。
// 组件卸载时调用 unsubscribe() 和 viewer.destroy()。
```

`await viewer.load(file)` 完成时，页面可能仍在绘制。需要在当前页显示后隐藏加载动画时，在调用 `load` 前订阅 `renderEnd`，检查事件的 `pageNumber === viewer.getPageNumber()`，避免把预加载页当成当前页。

| 方法 | 行为 |
| --- | --- |
| `load(source)` | 接受与 `getDocument` 相同的文件来源。文档加载完成时兑现 Promise，绘制异步进行。加载失败时触发 error 并拒绝 Promise。传入 null 清空文档。 |
| `prevPage()`、`nextPage()`、`goToPage(n)` | 页码从 1 开始，越界时忽略。虚拟模式滚动到目标页。 |
| `setVirtual(enabled)` | 切换连续滚动与分页，保留当前页 |
| `zoomIn()`、`zoomOut()`、`setScale(n)`、`fitToWidth()` | 默认比例 1，支持 0.1 到 4，缩放步长 0.25 |
| `rotate(degrees)`、`rotateLeft()`、`rotateRight()` | 相对旋转，角度为 90 的整数倍，正值顺时针 |
| `getState()`、`getPageNumber()`、`getPageCount()` | 获取状态快照、当前页和总页数 |
| `on(event, listener)` | 返回取消订阅函数 |
| `destroy()` | 取消加载和绘制，释放文档、监听器及阅读器创建的 DOM |

`change`、`pageChange`、`scaleChange`、`rotationChange` 回调接收 `ViewerState`，包含 `pageNumber`、`numPages`、`scale`、`rotation`、`virtual`、`loading`、`rendering`、`error` 和 `diagnostics`。滚动改变当前页也会触发 `pageChange`。每页绘制的 `renderStart` 和 `renderEnd` 回调接收 `{ pageNumber }`，包括预加载页。`load`、`error`、`diagnostics` 分别提供文档、异常和兼容性提示。重新加载会释放原文档。

## React

```tsx
import { OFDViewer } from '@ofdjs/viewer/react';
import '@ofdjs/viewer/react/style.css';

export function Preview({ file }: { file: File | null }) {
  return (
    <OFDViewer
      source={file}
      style={{ height: '80vh' }}
      initialScale={1}
      onLoad={doc => console.log(`${doc.numPages} pages`)}
      onError={error => console.error(error)}
      onDiagnostics={items => console.log(items)}
    />
  );
}
```

组件支持 React 18+。`source` 可以为 `null`；更换文件或卸载时自动取消任务并释放旧文档，支持 StrictMode。组件持有 `onLoad` 返回文档的生命周期，调用方不要提前 `destroy()`。二进制 source 应保持引用稳定，避免每次父组件渲染都新建数组触发重新加载。

默认分页显示。勾选“连续显示全部页”或使用 `<OFDViewer source={file} virtual />` 即可连续滚动阅读，关闭后回到视口顶部所在页。

虚拟滚动为每页创建占位，先按进入模式时的当前页尺寸估算，页面靠近视口时再校正实际尺寸。只绘制可见页并预加载前后各一页，离开范围后释放画布。缩放和旋转仅重绘当前范围。混合纸张尺寸可能导致滚动条长度变化。懒加载针对页面绘制，文件仍整体读取，已解析的页面和资源仍由文档缓存。

| 属性 | 说明 |
| --- | --- |
| `source` | OFD 文件、二进制数据、URL 或 null |
| `virtual` | 布尔值，默认 `false`（分页）。传入 `true` 开启虚拟滚动。属性变化时同步切换模式，用户也可通过工具栏切换。 |
| `toolbar` | 默认 `true` 使用内置工具栏，`false` 隐藏，传入函数可替换工具栏 |
| `onStateChange(state)` | 同步阅读器状态，适合外部工具栏 |
| `initialScale` | 初始缩放比例，默认 1 |
| `className` / `style` | 容器样式 |
| `onLoad(document)` | 文档加载完成，页面尚未保证绘制完成 |
| `onError(error)` | 加载或渲染失败 |
| `onDiagnostics(items)` | 每次页面绘制完成后的累计兼容性提示 |

### 自定义工具栏

`toolbar` 渲染函数接收 `ToolbarProps`。组件同步状态，业务侧提供布局与按钮。按钮可以直接使用 `actions` 中的翻页、缩放、旋转和模式切换方法。

```tsx
<OFDViewer source={file} virtual toolbar={({ state, actions }) => (
  <nav>
    <button disabled={state.pageNumber <= 1} onClick={actions.prevPage}>上一页</button>
    <span>{state.pageNumber} / {state.numPages}</span>
    <button disabled={state.pageNumber >= state.numPages} onClick={actions.nextPage}>下一页</button>
    <button onClick={actions.zoomIn}>放大</button>
  </nav>
)} />
```

### 把按钮放在阅读器外部

`ref` 提供通用阅读器的操作方法、状态查询和事件订阅。加载由 `source` 控制，组件卸载时自动销毁。

```tsx
import { useRef, useState } from 'react';
import { OFDViewer, type OFDViewerRef } from '@ofdjs/viewer/react';
import '@ofdjs/viewer/react/style.css';

function Preview({ file }: { file: File }) {
  const ref = useRef<OFDViewerRef>(null);
  const [canAdvance, setCanAdvance] = useState(false);
  return <>
    <button disabled={!canAdvance} onClick={() => ref.current?.nextPage()}>下一页</button>
    <OFDViewer ref={ref} source={file} toolbar={false} style={{ height: '80vh' }}
      onStateChange={s => setCanAdvance(s.pageNumber < s.numPages)} />
  </>;
}
```

## 格式支持

| 范围 | 当前实现 |
| --- | --- |
| ZIP / XML | 命名空间无关解析、相对/根路径、资源缓存、多文档索引 |
| 页面 | 优先页面 PhysicalBox，其次文档默认尺寸；兼容缺失默认 PageArea 但页面自带尺寸的文件；模板背景/前景、图层顺序、可见性、普通批注 Appearance |
| 文字 | TextCode、X/Y、DeltaX/DeltaY、g 重复、CTM、字号、横向缩放、填充/描边 |
| 字体 | 浏览器可解码的嵌入字体通过 FontFace 加载；缺失/不支持时回退并提示 |
| 路径 | M/S/L/Q/B/A/C，直线、贝塞尔曲线、椭圆弧、填充规则、线宽、虚线、端点/连接样式 |
| 绘图参数 | DrawParam、Relative 继承、对象和图层参数 |
| 颜色 | RGB、Gray、CMYK 近似转换，BitsPerComponent、Palette、Alpha |
| 裁剪 | Boundary、路径型 Clips；同一 Clip 的路径合并后裁剪 |
| 图片 | 浏览器 createImageBitmap 可解码的 PNG/JPEG/WebP 等；单位矩形 + CTM |
| 生命周期 | 加载取消、渲染取消、文档隔离、图片与字体释放 |

已知限制：

- 支持 SES/ASN.1 内嵌 PNG、JPEG、BMP 和 OFD 印章显示，按 StampAnnot 的位置及裁剪绘制。签名密码学验证尚未实现，不能据此判断文件完整性或法律有效性。
- JBIG2、部分 TIFF 等浏览器不支持的图片编码尚未接入；解码失败会提示，继续绘制其他内容。
- CGTransform 显式字形映射、复杂文字方向、文字形状裁剪、CompositeObject、渐变/图案填充、图像掩码与 ICC 色彩管理未完整支持。混合裁剪规则的复合区域可能与标准阅读器存在差异。
- 系统字体回退可能改变字形和无显式字距文字的布局；浏览器 Canvas 不提供任意 glyph ID 绘制。
- 文字提取返回对象文字及局部 Boundary，未提供页面级选择文字层、搜索高亮或无障碍文字布局。
- 暂无缩略图面板、打印接口、流式按页解压和完整解析 Worker。ZIP 异步解压后仍在主线程解析 XML，绘制每 100 个节点让出一次事件循环。
- `diagnostics` 是发现的兼容性问题清单，不是完整 OFD 合规性检查报告。

## 页面尺寸兼容处理

部分生成器省略 `Document.xml/CommonData/PageArea`，只在各页 `Content.xml/Area/PhysicalBox` 中指定尺寸。解析器允许加载此类文件，并通过 `MISSING_DEFAULT_PAGE_AREA` 提示；每页使用自身尺寸。若该页和文档默认尺寸均缺失，则 `getPage()` 返回包含页码的明确错误，不猜测 A4 或套用其他页面的尺寸。

回归测试使用自生成数据覆盖页面尺寸独立声明、默认尺寸继承、页面覆盖默认值及两处都缺失的情况。用户业务原件不放入仓库或发布包。

部分生成器还会为有文字内容的 `TextObject` 写入 `Boundary="0 0 0 0"`（或宽、高之一为零）。预览器保留 Boundary 原点、CTM 和 TextCode 坐标，取消该文字对象的矩形边界裁剪，并通过 `ZERO_TEXT_BOUNDARY` 提示可能的显示范围差异；文字提取保留原边界框。其他对象的零尺寸 Boundary 仍按空矩形裁剪，页面 PhysicalBox 仍要求宽、高均大于零；负尺寸、非有限数值和不完整边界框仍会报错。自生成回归用例覆盖实际文字像素、后续对象绘制和文字提取，外部业务文件仅用于本地验证。

## 资源限制

`getDocument(source, options)` 可配置：

| 选项 | 默认值 |
| --- | --- |
| `maxFileSize` | 64 MiB 压缩大小 |
| `maxUncompressedSize` | 256 MiB ZIP 声明解压总量 |
| `maxEntries` | 10,000 ZIP 条目 |
| `documentIndex` | 0，选择 DocBody |
| `signal` | 可选加载取消信号 |

`render` 的 `maxCanvasPixels` 默认 32,000,000，超出会报错，请降低 scale 或 pixelRatio。拒绝 DTD/实体声明、向 ZIP 根之外遍历的路径及重复规范化条目。这些限制不是对所有恶意压缩包/字体/图像的隔离保证；依赖浏览器与解码库的实现。

## 验证

```bash
npm run typecheck
npm test
npx playwright install chromium
npm run test:browser
# 或使用已经安装的 Chrome
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
# 添加外部真实样本（不将第三方文件再分发进仓库）
OFD_REFERENCE_FILES=/path/a.ofd,/path/b.ofd PLAYWRIGHT_CHANNEL=chrome npm run test:browser
```

核心测试覆盖路径解析、文字/模板模型、非法文件、取消与资源限制；浏览器测试检查实际像素、交互、错误恢复、取消和文档隔离。外部样本测试逐页渲染，不代表与标准阅读器逐像素一致。

## 代码结构

```text
src/core/archive.ts     获取文件、ZIP 解压、XML 缓存
src/core/xml.ts         XML / 路径 / 数值工具
src/core/document.ts    文档、页面、资源与生命周期
src/core/path.ts        OFD 路径到 Canvas 指令
src/core/render.ts      Canvas 渲染任务
src/viewer/             通用阅读器、页面调度和状态事件
src/react/              React 组件、默认工具栏与样式
scripts/sample.mjs     自有演示 OFD 生成器
tests/                 单元与浏览器测试
demo/                  本地集成示例
```

## 参考与许可

参考用户指定的 [DLTech21/ofd.js](https://github.com/DLTech21/ofd.js)（Apache-2.0）与 [besthqs/bestofdview](https://github.com/besthqs/bestofdview) 的项目说明及 OFD 处理思路。实现为独立编写，未复制其源码、字体或签章算法；参考仓库的文件仅用于本地兼容性验证。`fflate` 为 MIT 许可。项目采用 MIT 许可。
