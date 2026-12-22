/**
 * "New", on the way in to something that was not there last time.
 *
 * Solid, in the water's blue: nothing else at the top of the Brew tab is
 * blue, and the copper it was drawn in first sank into the suggester's tile
 * beside it. It pops in and pulses (`tag-pop` in theme.css). Whoever shows it
 * decides when it has done its job.
 */
export function NewTag({ className = '' }: { className?: string }) {
  return (
    <span className={`tag-pop rounded-full bg-water px-2 py-0.5 text-micro font-semibold text-surface ${className}`}>
      New
    </span>
  )
}
