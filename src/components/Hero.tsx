import type { RankData } from '../types'
import { formatCompact } from '../utils/format'

interface Props {
  stats: RankData['stats']
}

function Stat({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={`stat-item ${accent ? 'accent' : ''}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}

export default function Hero({ stats }: Props) {
  return (
    <section className="hero" id="top">
      <div className="hero-glow hero-glow-a" />
      <div className="hero-glow hero-glow-b" />
      <div className="hero-grid" />
      <div className="hero-content">
        <div className="eyebrow"><span className="pulse" /> 每日更新 · 数据来自 GitHub 官方接口</div>
        <h1>发现值得关注的<br /><span className="gradient-text">开源好项目</span></h1>
        <p className="hero-sub">电脑软件、安卓 App、iOS / iPadOS、AI 工具、可自托管的网站——按资源类型挑，看懂它是干什么的，找到适合你设备的安装包，一键开始用。</p>
        <div className="hero-resource-hint">
          <span>▣ 电脑软件</span>
          <span>▯ 安卓应用</span>
          <span>◐ iOS / iPadOS</span>
          <span>✦ AI 工具</span>
          <span>◍ 网站服务</span>
        </div>
        <div className="stat-grid">
          <Stat label="收录项目" value={formatCompact(stats.totalRepos)} />
          <Stat label="累计星数" value={formatCompact(stats.totalStars)} />
          <Stat label="昨日新增星" value={`+${formatCompact(stats.gainedToday)}`} accent />
          <Stat label="提供安装包" value={formatCompact(stats.withDownloads)} />
        </div>
      </div>
    </section>
  )
}
