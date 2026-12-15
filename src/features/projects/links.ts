import type { ProjectLink } from '@/types'

/**
 * A pasted address → what kind of link it is and a readable title.
 * github.com/owner/repo → repo "owner/repo"; …/pull/12 → pr "owner/repo #12";
 * …/issues/7 → issue; …/commit/<sha> → commit "owner/repo @abc1234"; other pages → their host + path.
 * Returns null when it isn't a web address.
 */
export function parseLink(raw: string): Pick<ProjectLink, 'url' | 'title' | 'kind' | 'repo'> | null {
  let s = raw.trim()
  if (!s) return null
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    // "github.com/owner/repo" or "owner/repo"
    if (/^[\w.-]+\/[\w.-]+$/.test(s)) s = 'https://github.com/' + s
    else s = 'https://' + s
  }
  let u: URL
  try {
    u = new URL(s)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  if (!u.hostname.includes('.')) return null
  const url = u.toString().replace(/\/$/, '')
  if (u.hostname === 'github.com' || u.hostname === 'www.github.com') {
    const [owner, name, kind, ref] = u.pathname.split('/').filter(Boolean)
    if (owner && name) {
      const repo = `${owner}/${name.replace(/\.git$/, '')}`
      if (kind === 'pull' && ref) return { url, kind: 'pr', repo, title: `${repo} #${ref}` }
      if (kind === 'issues' && ref) return { url, kind: 'issue', repo, title: `${repo} #${ref}` }
      if (kind === 'commit' && ref) return { url, kind: 'commit', repo, title: `${repo} @${ref.slice(0, 7)}` }
      if (!kind) return { url: `https://github.com/${repo}`, kind: 'repo', repo, title: repo }
      return { url, kind: 'github', repo, title: `${repo} · ${kind}` }
    }
    return { url, kind: 'github', title: 'GitHub' + (owner ? ' · ' + owner : '') }
  }
  const path = u.pathname === '/' ? '' : decodeURIComponent(u.pathname).replace(/\/$/, '')
  return { url, kind: 'link', title: u.hostname.replace(/^www\./, '') + (path.length > 40 ? path.slice(0, 39) + '…' : path) }
}

export const LINK_ICON: Record<ProjectLink['kind'], string> = {
  repo: 'book',
  pr: 'merge',
  issue: 'adjust',
  commit: 'commit',
  github: 'code',
  link: 'link',
}
