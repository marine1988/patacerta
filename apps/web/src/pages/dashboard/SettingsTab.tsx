import { useState } from 'react'
import { useLocalizedNavigate, useLocale } from '../../i18n/LocaleContext'
import { useMutation } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { extractApiError } from '../../lib/errors'
import { useAuth } from '../../hooks/useAuth'
import { Card, Button, Modal, Input } from '../../components/ui'
export function SettingsTab() {
  const { t } = useLocale()
  const { user, logout } = useAuth()
  const navigate = useLocalizedNavigate()

  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportLoading, setExportLoading] = useState(false)
  const deleteWord = t('dash.settings.deleteWord')

  const deleteMutation = useMutation({
    mutationFn: () => api.delete('/users/me'),
    onSuccess: () => {
      logout()
      navigate('/')
    },
    onError: (err) => {
      setDeleteError(extractApiError(err, t('dash.settings.deleteError')))
    },
  })

  async function handleExport() {
    setExportError(null)
    setExportLoading(true)
    try {
      // RGPD Art. 15/20 export completo. Endpoint dedicado em /users/me/export
      // (diferente de /users/me, que so' devolve o user basico). Inclui
      // breeder profile, services, threads, mensagens, reviews, reports,
      // consents e audit log proprio. O backend regista a accao em audit
      // log (USER_DATA_EXPORT) para rastreabilidade RGPD.
      const { data } = await api.get('/users/me/export')
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      // Nao usar email no filename — escreve PII em disco/historico do browser.
      // ID + data sao suficientes para o utilizador identificar o export.
      const date = new Date().toISOString().slice(0, 10)
      a.download = `patacerta-dados-${user?.id ?? 'export'}-${date}.json`
      // Firefox/Safari requerem o <a> anexado ao DOM para o click programatico
      // funcionar.
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setExportError(extractApiError(err, t('dash.settings.exportError')))
    } finally {
      setExportLoading(false)
    }
  }

  const canConfirmDelete = deleteConfirmText.trim().toUpperCase() === deleteWord

  return (
    <div className="space-y-6">
      <Card hover={false}>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">
          {t('dash.settings.notificationsTitle')}
        </h3>
        <p className="text-sm text-gray-600">{t('dash.settings.notificationsBody')}</p>
      </Card>

      <Card hover={false}>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">{t('dash.settings.dataTitle')}</h3>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={handleExport} disabled={exportLoading}>
            {exportLoading ? t('dash.settings.exporting') : t('dash.settings.export')}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setDeleteConfirmText('')
              setDeleteError(null)
              setShowDeleteModal(true)
            }}
          >
            {t('dash.settings.deleteAccount')}
          </Button>
        </div>
        {exportError && <p className="mt-3 text-sm text-red-600">{exportError}</p>}
      </Card>

      <Modal
        isOpen={showDeleteModal}
        onClose={() => {
          if (deleteMutation.isPending) return
          setShowDeleteModal(false)
          setDeleteConfirmText('')
          setDeleteError(null)
        }}
        title={t('dash.settings.deleteAccount')}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">{t('dash.settings.deleteIntro')}</p>
          <p className="text-sm text-gray-600">
            {t('dash.settings.confirmBefore')} <strong>{deleteWord}</strong>{' '}
            {t('dash.settings.confirmAfter')}
          </p>
          <Input
            label={t('dash.settings.confirmLabel')}
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder={deleteWord}
            autoFocus
          />
          {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="secondary"
            onClick={() => {
              setShowDeleteModal(false)
              setDeleteConfirmText('')
              setDeleteError(null)
            }}
            disabled={deleteMutation.isPending}
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={deleteMutation.isPending}
            disabled={!canConfirmDelete}
            onClick={() => {
              setDeleteError(null)
              deleteMutation.mutate()
            }}
          >
            {t('common.deleteForever')}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
