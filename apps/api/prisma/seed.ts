/**
 * Seed CORE (dados de referência) — seguro em produção.
 *
 * Cria/actualiza apenas dados que existem realmente e são necessários para
 * a aplicação funcionar:
 *   - admin user (ADMIN_EMAIL / ADMIN_PASSWORD via env)
 *   - 20 distritos de Portugal (com coordenadas)
 *   - municípios das principais cidades
 *   - espécies (MVP: só `cao`) + cleanup de espécies legadas
 *   - 104 raças de cão (catálogo do simulador, base CPC 2025 — todas as raças com mais de 5 nascimentos LOP em 2025)
 *   - categorias de serviços
 *   - cleanup de utilizadores demo legados não-cão (gatos/coelhos/aves)
 *
 * **Não cria dados fictícios** (canis, reviews, serviços) — esses estão em
 * seed-demo.ts e nunca devem correr em produção real.
 *
 * Idempotente: pode correr quantas vezes quiseres. Triggered por
 * `RUN_SEED_ON_BOOT=true` no entrypoint.
 */
import { PrismaClient, UserRole } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { BREEDS } from './breeds-data.js'
import { shouldResetAdminPassword } from '../src/lib/seed-flags.js'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Starting seed...\n')

  const isProd = process.env.NODE_ENV === 'production'
  const isStage = process.env.NODE_ENV === 'stage'
  const requiresAdminCreds = isProd || isStage

  // ---- Admin User ----
  console.log('Creating admin user...')

  // In production/stage, require explicit credentials — no fallback to known defaults
  const adminEmail = process.env.ADMIN_EMAIL
  const adminPass = process.env.ADMIN_PASSWORD

  if (requiresAdminCreds && (!adminEmail || !adminPass)) {
    throw new Error(
      '[SEED] FATAL: ADMIN_EMAIL and ADMIN_PASSWORD are required in production/stage. ' +
        'Set these environment variables in Dokploy/Coolify before running seed.',
    )
  }

  // In dev/test, allow fallback for convenience
  const finalEmail = adminEmail || 'admin@patacerta.pt'
  const finalPass = adminPass || 'AdminPass123!'

  // Força password forte para o admin (min 12 chars + maiúsculas + minúsculas
  // + números + símbolos). Evita que um operador defina uma password fraca
  // que seria aceite silenciosamente (H-01).
  const isAdminPasswordStrong = (pw: string): boolean =>
    pw.length >= 12 &&
    /[A-Z]/.test(pw) &&
    /[a-z]/.test(pw) &&
    /[0-9]/.test(pw) &&
    /[^A-Za-z0-9]/.test(pw)

  if (!isAdminPasswordStrong(finalPass)) {
    throw new Error(
      '[SEED] FATAL: ADMIN_PASSWORD must be at least 12 characters and contain ' +
        'uppercase, lowercase, digits and a symbol (H-01).',
    )
  }

  if (!adminEmail || !adminPass) {
    console.warn(
      '  ⚠ Using default admin credentials (dev only). Set ADMIN_EMAIL/ADMIN_PASSWORD in production/stage.',
    )
  }

  // PATA-BUG-13: a password só é escrita no `create`. No `update` seria
  // reposta a cada boot (RUN_SEED_ON_BOOT=true em stage), apagando qualquer
  // alteração feita pelo utilizador. `RESET_ADMIN_PASSWORD_ON_BOOT` força-a
  // quando for preciso recuperar acesso.
  const resetPassword = shouldResetAdminPassword()
  const passwordHash = await bcrypt.hash(finalPass, 12)
  const admin = await prisma.user.upsert({
    where: { email: finalEmail },
    update: {
      emailVerified: true,
      role: UserRole.ADMIN,
      ...(resetPassword ? { passwordHash } : {}),
    },
    create: {
      email: finalEmail,
      passwordHash,
      firstName: 'Admin',
      lastName: 'PataCerta',
      role: UserRole.ADMIN,
      emailVerified: true,
    },
  })
  console.log(
    `  ✓ Admin user ready (id: ${admin.id}, email: ${finalEmail})` +
      (resetPassword ? ' — password reposta (RESET_ADMIN_PASSWORD_ON_BOOT)' : ''),
  )

  // ---- Districts ----
  // Centroides aproximados (capital de distrito / cidade principal da região)
  console.log('\nSeeding districts...')
  const districtsData = [
    { code: '01', namePt: 'Aveiro', latitude: 40.6405, longitude: -8.6538 },
    { code: '02', namePt: 'Beja', latitude: 38.015, longitude: -7.865 },
    { code: '03', namePt: 'Braga', latitude: 41.5454, longitude: -8.4265 },
    { code: '04', namePt: 'Bragança', latitude: 41.8061, longitude: -6.7567 },
    { code: '05', namePt: 'Castelo Branco', latitude: 39.8222, longitude: -7.491 },
    { code: '06', namePt: 'Coimbra', latitude: 40.2033, longitude: -8.4103 },
    { code: '07', namePt: 'Évora', latitude: 38.5711, longitude: -7.9135 },
    { code: '08', namePt: 'Faro', latitude: 37.0194, longitude: -7.9304 },
    { code: '09', namePt: 'Guarda', latitude: 40.5371, longitude: -7.2683 },
    { code: '10', namePt: 'Leiria', latitude: 39.7477, longitude: -8.8071 },
    { code: '11', namePt: 'Lisboa', latitude: 38.7223, longitude: -9.1393 },
    { code: '12', namePt: 'Portalegre', latitude: 39.2936, longitude: -7.4289 },
    { code: '13', namePt: 'Porto', latitude: 41.1579, longitude: -8.6291 },
    { code: '14', namePt: 'Santarém', latitude: 39.2369, longitude: -8.6852 },
    { code: '15', namePt: 'Setúbal', latitude: 38.5244, longitude: -8.8882 },
    { code: '16', namePt: 'Viana do Castelo', latitude: 41.6932, longitude: -8.8326 },
    { code: '17', namePt: 'Vila Real', latitude: 41.3004, longitude: -7.7441 },
    { code: '18', namePt: 'Viseu', latitude: 40.661, longitude: -7.9097 },
    { code: '31', namePt: 'Região Autónoma dos Açores', latitude: 37.7412, longitude: -25.6756 },
    { code: '32', namePt: 'Região Autónoma da Madeira', latitude: 32.6669, longitude: -16.9241 },
  ]

  const districts: Record<string, number> = {}
  for (const d of districtsData) {
    const district = await prisma.district.upsert({
      where: { code: d.code },
      update: { namePt: d.namePt, latitude: d.latitude, longitude: d.longitude },
      create: d,
    })
    districts[d.code] = district.id
  }
  console.log(`  ✓ ${districtsData.length} districts seeded`)

  // ---- Municipalities ----
  console.log('\nSeeding municipalities...')
  const municipalitiesData: { districtCode: string; code: string; namePt: string }[] = [
    // 01 Aveiro
    { districtCode: '01', code: '0101', namePt: 'Aveiro' },
    { districtCode: '01', code: '0102', namePt: 'Águeda' },
    { districtCode: '01', code: '0103', namePt: 'Ovar' },
    { districtCode: '01', code: '0104', namePt: 'Ílhavo' },
    // 02 Beja
    { districtCode: '02', code: '0201', namePt: 'Beja' },
    { districtCode: '02', code: '0202', namePt: 'Moura' },
    { districtCode: '02', code: '0203', namePt: 'Serpa' },
    // 03 Braga
    { districtCode: '03', code: '0301', namePt: 'Braga' },
    { districtCode: '03', code: '0302', namePt: 'Guimarães' },
    { districtCode: '03', code: '0303', namePt: 'Barcelos' },
    { districtCode: '03', code: '0304', namePt: 'Vila Nova de Famalicão' },
    { districtCode: '03', code: '0305', namePt: 'Vizela' },
    // 04 Bragança
    { districtCode: '04', code: '0401', namePt: 'Bragança' },
    { districtCode: '04', code: '0402', namePt: 'Mirandela' },
    { districtCode: '04', code: '0403', namePt: 'Macedo de Cavaleiros' },
    // 05 Castelo Branco
    { districtCode: '05', code: '0501', namePt: 'Castelo Branco' },
    { districtCode: '05', code: '0502', namePt: 'Covilhã' },
    { districtCode: '05', code: '0503', namePt: 'Fundão' },
    // 06 Coimbra
    { districtCode: '06', code: '0601', namePt: 'Coimbra' },
    { districtCode: '06', code: '0602', namePt: 'Figueira da Foz' },
    { districtCode: '06', code: '0603', namePt: 'Cantanhede' },
    // 07 Évora
    { districtCode: '07', code: '0701', namePt: 'Évora' },
    { districtCode: '07', code: '0702', namePt: 'Estremoz' },
    { districtCode: '07', code: '0703', namePt: 'Reguengos de Monsaraz' },
    // 08 Faro
    { districtCode: '08', code: '0801', namePt: 'Faro' },
    { districtCode: '08', code: '0802', namePt: 'Albufeira' },
    { districtCode: '08', code: '0803', namePt: 'Loulé' },
    { districtCode: '08', code: '0804', namePt: 'Portimão' },
    { districtCode: '08', code: '0805', namePt: 'Lagos' },
    { districtCode: '08', code: '0806', namePt: 'Tavira' },
    { districtCode: '08', code: '0807', namePt: 'Olhão' },
    { districtCode: '08', code: '0808', namePt: 'Silves' },
    // 09 Guarda
    { districtCode: '09', code: '0901', namePt: 'Guarda' },
    { districtCode: '09', code: '0902', namePt: 'Seia' },
    { districtCode: '09', code: '0903', namePt: 'Gouveia' },
    // 10 Leiria
    { districtCode: '10', code: '1001', namePt: 'Leiria' },
    { districtCode: '10', code: '1002', namePt: 'Caldas da Rainha' },
    { districtCode: '10', code: '1003', namePt: 'Peniche' },
    { districtCode: '10', code: '1004', namePt: 'Marinha Grande' },
    // 11 Lisboa
    { districtCode: '11', code: '1101', namePt: 'Lisboa' },
    { districtCode: '11', code: '1102', namePt: 'Sintra' },
    { districtCode: '11', code: '1103', namePt: 'Cascais' },
    { districtCode: '11', code: '1104', namePt: 'Oeiras' },
    { districtCode: '11', code: '1105', namePt: 'Amadora' },
    { districtCode: '11', code: '1106', namePt: 'Loures' },
    { districtCode: '11', code: '1107', namePt: 'Torres Vedras' },
    { districtCode: '11', code: '1108', namePt: 'Vila Franca de Xira' },
    { districtCode: '11', code: '1109', namePt: 'Mafra' },
    { districtCode: '11', code: '1110', namePt: 'Odivelas' },
    // 12 Portalegre
    { districtCode: '12', code: '1201', namePt: 'Portalegre' },
    { districtCode: '12', code: '1202', namePt: 'Elvas' },
    { districtCode: '12', code: '1203', namePt: 'Campo Maior' },
    // 13 Porto
    { districtCode: '13', code: '1301', namePt: 'Porto' },
    { districtCode: '13', code: '1302', namePt: 'Vila Nova de Gaia' },
    { districtCode: '13', code: '1303', namePt: 'Matosinhos' },
    { districtCode: '13', code: '1304', namePt: 'Maia' },
    { districtCode: '13', code: '1305', namePt: 'Gondomar' },
    { districtCode: '13', code: '1306', namePt: 'Valongo' },
    { districtCode: '13', code: '1307', namePt: 'Penafiel' },
    { districtCode: '13', code: '1308', namePt: 'Amarante' },
    { districtCode: '13', code: '1309', namePt: 'Santo Tirso' },
    { districtCode: '13', code: '1310', namePt: 'Vila do Conde' },
    { districtCode: '13', code: '1311', namePt: 'Trofa' },
    { districtCode: '13', code: '1312', namePt: 'Póvoa de Varzim' },
    // 14 Santarém
    { districtCode: '14', code: '1401', namePt: 'Santarém' },
    { districtCode: '14', code: '1402', namePt: 'Tomar' },
    { districtCode: '14', code: '1403', namePt: 'Abrantes' },
    // 15 Setúbal
    { districtCode: '15', code: '1501', namePt: 'Setúbal' },
    { districtCode: '15', code: '1502', namePt: 'Almada' },
    { districtCode: '15', code: '1503', namePt: 'Seixal' },
    { districtCode: '15', code: '1504', namePt: 'Barreiro' },
    { districtCode: '15', code: '1505', namePt: 'Palmela' },
    { districtCode: '15', code: '1506', namePt: 'Sesimbra' },
    // 16 Viana do Castelo
    { districtCode: '16', code: '1601', namePt: 'Viana do Castelo' },
    { districtCode: '16', code: '1602', namePt: 'Ponte de Lima' },
    { districtCode: '16', code: '1603', namePt: 'Caminha' },
    // 17 Vila Real
    { districtCode: '17', code: '1701', namePt: 'Vila Real' },
    { districtCode: '17', code: '1702', namePt: 'Chaves' },
    { districtCode: '17', code: '1703', namePt: 'Peso da Régua' },
    // 18 Viseu
    { districtCode: '18', code: '1801', namePt: 'Viseu' },
    { districtCode: '18', code: '1802', namePt: 'Lamego' },
    { districtCode: '18', code: '1803', namePt: 'Tondela' },
    // 31 Açores
    { districtCode: '31', code: '3101', namePt: 'Ponta Delgada' },
    { districtCode: '31', code: '3102', namePt: 'Angra do Heroísmo' },
    { districtCode: '31', code: '3103', namePt: 'Horta' },
    // 32 Madeira
    { districtCode: '32', code: '3201', namePt: 'Funchal' },
    { districtCode: '32', code: '3202', namePt: 'Câmara de Lobos' },
    { districtCode: '32', code: '3203', namePt: 'Santa Cruz' },
  ]

  let municipalityCount = 0
  for (const m of municipalitiesData) {
    const districtId = districts[m.districtCode]
    await prisma.municipality.upsert({
      where: { code: m.code },
      update: { namePt: m.namePt, districtId },
      create: { code: m.code, namePt: m.namePt, districtId },
    })
    municipalityCount++
  }
  console.log(`  ✓ ${municipalityCount} municipalities seeded`)

  // ---- Species ----
  // MVP: apenas cães. Schema mantém o conceito multi-espécie para iterações
  // futuras, mas a UI e os dados estão restritos a 'cao'.
  console.log('\nSeeding species...')
  const speciesData = [{ nameSlug: 'cao', namePt: 'Cão' }]

  for (const s of speciesData) {
    await prisma.species.upsert({
      where: { nameSlug: s.nameSlug },
      update: { namePt: s.namePt },
      create: s,
    })
  }

  // Limpa espécies legadas (gato, coelho, etc.) caso existam de seeds anteriores.
  // BreederSpecies usa onDelete: Cascade, portanto associações ficam removidas.
  const removedSpecies = await prisma.species.deleteMany({
    where: { nameSlug: { notIn: speciesData.map((s) => s.nameSlug) } },
  })
  if (removedSpecies.count > 0) {
    console.log(`  ✓ ${removedSpecies.count} legacy species removed`)
  }
  console.log(`  ✓ ${speciesData.length} species seeded`)

  // ---- Breeds (catálogo editorial para o simulador) ----
  console.log('\nSeeding dog breeds...')
  const dogSpecies = await prisma.species.findUnique({ where: { nameSlug: 'cao' } })
  if (!dogSpecies) {
    throw new Error('Espécie "cao" não encontrada — seed das espécies falhou?')
  }
  for (const b of BREEDS) {
    await prisma.breed.upsert({
      where: { nameSlug: b.nameSlug },
      update: { ...b, speciesId: dogSpecies.id },
      create: { ...b, speciesId: dogSpecies.id },
    })
  }
  console.log(`  ✓ ${BREEDS.length} breeds seeded`)

  // ---- Service Categories ----
  // Activas: passeio, pet-sitting, treino, tosquia, pet-hotel, visitas-diarias.
  // As restantes ficam na tabela inactivas para activar em iterações futuras
  // sem migração. A mesma mudança de dados vive também na migração
  // 00005_add_extra_service_categories (o seed está OFF em stage/prod).
  console.log('\nSeeding service categories...')
  const serviceCategoriesData = [
    { nameSlug: 'passeio', namePt: 'Passeio de Cães', isActive: true },
    { nameSlug: 'pet-sitting', namePt: 'Pet Sitting', isActive: true },
    { nameSlug: 'treino', namePt: 'Treino / Comportamento', isActive: true },
    { nameSlug: 'tosquia', namePt: 'Tosquia / Grooming', isActive: true },
    { nameSlug: 'pet-hotel', namePt: 'Pet Hotel / Hospedagem', isActive: true },
    { nameSlug: 'visitas-diarias', namePt: 'Visitas Diárias', isActive: true },
    { nameSlug: 'veterinario', namePt: 'Veterinário', isActive: false },
    { nameSlug: 'transporte', namePt: 'Transporte de Animais', isActive: false },
    { nameSlug: 'fotografia', namePt: 'Fotografia Animal', isActive: false },
    { nameSlug: 'outro', namePt: 'Outro', isActive: false },
  ]

  for (const c of serviceCategoriesData) {
    await prisma.serviceCategory.upsert({
      where: { nameSlug: c.nameSlug },
      update: { namePt: c.namePt, isActive: c.isActive },
      create: c,
    })
  }
  console.log(`  ✓ ${serviceCategoriesData.length} service categories seeded`)

  // ---- Cleanup legacy non-dog demo data ----
  // MVP so-caes: remove demos antigos (gatos/coelhos/aves) que possam estar
  // persistidos em DBs criadas antes da redução para uma só espécie.
  console.log('\nCleaning up legacy non-dog demo accounts...')
  const LEGACY_DEMO_EMAILS = [
    'gatil.portucale@example.pt',
    'gatil.algarve@example.pt',
    'quinta.dos.coelhos@example.pt',
    'aviario.douro@example.pt',
    'petlovers.setubal@example.pt',
  ]
  const legacyUsers = await prisma.user.findMany({
    where: { email: { in: LEGACY_DEMO_EMAILS } },
    select: { id: true, email: true },
  })
  if (legacyUsers.length > 0) {
    const legacyUserIds = legacyUsers.map((u) => u.id)
    const legacyBreeders = await prisma.breeder.findMany({
      where: { userId: { in: legacyUserIds } },
      select: { id: true },
    })
    const legacyBreederIds = legacyBreeders.map((b) => b.id)
    if (legacyBreederIds.length > 0) {
      await prisma.review.deleteMany({ where: { breederId: { in: legacyBreederIds } } })
      await prisma.breederSpecies.deleteMany({
        where: { breederId: { in: legacyBreederIds } },
      })
      await prisma.breeder.deleteMany({ where: { id: { in: legacyBreederIds } } })
    }
    await prisma.serviceCoverage.deleteMany({
      where: { service: { providerId: { in: legacyUserIds } } },
    })
    await prisma.servicePhoto.deleteMany({
      where: { service: { providerId: { in: legacyUserIds } } },
    })
    await prisma.service.deleteMany({ where: { providerId: { in: legacyUserIds } } })
    await prisma.user.deleteMany({ where: { id: { in: legacyUserIds } } })
    console.log(`  ✓ Removed ${legacyUsers.length} legacy demo users + dependents`)
  } else {
    console.log('  ✓ No legacy demo users found')
  }

  // ---- Summary ----
  console.log('\n========================================')
  console.log('  Seed completed successfully!')
  console.log('========================================')
  console.log(`  Users:             1`)
  console.log(`  Districts:         ${districtsData.length}`)
  console.log(`  Municipalities:    ${municipalityCount}`)
  console.log(`  Species:           ${speciesData.length}`)
  console.log(`  Breeds:            ${BREEDS.length}`)
  console.log(`  Service categories: ${serviceCategoriesData.length}`)
  console.log('========================================\n')
}

main()
  .catch((e) => {
    console.error('Seed failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
