# Jeremy Thierry Chan — Digital Universe

七座站点的连续 WebGL 世界。**不是**七个页面各自带一个 3D 背景：一个持久的画布、一条闭合轨道，滚动是推进，点击是跃迁。

创意方向与技术架构见 **[docs/CREATIVE-DIRECTION.md](docs/CREATIVE-DIRECTION.md)**。那份文档是施工图，这份只说怎么跑。

## 两个应用

```
/             新站   Astro + React + React Three Fiber（本仓库根目录）
legacy/       旧站   原 Vue 3 站点，冻结保留
dist/archive/ 旧站的线上位置，构建时生成
```

- 新站占 `/portfolio/`
- 旧站占 `/portfolio/archive/`，**不参与新站的构建**，由自己的工具链单独产出后合并
- 内容层（25 项目 / 50 时间线 / 32 照片 / 5 证言）仍然在 `legacy/src/content/`，新站直接读它而不是重抄一份

旧站为什么改用 **hash 路由**：GitHub Pages 只会用**站点根目录**的 404.html 兜底，`/portfolio/archive/about` 这种深链刷新时会落到新站的 404。hash 路由不需要服务器重写，归档永远不会因为刷新挂掉。寒酸的 URL 换永久可用，对归档是划算的。

## 命令

```bash
npm ci                    # 新站依赖
cd legacy && npm ci       # 旧站依赖（必须分开装：两边都用 node_modules，混装会互相删包）

npm run dev               # 新站开发服务器
npm run build             # 新站 → dist/
npm run build:archive     # 旧站 → dist-archive/
npm run build:all         # 两个都构建并合并进 dist/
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

- ✅ 旧站已归档，在 `/portfolio/archive/` 可独立构建与访问
- ✅ 新站骨架：Astro + R3F 单画布、按时段取色的调色板、指针视差相机、指针光源、无 WebGL 时的等价静态内容
- ✅ 视觉自检可用（像素级断言）
- ✅ 首站 **00 Identity**：线框二十面体 + 内核 + 点云，转速由滚动速度驱动
- ✅ 第二站 **02 Visual**：32 张照片的纵深走廊，缓慢后退、远端雾化、越界回卷。独立预览页 `/portfolio/scene/02`
- ✅ **相机轨道**：滚动 = 站点之间位移，段内插值 + 拱高，到达精确；站点按 `data-station` 交接（CSS 驱动）
- ✅ **按距离挂载**：站点只在相机靠近时绘制，避免不同站的内容互相穿帮
- ✅ 01 Creation（25 块按 tier 分三层壳）· 05 Exploration（50 条时间线绕成螺旋）
- ✅ 06 Archive（静止的方碑 + 旧站配色碎片；**点击或键盘链接进入 /portfolio/archive/**）
- ✅ 归档可达性已被验证：`/portfolio/archive/` 返回 200 且含旧站挂载点
- ✅ 04 Language（四层语言膜，层距缓慢呼吸）
- ✅ **六站全部接入**（03 Sound 按你的决定不做）
- ✅ **站点进度轨**：右侧一站一按钮，已走过的一段有进度条，可点击直达
- ✅ **键盘导航**：End / Home / ↓ / ↑ / PageUp / PageDown 逐站移动，焦点跟随
- ✅ **转场信号**：相机把移动速度写成 `--travel`，转场遮罩与进度轨都由它驱动（不经过 React 状态）
- ✅ **移动端降级**：按设备收紧 DPR 上下限；02 站纹理分批挂载，手机 p95 从 66.6ms 降到 16.8ms
- ✅ **自适应 DPR**：帧率低于阈值时降、富余时升，步进有守卫（见下方"已知缺口"）
- ✅ **Rapier 物理（01 站）**：25 个方块可被指针推开并弹回原位；物理包 2.2MB，**到达该站才加载**
- ⬜ 3D 物体互跳、彩蛋/终端
- ⬜ 03 Sound（**按决定暂不做**）
- ⬜ Rapier 物理（只计划用在 01 Creation）

## 已知缺口

- **Experience 打包 870 KB / gzip 236 KB**，目前随首屏一起加载。代码分割待做。
- **没有真机性能数据**。自适应 DPR 与降级链还没实现，等场景多起来再按实测调。
- **画面自检必须固定配色**。站点配色跟随访问者本地时间，同样的画面在早上（浅底深物）和夜里（深底亮物）像素统计完全不同。截图用 `?mood=` 固定，并且单独留了一张 `identity-morning` 覆盖浅色配色——否则这条检查会在下午通过、第二天早上失败。
- **01 站的方块之间不会互相碰撞**。物理体本身是 Rapier 真实刚体，但没有 collider；指针是一段 JS 计算的斥力场。原因见 `CreationPhysics.jsx` 顶部：带 collider 时，被推进邻块的方块会停在离原位几百个千分之一处不再回来（实测 0.3），而这站的承诺是"推了会回来"。代价是方块互不碰撞——对悬空星座而言看不出来。
- **物理包 2.2MB（懒加载）**。已在自检中确认首屏不会请求它，但它是这个项目里最大的一次体积让步。若嫌重，可改为仅在用户于 01 站移动指针后才加载。
- **站点按 20 单位半径挂载**。这个值是被实测逼出来的：28 单位时，01 站会把 02 站的 32 张纹理一起挂载，帧率从 60 掉到 36.9。
- **a11y**：静态内容已完整可读，但键盘探索模式、焦点管理、屏幕阅读器播报尚未实现。
- **CI 只验证构建**，不跑视觉自检（CI 装浏览器代价大）。视觉自检目前是本机步骤。
- 旧站的 `canonical` / `og:url` 仍指向 `/portfolio/`，归档页其实不该和新站争索引——待改成归档地址或移除。
