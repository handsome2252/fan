# 接触网施工安装 · 课程学习站

南京铁道职业技术学院 · 教学与比赛项目（比赛全称 / 届次待定，见下方“待定事项”）。

纯静态多页站点：原生 HTML / CSS / JS，无框架、无构建、无 `fetch`、无 ES module；所有资源使用相对路径，可本地双击打开，也可直接发布到 GitHub Pages。

## 页面结构

| 文件 | 内容 |
|---|---|
| `index.html` | 首页：hero、课程概览、九大模块入口、学习路径、数据指标（workbuddy 统计脚本仅在本页第 7 行出现一次） |
| `learn.html` | 学习页：9 章目录 + 章节详情（每章 7 段：一句话 / 现场用处 / 小白版 / 专业版折叠 / 术语卡 / 常见误区 / 自测 3 题）；支持 `learn.html#ch7` 深链 |
| `graph.html` | 知识图谱：原 SVG 图谱迁出，节点选章、小节展开知识点、上下章、跳转学习页 |
| `cases.html` | 实验 / 案例：4 个现场案例，关联链接指向 `learn.html#chN` |
| `sim.html` | 虚拟仿真（规划中）：仅方向说明，无入口、无跳转、无外部链接 |
| `assets/site.css` | 公共样式与响应式 / 打印 / 减弱动效 |
| `assets/site.js` | 公共交互：导航、进度、学习页渲染、图谱、折叠、术语弹窗、自测 |
| `assets/data.js` | 公共数据 `window.COURSE_DATA`：9 章目录 + 9 章正文 |
| `assets/img/ch1.svg` ~ `ch9.svg` | 本地 SVG 配图占位图（待替换为实拍照片 / 工程图） |
| `待确认清单.md` | 数值、标准与未定信息清单（内部工作文档，随仓库可见，站点未链接） |

本仓库根目录即成品站点。旧版简化页面留下的 `style.css`、`tp/` 保留未动（新版页面不引用）；旧版 `index.html` 已被新版覆盖，可在 git 历史中找回。`index.backup-*.html`、`sim-platform/` 等如后续放入，已被 `.gitignore` 排除，不会随 GitHub Pages 发布。

## 本地打开

- 直接双击 `index.html` 即可（`file://` 可用）。
- 或在本目录执行 `python -m http.server 8000`，访问 `http://localhost:8000/`。
- 学习进度保存在浏览器 localStorage（键 `ocs-course-progress-v1`）；`file://` 下额外用 `window.name` 在同标签页跨页同步。

## 发布到 GitHub Pages

1. 在 GitHub 新建仓库（例如 `catenary-course`），把本目录作为仓库根目录（`index.html`、`learn.html`、`graph.html`、`cases.html`、`sim.html`、`assets/`、`.nojekyll` 必须在根目录）。
2. 推送默认分支（如 `main`）。`.gitignore` 保留原 `.vscode/`、`试验/` 忽略规则，并排除备份与 `sim-platform/` 等；`.nojekyll` 已创建，GitHub Pages 会按原样提供静态文件。
3. 打开仓库 **Settings → Pages → Build and deployment**：Source 选 **Deploy from a branch**，Branch 选 `main`、目录选 `/ (root)`，保存。
4. 等待 1–2 分钟，访问 `https://<用户名>.github.io/<仓库名>/`。所有链接均为相对路径，项目页子路径（`/仓库名/`）和用户主页（`/<用户名>.github.io/`）都无需改配置。
5. 每次 `git push` 后自动重新发布；建议首次发布后检查：五页导航切换、`learn.html#ch7` 深链、术语弹窗、自测判分、375px 窄屏无横向滚动。

> 说明：首页第 7 行的 workbuddy 统计脚本和 AI 课程助手外链属于外部资源，断网时不影响站点任何学习功能。若比赛/学校要求去除统计脚本，只需删除 `index.html` 中该 `<script>` 一行。

## 已确认信息（2026-12-16）

- 学校：南京铁道职业技术学院
- 用途：教学与比赛
- 部署：GitHub Pages

## 待定事项（代码中已用注释标出）

以下内容尚未确认，**不要猜测填入**；代码中的位置：

- `index.html` 头部大段注释：比赛全称/届次/赛项、指导教师与团队署名、校徽与校色、课程/专业全称、教材与学时、标准版本、实拍图、设备清单、自测定位、校内内容、仓库地址/域名。
- `assets/data.js` 顶部注释：正文来源、`数值待核`回填、配图替换方式、自测与校内内容。
- `assets/site.js` 的 `PROGRESS_KEY` 旁：旧版进度 localStorage key 兼容（如有）。
- `learn.html` / `graph.html` / `cases.html` / `sim.html` 顶部注释：教材章节、案例数值、仿真上线安排等。
- `待确认清单.md`：逐章 64 处「数值待核」、原案例数值与待确认问题总表。
