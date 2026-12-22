import type { ReactNode } from 'react'
import { FLAVOURS } from '../lib/library'
import { noteChipColours } from '../lib/tastingNotes'

/**
 * The flavours a recipe can be made for, as one row to pick from.
 *
 * Small drawings in each flavour's own colour, the one its tag wears on the
 * rows below, so the row is a key to the list as well as a filter on it. They
 * were chips first: seven grey pills over two lines, which read as a form,
 * showed no colour until one was chosen, and pushed the first recipe half way
 * down the phone.
 *
 * One at a time, and the chosen one again to clear. The others step back
 * rather than vanish, since the next tap is usually on one of them. The row
 * fits a phone as it is and scrolls on the narrowest.
 *
 * The lists behind the switch are made for different flavours, and swapping
 * the row for another made two of them appear from nowhere and the rest jump
 * aside. So all of them are always here, each in a slot that takes an equal
 * share of the row, and the ones this list has nothing for give up their share
 * over the same moment the switch takes to slide. `open` folds the whole row
 * the same way, for the list that is not filtered.
 */
export function FlavourFilter({
  offered,
  open,
  chosen,
  onChange,
}: {
  /** The flavours the list on show has something for. */
  offered: string[]
  open: boolean
  chosen: string | null
  onChange: (flavour: string | null) => void
}) {
  return (
    <div
      inert={!open}
      className={`-mx-6 grid transition-[grid-template-rows,opacity,margin] duration-(--duration-base) ease-(--ease-out) ${
        open ? 'mt-7 grid-rows-[1fr]' : 'mt-0 grid-rows-[0fr] opacity-0'
      }`}
    >
      <div
        role="group"
        aria-label="Flavour"
        className="flex min-h-0 overflow-x-auto overflow-y-hidden px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {FLAVOURS.map(({ name, note }) => {
          const on = chosen === name
          const here = offered.includes(name)
          // Chocolatey takes a little more, or its name touches both neighbours'.
          const long = name.length > 8
          return (
            <div
              key={name}
              inert={!here}
              className={`flex basis-0 justify-center ${here ? (long ? 'min-w-16' : 'min-w-12') : 'min-w-0 scale-75 opacity-0'}`}
              style={{
                flexGrow: here ? (long ? 1.25 : 1) : 0,
                transition: `flex-grow ${MOVE}, min-width ${MOVE}, scale ${MOVE}, ${here ? ARRIVE : LEAVE}`,
              }}
            >
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? null : name)}
                className={`press flex shrink-0 flex-col items-center gap-1.5 py-1 ${chosen && !on ? 'opacity-70' : ''}`}
              >
                <span
                  className="flex h-11 w-11 items-center justify-center rounded-full border transition-colors duration-(--duration-quick)"
                  style={noteChipColours(note, on)}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-6 w-6"
                    aria-hidden="true"
                  >
                    {DRAWINGS[name]}
                  </svg>
                </span>
                <span className={`text-micro ${on ? 'font-semibold text-ink' : 'font-medium text-muted'}`}>{name}</span>
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const MOVE = 'var(--duration-base) var(--ease-out)'
/** Two that arrive together start on the same spot, so they show once they have parted. */
const ARRIVE = 'opacity var(--duration-quick) var(--ease-out) 100ms'
const LEAVE = 'opacity var(--duration-tap) var(--ease-out)'

/** The solid part of a drawing: its own colour, thinned, inside the line. */
const WASH = { fill: 'currentColor', fillOpacity: 0.28 }

const DRAWINGS: Record<string, ReactNode> = {
  // A blossom.
  Floral: (
    <>
      {[0, 72, 144, 216, 288].map((turn) => (
        <ellipse key={turn} cx={12} cy={6.6} rx={3} ry={3.7} transform={`rotate(${turn} 12 12)`} {...WASH} />
      ))}
      <circle cx={12} cy={12} r={1.9} fill="currentColor" stroke="none" />
    </>
  ),
  // Two cherries on a stem.
  Fruity: (
    <>
      <circle cx={7.6} cy={16.2} r={3.9} {...WASH} />
      <circle cx={16.6} cy={17} r={3.6} {...WASH} />
      <path d="M8.4 12.300C9 8.8 11 6 14.5 4.200C14.2 8 15 11 16.3 13.4" />
      <path d="M14.5 4.200C17 3 19.6 3.8 20.6 5.900C18.2 7.2 15.8 6.6 14.5 4.200Z" {...WASH} />
    </>
  ),
  // A slice of lemon.
  Bright: (
    <>
      <circle cx={12} cy={12} r={8.8} />
      <circle cx={12} cy={12} r={6.2} strokeWidth={0} {...WASH} />
      <path d="M12 6.200V17.800M7 9.100L17 14.900M17 9.100L7 14.9" strokeWidth={1.3} />
    </>
  ),
  // A wrapped caramel.
  Sweet: (
    <>
      <circle cx={12} cy={12} r={4.7} {...WASH} />
      <path d="M7.6 10.300L3 7.800V16.200L7.6 13.700M16.4 10.300L21 7.800V16.200L16.4 13.7" />
      <path d="M10.2 12.900C10.6 11.3 12 10.3 13.7 10.6" strokeWidth={1.3} />
    </>
  ),
  // A bar of chocolate.
  Chocolatey: (
    <>
      <rect x={5.4} y={3.6} width={13.2} height={16.8} rx={1.8} {...WASH} />
      <path d="M12 3.600V20.400M5.4 9.200H18.600M5.4 14.800H18.6" />
    </>
  ),
  // A hazelnut in its cap.
  Nutty: (
    <>
      <path d="M5.3 10.800C5.3 16 8.8 18.8 12 20.800C15.2 18.8 18.7 16 18.7 10.800Z" {...WASH} />
      <path d="M4.2 10.800C4.2 6.6 7.7 4.7 12 4.700C16.3 4.7 19.8 6.6 19.8 10.800Z" />
      <path d="M12 4.700V2.8" />
    </>
  ),
  // A glass of wine.
  Funky: (
    <>
      <path d="M7.2 9.600H16.800C16.7 12.9 14.7 14.8 12 14.800C9.3 14.8 7.3 12.9 7.2 9.600Z" strokeWidth={0} {...WASH} />
      <path d="M7.7 3.400H16.300C17.8 9.6 16.2 14.8 12 14.800C7.8 14.8 6.2 9.6 7.7 3.400ZM12 14.800V20.600M8.5 20.600H15.5" />
    </>
  ),
}
