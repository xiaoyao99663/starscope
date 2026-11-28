import { useCallback, useEffect, useState } from 'react'
import type { LiveInfo, RankData } from '../types'

type Theme = 'dark' | 'light'
type Toast = { text: string; kind: 'ok' | 'err' } | null

const THEME_KEY = 'starscope-theme'
const TOKEN_KEY = 'starscope-github-token'

export function useAppData() {
  const [data, setData] = useState<RankData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [liveInfo, setLiveInfo] = useState<LiveInfo | null>(null)
  const [toast, setToast] = useState<Toast>(null)
  const [theme, setThemeState] = useState<Theme>(() =>
    localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark',
  )
  const [token, setTokenState] = useState(() => localStorage.getItem(TOKEN_KEY) || '')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(timer)
  }, [toast])

  const showToast = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind })
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`./data/latest.json?t=${Date.now()}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`数据文件读取失败（HTTP ${res.status}）`)
      const json: RankData = await res.json()
      if (!Array.isArray(json.repos)) throw new Error('数据文件格式不正确')
      setData(json)
      setLiveInfo({ time: json.generatedAt, count: json.repos.length, source: 'cache' })
    } catch (err) {
      setError(err instanceof Error ? err.message : '数据加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  /** 手动实时抓取：调用 GitHub Search API 更新总榜星数 */
  const refresh = useCallback(async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      }
      if (token) headers.Authorization = `Bearer ${token}`
      const res = await fetch(
        'https://api.github.com/search/repositories?q=stars:%3E1000&sort=stars&order=desc&per_page=100',
        { headers },
      )
      if (!res.ok) {
        if (res.status === 403 || res.status === 429) {
          throw new Error('GitHub 接口限流了，稍后再试；也可以在设置里填个人 Token')
        }
        throw new Error(`GitHub 接口返回 ${res.status}`)
      }
      const json = await res.json()
      const items: any[] = Array.isArray(json?.items) ? json.items : []
      if (!items.length) throw new Error('没有抓到数据，请稍后重试')

      setData((prev) => {
        if (!prev) return prev
        let matched = 0
        const repos = prev.repos.map((repo) => {
          const hit = items.find((i) => String(i.full_name).toLowerCase() === repo.fullName.toLowerCase())
          if (!hit) return repo
          matched++
          return {
            ...repo,
            stars: hit.stargazers_count ?? repo.stars,
            forks: hit.forks_count ?? repo.forks,
            pushedAt: hit.pushed_at ?? repo.pushedAt,
          }
        })
        const overall = [...repos].sort((a, b) => b.stars - a.stars).map((r) => r.fullName)
        void matched
        return { ...prev, repos, ranks: { ...prev.ranks, overall } }
      })
      setLiveInfo({ time: new Date().toISOString(), count: items.length, source: 'live' })
      showToast(`已从 GitHub 实时抓取 ${items.length} 个仓库的最新星数`, 'ok')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '刷新失败', 'err')
    } finally {
      setRefreshing(false)
    }
  }, [refreshing, token, showToast])

  const setTheme = useCallback((value: Theme) => setThemeState(value), [])

  const setToken = useCallback((value: string) => {
    const clean = value.trim()
    setTokenState(clean)
    if (clean) localStorage.setItem(TOKEN_KEY, clean)
    else localStorage.removeItem(TOKEN_KEY)
  }, [])

  return {
    data, loading, error, refreshing, liveInfo, toast, theme, setTheme,
    token, setToken, refresh, reload: load, showToast,
  }
}
