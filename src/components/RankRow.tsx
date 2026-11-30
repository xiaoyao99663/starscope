import type { Period, RankMovement, Repo, ResourceKind } from '../types'

/** 列表里一眼看清这是什么资源、能不能装 */
const RESOURCE_BADGE: Record<ResourceKind, { icon: string; label: string }> = {
  desktop: { icon: '▣', label: '电脑软件' },
  android: { icon: '▯', label: '安卓' },
  ios: { icon: '◐', label: 'iOS' },
  ai: { icon: '✦', label: 'AI' },
  web: { icon: '◍', label: '网站' },
  cli: { icon: '⌘', label: '命令行' },
  collection: { icon: '◈', label: '合集' },
}
const RESOURCE_ORDER: ResourceKind[] = ['desktop', 'android', 'ios', 'ai', 'web', 'cli', 'collection']
import { categoryColor, languageColor } from '../utils/categories'
import { formatGain, formatCompact } from '../utils/format'
import Avatar from './Avatar'

interface Props {
  repo: Repo
  rank: number
  period: Period
  categoryName: string
  movement: RankMovement | null
  matchReasons?: string[]
  isLive?: boolean
  onOpen: () => void
}

export default function RankRow({ repo, rank, period, categoryName, movement, matchReasons = [], isLive = false, onOpen }: Props) {
  const gain = period === 'daily' ? repo.gains.daily
    : period === 'weekly' ? repo.gains.weekly
      : period === 'monthly' ? repo.gains.monthly
        : null
  const medal = rank <= 3 ? ['gold', 'silver', 'bronze'][rank - 1] : ''
  const hasDownload = repo.releases.some((release) => release.assets.length > 0)
  const badges = RESOURCE_ORDER.filter((kind) => (repo.resourceKinds || []).includes(kind)).slice(0, 3)
  const evidence = RESOURCE_ORDER.map((kind) => repo.resourceEvidence?.[kind]).find(Boolean) || ''

  return (
    <button className="rank-row" onClick={onOpen}>
      <span className={`rank-num ${medal}`}>{String(rank).padStart(2, '0')}</span>
      <Avatar src={repo.ownerAvatar} name={repo.name} size={46} className="rank-avatar" />

      <span className="rank-main">
        <span className="rank-title">
          <strong>{repo.name}</strong>
          <span className="rank-owner">/ {repo.owner}</span>
          {movement?.isNew && <span className="movement-badge new" title="本次榜单新上榜">NEW</span>}
          {movement && !movement.isNew && movement.change !== null && movement.change > 0 && (
            <span className="movement-badge up" title={`上次第 ${movement.prevRank} 名`}>↑{movement.change}</span>
          )}
          {movement && !movement.isNew && movement.change !== null && movement.change < 0 && (
            <span className="movement-badge down" title={`上次第 ${movement.prevRank} 名`}>↓{Math.abs(movement.change)}</span>
          )}
          {hasDownload && <span className="dl-badge" title="有可下载的安装包">↓ 可下载</span>}
          {isLive && <span className="live-badge" title="搜索时从 GitHub 官方接口实时补充，不在每日快照中">实时</span>}
          {repo.commercial === 'freemium' && <span className="paid-badge" title={repo.commercialNote}>有付费版</span>}
          {badges.map((kind) => {
            const meta = RESOURCE_BADGE[kind]
            const hasFile = kind === 'desktop' || kind === 'android' || kind === 'ios'
              ? (repo.platformAssets?.[kind === 'desktop' ? 'windows' : kind] || 0) > 0
                || (kind === 'desktop' && ((repo.platformAssets?.macos || 0) > 0 || (repo.platformAssets?.linux || 0) > 0))
              : false
            return (
              <span
                key={kind}
                className={`resource-badge ${kind} ${hasFile ? 'has-file' : ''}`}
                title={repo.resourceEvidence?.[kind] || meta.label}
              >
                {meta.icon} {meta.label}{hasFile ? ' ✓' : ''}
              </span>
            )
          })}
        </span>
        <span className="rank-desc">{repo.descriptionZh || repo.description || '暂无简介'}</span>
        {evidence && <span className="resource-evidence" title={evidence}>{evidence}</span>}
        <span className="rank-tags">
          {matchReasons.length > 0 && (
            <span className="match-reasons" title="搜索命中原因">
              {matchReasons.map((reason) => <span className="match-chip" key={reason}>✓ {reason}</span>)}
            </span>
          )}
          {repo.language && (
            <span className="tag tag-language">
              <i style={{ background: languageColor(repo.language) }} />{repo.language}
            </span>
          )}
          <span className="tag" style={{ color: categoryColor(repo.category) }}>{categoryName}</span>
          {repo.highlights.slice(0, 2).map((h) => <span className="tag tag-soft" key={h}>{h}</span>)}
        </span>
      </span>

      <span className="rank-metrics">
        <span className="metric-stars" title="GitHub Star 数">★ {formatCompact(repo.stars)}</span>
        {period === 'overall' ? (
          <span className="metric-sub">⑂ {formatCompact(repo.forks)}</span>
        ) : (
          <span className={`metric-gain ${gain && gain > 0 ? 'up' : 'none'}`}>
            {gain && gain > 0 ? `↑ ${formatGain(gain)}` : '暂无数据'}
          </span>
        )}
      </span>
      <span className="rank-arrow" aria-hidden="true">→</span>
    </button>
  )
}
