import { useEffect } from 'react'
import type { Repo } from '../types'
import { languageColor } from '../utils/categories'
import { formatFull, formatGain } from '../utils/format'
import Avatar from './Avatar'
import DownloadPanel from './DownloadPanel'

interface Props {
  repo: Repo
  categoryName: string
  onClose: () => void
}

function TrendBar({ label, value, max }: { label: string; value: number | null; max: number }) {
  const valid = typeof value === 'number'
  const width = valid && max > 0 ? Math.max(3, Math.round((value / max) * 100)) : 0
  return (
    <div className="trend-row">
      <span className="trend-label">{label}</span>
      <span className="trend-track"><span className="trend-fill" style={{ width: `${width}%` }} /></span>
      <span className={`trend-value ${valid && value > 0 ? 'up' : ''}`}>{formatGain(value)}</span>
    </div>
  )
}

export default function ProjectDetail({ repo, categoryName, onClose }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const introLabel = repo.introSource === 'seed'
    ? '编辑精选'
    : repo.introSource === 'ai' ? 'AI 解读' : '原文简介'
  const usageLines = repo.usage
    .split('\n')
    .map((line) => line.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)
  const gains = [repo.gains.daily, repo.gains.weekly, repo.gains.monthly]
  const maxGain = Math.max(1, ...gains.filter((g): g is number => typeof g === 'number'))

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`${repo.name} 详情`}>
        <button className="modal-close" onClick={onClose} aria-label="关闭详情">×</button>

        <div className="modal-head">
          <Avatar src={repo.ownerAvatar} name={repo.name} size={68} className="modal-avatar" />
          <div className="modal-heading">
            <div className="modal-title-line">
              <h2>{repo.name}</h2>
              <span className="modal-owner">/ {repo.owner}</span>
              <span className={`commercial-badge ${repo.commercial}`}>
                {repo.commercial === 'free' ? '纯开源免费' : repo.commercial === 'freemium' ? '有付费版' : '付费为主'}
              </span>
            </div>
            <p className="modal-lead">{repo.descriptionZh}</p>
            <div className="modal-actions">
              <a href={repo.url} target="_blank" rel="noopener noreferrer">GitHub 仓库 ↗</a>
              {repo.homepage && (
                <a href={repo.homepage} target="_blank" rel="noopener noreferrer">项目官网 ↗</a>
              )}
              <span className="modal-category">分类：{categoryName}</span>
            </div>
          </div>
        </div>

        <div className="modal-stats">
          <div><strong>{formatFull(repo.stars)}</strong><span>Stars</span></div>
          <div><strong>{formatFull(repo.forks)}</strong><span>Forks</span></div>
          <div><strong>{formatFull(repo.openIssues)}</strong><span>Open Issues</span></div>
          <div><strong>{repo.language || '—'}</strong><span>主要语言</span></div>
          <div><strong>{repo.license || '—'}</strong><span>许可证</span></div>
        </div>

        <div className="modal-body">
          <div className="detail-main">
            <section className="detail-card">
              <div className="section-head">
                <h3>这个项目是做什么的</h3>
                <span className={`source-badge ${repo.introSource}`}>{introLabel}</span>
              </div>
              <p className="intro-text">{repo.descriptionZh}</p>
              {repo.highlights.length > 0 && (
                <div className="highlights">
                  {repo.highlights.map((h) => <span key={h}>✦ {h}</span>)}
                </div>
              )}
              {repo.commercialNote && <p className="commercial-note">商业模式：{repo.commercialNote}</p>}
              {(repo.resourceKinds || []).length > 0 && (
                <div className="detail-resource-box">
                  <div className="detail-resource-title">资源类型 · 识别依据</div>
                  {(repo.resourceKinds || []).map((kind) => (
                    <div className="detail-resource-line" key={kind}>
                      <span className={`resource-badge ${kind}`}>{kind}</span>
                      <span>{repo.resourceEvidence?.[kind] || '根据项目信息归类'}</span>
                    </div>
                  ))}
                  {!repo.hasInstaller && (
                    <p className="detail-resource-note">未在官方 Releases 中发现可直接安装的安装包，下载区提供的是源码或包管理器入口。</p>
                  )}
                </div>
              )}
            </section>

            <section className="detail-card">
              <h3>怎么开始用</h3>
              {usageLines.length > 0 ? (
                <ol className="usage-list">
                  {usageLines.map((line, i) => <li key={i}><span className="step-no">{i + 1}</span>{line}</li>)}
                </ol>
              ) : (
                <p className="muted">暂无使用说明，可前往 GitHub 仓库阅读 README。</p>
              )}
            </section>

            <section className="detail-card">
              <h3>热度趋势</h3>
              <div className="trend-bars">
                <TrendBar label="今日" value={repo.gains.daily} max={maxGain} />
                <TrendBar label="本周" value={repo.gains.weekly} max={maxGain} />
                <TrendBar label="本月" value={repo.gains.monthly} max={maxGain} />
              </div>
              <p className="trend-note">数据来自 GitHub Trending 或每日快照差值，暂无历史记录时显示「—」。</p>
            </section>

            <section className="detail-card">
              <h3>更多信息</h3>
              <div className="topics">
                {repo.language && (
                  <span className="topic-pill">
                    <i style={{ background: languageColor(repo.language) }} />{repo.language}
                  </span>
                )}
                {repo.topics.map((t) => <span className="topic-pill" key={t}>#{t}</span>)}
              </div>
              {repo.description && repo.description !== repo.descriptionZh && (
                <p className="original-desc">原始简介：{repo.description}</p>
              )}
              <p className="muted small">最近更新：{repo.pushedAt ? new Date(repo.pushedAt).toLocaleString('zh-CN') : '—'}</p>
            </section>
          </div>

          <DownloadPanel repo={repo} />
        </div>
      </div>
    </div>
  )
}
