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
 * Its outline, in both states, at the other tab icons' line weight: the
 * chosen tab only thickens, as Beans and History do. It was filled when
 * chosen at first, the iOS way, and a solid shape beside two line drawings
 * looked out of place; the owner kept the logo's shape and dropped the fill.
 *
 * The handle is one line, not the logo's two. In the logo it is a thin band
 * of solid round an opening, and outlined as drawn, its outer edge and the
 * opening's ran a pixel apart at tab size and merged into one stroke twice
 * as thick as everything else. So the body is the logo's outline with the
 * handle taken off, its right side following the opening's inside edge, and
 * the handle is drawn down the middle of the band (`TAB_BODY`, `TAB_HANDLE`).
 *
 * The box is wider than the artwork on purpose, so its ink comes out about
 * the size of the cup and the clock beside it: in a box trimmed to the mark
 * it filled the whole 24px and stood a size larger than its neighbours.
 * Centred on the artwork, so the label still lines up with theirs. The stroke
 * does not scale with the box (`vectorEffect`), so `strokeWidth` is in
 * pixels, the same 1.5 and 1.9 the other icons get in their 24-unit boxes.
 */
const TAB_BODY =
  'M13.7 9.7L42.6 9.7L43 10.6L41.7 14.7L41.5 21.1L47.9 40.5L48.4 43.6L46.7 51.2L42.8 54.1L12.4 54.3' +
  'L9.8 53.4L5.7 48.6L5 44.7L13.1 20L13.1 17.8L12.2 16L8.5 13.8L7.9 12.8L11.1 10.6Z'
const TAB_HANDLE = 'M42 17.6L50.1 17.8Q52.6 18 53.3 20.6L57.3 35.8Q57.8 38.4 55.4 39.8L48.9 43.4'

export function FincaTabIcon({
  className = 'h-6 w-6',
  strokeWidth = 1.5,
}: {
  className?: string
  strokeWidth?: number
}) {
  return (
    <svg viewBox="-1 -1 66 66" className={className} aria-hidden="true">
      <path
        d={`${TAB_BODY} ${TAB_HANDLE}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
