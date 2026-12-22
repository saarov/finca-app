import { flavourNote } from '../lib/library'
import { NOTE_CHIP_CLASS_SM, noteChipColours } from '../lib/tastingNotes'

/** What a library recipe is made for, worn as the small note chips History uses. */
export function FlavourChips({ flavours, className = '' }: { flavours: string[]; className?: string }) {
  if (flavours.length === 0) return null
  return (
    <span className={`flex flex-wrap gap-1 ${className}`}>
      {flavours.map((flavour) => (
        <span
          key={flavour}
          className={NOTE_CHIP_CLASS_SM}
          style={noteChipColours(flavourNote(flavour), false)}
        >
          {flavour}
        </span>
      ))}
    </span>
  )
}
