import { NavLink, useLocation } from 'react-router-dom'
import { IconBeans, IconCupping, IconHistory } from './Icons'
import { FincaTabIcon } from './FincaMark'
import { useWorkMode } from '../lib/work'

const TABS = [
  // Brew wears the app's mark, as an outline like its neighbours (FincaTabIcon).
  { to: '/', label: 'Brew', Icon: FincaTabIcon, end: true },
  { to: '/beans', label: 'Beans', Icon: IconBeans, end: false },
  { to: '/history', label: 'History', Icon: IconHistory, end: false },
]

const CUPPING_TAB = { to: '/cupping', label: 'Cupping', Icon: IconCupping, end: false }

export function BottomNav() {
  // Work mode keeps no journal and no shelf, so the bar is only the Brew tab
  // and the routes are still there for whoever types them; see lib/work.ts.
  // The Cupping tab is for a workshop (lib/cupping.ts) and goes when it does.
  const tabs = useWorkMode() ? [TABS[0], CUPPING_TAB] : TABS
  // The cupping results go up on a television at the end of the workshop,
  // where a tab bar would only cover the bottom rows; it has its own way back.
  const { pathname } = useLocation()
  if (pathname === '/cupping/results') return null
  return (
    // A hairline along the top, always: this bar sits over scrolling content
    // on every screen, and under an 85% blur the rows passing beneath it
    // smeared into it with no edge to say where the page stopped. Drawn as an
    // inset shadow rather than a border so the bar stays 69px — everything
    // that floats above it is measured against that.
    <nav className="safe-bar-b fixed inset-x-0 bottom-0 z-30 bg-ground/85 shadow-[inset_0_1px_0_var(--hairline)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-[680px]">
        {tabs.map(({ to, label, Icon, end }) => (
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
