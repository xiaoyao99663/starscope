import { useState } from 'react'
import type { LiveInfo } from '../types'
import { timeAgo } from '../utils/format'
import { HOT_SEARCHES } from '../utils/search'

interface Props {
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  onRefresh: () => void
  refreshing: boolean
  liveInfo: LiveInfo | null
  onOpenSettings: () => void
  search: string
  onSearch: (value: string) => void
}

export default function Header({
  theme, onToggleTheme, onRefresh, refreshing, liveInfo, onOpenSettings, search, onSearch,
}: Props) {
  const [focused, setFocused] = useState(false)
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="#top" aria-label="星榜首页">
          <span className="brand-mark">✦</span>
          <span className="brand-text">
            <strong>星榜</strong>
            <em>StarScope</em>
          </span>
        </a>

        <div className="search-wrap">
          <label className="topbar-search">
            <span className="search-icon" aria-hidden="true">⌕</span>
            <input
              id="global-search"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 150)}
              placeholder="搜项目、作者或需求，比如「e盘清理」"
              spellCheck={false}
            />
            {search ? (
              <button className="search-clear" onClick={() => onSearch('')} aria-label="清空搜索">×</button>
            ) : (
              <kbd>/</kbd>
            )}
          </label>
          {focused && !search && (
            <div className="search-suggest">
              <div className="suggest-title">大家都在搜</div>
              <div className="suggest-chips">
                {HOT_SEARCHES.map((term) => (
                  <button key={term} onMouseDown={(e) => e.preventDefault()} onClick={() => { onSearch(term); setFocused(false) }}>
                    {term}
                  </button>
                ))}
              </div>
              <div className="suggest-tip">支持中文需求搜索 · 输入即全库匹配</div>
            </div>
          )}
        </div>

        <div className="topbar-actions">
          <button className="icon-btn" onClick={onToggleTheme} title={theme === 'dark' ? '切换到浅色' : '切换到深色'} aria-label="切换主题">
            {theme === 'dark' ? '☀' : '☾'}
          </button>
          <button className="icon-btn" onClick={onOpenSettings} title="设置" aria-label="设置">⚙</button>
          <button className="refresh-btn" onClick={onRefresh} disabled={refreshing}>
            <span className={refreshing ? 'spin' : ''} aria-hidden="true">↻</span>
            <span>{refreshing ? '抓取中' : '立即刷新'}</span>
          </button>
        </div>
      </div>
      {liveInfo && (
        <div className="sync-line">
          <span className={`sync-dot ${liveInfo.source === 'live' ? 'live' : ''}`} />
          {liveInfo.source === 'live' ? '刚刚从 GitHub 实时抓取' : `每日快照 · ${timeAgo(liveInfo.time)}更新`}
          <span className="sync-sep">·</span>
          本次 {liveInfo.count} 个项目
        </div>
      )}
    </header>
  )
}
