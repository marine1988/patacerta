import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { Navbar } from './Navbar'
import { Footer } from './Footer'
import { ConsentBanner } from '../consent/ConsentBanner'
import { PageFallback } from '../shared/PageFallback'
import { ScrollManager } from './ScrollManager'

export function MainLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <ScrollManager />
      <Navbar />
      <main className="flex-1">
        {/* A boundary de Suspense embrulha SÓ o conteúdo da página (PATA-UX-1).
            Se estivesse em `App.tsx` à volta de `<Routes>`, o fallback substituía
            a árvore inteira e Navbar/Footer/ConsentBanner desmontavam e voltavam
            a montar a cada rota lazy — o site "piscava". */}
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
      <ConsentBanner />
    </div>
  )
}
