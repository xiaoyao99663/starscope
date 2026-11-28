export const CATEGORY_COLORS: Record<string, string> = {
  ai: '#a78bfa',
  devtools: '#60a5fa',
  frontend: '#38bdf8',
  backend: '#34d399',
  mobile: '#fbbf24',
  productivity: '#fb7185',
  security: '#f472b6',
  media: '#c084fc',
  learning: '#94a3b8',
  other: '#64748b',
}

export const LANGUAGE_COLORS: Record<string, string> = {
  typescript: '#3178c6',
  javascript: '#f1e05a',
  python: '#3572a5',
  rust: '#dea584',
  go: '#00add8',
  java: '#b07219',
  kotlin: '#a97bff',
  swift: '#f05138',
  c: '#555555',
  'c++': '#f34b7d',
  csharp: '#178600',
  ruby: '#701516',
  php: '#4f5d95',
  shell: '#89e051',
  dart: '#00b4ab',
  vue: '#41b883',
  html: '#e34c26',
  css: '#563d7c',
  markdown: '#083fa1',
}

export function languageColor(language: string): string {
  return LANGUAGE_COLORS[language.toLowerCase()] || '#64748b'
}

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] || '#64748b'
}
