import { NavLink } from 'react-router-dom'
import { IconBeans, IconBrew, IconHistory } from './Icons'

const TABS = [
  { to: '/', label: 'Brew', Icon: IconBrew, end: true },
  { to: '/beans', label: 'Beans', Icon: IconBeans, end: false },
  { to: '/history', label: 'History', Icon: IconHistory, end: false },
]

export function BottomNav() {
  return (
    <nav className="safe-b fixed inset-x-0 bottom-0 z-30 bg-ground/85 backdrop-blur-xl">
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
                  className={`h-[24px] w-[24px] transition-transform duration-300 ${
                    isActive ? '-translate-y-0.5' : ''
                  }`}
                  strokeWidth={isActive ? 1.9 : 1.5}
                />
                <span
                  className={`text-[0.6875rem] tracking-[0.04em] ${isActive ? 'font-semibold' : ''}`}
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
