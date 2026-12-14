import { Spinner } from '../ui/Spinner'

/**
 * Fallback de carregamento de uma rota lazy.
 *
 * Vive DENTRO do `<main>` do `MainLayout` (PATA-UX-1): a boundary de Suspense
 * fica só à volta do `<Outlet />`, por isso Navbar, Footer e ConsentBanner não
 * desmontam quando o chunk de uma página ainda está a ser descarregado.
 */
export function PageFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner size="lg" />
    </div>
  )
}
