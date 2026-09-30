import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, ErrorNote, Field, Loading, Spinner, TextInput } from '../components/ui'
import {
  CoffeeFields,
  draftFromCoffee,
  emptyCoffeeDraft,
  persistCoffeeDraft,
  type CoffeeDraft,
} from '../components/CoffeeFields'
import { createBag, getCoffee } from '../lib/db'
import { toast } from '../lib/toast'
import { signedPhotoUrl } from '../lib/storage'
import { clampRoastDate, todayISODate } from '../lib/format'
import type { Coffee } from '../lib/types'

/**
 * Adding or editing a coffee.
 *
 * A new coffee takes a roast date too and creates its first bag in the same
 * step — nobody adds a coffee they have not just bought. Editing leaves bags
 * alone; they are managed from the coffee's own page.
 */
export function CoffeeForm() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const editing = Boolean(id)

  const [coffee, setCoffee] = useState<Coffee | null>(null)
  const [draft, setDraft] = useState<CoffeeDraft>(emptyCoffeeDraft)
  const [roastDate, setRoastDate] = useState(todayISODate)
  const [dateGlow, setDateGlow] = useState(0)
  const [existingUrl, setExistingUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    getCoffee(id)
      .then(async (row) => {
        if (!active) return
        setCoffee(row)
        setDraft(draftFromCoffee(row))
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
      const saved = await persistCoffeeDraft(draft, coffee ?? undefined)
      if (!editing) await createBag({ coffee_id: saved.id, roast_date: roastDate || null })
      toast(editing ? 'Changes saved' : 'Coffee saved')
      navigate(`/beans/${saved.id}`, { replace: true })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save that coffee.')
      setSaving(false)
    }
  }

  return (
    <Screen title={editing ? 'Edit coffee' : 'New coffee'} back>
      {loading ? (
        <Loading />
      ) : (
        <form onSubmit={onSubmit} className="space-y-6">
          <CoffeeFields
            draft={draft}
            existingPhotoUrl={existingUrl}
            onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
            roastDate={editing ? undefined : roastDate}
            onRoastDate={editing ? undefined : (date, fromLabel) => {
              setRoastDate(clampRoastDate(date))
              if (fromLabel) setDateGlow((n) => n + 1)
            }}
          />

          {!editing && (
            <Field label="Roast date" hint="Creates the first bag of this coffee.">
              <TextInput
                  // Remounted with a glow when the label reader fills it, like the
                  // fields above it.
                  key={dateGlow}
                  className={dateGlow ? 'field-fill' : ''}
                type="date"
                value={roastDate}
                max={todayISODate()}
                onChange={(e) => setRoastDate(clampRoastDate(e.target.value))}
              />
            </Field>
          )}

          {error && <ErrorNote>{error}</ErrorNote>}

          <Button
            type="submit"
            variant="primary"
            full
            disabled={saving || !draft.name.trim()}
            className="py-3.5"
          >
            {saving ? <Spinner className="border-on-accent/40 border-t-on-accent" /> : 'Save coffee'}
          </Button>
        </form>
      )}
    </Screen>
  )
}
