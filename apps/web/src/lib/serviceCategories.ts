/**
 * Categorias de serviços ACTUAIS da PataCerta (espelho do seed da API:
 * `apps/api/prisma/seed.ts` → `ServiceCategory`). Fonte única para o
 * `llms-full.txt`/`llms.txt` (plugin de build) e para páginas que precisem
 * de descrever o catálogo sem ir à base de dados.
 *
 * Se o seed mudar (categoria nova/renomeada), actualizar aqui: os testes do
 * gerador (`src/lib/llmsFull.test.ts`) verificam que as 6 categorias activas
 * aparecem nos dois idiomas.
 */

export interface ServiceCategoryInfo {
  /** Slug estável usado nas URLs (`/servicos/<slug>/<distrito>`). */
  slug: string
  namePt: string
  nameEn: string
  descriptionPt: string
  descriptionEn: string
}

export const SERVICE_CATEGORIES: ServiceCategoryInfo[] = [
  {
    slug: 'passeio',
    namePt: 'Passeio de Cães',
    nameEn: 'Dog Walking',
    descriptionPt:
      'Passeios individuais ou em grupo, com duração e frequência definidas pelo tutor; o passeador vai buscar o cão a casa e devolve-o após o passeio.',
    descriptionEn:
      'Individual or group walks with duration and frequency set by the owner; the walker picks the dog up and brings it home after the walk.',
  },
  {
    slug: 'pet-sitting',
    namePt: 'Pet Sitting',
    nameEn: 'Pet Sitting',
    descriptionPt:
      'Cuidados ao cão na casa do tutor ou na casa do prestador, com alimentação, companhia e rotina diária durante ausências curtas ou férias.',
    descriptionEn:
      'Care for the dog in the owner’s home or the sitter’s home, including feeding, company and daily routine during short absences or holidays.',
  },
  {
    slug: 'treino',
    namePt: 'Treino / Comportamento',
    nameEn: 'Training / Behaviour',
    descriptionPt:
      'Sessões de treino e educação canina com reforço positivo: obediência básica, socialização, passeio sem puxar a trela e correcção de comportamentos.',
    descriptionEn:
      'Dog training and education sessions using positive reinforcement: basic obedience, socialisation, loose-lead walking and behaviour correction.',
  },
  {
    slug: 'tosquia',
    namePt: 'Tosquia / Grooming',
    nameEn: 'Grooming',
    descriptionPt:
      'Banho, tosquia, corte de unhas e higiene geral, ao domicílio ou em salão, adaptada ao tipo de pelagem e à frequência recomendada para a raça.',
    descriptionEn:
      'Bathing, clipping, nail trimming and general hygiene, at home or in a salon, adapted to coat type and the breed’s recommended frequency.',
  },
  {
    slug: 'pet-hotel',
    namePt: 'Pet Hotel / Alojamento',
    nameEn: 'Pet Hotel / Boarding',
    descriptionPt:
      'Alojamento para cães durante férias ou deslocações do tutor, com espaço próprio, horário de passeios e supervisão próxima.',
    descriptionEn:
      'Dog boarding during the owner’s holidays or trips, with dedicated space, walk schedules and close supervision.',
  },
  {
    slug: 'visitas-diarias',
    namePt: 'Visitas Diárias',
    nameEn: 'Daily Visits',
    descriptionPt:
      'Visitas a casa do tutor uma ou mais vezes por dia para alimentar, brincar e dar um breve passeio — alternativa para cães que ficam melhor no seu ambiente.',
    descriptionEn:
      'One or more daily visits to the owner’s home to feed, play and take a short walk — an alternative for dogs that do better in their own environment.',
  },
]
