import type { Category, Period, ResourceKind, ResourceKindMeta, SortKey } from '../types'

export type CommercialFilter = 'all' | 'free' | 'freemium'

interface Props {
  period: Period
  onPeriod: (value: Period) => void
  category: string
  onCategory: (value: string) => void
  categories: Category[]
  resourceKinds: ResourceKindMeta[]
  resource: ResourceKind | 'all'
  onResource: (value: ResourceKind | 'all') => void
  commercial: CommercialFilter
  onCommercial: (value: CommercialFilter) => void
  sort: SortKey
  onSort: (value: SortKey) => void
  history: string[]
  comparisonDate: string | null
  selectedDate: string
  onDate: (value: string) => void
  resultCount: number
  isSearching?: boolean
}

const PERIODS: { id: Period; label: string; hint: string }[] = [
  { id: 'daily', label: '日榜', hint: '今日涨星' },
  { id: 'weekly', label: '周榜', hint: '7 天涨星' },
  { id: 'monthly', label: '月榜', hint: '30 天涨星' },
  { id: 'overall', label: '总榜', hint: '历史星数' },
]

export default function FilterBar({
  period, onPeriod, category, onCategory, categories,
  resourceKinds, resource, onResource,
  commercial, onCommercial,
  sort, onSort, history, comparisonDate, selectedDate, onDate, resultCount, isSearching,
}: Props) {
  return (
    <section className="filterbar" aria-label="榜单筛选">
      {isSearching || resource !== 'all' ? (
        <div className="search-mode-banner">
          <span className="search-mode-icon">{isSearching ? '⌕' : '▣'}</span>
          <span>
            <strong>{isSearching ? '全库搜索模式' : '资源类型浏览模式'}</strong> ·{' '}
            {isSearching
              ? '正在全部项目中查找，不再局限于当前榜单'
              : `正在全部项目中筛选「${resourceKinds.find((k) => k.id === resource)?.name || resource}」类资源`}
          </span>
        </div>
      ) : (
      <div className="period-tabs" role="tablist">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={period === p.id}
            className={`period-tab ${period === p.id ? 'active' : ''}`}
            onClick={() => onPeriod(p.id)}
          >
            <span>{p.label}</span>
            <small>{p.hint}</small>
          </button>
        ))}
      </div>
      )}

      <div className="filter-row">
        <div className="category-scroll" aria-label="分类">
          <button className={`chip ${category === 'all' ? 'active' : ''}`} onClick={() => onCategory('all')}>
            全部分类
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              className={`chip ${category === c.id ? 'active' : ''}`}
              onClick={() => onCategory(c.id)}
            >
              <span className="chip-icon" aria-hidden="true">{c.icon}</span>{c.name}
            </button>
          ))}
        </div>

      </div>

      <div className="filter-row resource-row">
        <span className="row-label">找什么资源</span>
        <div className="category-scroll" aria-label="资源类型">
          <button className={`chip chip-resource ${resource === 'all' ? 'active' : ''}`} onClick={() => onResource('all')}>
            全部资源
          </button>
          {resourceKinds.map((k) => (
            <button
              key={k.id}
              title={k.hint}
              className={`chip chip-resource ${resource === k.id ? 'active' : ''}`}
              onClick={() => onResource(k.id)}
            >
              <span className="chip-icon" aria-hidden="true">{k.icon}</span>{k.name}
            </button>
          ))}
        </div>
      </div>

      <div className="filter-row toolbar-row">
        <div className="filter-toolbar">
          <div className="segmented" aria-label="商业模式">
            <button className={commercial === 'all' ? 'active' : ''} onClick={() => onCommercial('all')}>全部</button>
            <button className={commercial === 'free' ? 'active' : ''} onClick={() => onCommercial('free')}>纯开源免费</button>
            <button className={commercial === 'freemium' ? 'active' : ''} onClick={() => onCommercial('freemium')}>有付费版</button>
          </div>
          <label className="select-wrap">
            <select value={sort} onChange={(e) => onSort(e.target.value as SortKey)} aria-label="排序方式">
              <option value="default">默认排名</option>
              <option value="stars">星数最多</option>
              <option value="growth">涨星最多</option>
              <option value="recent">最近更新</option>
              <option value="installable">有安装包优先</option>
            </select>
          </label>
          {history.length > 1 && (
            <label className="select-wrap">
              <select value={selectedDate} onChange={(e) => onDate(e.target.value)} aria-label="历史快照">
                <option value="latest">最新榜单</option>
                {history.slice().reverse().map((d) => (
                  <option key={d} value={d}>{d} 快照</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      <div className="filter-foot">
        <span>共 <strong>{resultCount}</strong> 个项目</span>
        <span className="filter-hint">
          {comparisonDate ? `名次变化对比 ${comparisonDate} 快照 · ` : ''}点击任意项目查看介绍与下载
        </span>
      </div>
    </section>
  )
}
