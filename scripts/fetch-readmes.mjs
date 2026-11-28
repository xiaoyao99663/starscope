/**
 * 批量拉取 README（走 raw.githubusercontent.com，不消耗 GitHub API 额度）
 * 产物：data/readme-cache.json —— 供生成中文介绍时作为真实素材
 */
import fs from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const source = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/latest.json'), 'utf8'))
const targets = source.repos.filter((r) => r.introSource !== 'seed' && r.stars > 0)

const branches = ['main', 'master']
const filenames = ['README.md', 'readme.md', 'README.rst', 'README']

async function tryFetch(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) return null
    const text = await res.text()
    return text.length > 80 ? text : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

const cache = {}
let ok = 0
let failed = 0
const CONCURRENCY = 8
let cursor = 0

async function worker() {
  while (cursor < targets.length) {
    const repo = targets[cursor++]
    let found = null
    for (const branch of branches) {
      for (const file of filenames) {
        const url = `https://raw.githubusercontent.com/${repo.fullName}/${branch}/${file}`
        found = await tryFetch(url)
        if (found) break
      }
      if (found) break
    }
    if (found) {
      // 去掉 HTML 注释与过长的 badge 行，保留前 4000 字符
      const cleaned = found
        .replace(/<!--[\s\S]*?-->/g, '')
        .split('\n')
        .filter((line) => !/^\s*\[!\[/.test(line))
        .join('\n')
        .slice(0, 4000)
      cache[repo.fullName] = cleaned
      ok++
    } else {
      failed++
      console.log('MISS', repo.fullName)
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))
await fs.writeFile(path.join(ROOT, 'data/readme-cache.json'), JSON.stringify(cache, null, 2))
console.log(`README cached: ${ok} ok / ${failed} miss / ${targets.length} total`)
