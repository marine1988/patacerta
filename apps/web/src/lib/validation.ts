/**
 * Validações partilhadas entre formulários (registo, reset de password,
 * change-password). Manter a política num único sítio evita divergência
 * entre fluxos — e.g. permitir password mais fraca via reset do que via
 * registo, que e' o problema que esta extracção resolve.
 */
export type PasswordIssue = 'min' | 'upper' | 'lower' | 'number'

/** Código do primeiro requisito de password falhado (null = válida). */
export function passwordIssue(pw: string): PasswordIssue | null {
  if (pw.length < 8) return 'min'
  if (!/[A-Z]/.test(pw)) return 'upper'
  if (!/[a-z]/.test(pw)) return 'lower'
  if (!/[0-9]/.test(pw)) return 'number'
  return null
}

const PASSWORD_MESSAGES: Record<PasswordIssue, string> = {
  min: 'Mínimo 8 caracteres.',
  upper: 'Deve conter pelo menos uma letra maiúscula.',
  lower: 'Deve conter pelo menos uma letra minúscula.',
  number: 'Deve conter pelo menos um número.',
}

const PASSWORD_MESSAGE_KEYS: Record<PasswordIssue, string> = {
  min: 'auth.error.passwordMin',
  upper: 'auth.error.passwordUpper',
  lower: 'auth.error.passwordLower',
  number: 'auth.error.passwordNumber',
}

/** Mensagem PT (compatibilidade com quem ainda não usa `t`). */
export function validatePassword(pw: string): string | null {
  const issue = passwordIssue(pw)
  return issue ? PASSWORD_MESSAGES[issue] : null
}

/** Mensagem localizada via dicionário (`t` do `useLocale`). */
export function validatePasswordLocalized(pw: string, t: (key: string) => string): string | null {
  const issue = passwordIssue(pw)
  return issue ? t(PASSWORD_MESSAGE_KEYS[issue]) : null
}
