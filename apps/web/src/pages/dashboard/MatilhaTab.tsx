// ============================================
// PataCerta — Tab "A minha matilha" (área pessoal)
// ============================================
//
// Fase 1: cada utilizador autenticado (OWNER, BREEDER, SERVICE_PROVIDER)
// regista até 5 cães — nome, raça do catálogo (`useBreeds`), data de
// nascimento opcional, sexo, castrado, foto opcional e visibilidade
// (`isPublic` true por omissão; pode ficar privado).
//
// O servidor é a fonte de verdade do limite de 5 (`PET_LIMIT_REACHED`); aqui
// só se esconde o CTA e mostra-se a mensagem quando a lista já tem 5.
// Nesta fase os cães NÃO são expostos em nenhuma página pública.

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { extractApiError } from '../../lib/errors'
import { queryKeys } from '../../lib/queryKeys'
import { useBreeds } from '../../lib/useLookups'
import { useLocale } from '../../i18n/LocaleContext'
import {
  formatPetAge,
  petBirthDateInputValue,
  petSexLabel,
  petSexOptions,
  todayDateInputValue,
  type MyPetsResponse,
  type PetItem,
  type PetSexValue,
} from '../../lib/pets'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ImageFallback,
  Input,
  Modal,
  Select,
  SkeletonAvatarLine,
  SkeletonText,
  useConfirm,
} from '../../components/ui'

const MAX_PHOTO_BYTES = 2 * 1024 * 1024
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

interface ActionMessage {
  type: 'success' | 'error'
  text: string
}

export function MatilhaTab() {
  const { t, locale } = useLocale()
  const queryClient = useQueryClient()
  const [confirm, confirmDialog] = useConfirm()
  const [formOpen, setFormOpen] = useState(false)
  const [editingPet, setEditingPet] = useState<PetItem | null>(null)
  const [message, setMessage] = useState<ActionMessage | null>(null)

  const {
    data: petsResponse,
    isLoading,
    isError,
    refetch,
  } = useQuery<MyPetsResponse>({
    queryKey: queryKeys.pets.mine(),
    queryFn: () => api.get('/pets').then((r) => r.data),
  })

  const pets = petsResponse?.data ?? []
  const limit = petsResponse?.limit ?? 5
  const atLimit = pets.length >= limit

  const deleteMutation = useMutation({
    mutationFn: (petId: number) => api.delete(`/pets/${petId}`),
    onSuccess: () => {
      setMessage({ type: 'success', text: t('dash.matilha.removed') })
      queryClient.invalidateQueries({ queryKey: queryKeys.pets.all() })
    },
    onError: (err) => {
      setMessage({
        type: 'error',
        text: extractApiError(err, t('dash.matilha.removeError')),
      })
    },
  })

  function openCreate() {
    setEditingPet(null)
    setFormOpen(true)
  }

  function openEdit(pet: PetItem) {
    setEditingPet(pet)
    setFormOpen(true)
  }

  async function handleRemove(pet: PetItem) {
    const ok = await confirm({
      title: t('dash.matilha.removeTitle'),
      message: t('dash.matilha.removeMsg', { name: pet.name }),
      confirmLabel: t('common.remove'),
      variant: 'danger',
    })
    if (!ok) return
    setMessage(null)
    deleteMutation.mutate(pet.id)
  }

  if (isLoading) {
    return (
      <div
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        aria-busy="true"
        aria-label={t('dash.matilha.loading')}
      >
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-lg border border-line/60 bg-surface p-4">
            <SkeletonAvatarLine size={40} lines={2} />
            <SkeletonText lines={2} className="mt-3" />
          </div>
        ))}
      </div>
    )
  }

  if (isError) {
    return (
      <EmptyState
        title={t('dash.matilha.loadErrorTitle')}
        description={t('dash.matilha.loadErrorDesc')}
        action={
          <Button variant="secondary" onClick={() => refetch()}>
            {t('common.retry')}
          </Button>
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl text-ink">{t('dash.matilha.title')}</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">
            {t('dash.matilha.subtitle', { limit })}
          </p>
          <p className="mt-2 text-xs text-subtle" data-testid="pets-counter">
            {t('dash.matilha.counter', { count: pets.length, limit })}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
          <Button type="button" onClick={openCreate} disabled={atLimit}>
            {t('dash.matilha.addDog')}
          </Button>
          {atLimit && (
            <p className="text-xs text-muted" role="status" data-testid="pets-limit-message">
              {t('dash.matilha.limitMessage', { limit })}
            </p>
          )}
        </div>
      </div>

      {message && (
        <div
          role={message.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-sm ${
            message.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-green-200 bg-green-50 text-green-900'
          }`}
        >
          {message.text}
        </div>
      )}

      {pets.length === 0 ? (
        <EmptyState
          title={t('dash.matilha.emptyTitle')}
          description={t('dash.matilha.emptyDesc')}
          action={
            <Button type="button" onClick={openCreate}>
              {t('dash.matilha.addDog')}
            </Button>
          }
        />
      ) : (
        <ul
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          aria-label={t('dash.matilha.dogsAria')}
        >
          {pets.map((pet) => {
            const age = formatPetAge(pet.birthDate, new Date(), locale)
            return (
              <li key={pet.id} data-testid="pet-card">
                <Card
                  hover={false}
                  padding={false}
                  className="flex h-full flex-col overflow-hidden"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-surface-alt">
                    <ImageFallback
                      src={pet.photoUrl}
                      alt={t('dash.matilha.photoOf', { name: pet.name })}
                      variant="generic"
                      label={t('imageFallback.noPhoto')}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-serif text-lg text-ink">{pet.name}</h3>
                        <p className="truncate text-sm text-muted">{pet.breed.namePt}</p>
                      </div>
                      <Badge variant={pet.isPublic ? 'green' : 'gray'}>
                        {pet.isPublic ? t('dash.matilha.public') : t('dash.matilha.private')}
                      </Badge>
                    </div>

                    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      {age && (
                        <div className="flex gap-1">
                          <dt className="sr-only">{t('dash.matilha.age')}</dt>
                          <dd>{age}</dd>
                        </div>
                      )}
                      <div className="flex gap-1">
                        <dt className="sr-only">{t('dash.matilha.sex')}</dt>
                        <dd>{petSexLabel(pet.sex, locale)}</dd>
                      </div>
                      {pet.isNeutered !== null && (
                        <div className="flex gap-1">
                          <dt className="sr-only">{t('dash.matilha.neutered')}</dt>
                          <dd>
                            {pet.isNeutered
                              ? t('dash.matilha.neutered')
                              : t('dash.matilha.notNeutered')}
                          </dd>
                        </div>
                      )}
                    </dl>

                    <div className="mt-auto flex flex-wrap gap-2 pt-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => openEdit(pet)}
                        aria-label={t('dash.matilha.editPet', { name: pet.name })}
                      >
                        {t('common.edit')}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => handleRemove(pet)}
                        loading={deleteMutation.isPending}
                        aria-label={t('dash.matilha.removePet', { name: pet.name })}
                      >
                        {t('common.remove')}
                      </Button>
                    </div>
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      <PetFormModal
        open={formOpen}
        pet={editingPet}
        onClose={() => setFormOpen(false)}
        onSaved={(text) => {
          setMessage({ type: 'success', text })
          queryClient.invalidateQueries({ queryKey: queryKeys.pets.all() })
        }}
      />

      {confirmDialog}
    </div>
  )
}

// ── Modal de criação/edição ─────────────────────────────────────────

interface PetFormModalProps {
  open: boolean
  /** null = criar; PetItem = editar. */
  pet: PetItem | null
  onClose: () => void
  onSaved: (message: string) => void
}

function PetFormModal({ open, pet, onClose, onSaved }: PetFormModalProps) {
  const { t, locale } = useLocale()
  const queryClient = useQueryClient()
  const { data: breeds = [], isLoading: breedsLoading } = useBreeds()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [name, setName] = useState('')
  const [breedId, setBreedId] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [sex, setSex] = useState<PetSexValue>('UNKNOWN')
  const [isNeutered, setIsNeutered] = useState<boolean | null>(null)
  const [isPublic, setIsPublic] = useState(true)
  const [file, setFile] = useState<File | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; breedId?: string }>({})
  // Após o cão ficar gravado, uma falha na foto não pode permitir repetir o
  // submit (criaria um duplicado no create) — o formulário fica fechado a edições.
  const [savedWithoutPhoto, setSavedWithoutPhoto] = useState(false)

  // Preenche o formulário cada vez que o modal abre (create limpo; edit do cão).
  useEffect(() => {
    if (!open) return
    setName(pet?.name ?? '')
    setBreedId(pet ? String(pet.breedId) : '')
    setBirthDate(petBirthDateInputValue(pet?.birthDate))
    setSex(pet?.sex ?? 'UNKNOWN')
    setIsNeutered(pet ? pet.isNeutered : null)
    setIsPublic(pet ? pet.isPublic : true)
    setFile(null)
    setRemovePhoto(false)
    setError(null)
    setFieldErrors({})
    setSavedWithoutPhoto(false)
  }, [open, pet])

  // Pré-visualização local da fotografia escolhida via FileReader (`data:`).
  // A CSP do web (`img-src 'self' data: https:`) bloqueia `blob:`, por isso a
  // preview usa uma data URL (já permitida) em vez de `URL.createObjectURL`.
  // `cancelled` + `abort` garantem que uma leitura antiga (ficheiro trocado
  // depressa) ou fora de montagem nunca escreve no estado.
  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }
    let cancelled = false
    const reader = new FileReader()
    setPreviewUrl(null)
    reader.onload = () => {
      if (cancelled) return
      if (typeof reader.result === 'string') setPreviewUrl(reader.result)
    }
    reader.onerror = () => {
      if (cancelled) return
      setPreviewUrl(null)
    }
    reader.readAsDataURL(file)
    return () => {
      cancelled = true
      if (reader.readyState === FileReader.LOADING) reader.abort()
    }
  }, [file])

  const breedOptions = useMemo(
    () =>
      [...breeds]
        .sort((a, b) => a.namePt.localeCompare(b.namePt, 'pt'))
        .map((b) => ({ value: String(b.id), label: b.namePt })),
    [breeds],
  )

  const today = todayDateInputValue()

  function handleFilePick(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0]
    // Permite re-seleccionar o mesmo ficheiro
    e.target.value = ''
    if (!picked) return
    setError(null)
    if (picked.size > MAX_PHOTO_BYTES) {
      setError(t('dash.matilha.photoTooLarge'))
      return
    }
    if (!ALLOWED_PHOTO_TYPES.includes(picked.type)) {
      setError(t('dash.matilha.photoBadType'))
      return
    }
    setFile(picked)
    setRemovePhoto(false)
  }

  const saveMutation = useMutation({
    mutationFn: async (): Promise<{ pet: PetItem; photoError: string | null }> => {
      const payload = {
        name: name.trim(),
        breedId: Number(breedId),
        birthDate: birthDate || null,
        sex,
        isNeutered,
        isPublic,
      }

      const saved = pet
        ? (await api.patch<PetItem>(`/pets/${pet.id}`, payload)).data
        : (await api.post<PetItem>('/pets', payload)).data

      // O cão já está gravado. A partir daqui só mexemos na fotografia; uma
      // falha é reportada sem repetir o POST/PATCH.
      try {
        if (file) {
          const form = new FormData()
          form.append('file', file)
          await api.post(`/pets/${saved.id}/photo`, form, {
            headers: { 'Content-Type': 'multipart/form-data' },
          })
        } else if (pet && removePhoto) {
          await api.delete(`/pets/${saved.id}/photo`)
        }
        return { pet: saved, photoError: null }
      } catch (err) {
        return {
          pet: saved,
          photoError: extractApiError(err, t('dash.matilha.savePhotoError')),
        }
      }
    },
    onSuccess: ({ photoError }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.pets.all() })
      if (photoError) {
        setError(photoError)
        setSavedWithoutPhoto(true)
        return
      }
      onSaved(pet ? t('dash.matilha.updated') : t('dash.matilha.added'))
      onClose()
    },
    onError: (err) => {
      setError(extractApiError(err, t('dash.matilha.saveError')))
    },
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (savedWithoutPhoto) return
    setError(null)

    const errors: { name?: string; breedId?: string } = {}
    if (!name.trim()) errors.name = t('dash.matilha.nameRequired')
    if (!breedId) errors.breedId = t('dash.matilha.breedRequired')
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    saveMutation.mutate()
  }

  const currentPhotoSrc = previewUrl ?? (pet && !removePhoto ? pet.photoUrl : null)
  const isSaving = saveMutation.isPending

  return (
    <Modal
      isOpen={open}
      onClose={isSaving ? () => {} : onClose}
      title={pet ? t('dash.matilha.formEditTitle') : t('dash.matilha.formAddTitle')}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <Input
          label={t('dash.matilha.nameLabel')}
          name="pet-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder={t('dash.matilha.namePlaceholder')}
          error={fieldErrors.name}
          disabled={savedWithoutPhoto}
          autoComplete="off"
        />

        <Select
          label={t('dash.matilha.breedLabel')}
          name="pet-breed"
          options={breedOptions}
          placeholder={
            breedsLoading ? t('dash.matilha.breedsLoading') : t('dash.matilha.breedPlaceholder')
          }
          value={breedId}
          onChange={(e) => setBreedId(e.target.value)}
          error={fieldErrors.breedId}
          disabled={savedWithoutPhoto || breedsLoading}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t('dash.matilha.birthDateLabel')}
            name="pet-birth-date"
            type="date"
            max={today}
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            hint={t('dash.matilha.optional')}
            disabled={savedWithoutPhoto}
          />
          <Select
            label={t('dash.matilha.sex')}
            name="pet-sex"
            options={petSexOptions(locale)}
            value={sex}
            onChange={(e) => setSex(e.target.value as PetSexValue)}
            disabled={savedWithoutPhoto}
          />
        </div>

        <div className="space-y-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={isNeutered === true}
              onChange={(e) => setIsNeutered(e.target.checked)}
              disabled={savedWithoutPhoto}
              className="h-4 w-4 rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
            />
            {t('dash.matilha.neutered')}
          </label>
          <p className="-mt-2 text-xs text-subtle">{t('dash.matilha.neuteredHint')}</p>

          <label className="flex cursor-pointer items-start gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              disabled={savedWithoutPhoto}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
            />
            <span>
              {t('dash.matilha.showPublic')}
              <span className="mt-1 block text-xs text-subtle">
                {t('dash.matilha.showPublicHint')}
              </span>
            </span>
          </label>
        </div>

        <div className="space-y-2">
          <p className="label">{t('dash.matilha.photoTitle')}</p>
          <div className="flex items-center gap-4">
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-md border border-line bg-surface-alt">
              <ImageFallback
                src={currentPhotoSrc}
                alt={
                  pet
                    ? t('dash.matilha.photoOf', { name: pet.name })
                    : t('dash.matilha.photoPreviewAlt')
                }
                variant="generic"
                size="compact"
                label={currentPhotoSrc ? undefined : t('imageFallback.noPhoto')}
                className="h-full w-full"
              />
            </div>
            <div className="flex flex-col gap-2">
              <input
                ref={fileInputRef}
                id="pet-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                aria-label={t('dash.matilha.photoAria')}
                onChange={handleFilePick}
                disabled={savedWithoutPhoto}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={savedWithoutPhoto}
              >
                {currentPhotoSrc ? t('dash.matilha.changePhoto') : t('dash.matilha.choosePhoto')}
              </Button>
              {currentPhotoSrc && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFile(null)
                    setRemovePhoto(true)
                  }}
                  disabled={savedWithoutPhoto}
                >
                  {t('imageFallback.noPhoto')}
                </Button>
              )}
              <p className="text-xs text-subtle">{t('dash.matilha.photoFormats')}</p>
            </div>
          </div>
        </div>

        {error && (
          <p
            className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="flex justify-end gap-3">
          {savedWithoutPhoto ? (
            <Button type="button" variant="secondary" onClick={onClose}>
              {t('common.close')}
            </Button>
          ) : (
            <>
              <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={isSaving}>
                {pet ? t('dash.matilha.saveChanges') : t('dash.matilha.addDog')}
              </Button>
            </>
          )}
        </div>
      </form>
    </Modal>
  )
}
