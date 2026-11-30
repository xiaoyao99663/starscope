import type { Repo, ResourceKind } from '../types'

/**
 * GitHub 实时搜索补充层。
 *
 * 本地 latest.json 是每天定时抓取的精选快照，覆盖面有限。
 * 用户在搜索框输入关键词时，额外向 GitHub 官方 Search API 发一次请求，
 * 把真实仓库临时并入搜索结果，这样长尾需求（例如「短剧」）也能有结果。
 *
 * 只读取公开数据，不写入任何内容；Token 有就用来提高限额，没有也能用。
 */

interface GitHubSearchItem {
  id: number
  name: string
  full_name: string
  html_url: string
  homepage?: string
  description?: string | null
  stargazers_count?: number
  forks_count?: number
  open_issues_count?: number
  language?: string | null
  topics?: string[]
  license?: { spdx_id?: string } | null
  created_at?: string
  pushed_at?: string
  owner?: { login?: string; avatar_url?: string }
}

export interface GitHubLiveResult {
  repos: Repo[]
  totalCount: number
  fetched: number
}

const CACHE_TTL = 8 * 60 * 1000
const cache = new Map<string, { at: number; result: GitHubLiveResult }>()

function inferCategory(item: GitHubSearchItem): string {
  const topics = (item.topics || []).map((t) => String(t).toLowerCase())
  const desc = String(item.description || '').toLowerCase()
  const lang = String(item.language || '').toLowerCase()
  if (topics.some((t) => ['ai', 'llm', 'ai-agent', 'generative-ai', 'chatgpt', 'rag', 'diffusion'].includes(t))
    || /人工智能|大模型|\bai\b|\bagent\b|gpt|diffusion/i.test(desc)) return 'ai'
  if (topics.some((t) => ['awesome-list', 'tutorial', 'roadmap', 'books', 'course'].includes(t))
    || /awesome|tutorial|roadmap|书单|教程/i.test(desc)) return 'learning'
  if (topics.some((t) => ['android', 'ios', 'mobile', 'flutter', 'react-native'].includes(t))
    || /安卓|ios|iphone|ipad|android app/i.test(desc)) return 'mobile'
  if (topics.some((t) => ['self-hosted', 'productivity', 'automation', 'notes', 'no-code'].includes(t))
    || /self-hosted|自托管|自动化|笔记/i.test(desc)) return 'productivity'
  if (topics.some((t) => ['security', 'vpn', 'proxy', 'privacy'].includes(t))
    || /security|privacy|vpn|密码|安全/i.test(desc)) return 'security'
  if (topics.some((t) => ['video', 'audio', 'music', 'image', 'streaming', 'player'].includes(t))
    || /视频|短剧|漫剧|影视|动漫|video|player|music/i.test(desc)) return 'media'
  if (topics.some((t) => ['developer-tools', 'cli', 'editor', 'ide', 'terminal'].includes(t))
    || ['go', 'rust', 'c++'].includes(lang)) return 'devtools'
  if (topics.some((t) => ['react', 'vue', 'frontend', 'typescript', 'javascript'].includes(t))
    || ['typescript', 'javascript', 'vue'].includes(lang)) return 'frontend'
  if (topics.some((t) => ['database', 'backend', 'api', 'server'].includes(t))) return 'backend'
  return 'other'
}

function inferResources(item: GitHubSearchItem, category: string): ResourceKind[] {
  const topics = (item.topics || []).map((t) => String(t).toLowerCase())
  const text = `${item.name || ''} ${item.description || ''} ${topics.join(' ')}`.toLowerCase()
  const kinds = new Set<ResourceKind>()

  if (category === 'ai' || /ai|agent|llm|gpt|大模型|智能/.test(text)) kinds.add('ai')
  if (/desktop|windows|macos|linux|桌面|电脑版|客户端|\bapp\b/.test(text)) kinds.add('desktop')
  if (/android|apk|安卓/.test(text)) kinds.add('android')
  if (/ios|ipa|iphone|ipad|苹果/.test(text)) kinds.add('ios')
  if (/cli|command.line|terminal|命令行|终端/.test(text)) kinds.add('cli')
  if (/awesome|tutorial|roadmap|书单|教程|清单/.test(text)) kinds.add('collection')
  if (item.homepage || /web|server|dashboard|网站|在线|平台|服务/.test(text)) kinds.add('web')
  if (!kinds.size) kinds.add('web')
  return [...kinds]
}

function toRepo(item: GitHubSearchItem): Repo {
  const fullName = String(item.full_name || '')
  const [ownerFromName, nameFromName] = fullName.split('/')
  const category = inferCategory(item)
  const desc = String(item.description || '').trim()
  // 中文简介优先用 GitHub 原文；英文原文不伪造中文翻译，列表仍会回退显示原文
  const descriptionZh = /[\u4e00-\u9fa5]/.test(desc) ? desc : ''
  return {
    id: item.id,
    fullName,
    name: item.name || nameFromName || fullName,
    owner: item.owner?.login || ownerFromName || '',
    ownerAvatar: item.owner?.avatar_url || `https://github.com/${ownerFromName || fullName}.png?size=100`,
    description: desc,
    url: item.html_url || `https://github.com/${fullName}`,
    homepage: item.homepage || '',
    stars: item.stargazers_count || 0,
    forks: item.forks_count || 0,
    openIssues: item.open_issues_count || 0,
    language: item.language || '',
    topics: (item.topics || []).slice(0, 12),
    license: item.license?.spdx_id || '',
    createdAt: item.created_at || '',
    pushedAt: item.pushed_at || '',
    category,
    commercial: 'free',
    commercialNote: '实时搜索结果，商业模式以仓库说明为准',
    gains: { daily: null, weekly: null, monthly: null },
    descriptionZh,
    usage: '这是搜索时从 GitHub 实时补充的仓库，点开可查看 GitHub 仓库说明与安装方式。',
    highlights: [],
    introSource: 'github-live',
    releases: [],
    installCommands: [],
    installNote: '实时搜索结果暂未抓取 Releases，可在 GitHub 仓库 Releases 页面查看安装包。',
    rankChanges: {},
    resourceKinds: inferResources(item, category),
    resourceEvidence: {},
    platformAssets: {},
    hasInstaller: false,
    isLive: true,
  }
}

/**
 * 搜索 GitHub 公开仓库。为避免每次按键都请求，查询做了 8 分钟内存缓存。
 */
export async function searchGitHubRepos(
  query: string,
  token = '',
  signal?: AbortSignal,
): Promise<GitHubLiveResult> {
  const q = query.trim()
  if (!q) return { repos: [], totalCount: 0, fetched: 0 }

  const key = q.toLowerCase()
  const cached = cache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.result

  const url = new URL('https://api.github.com/search/repositories')
  // 限制在名称/简介里，避免 README 中偶然出现的词把结果刷屏
  url.searchParams.set('q', `${q} in:name,description`)
  url.searchParams.set('sort', 'stars')
  url.searchParams.set('order', 'desc')
  url.searchParams.set('per_page', '100')

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  if (token) headers.Authorization = `Bearer ${token}`

  const res = await fetch(url.toString(), { headers, signal })
  if (res.status === 403 || res.status === 429) {
    throw new Error('GitHub 搜索接口暂时限流，稍后再试')
  }
  if (!res.ok) throw new Error(`GitHub 搜索接口返回 ${res.status}`)

  const json = await res.json()
  const items: GitHubSearchItem[] = Array.isArray(json?.items) ? json.items : []
  const result: GitHubLiveResult = {
    repos: items.map(toRepo),
    totalCount: Number(json?.total_count) || items.length,
    fetched: items.length,
  }
  cache.set(key, { at: Date.now(), result })
  return result
}
