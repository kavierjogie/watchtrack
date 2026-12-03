import { ArrowRight, CalendarHeart } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listAllHistory } from '../lib/db'
import type { YearReview } from '../lib/review'
import { useLibrary } from '../state/library'
import { Poster } from './Poster'

/** Below this many watches the review is still thin, so the card says it's taking shape instead of promising a whole story. */
const FEW_WATCHES = 10

/** Where the top three posters sit in the fan: centre one in front. */
const FAN = [
  { l: 21, t: 4, w: 58, z: 3, tilt: 'group-hover:-translate-y-1' },
  { l: 0, t: 14, w: 46, z: 2, tilt: '-rotate-9 group-hover:-translate-x-1.5 group-hover:-rotate-12' },
  { l: 54, t: 14, w: 46, z: 1, tilt: 'rotate-9 group-hover:translate-x-1.5 group-hover:rotate-12' },
]

/**
 * The year this device would open on /review (the latest year with a watch), worked out the same way the page does.
 * The review code is loaded here rather than imported, so Home's first screen doesn't carry it.
 * undefined while loading, null when nothing has been watched (or the history couldn't be read).
 */
function useLatestReview() {
  const { titles, historyVersion, loading } = useLibrary()
  const [review, setReview] = useState<YearReview | null | undefined>(undefined)
  useEffect(() => {
    if (loading) return
    let live = true
    Promise.all([import('../lib/review'), listAllHistory()])
      .then(([m, history]) => {
        const index = m.indexHistory(titles, history)
        const year = m.reviewYears(index)[0]
        if (live) setReview(year === undefined ? null : m.buildYearReview(index, year, Date.now(), 3))
      })
      .catch(() => live && setReview(null))
    return () => {
      live = false
    }
  }, [titles, historyVersion, loading])
  return review
}

/** Home's way into Year in review: the user's own numbers and top posters, opening the story on /review. */
export function ReviewFeature() {
  const review = useLatestReview()
  const { byId } = useLibrary()

  if (review === undefined) return <div className="skeleton h-56 rounded-3xl sm:h-64" aria-hidden />

  // Nothing watched yet: say what's coming instead of pointing at an empty page.
  if (!review)
    return (
      <section aria-labelledby="yr-feature-h" className="card flex items-start gap-3 bg-[radial-gradient(70%_120%_at_0%_0%,var(--glow),transparent_70%)] p-4 sm:p-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-highlight-soft text-highlight">
          <CalendarHeart className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 text-sm">
          <h2 id="yr-feature-h" className="font-sans text-base font-semibold tracking-normal">
            Your year in review starts with your first watch
          </h2>
          <p className="mt-1 text-muted">Mark an episode or movie watched and WatchTrack wraps up your year as you go: your Top Five, biggest binge and watching personality.</p>
        </div>
      </section>
    )

  const { stats, year, inProgress } = review
  const early = stats.watches < FEW_WATCHES
  const posters = review.top.map((t) => ({ ...t, own: byId(t.titleId) }))
  const figures = [
    { value: review.titles, label: review.titles === 1 ? 'title' : 'titles' },
    stats.episodes > 0 && { value: stats.episodes, label: stats.episodes === 1 ? 'episode' : 'episodes' },
    stats.movies > 0 && { value: stats.movies, label: stats.movies === 1 ? 'movie' : 'movies' },
    stats.minutes >= 60 && { value: Math.round(stats.minutes / 60), label: 'hours, est.' },
  ].filter((f) => !!f)

  return (
    <section
      aria-labelledby="yr-feature-h"
      className="review-stage group relative isolate grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-4 overflow-hidden rounded-3xl border border-line p-5 transition-colors hover:border-line-strong has-focus-visible:border-line-strong sm:gap-x-8 sm:p-7 lg:p-8"
    >
      {/* The whole card opens the review. A second link, kept out of tab order and the accessibility tree, since the
          button below says the same; a stretched ::after on the button would shrink with its press scale and drop the click. */}
      <Link to="/review" viewTransition tabIndex={-1} aria-hidden className="absolute inset-0" />
      <div className="min-w-0 self-end">
        <p className="eyebrow text-highlight">
          Year in review · {year}
          {inProgress && ' so far'}
        </p>
        <h2 id="yr-feature-h" className="mt-2 text-xl leading-tight text-balance sm:text-3xl">
          {early ? 'Your year in watching is taking shape.' : 'Your year in watching, wrapped up.'}
        </h2>
      </div>

      {posters.length > 0 && (
        <div aria-hidden className="pointer-events-none relative h-32 w-24 self-center sm:row-span-2 sm:h-52 sm:w-44 lg:h-60 lg:w-52">
          {posters.map((t, i) => {
            const s = FAN[i]
            return (
              <div
                key={t.titleId}
                className={`absolute transition-transform duration-300 ease-out motion-reduce:transition-none ${s.tilt}`}
                style={{ left: `${s.l}%`, top: `${s.t}%`, width: `${s.w}%`, zIndex: s.z }}
              >
                <Poster poster={t.own?.poster ?? null} source={t.own?.source ?? null} title={t.title} mediaType={t.mediaType} className="w-full shadow-pop" />
              </div>
            )
          })}
        </div>
      )}

      <div className="col-span-2 min-w-0 sm:col-span-1">
        <p className="max-w-lg text-sm text-fg-2 sm:text-base">
          {early
            ? 'Every episode and movie you log adds to it. Open it to see what’s there so far.'
            : 'Your top titles, biggest binge and watching personality, played as a story you can share.'}
        </p>
        <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          {figures.map((f) => (
            <div key={f.label} className="flex flex-col-reverse">
              <dt className="text-xs text-muted">{f.label}</dt>
              <dd className="review-ink text-2xl leading-none font-extrabold tracking-tight tabular-nums sm:text-3xl">{f.value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
        <Link to="/review" viewTransition className="btn-primary relative mt-5 rounded-full px-5">
          {early ? 'See it so far' : 'Explore your review'} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
        </Link>
      </div>
    </section>
  )
}
