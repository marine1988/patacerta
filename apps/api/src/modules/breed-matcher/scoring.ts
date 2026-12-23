// ============================================
// PataCerta — Breed matcher scoring
// ============================================
//
// Algoritmo:
//   Para cada raça, soma de penalidades. Quanto menor a penalidade,
//   melhor o match. Convertemos no fim para uma percentagem 0-100
//   relativa à melhor possível (`bestPossible`).
//
// Os "highlights" são razões legíveis que justificam o match (ou
// desmatch). Mostramos as 2-3 mais relevantes na UI. Os textos existem
// em PT e EN (o controller pede o idioma via `?lang=en|pt`); o code de
// cada mensagem fica interno.
//
// Mantemos isto explícito e auditável — não há ML escondido.

import type { BreedMatchInput } from '@patacerta/shared'

export type ScoringLang = 'pt' | 'en'

// Subset dos campos do Breed que precisamos para scoring (evita
// acoplamento ao Prisma type aqui).
export interface BreedForMatch {
  id: number
  size: string
  energyLevel: number
  exerciseDailyMin: number
  trainability: number
  groomingLevel: number
  shedding: number
  hypoallergenic: boolean
  apartmentFriendly: boolean
  noviceFriendly: boolean
  toleratesAlone: number
  goodWithKids: number
  goodWithDogs: number
  goodWithStrangers: number
  barkLevel: string
  coldTolerance: number
  heatTolerance: number
}

// Cada penalidade é positiva: 0 = match perfeito, valores altos = pior.
// Os pesos são propositadamente "round numbers" para facilitar afinação
// editorial sem precisar de explicar matemática complexa.

interface ScoreOutcome {
  /** Penalidade total. 0 é o melhor possível. */
  penalty: number
  positives: string[]
  negatives: string[]
}

const SCORE_MESSAGES = {
  'apartment.smallTooBig': {
    pt: 'Pode não caber bem num apartamento pequeno.',
    en: 'May not fit well in a small flat.',
  },
  'apartment.fits': {
    pt: 'Adapta-se bem a apartamento.',
    en: 'Adapts well to flat living.',
  },
  'apartment.giantSpace': {
    pt: 'Raça gigante — pede espaço considerável.',
    en: 'Giant breed — needs considerable space.',
  },
  'rural.space': {
    pt: 'Aproveita bem espaço rural.',
    en: 'Thrives in rural space.',
  },
  'size.mismatch': {
    pt: 'Tamanho diferente do preferido.',
    en: 'Size differs from your preference.',
  },
  'energy.tooMuch': {
    pt: 'Necessita mais exercício do que o seu ritmo.',
    en: 'Needs more exercise than your routine allows.',
  },
  'energy.match': {
    pt: 'Nível de energia compatível com o seu ritmo.',
    en: 'Energy level matches your routine.',
  },
  'alone.suffers': {
    pt: 'Sofre se passar muito tempo sozinho.',
    en: 'Struggles when left alone for long periods.',
  },
  'alone.handles': {
    pt: 'Lida bem com longos períodos sozinho.',
    en: 'Copes well with long periods alone.',
  },
  'experience.notNovice': {
    pt: 'Raça pouco indicada para donos de primeira vez.',
    en: 'Not the best choice for first-time owners.',
  },
  'experience.novice': {
    pt: 'Indicada para donos de primeira vez.',
    en: 'Suitable for first-time owners.',
  },
  'kids.notBest': {
    pt: 'Não é a melhor escolha com crianças pequenas.',
    en: 'Not the best choice with young children.',
  },
  'kids.excellent': {
    pt: 'Excelente com crianças.',
    en: 'Excellent with children.',
  },
  'dogs.lowTolerance': {
    pt: 'Pouco tolerante a outros cães.',
    en: 'Not very tolerant of other dogs.',
  },
  'allergy.notHypo': {
    pt: 'Não é hipoalergénica — pode causar reacções.',
    en: 'Not hypoallergenic — may trigger reactions.',
  },
  'allergy.hypoGood': {
    pt: 'Pelagem hipoalergénica — boa para alérgicos.',
    en: 'Hypoallergenic coat — good for allergy sufferers.',
  },
  'allergy.heavyShed': {
    pt: 'Liberta muito pêlo — pode incomodar alérgicos.',
    en: 'Sheds heavily — may bother allergy sufferers.',
  },
  'allergy.hypo': {
    pt: 'Pelagem hipoalergénica.',
    en: 'Hypoallergenic coat.',
  },
  'grooming.highNeeds': {
    pt: 'Pelagem exige muitos cuidados.',
    en: 'Coat requires a lot of grooming.',
  },
  'grooming.rewards': {
    pt: 'Pelagem premia quem gosta de tratar do cão.',
    en: 'Coat rewards owners who enjoy grooming.',
  },
  'noise.vocal': {
    pt: 'Tende a vocalizar bastante.',
    en: 'Tends to vocalise a lot.',
  },
  'climate.heatSensitive': {
    pt: 'Sofre com calor — não ideal para clima quente.',
    en: 'Suffers in the heat — not ideal for a hot climate.',
  },
  'climate.coldSensitive': {
    pt: 'Pouca tolerância a frio.',
    en: 'Low tolerance to cold.',
  },
  'climate.heatTolerant': {
    pt: 'Resiste bem ao calor.',
    en: 'Copes well with heat.',
  },
  'climate.coldTolerant': {
    pt: 'Resiste bem ao frio.',
    en: 'Copes well with cold.',
  },
} as const satisfies Record<string, Record<ScoringLang, string>>

type ScoreMessageCode = keyof typeof SCORE_MESSAGES

export function scoreBreed(
  breed: BreedForMatch,
  input: BreedMatchInput,
  lang: ScoringLang = 'pt',
): ScoreOutcome {
  let penalty = 0
  const positives: string[] = []
  const negatives: string[] = []
  const msg = (code: ScoreMessageCode) => SCORE_MESSAGES[code][lang]

  // ─── Habitação x tamanho / apartmentFriendly ──────────────────────
  if (input.housing === 'apartment_small') {
    if (breed.size === 'giant' || breed.size === 'large') {
      penalty += 30
      negatives.push(msg('apartment.smallTooBig'))
    } else if (breed.apartmentFriendly) {
      penalty -= 5
      positives.push(msg('apartment.fits'))
    }
  } else if (input.housing === 'apartment_large' || input.housing === 'house_no_garden') {
    if (breed.size === 'giant') {
      penalty += 15
      negatives.push(msg('apartment.giantSpace'))
    }
  } else if (input.housing === 'rural') {
    if (breed.size === 'giant' || breed.size === 'large') {
      penalty -= 5
      positives.push(msg('rural.space'))
    }
  }

  // ─── Tamanho preferido ────────────────────────────────────────────
  if (input.sizePreference !== 'any' && breed.size !== input.sizePreference) {
    // Permite tolerância: large vs giant, small vs medium contam meio.
    const adjacency =
      (input.sizePreference === 'large' && breed.size === 'giant') ||
      (input.sizePreference === 'medium' && (breed.size === 'small' || breed.size === 'large'))
    penalty += adjacency ? 10 : 25
    if (!adjacency) negatives.push(msg('size.mismatch'))
  }

  // ─── Energia x actividade do dono ─────────────────────────────────
  const ownerEnergy =
    input.activity === 'low'
      ? 1
      : input.activity === 'medium'
        ? 3
        : input.activity === 'high'
          ? 4
          : 5
  const energyDiff = Math.abs(breed.energyLevel - ownerEnergy)
  penalty += energyDiff * 8
  if (breed.energyLevel - ownerEnergy >= 2) {
    negatives.push(msg('energy.tooMuch'))
  } else if (breed.energyLevel === ownerEnergy && ownerEnergy >= 3) {
    positives.push(msg('energy.match'))
  }

  // ─── Tempo sozinho x toleratesAlone ───────────────────────────────
  const aloneNeeded =
    input.timeAlone === 'rarely'
      ? 1
      : input.timeAlone === 'few_hours'
        ? 3
        : input.timeAlone === 'half_day'
          ? 4
          : 5
  if (breed.toleratesAlone < aloneNeeded) {
    const gap = aloneNeeded - breed.toleratesAlone
    penalty += gap * 12
    if (gap >= 2) negatives.push(msg('alone.suffers'))
  } else if (breed.toleratesAlone >= 4 && aloneNeeded >= 4) {
    positives.push(msg('alone.handles'))
  }

  // ─── Experiência x noviceFriendly / trainability ──────────────────
  if (input.experience === 'novice') {
    if (!breed.noviceFriendly) {
      penalty += 25
      negatives.push(msg('experience.notNovice'))
    } else {
      positives.push(msg('experience.novice'))
    }
    if (breed.trainability <= 2) penalty += 10
  }

  // ─── Crianças no agregado ─────────────────────────────────────────
  if (input.household === 'kids_small') {
    const kidScore = breed.goodWithKids
    if (kidScore <= 2) {
      penalty += 25
      negatives.push(msg('kids.notBest'))
    } else if (kidScore === 5) {
      positives.push(msg('kids.excellent'))
    }
  } else if (input.household === 'kids_teen') {
    if (breed.goodWithKids <= 2) penalty += 10
  } else if (input.household === 'elders') {
    // Idosos: preferimos energia baixa-média e tamanho não-gigante.
    if (breed.energyLevel >= 4) penalty += 10
    if (breed.size === 'giant') penalty += 15
  }

  // ─── Outros cães ──────────────────────────────────────────────────
  if (input.otherDogs !== 'none' && breed.goodWithDogs <= 2) {
    penalty += input.otherDogs === 'multiple' ? 25 : 12
    negatives.push(msg('dogs.lowTolerance'))
  }

  // ─── Alergias ─────────────────────────────────────────────────────
  if (input.allergies === 'severe') {
    if (!breed.hypoallergenic) {
      penalty += 60
      negatives.push(msg('allergy.notHypo'))
    } else {
      positives.push(msg('allergy.hypoGood'))
    }
  } else if (input.allergies === 'mild') {
    if (!breed.hypoallergenic && breed.shedding >= 4) {
      penalty += 20
      negatives.push(msg('allergy.heavyShed'))
    } else if (breed.hypoallergenic) {
      positives.push(msg('allergy.hypo'))
    }
  }

  // ─── Disposição para tratar pelagem ───────────────────────────────
  if (input.grooming === 'minimal' && breed.groomingLevel >= 4) {
    penalty += 18
    negatives.push(msg('grooming.highNeeds'))
  } else if (input.grooming === 'happy_to_groom' && breed.groomingLevel >= 4) {
    positives.push(msg('grooming.rewards'))
  }

  // ─── Tolerância a latido ──────────────────────────────────────────
  if (input.noiseTolerance === 'quiet' && breed.barkLevel === 'high') {
    penalty += 18
    negatives.push(msg('noise.vocal'))
  }

  // ─── Clima ────────────────────────────────────────────────────────
  if (input.climate === 'hot' && breed.heatTolerance <= 2) {
    penalty += 15
    negatives.push(msg('climate.heatSensitive'))
  } else if (input.climate === 'cold' && breed.coldTolerance <= 2) {
    penalty += 15
    negatives.push(msg('climate.coldSensitive'))
  } else if (input.climate === 'hot' && breed.heatTolerance >= 4) {
    positives.push(msg('climate.heatTolerant'))
  } else if (input.climate === 'cold' && breed.coldTolerance >= 4) {
    positives.push(msg('climate.coldTolerant'))
  }

  return { penalty, positives, negatives }
}

/**
 * Converte penalidade em score 0-100. `worstPenalty` é a maior penalidade
 * observada na lista actual (usamos para normalizar para que a melhor
 * raça do conjunto fique sempre próxima dos 100). É deliberadamente
 * relativo ao conjunto e não absoluto — o objectivo é dar ao utilizador
 * um ranking comparativo, não uma "nota absoluta".
 */
export function penaltyToScore(penalty: number, worstPenalty: number): number {
  if (worstPenalty <= 0) return 100
  const clamped = Math.max(0, penalty)
  const ratio = 1 - clamped / Math.max(worstPenalty, 50)
  return Math.round(Math.max(0, Math.min(1, ratio)) * 100)
}
