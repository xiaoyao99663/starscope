import type { Repo, ResourceKind } from '../types'

/**
 * 资源类型词表：用户搜"安卓包""电脑软件""ipa"时，
 * 除了关键词匹配，还要让对应类型的资源整体排在前面。
 */
const RESOURCE_TERMS: Record<ResourceKind, { name: string; terms: string[] }> = {
  desktop: { name: '电脑软件', terms: ['电脑软件', '桌面软件', '电脑端', 'windows', 'exe', 'msi', 'mac软件', '安装包'] },
  android: { name: '安卓应用', terms: ['安卓', 'android', 'apk', '安卓包', '手机软件'] },
  ios: { name: 'iOS / iPadOS', terms: ['ios', 'ipa', 'ipad', 'iphone', '苹果应用', '平板'] },
  ai: { name: 'AI 工具', terms: ['ai', '人工智能', '大模型', '智能工具', 'agent'] },
  web: { name: '网站服务', terms: ['网站', '在线', 'web', '网址', '在线工具', '自建'] },
  cli: { name: '命令行工具', terms: ['命令行', '终端', 'cli', 'cmd', 'shell'] },
  collection: { name: '资源合集', terms: ['合集', '清单', '教程', '书单', 'awesome', '资源库'] },
}
const RESOURCE_IDS = Object.keys(RESOURCE_TERMS) as ResourceKind[]

/**
 * 中文意图词典：把口语化的需求词扩展为一组应当匹配的关键词。
 * 例：搜 "e盘清理" → 展开 clean / cleaner / 垃圾 / 磁盘 / 空间 ...
 *
 * 关键设计：must 是「入场门槛」，expand 只是「加分项」。
 * 之前所有扩展词都能单独把项目拉进结果，导致搜「短剧」时
 * yt-dlp 只因简介里有 video 就混进来，点星数排序还冲到第一。
 * 现在必须命中 token 本身或 must 强特征词才算相关，泛化词只加分。
 */
interface Intent {
  trigger: string[]
  /** 强特征词：命中其中一个才算真正相关（入场券） */
  must: string[]
  /** 泛化辅助词：只对已相关项目加分，不能单独入场 */
  expand: string[]
}

const INTENTS: Intent[] = [
  {
    trigger: ['清理', '垃圾', '磁盘', '硬盘', '存储', '空间', '缓存', '卸载', '盘清', 'c盘', 'd盘', 'e盘', 'f盘', '瘦身', '占满'],
    must: ['clean', 'cleaner', '清理', '垃圾', '磁盘', 'disk', 'storage', 'uninstall', '卸载'],
    expand: ['cleanmymac', 'appcleaner', 'daisydisk', 'junk', 'cache', '空间', '缓存', '瘦身'],
  },
  {
    trigger: ['下载', '视频', '油管', 'b站', '音乐', '字幕', '画质'],
    must: ['download', 'downloader', 'video', 'youtube', 'yt-dlp', 'youtube-dl', '下载', '油管', 'b站', '字幕'],
    expand: ['audio', 'subtitle', '音乐', '影音', '画质'],
  },
  {
    trigger: ['短剧', '漫剧', '微短剧', '剧本', '分镜', '动漫', '动画', '影视剧'],
    must: ['短剧', '漫剧', '微短剧', '剧本', '分镜', 'short drama', 'short-drama', 'drama', '影视剧'],
    expand: ['动漫', '动画', '影视'],
  },
  {
    trigger: ['大模型', '本地模型', '本地跑', 'ollama', '跑模型', 'ai模型'],
    must: ['ollama', 'llm', '大模型', '本地模型', '本地部署'],
    expand: ['本地跑', '跑模型', 'ai模型'],
  },
  {
    trigger: ['人工智能', 'ai', '聊天', '对话', 'ai助手', '绘画', '生图', '画图'],
    must: ['ai', 'gpt', 'agent', 'diffusion', '人工智能', '智能', '大模型'],
    expand: ['chatbot', 'chat', '聊天', '对话', '绘画', '生图'],
  },
  {
    trigger: ['知识库', '笔记', '文档', 'wiki', '记录', '第二大脑'],
    must: ['notes', 'note', 'wiki', 'knowledge', 'obsidian', 'notion', '文档', '笔记', '知识库'],
    expand: ['记录', '第二大脑'],
  },
  {
    trigger: ['密码', '账号', '账户', '密钥', '二次验证', '2fa'],
    must: ['password', 'bitwarden', 'vault', 'authenticator', '2fa', '密码', '口令'],
    expand: ['账号', '账户', '密钥'],
  },
  {
    trigger: ['影视', '家庭影院', '播放', '播放器', '串流', '追剧', '相册', '照片'],
    must: ['jellyfin', 'media', 'player', 'stream', 'immich', 'photo', 'gallery', '影视', '播放', '相册', '照片'],
    expand: ['家庭影院', '串流', '追剧'],
  },
  {
    trigger: ['自动化', '工作流', '定时任务', '爬虫', '抓取', '采集'],
    must: ['n8n', 'workflow', 'automation', 'crawler', 'scraper', 'firecrawl', '自动化', '工作流', '抓取'],
    expand: ['定时任务', '采集'],
  },
  {
    trigger: ['自托管', '自建', '私有云', 'nas', '服务器', '部署'],
    must: ['self-hosted', 'selfhost', 'docker', 'nas', 'server', '自建', '自托管', '私有云'],
    expand: ['部署'],
  },
  {
    trigger: ['编程', '代码', '开发', 'ide', '编辑器', '调试'],
    must: ['code', 'editor', 'vscode', 'ide', 'developer', '编程', '代码', '开发', '编辑器'],
    expand: ['调试'],
  },
  {
    trigger: ['安全', '隐私', '防火墙', '翻墙', '代理', 'vpn', '组网'],
    must: ['security', 'privacy', 'firewall', 'proxy', 'vpn', 'tailscale', '安全', '隐私', '组网'],
    expand: ['翻墙', '防火墙'],
  },
  {
    trigger: ['学习', '教程', '课程', '算法', '面试', '读书'],
    must: ['learn', 'tutorial', 'course', 'algorithm', 'roadmap', '学习', '教程', '课程', '算法'],
    expand: ['面试', '读书'],
  },
  {
    trigger: ['表格', 'excel', '办公', '文档处理', 'pdf', '转换'],
    must: ['excel', 'office', 'spreadsheet', 'pdf', 'markdown', 'markitdown', '表格', '办公'],
    expand: ['转换', '文档处理'],
  },
]

/** 常见口语别名 → 项目名，精确命中时给最高权重 */
const ALIASES: Record<string, string[]> = {
  'yt-dlp/yt-dlp': ['油管下载', '视频下载器', 'ytdlp', '全网视频下载'],
  'tw93/mole': ['电脑清理', '垃圾清理', '磁盘清理', 'c盘清理', 'e盘清理', 'mac清理', 'mole'],
  'xiaoyouchr/ghost-downloader-3': ['幽灵下载器', 'ghost downloader'],
  'n8n-io/n8n': ['n8n', '自动化工作流'],
  'microsoft/vscode': ['vscode', 'vs code', '代码编辑器'],
  'ollama/ollama': ['ollama', '本地大模型', '本地跑模型'],
  'langgenius/dify': ['dify', '工作流llm'],
  'immich-app/immich': ['immich', '自建相册', '照片备份'],
  'jellyfin/jellyfin': ['jellyfin', '家庭影院'],
  'bitwarden/server': ['bitwarden', '密码管理器', '密码管理'],
  'dani-garcia/vaultwarden': ['bitwarden', '密码管理', '自建密码库', 'vaultwarden'],
  'tailscale/tailscale': ['tailscale', '组网工具'],
  'home-assistant/core': ['home assistant', '智能家居'],
  'supabase/supabase': ['supabase', '开源firebase'],
  'grafana/grafana': ['grafana', '监控面板'],
  'waligoraamodio288-rgb/hongguo-desktop-releases': ['红果短剧', '红果短剧电脑版', 'hongguo'],
  'yangbin1322/hongguo-player': ['红果短剧', '红果短剧电脑版', 'hongguo player'],
  'hbai-ltd/toonflow-app': ['短剧制作', '漫剧制作', 'toonflow'],
  'chatfire-ai/huobao-drama': ['火宝短剧', '短剧生成', 'huobao drama'],
  'forget-c/jellyfish': ['AI短剧', '短剧工作台', 'jellyfish'],
  'eternityspring/shuohao-skills': ['短剧制作', 'AI短剧技能'],
  'zenstory-ai/drama-skills': ['短剧制作', 'AI短剧技能'],
  'lixiaoxiao9888-create/manju-laoli-skill': ['漫剧制作', '短剧漫剧'],
}

export interface SearchHit {
  repo: Repo
  score: number
  reasons: string[]
}

interface Field { text: string; weight: number; label: string }

/** 全角转半角 + 小写 + 压缩空格 */
function normalize(s: string): string {
  return s.toLowerCase().replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\s+/g, ' ').trim()
}

/** 分词：英文按空格/连字符切，中文取相邻二字（bigram），过滤单字母噪声 */
function tokenize(q: string): string[] {
  const parts = q.split(/[\s,，、/\\|]+/).filter(Boolean)
  const tokens: string[] = []
  for (const part of parts) {
    const zh = part.replace(/[^\u4e00-\u9fa5]/g, '')
    const en = part.replace(/[\u4e00-\u9fa5]/g, '').replace(/[^a-z0-9+#.]/g, '')
    if (zh.length === 1) tokens.push(zh)
    else for (let i = 0; i < zh.length - 1; i++) tokens.push(zh.slice(i, i + 2))
    if (en.length >= 2 || /^\d+$/.test(en)) tokens.push(en)
  }
  return [...new Set(tokens)]
}

/** 原始 query 触发了哪些意图 */
function activeIntents(q: string): Intent[] {
  return INTENTS.filter((intent) => intent.trigger.some((t) => q.includes(normalize(t))))
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 编辑距离（用于 yt-dlp / ytdlp 这类拼写容错） */
function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length || !b.length) return Math.max(a.length, b.length)
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

/**
 * 单词在字段中的匹配强度：3=完全相等 2=词边界 1=子串 0.4=模糊
 * strictMode 用于入场门槛词（must）：英文短词只认词边界，避免
 * "ipa" 命中 "ipad"、"clean" 命中 "clean-code" 这类子串误伤。
 */
function matchStrength(field: string, term: string, strictMode = false): number {
  if (!term || !field) return 0
  if (field === term) return 3
  const hasChinese = /[\u4e00-\u9fa5]/.test(term)
  if (term.length >= 2 && new RegExp(`(^|[^a-z0-9])${escapeRe(term)}([^a-z0-9]|$)`).test(field)) return 2
  if (field.includes(term)) {
    // 严格模式下，英文/数字词不接受裸子串（中文没有词边界，仍允许包含）
    if (strictMode && !hasChinese && /^[a-z0-9]+$/.test(term)) return 0
    return 1
  }
  if (term.length >= 5) {
    for (const word of field.split(/[\s,，、/\\-]+/)) {
      if (word.length >= 4 && Math.abs(word.length - term.length) <= 1 && editDistance(word, term) <= 1) return 0.35
    }
  }
  return 0
}

function buildFields(repo: Repo, categoryName: (id: string) => string): Field[] {
  return [
    { text: normalize(repo.name), weight: 14, label: '名称' },
    { text: normalize(repo.fullName), weight: 10, label: '仓库' },
    { text: normalize((ALIASES[repo.fullName.toLowerCase()] || []).join(' ')), weight: 12, label: '别名' },
    { text: normalize(repo.topics.join(' ')), weight: 6, label: '标签' },
    { text: normalize(repo.highlights.join(' ')), weight: 5, label: '亮点' },
    { text: normalize(repo.descriptionZh), weight: 4, label: '中文介绍' },
    { text: normalize(repo.description), weight: 3, label: '原始简介' },
    { text: normalize(categoryName(repo.category)), weight: 3, label: '分类' },
    { text: normalize(repo.installCommands.map((c) => c.command).join(' ')), weight: 1, label: '安装命令' },
    {
      text: normalize((repo.resourceKinds || []).flatMap((k) => RESOURCE_TERMS[k]?.terms || [k]).join(' ')),
      weight: 6,
      label: '资源类型',
    },
  ]
}

/**
 * 全库搜索：意图扩展 + 多字段加权 + 模糊匹配。
 * 返回按相关度降序的结果，每个结果带命中原因（用于 UI 展示"为什么匹配"）。
 */
export function searchRepos(repos: Repo[], query: string, categoryName: (id: string) => string): SearchHit[] {
  const q = normalize(query)
  if (!q) return []
  const tokens = tokenize(q)
  const intents = activeIntents(q)
  const mustTerms = [...new Set(intents.flatMap((i) => i.must))].map(normalize)
  const expandTerms = [...new Set(intents.flatMap((i) => i.expand))].map(normalize)
  if (!tokens.length && !mustTerms.length && !expandTerms.length) return []

  const hits: SearchHit[] = []
  for (const repo of repos) {
    const fields = buildFields(repo, categoryName)
    let exactScore = 0   // 用户输入的词直接命中
    let mustScore = 0    // 意图强特征词命中（入场券）
    let expandScore = 0  // 泛化词命中（只加分，不入场）
    const reasons = new Set<string>()

    // 1) 用户输入的词：权重 1.0，同时是最强的相关性证据
    for (const token of tokens) {
      for (const field of fields) {
        const m = matchStrength(field.text, token)
        if (m > 0) {
          exactScore += m * field.weight
          if (m >= 1) reasons.add(`${field.label}·${token}`)
        }
      }
    }
    // 2) 意图强特征词 must：命中才算相关，权重 0.6，用严格匹配防子串误伤
    for (const must of mustTerms) {
      if (tokens.includes(must)) continue
      for (const field of fields) {
        const m = matchStrength(field.text, must, true)
        if (m > 0) {
          mustScore += m * field.weight * 0.6
          if (m >= 1) reasons.add(`命中·${must}`)
        }
      }
    }
    // 3) 泛化词 expand：权重 0.25，且只有在已相关时才生效
    for (const exp of expandTerms) {
      if (tokens.includes(exp) || mustTerms.includes(exp)) continue
      for (const field of fields) {
        const m = matchStrength(field.text, exp)
        if (m > 0) {
          expandScore += m * field.weight * 0.25
          if (m >= 2) reasons.add(`相关·${exp}`)
        }
      }
    }
    // 4) 口语别名精确命中：额外加分，也算相关性证据
    for (const alias of ALIASES[repo.fullName.toLowerCase()] || []) {
      const a = normalize(alias)
      if (q.includes(a) || a.includes(q)) {
        exactScore += 18
        reasons.add(`别名·${alias}`)
      }
    }

    /**
     * 相关性门槛：必须有「用户输入词命中」或「意图强特征词命中」。
     * 只命中泛化词的（例如搜短剧却只有 video）一律不入场。
     * 例外：没有任何意图被触发时（如直接搜项目名），仍允许精确命中。
     */
    const gate = exactScore > 0 || mustScore > 0 || (intents.length === 0 && expandScore > 0)
    if (!gate) continue

    const base = exactScore + mustScore + expandScore
    const normalized = base / Math.max(1, tokens.length)
    // 星数权重从 0.5 降到 0.2：避免高星无关项目靠星数压过真正相关的
    hits.push({ repo, score: normalized + Math.log10(repo.stars + 10) * 0.2, reasons: [...reasons] })
  }

  // 资源类型词命中：让"安卓包""电脑软件""IPA"这类需求对应的资源整体前排
  for (const kind of RESOURCE_IDS) {
    const meta = RESOURCE_TERMS[kind]
    const matched = meta.terms.some((term) => q.includes(term) || (term.length >= 2 && q.length >= 2 && term.includes(q)))
    if (!matched) continue
    for (const hit of hits) {
      if ((hit.repo.resourceKinds || []).includes(kind)) {
        hit.score += 14
        if (!hit.reasons.some((r) => r.startsWith('资源·'))) hit.reasons.unshift(`资源·${meta.name}`)
      }
    }
  }

  hits.forEach((hit) => { hit.reasons = hit.reasons.slice(0, 3) })
  hits.sort((a, b) => b.score - a.score || b.repo.stars - a.repo.stars)
  return hits
}

/** 热门搜索词（空状态与搜索框提示用） */
export const HOT_SEARCHES = ['短剧', 'e盘清理', '安卓app', '电脑软件', 'IPA', 'AI工具', '视频下载', '本地大模型', '自建相册']
