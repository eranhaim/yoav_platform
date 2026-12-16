export type ArticleItem = {
  id: string
  slug: string
  title: string
  excerpt: string | null
  coverUrl: string | null
  publishedAt: string | null
  minutes: number
}
export type Article = ArticleItem & { body: string }

/** The body is plain text: blank lines split blocks, and a block that starts with "## " is a heading. */
export function blocksOf(body: string): { kind: 'h' | 'p'; text: string }[] {
  return body
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => (b.startsWith('## ') ? { kind: 'h' as const, text: b.slice(3).trim() } : { kind: 'p' as const, text: b }))
}
