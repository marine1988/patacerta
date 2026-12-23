/**
 * Dicionários tipados PT / EN.
 *
 * - `pt` é a fonte de verdade das chaves; `en` tem de implementar
 *   exactamente o mesmo conjunto (erro de `tsc` se faltar uma chave).
 * - `translate()` faz interpolação simples `{var}` e cai no PT se uma chave
 *   não existir em EN (o tipo já o impede, o fallback é defesa em runtime).
 * - Dados da BD nunca passam por aqui: só copy de UI.
 */

import { INTL_LOCALE, type Locale } from './routes'

export const pt = {
  // ---------------------------------------------------------------- Shell
  'nav.search': 'Pesquisar',
  'nav.blog': 'Blog',
  'nav.simulatorTop': 'Companheiro',
  'nav.simulatorBottom': 'ideal',
  'nav.publish': 'Publicar',
  'nav.messages': 'Mensagens',
  'nav.dashboard': 'Área pessoal',
  'nav.admin': 'Admin',
  'nav.logout': 'Sair',
  'nav.login': 'Entrar',
  'nav.register': 'Juntar-me',
  'nav.openMenu': 'Abrir menu',
  'nav.closeMenu': 'Fechar menu',
  'badge.unreadOne': '1 mensagem não lida',
  'badge.unreadMany': '{count} mensagens não lidas',
  'badge.aggregateOne': '1 item por tratar',
  'badge.aggregateMany': '{count} itens por tratar',

  // ------------------------------------------------------------ Switcher
  'lang.switcherLabel': 'Idioma',
  'lang.ptAria': 'Português',
  'lang.enAria': 'English',

  // ---------------------------------------------------------------- Footer
  'footer.established': 'Est. 2025 · Portugal',
  'footer.feedbackEyebrow': '◆ A sua opinião',
  'footer.feedbackTitleA': 'Feedback &',
  'footer.feedbackTitleEm': 'sugestões',
  'footer.feedbackDesc':
    'Reporte problemas, sugira melhorias ou deixe uma ideia. Cada mensagem é privada: só o autor e a equipa a podem ler.',
  'footer.feedbackCta': 'Dar feedback',
  'footer.brandDesc':
    'O portal dos patudos em Portugal — criadores éticos verificados e serviços de confiança, com rigor e transparência.',
  'footer.colPlatform': '— Plataforma',
  'footer.linkBreeders': 'Criadores',
  'footer.linkServices': 'Serviços',
  'footer.linkRequestService': 'Pedir um serviço',
  'footer.linkBlog': 'Blog',
  'footer.linkMap': 'Mapa',
  'footer.linkJoinBreeder': 'Juntar-me como criador',
  'footer.linkOfferServices': 'Oferecer serviços',
  'footer.colLegal': '— Legal',
  'footer.linkPrivacy': 'Política de Privacidade',
  'footer.linkTerms': 'Termos de Utilização',
  'footer.linkPaymentTerms': 'Termos de Pagamento',
  'footer.linkCookieSettings': 'Definições de cookies',
  'footer.colContact': '— Contacto',
  'footer.location': 'Lisboa, Portugal',
  'footer.socialNavLabel': 'Redes sociais',
  'footer.socialHeading': 'Redes',
  'footer.socialAria': 'PataCerta no {network} — {handle}',
  'footer.copyright': '© {year} PataCerta — Todos os direitos reservados.',
  'footer.credit': 'Design editorial · Feito em Portugal',
  'footer.adoptionTitle': '◆ Adopção responsável',
  'footer.adoptionHeadBefore': 'Comprar a um criador ético é legítimo —',
  'footer.adoptionHeadEm': 'adoptar também',
  'footer.adoptionHeadAfter': '.',
  'footer.adoptionBody':
    'Antes de procurar um criador, considere visitar uma associação. Muitos cães à espera de família encaixam no mesmo perfil que o simulador sugere — incluindo cachorros, raças puras e mestiços com excelentes temperamentos.',

  // --------------------------------------------------------------- Consent
  'consent.eyebrow': '◆ Privacidade',
  'consent.title': 'Cookies e privacidade',
  'consent.desc':
    'Usamos cookies essenciais para o funcionamento do site. Com a sua autorização, também usamos cookies para estatísticas e publicidade personalizada.',
  'consent.learnMore': 'Saber mais',
  'consent.customize': 'Personalizar',
  'consent.rejectOptional': 'Rejeitar opcionais',
  'consent.acceptAll': 'Aceitar todos',
  'consent.modalTitle': 'Definições de cookies',
  'consent.modalIntro':
    'Escolha que tipos de cookies quer permitir. Pode mudar esta decisão a qualquer momento no rodapé do site.',
  'consent.catNecessaryTitle': 'Estritamente necessárias',
  'consent.catNecessaryDesc':
    'Cookies essenciais para o funcionamento do site (sessão, segurança, preferências de idioma). Não podem ser desactivadas.',
  'consent.catAnalyticsTitle': 'Estatísticas',
  'consent.catAnalyticsDesc':
    'Ajudam-nos a perceber como o site é usado, de forma agregada e anónima. Não identificam o utilizador individualmente.',
  'consent.catMarketingTitle': 'Marketing e publicidade',
  'consent.catMarketingDesc':
    'Permitem mostrar anúncios mais relevantes através do Google AdSense. Sem o seu consentimento, mostramos apenas anúncios genéricos.',
  'consent.cancel': 'Cancelar',
  'consent.save': 'Guardar preferências',

  // ------------------------------------------------------------------ 404
  'notFound.title': 'Página não encontrada',
  'notFound.desc': 'A página que procura não existe ou foi removida.',
  'notFound.cta': 'Voltar ao início',

  // ---------------------------------------------------------- Maintenance
  'maintenance.title': 'PataCerta em Manutenção',
  'maintenance.message': 'Estamos a trabalhar para melhorar a sua experiência. Voltamos em breve!',
  'maintenance.info': 'Enquanto espera, pode seguir-nos nas redes sociais para novidades.',
  'maintenance.retry': 'Tentar novamente',
  'maintenance.copyright': '© 2026 PataCerta — Todos os direitos reservados',

  // --------------------------------------------------------- Error boundary
  'error.title': 'Algo correu mal',
  'error.fallback': 'Ocorreu um erro inesperado. Tente novamente.',
  'error.retry': 'Tentar novamente',

  // ------------------------------------------------------- Shared carousel
  'carousel.prev': 'Anterior',
  'carousel.next': 'Seguinte',
  'carousel.retry': 'Tentar novamente',
  'carousel.empty': 'Sem destaques de momento.',
  'carousel.badge': 'Destaque',

  // ------------------------------------------------------------ SearchBar
  'search.typeLabel': 'Tipo de pesquisa',
  'search.typeBreeders': 'Criadores',
  'search.typeServices': 'Serviços',
  'search.compactBreeders': 'Pesquisar criadores…',
  'search.compactServices': 'Pesquisar serviços…',
  'search.search': 'Pesquisar',
  'search.district': 'Distrito',
  'search.allDistricts': 'Todos os distritos',
  'search.breed': 'Raça',
  'search.allBreeds': 'Todas as raças',
  'search.what': 'O que procura',
  'search.placeholderServices': 'Serviço ou prestador…',
  'search.placeholderBreeders': 'Nome do criador…',
  'search.advanced': 'Pesquisa avançada',

  // ------------------------------------------------------------------ Home
  'home.metaTitle': 'Criadores Verificados e Serviços para Cães em Portugal',
  'home.metaDescription':
    'Directório de criadores de cães verificados (DGAV/LOP) e serviços para cães em Portugal. Simulador de raça, perfis transparentes e avaliações reais de tutores.',
  'home.heroEyebrow': '◆ Criadores e Serviços · Portugal',
  'home.heroTitleLine1': 'O portal dos',
  'home.heroTitleEm': 'patudos',
  'home.heroTitleLine2': 'em Portugal',
  'home.heroDesc':
    'Encontre criadores verificados ou serviços de confiança para o seu cão — passeios, pet-sitting, treino e muito mais. Curadoria rigorosa, contacto directo e informação clara para decidir bem.',
  'home.heroCtaSearch': 'Pesquisar criadores',
  'home.heroCtaServices': 'Ver serviços',
  'home.heroCtaRequest': 'Pedir um serviço',
  'home.heroTrust': 'Criadores verificados DGAV/LOP · Avaliações reais · Contacto directo',
  'home.manifestoAlt': 'Pastor Belga Malinois',
  'home.manifestoEyebrow': '— Manifesto',
  'home.manifestoQuote':
    '«Acreditamos que cuidar bem de um patudo começa em escolher bem — quem o cria, quem o passeia, quem o acompanha. Rigor, transparência e cuidado em cada passo.»',
  'home.searchAria': 'Pesquisar criadores e serviços',
  'home.featuredServicesEyebrow': '◆ Destaques · Serviços',
  'home.featuredServicesTitle': 'Serviços em foco',
  'home.featuredServicesError': 'Não foi possível carregar os serviços em destaque.',
  'home.featuredServicesEmpty': 'Sem serviços em destaque de momento.',
  'home.featuredServicesAll': 'Ver todos os serviços',
  'home.featuredBreedersAria': 'Criadores em foco',
  'home.featuredBreedersEyebrow': '◆ Destaques · Criadores',
  'home.featuredBreedersTitle': 'Criadores em foco',
  'home.featuredBreedersError': 'Não foi possível carregar os criadores em destaque.',
  'home.featuredBreedersEmpty': 'Sem criadores em destaque de momento.',
  'home.featuredBreedersAll': 'Ver todos os criadores',
  'home.cardNoPhoto': 'Sem fotografia',
  'home.cardRatingSrOne': 'Avaliação {rating} de 5, {count} avaliação',
  'home.cardRatingSrMany': 'Avaliação {rating} de 5, {count} avaliações',
  'home.simulatorEyebrow': '◆ Simulador de raça',
  'home.simulatorTitleBefore': 'Quer saber qual a raça',
  'home.simulatorTitleEm': 'mais compatível consigo',
  'home.simulatorTitleAfter': '?',
  'home.simulatorDesc':
    'Responda a 5 perguntas rápidas e descubra as raças que melhor encaixam no seu estilo de vida, espaço e rotina.',
  'home.simulatorBullet1': '5 perguntas simples',
  'home.simulatorBullet2': '2 minutos',
  'home.simulatorBullet3': 'Gratuito, sem registo',
  'home.simulatorCta': 'Começar simulador →',
  'home.simulatorNoteLabel': 'Nota:',
  'home.simulatorNote':
    'o simulador é apenas uma ferramenta de orientação. Cada cão é único e a escolha final deve ser feita em conjunto com criadores, veterinários ou associações de adopção.',
  'home.reviewsEyebrow': '◆ Prova social · Avaliações reais',
  'home.reviewsTitleBefore': 'Avaliações de quem já usou o',
  'home.reviewsTitleEm': 'PataCerta',
  'home.reviewsAvgLabel': 'Média de {avg} de 5 estrelas',
  'home.reviewsAvgText': '{avg} de 5',
  'home.reviewsCountOne': '1 avaliação de criadores e serviços',
  'home.reviewsCountMany': '{count} avaliações de criadores e serviços',
  'home.reviewsStarLabel': 'Avaliação {rating} de 5 estrelas',
  'home.reviewsTargetBreeder': 'Criador',
  'home.reviewsTargetService': 'Serviço',
  'home.pillarsEyebrow': '— O que nos distingue',
  'home.pillarsTitleBefore': 'Três princípios que nos guiam em',
  'home.pillarsTitleEm': 'cada verificação',
  'home.pillarsTitleAfter': '.',
  'home.pillar1Title': 'Verificação documental',
  'home.pillar1Desc':
    'Confirmamos registo DGAV, NIF e documentação de cada criador antes de aprovar o perfil. Sem exceções.',
  'home.pillar2Title': 'Transparência de linhagem',
  'home.pillar2Desc':
    'Progenitores identificados, histórico de ninhadas e testes de saúde visíveis para quem está interessado.',
  'home.pillar3Title': 'Comunicação directa',
  'home.pillar3Desc':
    'Mensagens privadas entre famílias e criadores, com moderação e respeito pelo bem-estar animal.',
  'home.servicesEyebrow': '◆ Serviços para patudos',
  'home.servicesTitleBefore': 'Profissionais de confiança,',
  'home.servicesTitleEm': 'perto de si',
  'home.servicesTitleAfter': '.',
  'home.servicesDesc':
    'Anúncios de prestadores verificados em Portugal. Pesquise por categoria, distrito ou proximidade — e fale directamente com quem vai cuidar do seu animal.',
  'home.categorySearch': 'Pesquisar',
  'home.category1Title': 'Passeios',
  'home.category1Desc':
    'Passeadores experientes para o dia-a-dia ou ocasiões pontuais. Horários flexíveis, encontros presenciais antes de começar.',
  'home.category2Title': 'Pet-sitting',
  'home.category2Desc':
    'Acompanhamento ao domicílio enquanto está fora. Alimentação, medicação, companhia — sem o stress de um canil.',
  'home.category3Title': 'Treino',
  'home.category3Desc':
    'Treinadores que trabalham obediência, comportamento e socialização — métodos de reforço positivo, sessões individuais ou em grupo.',
  'home.category4Title': 'Tosquia',
  'home.category4Desc':
    'Banhos, tosquias e cuidados de pelagem em salão ou ao domicílio. Profissionais que respeitam o ritmo do cão e explicam cada passo.',
  'home.category5Title': 'Pet hotel',
  'home.category5Desc':
    'Alojamento com supervisão enquanto está de viagem. Espaço próprio, rotina próxima da de casa e actualizações durante a estadia.',
  'home.category6Title': 'Visitas diárias',
  'home.category6Desc':
    'Visitas ao seu domicílio para alimentar, passear e fazer companhia — ideal para dias longos ou viagens curtas.',
  'home.servicesSoon': 'Em breve: veterinária, transporte e fotografia.',
  'home.servicesAll': 'Ver todos os serviços',
  'home.ctaEyebrow': '◆ Criadores e prestadores de serviços',
  'home.ctaTitleBefore': 'Faça parte de uma rede',
  'home.ctaTitleEm': 'criteriosa',
  'home.ctaTitleAfter': 'de profissionais portugueses.',
  'home.ctaDesc':
    'Visibilidade junto de famílias que procuram rigor, perfil curado e adesão gratuita.',
  'home.ctaJoin': 'Juntar-me à PataCerta',
  'home.ctaOffer': 'Oferecer serviços →',

  // ----------------------------------------------------------- BreedSlider
  'slider.regionLabel': 'Exemplos de raças compatíveis',
  'slider.roleDescription': 'carrossel',
  'slider.resultLabel': 'Exemplo de resultado',
  'slider.match': '{name} · {match}% de compatibilidade',
  'slider.prev': 'Raça anterior',
  'slider.next': 'Raça seguinte',
  'slider.tablist': 'Seleccionar raça',
  'slider.view': 'Ver {name}',

  // -------------------------------------------------------- API error codes
  'apiError.UNAUTHORIZED': 'A sessão expirou. Inicie sessão novamente.',
  'apiError.FORBIDDEN': 'Não tem permissão para realizar esta acção.',
  'apiError.NOT_FOUND': 'O recurso pedido não foi encontrado.',
  'apiError.BREEDER_NOT_FOUND': 'Criador não encontrado.',
  'apiError.SERVICE_NOT_FOUND': 'Serviço não encontrado.',
  'apiError.USER_NOT_FOUND': 'Utilizador não encontrado.',
  'apiError.VALIDATION_ERROR': 'Dados inválidos.',
  'apiError.PET_LIMIT_REACHED': 'Atingiu o limite de animais permitido.',
} as const

export type TranslationKey = keyof typeof pt

export const en: Record<TranslationKey, string> = {
  'nav.search': 'Search',
  'nav.blog': 'Blog',
  'nav.simulatorTop': 'Ideal',
  'nav.simulatorBottom': 'companion',
  'nav.publish': 'Publish',
  'nav.messages': 'Messages',
  'nav.dashboard': 'Dashboard',
  'nav.admin': 'Admin',
  'nav.logout': 'Log out',
  'nav.login': 'Log in',
  'nav.register': 'Join',
  'nav.openMenu': 'Open menu',
  'nav.closeMenu': 'Close menu',
  'badge.unreadOne': '1 unread message',
  'badge.unreadMany': '{count} unread messages',
  'badge.aggregateOne': '1 item to review',
  'badge.aggregateMany': '{count} items to review',

  'lang.switcherLabel': 'Language',
  'lang.ptAria': 'Português',
  'lang.enAria': 'English',

  'footer.established': 'Est. 2025 · Portugal',
  'footer.feedbackEyebrow': '◆ Your feedback',
  'footer.feedbackTitleA': 'Feedback &',
  'footer.feedbackTitleEm': 'suggestions',
  'footer.feedbackDesc':
    'Report a problem, suggest an improvement or share an idea. Every message is private: only the author and the team can read it.',
  'footer.feedbackCta': 'Give feedback',
  'footer.brandDesc':
    'Portugal’s portal for happy dogs — verified ethical breeders and trusted services, with rigour and transparency.',
  'footer.colPlatform': '— Platform',
  'footer.linkBreeders': 'Breeders',
  'footer.linkServices': 'Services',
  'footer.linkRequestService': 'Request a service',
  'footer.linkBlog': 'Blog',
  'footer.linkMap': 'Map',
  'footer.linkJoinBreeder': 'Join as a breeder',
  'footer.linkOfferServices': 'Offer services',
  'footer.colLegal': '— Legal',
  'footer.linkPrivacy': 'Privacy Policy',
  'footer.linkTerms': 'Terms of Use',
  'footer.linkPaymentTerms': 'Payment Terms',
  'footer.linkCookieSettings': 'Cookie settings',
  'footer.colContact': '— Contact',
  'footer.location': 'Lisbon, Portugal',
  'footer.socialNavLabel': 'Social networks',
  'footer.socialHeading': 'Social',
  'footer.socialAria': 'PataCerta on {network} — {handle}',
  'footer.copyright': '© {year} PataCerta — All rights reserved.',
  'footer.credit': 'Editorial design · Made in Portugal',
  'footer.adoptionTitle': '◆ Responsible adoption',
  'footer.adoptionHeadBefore': 'Buying from an ethical breeder is legitimate —',
  'footer.adoptionHeadEm': 'adopting too',
  'footer.adoptionHeadAfter': '.',
  'footer.adoptionBody':
    'Before looking for a breeder, consider visiting a rescue organisation. Many dogs waiting for a family match the same profile the simulator suggests — including puppies, purebreds and mixed breeds with excellent temperaments.',

  'consent.eyebrow': '◆ Privacy',
  'consent.title': 'Cookies and privacy',
  'consent.desc':
    'We use essential cookies to operate this site. With your permission, we also use cookies for statistics and personalised advertising.',
  'consent.learnMore': 'Learn more',
  'consent.customize': 'Customise',
  'consent.rejectOptional': 'Reject optional',
  'consent.acceptAll': 'Accept all',
  'consent.modalTitle': 'Cookie settings',
  'consent.modalIntro':
    'Choose which types of cookies you allow. You can change this decision at any time from the site footer.',
  'consent.catNecessaryTitle': 'Strictly necessary',
  'consent.catNecessaryDesc':
    'Essential cookies for the site to work (session, security, language preferences). They cannot be disabled.',
  'consent.catAnalyticsTitle': 'Statistics',
  'consent.catAnalyticsDesc':
    'Help us understand how the site is used, in aggregate and anonymously. They do not identify individual users.',
  'consent.catMarketingTitle': 'Marketing and advertising',
  'consent.catMarketingDesc':
    'Allow more relevant ads through Google AdSense. Without your consent, we only show generic ads.',
  'consent.cancel': 'Cancel',
  'consent.save': 'Save preferences',

  'notFound.title': 'Page not found',
  'notFound.desc': 'The page you are looking for does not exist or has been removed.',
  'notFound.cta': 'Back to home',

  'maintenance.title': 'PataCerta under maintenance',
  'maintenance.message': 'We are working to improve your experience. We will be back soon!',
  'maintenance.info': 'While you wait, follow us on social media for updates.',
  'maintenance.retry': 'Try again',
  'maintenance.copyright': '© 2026 PataCerta — All rights reserved',

  'error.title': 'Something went wrong',
  'error.fallback': 'An unexpected error occurred. Please try again.',
  'error.retry': 'Try again',

  'carousel.prev': 'Previous',
  'carousel.next': 'Next',
  'carousel.retry': 'Try again',
  'carousel.empty': 'Nothing featured at the moment.',
  'carousel.badge': 'Featured',

  'search.typeLabel': 'Search type',
  'search.typeBreeders': 'Breeders',
  'search.typeServices': 'Services',
  'search.compactBreeders': 'Search breeders…',
  'search.compactServices': 'Search services…',
  'search.search': 'Search',
  'search.district': 'District',
  'search.allDistricts': 'All districts',
  'search.breed': 'Breed',
  'search.allBreeds': 'All breeds',
  'search.what': 'What are you looking for',
  'search.placeholderServices': 'Service or provider…',
  'search.placeholderBreeders': 'Breeder name…',
  'search.advanced': 'Advanced search',

  'home.metaTitle': 'Verified Dog Breeders and Services in Portugal',
  'home.metaDescription':
    'Directory of verified dog breeders (DGAV/LOP) and dog services in Portugal. Breed simulator, transparent profiles and real reviews from dog owners.',
  'home.heroEyebrow': '◆ Breeders and Services · Portugal',
  'home.heroTitleLine1': 'The trusted portal for',
  'home.heroTitleEm': 'happy dogs',
  'home.heroTitleLine2': 'in Portugal',
  'home.heroDesc':
    'Find verified breeders or trusted services for your dog — walks, pet-sitting, training and much more. Rigorous curation, direct contact and clear information to help you decide well.',
  'home.heroCtaSearch': 'Browse breeders',
  'home.heroCtaServices': 'Explore services',
  'home.heroCtaRequest': 'Request a service',
  'home.heroTrust': 'DGAV/LOP-verified breeders · Real reviews · Direct contact',
  'home.manifestoAlt': 'Belgian Malinois',
  'home.manifestoEyebrow': '— Manifesto',
  'home.manifestoQuote':
    '“We believe caring well for a dog starts with choosing well — who breeds them, who walks them, who looks after them. Rigour, transparency and care at every step.”',
  'home.searchAria': 'Search breeders and services',
  'home.featuredServicesEyebrow': '◆ Featured · Services',
  'home.featuredServicesTitle': 'Featured services',
  'home.featuredServicesError': 'Unable to load featured services.',
  'home.featuredServicesEmpty': 'No featured services at the moment.',
  'home.featuredServicesAll': 'View all services',
  'home.featuredBreedersAria': 'Featured breeders',
  'home.featuredBreedersEyebrow': '◆ Featured · Breeders',
  'home.featuredBreedersTitle': 'Featured breeders',
  'home.featuredBreedersError': 'Unable to load featured breeders.',
  'home.featuredBreedersEmpty': 'No featured breeders at the moment.',
  'home.featuredBreedersAll': 'View all breeders',
  'home.cardNoPhoto': 'No photo',
  'home.cardRatingSrOne': 'Rated {rating} out of 5, {count} review',
  'home.cardRatingSrMany': 'Rated {rating} out of 5, {count} reviews',
  'home.simulatorEyebrow': '◆ Breed simulator',
  'home.simulatorTitleBefore': 'Want to know which breed is',
  'home.simulatorTitleEm': 'the best match for you',
  'home.simulatorTitleAfter': '?',
  'home.simulatorDesc':
    'Answer 5 quick questions and discover the breeds that best fit your lifestyle, space and routine.',
  'home.simulatorBullet1': '5 simple questions',
  'home.simulatorBullet2': '2 minutes',
  'home.simulatorBullet3': 'Free, no sign-up',
  'home.simulatorCta': 'Start simulator →',
  'home.simulatorNoteLabel': 'Note:',
  'home.simulatorNote':
    'the simulator is a guidance tool only. Every dog is unique and the final choice should be made together with breeders, vets or rescue organisations.',
  'home.reviewsEyebrow': '◆ Social proof · Real reviews',
  'home.reviewsTitleBefore': 'Reviews from people who have used',
  'home.reviewsTitleEm': 'PataCerta',
  'home.reviewsAvgLabel': 'Average {avg} out of 5 stars',
  'home.reviewsAvgText': '{avg} out of 5',
  'home.reviewsCountOne': '1 review from breeders and services',
  'home.reviewsCountMany': '{count} reviews from breeders and services',
  'home.reviewsStarLabel': 'Rated {rating} out of 5 stars',
  'home.reviewsTargetBreeder': 'Breeder',
  'home.reviewsTargetService': 'Service',
  'home.pillarsEyebrow': '— What sets us apart',
  'home.pillarsTitleBefore': 'Three principles guide us in',
  'home.pillarsTitleEm': 'every verification',
  'home.pillarsTitleAfter': '.',
  'home.pillar1Title': 'Documentary verification',
  'home.pillar1Desc':
    'We confirm DGAV registration, tax number and documentation for every breeder before approving the profile. No exceptions.',
  'home.pillar2Title': 'Lineage transparency',
  'home.pillar2Desc':
    'Identified parents, litter history and health tests visible to anyone interested.',
  'home.pillar3Title': 'Direct communication',
  'home.pillar3Desc':
    'Private messages between families and breeders, moderated with respect for animal welfare.',
  'home.servicesEyebrow': '◆ Services for happy dogs',
  'home.servicesTitleBefore': 'Trusted professionals,',
  'home.servicesTitleEm': 'close to you',
  'home.servicesTitleAfter': '.',
  'home.servicesDesc':
    'Listings from verified providers in Portugal. Search by category, district or proximity — and talk directly to whoever will look after your animal.',
  'home.categorySearch': 'Search',
  'home.category1Title': 'Walks',
  'home.category1Desc':
    'Experienced walkers for everyday outings or occasional needs. Flexible schedules, in-person meet-ups before starting.',
  'home.category2Title': 'Pet-sitting',
  'home.category2Desc':
    'Care at your home while you are away. Feeding, medication, company — without the stress of a kennel.',
  'home.category3Title': 'Training',
  'home.category3Desc':
    'Trainers working on obedience, behaviour and socialisation — positive reinforcement methods, individual or group sessions.',
  'home.category4Title': 'Grooming',
  'home.category4Desc':
    'Baths, clips and coat care at a salon or at home. Professionals who respect the dog’s pace and explain every step.',
  'home.category5Title': 'Pet hotel',
  'home.category5Desc':
    'Supervised boarding while you travel. Their own space, a routine close to home and updates during the stay.',
  'home.category6Title': 'Daily visits',
  'home.category6Desc':
    'Visits to your home to feed, walk and keep company — ideal for long days or short trips.',
  'home.servicesSoon': 'Coming soon: veterinary care, transport and photography.',
  'home.servicesAll': 'View all services',
  'home.ctaEyebrow': '◆ Breeders and service providers',
  'home.ctaTitleBefore': 'Be part of a',
  'home.ctaTitleEm': 'curated',
  'home.ctaTitleAfter': 'network of Portuguese professionals.',
  'home.ctaDesc':
    'Visibility with families looking for rigour, a curated profile and free membership.',
  'home.ctaJoin': 'Join PataCerta',
  'home.ctaOffer': 'Offer services →',

  'slider.regionLabel': 'Example compatible breeds',
  'slider.roleDescription': 'carousel',
  'slider.resultLabel': 'Example result',
  'slider.match': '{name} · {match}% match',
  'slider.prev': 'Previous breed',
  'slider.next': 'Next breed',
  'slider.tablist': 'Select breed',
  'slider.view': 'View {name}',

  'apiError.UNAUTHORIZED': 'Your session has expired. Please log in again.',
  'apiError.FORBIDDEN': 'You do not have permission to perform this action.',
  'apiError.NOT_FOUND': 'The requested resource was not found.',
  'apiError.BREEDER_NOT_FOUND': 'Breeder not found.',
  'apiError.SERVICE_NOT_FOUND': 'Service not found.',
  'apiError.USER_NOT_FOUND': 'User not found.',
  'apiError.VALIDATION_ERROR': 'Invalid data.',
  'apiError.PET_LIMIT_REACHED': 'You have reached the maximum number of pets allowed.',
}

export const dictionaries: Record<Locale, Record<TranslationKey, string>> = { pt, en }

/**
 * Traduz uma chave com interpolação `{var}`. Se a chave não existir no
 * dicionário pedido (ex.: runtime com chave dinâmica), cai no PT; se também
 * não existir, devolve a própria chave (nunca lança).
 */
export function translate(
  locale: Locale,
  key: TranslationKey | string,
  vars?: Record<string, string | number>,
): string {
  const dict = dictionaries[locale] ?? pt
  const template =
    (dict as Record<string, string>)[key] ?? (pt as Record<string, string>)[key] ?? key
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = vars[name]
    return value === undefined ? `{${name}}` : String(value)
  })
}

/** Mensagem traduzida para um código de erro da API (ou `null` se desconhecido). */
export function translateApiError(code: string | null | undefined, locale: Locale): string | null {
  if (!code) return null
  const key = `apiError.${code}`
  if (key in pt) return translate(locale, key)
  // Sufixo `_NOT_FOUND` genérico (ex.: POST_NOT_FOUND)
  if (code.endsWith('_NOT_FOUND')) return translate(locale, 'apiError.NOT_FOUND')
  return null
}

/** Formata um preço em cêntimos com `Intl` no locale indicado (moeda EUR). */
export function formatCurrency(cents: number, locale: Locale): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: 'currency',
    currency: 'EUR',
  }).format(cents / 100)
}

/** Formata uma data com `Intl` no locale indicado (default: data longa). */
export function formatDateIntl(
  date: string | number | Date,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' },
): string {
  const value = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(value.getTime())) return ''
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], options).format(value)
}
