import { animate, m, useReducedMotion } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, Crown, FileText, Pause, Play, RotateCcw, Share2, SkipForward, Trophy, X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { BINGE_EPISODES, formatDay, genreStacks, monthState, MONTHS, topGenres, type TopTitle, type WatchingRace, type YearReview } from '../../lib/review'
import type { ShareVariant } from '../../lib/reviewImage'
import { bingeLine, reviewAwards, whyItWon, type Personality } from '../../lib/reviewStory'
import type { MediaType, Title } from '../../lib/types'
import { Logo } from '../Logo'
import { Art, PERSONALITY_ICON } from './sections'

/**
 * Year in review as a story: full-screen chapters you tap, swipe or arrow through at your own pace. Nothing advances on
 * its own. Every number comes from the same YearReview as the full report, and a chapter with nothing true to say is
 * left out. Only the chapter on screen is mounted, so only its posters load.
 */

type ById = (id: string) => Title | undefined
type Persona = { main: Personality; also: Personality[] } | null

export interface StoryProps {
  review: YearReview
  race: WatchingRace | null
  personality: Persona
  headline: string
  byId: ById
  /** Series marked completed in the whole library, to set the year's finishes against. */
  allTimeCompleted: number
  /** A share card is open over the story: keys and taps belong to it. */
  paused: boolean
  onShare: (v: ShareVariant) => void
  onClose: () => void
}

interface Chapter {
  id: string
  label: string
  share?: ShareVariant
  render: () => ReactNode
}

const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString()} ${n === 1 ? word : many}`
const MEDIA: Record<MediaType, string> = { anime: 'Anime', tv: 'Series', movie: 'Movie' }
const amount = (t: Pick<TopTitle, 'count' | 'mediaType'>) => (t.mediaType === 'movie' ? (t.count === 1 ? 'Watched once' : `Watched ${t.count} times`) : plural(t.count, 'episode'))
const longDay = (day: string) => {
  const [y, mo, d] = day.split('-').map(Number)
  return new Date(y, mo - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
}
const EASE = [0.2, 0.7, 0.2, 1] as const
/** Rises into place; Reduce Motion keeps only the fade (MotionConfig in App). */
const rise = (delay = 0, y = 18) => ({ initial: { opacity: 0, y }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay, ease: EASE } })

/**
 * Lets the chapter on screen take the next tap for itself (the title reveal uses it to reveal before moving on).
 * Returns true when it used the tap.
 */
const HoldContext = createContext<(fn: (() => boolean) | null) => void>(() => {})

// ---------- Small pieces ----------

/** Counts up to `value` once on screen. Screen readers get the number itself, not the ticking. */
function Count({ value, className = '' }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduce || value < 2) {
      el.textContent = value.toLocaleString()
      return
    }
    const c = animate(0, value, { duration: Math.min(1.8, 0.7 + value / 500), ease: EASE, onUpdate: (v) => (el.textContent = Math.round(v).toLocaleString()) })
    return () => c.stop()
  }, [value, reduce])
  return (
    <span className={`tabular-nums ${className}`}>
      <span ref={ref} aria-hidden>
        {reduce ? value.toLocaleString() : '0'}
      </span>
      <span className="sr-only">{value.toLocaleString()}</span>
    </span>
  )
}

function Eyebrow({ children, delay = 0, className = 'text-highlight' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <m.p {...rise(delay, 10)} className={`eyebrow ${className}`}>
      {children}
    </m.p>
  )
}

/**
 * A chapter's frame: centred, keeps clear of the bars, and scrolls inside itself only on very short screens.
 * --story-h is the height left for content; desktop layouts cap posters and display type against it so a chapter fits.
 */
function Page({ children, backdrop, className = '' }: { children: ReactNode; backdrop?: ReactNode; className?: string }) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      {backdrop && (
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {backdrop}
        </div>
      )}
      <div className="story-scroll absolute inset-0 overflow-y-auto overscroll-contain">
        <div className={`mx-auto flex min-h-full w-full max-w-6xl flex-col justify-center overflow-clip px-5 pb-24 pt-20 [--story-h:calc(100dvh-12rem)] sm:px-10 sm:pb-28 lg:pb-16 lg:[--story-h:calc(100dvh-9rem)] ${className}`}>{children}</div>
      </div>
    </div>
  )
}

/** One poster blurred across the whole screen under a dark scrim. */
function Wash({ id, byId, strength = 0.5 }: { id: string | undefined; byId: ById; strength?: number }) {
  if (!id || !byId(id)) return null
  return (
    <>
      <m.div initial={{ opacity: 0, scale: 1.15 }} animate={{ opacity: strength, scale: 1.05 }} transition={{ duration: 1.2, ease: EASE }} className="absolute left-1/2 top-1/2 w-[140%] max-w-none -translate-x-1/2 -translate-y-1/2 blur-3xl saturate-150 sm:w-[110%]">
        <Art id={id} byId={byId} className="w-full rounded-none" />
      </m.div>
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_40%,rgb(17_14_11/0.35),rgb(17_14_11/0.92))]" />
    </>
  )
}

// ---------- 1. Intro ----------

const FAN = [
  { x: 0, y: 0, r: -3, w: 46, z: 5 },
  { x: -34, y: 10, r: -12, w: 36, z: 4 },
  { x: 34, y: 8, r: 10, w: 36, z: 4 },
  { x: -58, y: 26, r: -18, w: 28, z: 2 },
  { x: 58, y: 24, r: 16, w: 28, z: 2 },
]

function Intro({ r, headline, byId, onStart, onSkip }: { r: YearReview; headline: string; byId: ById; onStart: () => void; onSkip: () => void }) {
  const posters = r.top.filter((t) => byId(t.titleId)).slice(0, FAN.length)
  return (
    <Page
      backdrop={
        <>
          <Wash id={r.top[0]?.titleId} byId={byId} strength={0.35} />
          <span className="review-orb absolute -right-24 -top-32 size-[34rem] rounded-full bg-[radial-gradient(circle,rgb(124_196_164/0.35),transparent_65%)] blur-2xl" />
          <span className="review-orb absolute -bottom-40 -left-32 size-[30rem] rounded-full bg-[radial-gradient(circle,rgb(233_184_114/0.18),transparent_65%)] blur-2xl [animation-delay:-8s]" />
        </>
      }
    >
      <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
        {posters.length > 0 && (
          <div aria-hidden className="relative mx-auto aspect-[5/4] w-full max-w-[19rem] sm:max-w-sm lg:order-2 lg:max-w-lg">
            {posters.map((t, i) => {
              const s = FAN[i]
              return (
                <m.div
                  key={t.titleId}
                  className="absolute left-1/2 top-0"
                  style={{ width: `${s.w}%`, zIndex: s.z, marginLeft: `-${s.w / 2}%` }}
                  initial={{ opacity: 0, y: 80, rotate: 0, x: '0%' }}
                  animate={{ opacity: 1, y: `${s.y}%`, rotate: s.r, x: `${s.x * 2.2}%` }}
                  transition={{ type: 'spring', bounce: 0.25, duration: 0.9, delay: 0.25 + (FAN.length - i) * 0.08 }}
                >
                  <Art id={t.titleId} byId={byId} name={t.title} mediaType={t.mediaType} className="w-full rounded-xl shadow-pop ring-1 ring-white/10" />
                </m.div>
              )
            })}
          </div>
        )}
        <div className="min-w-0 text-center lg:text-left">
          <m.div {...rise(0, 8)} className="flex items-center justify-center gap-2 lg:justify-start">
            <Logo className="size-6" />
          </m.div>
          <Eyebrow delay={0.1} className="mt-6 text-accent-text">
            {r.inProgress ? 'Your year so far' : 'Your year in review'}
          </Eyebrow>
          <m.p
            initial={{ opacity: 0, scale: 0.9, filter: 'blur(12px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            transition={{ duration: 0.9, delay: 0.15, ease: EASE }}
            className="review-ink mt-2 text-[clamp(5.5rem,28vw,12rem)] font-extrabold leading-[0.85] tracking-[-0.06em]"
          >
            {r.year}
          </m.p>
          <m.h2 {...rise(0.45)} className="font-display mx-auto mt-4 max-w-xl text-3xl leading-tight tracking-tight text-balance sm:text-4xl lg:mx-0">
            {headline}
          </m.h2>
          <m.p {...rise(0.6)} className="mx-auto mt-3 max-w-md text-lg text-fg-2 lg:mx-0">
            {plural(r.titles, 'title')}. One story. Here’s how {r.inProgress ? 'it’s going' : 'it went'}.
          </m.p>
          <m.div {...rise(0.75)} className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <button type="button" className="btn-primary min-h-12 rounded-full px-7 text-base" onClick={onStart}>
              <Play className="size-4" aria-hidden /> Rewind my year
            </button>
            <button type="button" className="btn-ghost min-h-12 rounded-full px-5" onClick={onSkip}>
              <SkipForward className="size-4" aria-hidden /> Skip to my summary
            </button>
          </m.div>
          <m.p {...rise(0.85)} className="mt-4 text-xs text-muted sm:hidden">
            Tap the right side to go on, the left to go back.
          </m.p>
          {r.coverage.startedThisYear && <m.p {...rise(0.9)} className="mt-5 text-xs text-muted">You started logging on {formatDay(r.coverage.from, true)}, so this is your year from then.</m.p>}
        </div>
      </div>
    </Page>
  )
}

// ---------- 2. The numbers ----------

function Numbers({ r, byId }: { r: YearReview; byId: ById }) {
  const s = r.stats
  const eps = s.episodes >= s.movies
  const lead = eps ? { n: s.episodes, unit: s.episodes === 1 ? 'episode' : 'episodes' } : { n: s.movies, unit: s.movies === 1 ? 'movie' : 'movies' }
  const mix = eps ? [r.animeEpisodes && `${r.animeEpisodes.toLocaleString()} anime`, r.tvEpisodes && `${r.tvEpisodes.toLocaleString()} TV`].filter(Boolean).join(' · ') : ''
  const rest: { n: number; label: string; note?: string }[] = [
    eps ? { n: s.movies, label: s.movies === 1 ? 'movie' : 'movies' } : { n: s.episodes, label: s.episodes === 1 ? 'episode' : 'episodes' },
    { n: r.titles, label: r.titles === 1 ? 'title' : 'different titles' },
    { n: s.completedSeries, label: 'series completed', note: r.inProgress ? 'marked completed this year' : `marked completed in ${r.year}` },
    { n: s.activeDays, label: s.activeDays === 1 ? 'day with a watch' : 'days with a watch' },
  ].filter((x) => x.n > 0)
  // A slow ribbon of the year's posters behind the numbers.
  const ribbon = r.watched.filter((t) => byId(t.titleId)).slice(0, 10)
  return (
    <Page
      backdrop={
        ribbon.length > 2 && (
          <div className="absolute inset-x-[-20%] top-1/2 -translate-y-1/2 -rotate-6 opacity-[0.16]">
            <div className="story-marquee flex w-max gap-4">
              {[...ribbon, ...ribbon].map((t, i) => (
                <Art key={i} id={t.titleId} byId={byId} className="w-28 rounded-xl sm:w-40" />
              ))}
            </div>
          </div>
        )
      }
    >
      <Eyebrow>By the numbers</Eyebrow>
      <m.h2 {...rise(0.05)} className="font-display mt-3 max-w-2xl text-3xl tracking-tight text-balance sm:text-5xl">
        {r.inProgress ? 'Here’s your year so far, counted.' : `Here’s ${r.year}, counted.`}
      </m.h2>
      <m.div {...rise(0.2)} className="mt-8 flex flex-wrap items-end gap-x-5 gap-y-1 md:mt-[min(2rem,4dvh)]">
        <Count value={lead.n} className="review-ink text-[clamp(5rem,26vw,12rem)] font-extrabold leading-[0.85] tracking-[-0.05em] md:text-[clamp(5rem,calc(var(--story-h)*0.3),12rem)]" />
        <div className="pb-3">
          <p className="font-display text-3xl sm:text-5xl">{lead.unit}</p>
          {mix.includes(' · ') && <p className="text-fg-2">{mix}</p>}
        </div>
      </m.div>
      <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-white/10 pt-6 sm:grid-cols-4 md:mt-[min(2.5rem,5dvh)]">
        {rest.map((x, i) => (
          <m.li key={x.label} {...rise(0.45 + i * 0.12)}>
            <Count value={x.n} className="text-4xl font-extrabold tracking-tight sm:text-5xl" />
            <p className="mt-1 text-sm font-semibold text-fg-2">{x.label}</p>
            {x.note && <p className="text-xs text-muted">{x.note}</p>}
          </m.li>
        ))}
      </ul>
    </Page>
  )
}

// ---------- 3. Title of the year: the reveal ----------

const HIDDEN_POSTER = { filter: 'blur(22px) brightness(0.45)', scale: 0.92, rotateY: -12 }

function Reveal({ r, byId }: { r: YearReview; byId: ById }) {
  const t = r.top[0]
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(!!reduce)
  const hold = useContext(HoldContext)
  // The build-up is short, and a tap during it reveals at once rather than skipping past.
  useEffect(() => {
    if (shown) return hold(null)
    hold(() => {
      setShown(true)
      return true
    })
    const timer = setTimeout(() => setShown(true), 1900)
    return () => {
      clearTimeout(timer)
      hold(null)
    }
  }, [shown, hold])
  const kind = MEDIA[t.mediaType].toLowerCase()
  const status = t.completed ? `Completed in ${r.year}` : null
  const words = t.title.split(/\s+/)
  const step = Math.min(0.045, 0.7 / Math.max(1, t.title.length))
  let k = 0
  return (
    <Page backdrop={shown && <Wash id={t.titleId} byId={byId} strength={0.6} />}>
      <div className="grid items-center gap-8 md:grid-cols-[auto_minmax(0,1fr)] md:gap-14">
        <div className="relative mx-auto w-52 sm:w-64 md:w-[min(16rem,calc(var(--story-h)*0.66))] lg:w-[min(20rem,calc(var(--story-h)*0.66))]">
          {/* Light rays behind the poster once it's out. */}
          {shown && (
            <m.span
              aria-hidden
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.9, ease: EASE }}
              className="absolute left-1/2 top-1/2 -z-0 size-[170%] -translate-x-1/2 -translate-y-1/2"
            >
              <span className="review-spin absolute inset-0 rounded-full bg-[repeating-conic-gradient(rgb(233_184_114/0.16)_0deg_8deg,transparent_8deg_24deg)] [mask:radial-gradient(circle,#000_20%,transparent_68%)]" />
            </m.span>
          )}
          {/* Remounted on reveal, so the unblur always runs as a fresh entrance. */}
          <m.div
            key={shown ? 'shown' : 'hidden'}
            className="relative"
            initial={shown ? HIDDEN_POSTER : false}
            animate={shown ? { filter: 'blur(0px) brightness(1)', scale: 1, rotateY: 0 } : HIDDEN_POSTER}
            transition={{ duration: 0.8, ease: EASE }}
            style={{ transformPerspective: 900 }}
          >
            <Art id={t.titleId} byId={byId} name={t.title} mediaType={t.mediaType} className="w-full rounded-2xl shadow-pop ring-1 ring-highlight/40" />
          </m.div>
          {!shown && (
            <span aria-hidden className="absolute inset-0 flex items-center justify-center">
              <span className="story-pulse font-display text-8xl text-white/80">?</span>
            </span>
          )}
          {shown && (
            <m.span
              initial={{ scale: 0, rotate: -40 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', bounce: 0.5, duration: 0.6, delay: 0.45 }}
              className="absolute -right-4 -top-4 flex size-14 items-center justify-center rounded-full bg-highlight text-on-accent shadow-pop sm:size-16"
            >
              <Crown className="size-7" aria-hidden />
            </m.span>
          )}
        </div>
        <div className="min-w-0 text-center md:text-left" aria-live="polite">
          {!shown ? (
            <>
              <Eyebrow>Out of {plural(r.titles, 'title')}, one came out on top</Eyebrow>
              <m.h2 {...rise(0.2)} className="font-display mt-4 text-4xl tracking-tight text-balance sm:text-6xl">
                Your {kind} of the year is…
              </m.h2>
              <m.p {...rise(0.6)} className="mt-6 text-sm text-muted">
                Tap to reveal
              </m.p>
            </>
          ) : (
            <>
              <Eyebrow>Your {kind} of the year</Eyebrow>
              <h2 aria-label={t.title} className="font-display mt-3 text-5xl leading-[1.02] tracking-tight text-balance break-words sm:text-6xl md:text-[clamp(2.5rem,calc(var(--story-h)*0.11),4.5rem)]">
                {words.map((w, wi) => (
                  <span key={wi} aria-hidden className="inline-block whitespace-nowrap">
                    {[...w].map((ch, ci) => (
                      <m.span key={ci} className="inline-block" initial={{ opacity: 0, y: '0.4em' }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.25 + k++ * step, ease: EASE }}>
                        {ch}
                      </m.span>
                    ))}
                    {wi < words.length - 1 && ' '}
                  </span>
                ))}
              </h2>
              <m.p {...rise(0.8)} className="review-ink mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl md:text-[clamp(2rem,calc(var(--story-h)*0.08),3rem)]">
                {amount(t)}.
              </m.p>
              <m.p {...rise(0.95)} className="mx-auto mt-3 max-w-xl text-lg text-fg-2 md:mx-0">
                {whyItWon(r, t)}
              </m.p>
              {status && (
                <m.p {...rise(1.1)} className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-highlight px-4 py-1.5 text-sm font-semibold text-on-accent">
                  <Check className="size-4" aria-hidden /> {status}
                </m.p>
              )}
            </>
          )}
        </div>
      </div>
    </Page>
  )
}

// ---------- 4. The Top Five ----------

function TopRanks({ r, byId }: { r: YearReview; byId: ById }) {
  const [first, ...rest] = r.top
  const word = ['', 'One', 'Two', 'Three', 'Four', 'Five'][r.top.length]
  // Five up to two, then number one lands last and biggest.
  const base = 0.3
  const firstDelay = base + rest.length * 0.22 + 0.25
  return (
    <Page backdrop={<Wash id={first.titleId} byId={byId} strength={0.3} />}>
      <Eyebrow>The titles that defined your year</Eyebrow>
      <m.h2 {...rise(0.05)} className="font-display mt-3 text-4xl tracking-tight sm:text-6xl">
        Your Top {word}
      </m.h2>
      <ol className="mt-8 grid gap-4 sm:gap-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:items-end">
        <m.li
          initial={{ opacity: 0, scale: 0.85, y: 30 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', bounce: 0.3, duration: 0.8, delay: firstDelay }}
          className="relative mx-auto flex w-full max-w-md items-end gap-4 md:max-w-none"
        >
          <div className="relative w-36 shrink-0 sm:w-44 md:w-[min(17rem,calc((100dvh-19rem)*0.667))]">
            <Art id={first.titleId} byId={byId} name={first.title} mediaType={first.mediaType} className="w-full rounded-2xl shadow-pop ring-2 ring-highlight/60" />
            <span className="review-ink absolute -bottom-3 -left-2 text-8xl font-extrabold leading-none tracking-tighter drop-shadow-[0_4px_18px_rgb(0_0_0/0.6)] md:text-9xl">1</span>
          </div>
          <div className="min-w-0 pb-2">
            <p className="text-[11px] font-bold tracking-[0.14em] text-highlight uppercase">{MEDIA[first.mediaType]} · Number one</p>
            <p className="font-display text-2xl leading-tight text-balance wrap-anywhere sm:text-4xl">{first.title}</p>
            <p className="text-fg-2">{amount(first)}</p>
          </div>
        </m.li>
        <li>
          <ol className="grid gap-3">
            {rest.map((t, i) => {
              const rank = i + 2
              const share = first.count ? t.count / first.count : 0
              return (
                <m.li
                  key={t.titleId}
                  initial={{ opacity: 0, x: 40 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.5, delay: base + (rest.length - 1 - i) * 0.22, ease: EASE }}
                  className="relative flex items-center gap-3 overflow-hidden rounded-2xl bg-white/[0.05] p-2 pr-4 ring-1 ring-white/8"
                >
                  {/* How close it got to number one. */}
                  <span aria-hidden className="absolute inset-y-0 left-0 bg-linear-to-r from-accent/15 to-transparent" style={{ width: `${Math.max(8, share * 100)}%` }} />
                  <span className="relative w-10 shrink-0 text-center text-3xl font-extrabold tracking-tight text-fg-2">{rank}</span>
                  <Art id={t.titleId} byId={byId} name={t.title} mediaType={t.mediaType} className="relative w-12 shrink-0 rounded-lg sm:w-14 md:w-[clamp(2.25rem,calc(var(--story-h)*0.085),3.5rem)]" />
                  <div className="relative min-w-0">
                    <p className="line-clamp-1 font-semibold wrap-anywhere">{t.title}</p>
                    <p className="text-sm text-muted">
                      {MEDIA[t.mediaType]} · {amount(t)}
                    </p>
                  </div>
                </m.li>
              )
            })}
          </ol>
        </li>
      </ol>
    </Page>
  )
}

// ---------- 5. The Watching Race ----------

function Race({ race, byId }: { race: WatchingRace; byId: ById }) {
  const reduce = useReducedMotion()
  const last = race.frames.length - 1
  const [f, setF] = useState(reduce ? last : 0)
  const [playing, setPlaying] = useState(!reduce)
  const running = playing && f < last
  useEffect(() => {
    if (!running) return
    const t = setTimeout(() => setF((x) => x + 1), f === 0 ? 1100 : 850)
    return () => clearTimeout(t)
  }, [running, f])
  const frame = race.frames[f]
  const max = Math.max(1, ...race.frames[last].counts)
  const leader = race.racers[0]
  const done = f === last
  const caption = race.leadChanges ? `The lead changed hands ${race.leadChanges === 1 ? 'once' : `${race.leadChanges} times`} before ${leader.title} took it.` : `${leader.title} led from the moment it started.`
  return (
    <Page>
      <Eyebrow>The Watching Race</Eyebrow>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <m.h2 {...rise(0.05)} className="font-display text-4xl tracking-tight sm:text-6xl md:text-[clamp(2.25rem,calc(var(--story-h)*0.09),3.75rem)]">
          How your top {race.racers.length} got there
        </m.h2>
        <p className="font-display text-5xl tabular-nums text-highlight sm:text-6xl md:text-[clamp(2.25rem,calc(var(--story-h)*0.09),3.75rem)]" aria-live="polite">
          {MONTHS[frame.month].slice(0, 3)}
        </p>
      </div>
      <p className="mt-2 text-sm text-fg-2">Watches logged by the end of each month. Real dates, not a re-enactment.</p>
      {/* Rank numbers stay put; the titles slide past each other when one overtakes another. */}
      <div className="mt-6 flex gap-3 md:mt-[min(1.5rem,2.5dvh)]">
        <ol aria-hidden className="grid shrink-0 gap-2.5">
          {frame.order.map((i, pos) => (
            <li key={pos} className={`flex h-15 w-6 items-center justify-end text-xl font-extrabold tabular-nums sm:h-18 md:h-[clamp(2.5rem,calc(var(--story-h)*0.09),4.5rem)] ${pos === 0 && frame.counts[i] ? 'text-highlight' : 'text-muted'}`}>
              {pos + 1}
            </li>
          ))}
        </ol>
        <ol className="grid min-w-0 flex-1 gap-2.5">
          {frame.order.map((i) => {
            const t = race.racers[i]
            const c = frame.counts[i]
            const lead = frame.order[0] === i && c > 0
            return (
              <m.li layout="position" key={t.titleId} transition={{ type: 'spring', bounce: 0.15, duration: 0.6 }} className="flex h-15 items-center gap-3 sm:h-18 md:h-[clamp(2.5rem,calc(var(--story-h)*0.09),4.5rem)]">
                <Art id={t.titleId} byId={byId} name={t.title} mediaType={t.mediaType} className="w-10 shrink-0 rounded-md sm:w-12 md:w-[clamp(1.5rem,calc(var(--story-h)*0.06),3rem)]" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 text-sm font-semibold wrap-anywhere sm:text-base">{t.title}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="h-3 flex-1 rounded-full bg-white/[0.06] sm:h-4">
                      <span className={`block h-full rounded-full transition-[width] duration-700 ease-out ${lead ? 'bg-linear-to-r from-accent to-highlight' : 'bg-accent/55'}`} style={{ width: `${(c / max) * 100}%` }} />
                    </span>
                    <span className="w-10 shrink-0 text-right text-sm font-bold tabular-nums">{c.toLocaleString()}</span>
                  </div>
                </div>
              </m.li>
            )
          })}
        </ol>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3 md:mt-[min(1.5rem,2.5dvh)]">
        <button
          type="button"
          className="btn-secondary min-h-11 rounded-full px-5"
          onClick={() => {
            if (running) return setPlaying(false)
            if (done) setF(0)
            setPlaying(true)
          }}
        >
          {running ? <Pause className="size-4" aria-hidden /> : done ? <RotateCcw className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {running ? 'Pause' : done ? 'Replay the race' : 'Play'}
        </button>
        <label className="flex min-w-48 flex-1 items-center gap-3 text-xs text-muted">
          <span className="sr-only">Month</span>
          <input
            type="range"
            min={0}
            max={last}
            value={f}
            aria-valuetext={MONTHS[frame.month]}
            onChange={(e) => {
              setPlaying(false)
              setF(Number(e.target.value))
            }}
            className="w-full accent-[var(--accent)]"
          />
        </label>
      </div>
      <p className={`mt-4 text-lg text-fg-2 md:mt-[min(1rem,1.5dvh)] transition-opacity duration-500 ${done ? 'opacity-100' : 'opacity-0'}`}>{caption}</p>
    </Page>
  )
}

// ---------- 6. Biggest binge ----------

function Binge({ r, byId }: { r: YearReview; byId: ById }) {
  const b = r.biggestBinge!
  const typical = Math.round(r.perActiveDay * 10) / 10
  return (
    <Page backdrop={<Wash id={b.titleId} byId={byId} strength={0.4} />}>
      <div className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:gap-14">
        <div className="relative mx-auto w-44 sm:w-56 md:w-[min(14rem,calc(var(--story-h)*0.6))] lg:w-[min(18rem,calc(var(--story-h)*0.6))]">
          {/* The day's episodes, stacked up behind the poster. */}
          {[3, 2, 1].map((n) => (
            <m.span
              key={n}
              aria-hidden
              initial={{ opacity: 0, x: 0, y: 0, rotate: 0 }}
              animate={{ opacity: 1, x: n * 12, y: n * 5, rotate: n * 3.5 }}
              transition={{ type: 'spring', bounce: 0.3, duration: 0.7, delay: 0.3 + (3 - n) * 0.1 }}
              className={`absolute inset-0 rounded-2xl ring-1 ${n % 2 ? 'bg-accent/25 ring-accent/30' : 'bg-highlight/25 ring-highlight/30'}`}
            />
          ))}
          <m.div {...rise(0.1, 30)} className="relative">
            <Art id={b.titleId} byId={byId} name={b.title} className="w-full rounded-2xl shadow-pop" />
          </m.div>
        </div>
        <div className="min-w-0 max-md:text-center">
          <Eyebrow>Your biggest binge</Eyebrow>
          <m.h2 {...rise(0.15)} className="font-display mt-3 text-5xl leading-[1.02] tracking-tight sm:text-7xl md:text-[clamp(3rem,calc(var(--story-h)*0.1),4.5rem)]">
            <Count value={b.count} className="review-ink font-sans font-extrabold" /> episodes.
            <br />
            One day.
          </m.h2>
          <m.p {...rise(0.4)} className="mt-4 text-lg text-fg-2">
            {b.title}, on {longDay(b.day)}. {bingeLine(b.count)}
          </m.p>
          {/* That day against an ordinary one: both from the log. */}
          <m.div {...rise(0.6)} className="mt-8 space-y-3 text-left">
            {[
              { label: 'That day', n: b.count, w: 100, tone: 'bg-linear-to-r from-accent to-highlight' },
              { label: 'Your average watching day', n: typical, w: (typical / Math.max(b.count, typical)) * 100, tone: 'bg-white/30' },
            ].map((x, i) => (
              <div key={x.label}>
                <div className="flex justify-between text-sm">
                  <span className="font-semibold">{x.label}</span>
                  <span className="tabular-nums text-fg-2">{x.n.toLocaleString()}</span>
                </div>
                <div className="mt-1 h-3 overflow-hidden rounded-full bg-white/[0.06]">
                  <m.div className={`h-full rounded-full ${x.tone}`} initial={{ width: 0 }} animate={{ width: `${Math.max(2, x.w)}%` }} transition={{ duration: 0.9, delay: 0.8 + i * 0.2, ease: EASE }} />
                </div>
              </div>
            ))}
            {r.bingeSessions > 1 && <p className="pt-1 text-sm text-muted">One of {r.bingeSessions} days you watched {BINGE_EPISODES}+ episodes of the same show.</p>}
          </m.div>
        </div>
      </div>
    </Page>
  )
}

// ---------- 7. Timeline ----------

function Timeline({ r, byId }: { r: YearReview; byId: ById }) {
  const busiest = r.busiestMonth && r.byMonth.filter((m) => m.watches).length > 1 ? r.busiestMonth : null
  const quiet = r.byMonth.filter((mo, i) => monthState(r, i) === 'tracked' && !mo.watches && !(r.inProgress && Number(r.coverage.to.slice(5, 7)) - 1 === i)).length
  const peak = Math.max(1, ...r.byMonth.map((mo) => mo.watches))
  return (
    <Page>
      <Eyebrow>Your watching timeline</Eyebrow>
      <m.h2 {...rise(0.05)} className="font-display mt-3 text-3xl tracking-tight text-balance sm:text-5xl">
        {busiest ? (
          <>
            <span className="text-highlight">{MONTHS[busiest.month]}</span> was your busiest month.
          </>
        ) : (
          'Your year, month by month.'
        )}
      </m.h2>
      <m.p {...rise(0.15)} className="mt-2 text-fg-2">
        {[busiest && plural(busiest.count, 'watch', 'watches') + ` in ${MONTHS[busiest.month]}`, quiet > 0 && plural(quiet, 'quiet month'), r.coverage.startedThisYear && `tracking began ${formatDay(r.coverage.from)}`].filter(Boolean).join(' · ')}
      </m.p>
      <ol className="mt-6 grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-6 sm:gap-x-4 lg:grid-cols-12 lg:gap-x-3">
        {r.byMonth.map((mo, i) => {
          const state = monthState(r, i)
          const id = mo.titles.find((t) => byId(t.titleId))?.titleId
          const hot = busiest?.month === i
          // The month we're in isn't over: it's "so far", never "quiet".
          const now = r.inProgress && Number(r.coverage.to.slice(5, 7)) - 1 === i
          const empty = state === 'untracked' ? 'Not tracked' : state === 'future' ? 'To come' : !mo.watches ? (now ? 'Nothing yet' : 'Quiet') : null
          return (
            <m.li key={i} {...rise(0.15 + i * 0.05, 14)} className="min-w-0">
              <p className={`text-xs font-bold tracking-wide uppercase ${hot ? 'text-highlight' : 'text-fg-2'}`}>{MONTHS[i].slice(0, 3)}
                {now && <span className="ml-1 font-semibold tracking-normal text-muted normal-case">so far</span>}
              </p>
              <div className={`relative mt-1 rounded-lg ${hot ? 'ring-2 ring-highlight' : ''}`}>
                {empty || !id ? (
                  <div className={`flex aspect-[2/3] items-center justify-center rounded-lg border border-dashed p-1 text-center text-[11px] ${state === 'tracked' ? 'border-white/15 text-muted' : 'border-white/8 text-faint'}`}>{empty ?? `${mo.watches}`}</div>
                ) : (
                  <Art id={id} byId={byId} className="w-full rounded-lg" />
                )}
                {!empty && <span className="absolute bottom-1 right-1 rounded-full bg-black/75 px-1.5 text-[11px] font-bold tabular-nums text-white">{mo.watches}</span>}
              </div>
              {/* A small activity bar under each month. */}
              <div className="mt-1.5 h-1 rounded-full bg-white/[0.06]">
                <m.div className={`h-full rounded-full ${hot ? 'bg-highlight' : 'bg-accent/70'}`} initial={{ width: 0 }} animate={{ width: `${(mo.watches / peak) * 100}%` }} transition={{ duration: 0.6, delay: 0.5 + i * 0.05, ease: EASE }} />
              </div>
            </m.li>
          )
        })}
      </ol>
      <p className="mt-4 text-xs text-muted">Each month shows its most-watched title and how many watches you logged.</p>
    </Page>
  )
}

// ---------- 8. Genres ----------

function Genres({ r, byId }: { r: YearReview; byId: ById }) {
  const picks = topGenres(r)
  const stack = genreStacks(picks, (id) => !!byId(id))[0] ?? []
  const bars = r.genres.slice(0, 5)
  const top = picks[0]
  return (
    <Page>
      <div className="grid items-center gap-8 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-14">
        <div aria-hidden className="relative mx-auto aspect-[2/3] w-36 sm:w-48 md:w-56">
          {[stack[1], stack[2], stack[0]].map(
            (id, j) =>
              id && (
                <m.div
                  key={id}
                  className="absolute inset-0"
                  initial={{ opacity: 0, rotate: 0, x: 0 }}
                  animate={{ opacity: 1, rotate: [-10, 10, 0][j], x: ['-30%', '30%', '0%'][j], scale: j < 2 ? 0.88 : 1 }}
                  transition={{ type: 'spring', bounce: 0.3, duration: 0.8, delay: 0.2 + j * 0.1 }}
                >
                  <Art id={id} byId={byId} className="w-full rounded-xl shadow-pop" />
                </m.div>
              ),
          )}
        </div>
        <div className="min-w-0">
          <Eyebrow>Your top genres</Eyebrow>
          <m.h2 {...rise(0.05)} className="font-display mt-3 text-4xl tracking-tight text-balance sm:text-6xl">
            Mostly, you were into <span className="review-ink">{top.name}</span>.
          </m.h2>
          <ol className="mt-8 space-y-3">
            {bars.map((g, i) => {
              const share = g.titles / r.genreTitles
              return (
                <m.li key={g.name} {...rise(0.3 + i * 0.1, 10)}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={`font-semibold ${i === 0 ? 'text-highlight' : ''}`}>{g.name}</span>
                    <span className="text-sm tabular-nums text-fg-2">{plural(g.titles, 'title')}</span>
                  </div>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <m.div className={`h-full rounded-full ${i === 0 ? 'bg-linear-to-r from-accent to-highlight' : 'bg-accent/60'}`} initial={{ width: 0 }} animate={{ width: `${share * 100}%` }} transition={{ duration: 0.8, delay: 0.45 + i * 0.1, ease: EASE }} />
                  </div>
                </m.li>
              )
            })}
          </ol>
          <p className="mt-4 text-xs text-muted">Out of the {plural(r.genreTitles, 'title')} with genres listed. A title can have several.</p>
        </div>
      </div>
    </Page>
  )
}

// ---------- 9. Awards ----------

function Awards({ r, byId }: { r: YearReview; byId: ById }) {
  const awards = reviewAwards(r, byId).slice(0, 6)
  return (
    <Page>
      <Eyebrow>Your watching awards</Eyebrow>
      <m.h2 {...rise(0.05)} className="font-display mt-3 text-4xl tracking-tight sm:text-6xl">
        And the awards go to…
      </m.h2>
      <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {awards.map((a, i) => (
          <m.li
            key={a.id}
            initial={{ opacity: 0, y: 24, rotate: i % 2 ? 2 : -2 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ type: 'spring', bounce: 0.35, duration: 0.7, delay: 0.2 + i * 0.12 }}
            className="flex min-w-0 gap-3 rounded-2xl bg-white/[0.05] p-3 ring-1 ring-white/8 sm:p-4"
          >
            {a.kind === 'title' && a.titleId ? (
              <Art id={a.titleId} byId={byId} className="w-14 shrink-0 rounded-lg sm:w-16" />
            ) : (
              <span className="flex w-14 shrink-0 items-center justify-center sm:w-16">
                <Trophy className="size-7 text-highlight" aria-hidden />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-[0.12em] text-highlight uppercase">{a.label}</p>
              {a.kind === 'title' ? (
                <p className="mt-1 line-clamp-2 font-semibold wrap-anywhere">{byId(a.titleId!)?.title}</p>
              ) : (
                <p className="review-ink mt-0.5 text-2xl font-extrabold tracking-tight sm:text-3xl">{a.value}</p>
              )}
              <p className="text-xs text-fg-2 sm:text-sm">{a.line}</p>
            </div>
          </m.li>
        ))}
      </ul>
    </Page>
  )
}

// ---------- 10. Personality ----------

function PersonalityChapter({ p }: { p: NonNullable<Persona> }) {
  const main = p.main
  const Icon = PERSONALITY_ICON[main.id]
  return (
    <Page backdrop={<div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_35%,rgb(124_196_164/0.22),transparent_70%)]" />} className="items-center text-center">
      <Eyebrow>Your watching personality</Eyebrow>
      <m.div initial={{ scale: 0.4, opacity: 0, rotate: -30 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: 'spring', bounce: 0.4, duration: 0.9, delay: 0.15 }} aria-hidden className="relative mx-auto mt-6 size-36 sm:size-44">
        <span className="review-spin absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,#7cc4a4,#b9d9a0,#e9b872,#7cc4a4)] p-1 [mask:radial-gradient(farthest-side,transparent_calc(100%-6px),#000_calc(100%-5px))]" />
        <span className="absolute inset-4 flex items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#2e352d,#15120f)] shadow-pop">
          <Icon className="size-14 text-highlight sm:size-16" strokeWidth={1.5} />
        </span>
      </m.div>
      <m.h2 {...rise(0.5)} className="font-display review-ink mx-auto mt-6 max-w-3xl text-5xl leading-[1.02] tracking-tight text-balance sm:text-7xl">
        {main.name}
      </m.h2>
      <m.p {...rise(0.65)} className="mt-3 text-xl font-medium sm:text-2xl">
        {main.tagline}
      </m.p>
      <m.p {...rise(0.8)} className="mx-auto mt-4 max-w-xl text-fg-2">
        <span className="font-semibold text-fg">Why: </span>
        {main.reason}
      </m.p>
      {p.also.length > 0 && (
        <m.ul {...rise(0.95)} className="mt-6 flex flex-wrap justify-center gap-1.5">
          {p.also.map((a) => {
            const I = PERSONALITY_ICON[a.id]
            return (
              <li key={a.id} className="inline-flex items-center gap-1.5 rounded-full border border-accent-line bg-white/5 px-3 py-1 text-xs font-medium text-fg-2">
                <I className="size-3.5 text-accent-text" aria-hidden /> A bit of {a.name.replace(/^The /, 'the ')}
              </li>
            )
          })}
        </m.ul>
      )}
    </Page>
  )
}

// ---------- 11. The finish line ----------

function Finish({ r, byId, allTime }: { r: YearReview; byId: ById; allTime: number }) {
  const done = r.completedTitles.filter((id) => byId(id))
  const when = r.inProgress ? 'so far this year' : `in ${r.year}`
  return (
    <Page>
      <div className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-12">
        <div className="min-w-0">
          <Eyebrow>The finish line</Eyebrow>
          <m.h2 {...rise(0.05)} className="font-display mt-3 text-4xl tracking-tight text-balance sm:text-6xl">
            <Count value={done.length} className="review-ink font-sans font-extrabold" /> series completed {when}.
          </m.h2>
          <m.p {...rise(0.3)} className="mt-4 text-lg text-fg-2">
            {done.length === 1 ? `${byId(done[0])?.title}, all the way to the end.` : `From ${byId(done[0])?.title} to ${byId(done[done.length - 1])?.title}, in the order you finished them.`}
          </m.p>
          <m.p {...rise(0.45)} className="mt-6 inline-block rounded-2xl bg-white/[0.05] px-4 py-3 text-sm text-fg-2 ring-1 ring-white/8">
            <span className="font-semibold text-fg">{plural(allTime, 'series', 'series')}</span> completed in your library all-time. This year’s count is only the ones you marked completed {when}.
          </m.p>
        </div>
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5 sm:gap-3 md:w-full md:max-w-[calc(var(--story-h)*1.05)] md:justify-self-center">
          {done.slice(0, 15).map((id, i) => (
            <m.li key={id} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', bounce: 0.35, duration: 0.55, delay: 0.25 + i * 0.06 }} className="relative">
              <Art id={id} byId={byId} className="w-full rounded-lg" />
              <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-success text-on-accent ring-2 ring-[#17130f]">
                <Check className="size-3" aria-hidden />
              </span>
            </m.li>
          ))}
          {done.length > 15 && <li className="flex aspect-[2/3] items-center justify-center rounded-lg border border-dashed border-white/15 text-sm text-muted">+{done.length - 15}</li>}
        </ul>
      </div>
    </Page>
  )
}

// ---------- 12. Your year in one card ----------

function Summary({ r, byId, personality, onShare, onReplay, onClose }: { r: YearReview; byId: ById; personality: Persona; onShare: () => void; onReplay: () => void; onClose: () => void }) {
  const t = r.top[0]
  const s = r.stats
  const facts = [
    { n: s.episodes, label: 'episodes' },
    { n: s.movies, label: s.movies === 1 ? 'movie' : 'movies' },
    { n: r.titles, label: 'titles' },
    { n: s.completedSeries, label: 'completed' },
  ].filter((f) => f.n > 0)
  return (
    <Page backdrop={<Wash id={t?.titleId} byId={byId} strength={0.35} />}>
      <div className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_auto] md:gap-12">
        <m.div
          initial={{ opacity: 0, y: 30, rotate: -1.5 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ type: 'spring', bounce: 0.25, duration: 0.9 }}
          className="relative mx-auto w-full max-w-md overflow-hidden rounded-[1.75rem] md:max-w-[min(28rem,calc(var(--story-h)*0.75))] bg-[linear-gradient(160deg,#211b15,#120f0c)] p-5 shadow-pop ring-1 ring-white/10 sm:p-6"
        >
          <span aria-hidden className="absolute -right-20 -top-20 size-64 rounded-full bg-[radial-gradient(circle,rgb(124_196_164/0.3),transparent_65%)]" />
          <div className="relative flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Logo className="size-5" />
            </span>
            <span className="rounded-full border border-accent-line px-3 py-1 text-[11px] font-bold tracking-[0.14em] text-accent-text uppercase">{r.inProgress ? `${r.year} so far` : r.year}</span>
          </div>
          <div className="relative mt-5 flex gap-4">
            {t && <Art id={t.titleId} byId={byId} name={t.title} mediaType={t.mediaType} className="w-28 shrink-0 rounded-xl shadow-pop sm:w-32 md:w-[clamp(6rem,calc(var(--story-h)*0.2),8rem)]" />}
            <div className="min-w-0">
              <p className="review-ink text-6xl font-extrabold leading-none tracking-[-0.05em]">{r.year}</p>
              {t && (
                <>
                  <p className="mt-3 text-[11px] font-bold tracking-[0.14em] text-highlight uppercase">My {MEDIA[t.mediaType].toLowerCase()} of the year</p>
                  <p className="line-clamp-2 font-display text-xl leading-tight wrap-anywhere">{t.title}</p>
                </>
              )}
            </div>
          </div>
          <dl className="relative mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/10 pt-4">
            {facts.map((f) => (
              <div key={f.label}>
                <dt className="sr-only">{f.label}</dt>
                <dd className="text-2xl font-extrabold tabular-nums">
                  {f.n.toLocaleString()} <span className="text-sm font-semibold text-fg-2">{f.label}</span>
                </dd>
              </div>
            ))}
          </dl>
          {personality && (
            <p className="relative mt-4 rounded-xl bg-white/[0.06] px-3 py-2 text-sm">
              <span className="text-muted">Personality · </span>
              <span className="font-semibold">{personality.main.name}</span>
            </p>
          )}
          {/* Decoration: dropped on short desktop screens so the card itself fits. */}
          <div className="relative mt-4 flex gap-1.5 md:[@media(max-height:720px)]:hidden" aria-hidden>
            {r.top.slice(1, 5).map((x) => (
              <Art key={x.titleId} id={x.titleId} byId={byId} className="w-1/4 rounded-md opacity-90" />
            ))}
          </div>
        </m.div>
        <div className="min-w-0 text-center md:max-w-xs md:text-left">
          <Eyebrow>{r.inProgress ? 'So far' : 'That’s a wrap'}</Eyebrow>
          <m.h2 {...rise(0.1)} className="font-display mt-3 text-4xl tracking-tight text-balance sm:text-5xl">
            Your {r.year} in one card.
          </m.h2>
          <m.div {...rise(0.3)} className="mt-6 flex flex-col items-center gap-2 md:items-start">
            <button type="button" className="btn-primary min-h-12 w-full max-w-xs rounded-full px-6 text-base" onClick={onShare}>
              <Share2 className="size-4" aria-hidden /> Share my year
            </button>
            <button type="button" className="btn-secondary min-h-11 w-full max-w-xs rounded-full" onClick={onReplay}>
              <RotateCcw className="size-4" aria-hidden /> Watch again
            </button>
            <button type="button" className="btn-ghost min-h-11 w-full max-w-xs rounded-full" onClick={onClose}>
              <FileText className="size-4" aria-hidden /> See the full report
            </button>
          </m.div>
        </div>
      </div>
    </Page>
  )
}

// ---------- The player ----------

/** Which chapters this year has something true to say in, in order. */
function storyChapters(p: Omit<StoryProps, 'paused' | 'onShare' | 'onClose'>, go: { next: () => void; to: (i: number) => void; close: () => void; share: (v: ShareVariant) => void }): Chapter[] {
  const { review: r, race, personality, byId } = p
  const out: Chapter[] = []
  out.push({ id: 'intro', label: 'Intro', render: () => <Intro r={r} headline={p.headline} byId={byId} onStart={go.next} onSkip={() => go.to(Infinity)} /> })
  out.push({ id: 'numbers', label: 'The numbers', share: 'stats', render: () => <Numbers r={r} byId={byId} /> })
  if (r.top[0]) out.push({ id: 'title', label: `${MEDIA[r.top[0].mediaType]} of the year`, share: 'title', render: () => <Reveal r={r} byId={byId} /> })
  if (r.top.length >= 2) out.push({ id: 'top', label: 'Top Five', share: r.top.length >= 3 ? 'top' : undefined, render: () => <TopRanks r={r} byId={byId} /> })
  if (race) out.push({ id: 'race', label: 'The Watching Race', share: 'race', render: () => <Race race={race} byId={byId} /> })
  if (r.biggestBinge && r.biggestBinge.count >= BINGE_EPISODES && byId(r.biggestBinge.titleId)) out.push({ id: 'binge', label: 'Biggest binge', share: 'binge', render: () => <Binge r={r} byId={byId} /> })
  out.push({ id: 'timeline', label: 'Timeline', render: () => <Timeline r={r} byId={byId} /> })
  if (topGenres(r).length) out.push({ id: 'genres', label: 'Genres', share: 'genres', render: () => <Genres r={r} byId={byId} /> })
  if (reviewAwards(r, byId).length >= 2) out.push({ id: 'awards', label: 'Awards', render: () => <Awards r={r} byId={byId} /> })
  if (personality) out.push({ id: 'personality', label: 'Personality', share: 'personality', render: () => <PersonalityChapter p={personality} /> })
  if (r.completedTitles.some((id) => byId(id))) out.push({ id: 'finish', label: 'Finish line', render: () => <Finish r={r} byId={byId} allTime={p.allTimeCompleted} /> })
  out.push({ id: 'summary', label: 'Your year', share: 'summary', render: () => <Summary r={r} byId={byId} personality={personality} onShare={() => go.share('summary')} onReplay={() => go.to(0)} onClose={go.close} /> })
  return out
}

/** Swipes shorter than this (px) are taps. */
const SWIPE = 50

export function Story(props: StoryProps) {
  const { onClose, onShare, paused } = props
  const ref = useRef<HTMLDialogElement>(null)
  const [state, setState] = useState({ i: 0, dir: 1 })
  const hold = useRef<(() => boolean) | null>(null)
  const setHold = useCallback((fn: (() => boolean) | null) => {
    hold.current = fn
  }, [])
  const count = useRef(0)

  const to = useCallback((target: number) => {
    setState((s) => {
      const i = Math.max(0, Math.min(count.current - 1, target))
      return i === s.i ? s : { i, dir: i > s.i ? 1 : -1 }
    })
  }, [])
  const next = useCallback(() => {
    if (hold.current?.()) return
    setState((s) => (s.i + 1 < count.current ? { i: s.i + 1, dir: 1 } : s))
  }, [])
  const prev = useCallback(() => setState((s) => (s.i > 0 ? { i: s.i - 1, dir: -1 } : s)), [])

  const { review, race, personality, headline, byId, allTimeCompleted } = props
  const chapters = useMemo(
    () => storyChapters({ review, race, personality, headline, byId, allTimeCompleted }, { next, to, close: onClose, share: onShare }),
    [review, race, personality, headline, byId, allTimeCompleted, next, to, onClose, onShare],
  )
  useLayoutEffect(() => {
    count.current = chapters.length
  }, [chapters.length])
  const i = Math.min(state.i, chapters.length - 1)
  const chapter = chapters[i]

  // A modal <dialog>: focus stays inside, the page behind is inert, and focus goes back where it was on close.
  useEffect(() => {
    const d = ref.current
    const before = document.activeElement as HTMLElement | null
    if (d && !d.open) d.showModal?.()
    const html = document.documentElement
    const overflow = html.style.overflow
    html.style.overflow = 'hidden'
    return () => {
      html.style.overflow = overflow
      before?.focus?.()
    }
  }, [])

  useEffect(() => {
    if (paused) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest?.('input, textarea, select')) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') next()
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') prev()
      else if (e.key === 'Home') to(0)
      else if (e.key === 'End') to(Infinity)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paused, next, prev, to])

  // Taps on the left third go back, anywhere else forward; a horizontal swipe goes either way. Controls keep their taps.
  const start = useRef<{ x: number; y: number } | null>(null)
  const onDown = (e: PointerEvent) => {
    start.current = (e.target as HTMLElement).closest('button, a, input, label, [data-no-nav]') ? null : { x: e.clientX, y: e.clientY }
  }
  const onUp = (e: PointerEvent) => {
    const s = start.current
    start.current = null
    if (!s || paused) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.2) return dx < 0 ? next() : prev()
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) return // a scroll or a drag, not a tap
    if (window.getSelection?.()?.toString()) return
    if (e.clientX < window.innerWidth * 0.3) prev()
    else next()
  }

  const reduce = useReducedMotion()
  const slide = reduce ? 0 : 48

  return (
    <dialog
      ref={ref}
      aria-label={`Your ${review.year} in WatchTrack`}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className="story fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-[#110e0b] p-0 text-fg backdrop:bg-black"
    >
      <div className="review-stage absolute inset-0 select-none" style={{ touchAction: 'pan-y' } as CSSProperties} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => (start.current = null)}>
        <HoldContext.Provider value={setHold}>
          {/* A fresh entrance per chapter, no exit: rapid taps can never strand a chapter half-faded. */}
          <m.section
            key={chapter.id}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${chapters.length}: ${chapter.label}`}
            className="absolute inset-0"
            initial={{ opacity: 0, x: state.dir * slide, scale: reduce ? 1 : 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            transition={{ duration: 0.45, ease: EASE }}
          >
            {chapter.render()}
          </m.section>
        </HoldContext.Provider>
      </div>

      {/* Top bar: one segment per chapter (each one a way back to it), share and close. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 bg-linear-to-b from-black/60 to-transparent px-3 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <ol className="pointer-events-auto flex gap-1" aria-label="Chapters">
          {chapters.map((c, j) => (
            <li key={c.id} className="flex-1">
              <button type="button" onClick={() => to(j)} aria-label={`Go to ${c.label}`} aria-current={j === i ? 'step' : undefined} className="group flex h-6 w-full items-center">
                <span className="h-1 w-full overflow-hidden rounded-full bg-white/20 transition-[height] group-hover:h-1.5">
                  <span className={`block h-full rounded-full bg-white transition-[width] duration-500 ${j < i ? 'w-full' : j === i ? 'w-full bg-linear-to-r from-accent to-highlight' : 'w-0'}`} />
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="pointer-events-auto mt-1 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs font-semibold tracking-[0.12em] text-white/80 uppercase">
            <span className="tabular-nums">
              {i + 1}/{chapters.length}
            </span>{' '}
            · {chapter.label}
          </p>
          {chapter.share && (
            <button type="button" className="press inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/20" onClick={() => onShare(chapter.share!)}>
              <Share2 className="size-4" aria-hidden /> Share
            </button>
          )}
          <button type="button" className="press hidden min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white sm:inline-flex" onClick={onClose}>
            <FileText className="size-4" aria-hidden /> Full report
          </button>
          <button type="button" className="press inline-flex size-10 items-center justify-center rounded-full text-white hover:bg-white/10" aria-label="Close story and see the full report" onClick={onClose}>
            <X className="size-5" aria-hidden />
          </button>
        </div>
      </div>

      {/* Visible arrows for mouse and keyboard users; on phones the taps and swipes do this. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
        <button type="button" onClick={prev} disabled={i === 0} aria-label="Previous chapter" className="press pointer-events-auto hidden size-12 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/20 disabled:opacity-0 sm:flex">
          <ChevronLeft className="size-6" aria-hidden />
        </button>
        <button type="button" onClick={next} disabled={i === chapters.length - 1} aria-label="Next chapter" className="press pointer-events-auto hidden size-12 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/20 disabled:opacity-0 sm:flex">
          <ChevronRight className="size-6" aria-hidden />
        </button>
      </div>
    </dialog>
  )
}
