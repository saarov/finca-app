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

export function FincaMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d={`${MARK_OUTER} ${MARK_HOLE}`} />
    </svg>
  )
}
