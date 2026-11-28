/**
 * 会话内「链接 / 文案识别」：从抖音链接、分享文案或口播转写文本里识别开源项目。
 *
 * 用法：
 *   node scripts/recognize-link.mjs --text "这个博主用的 xxx 工具..."
 *   node scripts/recognize-link.mjs --url "https://v.douyin.com/xxxx/"
 *   node scripts/recognize-link.mjs --file transcript.txt
 *   node scripts/recognize-link.mjs --text "..." --json
 *
 * 说明：抖音链接只尝试解析公开页面元数据；拿不到口播时，请粘贴文案或上传视频转写结果。
 * 识别基于别名 + 模糊匹配 + 关键词相似度，输出置信度与证据，不做无依据的猜测。
 */
import fs from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const flag = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] || '' : ''
}
const hasFlag = (name) => args.includes(`--${name}`)

const rawUrl = flag('url')
const filePath = flag('file')
let text = flag('text')

const data = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/latest.json'), 'utf8'))
let aliasTable = {}
try {
  aliasTable = JSON.parse(await fs.readFile(path.join(ROOT, 'data/aliases.json'), 'utf8'))
} catch {
  // 没有别名表也能用项目名匹配
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36'

function decodeEntities(s) {
  return s
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
}

function meta(content, names) {
  for (const n of names) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]+content=["']([^"']+)["']`, 'i')
    const m = content.match(re)
    if (m) return decodeEntities(m[1]).trim()
  }
  return ''
}

async function resolveLink(raw) {
  const notes = []
  let url = raw.startsWith('http') ? raw : `https://${raw}`
  try {
    for (let i = 0; i < 6; i++) {
      const res = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': UA } })
      const loc = res.headers.get('location')
      if (!loc) break
      const next = new URL(loc, url).toString()
      if (next === url) break
      url = next
      if (!/douyin\.com/.test(url)) break
    }
    notes.push(`短链解析到：${url}`)
    const res = await fetch(url, { headers: { 'User-Agent': UA } })
    const html = await res.text()
    if (/验证|安全验证|verify|captcha/i.test(html.slice(0, 2000))) {
      notes.push('页面触发风控验证，未能读取公开元数据')
      return { url, title: '', desc: '', notes }
    }
    const title = meta(html, ['og:title', 'twitter:title']) || (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim()
    const desc = meta(html, ['og:description', 'description', 'twitter:description'])
    notes.push(title ? `读到标题：${title}` : '页面没有可读的标题')
    if (desc) notes.push(`读到描述：${desc.slice(0, 160)}`)
    return { url, title: decodeEntities(title), desc, notes }
  } catch (err) {
    notes.push(`链接解析失败：${err.message}。请打开视频后复制文案，或上传视频/音频转写。`)
    return { url, title: '', desc: '', notes }
  }
}

function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.codePointAt(0) - 0xfee0))
    .replace(/[^\p{L}\p{N}\s._-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokens(input) {
  const norm = normalize(input)
  const words = norm.match(/[a-z][a-z0-9._-]{2,}/g) || []
  const cjk = norm.match(/[\u4e00-\u9fa5]+/g) || []
  const bigrams = []
  for (const seg of cjk) {
    if (seg.length === 1) bigrams.push(seg)
    for (let i = 0; i < seg.length - 1; i++) bigrams.push(seg.slice(i, i + 2))
  }
  return [...new Set([...words, ...bigrams])]
}

function editDistance(a, b) {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > 2) return 99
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

const GENERIC = new Set(['the', 'and', 'for', 'with', 'this', 'that', 'you', 'your', 'are', 'how', 'what', '视频', '工具', '软件', '开源', '项目', '一个', '这个', '使用', '可以'])

const page = rawUrl ? await resolveLink(rawUrl) : { url: '', title: '', desc: '', notes: [] }
if (filePath) text = await fs.readFile(path.resolve(ROOT, filePath), 'utf8')
const sourceText = [text, page.title, page.desc].filter(Boolean).join('\n')
if (!sourceText.trim()) {
  console.error('没有可识别的内容。用法：--url <链接> / --text <文案> / --file <转写文件>')
  process.exit(1)
}

const normText = normalize(sourceText)
const textTokens = tokens(sourceText).filter((t) => !GENERIC.has(t))
const categoryName = (id) => data.categories.find((c) => c.id === id)?.name || ''

const candidates = data.repos.map((repo) => {
  const key = repo.fullName.toLowerCase()
  const extra = aliasTable[key] || []
  const aliases = [...extra, repo.name, repo.owner, repo.fullName]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
  const evidence = []
  let score = 0

  for (const alias of aliases) {
    const a = normalize(alias)
    if (a.length < 3) continue
    if (normText.includes(a)) {
      const s = /[\u4e00-\u9fa5]/.test(a) ? 0.92 : a.length >= 7 ? 0.88 : a.length >= 5 ? 0.8 : 0.68
      if (s > score) {
        score = s
        evidence.length = 0
      }
      if (s >= score - 0.01) evidence.push(`文案中出现「${alias}」`)
    }
  }

  const repoTokens = tokens([
    repo.name, repo.fullName, repo.description, repo.descriptionZh,
    repo.highlights.join(' '), repo.topics.join(' '), categoryName(repo.category),
  ].join(' ')).filter((t) => !GENERIC.has(t))
  const overlap = textTokens.filter((t) => repoTokens.includes(t))
  const similarity = overlap.length ? Math.min(0.62, overlap.length / Math.max(5, Math.min(textTokens.length, repoTokens.length) * 1.6)) : 0
  if (similarity > score) {
    score = similarity
    evidence.length = 0
    evidence.push(`关键词重合：${overlap.slice(0, 8).join('、')}`)
  } else if (overlap.length && score > 0) {
    score = Math.min(0.98, score + 0.02)
    evidence.push(`关键词印证：${overlap.slice(0, 5).join('、')}`)
  }

  const repoName = normalize(repo.name)
  let fuzzy = 0
  for (const t of textTokens) {
    if (t.length < 4 || !/^[a-z]/.test(t)) continue
    const d = editDistance(t, repoName)
    if (repoName.length >= 4 && d === 0) fuzzy = Math.max(fuzzy, 0.75)
    else if (d === 1 && t.length >= 4) fuzzy = Math.max(fuzzy, 0.66)
    else if (d === 2 && t.length >= 7) fuzzy = Math.max(fuzzy, 0.55)
  }
  if (fuzzy > score) {
    score = fuzzy
    evidence.length = 0
    evidence.push(`名称近似匹配：${repo.name}`)
  }

  if (score > 0) score = Math.min(0.99, score + Math.min(0.05, Math.max(0, evidence.length - 1) * 0.02))
  return {
    fullName: repo.fullName,
    name: repo.name,
    category: categoryName(repo.category),
    stars: repo.stars,
    url: repo.url,
    score: Number(score.toFixed(2)),
    evidence: [...new Set(evidence)].slice(0, 3),
    why: repo.descriptionZh || repo.description,
  }
}).sort((a, b) => b.score - a.score)

const top = candidates.slice(0, 5)
const best = top[0]?.score || 0
const verdict = best >= 0.75 ? '高置信识别' : best >= 0.5 ? '可能是这个项目' : '未能确定，以下是相似度推荐'

const result = {
  verdict,
  confidence: best,
  input: { text: sourceText.slice(0, 600), url: page.url || null, notes: page.notes },
  candidates: top,
  disclaimer: '识别基于公开文案与关键词打分，置信度仅供参考；请结合视频画面和仓库 README 自行核对。',
}

if (hasFlag('json')) {
  console.log(JSON.stringify(result, null, 2))
} else {
  console.log(`\n判定：${verdict}（最高置信度 ${best.toFixed(2)}）\n`)
  for (const n of page.notes) console.log(`· ${n}`)
  console.log('\n候选项目：')
  top.forEach((c, i) => {
    console.log(`${i + 1}. ${c.fullName}  [${c.score.toFixed(2)}]  ${c.category} · ${c.stars} stars`)
    console.log(`   证据：${c.evidence.join('；') || '无直接证据'}`)
    console.log(`   简介：${c.why.slice(0, 90)}`)
    console.log(`   链接：${c.url}`)
  })
  console.log(`\n提示：${result.disclaimer}`)
}
