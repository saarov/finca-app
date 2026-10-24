import { NavLink } from 'react-router-dom'
import { IconBeans, IconHistory } from './Icons'
import { FincaTabIcon } from './FincaMark'

// Brew wears the app's mark, filled when chosen (see FincaTabIcon); the
// others are line icons that only thicken.
const BrewIcon = ({ className, strokeWidth, active }: TabIconProps) => (
  <FincaTabIcon className={className} strokeWidth={strokeWidth} filled={active} />
)
const BeansIcon = ({ className, strokeWidth }: TabIconProps) => (
  <IconBeans className={className} strokeWidth={strokeWidth} />
)
const HistoryIcon = ({ className, strokeWidth }: TabIconProps) => (
  <IconHistory className={className} strokeWidth={strokeWidth} />
)

interface TabIconProps {
  className: string
  strokeWidth: number
  active: boolean
}

const TABS = [
  { to: '/', label: 'Brew', Icon: BrewIcon, end: true },
  { to: '/beans', label: 'Beans', Icon: BeansIcon, end: false },
  { to: '/history', label: 'History', Icon: HistoryIcon, end: false },
]

export function BottomNav() {
  return (
    // A hairline along the top, always: this bar sits over scrolling content
    // on every screen, and under an 85% blur the rows passing beneath it
    // smeared into it with no edge to say where the page stopped. Drawn as an
    // inset shadow rather than a border so the bar stays 69px — everything
    // that floats above it is measured against that.
    <nav className="safe-bar-b fixed inset-x-0 bottom-0 z-30 bg-ground/85 shadow-[inset_0_1px_0_var(--hairline)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-[680px]">
        {TABS.map(({ to, label, Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `press flex flex-1 flex-col items-center gap-1 py-3 transition-colors ${
                isActive ? 'text-accent' : 'text-faint'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {/* The active icon lifts and thickens rather than only
                    changing colour, so the tab reads at a glance. */}
                <Icon
                  className={`h-[24px] w-[24px] transition-transform duration-(--duration-base) ${
                    isActive ? '-translate-y-0.5' : ''
                  }`}
                  strokeWidth={isActive ? 1.9 : 1.5}
                  active={isActive}
                />
                <span
                  className={`text-micro tracking-[0.04em] ${isActive ? 'font-semibold' : ''}`}
                >
                  {label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
