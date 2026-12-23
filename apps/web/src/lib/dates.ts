const PT_DATE_FORMAT = new Intl.DateTimeFormat('pt-PT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

const PT_DATE_SHORT_FORMAT = new Intl.DateTimeFormat('pt-PT', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const PT_DATETIME_FORMAT = new Intl.DateTimeFormat('pt-PT', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const EN_DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const EN_DATE_SHORT_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export type UiLocale = 'pt' | 'en'

/** Data longa no locale activo: PT "15 de junho de 2026" · EN "15 Jun 2026". */
export function formatDateForLocale(value: string | Date, locale: UiLocale): string {
  if (locale === 'en') return EN_DATE_FORMAT.format(new Date(value))
  return formatDate(value)
}

/** Data curta no locale activo: PT "15/06/2026" · EN "15/06/2026". */
export function formatDateShortForLocale(value: string | Date, locale: UiLocale): string {
  try {
    if (locale === 'en') return EN_DATE_SHORT_FORMAT.format(new Date(value))
    return PT_DATE_SHORT_FORMAT.format(new Date(value))
  } catch {
    return String(value)
  }
}

const PT_TIME_FORMAT = new Intl.DateTimeFormat('pt-PT', {
  hour: '2-digit',
  minute: '2-digit',
})

export function formatDate(value: string | Date): string {
  return PT_DATE_FORMAT.format(new Date(value))
}

const EN_DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const EN_WEEKDAY_FORMAT = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })

/**
 * Data e hora no locale activo: PT `1 de dez. de 2026, 14:30` ·
 * EN `1 Dec 2026, 14:30`.
 */
export function formatDateTimeForLocale(value: string | Date, locale: UiLocale): string {
  if (locale === 'en') return EN_DATE_TIME_FORMAT.format(new Date(value))
  return formatDateTime(value)
}

/**
 * Representação curta no locale activo: hoje mostra a hora, esta semana o dia
 * da semana, mais antigo a data. PT mantém `formatSmart` (pt-PT).
 */
export function formatSmartForLocale(
  value: string | Date,
  locale: UiLocale,
  now: Date = new Date(),
): string {
  if (locale === 'pt') return formatSmart(value, now)
  const d = new Date(value)
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  if (sameDay) {
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(d)
  }
  const diffDays = Math.floor((now.getTime() - d.getTime()) / (24 * 60 * 60 * 1000))
  if (diffDays < 7) return EN_WEEKDAY_FORMAT.format(d)
  return EN_DATE_FORMAT.format(d)
}

/** Formato curto pt-PT, dd/mm/yyyy (ex.: 27/04/2026). */
export function formatDateShort(value: string | Date): string {
  try {
    return PT_DATE_SHORT_FORMAT.format(new Date(value))
  } catch {
    return String(value)
  }
}

export function formatDateTime(value: string | Date): string {
  return PT_DATETIME_FORMAT.format(new Date(value))
}

export function formatTime(value: string | Date): string {
  return PT_TIME_FORMAT.format(new Date(value))
}

/** Relative time formatter in pt-PT (e.g. "há 3 minutos"). */
export function formatRelative(value: string | Date, now: Date = new Date()): string {
  const diff = now.getTime() - new Date(value).getTime()
  const sec = Math.round(diff / 1000)
  if (sec < 60) return 'agora mesmo'
  const min = Math.round(sec / 60)
  if (min < 60) return `há ${min} ${min === 1 ? 'minuto' : 'minutos'}`
  const hr = Math.round(min / 60)
  if (hr < 24) return `há ${hr} ${hr === 1 ? 'hora' : 'horas'}`
  const day = Math.round(hr / 24)
  if (day < 7) return `há ${day} ${day === 1 ? 'dia' : 'dias'}`
  return formatDate(value)
}

/** Returns a short representation: today shows time, earlier this week shows weekday, older shows date. */
export function formatSmart(value: string | Date, now: Date = new Date()): string {
  const d = new Date(value)
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  if (sameDay) return formatTime(d)
  const diffDays = Math.floor((now.getTime() - d.getTime()) / (24 * 60 * 60 * 1000))
  if (diffDays < 7) {
    return new Intl.DateTimeFormat('pt-PT', { weekday: 'short' }).format(d)
  }
  return formatDate(d)
}
