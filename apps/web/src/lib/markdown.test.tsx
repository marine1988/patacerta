import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { renderMarkdown, sanitizeHref } from './markdown'

function render(markdown: string): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <div>{renderMarkdown(markdown)}</div>
    </MemoryRouter>,
  )
}

describe('renderMarkdown', () => {
  it('renderiza h2/h3, parágrafos, negrito, itálico e código inline', () => {
    const html = render(
      [
        '## Título grande',
        '',
        '### Subtítulo',
        '',
        'Um **negrito**, um *itálico* e `código`.',
      ].join('\n'),
    )

    expect(html).toContain('<h2')
    expect(html).toContain('Título grande')
    expect(html).toContain('<h3')
    expect(html).toContain('Subtítulo')
    expect(html).toContain('<strong')
    expect(html).toContain('negrito')
    expect(html).toContain('<em')
    expect(html).toContain('itálico')
    expect(html).toContain('<code')
    expect(html).toContain('código')
    expect(html).toContain('<p')
  })

  it('nunca produz um h1 (o h1 é o título da página)', () => {
    const html = render('# Título nível um\n\n## Nível dois')
    expect(html).not.toContain('<h1')
    expect(html.match(/<h2/g)?.length).toBe(2)
  })

  it('renderiza listas não-ordenadas e ordenadas', () => {
    const html = render(['- primeiro', '- segundo', '', '1. um', '2. dois'].join('\n'))
    expect(html).toContain('<ul')
    expect(html.match(/<li/g)?.length).toBe(4)
    expect(html).toContain('<ol')
    expect(html).toContain('primeiro')
    expect(html).toContain('dois')
  })

  it('renderiza citações, separadores e blocos de código', () => {
    const html = render(['> Uma citação', '', '---', '', '```ts', 'const x = 1', '```'].join('\n'))
    expect(html).toContain('<blockquote')
    expect(html).toContain('Uma citação')
    expect(html).toContain('<hr')
    expect(html).toContain('<pre')
    expect(html).toContain('const x = 1')
  })

  it('corpo usa `text-ink` (flip no dark mode) — nunca variantes com opacidade', () => {
    const html = render('Um parágrafo normal.\n\n- item de lista')
    // `globals.css` só sobrepõe `.dark .text-ink`; `text-ink/85` escaparia à
    // regra e ficaria escuro sobre escuro (regressão apanhada em stage).
    expect(html).toContain('text-ink')
    expect(html).not.toContain('text-ink/')
  })

  it('links externos abrem com rel="noopener noreferrer"', () => {
    const html = render('Ver [o site](https://example.com/pagina).')
    expect(html).toContain('href="https://example.com/pagina"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('links internos usam o router (sem target nem rel)', () => {
    const html = render('Vai a [pesquisar](/pesquisar).')
    expect(html).toContain('href="/pesquisar"')
    expect(html).not.toContain('target="_blank"')
    expect(html).not.toContain('rel="noopener noreferrer"')
  })

  it('rejeita esquemas perigosos (javascript:, data:) e mantém o texto', () => {
    const html = render(
      '[clica](javascript:alert(1)) e [imagem](data:text/html;base64,PHNjcmlwdD4=)',
    )
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('data:text/html')
    expect(html).not.toContain('<a ')
    expect(html).toContain('clica')
    expect(html).toContain('imagem')
  })

  it('NUNCA executa HTML cru — script/iframe/onerror saem como texto', () => {
    const hostile = [
      '<script>alert("xss")</script>',
      '',
      '<img src=x onerror="alert(1)">',
      '',
      '<iframe src="https://evil.example"></iframe>',
      '',
      '**<b>negrito</b>**',
    ].join('\n')
    const html = render(hostile)

    expect(html).not.toContain('<script')
    expect(html).not.toContain('<iframe')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<b>')
    expect(html).not.toContain('onerror="alert(1)"')
    // O texto cruel fica visível e escapado.
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;')
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;')
  })
})

describe('sanitizeHref', () => {
  it('aceita http(s), mailto, tel, paths internos e âncoras', () => {
    expect(sanitizeHref('https://patacerta.pt/blog')).toBe('https://patacerta.pt/blog')
    expect(sanitizeHref('http://example.com')).toBe('http://example.com')
    expect(sanitizeHref('mailto:info@patacerta.pt')).toBe('mailto:info@patacerta.pt')
    expect(sanitizeHref('tel:+351900000000')).toBe('tel:+351900000000')
    expect(sanitizeHref('/pesquisar')).toBe('/pesquisar')
    expect(sanitizeHref('#seccao')).toBe('#seccao')
  })

  it('rejeita javascript:, data:, vbscript:, file: e vazio', () => {
    expect(sanitizeHref('javascript:alert(1)')).toBeNull()
    expect(sanitizeHref('JAVASCRIPT:alert(1)')).toBeNull()
    expect(sanitizeHref('data:text/html,<script>')).toBeNull()
    expect(sanitizeHref('vbscript:msgbox(1)')).toBeNull()
    expect(sanitizeHref('file:///etc/passwd')).toBeNull()
    expect(sanitizeHref('')).toBeNull()
    expect(sanitizeHref('   ')).toBeNull()
  })
})
