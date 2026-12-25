import type { NextFunction, Request, Response } from 'express'

/**
 * `X-Robots-Tag: noindex` em todas as respostas da API (SEO-16).
 *
 * Decisão: middleware Express (e não `add_header` no nginx) porque:
 *  - a API responde por si em todas as rotas `/api/*` (incluindo 404/500 e
 *    webhooks), e também por acesso directo (`api.patacerta.pt` / porta 3001);
 *  - o nginx só vê `location /api/` como um proxy cego — um `add_header` lá
 *    ficaria dependente do proxy e não cobriria respostas de erro geradas
 *    pelo próprio Express antes do proxy (ex.: rate-limit 429, 503 de
 *    manutenção) nem endpoints fora do prefixo (`/sitemap.xml`, que é XML
 *    legítimo para crawlers e NÃO deve levar noindex).
 *
 * Não se usa `Disallow: /api/` no robots.txt: isso impediria o Googlebot de
 * fazer os fetch que o render precisa. `noindex` remove o URL do índice sem
 * bloquear o crawl.
 */
export function noindexHeader(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Robots-Tag', 'noindex')
  next()
}
