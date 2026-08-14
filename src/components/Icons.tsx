/**
 * Hand-drawn stroke icons. Deliberately not an icon library — a small, slightly
 * idiosyncratic set reads as drawn for this app rather than dropped in.
 */

interface IconProps {
  className?: string
  strokeWidth?: number
}

function Svg({
  className = 'h-6 w-6',
  strokeWidth = 1.4,
  children,
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

/** A pour-over cone above a carafe. */
export function IconBrew(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 4.5h15l-5.4 7.2h-4.2z" />
      <path d="M12 11.7v2.4" />
      <path d="M8.4 16.2h7.2v1.6a2.6 2.6 0 0 1-2.6 2.6h-2a2.6 2.6 0 0 1-2.6-2.6z" />
    </Svg>
  )
}

/** A coffee bag with a rolled top. */
export function IconBeans(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6.8 7.4h10.4l-.9 12.1a1 1 0 0 1-1 .9H8.7a1 1 0 0 1-1-.9z" />
      <path d="M6.8 7.4 8.2 4.3a1 1 0 0 1 .9-.6h5.8a1 1 0 0 1 .9.6l1.4 3.1" />
      <path d="M9.8 11.6h4.4" />
    </Svg>
  )
}

/** A clock face — the log is a record of time as much as of coffee. */
export function IconHistory(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.4V12l3 1.9" />
    </Svg>
  )
}

export function IconSettings(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3.8 7.5h16.4M3.8 12h16.4M3.8 16.5h16.4" />
      <circle cx="8.6" cy="7.5" r="1.9" fill="var(--surface)" />
      <circle cx="15" cy="12" r="1.9" fill="var(--surface)" />
      <circle cx="10.2" cy="16.5" r="1.9" fill="var(--surface)" />
    </Svg>
  )
}

export function IconBack(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M14.5 5.5 8 12l6.5 6.5" />
    </Svg>
  )
}

export function IconChevron(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9.5 5.5 16 12l-6.5 6.5" />
    </Svg>
  )
}

export function IconPlus(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  )
}

export function IconClose(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  )
}

export function IconCheck(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.8 12.6 9.4 17 19 6.8" />
    </Svg>
  )
}

export function IconCamera(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3.6 8.6h3.1l1.5-2.3h7.6l1.5 2.3h3.1v10.1H3.6z" />
      <circle cx="12" cy="13.4" r="3.4" />
    </Svg>
  )
}

/** Overlapping frames — a photo library rather than a single shot. */
export function IconLibrary(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8.2 4.6h11.2v11.2H8.2z" />
      <path d="M15.8 19.4H4.6V8.2" />
      <circle cx="12.1" cy="8.4" r="1.4" />
      <path d="M8.2 14.2l3.1-3 4.3 4.6" />
    </Svg>
  )
}

/** Two interlocking links — used to show two values tied together. */
export function IconLink(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10.2 13.8a3.6 3.6 0 0 1 0-5.1l2.1-2.1a3.6 3.6 0 1 1 5.1 5.1l-1 1" />
      <path d="M13.8 10.2a3.6 3.6 0 0 1 0 5.1l-2.1 2.1a3.6 3.6 0 1 1-5.1-5.1l1-1" />
    </Svg>
  )
}

export function IconTrash(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.8 6.6h14.4M9.4 6.6V4.4h5.2v2.2" />
      <path d="M6.6 6.6 7.5 20h9l.9-13.4" />
      <path d="M10.4 10v6.2M13.6 10v6.2" />
    </Svg>
  )
}

export function IconSearch(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="10.8" cy="10.8" r="6.2" />
      <path d="m15.4 15.4 4.2 4.2" />
    </Svg>
  )
}

export function IconFilter(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 6.5h16M7 12h10M10 17.5h4" />
    </Svg>
  )
}
