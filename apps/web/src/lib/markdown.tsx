import { Fragment, type ReactNode } from 'react'
import { Link } from '../i18n/LocalizedLink'

/**
 * Renderer Markdown mínimo e seguro para os artigos do blog.
 *
 * Porque não `marked` + DOMPurify: o contrato editorial (ver `docs/BLOG.md`)
 * só precisa de um subconjunto pequeno, e um renderer que constrói
 * elementos React — sem `innerHTML` nem `dangerouslySetInnerHTML` em sítio
 * nenhum — torna HTML cru impossível de executar por construção: `<script>`,
 * `<iframe onload=…>` e companhia saem como TEXTO literal.
 *
 * Suporta: h1–h6 (h1/# → h2: o h1 é sempre o título da página), parágrafos,
 * negrito (`**`/`__`), itálico (`*`/`_`), código inline e blocos cercados
 * (```), listas não-ordenadas e ordenadas, citações (`>`), linhas `---` e
 * links `[texto](url)`. Links externos abrem em `_blank` com
 * `rel="noopener noreferrer"`; links internos (`/…`) usam o `Link` do router.
 * Esquemas perigosos (`javascript:`, `data:`, …) são rejeitados e o texto do
 * link fica simples.
 */

export const MARKDOWN_LINK_CLASS =
  'text-caramel-500 underline decoration-caramel-500/40 underline-offset-4 transition-colors hover:underline hover:decoration-caramel-500'

const H2_CLASS = 'mt-10 mb-4 font-serif text-2xl leading-snug text-ink first:mt-0'
const H3_CLASS = 'mt-8 mb-3 font-serif text-xl leading-snug text-ink'
// `text-ink` (sem modificador de opacidade): o `globals.css` sobrepõe
// `.dark .text-ink` para a cor clara — `text-ink/85` não é apanhado por essa
// regra e ficaria escuro sobre escuro no dark mode.
const P_CLASS = 'my-4 leading-[1.75] text-ink'
const UL_CLASS = 'my-4 list-disc space-y-2 pl-6 marker:text-caramel-500'
const OL_CLASS = 'my-4 list-decimal space-y-2 pl-6 marker:text-caramel-500'
const LI_CLASS = 'leading-[1.7] text-ink'
const BLOCKQUOTE_CLASS =
  'my-6 border-l-2 border-caramel-500/60 bg-caramel-50/60 px-5 py-3 font-serif text-lg italic leading-relaxed text-ink dark:bg-caramel-900/20'
const CODE_INLINE_CLASS = 'rounded-sm bg-surface-alt px-1.5 py-0.5 font-mono text-[0.9em] text-ink'
const PRE_CLASS =
  'my-6 overflow-x-auto border border-line bg-surface-alt p-4 font-mono text-sm leading-relaxed text-ink'
const HR_CLASS = 'my-8 border-0 border-t border-line'

/** Só permite URLs seguras; devolve `null` para esquemas perigosos. */
export function sanitizeHref(raw: string): string | null {
  const href = raw.trim()
  if (!href) return null
  if (/^(https?:|mailto:|tel:)/i.test(href)) return href
  if (href.startsWith('/') || href.startsWith('#')) return href
  return null
}

function renderLink(key: string, href: string, label: ReactNode): ReactNode {
  const safe = sanitizeHref(href)
  if (!safe) return <Fragment key={key}>{label}</Fragment>
  if (safe.startsWith('/')) {
    return (
      <Link key={key} to={safe} className={MARKDOWN_LINK_CLASS}>
        {label}
      </Link>
    )
  }
  const isExternal = /^https?:\/\//i.test(safe)
  return (
    <a
      key={key}
      href={safe}
      className={MARKDOWN_LINK_CLASS}
      {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {label}
    </a>
  )
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let buffer = ''
  let i = 0
  let key = 0

  const flush = () => {
    if (buffer) {
      nodes.push(buffer)
      buffer = ''
    }
  }

  while (i < text.length) {
    const pair = text.slice(i, i + 2)
    if (pair === '**' || pair === '__') {
      const end = text.indexOf(pair, i + 2)
      if (end > i + 2) {
        flush()
        const inner = text.slice(i + 2, end)
        nodes.push(
          <strong key={`${keyPrefix}-${key++}`} className="font-semibold text-ink">
            {renderInline(inner, `${keyPrefix}-b${key}`)}
          </strong>,
        )
        i = end + 2
        continue
      }
    }

    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1)
      if (end > i) {
        flush()
        nodes.push(
          <code key={`${keyPrefix}-${key++}`} className={CODE_INLINE_CLASS}>
            {text.slice(i + 1, end)}
          </code>,
        )
        i = end + 1
        continue
      }
    }

    const char = text[i]!
    if (char === '*' || char === '_') {
      const end = text.indexOf(char, i + 1)
      if (end > i + 1) {
        flush()
        const inner = text.slice(i + 1, end)
        nodes.push(
          <em key={`${keyPrefix}-${key++}`} className="italic">
            {renderInline(inner, `${keyPrefix}-i${key}`)}
          </em>,
        )
        i = end + 1
        continue
      }
    }

    if (char === '[') {
      const closeBracket = text.indexOf(']', i + 1)
      if (closeBracket > i && text[closeBracket + 1] === '(') {
        const closeParen = text.indexOf(')', closeBracket + 2)
        if (closeParen > closeBracket) {
          const label = text.slice(i + 1, closeBracket)
          const href = text.slice(closeBracket + 2, closeParen)
          flush()
          nodes.push(
            renderLink(`${keyPrefix}-${key++}`, href, renderInline(label, `${keyPrefix}-a${key}`)),
          )
          i = closeParen + 1
          continue
        }
      }
    }

    buffer += char
    i++
  }

  flush()
  return nodes
}

const BLOCK_START_RE = /^(#{1,6}\s|```|>|[-*+]\s|\d+[.)]\s)/
const HR_RE = /^(-{3,}|\*{3,}|_{3,})$/

/** Converte Markdown em nós React (seguro por construção — sem HTML cru). */
export function renderMarkdown(markdown: string): ReactNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let key = 0

  while (i < lines.length) {
    const trimmed = lines[i]!.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Bloco de código cercado ```
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        codeLines.push(lines[i]!)
        i++
      }
      if (i < lines.length) i++
      blocks.push(
        <pre key={key++} className={PRE_CLASS}>
          <code>{codeLines.join('\n')}</code>
        </pre>,
      )
      continue
    }

    // Separador ---
    if (HR_RE.test(trimmed)) {
      blocks.push(<hr key={key++} className={HR_CLASS} />)
      i++
      continue
    }

    // Heading — `#` e `##` viram h2 (o h1 é o título da página).
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (heading) {
      const level = heading[1]!.length
      const content = renderInline(heading[2]!.trim(), `h${key}`)
      if (level >= 3) {
        blocks.push(
          <h3 key={key++} className={H3_CLASS}>
            {content}
          </h3>,
        )
      } else {
        blocks.push(
          <h2 key={key++} className={H2_CLASS}>
            {content}
          </h2>,
        )
      }
      i++
      continue
    }

    // Citação >
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i]!.trim().startsWith('>')) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push(
        <blockquote key={key++} className={BLOCKQUOTE_CLASS}>
          {renderMarkdown(quoteLines.join('\n'))}
        </blockquote>,
      )
      continue
    }

    // Lista não-ordenada
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]!)) {
        items.push(lines[i]!.trim().replace(/^[-*+]\s+/, ''))
        i++
      }
      blocks.push(
        <ul key={key++} className={UL_CLASS}>
          {items.map((item, idx) => (
            <li key={idx} className={LI_CLASS}>
              {renderInline(item, `ul${key}-${idx}`)}
            </li>
          ))}
        </ul>,
      )
      continue
    }

    // Lista ordenada
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i]!)) {
        items.push(lines[i]!.trim().replace(/^\d+[.)]\s+/, ''))
        i++
      }
      blocks.push(
        <ol key={key++} className={OL_CLASS}>
          {items.map((item, idx) => (
            <li key={idx} className={LI_CLASS}>
              {renderInline(item, `ol${key}-${idx}`)}
            </li>
          ))}
        </ol>,
      )
      continue
    }

    // Parágrafo — acumula linhas até linha vazia ou início de outro bloco.
    const paragraphLines: string[] = []
    while (i < lines.length) {
      const lineTrimmed = lines[i]!.trim()
      if (!lineTrimmed) break
      if (BLOCK_START_RE.test(lineTrimmed) || HR_RE.test(lineTrimmed)) break
      paragraphLines.push(lineTrimmed)
      i++
    }
    blocks.push(
      <p key={key++} className={P_CLASS}>
        {renderInline(paragraphLines.join(' '), `p${key}`)}
      </p>,
    )
  }

  return blocks
}
