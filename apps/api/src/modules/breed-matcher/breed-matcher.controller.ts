// ============================================
// PataCerta — Breed Matcher Controller
// ============================================
//
// POST /api/breed-matcher/match
//
// Recebe respostas do quiz, corre o algoritmo de scoring sobre todas
// as raças (~104 hoje), devolve top 5 com score 0-100 e highlights
// legíveis. Stateless — não persiste respostas.
//
// Slots patrocinados: para cada raça do top 5, vamos buscar até 3
// `SponsoredBreedSlot` com `status='ACTIVE'` dentro da janela
// [startsAt, endsAt] e cujo criador esteja `VERIFIED`. Se houver
// mais que 3, embaralhamos para rotação justa entre campanhas. As
// impressões são incrementadas best-effort (não-transaccional).

import { prisma } from '../../lib/prisma.js'
import { asyncHandler } from '../../lib/helpers.js'
import { cacheGetOrSet } from '../../lib/cache.js'
import { logger } from '../../lib/logger.js'
import type { BreedMatchInput, BreedMatchResult, SponsoredBreederMini } from '@patacerta/shared'
import { scoreBreed, penaltyToScore, type BreedForMatch } from './scoring.js'

const MAX_SPONSORED_PER_BREED = 3
// Versão da chave: SUBIR SEMPRE que o catálogo mudar de slugs/conteúdo
// (foi v1 -> v2 no rename `galgo-portugues` -> `podengo-portugues`, REL-05).
// Sem o bump, uma entrada em cache com a raça antiga continua a ser servida
// até 1 h depois do deploy e o matcher recomenda um link morto.
export const BREEDS_CACHE_KEY = 'breed-matcher:breeds:v2'
const BREEDS_TTL_MS = 3600_000 // 1h — racas mudam raramente

// Apenas os campos que o algoritmo de scoring + a resposta JSON usam.
// Evita carregar descricoes longas, traducoes, etc. em cada submissao do quiz.
const BREED_MATCH_SELECT = {
  id: true,
  nameSlug: true,
  namePt: true,
  fciGroup: true,
  origin: true,
  summaryPt: true,
  size: true,
  weightMinKg: true,
  weightMaxKg: true,
  lifespanMinYrs: true,
  lifespanMaxYrs: true,
  energyLevel: true,
  exerciseDailyMin: true,
  trainability: true,
  groomingLevel: true,
  shedding: true,
  hypoallergenic: true,
  apartmentFriendly: true,
  noviceFriendly: true,
  toleratesAlone: true,
  goodWithKids: true,
  goodWithDogs: true,
  goodWithStrangers: true,
  barkLevel: true,
  coldTolerance: true,
  heatTolerance: true,
  imageUrl: true,
} as const

type CachedBreed = Awaited<ReturnType<typeof loadBreedsForMatching>>[number]

/**
 * Fisher-Yates shuffle (in-place). Substitui o idiom `sort(() =>
 * Math.random() - 0.5)`, que produz distribuicoes enviesadas (a
 * comparator nao-transitiva engana o algoritmo de sort do V8) e
 * portanto nao garante rotacao justa entre slots patrocinados — algo
 * que prometemos aos pagadores. Math.random nao e' cripto-seguro mas
 * e' suficiente para rotacao de campanhas (nao protege segredos).
 */
function shuffle<T>(arr: T[]): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

async function loadBreedsForMatching() {
  const rows = await prisma.breed.findMany({ select: BREED_MATCH_SELECT })
  // Decimal -> number para serializacao JSON estavel via cache.
  return rows.map((b) => ({
    ...b,
    weightMinKg: Number(b.weightMinKg),
    weightMaxKg: Number(b.weightMaxKg),
  }))
}

/**
 * Vai buscar até `MAX_SPONSORED_PER_BREED` criadores patrocinados por
 * cada `breedId` recebido. Devolve um Map para JOIN no chamador.
 * Best-effort: erros aqui não devem falhar o `/match` — apanhamos e
 * devolvemos Map vazio.
 */
async function fetchSponsoredByBreed(
  breedIds: number[],
): Promise<Map<number, SponsoredBreederMini[]>> {
  const result = new Map<number, SponsoredBreederMini[]>()
  if (breedIds.length === 0) return result

  try {
    const now = new Date()
    const slots = await prisma.sponsoredBreedSlot.findMany({
      where: {
        breedId: { in: breedIds },
        status: 'ACTIVE',
        startsAt: { lte: now },
        endsAt: { gte: now },
        breeder: { status: 'VERIFIED' },
      },
      include: {
        breeder: {
          select: {
            id: true,
            slug: true,
            businessName: true,
            avgRating: true,
            reviewCount: true,
            district: { select: { id: true, namePt: true } },
            municipality: { select: { id: true, namePt: true } },
            photos: {
              select: { url: true, sortOrder: true },
              orderBy: { sortOrder: 'asc' },
              take: 1,
            },
          },
        },
      },
    })

    // Agrupa por breedId
    const grouped = new Map<number, typeof slots>()
    for (const s of slots) {
      const list = grouped.get(s.breedId) ?? []
      list.push(s)
      grouped.set(s.breedId, list)
    }

    // Embaralha + corta + mapeia
    for (const [breedId, list] of grouped) {
      const shuffled = shuffle(list).slice(0, MAX_SPONSORED_PER_BREED)
      const mini: SponsoredBreederMini[] = shuffled.map((s) => {
        // avgRating e reviewCount já estão desnormalizados em Breeder
        // (mantidos por triggers/jobs em review create/update). Evita
        // carregar todas as reviews publicadas só para recalcular aqui.
        const avg = s.breeder.avgRating
        const avgRating = avg != null ? Math.round(Number(avg) * 10) / 10 : null
        return {
          slotId: s.id,
          breederId: s.breeder.id,
          breederSlug: s.breeder.slug,
          businessName: s.breeder.businessName,
          district: s.breeder.district,
          municipality: s.breeder.municipality,
          avgRating,
          reviewCount: s.breeder.reviewCount,
          coverPhotoUrl: s.breeder.photos[0]?.url ?? null,
        }
      })
      result.set(breedId, mini)

      // Impression tracking — best-effort, não bloqueia resposta.
      // Incrementa só os slots realmente devolvidos (após shuffle/slice).
      const shownIds = shuffled.map((s) => s.id)
      if (shownIds.length > 0) {
        prisma.sponsoredBreedSlot
          .updateMany({
            where: { id: { in: shownIds } },
            data: { impressionCount: { increment: 1 } },
          })
          .catch((err) => {
            logger.warn({ err }, '[breed-matcher] impression increment failed')
          })
      }
    }
  } catch (err) {
    logger.error({ err }, '[breed-matcher] fetchSponsoredByBreed failed')
  }

  return result
}

export const matchBreeds = asyncHandler(async (req, res) => {
  const input = req.body as BreedMatchInput
  // `?lang=en` devolve os highlights em inglês; default PT.
  const lang: 'pt' | 'en' = req.query.lang === 'en' ? 'en' : 'pt'

  const breeds = await cacheGetOrSet<CachedBreed[]>(
    BREEDS_CACHE_KEY,
    BREEDS_TTL_MS,
    loadBreedsForMatching,
  )

  if (breeds.length === 0) {
    res.json({ results: [], input })
    return
  }

  // Corre scoring em todas
  const scored = breeds.map((breed) => {
    const breedForMatch: BreedForMatch = {
      id: breed.id,
      size: breed.size,
      energyLevel: breed.energyLevel,
      exerciseDailyMin: breed.exerciseDailyMin,
      trainability: breed.trainability,
      groomingLevel: breed.groomingLevel,
      shedding: breed.shedding,
      hypoallergenic: breed.hypoallergenic,
      apartmentFriendly: breed.apartmentFriendly,
      noviceFriendly: breed.noviceFriendly,
      toleratesAlone: breed.toleratesAlone,
      goodWithKids: breed.goodWithKids,
      goodWithDogs: breed.goodWithDogs,
      goodWithStrangers: breed.goodWithStrangers,
      barkLevel: breed.barkLevel,
      coldTolerance: breed.coldTolerance,
      heatTolerance: breed.heatTolerance,
    }
    const outcome = scoreBreed(breedForMatch, input, lang)
    return { breed, ...outcome }
  })

  const worstPenalty = Math.max(...scored.map((s) => s.penalty))

  // Top 5 por menor penalidade
  const top = scored.sort((a, b) => a.penalty - b.penalty).slice(0, 5)

  const sponsoredByBreed = await fetchSponsoredByBreed(top.map((s) => s.breed.id))

  const results: BreedMatchResult[] = top.map((s) => {
    // Mostra até 3 highlights — prefere positivos, completa com negativos.
    // Se ambos os arrays estiverem vazios (raca neutra em relacao as
    // respostas), fabricamos uma descricao geral a partir dos atributos
    // da raca — evita um card sem qualquer justificacao visivel ao lado
    // do score, que confunde o utilizador.
    let highlights = [...s.positives.slice(0, 2), ...s.negatives.slice(0, 1)].slice(0, 3)
    if (highlights.length === 0) {
      const fb: string[] = []
      if (lang === 'en') {
        const energyTxt =
          s.breed.energyLevel >= 4
            ? 'a very high energy level'
            : s.breed.energyLevel <= 2
              ? 'a calm temperament'
              : 'a balanced energy level'
        const sizeTxt =
          s.breed.size === 'small'
            ? 'small'
            : s.breed.size === 'large' || s.breed.size === 'giant'
              ? 'large'
              : 'medium-sized'
        fb.push(`A ${sizeTxt} breed with ${energyTxt}.`)
        if (s.breed.apartmentFriendly) fb.push('Adapts well to flat living.')
        if (s.breed.noviceFriendly) fb.push('A good option for first-time dog owners.')
        if (s.breed.hypoallergenic) fb.push('Considered hypoallergenic.')
      } else {
        const energyTxt =
          s.breed.energyLevel >= 4
            ? 'muito enérgica'
            : s.breed.energyLevel <= 2
              ? 'tranquila'
              : 'de energia equilibrada'
        const sizeTxt =
          s.breed.size === 'small'
            ? 'pequena'
            : s.breed.size === 'large' || s.breed.size === 'giant'
              ? 'de grande porte'
              : 'de porte médio'
        fb.push(`Raça ${sizeTxt} e ${energyTxt}.`)
        if (s.breed.apartmentFriendly) fb.push('Adapta-se bem a viver em apartamento.')
        if (s.breed.noviceFriendly) fb.push('Boa opção para quem nunca teve cão.')
        if (s.breed.hypoallergenic) fb.push('Considerada hipoalergénica.')
      }
      highlights = fb.slice(0, 3)
    }
    return {
      breed: {
        id: s.breed.id,
        nameSlug: s.breed.nameSlug,
        namePt: s.breed.namePt,
        fciGroup: s.breed.fciGroup,
        origin: s.breed.origin,
        summaryPt: s.breed.summaryPt,
        size: s.breed.size,
        weightMinKg: Number(s.breed.weightMinKg),
        weightMaxKg: Number(s.breed.weightMaxKg),
        lifespanMinYrs: s.breed.lifespanMinYrs,
        lifespanMaxYrs: s.breed.lifespanMaxYrs,
        energyLevel: s.breed.energyLevel,
        exerciseDailyMin: s.breed.exerciseDailyMin,
        trainability: s.breed.trainability,
        groomingLevel: s.breed.groomingLevel,
        apartmentFriendly: s.breed.apartmentFriendly,
        noviceFriendly: s.breed.noviceFriendly,
        hypoallergenic: s.breed.hypoallergenic,
        imageUrl: s.breed.imageUrl,
      },
      score: penaltyToScore(s.penalty, worstPenalty),
      highlights,
      sponsoredBreeders: sponsoredByBreed.get(s.breed.id) ?? [],
    }
  })

  res.json({ results, input })
})
