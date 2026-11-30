# 星榜 StarScope

一个免费、可自托管的 GitHub 开源项目排行榜。每天自动抓取真实数据，按日/周/月/总榜展示，点进项目可读通俗中文介绍、使用方式，并按你的设备（Windows / macOS / Linux / 安卓 / iOS）推荐 GitHub 官方 Release 安装包，一键下载。

**所有数据来自 GitHub 官方接口与 Trending 页面，不人工干预排序，不托管任何二进制文件。**

---

## 功能

- **四档榜单**：日榜（今日涨星）、周榜、月榜、总榜（历史星数）
- **资源类型筛选**：电脑软件 / 安卓应用 / iOS-iPadOS / AI 工具 / 网站服务 / 命令行 / 资源合集，点选后自动切到全库浏览，不受当前榜单项目数限制
- **定向资源抓取**：除星数总榜外，按桌面应用、安卓 App、iOS App、AI Agent、自托管网站、CLI、awesome 清单等主题各抓一批高星项目，避免总榜被框架和教程占满
- **识别依据可见**：每个资源标签都写明证据（如「官方 Releases 提供 APK 安装包 3 个」「iOS 源码，未发现 IPA，需自行签名」），没有安装包就绝标成有
- **有安装包优先**：排序可选「有安装包优先」，列表直接显示 ▣/▯/◐/✦/◍ 徽章与一句话证据
- **分类筛选**：AI、开发工具、前端、后端、移动端、效率工具、安全、影音、学习资源等
- **商业模式**：区分「纯开源免费」与「有付费云/企业版」，可筛选
- **项目详情**：中文通俗介绍、亮点、上手步骤、热度趋势、原始简介、资源类型识别依据
- **智能下载**：自动识别设备平台，匹配对应安装包；支持切换版本与其他平台
- **命令行安装**：11 个项目提供经过 README 核对的安装命令；其余给出明确的包管理器搜索命令，不编造安装方式
- **名次变化**：每次抓取保存当日排名快照，下次更新时显示「NEW 上榜」与 ↑/↓ 名次变化，并在筛选栏标注对比时间
- **AI 链接识别**：从抖音链接、分享文案或口播转写文本中识别开源项目，输出置信度、证据和相似推荐
- **实时刷新**：点顶部「立即刷新」直接调用 GitHub API 拉取最新星数
- **搜索实时补充**：输入关键词时额外调用 GitHub 官方 Search API，把长尾仓库（如「短剧」「漫剧」）临时并入结果；本地快照保留中文介绍，实时结果带「实时」标记
- **历史回溯**：选择过往日期查看当日榜单快照
- **深色/浅色主题**、搜索（按 `/` 聚焦）、响应式布局
- **每天自动更新**：GitHub Actions 定时抓取并提交数据，GitHub Pages 自动部署

---

## 本地运行

需要 Node.js 20+。

```bash
npm install
npm run fetch     # 抓取真实数据，生成 public/data/latest.json
npm run dev       # 启动开发服务器
```

打开终端提示的地址即可。可选环境变量：

```bash
GITHUB_TOKEN=ghp_xxx npm run fetch   # 强烈建议，避免 60 次/小时限流
AI_API_KEY=sk-xxx npm run fetch      # 可选，AI 生成中文通俗介绍
```

---

## 部署到 GitHub Pages（全免费）

### 1. 创建仓库并推送代码

```bash
git init
git add .
git commit -m "init: StarScope"
git remote add origin https://github.com/<你的用户名>/starscope.git
git branch -M main
git push -u origin main
```

### 2. 开启 GitHub Actions 的写权限

仓库 → **Settings** → **Actions** → **General** → Workflow permissions → 选择 **Read and write permissions**，保存。
（这样每日抓取任务才能把新数据提交回仓库。）

### 3. 开启 GitHub Pages

仓库 → **Settings** → **Pages** → Build and deployment → Source 选择 **GitHub Actions**。

### 4. 触发首次数据抓取

仓库 → **Actions** → 左侧选择「每日更新榜单数据」→ **Run workflow**。
抓取完成后会自动提交数据，随后「部署到 GitHub Pages」自动运行。

### 5. 打开你的网站

部署完成后，访问 `https://<你的用户名>.github.io/<仓库名>/`。

> 定时任务为每天 UTC 18:00（北京时间次日 02:00）自动运行。也可以随时在 Actions 页面手动触发刷新。

---

## 可选配置

### AI 中文介绍

在仓库 **Settings → Secrets and variables → Actions** 添加：

| Secret | 说明 |
|---|---|
| `AI_API_KEY` | OpenAI 兼容接口的密钥（DeepSeek、OpenAI、通义等均可） |
| `AI_BASE_URL` | 接口地址，默认 `https://api.openai.com/v1` |
| `AI_MODEL` | 模型名，默认 `gpt-4o-mini` |

未配置时，项目会展示编辑精选介绍 / 原始英文简介，功能不受影响。

### 商业模式标注

编辑 `data/commercial.json`，格式为：

```json
{
  "owner/repo": { "type": "freemium", "note": "开源自托管免费；云服务付费" }
}
```

`type` 取值：`free`（纯开源免费）、`freemium`（有付费版）、`paid`（付费为主）。未标注的项目默认 `free`。

### 编辑精选介绍

编辑 `data/intro-seed.json`，key 为小写的 `owner/repo`，包含 `descriptionZh`、`usage`、`highlights` 三个字段。优先级高于 AI 生成。

---

## AI 识别抖音链接（会话内可用）

在 WorkBuddy 对话里直接使用，不需要服务器，也不需要 API Key：

```bash
# 粘贴视频文案 / 分享口令里的文字
node scripts/recognize-link.mjs --text "这个博主用的 n8n 做自动化工作流..."

# 丢一个抖音链接（只尝试读取公开页面元数据）
node scripts/recognize-link.mjs --url "https://v.douyin.com/xxxx/"

# 传入语音转写后的文本文件
node scripts/recognize-link.mjs --file transcript.txt

# 结构化输出
node scripts/recognize-link.mjs --text "..." --json
```

识别原理：别名表 + 项目名模糊匹配 + 关键词/主题相似度，输出候选项目、置信度和证据句。
**抖音官方不提供完整口播/字幕接口**，所以链接方式只拿得到标题和描述；想要准确识别，最稳的是在抖音 App 里复制文案，或把视频/音频文件交给 WorkBuddy 做免费语音转写，再把转写文本传给脚本。

置信度参考：≥0.75 高置信；0.5–0.75 可能；<0.5 只作相似度推荐。识别结果一律标注"仅供参考"，不假装确定。

---

## 数据准确性说明

| 数据项 | 来源 | 准确性保障 |
|---|---|---|
| 星数、Fork、语言、License | GitHub REST API | 官方接口实时数据 |
| 日/周/月涨星 | GitHub Trending 页面 | 官方榜单；缺失时用每日快照差值 |
| 总榜排序 | GitHub Search API | 按 stars 排序，不人工干预 |
| 安装包 | GitHub Releases API | 只展示作者发布的官方 assets，直链下载；checksum/签名文件不作为下载项 |
| 资源类型 | Releases 文件名 + GitHub topics + 官网 + 语言 | 每条标签附识别依据；无 APK/IPA 时明确写「源码，需自行编译/签名」 |
| 收录范围 | 星数总榜 + 19 组主题定向搜索 | 多组真实 GitHub Search 结果合并去重，不写死虚构项目；搜索时再按关键词实时补充 |
| 名次变化 | `data/snapshots/ranks-*.json` | 只对比同一来源、同一口径的上一次排名；首次运行没有基准时不显示徽章 |
| 中文介绍 | 基于真实 README 整理 / AI 生成 / 原文 | 标注来源，不把猜测当事实 |
| 安装命令 | `data/install-commands.json`（README 核对） | 无核对命令时只给搜索命令，并明确标注 |

- 抓取失败时写入 `warnings`，前端显示快照时间，**不会用旧数据冒充新数据**。
- 本地开发环境若无法访问 GitHub Trending 页面，会使用 `data/trending-fallback.json` 中的真实快照，并在数据里标注。生产环境 Actions 直连抓取实时数据。
- 并非所有项目都有 Release 安装包；没有的项目会明确提示「仅源码」，不编造下载链接。

---

## 目录结构

```
├── src/                      前端源码
│   ├── components/           界面组件（榜单、详情、下载面板等）
│   ├── hooks/useAppData.ts   数据加载与实时刷新
│   ├── styles/global.css     设计系统与主题
│   └── types.ts              类型定义
├── scripts/fetch-data.mjs    抓取脚本（API + Trending + 快照 + AI 介绍）
├── data/
│   ├── commercial.json       商业模式标注表
│   ├── intro-seed.json       编辑精选中文介绍
│   ├── releases-seed.json    本地开发降级用的真实 Release 快照
│   ├── trending-fallback.json 本地开发降级用的真实 Trending 快照
│   ├── intro-cache.json      AI 介绍缓存（自动生成）
│   └── snapshots/            每日星数快照（自动生成）
├── public/data/
│   ├── latest.json           前端读取的最新榜单（自动生成）
│   └── history/              历史榜单快照（自动生成）
├── .github/workflows/
│   ├── update-data.yml       每日定时抓取
│   └── deploy.yml            静态站部署
└── README.md
```

---

## 常见问题

**Q：为什么有些项目没有下载按钮？**
A：很多开源项目只发布源码，不提供编译好的安装包。此时详情页会显示"暂未提供 Release 安装包"并引导阅读 README。

**Q：刷新按钮为什么只更新总榜星数？**
A：浏览器前端直接调用 GitHub API 只能拿到实时星数；涨星榜依赖每日快照差值，由定时任务每天更新。前端会明确标注数据来源。

**Q：下载安全吗？**
A：所有下载链接都是 GitHub 官方 `releases/download/...` 地址，星榜不镜像、不中转任何文件。仍建议核对发布者与文件名。

**Q：完全免费吗？**
A：GitHub Actions、GitHub Pages、GitHub API 在正常使用量下均免费。AI 中文介绍是可选功能，不配置也能完整使用。
