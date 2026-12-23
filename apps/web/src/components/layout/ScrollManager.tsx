import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * Gestor de scroll entre rotas SPA (PATA-SCROLL-1).
 *
 * React Router (`BrowserRouter`) não repõe o scroll em mudanças de rota: quem
 * clica num link do footer a partir do fundo de uma página ficava com o mesmo
 * `scrollY` na rota nova (a página nova abria já no fundo). Este componente
 * monta-se UMA vez no `MainLayout` (layout persistente) e observa `pathname`.
 *
 * Regras:
 *  - Mudança de `pathname` com navegação `PUSH`/`REPLACE` → topo (instantâneo).
 *  - `location.hash` presente → rola para o elemento; rotas lazy podem montá-lo
 *    depois, por isso tenta via rAF até ~1s e cai para o topo se não aparecer.
 *  - `POP` (back/forward) → não força nada (o browser restaura o histórico).
 *  - Mudança só de `search` (`?tab=`, filtros de `/pesquisar`) → não faz scroll.
 *  - Primeiro render (carga directa) → não interfere com âncoras nativas.
 */

const HASH_RETRY_TIMEOUT_MS = 1000

function scrollToHash(hash: string): () => void {
  let id: string
  try {
    id = decodeURIComponent(hash.slice(1))
  } catch {
    window.scrollTo(0, 0)
    return () => {}
  }

  const startedAt = performance.now()
  let rafId = 0
  let cancelled = false

  const tick = () => {
    if (cancelled) return
    const el = document.getElementById(id)
    if (el) {
      el.scrollIntoView({ block: 'start' })
      return
    }
    if (performance.now() - startedAt >= HASH_RETRY_TIMEOUT_MS) {
      window.scrollTo(0, 0)
      return
    }
    rafId = window.requestAnimationFrame(tick)
  }

  tick()

  return () => {
    cancelled = true
    if (rafId) window.cancelAnimationFrame(rafId)
  }
}

export function ScrollManager() {
  const { pathname, hash, search } = useLocation()
  const navigationType = useNavigationType()
  const previous = useRef<{ pathname: string; hash: string; search: string } | null>(null)

  useEffect(() => {
    const prev = previous.current
    previous.current = { pathname, hash, search }

    // Carga directa: deixa o browser tratar de âncoras/hash nativos.
    if (!prev) return

    const pathnameChanged = prev.pathname !== pathname
    const hashChanged = prev.hash !== hash

    // Só mudou a query string (?tab=, filtros de pesquisa): manter o scroll.
    if (!pathnameChanged && !hashChanged) return

    // Back/forward: o browser restaura a posição do histórico.
    if (navigationType === 'POP') return

    if (hash) {
      return scrollToHash(hash)
    }

    if (pathnameChanged) {
      window.scrollTo(0, 0)
    }
  }, [pathname, hash, search, navigationType])

  return null
}
