// @vitest-environment jsdom
/**
 * Modais de avaliação (denúncia e resposta) em EN — a cópia dos diálogos
 * segue o locale do URL, sem português de UI.
 *
 * Renderiza os componentes reais dentro de `LocaleProvider` + `MemoryRouter`
 * em `/en/...` (o locale vem do path). O `Modal` usa portal para o
 * `document.body`, por isso os asserts lêem `document.body.textContent`.
 */
import { act } from 'react-dom/test-utils'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../i18n/LocaleContext'
import { FlagReviewModal } from './FlagReviewModal'
import { ReplyReviewModal } from './ReplyReviewModal'

// O barrel `../ui` re-exporta `DocumentViewer` (react-pdf/pdfjs), que rebenta
// em jsdom por falta de DOMMatrix — substituímos por um stub.
vi.mock('../ui/DocumentViewer', () => ({ DocumentViewer: () => null }))

function renderAt(path: string, node: React.ReactNode) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <LocaleProvider>{node}</LocaleProvider>
    </MemoryRouter>
  )
}

describe('modais de avaliação em EN', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('FlagReviewModal em /en mostra "Report review", razões e botões em inglês', async () => {
    await act(async () => {
      root.render(
        renderAt('/en/search', <FlagReviewModal isOpen onClose={() => {}} onSubmit={() => {}} />),
      )
    })
    const text = document.body.textContent ?? ''
    expect(text).toContain('Report review')
    expect(text).toContain('Reason *')
    expect(text).toContain('Select a reason...')
    expect(text).toContain('Spam or advertising')
    expect(text).toContain('Cancel')
    expect(text).toContain('Report')
    // Nada do PT hardcoded que existia antes.
    expect(text).not.toContain('Denunciar avaliação')
    expect(text).not.toContain('Seleccionar motivo')
    expect(text).not.toContain('Spam ou publicidade')
    expect(text).not.toContain('Cancelar')
  })

  it('FlagReviewModal em / mostra a versão PT intacta', async () => {
    await act(async () => {
      root.render(
        renderAt('/pesquisar', <FlagReviewModal isOpen onClose={() => {}} onSubmit={() => {}} />),
      )
    })
    const text = document.body.textContent ?? ''
    expect(text).toContain('Denunciar avaliação')
    expect(text).toContain('Selecionar motivo...')
    expect(text).toContain('Spam ou publicidade')
    expect(text).toContain('Cancelar')
  })

  it('ReplyReviewModal em /en mostra "Reply to review" e "Publish reply"', async () => {
    await act(async () => {
      root.render(
        renderAt(
          '/en/breeder/canil-de-aveiro',
          <ReplyReviewModal isOpen onClose={() => {}} onSubmit={() => {}} />,
        ),
      )
    })
    const text = document.body.textContent ?? ''
    expect(text).toContain('Reply to review')
    expect(text).toContain('Your reply *')
    expect(text).toContain('Publish reply')
    expect(text).toContain('Cancel')
    expect(text).not.toContain('Responder avaliação')
    expect(text).not.toContain('Publicar resposta')
    expect(text).not.toContain('Cancelar')
  })

  it('ReplyReviewModal com initialValue usa "Edit reply" em EN', async () => {
    await act(async () => {
      root.render(
        renderAt(
          '/en/services/passeio',
          <ReplyReviewModal
            isOpen
            onClose={() => {}}
            onSubmit={() => {}}
            initialValue="Obrigado pela avaliação."
          />,
        ),
      )
    })
    const text = document.body.textContent ?? ''
    expect(text).toContain('Edit reply')
    expect(text).toContain('Save')
    expect(text).not.toContain('Guardar')
  })
})
