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
  strokeWidth = 1.6,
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

/**
 * A dripper above a cup.
 *
 * Every decision here is about the 24px it is actually seen at.
 *
 * The cone ends in a flat outlet rather than a point. A point is a funnel — a
 * thing you pour through — and the flat is the one detail that says this is a
 * brewer with a hole in the bottom and a paper in it. Two units of flat
 * between the corner curves is the least that still reads as a flat once the
 * whole drawing is twenty-four pixels tall.
 *
 * The cup is wider than it used to be, and deep enough to be a bowl rather
 * than a tray. The cone is the biggest thing here by some way, and the old cup
 * was small enough under it that the icon hung off its own top edge.
 *
 * The gap between them is quoted in stroke, not in path. At the weight the
 * active tab draws, the line eats nearly a unit off each side of it, so the
 * 3.7 between the two shapes is 1.8 of actual daylight — close, which is the
 * point: they should read as a dripper standing on a cup, one object, and the
 * wider gaps tried on the way here read as two objects that happened to be
 * stacked. Anything tighter and the two strokes close up at tab-bar size.
 *
 * The vertical centring is on the same reckoning, since the strokes on the
 * outer edges count too: the paths sit a little high of centre so that the
 * finished icon sits on it. And the whole thing is drawn to the extents its
 * neighbours use — a hair under the bag, a hair over the clock — because what
 * makes a row of icons look level is their ink, not their boxes.
 */
export function IconBrew(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5.47 4.84Q4.9 3.9 6 3.9L18 3.9Q19.1 3.9 18.53 4.84L14.97 10.79Q14.3 11.9 13 11.9L11 11.9Q9.7 11.9 9.03 10.79Z" />
      <path d="M7.3 15.6L16.7 15.6L16.7 17.85Q16.7 20.1 13.1 20.1L10.9 20.1Q7.3 20.1 7.3 17.85Z" />
    </Svg>
  )
}

/** A coffee bag with a rolled top. */
export function IconBeans(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6.5 7.6h11a0 0 0 0 1 0 0l-.85 11.5a2 2 0 0 1-2 1.85H9.35a2 2 0 0 1-2-1.85z" />
      <path d="M6.5 7.6 8 4.4a1.2 1.2 0 0 1 1.1-.7h5.8a1.2 1.2 0 0 1 1.1.7l1.5 3.2" />
      <path d="M9.9 11.9h4.2" />
    </Svg>
  )
}

/**
 * A cupping bowl, traced from photographs of the standard one, for Work mode's
 * Cupping tab (routes/Cupping.tsx).
 *
 * What makes it a cupping bowl and not a soup bowl is the profile: the top
 * third of the wall stands nearly upright, then turns in at a soft shoulder
 * about halfway down and sits on a short foot. That turn is the whole drawing.
 * The rim is an ellipse, three-quarter on, so the bowl reads as open; the
 * owner picked this over a pure side view and over versions with the coffee's
 * surface, a band at the shoulder or a spoon, which crowded it at 24px. The
 * first icon here was a round bowl with a spoon across it, which looked like
 * any bowl.
 */
export function IconCupping(props: IconProps) {
  return (
    <Svg {...props}>
      <ellipse cx="12" cy="7.5" rx="8.5" ry="3" />
      <path d="M3.5 7.5C3.5 10.2 3.8 11.8 4.3 12.6C5.2 14.4 6.6 16.1 8 17V18.6H16V17C17.4 16.1 18.8 14.4 19.7 12.6C20.2 11.8 20.5 10.2 20.5 7.5" />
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

/**
 * The share glyph: a tray with something leaving it upwards.
 *
 * The one icon in this set that is not drawn for Finca. It is the shape iOS
 * puts on every share control, and a hand-drawn alternative would be a worse
 * icon for being more ours — this is a place where being instantly recognised
 * beats being characteristic, because the whole point of it is that somebody
 * looks at a header and knows without reading which one sends a picture.
 *
 * The tray is drawn as an open path rather than a closed box with the arrow
 * over it: the gap is where the arrow leaves, and closing it would put a line
 * across the one thing the icon is about.
 */
export function IconShare(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8.6 9.4H6.4a2 2 0 0 0-2 2v7.1a2 2 0 0 0 2 2h11.2a2 2 0 0 0 2-2v-7.1a2 2 0 0 0-2-2h-2.2" />
      <path d="M12 13.6V3.5" />
      <path d="M8.5 7 12 3.5 15.5 7" />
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

/** A pencil, for "this one can be changed" on something that is otherwise a button. */
export function IconEdit(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M15.5 5.5 18.5 8.5 9 18l-4 1 1-4 9.5-9.5Z" />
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

/** An open book: the recipes there are to browse. */
export function IconRecipes(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 6.8C10.2 5.5 7.6 5 4.4 5.2v12.6c3.2-.2 5.8.3 7.6 1.6 1.8-1.3 4.4-1.8 7.6-1.6V5.2C16.4 5 13.8 5.5 12 6.8z" />
      <path d="M12 6.8v12.6" />
    </Svg>
  )
}

/** A cup with two handles on a foot: a championship won. */
export function IconTrophy(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7.6 4.4h8.800v5.200a4.4 4.4 0 0 1-8.8 0z" />
      <path d="M7.6 6H4.600c0 3 1.2 4.8 3.4 5.200M16.4 6h3c0 3-1.2 4.8-3.4 5.2" />
      <path d="M12 14v5.400M8.6 19.400h6.8" />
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

/**
 * A viewfinder with a line across it: the label reader. Corners rather than a
 * box, because a box is a photo and corners are something being looked at.
 */
export function IconScan(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 8.5V6a2 2 0 0 1 2-2h2.5" />
      <path d="M15.5 4H18a2 2 0 0 1 2 2v2.5" />
      <path d="M20 15.5V18a2 2 0 0 1-2 2h-2.5" />
      <path d="M8.5 20H6a2 2 0 0 1-2-2v-2.5" />
      <path d="M7.5 12h9" />
    </Svg>
  )
}

/**
 * Two sparks: the recipe suggester. The one mark that already means
 * "something will be worked out for you", so it is used for that and nothing
 * else.
 */
/** A drop of water, with the glint that makes it a drop and not a pin. */
export function IconDrop(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.8c3 3.6 5.3 6.5 5.3 9.6a5.3 5.3 0 0 1-10.6 0c0-3.1 2.3-6 5.3-9.6z" />
      <path d="M9.5 13.7a2.5 2.5 0 0 0 2.1 2.4" />
    </Svg>
  )
}

/**
 * An ice cube, drawn as a cube seen from a little above: the top face as a
 * rhombus and the two near edges dropped from it. A glint on the top face is
 * what makes it ice and not a box.
 */
export function IconIce(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 4.5 19 8v8l-7 3.5L5 16V8z" />
      <path d="M5 8l7 3.5L19 8M12 11.5v8" />
      <path d="M10.2 7.6 12 6.8" />
    </Svg>
  )
}

export function IconSuggest(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 4.5 11.6 9l4.4 1.6-4.4 1.6L10 16.7l-1.6-4.5L4 10.6 8.4 9z" />
      <path d="M17.5 14.5 18.3 16.7l2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </Svg>
  )
}

/** An envelope — for anything that arrives by email. */
export function IconMail(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <path d="m4.5 7.5 7.5 5.5 7.5-5.5" />
    </Svg>
  )
}

/**
 * A scale: the plate on top, the body under it, and the one dot of a readout.
 * The dot is a nod to the Dot itself, which has no screen and only a light.
 */
export function IconScale(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 7.5h12" />
      <rect x="4" y="10.5" width="16" height="8.5" rx="2.5" />
      <circle cx="12" cy="14.75" r="1.4" />
    </Svg>
  )
}
