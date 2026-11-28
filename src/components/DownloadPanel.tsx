import { useMemo, useState } from 'react'
import type { Platform, Repo } from '../types'
import { formatCompact, formatDate, formatSize, timeAgo } from '../utils/format'
import { assetKind, detectPlatform, matchAssets, PLATFORM_META } from '../utils/platform'

interface Props {
  repo: Repo
}

const PLATFORM_ORDER: Platform[] = ['windows', 'macos', 'linux', 'android', 'ios', 'universal']

export default function DownloadPanel({ repo }: Props) {
  const device = useMemo(() => detectPlatform(), [])
  const [platform, setPlatform] = useState<Platform>(device)
  const [releaseIndex, setReleaseIndex] = useState(0)
  const [copied, setCopied] = useState(false)

  const installCommand = repo.installCommands.find((c) => c.platform === platform) || repo.installCommands[0]

  const copyCommand = async () => {
    if (!installCommand) return
    try {
      await navigator.clipboard.writeText(installCommand.command)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // 浏览器不支持剪贴板时，用户仍可手动选中复制
    }
  }

  const releases = repo.releases
  const release = releases[releaseIndex]
  const assets = release?.assets || []
  const { primary, fallback } = matchAssets(assets, platform)
  const shown = primary.length ? primary : fallback
  const availablePlatforms = PLATFORM_ORDER.filter((p) => assets.some((a) => a.platform === p))

  return (
    <aside className="download-panel">
      <div className="panel-title-row">
        <h3>下载安装包</h3>
        <span className="panel-count">{assets.length} 个文件</span>
      </div>

      <div className="device-note">
        <span className="device-icon" aria-hidden="true">◈</span>
        <span>检测到你的设备是 <strong>{PLATFORM_META[device].label}</strong>，已优先展示对应版本</span>
      </div>

      {releases.length > 0 ? (
        <>
          <div className="download-controls">
            <label className="field-label">版本</label>
            <select
              className="version-select"
              value={releaseIndex}
              onChange={(e) => setReleaseIndex(Number(e.target.value))}
            >
              {releases.map((r, i) => (
                <option key={r.tag} value={i}>
                  {r.tag}{r.prerelease ? '（预发布）' : ''} · {timeAgo(r.publishedAt)}
                </option>
              ))}
            </select>
            <div className="platform-switch" aria-label="切换平台">
              {availablePlatforms.map((p) => (
                <button
                  key={p}
                  className={platform === p ? 'active' : ''}
                  onClick={() => setPlatform(p)}
                  title={PLATFORM_META[p].label}
                >
                  {PLATFORM_META[p].short}
                  {p === device && <i className="device-dot" />}
                </button>
              ))}
            </div>
          </div>

          <div className="release-meta">
            <span>{release.name}</span>
            <span>发布于 {formatDate(release.publishedAt)}</span>
            <a href={release.url} target="_blank" rel="noopener noreferrer">查看 Release →</a>
          </div>

          {shown.length > 0 ? (
            <div className="asset-list">
              {shown.map((asset) => (
                <div className="asset-item" key={asset.name}>
                  <span className="asset-kind">{assetKind(asset.name)}</span>
                  <div className="asset-info">
                    <div className="asset-name" title={asset.name}>{asset.name}</div>
                    <div className="asset-stats">
                      {formatSize(asset.size)} · 已下载 {formatCompact(asset.downloads)} 次
                    </div>
                  </div>
                  <a
                    className="asset-download"
                    href={asset.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="在 GitHub 下载"
                  >
                    ↓
                  </a>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-assets">
              <div className="empty-icon">◇</div>
              <strong>该版本没有 {PLATFORM_META[platform].label} 专属安装包</strong>
              <p>可以切换到其他平台查看，或前往 GitHub 仓库按源码方式安装。</p>
              <a href={repo.url} target="_blank" rel="noopener noreferrer">打开 GitHub 仓库 →</a>
            </div>
          )}
        </>
      ) : (
        <div className="empty-assets">
          <div className="empty-icon">◇</div>
          <strong>该项目暂未提供 Release 安装包</strong>
          <p>很多开源项目只提供源码，需要自行编译或通过包管理器安装。建议阅读 README 获取准确步骤。</p>
          <a href={repo.url} target="_blank" rel="noopener noreferrer">查看安装说明 →</a>
        </div>
      )}

      {installCommand && (
        <section className="install-section">
          <div className="install-head">
            <h4>{installCommand.official ? '命令行安装' : '包管理器搜索'}</h4>
            <span className={installCommand.official ? 'install-official' : 'install-search'}>
              {installCommand.official ? 'README 核对' : '不是安装命令'}
            </span>
          </div>
          <div className="command-box">
            <code>{installCommand.command}</code>
            <button onClick={copyCommand} title="复制命令">{copied ? '已复制' : '复制'}</button>
          </div>
          {repo.installNote && <p className="install-note">{repo.installNote}</p>}
          {!installCommand.official && (
            <p className="install-note">该项目暂无核对过的安装命令，上面只是搜索命令。请确认包名与发布者后再安装。</p>
          )}
        </section>
      )}

      <p className="security-note">
        <span aria-hidden="true">⛨</span>
        文件由项目作者在 GitHub Release 发布，星榜不托管、不镜像任何二进制文件。下载前请确认发布者与文件名。
      </p>
    </aside>
  )
}
