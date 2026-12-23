import { forwardRef } from 'react'
import { Link as RouterLink, type LinkProps } from 'react-router-dom'
import { useLocale } from './LocaleContext'

/**
 * `Link` do react-router que localiza automaticamente o destino para o locale
 * actual. Substitui o `Link` directo em todo o `src/` para garantir que nenhum
 * link interno perde o prefixo `/en`.
 */
export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link({ to, ...rest }, ref) {
  const { localizePath } = useLocale()
  const localized = typeof to === 'string' ? localizePath(to) : to
  return <RouterLink ref={ref} to={localized} {...rest} />
})
