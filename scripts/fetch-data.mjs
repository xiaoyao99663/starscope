#!/usr/bin/env node
/**
 * 星榜 StarScope · 数据抓取脚本
 *
 * 数据源：
 *   1. GitHub REST API  —— 仓库信息、星数、Releases 安装包
 *   2. GitHub Trending  —— 日/周/月涨星榜（官方页面，非 API）
 *   3. 历史快照          —— data/snapshots/YYYY-MM-DD.json，用于计算涨跌幅
 *
 * 核心原则：只写真实抓到的数据。抓取失败记录到 warnings，绝不用旧数据冒充新数据，绝不编造。
 *
 * 环境变量：
 *   GITHUB_TOKEN     GitHub Token（强烈建议，未认证仅 60 次/小时）
 *   AI_API_KEY       可选，OpenAI 兼容接口密钥，用于生成中文通俗介绍
 *   AI_BASE_URL      可选，默认 https://api.openai.com/v1
 *   AI_MODEL         可选，默认 gpt-4o-mini
 *   MAX_REPOS        可选，限制处理仓库数（本地调试用）
 *   TOP_INTROS       可选，生成 AI 介绍的数量，默认 150
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as cheerio from 'cheerio'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DATA_DIR = path.join(ROOT, 'data')
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots')
// public/data 会被 Vite 原样复制到 dist，前端直接 fetch ./data/latest.json
const PUBLIC_DATA_DIR = path.join(ROOT, 'public', 'data')

const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || ''
const AI_KEY = process.env.AI_API_KEY || ''
const AI_BASE = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
const AI_MODEL = process.env.AI_MODEL || 'gpt-4o-mini'
const MAX_REPOS = Number(process.env.MAX_REPOS || 0) || 0
const TOP_INTROS = Number(process.env.TOP_INTROS || 150) || 150
const CONCURRENCY = Number(process.env.FETCH_CONCURRENCY || 6) || 6

const warnings = []
const today = new Date().toISOString().slice(0, 10)
const generatedAt = new Date().toISOString()

const apiHeaders = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'StarScope/1.0 (+GitHub Actions)',
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function log(...args) {
  console.log('[StarScope]', ...args)
}

/** 带限流处理与重试的 GitHub API 请求 */
async function ghGet(url, { raw = false, retries = 4 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { ...apiHeaders, ...(raw ? { Accept: 'application/vnd.github.raw+json' } : {}) },
        signal: AbortSignal.timeout(25000),
      })
      if (res.status === 200) return raw ? await res.text() : await res.json()
      if (res.status === 403 || res.status === 429) {
        const reset = Number(res.headers.get('x-ratelimit-reset') || 0)
        const waitMs = reset ? Math.max(0, reset * 1000 - Date.now()) : 1000 * (attempt + 1)
        if (waitMs > 0 && waitMs < 60000 && attempt < retries) {
          log(`API 限流，等待 ${Math.ceil(waitMs / 1000)}s 后重试`)
          await sleep(waitMs + 500)
          continue
        }
        warnings.push(`GitHub API 限流，跳过请求：${url}`)
        return null
      }
      if (res.status === 404) return null
      warnings.push(`GitHub API 返回 ${res.status}：${url}`)
      return null
    } catch (err) {
      if (attempt < retries) {
        await sleep(1200 * (attempt + 1))
        continue
      }
      warnings.push(`请求失败 ${url}：${err.message}`)
      return null
    }
  }
  return null
}

/** 简单并发池 */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await fn(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

/** 抓取 GitHub Trending 页面的涨星数据 */
async function fetchTrending(period) {
  const since = { daily: 'daily', weekly: 'weekly', monthly: 'monthly' }[period]
  const url = `https://github.com/trending?since=${since}`
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StarScope/1.0)' },
        signal: AbortSignal.timeout(30000),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const $ = cheerio.load(await res.text())
      const items = []
      $('article.Box-row').each((_, el) => {
        const $el = $(el)
        const href = $el.find('h2 a').first().attr('href') || ''
        const fullName = href.replace(/^\//, '').split('?')[0].trim().toLowerCase()
        if (!fullName || !fullName.includes('/')) return
        const text = $el.text().replace(/\s+/g, ' ')
        const match = text.match(/([\d,]+)\s+stars?\s+(?:today|this week|this month)/i)
        items.push({
          fullName,
          gained: match ? Number(match[1].replace(/,/g, '')) : 0,
          description: $el.find('p.col-9').first().text().replace(/\s+/g, ' ').trim(),
          language: $el.find('[itemprop="programmingLanguage"]').first().text().trim(),
        })
      })
      if (items.length === 0) warnings.push(`Trending ${period} 未解析到条目，页面结构可能已变化`)
      return items
    } catch (err) {
      if (attempt === 2) warnings.push(`Trending ${period} 抓取失败：${err.message}`)
      else await sleep(1500 * (attempt + 1))
    }
  }
  return []
}

/** 抓取按星数排序的仓库总榜 */
async function fetchSearchTop(pages = 3) {
  const out = []
  for (let p = 1; p <= pages; p++) {
    const url = `https://api.github.com/search/repositories?q=stars:%3E1000&sort=stars&order=desc&per_page=100&page=${p}`
    const data = await ghGet(url)
    if (!data || !Array.isArray(data.items)) {
      warnings.push(`GitHub Search API 第 ${p} 页抓取失败，总榜可能不完整`)
      break
    }
    out.push(...data.items)
    log(`Search API 第 ${p} 页：${data.items.length} 条`)
    if (data.items.length < 100) break
    await sleep(500)
  }
  return out
}

/**
 * 定向资源搜索：按用户实际使用场景补充项目，而不是只看全站星数总榜。
 * 全站 Top300 会被 star 数量极高的框架/教程/库占满，真正好用的桌面软件、
 * 安卓 App、AI 工具、可自托管的网站反而排不进去。这里按主题各取一批高星项目。
 * 每条都是 GitHub Search API 的真实结果，不写死任何虚构项目。
 */
const CURATED_QUERIES = [
  { id: 'desktop', label: '桌面软件', q: 'topic:desktop-app stars:>800' },
  { id: 'desktop-wide', label: '桌面软件', q: 'topic:desktop stars:>2000' },
  { id: 'android', label: '安卓应用', q: 'topic:android-app stars:>400' },
  { id: 'android-wide', label: '安卓应用', q: 'topic:android stars:>3000' },
  { id: 'ios', label: 'iOS / iPadOS', q: 'topic:ios stars:>1000' },
  { id: 'ios-app', label: 'iOS 应用', q: 'topic:ios-app stars:>200' },
  { id: 'ai-agent', label: 'AI 工具', q: 'topic:ai-agent stars:>800' },
  { id: 'llm', label: '大模型', q: 'topic:llm stars:>2000' },
  { id: 'selfhost', label: '自托管网站', q: 'topic:self-hosted stars:>1000' },
  { id: 'cli', label: '命令行工具', q: 'topic:cli stars:>1000' },
  { id: 'awesome', label: '资源合集', q: 'topic:awesome-list stars:>1000' },
  { id: 'webapp', label: '网站服务', q: 'topic:web-app stars:>1000' },
  { id: 'productivity', label: '效率工具', q: 'topic:productivity stars:>1000' },
  // 中文场景补盲：GitHub 总榜里短剧/漫剧/影视创作项目 star 普遍不高，
  // 但正是普通用户最常搜的资源，因此单独按关键词抓取，避免只搜到一个。
  { id: 'short-drama', label: '短剧', q: '短剧 in:name,description stars:>50' },
  { id: 'manju', label: '漫剧', q: '漫剧 in:name,description stars:>50' },
  { id: 'hongguo', label: '红果短剧', q: '红果 in:name,description stars:>50' },
  { id: 'drama-en', label: 'AI 短剧', q: 'short drama in:name,description stars:>100' },
  { id: 'ai-video', label: 'AI 视频', q: 'AI video in:name,description stars:>300' },
  { id: 'media-cn', label: '影视动漫', q: '影视 OR 动漫 in:name,description stars:>100' },
]

async function fetchCuratedSources() {
  const out = []
  for (const item of CURATED_QUERIES) {
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(item.q)}&sort=stars&order=desc&per_page=35`
    const data = await ghGet(url)
    if (!data || !Array.isArray(data.items)) {
      warnings.push(`定向资源抓取失败（${item.label}）：${item.q}`)
      continue
    }
    out.push(...data.items.map((r) => ({ ...r, curatedSource: item.id })))
    log(`定向 ${item.label}：${data.items.length} 条`)
    await sleep(400)
  }
  return out
}

/** 识别安装包适用的平台 */
export function detectPlatform(filename) {
  const n = filename.toLowerCase()
  if (/\.apk$/.test(n) || /android/.test(n)) return 'android'
  if (/\.ipa$/.test(n) || /ios/.test(n)) return 'ios'
  if (/\.exe$/.test(n) || /[-_.](win|windows)[-_.]/.test(n) || /win32|win64|x86_64-pc-windows/.test(n)) return 'windows'
  if (/\.dmg$/.test(n) || /[-_.](mac|macos|osx)[-_.]/.test(n) || /apple-darwin|darwin/.test(n)) return 'macos'
  if (/\.appimage$/.test(n) || /\.deb$/.test(n) || /\.rpm$/.test(n) || /\.snap$/.test(n) || /[-_.]linux[-_.]|unknown-linux/.test(n)) return 'linux'
  if (/\.(zip|tar\.gz|tgz)$/.test(n)) return 'universal'
  return 'other'
}

/**
 * checksum / 签名 / 元数据文件不是安装包，展示出来只会淹没真正的下载按钮，
 * 还会把数据文件撑到十几 MB 拖慢网页。这里只保留可安装/可运行的产物。
 */
const NOISE_ASSET = /\.(?:sig|sha\d+|sha256sums?|sha512sums?|asc|pem|blockmap|sbom|json|ya?ml|txt|pdf|epub|xml|md5|sum|sigstore|txt\.sig|dsc)$/i

/** 抓取仓库 Releases 与安装包 */
async function fetchReleases(fullName) {
  const data = await ghGet(`https://api.github.com/repos/${fullName}/releases?per_page=8`)
  if (!Array.isArray(data)) return []
  return data
    .filter((r) => !r.draft)
    .map((r) => ({
      tag: r.tag_name,
      name: r.name || r.tag_name,
      publishedAt: r.published_at,
      url: r.html_url,
      prerelease: !!r.prerelease,
      assets: (r.assets || [])
        .filter((a) => !NOISE_ASSET.test(a.name))
        .map((a) => ({
          name: a.name,
          size: a.size,
          downloads: a.download_count,
          url: a.browser_download_url,
          platform: detectPlatform(a.name),
        })),
    }))
    .filter((r) => r.assets.length > 0)
    .slice(0, 4)
}

/** 抓取 README 用于生成通俗介绍 */
async function fetchReadme(fullName) {
  const text = await ghGet(`https://api.github.com/repos/${fullName}/readme`, { raw: true, retries: 1 })
  if (typeof text !== 'string') return ''
  return text.replace(/\s+/g, ' ').slice(0, 4000)
}

// ---------- 分类规则 ----------
const CATEGORY_RULES = [
  { id: 'ai', name: 'AI 与大模型', icon: '✦', topics: ['ai', 'llm', 'artificial-intelligence', 'machine-learning', 'deep-learning', 'generative-ai', 'agent', 'chatgpt', 'rag', 'diffusion', 'transformer', 'stable-diffusion'], keywords: ['llm', 'ai agent', '大模型', '人工智能', 'gpt'] },
  { id: 'devtools', name: '开发工具', icon: '⌘', topics: ['developer-tools', 'cli', 'editor', 'ide', 'devops', 'testing', 'debugger', 'build-system', 'terminal'], keywords: ['command line', 'cli tool', 'developer tool', '终端'] },
  { id: 'frontend', name: '前端与 UI', icon: '◇', topics: ['frontend', 'react', 'vue', 'angular', 'svelte', 'typescript', 'javascript', 'css', 'ui-components', 'web', 'design-system'], keywords: ['frontend', 'ui framework', 'web framework'] },
  { id: 'backend', name: '后端与数据库', icon: '▤', topics: ['backend', 'database', 'api', 'server', 'microservices', 'sql', 'nosql', 'graphql', 'framework'], keywords: ['database', 'web server', 'orm'] },
  { id: 'mobile', name: '移动端', icon: '▯', topics: ['android', 'ios', 'mobile', 'flutter', 'react-native', 'swift', 'kotlin', 'mobile-app'], keywords: ['android app', 'ios app', 'mobile'] },
  { id: 'productivity', name: '效率与自托管', icon: '◈', topics: ['productivity', 'self-hosted', 'automation', 'notes', 'dashboard', 'homepage', 'workflow', 'no-code'], keywords: ['self-hosted', 'productivity', 'automation'] },
  { id: 'security', name: '安全与网络', icon: '⬡', topics: ['security', 'networking', 'vpn', 'proxy', 'privacy', 'password-manager', 'penetration-testing', 'firewall'], keywords: ['security', 'vpn', 'network'] },
  { id: 'media', name: '影音与创作', icon: '▷', topics: ['video', 'audio', 'music', 'image', 'design', 'game', 'streaming', 'player', 'renderer'], keywords: ['video player', 'music', 'image processing'] },
  { id: 'learning', name: '学习资源', icon: '◉', topics: ['awesome-list', 'tutorial', 'learning', 'books', 'course', 'roadmap', 'interview', 'cheatsheet'], keywords: ['awesome', 'tutorial', 'learning resources', 'curriculum'] },
  { id: 'other', name: '其他', icon: '·', topics: [], keywords: [] },
]

function classify(repo) {
  const topics = (repo.topics || []).map((t) => String(t).toLowerCase())
  const language = String(repo.language || '').toLowerCase()
  const desc = String(repo.description || '').toLowerCase()
  for (const cat of CATEGORY_RULES) {
    if (cat.id === 'other') continue
    if (topics.some((t) => cat.topics.includes(t))) return cat.id
    if (cat.keywords.some((k) => desc.includes(k))) return cat.id
    if (cat.id === 'frontend' && ['typescript', 'javascript', 'vue', 'svelte'].includes(language) && /ui|component|frontend|web/.test(desc)) return cat.id
    if (cat.id === 'mobile' && ['swift', 'kotlin', 'dart'].includes(language)) return cat.id
  }
  return 'other'
}

// ---------- 资源类型识别 ----------
/**
 * 用户真正关心的是「这是什么类型的资源、能不能装在我设备上」，
 * 而不是只有「AI / 前端 / 开发工具」这种主题分类。
 * 这里基于 Releases 的真实文件名、GitHub topics、官网与语言来打标，
 * 每条标签都附证据：没有 .ipa 就只标「iOS 源码」，绝不冒充有安装包。
 */
export const RESOURCE_KINDS = [
  { id: 'desktop', name: '电脑软件', icon: '▣', hint: 'Windows / macOS / Linux 安装包' },
  { id: 'android', name: '安卓应用', icon: '▯', hint: 'APK 安装包或安卓应用源码' },
  { id: 'ios', name: 'iOS / iPadOS', icon: '◐', hint: 'IPA 安装包或 iOS 应用源码' },
  { id: 'ai', name: 'AI 工具', icon: '✦', hint: '大模型、Agent、AI 应用' },
  { id: 'web', name: '网站 / 在线服务', icon: '◍', hint: '可自托管或在线使用的 Web 服务' },
  { id: 'cli', name: '命令行工具', icon: '⌘', hint: '终端里运行的效率工具' },
  { id: 'collection', name: '资源合集', icon: '◈', hint: ' awesome 清单、教程、书单' },
]

export function detectResource(repo) {
  const kinds = new Set()
  const evidence = {}
  const platformAssets = { windows: 0, macos: 0, linux: 0, android: 0, ios: 0 }

  for (const release of repo.releases || []) {
    for (const asset of release.assets || []) {
      if (Object.prototype.hasOwnProperty.call(platformAssets, asset.platform)) {
        platformAssets[asset.platform]++
      }
    }
  }

  const topics = (repo.topics || []).map((t) => String(t).toLowerCase())
  const desc = String(repo.description || '').toLowerCase()
  const name = String(repo.name || '').toLowerCase()
  const language = String(repo.language || '').toLowerCase()
  const homepage = String(repo.homepage || '').trim()

  const desktopCount = platformAssets.windows + platformAssets.macos + platformAssets.linux
  if (desktopCount > 0) {
    kinds.add('desktop')
    const parts = []
    if (platformAssets.windows) parts.push(`Windows ${platformAssets.windows} 个`)
    if (platformAssets.macos) parts.push(`macOS ${platformAssets.macos} 个`)
    if (platformAssets.linux) parts.push(`Linux ${platformAssets.linux} 个`)
    evidence.desktop = `官方 Releases 提供：${parts.join('、')}`
  } else if (topics.some((t) => ['desktop-app', 'desktop-application', 'windows', 'macos'].includes(t))
    && /desktop|application|app/i.test(desc)) {
    kinds.add('desktop')
    evidence.desktop = 'GitHub 标注为桌面应用，但未见官方安装包，可能需自行编译'
  }

  if (platformAssets.android > 0) {
    kinds.add('android')
    evidence.android = `官方 Releases 提供 APK 安装包（${platformAssets.android} 个）`
  } else if (topics.some((t) => ['android-app', 'android-application', 'mobile-app'].includes(t))
    || (topics.includes('android') && ['kotlin', 'java', 'dart'].includes(language) && /app|应用/i.test(desc))) {
    kinds.add('android')
    evidence.android = 'Android 应用源码，未在 Releases 中发现 APK，需自行编译'
  }

  if (platformAssets.ios > 0) {
    kinds.add('ios')
    evidence.ios = `官方 Releases 提供 IPA 安装包（${platformAssets.ios} 个）`
  } else if (topics.some((t) => ['ios-app', 'ios-application', 'swiftui', 'ipados'].includes(t))
    || (topics.includes('ios') && language === 'swift')) {
    kinds.add('ios')
    evidence.ios = 'iOS / iPadOS 应用源码，未在 Releases 中发现 IPA，需自行编译或签名'
  }

  if (repo.category === 'ai' || topics.some((t) => ['ai', 'ai-agent', 'llm', 'generative-ai', 'chatgpt', 'rag', 'diffusion'].includes(t))) {
    kinds.add('ai')
    evidence.ai = repo.category === 'ai' ? '归类为 AI 与大模型主题' : `GitHub 标签：${topics.filter((t) => /ai|llm|gpt|rag|diffusion/.test(t)).slice(0, 3).join(', ')}`
  }

  if (topics.some((t) => ['self-hosted', 'selfhosted', 'web-app', 'dashboard', 'web-ui'].includes(t))
    || (homepage && /\b(web|app|io|dev|ai|cloud|online|selfhost)\b/i.test(homepage) && /web|server|service|dashboard|平台|网站|在线|自托管/i.test(desc))) {
    kinds.add('web')
    evidence.web = homepage ? `提供官网 / Web 入口：${homepage.replace(/^https?:\/\//, '').slice(0, 60)}` : 'GitHub 标注为 Web 服务或自托管项目'
  }

  if (topics.some((t) => ['cli', 'command-line', 'terminal', 'cli-tool'].includes(t))
    || (repo.installCommands || []).some((c) => c.official)) {
    kinds.add('cli')
    evidence.cli = topics.some((t) => ['cli', 'command-line', 'terminal', 'cli-tool'].includes(t)) ? 'GitHub 标注为命令行工具' : 'README 中提供官方命令行安装方式'
  }

  if (repo.category === 'learning' || /awesome|roadmap|tutorial|book|curriculum|cheatsheet|学习|教程|书单/i.test(name + ' ' + desc)
    || topics.some((t) => ['awesome-list', 'tutorial', 'roadmap', 'books', 'course'].includes(t))) {
    kinds.add('collection')
    evidence.collection = '资源清单 / 教程 / 书单类项目'
  }

  // 保证至少有一个可展示的类型
  if (!kinds.size) kinds.add('web')

  return {
    resourceKinds: RESOURCE_KINDS.filter((k) => kinds.has(k.id)).map((k) => k.id),
    resourceEvidence: evidence,
    platformAssets,
    hasInstaller: desktopCount > 0 || platformAssets.android > 0 || platformAssets.ios > 0,
  }
}

// ---------- AI 中文介绍 ----------
async function generateIntro(repo, readmeText) {
  if (!AI_KEY) return null
  const system = `你是一位资深科技产品编辑，为中文读者介绍 GitHub 开源项目。
请把给定项目改写成通俗易懂的中文内容，严格返回 JSON，不要 markdown 代码块，格式为：
{"descriptionZh":"用 50-90 字说清这是什么、给谁用、解决什么问题，不要营销腔","usage":"用 3-4 条简短步骤说明怎么上手，每条一行，以'- '开头","highlights":["亮点1","亮点2","亮点3"]}
要求：只依据提供的信息，不确定的不要编造；highlights 每个不超过 10 个字。`
  const user = `项目：${repo.full_name}\n原始描述：${repo.description || '（无）'}\n主要语言：${repo.language || '未知'}\nTopics：${(repo.topics || []).slice(0, 8).join(', ')}\nREADME 摘要：\n${readmeText.slice(0, 3000)}`
  try {
    const res = await fetch(`${AI_BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AI_KEY}` },
      body: JSON.stringify({
        model: AI_MODEL,
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
      signal: AbortSignal.timeout(45000),
    })
    if (!res.ok) {
      warnings.push(`AI 介绍生成失败（${repo.full_name}）：HTTP ${res.status}`)
      return null
    }
    const data = await res.json()
    const content = data?.choices?.[0]?.message?.content
    if (!content) return null
    const parsed = JSON.parse(content)
    if (!parsed.descriptionZh) return null
    return {
      descriptionZh: String(parsed.descriptionZh).slice(0, 300),
      usage: String(parsed.usage || '').slice(0, 1200),
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights.slice(0, 3).map((h) => String(h).slice(0, 20)) : [],
      source: 'ai',
    }
  } catch (err) {
    warnings.push(`AI 介绍生成失败（${repo.full_name}）：${err.message}`)
    return null
  }
}

/** 无 AI 时的诚实降级：展示原文，并明确标注 */
function fallbackIntro(repo) {
  const desc = String(repo.description || '').trim()
  return {
    descriptionZh: desc ? `${desc}（原文简介，尚未生成中文解读）` : '该项目暂无简介，可前往 GitHub 仓库查看 README。',
    usage: '可前往 GitHub 仓库阅读 README 了解安装与使用方式；若作者发布了安装包，会在右侧下载区直接列出。',
    highlights: (repo.topics || []).slice(0, 3).map((t) => String(t)),
    source: 'original',
  }
}

// ---------- 安装命令 ----------
/** 优先使用经 README 核对的命令；没有时只给安全的搜索命令，不编造安装命令 */
function buildInstallCommands(fullName, name, table) {
  const hit = table[fullName.toLowerCase()]
  if (hit) {
    return ['windows', 'macos', 'linux']
      .filter((p) => hit[p])
      .map((p) => ({ platform: p, command: hit[p], official: true }))
  }
  // 文档 / 教程 / 规则类项目不适合用包管理器安装
  if (/skill|awesome|roadmap|tutorial|book|guide|interview|learn|algorithm|knowledge|compliance|design|icons|list/i.test(fullName)) return []
  const keyword = String(name || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30)
  if (!keyword) return []
  return [
    { platform: 'windows', command: `winget search ${keyword}`, official: false },
    { platform: 'macos', command: `brew search ${keyword}`, official: false },
    { platform: 'linux', command: `apt search ${keyword}`, official: false },
  ]
}

// ---------- 快照 ----------
async function loadSnapshots() {
  const result = []
  try {
    const files = (await fs.readdir(SNAPSHOTS_DIR)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()
    for (const file of files.slice(-31)) {
      try {
        const data = JSON.parse(await fs.readFile(path.join(SNAPSHOTS_DIR, file), 'utf8'))
        result.push({ date: file.replace('.json', ''), stars: data.stars || {} })
      } catch {
        // 跳过损坏的快照
      }
    }
  } catch {
    // 首次运行，还没有快照目录
  }
  return result
}

/** 读取上一次保存的榜单排名（只读取日期早于今天的文件） */
async function loadPreviousRanks() {
  try {
    const sortKey = (f) => `${f.slice(6, 16)}${f.length > 17 ? f.slice(16, 21).replace('-', 'T') : 'T2359'}`
    const files = (await fs.readdir(SNAPSHOTS_DIR))
      .filter((f) => /^ranks-\d{4}-\d{2}-\d{2}(-\d{4})?\.json$/.test(f))
      .filter((f) => f.slice(6, 16) <= today && f !== `ranks-${today}.json`)
      .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
    if (!files.length) return null
    const data = JSON.parse(await fs.readFile(path.join(SNAPSHOTS_DIR, files[files.length - 1]), 'utf8'))
    return { date: data.date || files[files.length - 1].slice(6, 16), ranks: data.ranks || {} }
  } catch {
    return null
  }
}

/** 计算同一来源的榜单名次变化：正数为上升，负数为下降 */
function rankChanges(current, previous) {
  if (!previous || !previous.length) return {}
  const prevMap = new Map(previous.map((name, i) => [name, i + 1]))
  const out = {}
  current.forEach((name, i) => {
    const prevRank = prevMap.get(name)
    if (!prevRank) {
      out[name] = { change: null, isNew: true, prevRank: null }
      return
    }
    const change = prevRank - (i + 1)
    if (change !== 0) out[name] = { change, isNew: false, prevRank }
  })
  return out
}

function dateDaysAgo(days) {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

/** 从历史快照计算涨星，优先使用 Trending 官方数据 */
function computeGains(fullName, trendingMaps, snapshots, currentStars) {
  const result = {}
  const periods = [
    { key: 'daily', days: 1 },
    { key: 'weekly', days: 7 },
    { key: 'monthly', days: 30 },
  ]
  for (const { key, days } of periods) {
    const fromTrending = trendingMaps[key].get(fullName)
    if (typeof fromTrending === 'number') {
      result[key] = fromTrending
      continue
    }
    const target = snapshots.find((s) => s.date === dateDaysAgo(days))
    const old = target?.stars?.[fullName]
    result[key] = typeof old === 'number' ? Math.max(0, currentStars - old) : null
  }
  return result
}

// ---------- 主流程 ----------
async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true })
  await fs.mkdir(SNAPSHOTS_DIR, { recursive: true })
  await fs.mkdir(PUBLIC_DATA_DIR, { recursive: true })

  let commercial = {}
  let seedIntros = {}
  try {
    commercial = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'commercial.json'), 'utf8'))
  } catch {
    warnings.push('commercial.json 读取失败，全部项目按「纯开源免费」处理')
  }
  try {
    seedIntros = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'intro-seed.json'), 'utf8'))
  } catch {
    // 没有种子介绍也能正常运行
  }
  let introCache = {}
  try {
    introCache = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'intro-cache.json'), 'utf8'))
  } catch {
    // 首次运行
  }
  let releasesSeed = {}
  try {
    releasesSeed = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'releases-seed.json'), 'utf8'))
  } catch {
    // 没有种子文件也能正常运行
  }
  let installCommands = {}
  try {
    installCommands = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'install-commands.json'), 'utf8'))
  } catch {
    warnings.push('install-commands.json 读取失败，只展示包管理器搜索命令')
  }

  log('开始抓取 GitHub Trending（日/周/月）...')
  let [dailyTrending, weeklyTrending, monthlyTrending] = await Promise.all([
    fetchTrending('daily'),
    fetchTrending('weekly'),
    fetchTrending('monthly'),
  ])
  // 网络无法访问 Trending 页面时，使用本地真实快照降级；生产环境由 Actions 直连抓取覆盖
  if (!dailyTrending.length || !weeklyTrending.length || !monthlyTrending.length) {
    try {
      const fallback = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'trending-fallback.json'), 'utf8'))
      if (!dailyTrending.length) dailyTrending = fallback.daily || []
      if (!weeklyTrending.length) weeklyTrending = fallback.weekly || []
      if (!monthlyTrending.length) monthlyTrending = fallback.monthly || []
      warnings.push(`Trending 抓取失败，已改用本地快照（${fallback.capturedAt}），生产环境请确认 Actions 可直连 GitHub`)
    } catch {
      // 没有降级文件则保持空榜单，并在 warnings 中说明
    }
  }
  const trendingMaps = {
    daily: new Map(dailyTrending.map((i) => [i.fullName, i.gained])),
    weekly: new Map(weeklyTrending.map((i) => [i.fullName, i.gained])),
    monthly: new Map(monthlyTrending.map((i) => [i.fullName, i.gained])),
  }
  log(`Trending：日 ${dailyTrending.length} / 周 ${weeklyTrending.length} / 月 ${monthlyTrending.length}`)

  log('开始抓取 GitHub 星数总榜...')
  const searchRepos = await fetchSearchTop(3)
  log('开始按资源类型定向抓取（桌面/安卓/iOS/AI/网站/CLI/合集）...')
  const curatedRepos = await fetchCuratedSources()

  const seenNames = new Set()
  let repos = [...searchRepos, ...curatedRepos].filter((r) => {
    if (!r || !r.id || !r.full_name) return false
    const key = r.full_name.toLowerCase()
    if (seenNames.has(key)) return false
    seenNames.add(key)
    return true
  })
  log(`候选项目 ${repos.length} 个（星数总榜 ${searchRepos.length} + 定向补充 ${curatedRepos.length}）`)
  if (MAX_REPOS) repos = repos.slice(0, MAX_REPOS)

  // 合并 Trending 中出现但榜单未覆盖的项目（需要补详情）
  const trendingByName = new Map()
  for (const item of [...dailyTrending, ...weeklyTrending, ...monthlyTrending]) {
    if (!trendingByName.has(item.fullName)) trendingByName.set(item.fullName, item)
  }
  const trendingNames = [...trendingByName.keys()]
  const missing = trendingNames.filter((name) => !repos.some((r) => r.full_name.toLowerCase() === name))
  if (missing.length) {
    log(`补充抓取 ${missing.length} 个 Trending 项目详情...`)
    const details = await mapLimit(missing.slice(0, 60), CONCURRENCY, async (fullName) => {
      const data = await ghGet(`https://api.github.com/repos/${fullName}`)
      return data && data.id ? data : null
    })
    repos.push(...details.filter(Boolean))
    // API 限流导致详情抓取失败时，用 Trending 页面快照中的真实数据构造最小仓库对象
    details.forEach((detail, index) => {
      if (detail) return
      const item = trendingByName.get(missing[index])
      if (!item || !item.stars) return
      const [owner, name] = item.fullName.split('/')
      repos.push({
        id: -(index + 1),
        full_name: item.fullName,
        name,
        owner: { login: owner, avatar_url: `https://github.com/${owner}.png?size=100` },
        description: item.description || '',
        html_url: `https://github.com/${item.fullName}`,
        homepage: '',
        stargazers_count: item.stars,
        forks_count: 0,
        open_issues_count: 0,
        language: item.language || '',
        topics: [],
        license: null,
        created_at: null,
        pushed_at: null,
      })
    })
  }
  log(`共 ${repos.length} 个仓库，开始抓取 Releases...`)

  const snapshots = await loadSnapshots()

  // 生成基础数据
  const baseRepos = repos.map((repo) => {
    const fullName = repo.full_name
    const gains = computeGains(fullName, trendingMaps, snapshots, repo.stargazers_count || 0)
    const commercialInfo = commercial[fullName] || commercial[fullName.toLowerCase()] || {}
    const intro = seedIntros[fullName] || seedIntros[fullName.toLowerCase()] || null
    return {
      id: repo.id,
      fullName,
      name: repo.name,
      owner: repo.owner?.login || fullName.split('/')[0],
      ownerAvatar: repo.owner?.avatar_url || '',
      description: repo.description || '',
      url: repo.html_url,
      homepage: repo.homepage || '',
      stars: repo.stargazers_count || 0,
      forks: repo.forks_count || 0,
      openIssues: repo.open_issues_count || 0,
      language: repo.language || '',
      topics: (repo.topics || []).slice(0, 12),
      license: repo.license?.spdx_id || '',
      createdAt: repo.created_at,
      pushedAt: repo.pushed_at,
      category: classify(repo),
      commercial: commercialInfo.type || 'free',
      commercialNote: commercialInfo.note || '',
      gains,
      descriptionZh: intro?.descriptionZh || '',
      usage: intro?.usage || '',
      highlights: intro?.highlights || [],
      introSource: intro ? 'seed' : '',
      releases: [],
      installCommands: buildInstallCommands(fullName, repo.name, installCommands),
      installNote: installCommands[fullName.toLowerCase()]?.note || '',
    }
  })

  log('抓取 Releases 安装包信息...')
  const releaseResults = await mapLimit(baseRepos, CONCURRENCY, async (repo) => {
    const releases = await fetchReleases(repo.fullName)
    return { fullName: repo.fullName, releases }
  })
  const releaseMap = new Map(releaseResults.map((r) => [r.fullName, r.releases]))
  let seedUsed = false
  baseRepos.forEach((repo) => {
    const fetched = releaseMap.get(repo.fullName) || []
    const seeded = releasesSeed[repo.fullName] || releasesSeed[repo.fullName.toLowerCase()] || []
    if (fetched.length) {
      repo.releases = fetched
    } else if (seeded.length) {
      repo.releases = seeded
      seedUsed = true
    } else {
      repo.releases = []
    }
  })
  if (seedUsed) warnings.push('部分安装包信息来自本地 Release 快照（GitHub API 限流），生产环境会用实时数据覆盖')

  // 识别资源类型：必须在 releases 填充后执行，这样安装包证据才是真实抓取到的
  log('识别资源类型（电脑软件 / 安卓 / iOS / AI / 网站 / CLI / 合集）...')
  baseRepos.forEach((repo) => {
    const detected = detectResource(repo)
    repo.resourceKinds = detected.resourceKinds
    repo.resourceEvidence = detected.resourceEvidence
    repo.platformAssets = detected.platformAssets
    repo.hasInstaller = detected.hasInstaller
  })

  // AI 中文介绍：优先种子库 → 缓存 → AI 生成 → 原文降级
  const needIntro = baseRepos.filter((r) => !r.descriptionZh).slice(0, TOP_INTROS)
  if (AI_KEY && needIntro.length) {
    log(`AI 生成中文介绍（${needIntro.length} 个）...`)
    const intros = await mapLimit(needIntro, 3, async (repo) => {
      const cacheKey = `${repo.fullName}:${repo.pushedAt}`
      if (introCache[cacheKey]) return { fullName: repo.fullName, intro: introCache[cacheKey] }
      const readme = await fetchReadme(repo.fullName)
      const intro = await generateIntro(repo, readme)
      if (intro) introCache[cacheKey] = intro
      return { fullName: repo.fullName, intro }
    })
    const introMap = new Map(intros.filter((i) => i.intro).map((i) => [i.fullName, i.intro]))
    baseRepos.forEach((repo) => {
      const intro = introMap.get(repo.fullName)
      if (intro) {
        repo.descriptionZh = intro.descriptionZh
        repo.usage = intro.usage
        repo.highlights = intro.highlights
        repo.introSource = intro.source
      }
    })
    await fs.writeFile(path.join(DATA_DIR, 'intro-cache.json'), JSON.stringify(introCache, null, 2))
  }

  baseRepos.forEach((repo) => {
    if (!repo.descriptionZh) {
      const intro = fallbackIntro(repo)
      repo.descriptionZh = intro.descriptionZh
      repo.usage = intro.usage
      repo.highlights = intro.highlights
      repo.introSource = intro.source
    }
  })

  // 榜单排名
  const rankByGains = (key) => baseRepos
    .filter((r) => typeof r.gains[key] === 'number' && r.gains[key] > 0)
    .sort((a, b) => b.gains[key] - a.gains[key])
    .map((r) => r.fullName)
  const overallRank = [...baseRepos].sort((a, b) => b.stars - a.stars).map((r) => r.fullName)

  const ranks = {
    daily: rankByGains('daily'),
    weekly: rankByGains('weekly'),
    monthly: rankByGains('monthly'),
    overall: overallRank,
  }

  // 名次变化：只对比同样来源、同样口径的上一份榜单排名
  const previousRanks = await loadPreviousRanks()
  const changeMaps = previousRanks
    ? Object.fromEntries(Object.entries(ranks).map(([key, list]) => [key, rankChanges(list, previousRanks.ranks[key] || [])]))
    : {}
  baseRepos.forEach((repo) => {
    repo.rankChanges = previousRanks
      ? Object.fromEntries(Object.entries(changeMaps).map(([key, map]) => [key, map[repo.fullName] || null]))
      : {}
  })
  await fs.writeFile(path.join(SNAPSHOTS_DIR, `ranks-${today}.json`), JSON.stringify({ date: today, ranks }, null, 2))

  // 今日快照
  const starsMap = {}
  baseRepos.forEach((r) => { starsMap[r.fullName] = r.stars })
  await fs.writeFile(path.join(SNAPSHOTS_DIR, `${today}.json`), JSON.stringify({ date: today, stars: starsMap }, null, 2))

  // 历史日期列表（供前端回溯）
  const history = snapshots.map((s) => s.date)
  if (!history.includes(today)) history.push(today)

  // 输出前端可直接读取的历史榜单文件（真实快照差值，不编造）
  const allSnaps = [...snapshots, { date: today, stars: starsMap }]
  const historyDir = path.join(PUBLIC_DATA_DIR, 'history')
  await fs.mkdir(historyDir, { recursive: true })

  // 有保存过的排名快照就优先用，保证历史榜单与当日榜单口径一致
  const savedRanks = {}
  for (const file of (await fs.readdir(SNAPSHOTS_DIR)).filter((f) => /^ranks-\d{4}-\d{2}-\d{2}\.json$/.test(f))) {
    try {
      const json = JSON.parse(await fs.readFile(path.join(SNAPSHOTS_DIR, file), 'utf8'))
      savedRanks[json.date] = json.ranks
    } catch {
      // 跳过损坏的排名快照
    }
  }

  let prevHistoryRanks = null
  for (let i = 0; i < allSnaps.length; i++) {
    const snap = allSnaps[i]
    let historyRanks = savedRanks[snap.date]
    if (!historyRanks) {
      const calcGains = (old) => {
        const out = {}
        if (!old) return out
        for (const [name, stars] of Object.entries(snap.stars)) {
          if (typeof old.stars[name] === 'number') out[name] = Math.max(0, stars - old.stars[name])
        }
        return out
      }
      const rankFrom = (gains) => Object.entries(gains)
        .sort((a, b) => b[1] - a[1]).slice(0, 100).map(([name]) => name)
      historyRanks = {
        daily: rankFrom(calcGains(allSnaps[i - 1])),
        weekly: rankFrom(calcGains(allSnaps[i - 7])),
        monthly: rankFrom(calcGains(allSnaps[i - 30])),
        overall: Object.entries(snap.stars)
          .sort((a, b) => b[1] - a[1]).slice(0, 100).map(([name]) => name),
      }
    }
    const rankChangesByPeriod = prevHistoryRanks
      ? Object.fromEntries(Object.entries(historyRanks).map(([key, list]) => [key, rankChanges(list, prevHistoryRanks[key] || [])]))
      : {}
    const historyPayload = {
      date: snap.date,
      ranks: historyRanks,
      rankChanges: rankChangesByPeriod,
      stars: snap.stars,
    }
    await fs.writeFile(path.join(historyDir, `${snap.date}.json`), JSON.stringify(historyPayload))
    prevHistoryRanks = historyRanks
  }

  const totalStars = baseRepos.reduce((sum, r) => sum + r.stars, 0)
  const gainedToday = baseRepos.reduce((sum, r) => sum + (r.gains.daily || 0), 0)

  const output = {
    generatedAt,
    snapshotDate: today,
    stale: false,
    stats: {
      totalRepos: baseRepos.length,
      totalStars,
      gainedToday,
      withDownloads: baseRepos.filter((r) => r.releases.some((rel) => rel.assets.length > 0)).length,
      trendingCount: trendingNames.length,
    },
    warnings,
    rankComparisonDate: previousRanks?.date || null,
    categories: CATEGORY_RULES.map(({ id, name, icon }) => ({ id, name, icon })),
    resourceKinds: RESOURCE_KINDS,
    ranks,
    history: history.slice(-31),
    repos: baseRepos,
  }

  const outPath = path.join(PUBLIC_DATA_DIR, 'latest.json')
  await fs.writeFile(outPath, JSON.stringify(output, null, 2))
  log(`数据已写入 ${outPath}`)
  log(`仓库 ${baseRepos.length} 个，总星数 ${(totalStars / 1e6).toFixed(2)}M，今日涨星 ${gainedToday}`)
  if (warnings.length) log(`警告 ${warnings.length} 条：`, warnings.slice(0, 5))
}

// 作为脚本运行时才抓取；被 import 时只导出识别函数，方便本地校验
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[StarScope] 抓取失败：', err)
    process.exit(1)
  })
}
