// ============================================
// PataCerta — Zod Schemas (Auth)
// ============================================

import { z } from 'zod'
import { portuguesePhoneSchema } from './common.js'

// I-06: .trim() on all user-facing string fields
export const emailSchema = z.string().trim().email('Email inválido').max(255)

// Idiomas de UI/email suportados (PATA-I18N-3). PT é o default.
export const userLocaleSchema = z.enum(['pt', 'en'])
export type UserLocale = z.infer<typeof userLocaleSchema>

export const passwordSchema = z
  .string()
  .min(8, 'A palavra-passe deve ter pelo menos 8 caracteres')
  .max(128)
  .regex(/[A-Z]/, 'Deve conter pelo menos uma letra maiúscula')
  .regex(/[a-z]/, 'Deve conter pelo menos uma letra minúscula')
  .regex(/[0-9]/, 'Deve conter pelo menos um número')

// Registo simplificado: nao se escolhe role no signup. Todos comecam como
// OWNER. O role e auto-promovido ao criar perfil de criador (BREEDER) ou
// um servico (SERVICE_PROVIDER).
export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  phone: portuguesePhoneSchema.optional(),
  // Preferência de idioma no registo (opcional; default 'pt' na API).
  locale: userLocaleSchema.optional(),
  acceptedTerms: z.literal(true, {
    message: 'Tem de aceitar os Termos e a Política de Privacidade',
  }),
})

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
})

// Refresh token is read exclusively from the httpOnly cookie (see
// auth.controller.ts `readRefreshToken`). The body is no longer accepted,
// so the schema rejects any payload (empty body expected).
export const refreshTokenSchema = z.object({})

// B-12: Schema for user profile update (PATCH /users/me)
export const updateUserSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().min(1).max(100).optional(),
    phone: portuguesePhoneSchema.optional().nullable(),
    // Preferência de idioma (PT/EN) — actualizada pelo switcher do site.
    locale: userLocaleSchema.optional(),
    currentPassword: z.string().min(1).optional(),
    newPassword: passwordSchema.optional(),
  })
  .refine(
    (data) => {
      // If newPassword is provided, currentPassword must be too
      if (data.newPassword && !data.currentPassword) return false
      return true
    },
    {
      message: 'Indique a palavra-passe actual para a alterar',
      path: ['currentPassword'],
    },
  )

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>
export type UpdateUserInput = z.infer<typeof updateUserSchema>

// Password reset
export const forgotPasswordSchema = z.object({
  email: emailSchema,
})

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Token é obrigatório'),
  password: passwordSchema,
})

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>

// Email verification
export const verifyEmailSchema = z.object({
  token: z.string().min(1, 'Token é obrigatório'),
})

export const resendVerificationSchema = z.object({
  email: emailSchema,
})

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>
