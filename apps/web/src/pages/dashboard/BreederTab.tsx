import { useState, useEffect, useRef, type FormEvent, type ChangeEvent } from 'react'
import { useLocalizedNavigate, useLocale } from '../../i18n/LocaleContext'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { extractApiError } from '../../lib/errors'
import { useAuth } from '../../hooks/useAuth'
import { useBreeds, useDistricts, useMunicipalities } from '../../lib/useLookups'
import {
  Card,
  Badge,
  Button,
  Input,
  Select,
  Spinner,
  Skeleton,
  Modal,
  Accordion,
  AccordionSection,
  ImageFallback,
  useConfirm,
} from '../../components/ui'
import { VerificationBadge } from '../../components/shared/VerificationBadge'
import { PhotoGalleryManager } from '../../components/shared/PhotoGalleryManager'
import { BreedMultiCombobox } from '../../components/shared/BreedMultiCombobox'
import { breederProfileSchema, updateBreederProfileSchema } from '@patacerta/shared'
interface BreederPhoto {
  id: number
  url: string
  caption: string | null
  sortOrder: number
}

interface BreederProfile {
  id: number
  businessName: string
  nif: string
  dgavNumber: string
  website: string
  phone: string
  description: string
  status: string
  districtId: number | null
  municipalityId: number | null
  verificationDocs: VerificationDoc[]
  photos?: BreederPhoto[]
  // Apresentacao publica
  youtubeVideoId?: string | null
  // Reconhecimentos oficiais
  cpcMember?: boolean
  fciAffiliated?: boolean
  // Incluido com cada cachorro
  vetCheckup?: boolean
  microchip?: boolean
  vaccinations?: boolean
  lopRegistry?: boolean
  kennelName?: boolean
  salesInvoice?: boolean
  food?: boolean
  initialTraining?: boolean
  // Recolha
  pickupInPerson?: boolean
  deliveryByCar?: boolean
  deliveryByPlane?: boolean
  pickupNotes?: string | null
  // Racas
  breeds?: Array<{
    breed: { id: number; nameSlug: string; namePt: string; fciGroup: string | null }
  }>
  otherBreedsNote?: string | null
}

interface VerificationDoc {
  id: number
  docType: string
  fileName: string
  status: string
}

export function BreederTab() {
  const { t, locale } = useLocale()
  const queryClient = useQueryClient()

  const fieldLabel = (path: unknown): string => {
    const key = `dash.field.${String(path ?? '')}`
    const tr = t(key)
    return tr === key ? String(path ?? '') : tr
  }

  const { data: breeder, isLoading } = useQuery<BreederProfile>({
    queryKey: ['breeder-profile'],
    queryFn: () => api.get('/breeders/me/profile').then((r) => r.data),
  })

  const { data: districts } = useDistricts()

  const { data: breedsCatalog } = useBreeds()

  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({
    businessName: '',
    nif: '',
    dgavNumber: '',
    website: '',
    phone: '',
    description: '',
    districtId: '',
    municipalityId: '',
    youtubeVideoId: '',
    cpcMember: false,
    fciAffiliated: false,
    vetCheckup: false,
    microchip: false,
    vaccinations: false,
    lopRegistry: false,
    kennelName: false,
    salesInvoice: false,
    food: false,
    initialTraining: false,
    pickupInPerson: true,
    deliveryByCar: false,
    deliveryByPlane: false,
    pickupNotes: '',
    breedIds: [] as number[],
    hasOtherBreeds: false,
    otherBreedsNote: '',
  })
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Snapshot do form no momento em que entrou em edicao — usado para
  // detectar unsaved changes ao Cancelar e avisar o utilizador antes
  // de perder o trabalho. Comparamos via JSON.stringify (todos os
  // campos sao primitivos ou arrays de numeros, por isso a serializacao
  // e determinista o suficiente para igualdade estrutural).
  const editBaselineRef = useRef<string | null>(null)
  useEffect(() => {
    if (editing) {
      editBaselineRef.current = JSON.stringify(form)
    } else {
      editBaselineRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  function isFormDirty(): boolean {
    if (editBaselineRef.current === null) return false
    return JSON.stringify(form) !== editBaselineRef.current
  }

  // beforeunload: avisa o utilizador se tentar fechar a aba/refrescar
  // com alteracoes nao guardadas. O texto custom e' ignorado pelos
  // browsers modernos — mostram a sua propria string genérica.
  useEffect(() => {
    if (!editing) return
    const handler = (e: BeforeUnloadEvent) => {
      if (isFormDirty()) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, form])

  // Sem perfil ainda? Abre directamente em modo "criar" (form aberto).
  // Ja tem perfil? Mostra a vista de status; o utilizador clica "Editar"
  // para entrar no formulario.
  useEffect(() => {
    if (!isLoading && !breeder) {
      setEditing(true)
    }
  }, [isLoading, breeder])

  const [uploadDocType, setUploadDocType] = useState('DGAV')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploadMsg, setUploadMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  )

  // Galeria do criador
  const photoInputRef = useRef<HTMLInputElement>(null)
  const [photoMsg, setPhotoMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const MAX_BREEDER_PHOTOS = 10
  // Limites espelham o backend (breeders.controller.ts L421, verification.controller.ts L38).
  // Validar no cliente evita upload longo que so falha no servidor.
  const MAX_PHOTO_BYTES = 2 * 1024 * 1024 // 2 MB
  const MAX_DGAV_BYTES = 5 * 1024 * 1024 // 5 MB
  const [confirm, confirmDialog] = useConfirm()

  // Modo "criar perfil" — fotos e DGAV são submetidos no mesmo fluxo
  // do formulário (single submit). Capturamos os ficheiros aqui para
  // depois fazer upload sequencial após criar o breeder.
  const pendingPhotosRef = useRef<HTMLInputElement>(null)
  const pendingDgavRef = useRef<HTMLInputElement>(null)
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([])
  const [pendingDgavFile, setPendingDgavFile] = useState<File | null>(null)
  // URLs de preview para as fotos pendentes. Geridos via useEffect para
  // garantir cleanup (URL.revokeObjectURL) e evitar memory leaks.
  const [pendingPhotoUrls, setPendingPhotoUrls] = useState<string[]>([])
  // IDs das fotos cuja miniatura já carregou no <img> — usado para
  // mostrar spinner por foto enquanto o browser processa.
  const [loadedThumbs, setLoadedThumbs] = useState<Set<number>>(new Set())

  useEffect(() => {
    const urls = pendingPhotos.map((f) => URL.createObjectURL(f))
    setPendingPhotoUrls(urls)
    setLoadedThumbs(new Set())
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [pendingPhotos])

  const isLocked = breeder?.status === 'VERIFIED' || breeder?.status === 'PENDING_VERIFICATION'

  useEffect(() => {
    if (breeder) {
      setForm({
        businessName: breeder.businessName ?? '',
        nif: breeder.nif ?? '',
        dgavNumber: breeder.dgavNumber ?? '',
        website: breeder.website ?? '',
        phone: breeder.phone ?? '',
        description: breeder.description ?? '',
        districtId: breeder.districtId ? String(breeder.districtId) : '',
        municipalityId: breeder.municipalityId ? String(breeder.municipalityId) : '',
        youtubeVideoId: breeder.youtubeVideoId ?? '',
        cpcMember: breeder.cpcMember ?? false,
        fciAffiliated: breeder.fciAffiliated ?? false,
        vetCheckup: breeder.vetCheckup ?? false,
        microchip: breeder.microchip ?? false,
        vaccinations: breeder.vaccinations ?? false,
        lopRegistry: breeder.lopRegistry ?? false,
        kennelName: breeder.kennelName ?? false,
        salesInvoice: breeder.salesInvoice ?? false,
        food: breeder.food ?? false,
        initialTraining: breeder.initialTraining ?? false,
        pickupInPerson: breeder.pickupInPerson ?? true,
        deliveryByCar: breeder.deliveryByCar ?? false,
        deliveryByPlane: breeder.deliveryByPlane ?? false,
        pickupNotes: breeder.pickupNotes ?? '',
        breedIds: (breeder.breeds ?? []).map((b) => b.breed.id),
        hasOtherBreeds: Boolean(
          breeder.otherBreedsNote && breeder.otherBreedsNote.trim().length > 0,
        ),
        otherBreedsNote: breeder.otherBreedsNote ?? '',
      })
    }
  }, [breeder])

  const { data: municipalities } = useMunicipalities(form.districtId)

  const saveMutation = useMutation({
    // Cria ou actualiza consoante ja existir perfil. O endpoint POST /breeders
    // valida com breederProfileSchema (mais estrito); PATCH /breeders/me usa
    // updateBreederProfileSchema (parcial).
    mutationFn: (data: Record<string, unknown>) =>
      breeder ? api.patch('/breeders/me', data) : api.post('/breeders', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['breeder-profile'] })
      queryClient.invalidateQueries({ queryKey: ['breeder-profile-probe'] })
      setEditing(false)
      setMsg({
        type: 'success',
        text: breeder ? t('dash.breeder.updated') : t('dash.breeder.created'),
      })
    },
    onError: (err) => {
      setMsg({
        type: 'error',
        text: extractApiError(
          err,
          breeder ? t('dash.breeder.updateError') : t('dash.breeder.createError'),
        ),
      })
    },
  })

  const uploadMutation = useMutation({
    mutationFn: (formData: FormData) =>
      api.post('/verification/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['breeder-profile'] })
      setUploadMsg({ type: 'success', text: t('dash.breeder.docUploaded') })
      if (fileInputRef.current) fileInputRef.current.value = ''
    },
    onError: (err) => {
      setUploadMsg({ type: 'error', text: extractApiError(err, t('dash.breeder.docUploadError')) })
    },
  })

  const deleteDocMutation = useMutation({
    mutationFn: (docId: number) => api.delete(`/verification/${docId}`),
    onSuccess: () => {
      setUploadMsg(null)
      queryClient.invalidateQueries({ queryKey: ['breeder-profile'] })
    },
    onError: (err) => {
      setUploadMsg({ type: 'error', text: extractApiError(err, t('dash.breeder.docDeleteError')) })
    },
  })

  const submitVerificationMutation = useMutation({
    mutationFn: () => api.post('/breeders/me/submit-verification'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['breeder-profile'] })
      setMsg({ type: 'success', text: t('dash.breeder.submitted') })
    },
    onError: (err) => {
      setMsg({ type: 'error', text: extractApiError(err, t('dash.breeder.submitError')) })
    },
  })

  // Eliminar perfil de criador (apenas quando status != VERIFIED).
  // Apaga em cascata fotos, documentos, raças, etc; user volta a OWNER.
  const navigate = useLocalizedNavigate()
  const { user, updateUser } = useAuth()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const deleteProfileMutation = useMutation({
    mutationFn: () => api.delete('/breeders/me'),
    onSuccess: async () => {
      // Refresca user (role mudou) e limpa caches do perfil + probe
      // (a probe controla a presença da tab "Criador"). Buscamos o
      // role efectivo do servidor — o servidor pode despromover para
      // SERVICE_PROVIDER (se ainda tiver servicos) ou OWNER; uma
      // suposicao optimistica acabava por errar metade dos casos.
      queryClient.removeQueries({ queryKey: ['breeder-profile'] })
      queryClient.removeQueries({ queryKey: ['breeder-profile-probe'] })
      queryClient.invalidateQueries({ queryKey: ['breeder-profile-probe'] })
      try {
        const me = await api.get('/users/me')
        if (me.data && user) {
          updateUser({ ...user, ...(me.data as Partial<typeof user>) })
        }
      } catch {
        // Se o /users/me falhar, ficamos com o user em cache; o proximo
        // mount re-hidrata. Nao bloqueia o flow de delete.
      }
      setDeleteOpen(false)
      navigate('/area-pessoal')
    },
    onError: (err: unknown) => {
      setDeleteError(extractApiError(err, t('dash.breeder.deleteError')))
    },
  })

  // Galeria — uploads, delete, reorder
  const uploadPhotosMutation = useMutation({
    mutationFn: (formData: FormData) =>
      api.post('/breeders/me/photos', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['breeder-profile'] })
      setPhotoMsg({ type: 'success', text: t('dash.breeder.photosUploaded') })
      if (photoInputRef.current) photoInputRef.current.value = ''
    },
    onError: (err) => {
      setPhotoMsg({
        type: 'error',
        text: extractApiError(err, t('dash.breeder.photosUploadError')),
      })
    },
  })

  const deletePhotoMutation = useMutation({
    mutationFn: (photoId: number) => api.delete(`/breeders/me/photos/${photoId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['breeder-profile'] })
    },
    onError: (err) => {
      setPhotoMsg({ type: 'error', text: extractApiError(err, t('dash.breeder.photoDeleteError')) })
    },
  })

  const reorderPhotosMutation = useMutation({
    mutationFn: (photoIds: number[]) => api.patch('/breeders/me/photos/reorder', { photoIds }),
    onMutate: async (photoIds) => {
      await queryClient.cancelQueries({ queryKey: ['breeder-profile'] })
      const previous = queryClient.getQueryData<BreederProfile>(['breeder-profile'])
      if (previous?.photos) {
        const map = new Map(previous.photos.map((p) => [p.id, p]))
        const reordered = photoIds
          .map((id, idx) => {
            const p = map.get(id)
            return p ? { ...p, sortOrder: idx } : null
          })
          .filter((p): p is BreederPhoto => p !== null)
        queryClient.setQueryData<BreederProfile>(['breeder-profile'], {
          ...previous,
          photos: reordered,
        })
      }
      return { previous }
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['breeder-profile'], context.previous)
      }
      setPhotoMsg({
        type: 'error',
        text: extractApiError(err, t('dash.breeder.photoReorderError')),
      })
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['breeder-profile'] })
    },
  })

  function handleUploadPhotos(e: ChangeEvent<HTMLInputElement>) {
    setPhotoMsg(null)
    const files = e.target.files
    if (!files || files.length === 0) return
    const existing = breeder?.photos?.length ?? 0
    if (existing + files.length > MAX_BREEDER_PHOTOS) {
      setPhotoMsg({
        type: 'error',
        text: t('dash.breeder.maxPhotos', { max: MAX_BREEDER_PHOTOS, existing }),
      })
      return
    }
    const arr = Array.from(files)
    const tooLarge = arr.find((f) => f.size > MAX_PHOTO_BYTES)
    if (tooLarge) {
      setPhotoMsg({
        type: 'error',
        text: t('dash.photos.tooLarge', { name: tooLarge.name }),
      })
      // Limpa o input para permitir reescolher o mesmo ficheiro depois de reduzir.
      if (e.target) e.target.value = ''
      return
    }
    const fd = new FormData()
    arr.forEach((f) => fd.append('photos', f))
    uploadPhotosMutation.mutate(fd)
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setMsg(null)
    const otherBreedsNote = form.hasOtherBreeds ? form.otherBreedsNote.trim() || null : null
    if (form.breedIds.length === 0 && !otherBreedsNote) {
      setMsg({
        type: 'error',
        text: t('dash.breeder.minBreed'),
      })
      return
    }
    // No modo "criar" os campos abaixo são obrigatórios.
    if (!breeder) {
      const requiredMissing: string[] = []
      if (!form.businessName.trim()) requiredMissing.push(t('dash.breeder.reqBusinessName'))
      if (!form.nif.trim()) requiredMissing.push(t('dash.breeder.reqNif'))
      if (!form.dgavNumber.trim()) requiredMissing.push(t('dash.breeder.reqDgavNumber'))
      if (!form.districtId) requiredMissing.push(t('dash.breeder.reqDistrict'))
      if (!form.municipalityId) requiredMissing.push(t('dash.breeder.reqMunicipality'))
      if (form.description.trim().length < 80)
        requiredMissing.push(t('dash.breeder.reqDescription'))
      if (pendingPhotos.length === 0) requiredMissing.push(t('dash.breeder.reqPhoto'))
      if (!pendingDgavFile) requiredMissing.push(t('dash.breeder.reqDgavDoc'))
      if (requiredMissing.length > 0) {
        setMsg({
          type: 'error',
          text: t('dash.breeder.missingFields', { fields: requiredMissing.join(', ') }),
        })
        return
      }
    }

    const payload = {
      businessName: form.businessName.trim(),
      nif: form.nif.trim(),
      dgavNumber: form.dgavNumber.trim(),
      website: form.website.trim() || undefined,
      phone: form.phone.trim() || undefined,
      description: form.description.trim() || undefined,
      districtId: form.districtId ? Number(form.districtId) : undefined,
      municipalityId: form.municipalityId ? Number(form.municipalityId) : undefined,
      youtubeVideoId: form.youtubeVideoId.trim() || undefined,
      cpcMember: form.cpcMember,
      fciAffiliated: form.fciAffiliated,
      vetCheckup: form.vetCheckup,
      microchip: form.microchip,
      vaccinations: form.vaccinations,
      lopRegistry: form.lopRegistry,
      kennelName: form.kennelName,
      salesInvoice: form.salesInvoice,
      food: form.food,
      initialTraining: form.initialTraining,
      pickupInPerson: form.pickupInPerson,
      deliveryByCar: form.deliveryByCar,
      deliveryByPlane: form.deliveryByPlane,
      pickupNotes: form.pickupNotes.trim() || undefined,
      breedIds: form.breedIds,
      otherBreedsNote: otherBreedsNote ?? undefined,
    }

    // Validação completa via schema partilhado (consistente com backend).
    // Em modo "criar" usamos o estrito; em "editar" o parcial.
    const schema = breeder ? updateBreederProfileSchema : breederProfileSchema
    const parsed = schema.safeParse(payload)
    if (!parsed.success) {
      // Mostra todos os erros (até 5) em vez de só o primeiro — caso
      // contrário o utilizador corrige um campo, faz Submit, vê outro
      // erro, corrige, etc. Frustrante. Truncamos a 5 para a mensagem
      // não explodir visualmente.
      const messages = parsed.error.issues
        .slice(0, 5)
        .map((e) =>
          locale === 'en'
            ? t('dash.validation.checkField', { field: fieldLabel(e.path[0]) })
            : e.message,
        )
      const more = parsed.error.issues.length > 5 ? ` (+${parsed.error.issues.length - 5})` : ''
      setMsg({ type: 'error', text: messages.join(' • ') + more })
      return
    }

    // Usar directamente o payload validado pelo Zod. As transformações
    // (e.g. youtubeVideoIdSchema converte URL completo em ID de 11
    // chars) ficariam perdidas se reconstruíssemos o objecto a partir
    // de form.* — o backend rejeitaria com 400 mesmo depois do FE
    // dizer "ok". O endpoint actual aceita o que o schema valida; null
    // só é necessário para o caso explícito de location, que tratamos
    // a seguir.
    const finalPayload: Record<string, unknown> = { ...parsed.data }
    // location pode vir undefined (omit) ou number (set). FE não permite
    // "limpar" estes campos via PATCH (ambos são obrigatórios), por isso
    // sem tratamento adicional. breedIds idem — sempre array.
    // otherBreedsNote: garantir que vazio vira null em vez de undefined
    // para "limpar" o campo no PATCH.
    if (otherBreedsNote === null) finalPayload.otherBreedsNote = null

    if (!breeder) {
      // Fluxo "criar perfil" — cria breeder, depois faz upload sequencial
      // das fotos e do documento DGAV. Tudo dentro do mesmo submit.
      try {
        await saveMutation.mutateAsync(finalPayload)
        // Upload fotos
        if (pendingPhotos.length > 0) {
          const fd = new FormData()
          pendingPhotos.forEach((f) => fd.append('photos', f))
          await api.post('/breeders/me/photos', fd, {
            headers: { 'Content-Type': 'multipart/form-data' },
          })
        }
        // Upload DGAV
        if (pendingDgavFile) {
          const fd = new FormData()
          fd.append('file', pendingDgavFile)
          fd.append('docType', 'DGAV')
          await api.post('/verification/upload', fd, {
            headers: { 'Content-Type': 'multipart/form-data' },
          })
        }
        // Limpa estado pendente e refresca cache para aparecer galeria/docs
        setPendingPhotos([])
        setPendingDgavFile(null)
        if (pendingPhotosRef.current) pendingPhotosRef.current.value = ''
        if (pendingDgavRef.current) pendingDgavRef.current.value = ''
        queryClient.invalidateQueries({ queryKey: ['breeder-profile'] })
        setMsg({
          type: 'success',
          text: t('dash.breeder.createdWithFiles'),
        })
      } catch (err) {
        setMsg({
          type: 'error',
          text: extractApiError(err, t('dash.breeder.createFilesError')),
        })
      }
      return
    }

    saveMutation.mutate(finalPayload)
  }

  function handleUpload(e: FormEvent) {
    e.preventDefault()
    setUploadMsg(null)
    const file = fileInputRef.current?.files?.[0]
    if (!file) {
      setUploadMsg({ type: 'error', text: t('dash.breeder.selectFile') })
      return
    }
    if (file.size > MAX_DGAV_BYTES) {
      setUploadMsg({
        type: 'error',
        text: t('dash.breeder.dgavTooLarge', { name: file.name }),
      })
      return
    }
    const fd = new FormData()
    fd.append('file', file)
    fd.append('docType', uploadDocType)
    uploadMutation.mutate(fd)
  }

  if (isLoading) {
    return (
      <div className="space-y-6 py-4" aria-busy="true" aria-label={t('dash.breeder.loading')}>
        {/* Header */}
        <div className="flex items-center gap-4">
          <Skeleton height="h-20" width="w-20" rounded="rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton height="h-6" width="w-1/2" />
            <Skeleton height="h-4" width="w-1/3" />
          </div>
        </div>
        {/* Form sections */}
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="space-y-3 rounded-lg border border-line/60 p-4">
            <Skeleton height="h-5" width="w-40" />
            <Skeleton height="h-10" width="w-full" />
            <Skeleton height="h-10" width="w-full" />
            <Skeleton height="h-20" width="w-full" />
          </div>
        ))}
      </div>
    )
  }

  // Sem perfil de criador ainda — entramos directos em modo "criar".
  // O resto do tab (Status, Galeria, Documentos, Eliminar) so aparece
  // depois do perfil ser criado.
  const noProfile = !breeder

  const docTypeOptions = [{ value: 'DGAV', label: t('dash.breeder.docTypeDgav') }]

  const docStatusVariant: Record<string, 'green' | 'yellow' | 'red' | 'gray'> = {
    PENDING: 'yellow',
    APPROVED: 'green',
    REJECTED: 'red',
  }

  const docStatusKey: Record<string, string> = {
    PENDING: 'verification.PENDING',
    APPROVED: 'verification.APPROVED',
    REJECTED: 'verification.REJECTED',
  }

  // Quando o criador ainda não está verificado (DRAFT, PENDING_VERIFICATION
  // ou SUSPENDED), todo o conteúdo de gestão (galeria + documentos) é
  // colapsado para dentro do modo Editar para reduzir clutter na vista
  // pública do dashboard. Adicionamos um botão Eliminar ao lado do
  // Editar nesses estados.
  const isUnverified = breeder ? breeder.status !== 'VERIFIED' : true

  // Galeria + Documentos extraídos para variáveis para que possam ser
  // renderizados ou fora dos cards (status VERIFIED) ou dentro do
  // formulário Editar (status não-verificado).
  const galeriaSection = breeder ? (
    <PhotoGalleryManager
      photos={breeder.photos ?? []}
      max={MAX_BREEDER_PHOTOS}
      title={t('dash.breeder.galleryTitle')}
      emptyHint={t('dash.breeder.galleryEmpty')}
      onUpload={handleUploadPhotos}
      uploadInputRef={photoInputRef}
      isUploading={uploadPhotosMutation.isPending}
      uploadMsg={photoMsg}
      onDelete={async (photoId: number) => {
        const ok = await confirm({
          title: t('dash.breeder.deletePhotoTitle'),
          message: t('dash.breeder.deletePhotoMsg'),
          confirmLabel: t('common.delete'),
          variant: 'danger',
        })
        if (ok) deletePhotoMutation.mutate(photoId)
      }}
      onReorder={(photoIds: number[]) => reorderPhotosMutation.mutate(photoIds)}
      wrapInCard={false}
      showHeader={false}
    />
  ) : null

  const isVerifiedBreeder = breeder?.status === 'VERIFIED'
  const hasDgavDocAlready = breeder?.verificationDocs.some((d) => d.docType === 'DGAV') ?? false
  const dgavLocked = isVerifiedBreeder
  const canUploadMoreDocs = !hasDgavDocAlready

  const documentosSection = breeder ? (
    <div>
      {breeder.verificationDocs.length > 0 ? (
        <div className="space-y-3 mb-6">
          {breeder.verificationDocs.map((doc) => {
            const isDgav = doc.docType === 'DGAV'
            // O DGAV so pode ser eliminado em PENDING e enquanto o perfil
            // ainda nao esta verificado. Apos verificacao fica trancado
            // permanentemente para evitar reutilizacao em outros perfis.
            const canDelete = doc.status === 'PENDING' && !(isDgav && dgavLocked)
            return (
              <div
                key={doc.id}
                className="flex flex-col gap-3 rounded-lg border border-gray-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="shrink-0 text-sm font-medium text-gray-700">{doc.docType}</span>
                  <span className="truncate text-sm text-gray-500">{doc.fileName}</span>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <Badge variant={docStatusVariant[doc.status] ?? 'gray'}>
                    {t(docStatusKey[doc.status] ?? doc.status)}
                  </Badge>
                  {canDelete && (
                    <Button
                      variant="danger"
                      size="sm"
                      loading={deleteDocMutation.isPending}
                      onClick={async () => {
                        const ok = await confirm({
                          title: t('dash.breeder.deleteDocTitle'),
                          message: t('dash.breeder.deleteDocMsg', { name: doc.fileName }),
                          confirmLabel: t('common.delete'),
                          variant: 'danger',
                        })
                        if (ok) deleteDocMutation.mutate(doc.id)
                      }}
                    >
                      {t('common.delete')}
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <p className="mb-6 text-sm text-gray-500">{t('dash.breeder.noDocs')}</p>
      )}

      {/* Upload — escondido quando ja existe um DGAV (so se permite 1) ou
          quando o perfil ja esta verificado. */}
      {canUploadMoreDocs && !dgavLocked ? (
        <form onSubmit={handleUpload} className="flex flex-wrap items-end gap-3">
          <Select
            label={t('dash.breeder.documentTypeLabel')}
            options={docTypeOptions}
            value={uploadDocType}
            onChange={(e) => setUploadDocType(e.target.value)}
          />
          <div>
            <label className="label">{t('dash.breeder.fileLabel')}</label>
            <input
              ref={fileInputRef}
              type="file"
              className="block text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-caramel-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-caramel-700 hover:file:bg-caramel-100"
            />
          </div>
          <Button type="submit" loading={uploadMutation.isPending}>
            {t('dash.breeder.upload')}
          </Button>
        </form>
      ) : dgavLocked ? (
        <p className="text-xs text-muted">{t('dash.breeder.dgavLocked')}</p>
      ) : (
        <p className="text-xs text-muted">{t('dash.breeder.dgavDeleteFirst')}</p>
      )}
      {uploadMsg && (
        <p
          className={`mt-2 text-sm ${uploadMsg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}
        >
          {uploadMsg.text}
        </p>
      )}
    </div>
  ) : null

  const hasDgavDoc = breeder?.verificationDocs.some((d) => d.docType === 'DGAV') ?? false

  const submitVerificationButton =
    breeder && breeder.status === 'DRAFT' && breeder.verificationDocs.length > 0 ? (
      <div className="flex flex-col items-end gap-1">
        <Button
          loading={submitVerificationMutation.isPending}
          disabled={!hasDgavDoc}
          onClick={() => submitVerificationMutation.mutate()}
        >
          {t('dash.breeder.submitVerification')}
        </Button>
        {!hasDgavDoc && (
          <p className="text-xs text-red-600">{t('dash.breeder.dgavRequiredToSubmit')}</p>
        )}
      </div>
    ) : null

  // ── Form do criador (acordeao com seccoes) ─────────────────────────
  // Reutilizado tanto em modo "criar" (sem perfil ainda) como em "editar".
  const breederForm = (
    <form onSubmit={handleSave} className="space-y-4">
      <Accordion>
        {/* Galeria — primeira seccao do form em modo edit. As fotos sao
            o primeiro contacto visual com o criador, por isso ficam no
            topo. Em "criar" usa-se o uploader simples mais abaixo. */}
        {!noProfile && breeder && (
          <AccordionSection
            title={t('dash.breeder.gallerySectionTitle', {
              count: breeder.photos?.length ?? 0,
              max: MAX_BREEDER_PHOTOS,
            })}
            eyebrow={t('dash.breeder.eyebrowPresentation')}
            defaultOpen
          >
            {galeriaSection}
          </AccordionSection>
        )}
        {/* Certificado DGAV — segunda seccao em modo edit, pelo papel
            critico que tem na verificacao do perfil. */}
        {!noProfile && breeder && (
          <AccordionSection
            title={t('dash.breeder.dgavSectionTitle')}
            eyebrow={t('dash.breeder.eyebrowRequiredDoc')}
            defaultOpen
          >
            {documentosSection}
          </AccordionSection>
        )}
        {noProfile && (
          <AccordionSection
            title={t('dash.breeder.kennelPhotosTitle')}
            eyebrow={t('dash.breeder.eyebrowPresentation')}
            defaultOpen
          >
            <p className="mb-3 text-xs text-gray-600">
              {t('dash.breeder.kennelPhotosDesc', { max: MAX_BREEDER_PHOTOS })}
            </p>
            <input
              ref={pendingPhotosRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : []
                const accepted: File[] = []
                let rejectedTooLarge: string | null = null
                for (const f of files) {
                  if (f.size > MAX_PHOTO_BYTES) {
                    rejectedTooLarge = rejectedTooLarge ?? f.name
                    continue
                  }
                  accepted.push(f)
                  if (accepted.length >= MAX_BREEDER_PHOTOS) break
                }
                setPendingPhotos(accepted)
                if (rejectedTooLarge) {
                  setMsg({
                    type: 'error',
                    text: t('dash.breeder.photoIgnored', { name: rejectedTooLarge }),
                  })
                }
              }}
              className="block text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-caramel-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-caramel-700 hover:file:bg-caramel-100"
            />
            {pendingPhotos.length > 0 ? (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {pendingPhotos.map((file, idx) => {
                  const url = pendingPhotoUrls[idx]
                  const isLoaded = loadedThumbs.has(idx)
                  return (
                    <div
                      key={`${file.name}-${idx}`}
                      className="relative aspect-square overflow-hidden border border-line bg-cream-50"
                      style={{ borderRadius: 2 }}
                    >
                      {!isLoaded && (
                        <div className="absolute inset-0 flex items-center justify-center bg-cream-50">
                          <Spinner size="sm" />
                        </div>
                      )}
                      {url && (
                        <ImageFallback
                          src={url}
                          alt={file.name}
                          variant="breeder"
                          size="compact"
                          className="h-full w-full"
                          imgClassName={`transition-opacity ${
                            isLoaded ? 'opacity-100' : 'opacity-0'
                          }`}
                          loading="eager"
                          onLoad={() =>
                            setLoadedThumbs((prev) => {
                              const next = new Set(prev)
                              next.add(idx)
                              return next
                            })
                          }
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPendingPhotos((prev) => prev.filter((_, i) => i !== idx))
                        }}
                        className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
                        aria-label={t('combobox.remove', { name: file.name })}
                      >
                        <svg
                          className="h-3.5 w-3.5"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                        </svg>
                      </button>
                      <div className="absolute bottom-0 left-0 right-0 truncate bg-black/50 px-1.5 py-0.5 text-[10px] text-white">
                        {file.name}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="mt-2 text-xs text-gray-500">{t('dash.breeder.noPhotosSelected')}</p>
            )}
            {pendingPhotos.length > 0 && (
              <p className="mt-2 text-xs text-gray-500">
                {loadedThumbs.size === pendingPhotos.length
                  ? t('dash.breeder.photosReady', {
                      count: pendingPhotos.length,
                      max: MAX_BREEDER_PHOTOS,
                    })
                  : t('dash.breeder.photosProcessing', {
                      count: pendingPhotos.length,
                      max: MAX_BREEDER_PHOTOS,
                      pending: pendingPhotos.length - loadedThumbs.size,
                    })}
              </p>
            )}
          </AccordionSection>
        )}

        {noProfile && (
          <AccordionSection
            title={t('dash.breeder.dgavDocTitle')}
            eyebrow={t('dash.breeder.eyebrowVerification')}
            defaultOpen
          >
            <p className="mb-3 text-xs text-gray-600">{t('dash.breeder.dgavDocDesc')}</p>
            <input
              ref={pendingDgavRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null
                if (file && file.size > MAX_DGAV_BYTES) {
                  setMsg({
                    type: 'error',
                    text: t('dash.breeder.dgavTooLarge', { name: file.name }),
                  })
                  setPendingDgavFile(null)
                  if (e.target) e.target.value = ''
                  return
                }
                setPendingDgavFile(file)
              }}
              className="block text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-caramel-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-caramel-700 hover:file:bg-caramel-100"
            />
            <p className="mt-2 text-xs text-gray-500">
              {pendingDgavFile
                ? t('dash.breeder.fileChosen', { name: pendingDgavFile.name })
                : t('dash.breeder.noFileChosen')}
            </p>
          </AccordionSection>
        )}

        <AccordionSection
          title={t('dash.breeder.identTitle')}
          eyebrow={t('dash.breeder.eyebrowOfficial')}
          defaultOpen
        >
          <div className="space-y-4">
            <Input
              label={t('dash.breeder.businessNameLabel')}
              value={form.businessName}
              onChange={(e) => setForm((p) => ({ ...p, businessName: e.target.value }))}
              disabled={isLocked}
              required={noProfile}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label={t('dash.breeder.nifLabel')}
                value={form.nif}
                onChange={(e) => setForm((p) => ({ ...p, nif: e.target.value }))}
                disabled={isLocked}
                placeholder={t('dash.breeder.nifPlaceholder')}
                required={noProfile}
              />
              <Input
                label={t('dash.breeder.dgavNumberLabel')}
                value={form.dgavNumber}
                onChange={(e) => setForm((p) => ({ ...p, dgavNumber: e.target.value }))}
                disabled={isLocked}
                required={noProfile}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label={t('dash.breeder.websiteLabel')}
                placeholder="https://"
                value={form.website}
                onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
              />
              <Input
                label={t('dash.breeder.phoneLabel')}
                placeholder="+351 912 345 678"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                type="tel"
              />
            </div>
            <div>
              <label className="label">
                {t('dash.breeder.descriptionLabel')}
                {noProfile ? ' *' : ''}
              </label>
              <textarea
                className="input min-h-[100px]"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder={t('dash.breeder.descriptionPlaceholder')}
                maxLength={2000}
                required={noProfile}
              />
              <p
                className={`mt-1 text-right text-xs ${
                  form.description.length === 0
                    ? 'text-gray-400'
                    : form.description.length < 80
                      ? 'text-amber-600'
                      : form.description.length > 1800
                        ? 'text-orange-600'
                        : 'text-gray-400'
                }`}
              >
                {form.description.length === 0 ? (
                  <>{t('dash.breeder.descCounterMin')}</>
                ) : form.description.length < 80 ? (
                  <>
                    {t('dash.breeder.descCounterMissing', {
                      n: form.description.length,
                      missing: 80 - form.description.length,
                    })}
                  </>
                ) : (
                  <>{form.description.length}/2000</>
                )}
              </p>
            </div>
          </div>
        </AccordionSection>

        <AccordionSection
          title={t('dash.breeder.locationTitle')}
          eyebrow={t('dash.breeder.eyebrowWhere')}
          defaultOpen={noProfile}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label={t('dash.form.district')}
              options={(districts ?? []).map((d) => ({ value: String(d.id), label: d.namePt }))}
              placeholder={t('dash.form.districtPlaceholder')}
              value={form.districtId}
              onChange={(e) =>
                setForm((p) => ({ ...p, districtId: e.target.value, municipalityId: '' }))
              }
              required={noProfile}
            />
            <Select
              label={t('dash.form.municipality')}
              options={(municipalities ?? []).map((m) => ({
                value: String(m.id),
                label: m.namePt,
              }))}
              placeholder={t('dash.form.municipalityPlaceholder')}
              value={form.municipalityId}
              onChange={(e) => setForm((p) => ({ ...p, municipalityId: e.target.value }))}
              disabled={!form.districtId}
              required={noProfile}
            />
          </div>
        </AccordionSection>

        <AccordionSection
          title={t('dash.breeder.breedsTitle')}
          eyebrow={t('dash.breeder.eyebrowBreeds')}
          defaultOpen={noProfile}
        >
          <p className="mb-3 text-xs text-gray-600">{t('dash.breeder.breedsDesc')}</p>
          <BreedMultiCombobox
            breeds={breedsCatalog ?? []}
            selectedIds={form.breedIds}
            onChange={(ids) => setForm((prev) => ({ ...prev, breedIds: ids }))}
          />
          <div className="mt-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-700">
              <input
                type="checkbox"
                checked={form.hasOtherBreeds}
                onChange={(e) => setForm((p) => ({ ...p, hasOtherBreeds: e.target.checked }))}
                className="h-4 w-4 rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
              />
              {t('dash.breeder.otherBreeds')}
            </label>
            {form.hasOtherBreeds && (
              <textarea
                className="input mt-2 min-h-[80px]"
                value={form.otherBreedsNote}
                onChange={(e) => setForm((p) => ({ ...p, otherBreedsNote: e.target.value }))}
                placeholder={t('dash.breeder.otherBreedsPlaceholder')}
                maxLength={500}
              />
            )}
          </div>
        </AccordionSection>

        <AccordionSection
          title={t('dash.breeder.accredTitle')}
          eyebrow={t('dash.breeder.eyebrowCredibility')}
        >
          <div className="space-y-5">
            <div>
              <h4 className="mb-2 text-sm font-semibold text-gray-700">
                {t('dash.breeder.officialAccred')}
              </h4>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={form.cpcMember}
                    onChange={(e) => setForm((p) => ({ ...p, cpcMember: e.target.checked }))}
                    className="rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
                  />
                  {t('dash.breeder.cpcMember')}
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={form.fciAffiliated}
                    onChange={(e) => setForm((p) => ({ ...p, fciAffiliated: e.target.checked }))}
                    className="rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
                  />
                  {t('dash.breeder.fciAffiliated')}
                </label>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-gray-700">
                {t('dash.breeder.includedTitle')}
              </h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    { key: 'vetCheckup', label: t('dash.breeder.incVetCheckup') },
                    { key: 'microchip', label: t('dash.breeder.incMicrochip') },
                    { key: 'vaccinations', label: t('dash.breeder.incVaccinations') },
                    { key: 'lopRegistry', label: t('dash.breeder.incLopRegistry') },
                    { key: 'kennelName', label: t('dash.breeder.incKennelName') },
                    { key: 'salesInvoice', label: t('dash.breeder.incSalesInvoice') },
                    { key: 'food', label: t('dash.breeder.incFood') },
                    { key: 'initialTraining', label: t('dash.breeder.incInitialTraining') },
                  ] as const
                ).map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={form[key]}
                      onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.checked }))}
                      className="rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-gray-700">
                {t('dash.breeder.youtubeTitle')}
              </h4>
              <Input
                label={t('dash.breeder.youtubeLabel')}
                placeholder="https://www.youtube.com/watch?v=..."
                value={form.youtubeVideoId}
                onChange={(e) => setForm((p) => ({ ...p, youtubeVideoId: e.target.value }))}
              />
              <p className="mt-1 text-xs text-gray-500">{t('dash.breeder.youtubeHint')}</p>
            </div>
          </div>
        </AccordionSection>

        <AccordionSection
          title={t('dash.breeder.pickupTitle')}
          eyebrow={t('dash.breeder.eyebrowPickup')}
        >
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={form.pickupInPerson}
                onChange={(e) => setForm((p) => ({ ...p, pickupInPerson: e.target.checked }))}
                className="rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
              />
              {t('dash.breeder.pickupInPerson')}
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={form.deliveryByCar}
                onChange={(e) => setForm((p) => ({ ...p, deliveryByCar: e.target.checked }))}
                className="rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
              />
              {t('dash.breeder.deliveryByCar')}
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={form.deliveryByPlane}
                onChange={(e) => setForm((p) => ({ ...p, deliveryByPlane: e.target.checked }))}
                className="rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
              />
              {t('dash.breeder.deliveryByPlane')}
            </label>
          </div>
          <div className="mt-3">
            <label className="label">{t('dash.breeder.pickupNotesLabel')}</label>
            <textarea
              className="input min-h-[80px]"
              value={form.pickupNotes}
              onChange={(e) => setForm((p) => ({ ...p, pickupNotes: e.target.value }))}
              placeholder={t('dash.breeder.pickupNotesPlaceholder')}
              maxLength={1000}
            />
          </div>
        </AccordionSection>
      </Accordion>

      {msg && (
        <p className={`text-sm ${msg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
          {msg.text}
        </p>
      )}

      {/* Galeria e Documentos vivem no topo do Accordion em modo edit;
          aqui em baixo ficam apenas os botoes de accao. */}

      <div className="flex gap-3 border-t border-line pt-4">
        <Button
          type="submit"
          loading={saveMutation.isPending}
          disabled={
            noProfile &&
            (form.description.trim().length < 80 || pendingPhotos.length === 0 || !pendingDgavFile)
          }
        >
          {noProfile ? t('dash.breeder.createProfile') : t('dash.breeder.save')}
        </Button>
        {!noProfile && (
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              if (isFormDirty()) {
                const ok = window.confirm(t('dash.breeder.unsavedConfirm'))
                if (!ok) return
              }
              setEditing(false)
            }}
          >
            {t('common.cancel')}
          </Button>
        )}
      </div>
    </form>
  )

  return (
    <div className="space-y-6">
      {/* Header — modo criar */}
      {noProfile && (
        <Card hover={false}>
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-caramel-500">
            <span>◆</span>
            <span className="italic">{t('dash.breeder.becomeEyebrow')}</span>
          </div>
          <h2 className="mt-1 font-serif text-2xl text-ink">{t('dash.breeder.createTitle')}</h2>
          <p className="mt-2 text-sm text-muted">{t('dash.breeder.createDesc')}</p>
        </Card>
      )}

      {/* Status — apenas quando ja existe perfil. Card unico com
          sub-seccoes: Estado, Form (quando editar), Galeria, Documentos.
          Tudo agrupado dentro do tab Criador para coerencia visual. */}
      {breeder && (
        <Card hover={false}>
          {/* Estado + accoes */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-gray-900">
                {t('dash.breeder.statusTitle')}
              </h3>
              <div className="mt-2">
                <VerificationBadge status={breeder.status} />
              </div>
            </div>
            {!editing && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={() => setEditing(true)}>
                  {t('common.edit')}
                </Button>
                {isUnverified && (
                  <Button
                    variant="danger"
                    onClick={() => {
                      setDeleteError(null)
                      setDeleteOpen(true)
                    }}
                  >
                    {t('common.delete')}
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Form (apenas em modo editar) — inclui ja Galeria + Documentos
              integrados, com Guardar/Cancelar no fim de tudo. */}
          {editing && <div className="mt-6 border-t border-line pt-6">{breederForm}</div>}

          {/* Submit para verificacao — so visivel quando NAO esta a editar
              para nao competir visualmente com Guardar/Cancelar. */}
          {!editing && submitVerificationButton && (
            <div className="mt-6 border-t border-line pt-6 flex justify-end">
              {submitVerificationButton}
            </div>
          )}

          {!editing && msg && (
            <p
              className={`mt-4 text-sm ${msg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}
            >
              {msg.text}
            </p>
          )}
        </Card>
      )}

      {/* Modo criar (sem perfil) — form sozinho num card */}
      {noProfile && <Card hover={false}>{breederForm}</Card>}

      {/* Modal — confirmação de eliminação do perfil de criador */}
      <Modal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('dash.breeder.deleteTitle')}
      >
        <div className="space-y-4">
          <p className="text-sm text-ink">
            {t('dash.breeder.deleteIntroBefore')}{' '}
            <strong className="text-red-600">{t('dash.breeder.irreversible')}</strong>{' '}
            {t('dash.breeder.deleteIntroAfter')}
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>{t('dash.breeder.deleteItemProfile', { name: breeder?.businessName ?? '—' })}</li>
            <li>{t('dash.breeder.deleteItemGallery', { count: breeder?.photos?.length ?? 0 })}</li>
            <li>
              {t('dash.breeder.deleteItemDocs', {
                count: breeder?.verificationDocs.length ?? 0,
              })}
            </li>
            <li>{t('dash.breeder.deleteItemBreeds')}</li>
            <li>{t('dash.breeder.deleteItemMessages')}</li>
            <li>{t('dash.breeder.deleteItemReviews')}</li>
          </ul>
          <p className="text-xs text-muted">{t('dash.breeder.deleteAccountNote')}</p>
          {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteOpen(false)}
              disabled={deleteProfileMutation.isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deleteProfileMutation.isPending}
              onClick={() => deleteProfileMutation.mutate()}
            >
              {t('common.deleteForever')}
            </Button>
          </div>
        </div>
      </Modal>
      {confirmDialog}
    </div>
  )
}
