import { useEffect, useRef, useState } from "react";
import { Button, ErrorNote, Field, TextInput } from "./ui";
import { IconCamera, IconCheck, IconLibrary, IconScan } from "./Icons";
import { PhotoInput, type PhotoCopy } from "./PhotoInput";
import { PROCESSES, ROAST_LEVELS } from "../lib/tastingNotes";
import { createCoffee, updateCoffee } from "../lib/db";
import { deleteBagPhoto, uploadBagPhoto } from "../lib/storage";
import type { Coffee } from "../lib/types";
import {
  LabelScanError,
  scanBagLabel,
  type LabelFields,
} from "../lib/labelScan";
import { useOnline } from "../lib/connection";
import { todayISODate } from "../lib/format";

/**
 * The coffee form — what the beans are, entered once.
 *
 * No roast date here: that belongs to a bag, one of which is created
 * alongside the coffee the first time and added on its own thereafter.
 *
 * Shared by the Beans tab and the inline "new coffee" step inside the
 * post-brew sheet, so a coffee added either way has identical fields.
 */

export interface CoffeeDraft {
  name: string;
  roaster: string;
  region: string;
  process: string;
  variety: string;
  roast_level: string;
  notes: string;
  photoFile: File | null;
  /** Path of a photo already in storage, when editing. */
  photoPath: string | null;
  removePhoto: boolean;
}

export function emptyCoffeeDraft(): CoffeeDraft {
  return {
    name: "",
    roaster: "",
    region: "",
    process: "",
    variety: "",
    roast_level: "",
    notes: "",
    photoFile: null,
    photoPath: null,
    removePhoto: false,
  };
}

export function draftFromCoffee(coffee: Coffee): CoffeeDraft {
  return {
    name: coffee.name,
    roaster: coffee.roaster ?? "",
    region: coffee.region ?? "",
    process: coffee.process ?? "",
    variety: coffee.variety ?? "",
    roast_level: coffee.roast_level ?? "",
    notes: coffee.notes ?? "",
    photoFile: null,
    photoPath: coffee.photo_path,
    removePhoto: false,
  };
}

export function coffeeFields(draft: CoffeeDraft, photo_path: string | null) {
  return {
    name: draft.name.trim(),
    roaster: draft.roaster.trim() || null,
    region: draft.region.trim() || null,
    process: draft.process.trim() || null,
    variety: draft.variety.trim() || null,
    roast_level: draft.roast_level.trim() || null,
    notes: draft.notes.trim() || null,
    photo_path,
  };
}

/** Uploads the photo if one was picked, then writes the row. */
export async function persistCoffeeDraft(
  draft: CoffeeDraft,
  existing?: Coffee,
): Promise<Coffee> {
  let photo_path = draft.photoPath;

  if (draft.photoFile) photo_path = await uploadBagPhoto(draft.photoFile);
  else if (draft.removePhoto) photo_path = null;

  const fields = coffeeFields(draft, photo_path);
  const saved = existing
    ? await updateCoffee(existing.id, fields)
    : await createCoffee(fields);

  // Only once the row points somewhere else is the old object safe to drop.
  if (existing?.photo_path && existing.photo_path !== photo_path) {
    await deleteBagPhoto(existing.photo_path);
  }

  return saved;
}

export function CoffeeFields({
  draft,
  onChange,
  existingPhotoUrl,
  compact = false,
  roastDate,
  onRoastDate,
}: {
  draft: CoffeeDraft;
  onChange: (patch: Partial<CoffeeDraft>) => void;
  existingPhotoUrl?: string | null;
  /** Hides the less-used fields, for the inline version inside the brew sheet. */
  compact?: boolean;
  /**
   * The first bag's roast date, which lives beside this form rather than in
   * it. Passed so the label reader can fill it in too; left out when editing,
   * where there is no new bag to date. The parent is told when the reader
   * filled it (`fromLabel`), so the date field can glow with the rest.
   */
  roastDate?: string;
  onRoastDate?: (date: string, fromLabel?: boolean) => void;
}) {
  const online = useOnline();
  const reader = useLabelReader({
    draft,
    compact,
    roastDate,
    onChange,
    onRoastDate,
  });
  // Remounting a field is what restarts its glow, so each fill bumps a key.
  // While it reads, the empty fields it might fill wear a drifting wash.
  const reading = reader.state.kind === "reading";
  const glow = (key: keyof CoffeeDraft) => ({
    key: `${key}-${reader.filled.get(key) ?? 0}`,
    className: reader.filled.has(key)
      ? "field-fill"
      : reading &&
          !String(draft[key]).trim() &&
          (!compact || COMPACT_FIELDS.has(key))
        ? "field-await"
        : "",
  });
  const selectClass =
    "w-full min-w-0 rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs";

  // A coffee with no photo yet, and a connection to read one with: the scan
  // is offered as the way in, rather than as a photo slot that happens to
  // have a reader behind it. See `ScanInvite`.
  const hasPhoto =
    Boolean(draft.photoFile) || Boolean(existingPhotoUrl && !draft.removePhoto);
  const inviting = online && !hasPhoto;

  return (
    <div className="space-y-4">
      {inviting ? (
        <>
          <ScanInvite
            onPick={(photoFile) => {
              reader.readOnArrival();
              onChange({ photoFile, removePhoto: false });
            }}
          />
          <div className="flex items-center gap-3 pt-1 text-caption text-faint">
            <span className="h-px flex-1 bg-hairline" />
            or fill it in yourself
            <span className="h-px flex-1 bg-hairline" />
          </div>
        </>
      ) : (
        <div
          className={
            compact ? "mx-auto max-w-[180px]" : "mx-auto max-w-[260px]"
          }
        >
          <PhotoInput
            file={draft.photoFile}
            existingUrl={draft.removePhoto ? null : existingPhotoUrl}
            onPick={(photoFile) => onChange({ photoFile, removePhoto: false })}
            onClear={() => onChange({ photoFile: null, removePhoto: true })}
            copy={online ? BAG_COPY : BAG_COPY_OFFLINE}
            scanning={reading}
          />
        </div>
      )}

      {draft.photoFile && (
        <LabelReaderControl reader={reader} online={online} />
      )}

      <Field label="Coffee">
        <TextInput
          required
          value={draft.name}
          placeholder="Ethiopia Guji"
          onChange={(e) => onChange({ name: e.target.value })}
          key={glow("name").key}
          className={glow("name").className}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Roaster">
          <TextInput
            value={draft.roaster}
            onChange={(e) => onChange({ roaster: e.target.value })}
            key={glow("roaster").key}
            className={glow("roaster").className}
          />
        </Field>
        <Field label="Region">
          <TextInput
            value={draft.region}
            onChange={(e) => onChange({ region: e.target.value })}
            key={glow("region").key}
            className={glow("region").className}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Process">
          <select
            value={draft.process}
            onChange={(e) => onChange({ process: e.target.value })}
            key={glow("process").key}
            className={`${selectClass} ${glow("process").className}`}
          >
            <option value="">Not set</option>
            {PROCESSES.map((process) => (
              <option key={process} value={process}>
                {process}
              </option>
            ))}
          </select>
        </Field>
        {/* Three fixed levels, no free text: keeping the vocabulary closed is
            what will let beans be sorted and compared by roast later. */}
        <Field label="Roast level">
          <select
            value={draft.roast_level}
            onChange={(e) => onChange({ roast_level: e.target.value })}
            key={glow("roast_level").key}
            className={`${selectClass} ${glow("roast_level").className}`}
          >
            <option value="">Not set</option>
            {ROAST_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {!compact && (
        <>
          <Field label="Variety" hint="Optional — Heirloom, Gesha, Bourbon.">
            <TextInput
              value={draft.variety}
              onChange={(e) => onChange({ variety: e.target.value })}
              key={glow("variety").key}
              className={glow("variety").className}
            />
          </Field>

          <Field label="Notes">
            <textarea
              rows={3}
              value={draft.notes}
              onChange={(e) => onChange({ notes: e.target.value })}
              key={glow("notes").key}
              className={`w-full resize-none rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs placeholder:text-faint ${glow("notes").className}`}
              placeholder="What the roaster says it tastes like, where it came from."
            />
          </Field>
        </>
      )}
    </div>
  );
}

/*
 * The empty photo band on a coffee is also where the label reader is found.
 * It used to appear only once a photo was in, which meant finding it by
 * accident; now the band says what a photo of the bag is for before there is
 * one. Offline it says nothing of the sort, since the reader cannot run.
 */
const BAG_COPY: PhotoCopy = {
  emptyTitle: "Photograph the bag",
  emptyHint: "Finca can read the label and fill this in.",
  addedHint: "Saved with the coffee.",
  existingHint: "Kept with this coffee.",
};

const BAG_COPY_OFFLINE: PhotoCopy = {
  ...BAG_COPY,
  emptyHint: "Optional — the front of the bag.",
};

/* -------------------------------------------------------------------------- */

type ReaderState =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "done"; filled: number }
  | { kind: "error"; message: string };

/** The fields the reader may fill, in the order they are on screen. */
const FILL_ORDER = [
  "name",
  "roaster",
  "region",
  "process",
  "roast_level",
  "variety",
  "notes",
] as const;
const COMPACT_FIELDS = new Set<string>([
  "name",
  "roaster",
  "region",
  "process",
  "roast_level",
]);

/** Between one field filling and the next. */
const FILL_STAGGER_MS = 120;

/**
 * The label reader's state and its one action.
 *
 * A button rather than something that runs by itself when a photo is picked.
 * Every scan costs a little on the owner's API account, a photo is often of
 * the beans in a cup rather than the label, and fields changing on their own
 * a few seconds after picking a picture would be a surprise mid-typing.
 *
 * It fills empty fields only. Anything already typed is the person's, and
 * the reader is a guess; where the two disagree the person wins. The one
 * exception is the roast date, which starts out as today by default rather
 * than empty, so today counts as unset. In the compact form (inside the brew
 * sheet) the hidden fields are left alone, so nothing is filled in where it
 * cannot be seen and checked.
 *
 * The answer is written in one field at a time, top to bottom, a beat apart,
 * each glowing as it lands. All at once, the form simply changed — and a
 * form that changes under you is something to distrust. One after another,
 * it reads as being filled in, and the glow is where the eye should go to
 * check. Every value is already decided when the first lands; the stagger is
 * only when each is shown.
 */
function useLabelReader({
  draft,
  compact,
  roastDate,
  onChange,
  onRoastDate,
}: {
  draft: CoffeeDraft;
  compact: boolean;
  roastDate?: string;
  onChange: (patch: Partial<CoffeeDraft>) => void;
  onRoastDate?: (date: string, fromLabel?: boolean) => void;
}) {
  const [state, setState] = useState<ReaderState>({ kind: "idle" });
  /** Field → how many times it has been filled, so each fill can restart its glow. */
  const [filled, setFilled] = useState<Map<string, number>>(new Map());
  const timers = useRef<number[]>([]);
  const file = draft.photoFile;

  /**
   * Set when the photo was picked *in order to be read* — through the scan
   * invitation — so it is read as soon as it lands instead of waiting for a
   * second tap on a button that would only ask the same question again. A
   * ref and not a call, because the photo arrives through the parent's state:
   * reading straight from the pick would be undone a render later by the
   * reset below, which runs whenever the photo changes.
   */
  const readWhenPicked = useRef(false);

  // A different photo is a fresh chance to read, or, from the invitation, a
  // read already asked for; either way an abandoned fill stops.
  useEffect(() => {
    if (readWhenPicked.current && file) {
      readWhenPicked.current = false;
      void read();
    } else {
      setState({ kind: "idle" });
    }
    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
    // `read` is this render's, which is the one holding the new photo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const read = async () => {
    if (!file) return;
    setState({ kind: "reading" });
    try {
      const fields = await scanBagLabel(file);
      const steps: (() => void)[] = [];
      for (const key of FILL_ORDER) {
        if (compact && !COMPACT_FIELDS.has(key)) continue;
        const value = fields[key as keyof LabelFields];
        if (!value || String(draft[key]).trim()) continue;
        steps.push(() => {
          onChange({ [key]: value } as Partial<CoffeeDraft>);
          setFilled((prev) => new Map(prev).set(key, (prev.get(key) ?? 0) + 1));
        });
      }
      const today = todayISODate();
      if (
        fields.roast_date &&
        onRoastDate &&
        (!roastDate || roastDate === today) &&
        fields.roast_date <= today
      ) {
        const date = fields.roast_date;
        steps.push(() => onRoastDate(date, true));
      }

      steps.forEach((step, i) => {
        timers.current.push(window.setTimeout(step, i * FILL_STAGGER_MS));
      });
      // The summary once the last field has landed, not over the top of them.
      timers.current.push(
        window.setTimeout(
          () => setState({ kind: "done", filled: steps.length }),
          Math.max(0, steps.length - 1) * FILL_STAGGER_MS,
        ),
      );
    } catch (e: unknown) {
      setState({
        kind: "error",
        message:
          e instanceof LabelScanError
            ? e.message
            : "Could not read the label just now. Fill it in by hand, or try again in a moment.",
      });
    }
  };

  return {
    state,
    filled,
    read,
    readOnArrival: () => (readWhenPicked.current = true),
  };
}

/**
 * "Read the label", under a photo picked just now.
 *
 * Only for a photo still in hand — not for one already stored against a
 * coffee being edited — and only with a connection, since there is nothing
 * it can do without one. A full-width, tinted action rather than a small
 * pill: it is the quickest way through the whole form, and it was easy to
 * miss as a chip.
 */
function LabelReaderControl({
  reader,
  online,
}: {
  reader: ReturnType<typeof useLabelReader>;
  online: boolean;
}) {
  const { state, read } = reader;

  if (state.kind === "done") {
    return (
      <p
        role="status"
        className="note-in flex items-start justify-center gap-2 text-center text-caption leading-relaxed text-muted"
      >
        {state.filled > 0 && (
          <IconCheck
            className="mt-[3px] h-3.5 w-3.5 shrink-0 text-good"
            strokeWidth={2.2}
          />
        )}
        {state.filled === 0
          ? "Nothing new on the label for the empty fields."
          : `Filled in ${state.filled === 1 ? "one field" : `${state.filled} fields`} from the label. Check them before saving.`}
      </p>
    );
  }

  if (!online && state.kind !== "reading") return null;

  const reading = state.kind === "reading";
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={read}
        disabled={reading}
        aria-live="polite"
        className="press flex min-h-12 w-full items-center justify-center gap-2.5 rounded-lg bg-accent-soft px-4 text-small font-semibold text-accent"
      >
        <IconScan className="h-[18px] w-[18px]" strokeWidth={1.8} />
        {reading ? (
          <span className="reading-text">Reading the label</span>
        ) : (
          "Read the label"
        )}
      </button>
      {state.kind === "error" && <ErrorNote>{state.message}</ErrorNote>}
    </div>
  );
}

/**
 * The way into a new coffee: photograph the bag and have it read.
 *
 * The reader used to be found only by adding a photo first — the empty photo
 * band said Finca could read the label, but it looked like what it was, an
 * optional photo slot, and the one line about reading was easy to scroll
 * past. Reading the label is the quickest way through the whole form, so it
 * gets a card of its own at the top: its own title, a button that goes
 * straight to the camera, and the same slow ring of note colours the reading
 * itself wears, so the two are recognisably one thing.
 *
 * Either button reads the photo the moment it is picked. Choosing "Scan the
 * label" was the request; asking again with a second button would be
 * ceremony. The photo is kept as the coffee's photo, as any other would be.
 *
 * Shown only for a coffee with no photo and only with a connection. Offline,
 * or once there is a photo, the ordinary photo picker takes its place.
 */
function ScanInvite({ onPick }: { onPick: (file: File) => void }) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) onPick(picked);
    e.target.value = "";
  };

  return (
    <div className="scan-invite rounded-lg">
      {/* Two inputs for the same reason as PhotoInput's: `capture` opens the
          camera but hides the library. */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onChange}
      />
      <input
        ref={libraryRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onChange}
      />

      <div className="rounded-lg bg-surface p-4 shadow-sm">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <IconScan className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <div className="text-lead font-medium leading-snug text-ink">
              Scan the label
            </div>
            <div className="text-caption leading-snug text-muted">
              Photograph the bag and Finca fills in the details for you to
              check.
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="primary"
            onClick={() => cameraRef.current?.click()}
            className="px-3 text-small"
          >
            <IconCamera className="h-4 w-4" />
            Take photo
          </Button>
          <Button
            type="button"
            onClick={() => libraryRef.current?.click()}
            className="px-3 text-small"
          >
            <IconLibrary className="h-4 w-4" />
            Library
          </Button>
        </div>
      </div>
    </div>
  );
}
