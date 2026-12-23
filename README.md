# Jeremy Thierry Chan — Digital Universe

七座站点的连续 WebGL 世界。**不是**七个页面各自带一个 3D 背景：一个持久的画布、一条闭合轨道，滚动是推进，点击是跃迁。

创意方向与技术架构见 **[docs/CREATIVE-DIRECTION.md](docs/CREATIVE-DIRECTION.md)**。那份文档是施工图，这份只说怎么跑。

## 两个应用（2026-12-23 起已对调）

> 旧版 Vue 站点回到主地址 `/portfolio/`；本仓库里的 3D 动画版归档到 `/portfolio/archive/`。

```
/                 旧站   原 Vue 3 站点（主地址）
/archive/         动画版 Astro + React + React Three Fiber（归档）
legacy/           旧站源码
src/              动画版源码
dist/             旧站产物（根）
dist-animated/    动画版产物（构建时生成）
dist/archive/     动画版的线上位置，由 merge 脚本合并
```

- 旧站占 `/portfolio/`，由 `legacy/` 独立构建
- 动画版占 `/portfolio/archive/`（Astro `base: '/portfolio/archive/'`），独立构建后合并
- 两边都用 `legacy/src/content/` 的内容层，数字不重复抄写
- 站内链接：动画版 06 Archive 的方碑与 HUD 链接现在指向 `/portfolio/`（现站）

旧站用 **hash 路由**：GitHub Pages 只会用**站点根目录**的 404.html 兜底，`/portfolio/about` 这类深链刷新时会落到 404。hash 路由不需要服务器重写，不会因为刷新挂掉。

## 命令

```bash
npm ci                    # 新站依赖
cd legacy && npm ci       # 旧站依赖（必须分开装：两边都用 node_modules，混装会互相删包）

npm run dev               # 动画版开发服务器（base /portfolio/archive/）
npm run build             # 动画版 → dist-animated/
npm run build:legacy      # 旧站 → dist/
npm run build:all         # 旧站 → dist/，动画版 → dist-animated/，合并进 dist/archive/
```

## 视觉自检（这个项目最重要的一条命令）

```bash
PLAYWRIGHT_BROWSERS_PATH="$PWD/.pw-browsers" node scripts/shoot.mjs
```

它真的启动 Chromium、加载页面、**从画布里读像素**并断言三件事：画面不是纯色、中心与边缘有差异、颜色数量足够。一个 WebGL 场景可以编译通过、挂载成功、然后画出一块黑矩形——只有这条命令能把那种情况抓出来。

截图写到 `shots/`（已被 gitignore），给人看。**注意：跑在 SwiftShader 上，不是真 GPU，只能证明"画出来了"，不能证明"流畅"。**

第一次使用前要装浏览器：

```bash
PLAYWRIGHT_BROWSERS_PATH="$PWD/.pw-browsers" npx playwright install chromium
```

浏览器必须装在工作区内（`.pw-browsers/`）——沙箱不允许写 `~/Library/Caches`，用默认路径会失败。同理 npm 缓存要设 `npm_config_cache="$PWD/.npm-cache"`。

## 现状（S0 地基）

- ✅ 旧站回到主地址 `/portfolio/`，可独立构建与访问；动画版在 `/portfolio/archive/`
- ✅ 新站骨架：Astro + R3F 单画布、按时段取色的调色板、指针视差相机、指针光源、无 WebGL 时的等价静态内容
- ✅ 视觉自检可用（像素级断言）
- ✅ 首站 **00 Identity**：线框二十面体 + 内核 + 点云，转速由滚动速度驱动
- ✅ 第二站 **02 Visual**：32 张照片的纵深走廊，缓慢后退、远端雾化、越界回卷。独立预览页 `/portfolio/scene/02`
- ✅ **相机轨道**：滚动 = 站点之间位移，段内插值 + 拱高，到达精确；站点按 `data-station` 交接（CSS 驱动）
- ✅ **按距离挂载**：站点只在相机靠近时绘制，避免不同站的内容互相穿帮
- ✅ 01 Creation（25 块按 tier 分三层壳）· 05 Exploration（50 条时间线绕成螺旋）
- ✅ 06 Archive（静止的方碑 + 旧站配色碎片；**点击或键盘链接进入现站 /portfolio/**）
- ✅ 两个入口都被验证：根目录返回 200 且含旧站 `#app`，`/portfolio/archive/` 返回 200 且含动画版 `.stage`
- ✅ 04 Language（四层语言膜，层距缓慢呼吸）
- ✅ **六站全部接入**（03 Sound 按你的决定不做）
- ✅ **站点进度轨**：右侧一站一按钮，已走过的一段有进度条，可点击直达
- ✅ **键盘导航**：End / Home / ↓ / ↑ / PageUp / PageDown 逐站移动，焦点跟随
- ✅ **转场信号**：相机把移动速度写成 `--travel`，转场遮罩与进度轨都由它驱动（不经过 React 状态）
- ✅ **移动端降级**：按设备收紧 DPR 上下限；02 站纹理分批挂载，手机 p95 从 66.6ms 降到 16.8ms
- ✅ **自适应 DPR**：帧率低于阈值时降、富余时升，步进有守卫（见下方"已知缺口"）
- ✅ **Rapier 物理（01 站）**：25 个方块可被指针推开并弹回原位；物理包 2.2MB，**到达该站才加载**
- ✅ **3D 物体互跳（01 站）**：点击方块打开该项目的检查器（标题、描述、技术栈、状态、链接），Escape 关闭
- ✅ **画布铺满视口的守卫**：每张 3D 截图都断言渲染器真的在页面上（见下方"测量教训"）
- ✅ **终端彩蛋**：反引号打开，`stations` / `go <id>` / `archive` / `whoami` / `clear` / `exit`；输入框内方向键不会移动相机
- ⏸ **03 Sound**：按你的决定不做（站点编号里保留空位，00 01 02 · 04 05 06）

**对照 brief 的状态：无剩余项。**

## 已知缺口

- **Experience 打包 870 KB / gzip 236 KB**，目前随首屏一起加载。代码分割待做。
- **没有真机性能数据。** 而且此前的帧率全部作废：那些数字是在 **300×150** 的画布上测的（见"测量教训"）。修正后在 1280×800 上、SwiftShader 软件光栅下：首屏 26fps（中位 33ms）、01 站 49fps、其余 55–60fps。SwiftShader 是 CPU 渲染，这些数字是下限而不是预测。
- **快进的实际耗时**：实测从 06 一次回到 00 全程 **1.4 秒**，没有停顿。自检里的 30 秒等待是给 CI 慢 runner 的余量，不代表真实卡顿——此前把它写成"已知卡顿"是推测，已更正。
- **画面自检必须固定配色**。站点配色跟随访问者本地时间，同样的画面在早上（浅底深物）和夜里（深底亮物）像素统计完全不同。截图用 `?mood=` 固定，并且单独留了一张 `identity-morning` 覆盖浅色配色——否则这条检查会在下午通过、第二天早上失败。
- **01 站的方块之间不会互相碰撞**。物理体本身是 Rapier 真实刚体，但没有 collider；指针是一段 JS 计算的斥力场。原因见 `CreationPhysics.jsx` 顶部：带 collider 时，被推进邻块的方块会停在离原位几百个千分之一处不再回来（实测 0.3），而这站的承诺是"推了会回来"。代价是方块互不碰撞——对悬空星座而言看不出来。
- **物理包 2.2MB（懒加载）**。已在自检中确认首屏不会请求它，但它是这个项目里最大的一次体积让步。若嫌重，可改为仅在用户于 01 站移动指针后才加载。
- **站点按 20 单位半径挂载**。这个值是被实测逼出来的：28 单位时，01 站会把 02 站的 32 张纹理一起挂载，帧率从 60 掉到 36.9。
- **a11y**：静态内容已完整可读，但键盘探索模式、焦点管理、屏幕阅读器播报尚未实现。
- **CI 会跑视觉自检**（`node scripts/shoot.mjs --no-build`），帧率门槛在 CI 上降为兜底的 5fps（共享 runner 的 CPU 光栅测的是 runner 不是站点），本地仍是 20fps。
- 动画版的 `canonical` / `og:url` 已改为 `/portfolio/archive/`；旧站回到根目录后其 `canonical` 正好指向自己。

## 测量教训：九轮里最重要的一条

这个自检有九轮都在报告一个构图良好、稳定 60fps 的站点。

而画布从来没有出现在页面上。

Astro 会把 `<style>` 里的选择器改写成 `.world[data-astro-cid-XXXX]`，只有写在该 `.astro` 文件里的元素才会拿到这个属性。`.world` 是 React 渲染的，拿不到——于是 `position: fixed; inset: 0` 从未生效，画布一直是文档流里一个 300×150 的元素。

**所有像素统计都读画布的缓冲区，缓冲区与画布在页面上的位置无关。** 所以自检看不到它，而帧率是在四万五千个像素上测的，不是一百万。

现在的守卫是布局层面的：每张 3D 截图都断言画布的包围盒铺满视口。像素统计永远发现不了这类错误，只有布局能。
