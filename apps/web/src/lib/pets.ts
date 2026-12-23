// ============================================
// PataCerta — "A minha matilha": tipos e helpers (FE)
// ============================================
//
// Espelha o payload de `GET /api/pets` (apps/api/src/modules/pets) e concentra
// as regras de apresentação puras (idade, etiquetas de sexo) para serem
// testáveis sem DOM.

export type PetSexValue = 'MALE' | 'FEMALE' | 'UNKNOWN'

export interface PetBreedSummary {
  id: number
  namePt: string
  nameSlug: string
  size: string
  coatLength: string
  groomingLevel: number
  energyLevel: number
}

export interface PetItem {
  id: number
  name: string
  breedId: number
  /** Data de nascimento ISO (ex.: `2022-05-14T00:00:00.000Z`) ou null. */
  birthDate: string | null
  sex: PetSexValue
  isNeutered: boolean | null
  photoUrl: string | null
  isPublic: boolean
  createdAt: string
  updatedAt: string
  breed: PetBreedSummary
}

export interface MyPetsResponse {
  data: PetItem[]
  limit: number
}

export const PET_SEX_LABELS: Record<PetSexValue, string> = {
  MALE: 'Macho',
  FEMALE: 'Fêmea',
  UNKNOWN: 'Não sei',
}

export const PET_SEX_LABELS_EN: Record<PetSexValue, string> = {
  MALE: 'Male',
  FEMALE: 'Female',
  UNKNOWN: 'Not sure',
}

export function petSexLabel(sex: PetSexValue, locale: 'pt' | 'en' = 'pt'): string {
  return (locale === 'en' ? PET_SEX_LABELS_EN : PET_SEX_LABELS)[sex] ?? sex
}

export function petSexOptions(
  locale: 'pt' | 'en' = 'pt',
): Array<{ value: PetSexValue; label: string }> {
  return (['UNKNOWN', 'MALE', 'FEMALE'] as PetSexValue[]).map((value) => ({
    value,
    label: petSexLabel(value, locale),
  }))
}

export const PET_SEX_OPTIONS: Array<{ value: PetSexValue; label: string }> = [
  { value: 'UNKNOWN', label: PET_SEX_LABELS.UNKNOWN },
  { value: 'MALE', label: PET_SEX_LABELS.MALE },
  { value: 'FEMALE', label: PET_SEX_LABELS.FEMALE },
]

/**
 * Texto de idade a partir da data de nascimento (ISO ou `YYYY-MM-DD`).
 *
 * Devolve `null` quando não há data ou o valor é inválido. A idade é contada
 * em meses civis completos: "Com menos de 1 mês", "N meses" até aos 12 meses,
 * depois "1 ano" / "N anos". A data de nascimento é lida no seu dia de
 * calendário UTC (é assim que a API a devolve: `@db.Date` a UTC midnight).
 */
export function formatPetAge(
  birthDate: string | null | undefined,
  now: Date = new Date(),
  locale: 'pt' | 'en' = 'pt',
): string | null {
  if (!birthDate) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null

  let months = (now.getFullYear() - year) * 12 + (now.getMonth() + 1 - month)
  if (now.getDate() < day) months -= 1
  if (months < 0) return null
  if (locale === 'en') {
    if (months === 0) return 'Under 1 month'
    if (months < 12) return months === 1 ? '1 month' : `${months} months`
    const years = Math.floor(months / 12)
    return years === 1 ? '1 year' : `${years} years`
  }
  if (months === 0) return 'Com menos de 1 mês'
  if (months < 12) return months === 1 ? '1 mês' : `${months} meses`

  const years = Math.floor(months / 12)
  return years === 1 ? '1 ano' : `${years} anos`
}

/**
 * Valor pronto para `<input type="date">` (YYYY-MM-DD) a partir do ISO da API.
 * Strings que não comecem por YYYY-MM-DD devolvem '' (campo vazio).
 */
export function petBirthDateInputValue(birthDate: string | null | undefined): string {
  if (!birthDate) return ''
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(birthDate)
  return match ? match[1] : ''
}

/** Data de hoje (YYYY-MM-DD) no fuso local, para `max` do input de data. */
export function todayDateInputValue(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
