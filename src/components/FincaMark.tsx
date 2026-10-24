/**
 * The Finca mark: a pour-over server, solid, with its handle cut out.
 *
 * The path was traced from the reference bitmap rather than drawn by eye —
 * the outline was extracted by thresholding the image, following the border
 * for the body, and flooding the background to find the handle opening as a
 * second ring. Both are wound so `evenodd` leaves the opening empty.
 *
 * Corners are left sharp, which is what the reference has.
 */

export const MARK_OUTER =
  'M13.7 9.7L42.6 9.7L43 10.6L41.7 14.7L42.2 15.8L50.7 16.2L52.2 16.9L54.6 19.8L59 35.1L59 37.5' +
  'L58.1 39.9L56.4 41.6L49.6 45.1L46.7 51.2L42.8 54.1L12.4 54.3L9.8 53.4L5.7 48.6L5 44.7L13.1 20' +
  'L13.1 17.8L12.2 16L8.5 13.8L7.9 12.8L11.1 10.6L13.7 9.7Z'

export const MARK_HOLE =
  'M41.9 19.3L49.6 19.3L51.6 21.3L55.9 36.8L54.6 38.8L49 41.8L47.9 40.5L41.5 21.1L41.9 19.3Z'

/**
 * The viewBox is trimmed to the artwork rather than left at 0 0 64 64.
 * The path occupies x 5–59 and y 9.7–54.3, so a square box wrapped it in
 * uneven padding and nothing set beside it could be aligned honestly.
 * Trimmed, the element's box is the mark, and `height` means what it says.
 */
export function FincaMark({ className = 'h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="5 9.7 54 44.6"
      className={className}
      style={{ width: 'auto' }}
      fill="currentColor"
      aria-hidden="true"
    >
      <path fillRule="evenodd" d={`${MARK_OUTER} ${MARK_HOLE}`} />
    </svg>
  )
}

/**
 * The mark as a tab icon, for the Brew tab: the tab the app is named after
 * wears the app's mark.
 *
 * Outlined when the tab is not chosen, filled when it is. The other tab
 * icons are thin line drawings, and the solid mark dropped among them was
 * the one heavy shape in the bar; drawn as its own outline at their weight
 * it sits with them, and filling it is the iOS way of saying "this tab",
 * on top of the lift and the accent the bar already gives the chosen one.
 *
 * In a square box centred on the artwork, so it stands where the old icon
 * stood and its label lines up with its neighbours'. The stroke does not
 * scale with the box (`vectorEffect`), so `strokeWidth` is in pixels, the
 * same 1.5 and 1.9 the other icons are given in their 24-unit boxes.
 */
export function FincaTabIcon({
  className = 'h-6 w-6',
  strokeWidth = 1.5,
  filled = false,
}: {
  className?: string
  strokeWidth?: number
  filled?: boolean
}) {
  return (
    <svg viewBox="3 3 58 58" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        d={`${MARK_OUTER} ${MARK_HOLE}`}
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className="transition-[fill] duration-(--duration-quick)"
      />
    </svg>
  )
}
