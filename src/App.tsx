import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Period, RankMovement, Repo, ResourceKind, SortKey } from './types'
import { useAppData } from './hooks/useAppData'
import Header from './components/Header'
import Hero from './components/Hero'
import FilterBar, { type CommercialFilter } from './components/FilterBar'
import RankRow from './components/RankRow'
import ProjectDetail from './components/ProjectDetail'
import { timeAgo } from './utils/format'
import { searchRepos, HOT_SEARCHES } from './utils/search'
import { searchGitHubRepos, type GitHubLiveResult } from './utils/githubLive'

interface HistoryView {
  date: string
  ranks: Record<Period, string[]>
  stars: Record<string, number>
  rankChanges?: Record<Period, Record<string, RankMovement>>
}

function SkeletonList() {
  return (
    <div className="rank-list" aria-busy="true">
      {Array.from({ length: 8 }, (_, i) => (
        <div className="skeleton-row" key={i}>
          <span className="sk sk-num" />
          <span className="sk sk-avatar" />
          <span className="sk-lines">
            <span className="sk sk-title" />
            <span className="sk sk-desc" />
            <span className="sk sk-tags" />
          </span>
          <span className="sk sk-metric" />
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const app = useAppData()
  const [period, setPeriod] = useState<Period>('daily')
  const [category, setCategory] = useState('all')
  const [resource, setResource] = useState<ResourceKind | 'all'>('all')
  const [commercial, setCommercial] = useState<CommercialFilter>('all')
  const [sort, setSort] = useState<SortKey>('default')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tokenDraft, setTokenDraft] = useState(app.token)
  const [selectedDate, setSelectedDate] = useState('latest')
  const [historyView, setHistoryView] = useState<HistoryView | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [liveResult, setLiveResult] = useState<GitHubLiveResult | null>(null)
  const [liveLoading, setLiveLoading] = useState(false)
  const [liveError, setLiveError] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        event.preventDefault()
        document.getElementById('global-search')?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /**
   * 搜索时向 GitHub 官方接口补充实时结果。
   * 本地快照负责稳定与中文介绍，实时结果负责长尾覆盖率；
   * 接口失败时保留本地结果，不影响正常使用。
   */
  useEffect(() => {
    const q = search.trim()
    if (q.length < 2 || historyView) {
      setLiveResult(null)
      setLiveError('')
      setLiveLoading(false)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLiveLoading(true)
      setLiveError('')
      try {
        const result = await searchGitHubRepos(q, app.token, controller.signal)
        if (!controller.signal.aborted) setLiveResult(result)
      } catch (err) {
        if (!controller.signal.aborted) {
          setLiveResult(null)
          setLiveError(err instanceof Error ? err.message : '实时补充失败')
        }
      } finally {
        if (!controller.signal.aborted) setLiveLoading(false)
      }
    }, 280)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [search, app.token, historyView])

  const categoryNameForSearch = useCallback(
    (id: string) => app.data?.categories.find((c) => c.id === id)?.name || '其他',
    [app.data],
  )

  const { listed, matchReasons } = useMemo(() => {
    if (!app.data) return { listed: [] as Repo[], matchReasons: {} as Record<string, string[]> }
    const query = search.trim()
    const repoMap = new Map<string, Repo>(
      app.data.repos.map((r) => [
        r.fullName,
        historyView ? { ...r, stars: historyView.stars[r.fullName] ?? r.stars } : r,
      ]),
    )

    let list: Repo[]
    const reasons: Record<string, string[]> = {}

    if (query) {
      // 搜索走全库（不只当前榜单），并临时并入 GitHub 实时搜索结果
      const localNames = new Set([...repoMap.keys()].map((name) => name.toLowerCase()))
      const liveRepos = (liveResult?.repos || []).filter((r) => !localNames.has(r.fullName.toLowerCase()))
      const hits = searchRepos([...repoMap.values(), ...liveRepos], query, categoryNameForSearch)
      list = hits.map((h) => {
        reasons[h.repo.fullName] = h.reasons
        return h.repo
      })
    } else if (resource !== 'all') {
      // 按资源类型浏览时也必须走全库，否则日榜只有十几个项目，安卓/iOS 类会几乎是空的
      list = [...repoMap.values()]
    } else {
      const ranks = historyView?.ranks || app.data.ranks
      const order = ranks[period] || []
      list = order.map((name) => repoMap.get(name)).filter((r): r is Repo => !!r)
      if (!list.length && historyView) {
        list = [...repoMap.values()].sort((a, b) => b.stars - a.stars)
      }
    }

    if (category !== 'all') list = list.filter((r) => r.category === category)
    if (resource !== 'all') list = list.filter((r) => (r.resourceKinds || []).includes(resource))
    if (commercial !== 'all') {
      list = list.filter((r) => commercial === 'free' ? r.commercial === 'free' : r.commercial !== 'free')
    }

    // 搜索结果默认按相关度；用户显式选择排序时尊重用户选择
    if (sort === 'default' && resource !== 'all' && !query) {
      list = [...list].sort((a, b) => b.stars - a.stars)
    }
    if (sort === 'stars') list = [...list].sort((a, b) => b.stars - a.stars)
    if (sort === 'recent') {
      list = [...list].sort((a, b) => new Date(b.pushedAt).getTime() - new Date(a.pushedAt).getTime())
    }
    if (sort === 'growth') {
      const key = period === 'overall' ? 'daily' : period
      list = [...list].sort((a, b) => (b.gains[key] || 0) - (a.gains[key] || 0))
    }
    if (sort === 'installable') {
      list = [...list].sort((a, b) => {
        const score = (r: Repo) => (r.hasInstaller ? 2 : 0) + (r.installCommands.some((c) => c.official) ? 1 : 0)
        return score(b) - score(a) || b.stars - a.stars
      })
    }
    return { listed: list, matchReasons: reasons }
  }, [app.data, historyView, period, category, resource, commercial, search, sort, categoryNameForSearch, liveResult])

  const liveNames = useMemo(
    () => new Set((liveResult?.repos || []).map((r) => r.fullName)),
    [liveResult],
  )

  const selectedRepo = useMemo(() => {
    const all = [...(app.data?.repos || []), ...(liveResult?.repos || [])]
    return all.find((r) => r.fullName === selected) || null
  }, [app.data, liveResult, selected])
  const categoryName = (id: string) => app.data?.categories.find((c) => c.id === id)?.name || '其他'

  const handleDate = async (value: string) => {
    setSelectedDate(value)
    if (value === 'latest') {
      setHistoryView(null)
      return
    }
    setHistoryLoading(true)
    try {
      const res = await fetch(`./data/history/${value}.json?t=${Date.now()}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      setHistoryView(json)
    } catch {
      app.showToast('这个日期的快照文件不可用，已切回最新榜单', 'err')
      setSelectedDate('latest')
      setHistoryView(null)
    } finally {
      setHistoryLoading(false)
    }
  }

  return (
    <div className="app-shell">
      <Header
        theme={app.theme}
        onToggleTheme={() => app.setTheme(app.theme === 'dark' ? 'light' : 'dark')}
        onRefresh={app.refresh}
        refreshing={app.refreshing}
        liveInfo={app.liveInfo}
        onOpenSettings={() => { setTokenDraft(app.token); setSettingsOpen(true) }}
        search={search}
        onSearch={setSearch}
      />

      <main className="page">
        {app.loading && <Hero stats={{ totalRepos: 0, totalStars: 0, gainedToday: 0, withDownloads: 0, trendingCount: 0 }} />}
        {app.data && <Hero stats={app.data.stats} />}

        {app.error ? (
          <section className="error-box">
            <h2>数据还没准备好</h2>
            <p>{app.error}</p>
            <p className="muted">在项目目录运行 <code>npm run fetch</code> 生成数据文件，或稍后重试。</p>
            <button className="primary-btn" onClick={app.reload}>重新加载</button>
          </section>
        ) : app.loading ? (
          <SkeletonList />
        ) : (
          <>
            {app.data && (
              <FilterBar
                period={period}
                onPeriod={setPeriod}
                category={category}
                onCategory={setCategory}
                categories={app.data.categories}
                resourceKinds={app.data.resourceKinds || []}
                resource={resource}
                onResource={setResource}
                commercial={commercial}
                onCommercial={setCommercial}
                sort={sort}
                onSort={setSort}
                history={app.data.history}
                comparisonDate={historyView?.date || app.data.rankComparisonDate}
                selectedDate={selectedDate}
                onDate={handleDate}
                resultCount={listed.length}
                isSearching={!!search.trim()}
              />
            )}
            {search.trim() && (listed.length > 0 || liveLoading || liveError || liveResult) && (
              <div className="search-summary">
                搜索「<strong>{search.trim()}</strong>」· 本地快照 {app.data?.repos.length || 0} 个
                {liveLoading && ' · 正在从 GitHub 实时补充…'}
                {liveResult && ` · GitHub 实时补充 ${liveResult.fetched} 个（全网共 ${liveResult.totalCount} 个）`}
                {liveError && ` · 实时补充失败：${liveError}`}
                {listed.length > 0 && <> · 当前匹配 <strong>{listed.length}</strong> 个，{
                  sort === 'stars' ? '按星数排序' :
                  sort === 'recent' ? '按最近更新排序' :
                  sort === 'growth' ? '按涨星排序' :
                  sort === 'installable' ? '按可安装优先排序' : '按匹配度排序'
                }</>}
              </div>
            )}
            {historyLoading ? (
              <SkeletonList />
            ) : listed.length > 0 ? (
              <div className="rank-list">
                {listed.map((repo, index) => (
                  <RankRow
                    key={repo.fullName}
                    repo={repo}
                    rank={index + 1}
                    period={period}
                    categoryName={categoryName(repo.category)}
                    movement={
                      historyView
                        ? historyView.rankChanges?.[period]?.[repo.fullName] || null
                        : repo.rankChanges?.[period] || null
                    }
                    matchReasons={matchReasons[repo.fullName] || []}
                    isLive={liveNames.has(repo.fullName)}
                    onOpen={() => setSelected(repo.fullName)}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-illustration">⌕</div>
                <h3>{search.trim() ? `没有找到与「${search.trim()}」相关的项目` : '没有找到匹配的项目'}</h3>
                <p>换个说法试试，比如「清理」「视频下载」「本地大模型」，或者看看大家都在搜什么：</p>
                <div className="hot-searches">
                  {HOT_SEARCHES.map((term) => (
                    <button key={term} className="hot-chip" onClick={() => { setSearch(term); setCategory('all'); setResource('all'); setCommercial('all') }}>{term}</button>
                  ))}
                </div>
                <button className="clear-filter-btn" onClick={() => { setSearch(''); setCategory('all'); setResource('all'); setCommercial('all'); setSort('default') }}>清除筛选</button>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div>
            <strong>星榜 StarScope</strong>
            <p>数据来自 GitHub 官方接口与 Trending 页面 · 快照时间：{app.data ? timeAgo(app.data.generatedAt) : '加载中'}</p>
          </div>
          <div className="footer-note">
            <p>排行与星数均取自公开数据，不人工干预排序。下载文件由各项目作者在 GitHub 发布。</p>
            <p>按 <kbd>/</kbd> 快速搜索 · 按 <kbd>Esc</kbd> 关闭详情</p>
          </div>
        </div>
      </footer>

      {selectedRepo && (
        <ProjectDetail
          repo={selectedRepo}
          categoryName={categoryName(selectedRepo.category)}
          onClose={() => setSelected(null)}
        />
      )}

      {settingsOpen && (
        <div className="modal-overlay" onClick={() => setSettingsOpen(false)}>
          <div className="settings-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <button className="modal-close" onClick={() => setSettingsOpen(false)} aria-label="关闭">×</button>
            <h2>设置</h2>
            <p className="muted">可选：填入 GitHub Personal Access Token，提高手动刷新时的接口限流额度。Token 只保存在你的浏览器本地，不会上传到任何服务器。</p>
            <label className="field-label" htmlFor="token-input">GitHub Token（只读 public_repo 权限即可）</label>
            <input
              id="token-input"
              type="password"
              className="token-input"
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              placeholder="ghp_xxxxxxxxxxxx"
              autoComplete="off"
            />
            <div className="settings-actions">
              <button className="ghost-btn" onClick={() => { setTokenDraft(''); app.setToken(''); setSettingsOpen(false) }}>清除</button>
              <button className="primary-btn" onClick={() => { app.setToken(tokenDraft); setSettingsOpen(false); app.showToast('设置已保存到本地') }}>保存</button>
            </div>
          </div>
        </div>
      )}

      {app.toast && <div className={`toast ${app.toast.kind}`}>{app.toast.text}</div>}
    </div>
  )
}
