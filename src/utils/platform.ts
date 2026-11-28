import type { Asset, Platform } from '../types'

export const PLATFORM_META: Record<Platform, { label: string; short: string; icon: string }> = {
  windows: { label: 'Windows', short: 'Win', icon: '⊞' },
  macos: { label: 'macOS', short: 'Mac', icon: '◆' },
  linux: { label: 'Linux', short: 'Linux', icon: '◉' },
  android: { label: 'Android', short: '安卓', icon: '▣' },
  ios: { label: 'iOS', short: 'iOS', icon: '◇' },
  universal: { label: '通用压缩包', short: '通用', icon: '▤' },
  other: { label: '其他文件', short: '其他', icon: '·' },
}

/** 根据浏览器 UA 识别当前设备平台 */
export function detectPlatform(): Platform {
  const ua = navigator.userAgent.toLowerCase()
  if (/android/.test(ua)) return 'android'
  if (/iphone|ipad|ipod/.test(ua)) return 'ios'
  if (/windows|win32|win64/.test(ua)) return 'windows'
  if (/macintosh|mac os x/.test(ua)) return 'macos'
  if (/linux|x11/.test(ua)) return 'linux'
  return 'windows'
}

/** 为指定平台找出最合适的安装包；没有专属包时回退到通用压缩包 */
export function matchAssets(assets: Asset[], platform: Platform): { primary: Asset[]; fallback: Asset[] } {
  const primary = assets.filter((a) => a.platform === platform)
  const fallback = assets.filter((a) => a.platform === 'universal')
  return { primary, fallback: primary.length ? fallback : [] }
}

/** 下载按钮文案：避免把 tar.gz 也说成"安装包" */
export function assetKind(name: string): string {
  const n = name.toLowerCase()
  if (n.endsWith('.apk')) return 'APK'
  if (n.endsWith('.exe')) return 'EXE'
  if (n.endsWith('.msi')) return 'MSI'
  if (n.endsWith('.dmg')) return 'DMG'
  if (n.endsWith('.appimage')) return 'AppImage'
  if (n.endsWith('.deb')) return 'DEB'
  if (n.endsWith('.rpm')) return 'RPM'
  if (/\.tar\.gz$|\.tgz$/.test(n)) return 'tar.gz'
  if (n.endsWith('.zip')) return 'ZIP'
  return '文件'
}
