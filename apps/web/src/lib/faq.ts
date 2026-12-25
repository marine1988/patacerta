/**
 * Perguntas frequentes da PataCerta — FONTE ÚNICA (PT e EN).
 *
 * Consumido por:
 *  - `pages/legal/FaqPage.tsx` (página `/perguntas-frequentes` e `/en/faq`,
 *    incluindo o JSON-LD `FAQPage`);
 *  - o gerador do `llms-full.txt` (plugin de build em `vite.config.ts`), que
 *    precisa do mesmo texto integral sem passar pelo browser.
 *
 * As perguntas foram escolhidas por representarem dúvidas reais de tutores,
 * cobrirem as entidades principais (criador verificado, DGAV, CPC, FCI) e
 * terem respostas curtas, factuais e citáveis (~150–300 caracteres).
 */

export interface FaqEntry {
  question: string
  answer: string
}

export const FAQS: FaqEntry[] = [
  {
    question: 'O que é a PataCerta?',
    answer:
      'A PataCerta é um directório online que liga tutores a criadores de cães verificados e a prestadores de serviços para cães — treino, banhos, alojamento e transporte — em Portugal. Todos os profissionais apresentam documentação validada.',
  },
  {
    question: 'O que significa "criador verificado" na PataCerta?',
    answer:
      'Um criador verificado apresentou documentação válida (NIF, número DGAV — Direção-Geral de Alimentação e Veterinária — quando aplicável, e dados do canil) que foi revista pela equipa da PataCerta. A verificação confirma a documentação no momento da submissão; não é uma certificação de qualidade.',
  },
  {
    question: 'Como verifico se um criador é legal em Portugal?',
    answer:
      'Em Portugal, os criadores que vendem ninhadas têm de estar registados na DGAV e ter NIF de actividade. Pode pedir o número DGAV ao criador e confirmá-lo no portal oficial. Na PataCerta, o selo «verificado» indica que esses dados foram apresentados.',
  },
  {
    question: 'A PataCerta cobra alguma comissão na compra de um cão?',
    answer:
      'Não. A PataCerta é apenas um directório que liga tutores a criadores e a prestadores de serviços. Toda a transacção é feita directamente entre as partes, sem intermediação financeira da plataforma.',
  },
  {
    question: 'Posso publicar um anúncio na PataCerta gratuitamente?',
    answer:
      'Sim. Criar conta, publicar o perfil de criador e anunciar serviços é gratuito. Os destaques pagos no simulador de raça são opcionais e servem apenas para dar mais visibilidade ao perfil.',
  },
  {
    question: 'Como avalio um criador ou um serviço?',
    answer:
      'Depois de contactar um criador ou um prestador através da PataCerta e de trocarem algumas mensagens, passa a poder deixar uma avaliação pública de 1 a 5 estrelas, com comentário. Só é possível avaliar quem contactou, para que as avaliações correspondam a experiências reais.',
  },
  {
    question: 'O que é o CPC e a FCI?',
    answer:
      'O CPC (Clube Português de Canicultura) é a entidade nacional reconhecida pela FCI (Fédération Cynologique Internationale) para o registo de pedigrees em Portugal. A filiação nestas entidades é um indicador de seriedade na criação selectiva, mas não é obrigatória.',
  },
  {
    question: 'A PataCerta apoia adopção?',
    answer:
      'A PataCerta centra-se em criadores responsáveis e em serviços para cães. Apoiamos a adopção responsável e recomendamos sempre considerar as associações de protecção animal antes de comprar. Estamos a estudar formas de integrar a adopção na plataforma numa fase futura.',
  },
  {
    question: 'Como contacto um criador ou anunciante?',
    answer:
      'Cada perfil de criador e cada anúncio de serviço tem um botão «Enviar mensagem» que abre uma conversa interna na PataCerta. Não partilhamos contactos directos sem o seu consentimento.',
  },
  {
    question: 'Os meus dados pessoais estão seguros?',
    answer:
      'Sim. A PataCerta cumpre o RGPD: consulte a nossa Política de Privacidade para saber que dados recolhemos, com quem os partilhamos e como exercer os seus direitos (acesso, rectificação, eliminação).',
  },
]

export const FAQS_EN: FaqEntry[] = [
  {
    question: 'What is PataCerta?',
    answer:
      'PataCerta is an online directory that connects owners with verified dog breeders and dog service providers — training, grooming, boarding and transport — in Portugal. Every professional submits documentation that is checked.',
  },
  {
    question: 'What does "verified breeder" mean on PataCerta?',
    answer:
      'A verified breeder has submitted valid documentation (tax number NIF, DGAV — the Portuguese food and veterinary authority — number where applicable, and kennel details) which has been reviewed by the PataCerta team. Verification confirms the documentation at the time of submission; it is not a quality certification.',
  },
  {
    question: 'How do I check whether a breeder is legal in Portugal?',
    answer:
      'In Portugal, breeders selling litters must be registered with DGAV and hold a valid tax number. You can ask the breeder for their DGAV number and confirm it on the official portal. On PataCerta, the "verified" badge means that this information was submitted.',
  },
  {
    question: 'Does PataCerta charge any commission on buying a dog?',
    answer:
      'No. PataCerta is only a directory connecting owners with breeders and service providers. The entire transaction takes place directly between the parties, with no financial intermediation by the platform.',
  },
  {
    question: 'Can I list on PataCerta for free?',
    answer:
      'Yes. Creating an account, publishing a breeder profile and listing services are free. Paid featured slots in the breed simulator are optional and only give the profile more visibility.',
  },
  {
    question: 'How do I review a breeder or a service?',
    answer:
      'After contacting a breeder or provider through PataCerta and exchanging a few messages, you can leave a public 1 to 5-star review with a comment. You can only review someone you have contacted, so that reviews reflect real experiences.',
  },
  {
    question: 'What are the CPC and the FCI?',
    answer:
      'The CPC (Portuguese Kennel Club) is the national body recognised by the FCI (Fédération Cynologique Internationale) for pedigree registration in Portugal. Membership of these bodies is an indicator of seriousness in selective breeding, but it is not mandatory.',
  },
  {
    question: 'Does PataCerta support adoption?',
    answer:
      'PataCerta focuses on responsible breeders and dog services. We support responsible adoption and always recommend considering animal welfare charities before buying. We are studying ways to integrate adoption into the platform in a future phase.',
  },
  {
    question: 'How do I contact a breeder or advertiser?',
    answer:
      'Every breeder profile and service listing has a "Send message" button that opens an internal conversation on PataCerta. We do not share direct contact details without your consent.',
  },
  {
    question: 'Is my personal data safe?',
    answer:
      'Yes. PataCerta complies with the GDPR: see our Privacy Policy to learn what data we collect, who we share it with and how to exercise your rights (access, rectification, erasure).',
  },
]
