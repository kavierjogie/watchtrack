import { CalendarHeart, RefreshCw } from 'lucide-react'
import { AnimatePresence } from 'framer-motion'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../components/cards'
import { ShareStudio } from '../components/review/ShareCards'
import { Story } from '../components/review/Story'
import { Awards, Binge, Cover, DataNotes, Finale, Genres, PersonalityBadge, Timeline, TitleOfYear, TopFive } from '../components/review/sections'
import { listAllHistory } from '../lib/db'
import { buildYearReview, genreStacks, indexHistory, reviewYears, topGenres, watchingRace } from '../lib/review'
import type { ShareData, ShareVariant } from '../lib/reviewImage'
import { reviewHeadline, reviewInsights, watchingPersonality } from '../lib/reviewStory'
import type { HistoryEntry } from '../lib/types'
import { useLibrary } from '../state/library'

/**
 * Your year in WatchTrack. It opens as a story (components/review/Story.tsx): full-screen chapters you tap through.
 * Closing it, or opening /review?view=report, leaves the full report: told in posters: a cover, the title of the year, the Top Five (the share card's centrepiece),
 * a poster timeline, the biggest binge, genres, awards, a personality badge and a closing wall. Sections with nothing
 * true to say are left out. Everything is worked out on this device from the watch history (lib/review.ts for the
 * numbers, lib/reviewStory.ts for the words); this page only lays it out.
 */
export function YearReviewPage() {
  const lib = useLibrary()
  const [params, setParams] = useSearchParams()
  const [history, setHistory] = useState<HistoryEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // Fixed for the visit, so the numbers don't shift while you read (and "so far" means when you opened it).
  const [now] = useState(() => Date.now())
  // Which card the share studio opens on; null while it's closed.
  const [sharing, setSharing] = useState<ShareVariant | null>(null)
  // The story is the way in; ?view=report goes straight to the full report.
  const [story, setStory] = useState(() => params.get('view') !== 'report')

  useEffect(() => {
    let live = true
    listAllHistory()
      .then((h) => {
        if (!live) return
        setHistory(h)
        setFailed(false)
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [lib.historyVersion, attempt])

  // One pass over the history per change; switching years reuses it.
  const index = useMemo(() => (history ? indexHistory(lib.titles, history) : null), [lib.titles, history])
  const years = useMemo(() => (index ? reviewYears(index) : []), [index])
  const asked = Number(params.get('year'))
  const year = years.includes(asked) ? asked : (years[0] ?? new Date(now).getFullYear())
  const review = useMemo(() => (index ? buildYearReview(index, year, now) : null), [index, year, now])
  const personality = useMemo(() => (review ? watchingPersonality(review) : null), [review])
  // The one comparison worth a line: only when last year has enough logged to compare fairly.
  const compare = useMemo(() => (review ? (reviewInsights(review).find((i) => i.id === 'compare')?.text ?? null) : null), [review])
  const race = useMemo(() => (index && review ? watchingRace(index, review) : null), [index, review])
  const headline = useMemo(() => (review ? reviewHeadline(review, personality?.main ?? null) : ''), [review, personality])
  // All-time, to set the year's completions against: series marked completed, whenever that was.
  const allTimeCompleted = useMemo(() => lib.titles.filter((t) => t.status === 'completed' && t.mediaType !== 'movie').length, [lib.titles])
  const share = useMemo<ShareData | null>(() => (review ? { review, personality, race } : null), [review, personality, race])
  // Only these posters go on the cards: the top titles, the biggest binge, and the ones fronting each top genre.
  const shareTitles = useMemo(() => {
    const ids = new Set(review?.top.map((t) => t.titleId))
    if (review?.biggestBinge) ids.add(review.biggestBinge.titleId)
    if (review) for (const id of genreStacks(topGenres(review), (id) => !!lib.byId(id)).flat()) ids.add(id)
    return [...ids].map((id) => lib.byId(id))
  }, [review, lib])

  const closeStory = useCallback(() => setStory(false), [])
  const chooseYear = useCallback((y: number) => setParams(y === years[0] ? {} : { year: String(y) }, { replace: true }), [setParams, years])

  if (failed)
    return (
      <EmptyState
        icon={CalendarHeart}
        title="Couldn't open your history"
        body="Your library is still saved. This browser didn't let WatchTrack read it just now."
        action={
          <button type="button" className="btn-primary" onClick={() => setAttempt((n) => n + 1)}>
            <RefreshCw className="size-4" aria-hidden /> Try again
          </button>
        }
      />
    )

  if (!index || lib.loading)
    return (
      <div className="space-y-6" aria-busy aria-label="Loading your year">
        <div className="skeleton h-64 rounded-3xl" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-32 rounded-2xl" />
          ))}
        </div>
        <div className="skeleton h-72 rounded-2xl" />
      </div>
    )

  if (!review || !share)
    return (
      <EmptyState
        icon={CalendarHeart}
        title="Nothing logged yet"
        body="Mark episodes and movies watched, and your year in review fills in here: your title of the year, Top Five, biggest binge and watching personality. It's worked out on this device and never uploaded."
        action={
          <Link to="/" className="btn-primary">
            Go to Home
          </Link>
        }
      />
    )

  return (
    <div className="review-stage relative -mx-4 overflow-hidden text-fg sm:mx-auto sm:max-w-6xl sm:rounded-[2rem] sm:border sm:border-white/6 sm:shadow-pop">
      <Cover review={review} headline={headline} byId={lib.byId} years={years} year={year} onYear={chooseYear} onPlay={() => setStory(true)} />
      <div className="space-y-28 px-5 pb-12 pt-6 sm:space-y-36 sm:px-10">
        <TitleOfYear review={review} byId={lib.byId} onShare={() => setSharing('title')} />
        <TopFive review={review} byId={lib.byId} onShare={() => setSharing('top')} />
        <Timeline review={review} byId={lib.byId} />
        <Binge review={review} byId={lib.byId} />
        <Genres review={review} byId={lib.byId} onShare={() => setSharing('genres')} />
        <Awards review={review} byId={lib.byId} />
        <PersonalityBadge personality={personality} onShare={() => setSharing('personality')} />
        <Finale review={review} byId={lib.byId} compare={compare} onShare={() => setSharing('stats')} />
        <DataNotes review={review} undated={index.undated} duplicates={index.duplicates} />
      </div>
      {story && (
        <Story key={year} review={review} race={race} personality={personality} headline={headline} byId={lib.byId} allTimeCompleted={allTimeCompleted} paused={!!sharing} onShare={setSharing} onClose={closeStory} />
      )}
      <AnimatePresence>{sharing && <ShareStudio key={year} data={share} titles={shareTitles} initial={sharing} onClose={() => setSharing(null)} />}</AnimatePresence>
    </div>
  )
}
