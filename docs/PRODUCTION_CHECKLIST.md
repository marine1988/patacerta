# PataCerta — Production Readiness Checklist

Last updated: 2026-11-24 (release `8f39424`)

## Estado do release

- Produção: `main @ 8f39424` desde 2026-11-24 — deploy verificado, evidência em `docs/releases/2026-11-24.md`.
- `main` protegido: promoção por PR com `CI` + `E2E` verdes, `enforce_admins`, sem force-push nem delete.
- Pendências do operador (não bloqueiam o site): endpoint Stripe (webhook), drill de restauro com a chave `age` offline, dead-man-switch do envio offsite.

## Security Audit Status

| Category           | Status     | Notes                                                            |
| ------------------ | ---------- | ---------------------------------------------------------------- |
| JWT Implementation | **SECURE** | Env-sourced secrets, 15min access/7d refresh, HS256 fixed        |
| Password Security  | **SECURE** | bcrypt cost 12, strong validation (8+ chars, upper/lower/number) |
| Auth/Authorization | **SECURE** | Triple guard on admin (auth + role + active user)                |
| Session/Cookies    | **SECURE** | httpOnly, secure, sameSite=strict                                |
| Input Validation   | **SECURE** | Zod on all endpoints, Prisma parameterized queries               |
| Rate Limiting      | **SECURE** | Implemented on all public endpoints                              |
| Security Headers   | **SECURE** | Helmet, HSTS (1 year, preload), CSP, Permissions-Policy          |
| CORS               | **SECURE** | Whitelist only, no wildcards, credentials enabled                |
| Logs               | **SECURE** | Pino with redact for password/token fields                       |
| Secrets            | **SECURE** | All from env vars, no hardcoded defaults in prod                 |

---

## Environment Variables

### Required (Dokploy Environment tab)

```bash
# ---- Core ----
NODE_ENV=production
VOLUME_PREFIX=prod_patacerta

# ---- Database ----
POSTGRES_PASSWORD=<strong-random-password>

# ---- JWT (generate with: openssl rand -base64 48) ----
JWT_SECRET=<64-char-random-string>
JWT_REFRESH_SECRET=<64-char-random-string-different-from-above>

# ---- Admin User ----
ADMIN_EMAIL=admin@patacerta.pt
ADMIN_PASSWORD=<strong-password-min-12-chars-upper-lower-number-symbol>

# ---- MinIO ----
MINIO_ROOT_PASSWORD=<strong-random-password>

# ---- URLs ----
FRONTEND_URL=https://patacerta.pt
VITE_PUBLIC_URL=https://patacerta.pt
```

### Email (Required for full functionality)

```bash
# Resend.com (recommended)
RESEND_API_KEY=re_xxxxxxxxxxxx

# OR Mailgun SMTP
SMTP_HOST=smtp.eu.mailgun.org
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=postmaster@mg.patacerta.pt
SMTP_PASS=<mailgun-smtp-password>
SMTP_FROM=Patacerta <noreply@patacerta.pt>
```

### Stripe (Required for payments)

```bash
STRIPE_SECRET_KEY=sk_live_xxxxx
STRIPE_WEBHOOK_SECRET=whsec_xxxxx
VITE_STRIPE_PUBLISHABLE_KEY=pk_live_xxxxx
```

### Backups (Recommended)

```bash
# Age encryption (generate key: age-keygen -o backup-key.txt)
AGE_RECIPIENT=age1xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Healthchecks.io monitoring (create checks at healthchecks.io)
HEALTHCHECKS_URL_BACKUP=https://hc-ping.com/<uuid-postgres>
HEALTHCHECKS_URL_BACKUP_MINIO=https://hc-ping.com/<uuid-minio>
HEALTHCHECKS_URL_ROTATE=https://hc-ping.com/<uuid-rotate>
```

### Maintenance Mode

```bash
MAINTENANCE_MODE=0                    # Set to 1 to enable
MAINTENANCE_BYPASS_KEY=<secret-key>   # Optional: admin bypass via header
```

---

## Escape Hatches (Current Status)

These are temporary bypasses for initial setup. **Remove after configuring properly.**

| Variable                       | Current | Target  | Action Required                                                                      |
| ------------------------------ | ------- | ------- | ------------------------------------------------------------------------------------ |
| `ALLOW_NO_SMTP_IN_PROD`        | `0`     | `0`     | ✅ Concluido (RESEND_API_KEY configurado)                                            |
| `ALLOW_INSECURE_FLAGS_IN_PROD` | `0`     | `0`     | ✅ Concluido (sem flags debug)                                                       |
| `RUN_SEED_ON_BOOT`             | `true`  | `false` | Manter `true` ate confirmar que seed nao falha em cold start; depois definir `false` |
| `MAINTENANCE_MODE`             | `1`     | `0`     | Set to 0 when ready to go live                                                       |

---

## Pre-Launch Checklist

### Infrastructure

- [x] PostgreSQL running with strong password
- [x] MinIO running with strong password
- [x] Redis running
- [x] Volumes separated (prod*patacerta*\*)
- [x] Domain configured (patacerta.pt)
- [x] SSL/HTTPS working
- [x] Routing collision resolved (removed leftover `api-*.patacerta.pt` domains
      that collided the `api` alias on the shared dokploy-network; prod now
      consistently in maintenance, stage consistently open)

### Security

- [x] All secrets from environment variables
- [x] JWT secrets are unique and strong (64+ chars)
- [x] Admin password is strong
- [x] CORS whitelist configured
- [x] Rate limiting active
- [x] Security headers (Helmet, HSTS)

### Data

- [x] Seed data populated (districts, municipalities, breeds, categories)
- [x] Admin user created
- [ ] Remove RUN_SEED_ON_BOOT after verification

### Email

- [x] Configure RESEND_API_KEY (Resend, dominio patacerta.pt verificado)
- [ ] Test email verification flow
- [ ] Test password reset flow
- [x] Set ALLOW_NO_SMTP_IN_PROD=0

### Email — receção (caixa Amen)

O domínio inclui **1 caixa gratuita**: `admin@patacerta.pt` (2 GB, IMAP
`mail-pt.securemail.pro:993`). Os restantes endereços publicados no site são
**aliases** a apontar para ela — não consomem caixas:

- [x] Aliases criados e testados (2026-11-27): `info@`, `suporte@`, `privacidade@`, `contact@` → `admin@`
- [ ] Catch-all (opcional): sem ele, endereços inexistentes devolvem `550 5.1.1`
- [ ] **Nunca** apontar o MX para fora da Amen (ImprovMX, Forward Email, Cloudflare
      Email Routing, etc.): a plataforma apaga as caixas do domínio 7 dias após a troca

### Payments (if enabling)

- [ ] Configure Stripe live keys
- [ ] Create webhook endpoint in Stripe dashboard
- [ ] Test payment flow in test mode first

### Backups

> Full plan and setup steps: **`docs/BACKUP.md`**.

- [ ] Generate age keypair, store private key securely OFFLINE
- [ ] Set AGE_RECIPIENT in Dokploy
- [ ] Create Healthchecks.io checks
- [ ] Set HEALTHCHECKS*URL*\* variables
- [ ] Verify first backup runs (check docker logs cron)
- [ ] Test restore procedure (see docs/RESTORE.md)

### Monitoring

- [ ] Healthchecks.io configured
- [ ] Set up alerting (email/Slack/Discord)

### Final Steps

- [ ] Set ALLOW_INSECURE_FLAGS_IN_PROD=0
- [ ] Set MAINTENANCE_MODE=0
- [ ] Verify site is accessible
- [ ] Test critical flows (register, login, search)

---

## Quick Commands

```bash
# Check API health
curl https://patacerta.pt/api/health

# Enable maintenance mode (in Dokploy, set MAINTENANCE_MODE=1, restart)

# Admin bypass during maintenance
curl -H "X-Maintenance-Bypass: <your-bypass-key>" https://patacerta.pt/api/...

# Check backup logs
docker logs <cron-container-id> --tail 100
```

---

## Emergency Procedures

### Rollback

**Plano A: `git revert` do merge/commit + push** (ver `docs/DEPLOYMENT.md §Rollback`).
O botão "Redeploy" do Dokploy **não** é rollback — reconstrói o commit actual.

### Database Restore

See `docs/RESTORE.md` for full procedure.

### Maintenance Mode

1. In Dokploy, set `MAINTENANCE_MODE=1`
2. Restart the compose
3. Site shows maintenance page, API returns 503

---

## Support

- Repository: https://github.com/marine1988/patacerta
- Dokploy: https://dokploy.patacerta.pt (or your Dokploy URL)
