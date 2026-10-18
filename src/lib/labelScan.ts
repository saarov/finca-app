import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { compressImage } from './storage'
import { PROCESSES, ROAST_LEVELS } from './tastingNotes'

/**
 * Reading a bag's label from its photo — or from a screenshot of the
 * roaster's page for the coffee, which the function reads as its label.
 *
 * The photo goes to the `scan-bag` Edge Function (supabase/functions), which
 * holds the Anthropic key and sends it on to Claude; what comes back is the
 * coffee's fields, which the form offers for checking. This file never saves
 * anything — a misread label ("the farm taken for the roaster") is exactly
 * the kind of mistake a person catches at a glance and a database does not.
 *
 * The photo is shrunk first with the same `compressImage` the upload uses:
 * ~150KB instead of a 4MB camera original, which is both quicker over a café
 * connection and cheaper, since an image costs tokens by its pixel count.
 */

export interface LabelFields {
  name: string | null
  roaster: string | null
  region: string | null
  process: string | null
  variety: string | null
  roast_level: string | null
  notes: string | null
  roast_date: string | null
}

/**
 * Why a scan did not produce fields, in words the form can show as they are —
 * kept to two short lines, which is all the scan card holds.
 */
export class LabelScanError extends Error {}

export async function scanBagLabel(file: File): Promise<LabelFields> {
  const { data, error } = await supabase.functions.invoke('scan-bag', {
    body: { image: await photoPayload(file), media_type: 'image/jpeg' },
  })
  if (error) throw new LabelScanError(messageFor(await errorCode(error)))
  return cleanLabel(data?.fields ?? {})
}

/** The photo as the functions take it: shrunk, then base64 without the prefix. */
export async function photoPayload(file: File): Promise<string> {
  return toBase64(await compressImage(file))
}

/** The short code a function answered an error with (`limit`, `unreadable`…). */
export async function errorCode(error: unknown): Promise<string | undefined> {
  return (await errorBody(error)).error
}

/** The whole of a function's error answer: the code, and why where it says. */
export async function errorBody(error: unknown): Promise<{ error?: string; reason?: string }> {
  if (!(error instanceof FunctionsHttpError)) return {}
  return error.context
    .json()
    .then((body: { error?: string; reason?: string }) => body ?? {})
    .catch(() => ({}))
}

function messageFor(code: string | undefined): string {
  switch (code) {
    case 'unreadable':
      // The card holds two short lines, so this names both ways in and no
      // more: the front of the bag, or a screenshot of the roaster's page,
      // which the reader takes as the label.
      return 'No coffee label in that photo. Try the front of the bag, or the roaster’s page for it.'
    case 'limit':
      return LIMIT_MESSAGE
    case 'not_configured':
      return 'The label reader is not set up yet.'
    default:
      return 'Could not reach the reader. Try again, or fill it in by hand.'
  }
}

/** One allowance covers the label reader and the recipe suggester. */
export const LIMIT_MESSAGE =
  'That is today’s limit for reading labels and suggesting recipes. It resets within a day.'

/**
 * Trusts the function's schema but not blindly: a process or roast level the
 * selects cannot hold would be silently dropped by them anyway, and a date
 * that is not a date would break the date field.
 */
export function cleanLabel(raw: Record<string, unknown>): LabelFields {
  const text = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : null
  const oneOf = (value: unknown, allowed: readonly string[]) =>
    typeof value === 'string' && allowed.includes(value) ? value : null
  const date = text(raw.roast_date)

  return {
    name: text(raw.name),
    roaster: text(raw.roaster),
    region: text(raw.region),
    process: oneOf(raw.process, PROCESSES),
    variety: text(raw.variety),
    roast_level: oneOf(raw.roast_level, ROAST_LEVELS),
    notes: text(raw.notes),
    roast_date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
  }
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    // A data URL is `data:image/jpeg;base64,<payload>`; the API wants only
    // the payload.
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
