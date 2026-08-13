import { NavLink } from 'react-router-dom'
import { IconBeans, IconBrew, IconHistory } from './Icons'

const TABS = [
  { to: '/', label: 'Brew', Icon: IconBrew, end: true },
  { to: '/beans', label: 'Beans', Icon: IconBeans, end: false },
  { to: '/history', label: 'History', Icon: IconHistory, end: false },
]

export function BottomNav() {
  return (
    <nav className="safe-b fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-ground/94 backdrop-blur-md">
      <div className="mx-auto flex max-w-[680px]">
        {TABS.map(({ to, label, Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-1 py-2.5 transition-colors ${
                isActive ? 'text-accent' : 'text-faint'
              }`
            }
          >
            <Icon className="h-[22px] w-[22px]" />
            <span className="text-[0.6875rem] tracking-[0.06em]">{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
