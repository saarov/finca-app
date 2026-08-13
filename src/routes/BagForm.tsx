import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, ErrorNote, Loading, Spinner } from '../components/ui'
import {
  BagFields,
  draftFromBag,
  emptyBagDraft,
  persistBagDraft,
  type BagDraft,
} from '../components/BagFields'
import { getBag } from '../lib/db'
import { signedPhotoUrl } from '../lib/storage'
import type { Bag } from '../lib/types'

export function BagForm() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const editing = Boolean(id)

  const [bag, setBag] = useState<Bag | null>(null)
  const [draft, setDraft] = useState<BagDraft>(emptyBagDraft)
  const [existingUrl, setExistingUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    getBag(id)
      .then(async (row) => {
        if (!active) return
        setBag(row)
        setDraft(draftFromBag(row))
        setExistingUrl(await signedPhotoUrl(row.photo_path))
      })
      .catch((e: unknown) => active && setError(e instanceof Error ? e.message : 'Not found.'))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [id])

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft.name.trim()) return
    setSaving(true)
    setError(null)
    try {
      const saved = await persistBagDraft(draft, bag ?? undefined)
      navigate(`/beans/${saved.id}`, { replace: true })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save that bag.')
      setSaving(false)
    }
  }

  return (
    <Screen title={editing ? 'Edit bag' : 'New bag'} back>
      {loading ? (
        <Loading />
      ) : (
        <form onSubmit={onSubmit} className="space-y-6">
          <BagFields
            draft={draft}
            existingPhotoUrl={existingUrl}
            onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
          />

          {error && <ErrorNote>{error}</ErrorNote>}

          <Button
            type="submit"
            variant="primary"
            full
            disabled={saving || !draft.name.trim()}
            className="py-3.5"
          >
            {saving ? <Spinner className="border-white/40 border-t-white" /> : 'Save bag'}
          </Button>
        </form>
      )}
    </Screen>
  )
}
