export type Period = 'daily' | 'weekly' | 'monthly' | 'overall'
export type CommercialType = 'free' | 'freemium' | 'paid'
export type Platform = 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'universal' | 'other'
export type SortKey = 'default' | 'stars' | 'growth' | 'recent' | 'installable'
export type ResourceKind = 'desktop' | 'android' | 'ios' | 'ai' | 'web' | 'cli' | 'collection'

export interface Asset {
  name: string
  size: number
  downloads: number
  url: string
  platform: Platform
}

export interface Release {
  tag: string
  name: string
  publishedAt: string
  url: string
  prerelease: boolean
  assets: Asset[]
}

export interface InstallCommand {
  platform: Platform
  command: string
  official: boolean
}

export interface RankMovement {
  change: number | null
  isNew: boolean
  prevRank: number | null
}

export interface Repo {
  id: number
  fullName: string
  name: string
  owner: string
  ownerAvatar: string
  description: string
  url: string
  homepage: string
  stars: number
  forks: number
  openIssues: number
  language: string
  topics: string[]
  license: string
  createdAt: string
  pushedAt: string
  category: string
  commercial: CommercialType
  commercialNote: string
  gains: { daily: number | null; weekly: number | null; monthly: number | null }
  descriptionZh: string
  usage: string
  highlights: string[]
  introSource: string
  releases: Release[]
  installCommands: InstallCommand[]
  installNote: string
  rankChanges: Partial<Record<Period, RankMovement>>
  resourceKinds: ResourceKind[]
  resourceEvidence: Partial<Record<ResourceKind, string>>
  platformAssets: Partial<Record<Platform, number>>
  hasInstaller: boolean
  /** 搜索时从 GitHub 实时补充的仓库（不在每日快照里） */
  isLive?: boolean
}

export interface Category {
  id: string
  name: string
  icon: string
}

export interface ResourceKindMeta {
  id: ResourceKind
  name: string
  icon: string
  hint: string
}

export interface RankData {
  generatedAt: string
  snapshotDate: string
  stale: boolean
  stats: {
    totalRepos: number
    totalStars: number
    gainedToday: number
    withDownloads: number
    trendingCount: number
  }
  warnings: string[]
  rankComparisonDate: string | null
  categories: Category[]
  resourceKinds: ResourceKindMeta[]
  ranks: Record<Period, string[]>
  history: string[]
  repos: Repo[]
}

export interface LiveInfo {
  time: string
  count: number
  source: 'live' | 'cache'
}
