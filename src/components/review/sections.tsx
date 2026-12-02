import { ArrowDown, CalendarRange, Check, CircleCheckBig, Coffee, Compass, Film, Flame, Info, Repeat, Share2, Sparkles, Timer, Trophy, type LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BINGE_EPISODES, formatDay, monthState, MONTHS, type TopTitle, type YearReview } from '../../lib/review'
import { PERSONALITY_RULES, type Personality, type PersonalityId } from '../../lib/reviewStory'
import type { MediaType, Title } from '../../lib/types'
import { Logo } from '../Logo'
import { Poster } from '../Poster'

/**
 * Year in review, told in posters. Each section is its own spread, and a number only appears where it says something
 * (how much of a title, how many in a binge). Everything shown comes from the YearReview; a section with nothing true
 * to say isn't rendered.
 */

type ById = (id: string) => Title | undefined
type Persona = { main: Personality; also: Personality[] } | null

const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString()} ${n === 1 ? word : many}`
const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const MEDIA: Record<MediaType, string> = { anime: 'Anime', tv: 'Series', movie: 'Movie' }
const delay = (ms: number) => ({ '--rise-delay': `${ms}ms` }) as CSSProperties
/** How much of a title: episodes for series, times for movies. */
const amount = (t: Pick<TopTitle, 'count' | 'mediaType'>) => (t.mediaType === 'movie' ? (t.count === 1 ? 'Watched once' : `Watched ${t.count} times`) : plural(t.count, 'episode'))
const longDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
}

/** A title's poster by id; a deleted title keeps its name on the placeholder. */
function Art({ id, byId, name = 'A deleted title', mediaType = 'tv', className = '' }: { id: string; byId: ById; name?: string; mediaType?: MediaType; className?: string }) {
  const t = byId(id)
  return <Poster poster={t?.poster ?? null} source={t?.source ?? null} title={t?.title ?? name} mediaType={t?.mediaType ?? mediaType} className={className} />
}

/** One spread: an eyebrow, a big editorial heading, and its own composition. Rises in as it scrolls into view. */
function Spread({ id, eyebrow, title, intro, children, className = '' }: { id: string; eyebrow: string; title: ReactNode; intro?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={`review-rise min-w-0 scroll-mt-20 lg:scroll-mt-8 ${className}`}>
      <header className="max-w-3xl">
        <p className="eyebrow text-highlight">{eyebrow}</p>
        <h2 id={`${id}-h`} className="font-display mt-3 text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl lg:text-6xl">
          {title}
        </h2>
        {intro && <p className="mt-3 text-base text-fg-2 sm:text-lg">{intro}</p>}
      </header>
      <div className="mt-8 sm:mt-10">{children}</div>
    </section>
  )
}

/** Opens the share studio on this section's own card. */
function ShareThis({ label, onShare, className = '' }: { label: string; onShare: () => void; className?: string }) {
  return (
    <button type="button" className={`btn-secondary min-h-11 rounded-full px-5 ${className}`} onClick={onShare}>
      <Share2 className="size-4" aria-hidden /> {label}
    </button>
  )
}

// ---------- Cover ----------

/** Where each poster sits in the cover collage: left/top/width as % of a square, and a tilt. Number one in front. */
const COLLAGE = [
  { l: 30, t: 6, w: 40, r: -2, z: 5 },
  { l: 1, t: 18, w: 32, r: -9, z: 4 },
  { l: 67, t: 16, w: 32, r: 8, z: 4 },
  { l: 13, t: 54, w: 26, r: -13, z: 2 },
  { l: 61, t: 56, w: 26, r: 11, z: 2 },
]

export function Cover({ review: r, headline, byId, years, year, onYear }: { review: YearReview; headline: string; byId: ById; years: number[]; year: number; onYear: (y: number) => void }) {
  const begin = () => document.getElementById('yr-award')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })
  const posters = r.top.slice(0, COLLAGE.length)
  return (
    <header className="relative isolate px-5 pb-12 pt-6 sm:px-10 sm:pt-8">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <span className="review-orb absolute -right-24 -top-32 size-[34rem] rounded-full bg-[radial-gradient(circle,rgb(124_196_164/0.4),transparent_65%)] blur-2xl" />
        <span className="review-orb absolute -bottom-40 -left-32 size-[30rem] rounded-full bg-[radial-gradient(circle,rgb(233_184_114/0.16),transparent_65%)] blur-2xl [animation-delay:-8s]" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Logo className="size-7" />
        {years.length > 1 && (
          <div role="group" aria-label="Choose a year" className="flex flex-wrap gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1">
            {years.map((y) => (
              <button
                key={y}
                type="button"
                aria-pressed={y === year}
                onClick={() => onYear(y)}
                className="press min-h-9 rounded-full px-3.5 text-sm font-medium text-fg-2 tabular-nums hover:text-fg aria-pressed:bg-accent aria-pressed:text-on-accent"
              >
                {y}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-6 grid items-center gap-6 lg:mt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
        {posters.length > 0 && (
          <div aria-hidden className="relative mx-auto aspect-square w-full max-w-[15rem] sm:max-w-sm lg:order-2 lg:max-w-lg">
            {posters.map((t, i) => {
              const s = COLLAGE[i]
              return (
                <div key={t.titleId} className="absolute" style={{ left: `${s.l}%`, top: `${s.t}%`, width: `${s.w}%`, zIndex: s.z }}>
                  <div className="review-float" style={{ '--tilt': `${s.r}deg`, animationDelay: `${i * -1.3}s` } as CSSProperties}>
                    <Art id={t.titleId} byId={byId} name={t.title} mediaType={t.mediaType} className="w-full rounded-xl shadow-pop" />
                  </div>
                </div>
              )
            })}
          </div>
        )}
        <div className="min-w-0">
          <p className="eyebrow text-accent-text">{r.inProgress ? 'Year in review · so far' : 'Year in review'}</p>
          <h1 className="mt-3">
            <span className="review-ink block text-[clamp(6rem,30vw,13rem)] font-extrabold leading-[0.82] tracking-[-0.06em] lg:text-[clamp(7rem,11vw,11rem)]">{r.year}</span>
            <span className="font-display mt-5 block max-w-xl text-3xl tracking-tight text-balance sm:text-4xl">{headline}</span>
          </h1>
          <p className="mt-4 max-w-md text-fg-2">
            {plural(r.titles, 'title')}, one story. Here’s how {r.inProgress ? 'it’s going' : 'it went'}.
          </p>
          <button type="button" className="btn-primary mt-8 min-h-12 rounded-full px-6 text-base" onClick={begin}>
            Play your year <ArrowDown className="size-4" aria-hidden />
          </button>
          {r.coverage.startedThisYear && (
            <p className="mt-5 flex max-w-md items-start gap-2 text-xs text-muted">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> You started logging on {formatDay(r.coverage.from, true)}, so this is your year from then.
            </p>
          )}
        </div>
      </div>
    </header>
  )
}

// ---------- Title of the year ----------

const STATUS: Partial<Record<Title['status'], string>> = { watching: 'Still watching', on_hold: 'On hold', dropped: 'Dropped', completed: 'Completed' }

/** Why it won, from its own numbers: how often you came back, and how far ahead of the rest it was. */
function whyItWon(r: YearReview, t: TopTitle): string {
  const out: string[] = []
  if (t.days > 1) out.push(`You came back to it on ${t.days} different days, from ${formatDay(t.first)} to ${formatDay(t.last)}.`)
  else if (t.count > 1) out.push(`All of it in a single day, on ${formatDay(t.first)}.`)
  else out.push(`Watched on ${formatDay(t.first)}.`)
  const total = t.mediaType === 'movie' ? r.stats.movies : r.stats.episodes
  const second = r.top[1]
  if (second && t.count >= second.count * 2) out.push('Nothing else came close.')
  else if (r.titles > 1 && total && t.count / total >= 0.25) out.push(`That’s ${Math.round((t.count / total) * 100)}% of every ${t.mediaType === 'movie' ? 'movie' : 'episode'} you watched.`)
  return out.join(' ')
}

export function TitleOfYear({ review: r, byId, onShare }: { review: YearReview; byId: ById; onShare: () => void }) {
  const t = r.top[0]
  if (!t) return null
  const status = t.completed ? `Completed in ${r.year}` : STATUS[byId(t.titleId)?.status ?? 'plan']
  return (
    <section id="yr-award" aria-labelledby="yr-award-h" className="review-rise relative isolate scroll-mt-20 overflow-hidden rounded-[2rem] border border-highlight/25 px-5 py-10 sm:px-10 sm:py-14 lg:scroll-mt-8">
      <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute left-1/2 top-1/2 w-[130%] -translate-x-1/2 -translate-y-1/2 opacity-60 blur-3xl saturate-150">
          <Art id={t.titleId} byId={byId} name={t.title} mediaType={t.mediaType} className="w-full" />
        </div>
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(17_14_11/0.35),rgb(17_14_11/0.8))]" />
      </div>
      <div className="grid items-center gap-8 md:grid-cols-[auto_minmax(0,1fr)] md:gap-12">
        <Link to={`/title/${t.titleId}`} className="group relative mx-auto block w-56 sm:w-64 md:w-60 lg:w-72 xl:w-80">
          <span aria-hidden className="absolute -inset-3 rounded-3xl bg-[radial-gradient(circle,rgb(233_184_114/0.35),transparent_70%)] blur-xl" />
          <Art id={t.titleId} byId={byId} name={t.title} mediaType={t.mediaType} className="relative w-full rounded-2xl shadow-pop ring-1 ring-highlight/40 transition-transform duration-500 group-hover:-translate-y-1" />
          <span className="absolute -right-3 -top-3 flex size-12 items-center justify-center rounded-full bg-highlight text-on-accent shadow-pop">
            <Trophy className="size-6" aria-hidden />
          </span>
        </Link>
        <div className="min-w-0 text-center md:text-left">
          <p className="eyebrow text-highlight">Your {MEDIA[t.mediaType].toLowerCase()} of the year</p>
          <h2 id="yr-award-h" className="font-display mt-3 text-5xl leading-[1.02] tracking-tight text-balance break-words sm:text-6xl md:text-5xl lg:text-6xl xl:text-7xl">
            {t.title}
          </h2>
          <p className="mt-5 max-w-xl text-lg text-fg-2 max-md:mx-auto">{whyItWon(r, t)}</p>
          <div className="mt-6 flex flex-wrap gap-2 max-md:justify-center">
            <span className="rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold">{amount(t)}</span>
            {status && <span className={`rounded-full px-4 py-1.5 text-sm font-semibold ${t.completed ? 'bg-highlight text-on-accent' : 'border border-white/15 text-fg-2'}`}>{status}</span>}
          </div>
          <ShareThis label="Share this card" onShare={onShare} className="mt-8" />
        </div>
      </div>
    </section>
  )
}

// ---------- The Top Five (mirrors the share card) ----------

function Ranked({ t, rank, byId, big = false }: { t: TopTitle; rank: number; byId: ById; big?: boolean }) {
  return (
    <Link to={`/title/${t.titleId}`} className="group relative block overflow-hidden rounded-2xl">
      <Art id={t.titleId} byId={byId} name={t.title} mediaType={t.mediaType} className="w-full rounded-2xl transition-transform duration-500 group-hover:scale-[1.03]" />
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-3/4 bg-linear-to-t from-black/95 via-black/45 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
        <p className={`font-extrabold leading-none tracking-tight ${big ? 'review-ink text-8xl sm:text-9xl' : 'text-5xl text-white drop-shadow sm:text-6xl'}`}>{rank}</p>
        <p className="mt-2 text-[11px] font-bold tracking-[0.14em] text-white/70 uppercase">{MEDIA[t.mediaType]}</p>
        <p className={`line-clamp-2 font-semibold text-white wrap-anywhere ${big ? 'text-2xl sm:text-3xl' : 'text-sm sm:text-base'}`}>{t.title}</p>
        {big && <p className="text-sm text-white/75">{amount(t)}</p>}
      </div>
    </Link>
  )
}

export function TopFive({ review: r, byId, onShare }: { review: YearReview; byId: ById; onShare: () => void }) {
  if (r.top.length < 2) return null
  const [first, ...rest] = r.top
  const word = ['', 'One', 'Two', 'Three', 'Four', 'Five'][r.top.length]
  return (
    <Spread id="yr-top" eyebrow="The titles that defined your year" title={`The Top ${word}`}>
      <ol className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <li className="review-rise mx-auto w-full max-w-sm lg:max-w-none">
          <Ranked t={first} rank={1} byId={byId} big />
        </li>
        <li>
          <ol className="grid grid-cols-2 gap-4 sm:gap-5">
            {rest.map((t, i) => (
              <li key={t.titleId} className="review-rise" style={delay(80 + i * 70)}>
                <Ranked t={t} rank={i + 2} byId={byId} />
              </li>
            ))}
          </ol>
        </li>
      </ol>
      {r.top.length >= 3 && (
        <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className="btn-primary min-h-12 rounded-full px-6 text-base" onClick={onShare}>
            <Share2 className="size-4" aria-hidden /> Share your Top {r.top.length >= 5 ? 'Five' : 'Three'}
          </button>
        </div>
      )}
    </Spread>
  )
}

// ---------- Timeline ----------

/** Up to three posters, fanned: the month's most-watched in front. */
function Stack({ ids, byId }: { ids: string[]; byId: ById }) {
  const fan = ['z-10', 'z-0 translate-x-[14%] rotate-6 scale-90 opacity-70', 'z-0 -translate-x-[14%] -rotate-6 scale-90 opacity-70']
  return (
    <div className="relative mx-auto aspect-[2/3] w-[76%]">
      {ids.slice(0, 3).map((id, i) => (
        <div key={id} className={`absolute inset-0 transition-transform duration-500 ${fan[i]}`}>
          <Art id={id} byId={byId} className="w-full rounded-lg shadow-pop" />
        </div>
      ))}
    </div>
  )
}

export function Timeline({ review: r, byId }: { review: YearReview; byId: ById }) {
  const binge = r.biggestBinge && r.biggestBinge.count >= BINGE_EPISODES ? Number(r.biggestBinge.day.slice(5, 7)) - 1 : -1
  const streak = r.stats.longestStreak && r.stats.longestStreak.days >= 5 ? r.stats.longestStreak : null
  const busiest = r.busiestMonth && r.byMonth.filter((m) => m.watches).length > 1 ? r.busiestMonth.month : -1
  return (
    <Spread id="yr-timeline" eyebrow="Your watching timeline" title="A year in posters" intro="The titles that ran each month, as they happened.">
      <ol className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-3 [scrollbar-width:none] sm:-mx-10 sm:scroll-px-10 sm:px-10 lg:mx-0 lg:grid lg:grid-cols-6 lg:gap-x-4 lg:gap-y-8 lg:overflow-visible lg:px-0">
        {r.byMonth.map((m, i) => {
          const state = monthState(r, i)
          const ids = m.titles.map((t) => t.titleId).filter((id) => byId(id))
          const tags = [i === busiest && 'Busiest month', i === binge && 'Biggest binge', streak && Number(streak.from.slice(5, 7)) - 1 === i && `${streak.days}-day streak`].filter(Boolean) as string[]
          const empty = state === 'untracked' ? 'Not tracked yet' : state === 'future' ? 'Still to come' : !ids.length ? 'A quiet month' : null
          return (
            <li key={i} className="review-rise w-36 shrink-0 snap-start sm:w-40 lg:w-auto" style={delay(i * 40)}>
              <p className={`flex items-baseline justify-between text-sm font-bold tracking-wide uppercase ${tags.length ? 'text-highlight' : 'text-fg-2'}`}>
                {MONTHS[i].slice(0, 3)}
              </p>
              <div className={`mt-2 rounded-2xl p-3 ${tags.length ? 'bg-highlight/10 ring-1 ring-highlight/40' : 'bg-white/[0.03]'}`}>
                {empty ? (
                  <div className="mx-auto flex aspect-[2/3] w-[76%] items-center justify-center rounded-lg border border-dashed border-white/12 p-2 text-center text-xs text-muted">{empty}</div>
                ) : (
                  <Stack ids={ids} byId={byId} />
                )}
                <div className="mt-3 min-h-10 text-xs">
                  {!empty && <p className="line-clamp-1 font-semibold text-fg">{byId(ids[0])?.title}</p>}
                  {ids.length > 1 && <p className="text-muted">+{ids.length - 1} more</p>}
                  {tags.map((t) => (
                    <p key={t} className="mt-1 font-semibold text-highlight">
                      {t}
                    </p>
                  ))}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </Spread>
  )
}

// ---------- Biggest binge ----------

function bingeLine(n: number) {
  if (n >= 12) return 'That’s not a binge, that’s a season.'
  if (n >= 8) return 'Snacks were had. Sleep was not.'
  return 'Just one more, right?'
}

export function Binge({ review: r, byId, onShare }: { review: YearReview; byId: ById; onShare?: () => void }) {
  const b = r.biggestBinge
  if (!b || b.count < BINGE_EPISODES || !byId(b.titleId)) return null
  return (
    <section id="yr-binge" aria-labelledby="yr-binge-h" className="review-rise grid items-center gap-10 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:gap-14">
      <div className="relative mx-auto w-48 sm:w-60 lg:w-72">
        {/* The episodes, stacked up behind the poster. */}
        <span aria-hidden className="absolute inset-0 translate-x-6 translate-y-3 rotate-6 rounded-2xl bg-accent/25 ring-1 ring-accent/30" />
        <span aria-hidden className="absolute inset-0 translate-x-3 translate-y-1.5 rotate-3 rounded-2xl bg-highlight/25 ring-1 ring-highlight/30" />
        <Link to={`/title/${b.titleId}`} className="relative block">
          <Art id={b.titleId} byId={byId} name={b.title} className="w-full rounded-2xl shadow-pop" />
        </Link>
      </div>
      <div className="min-w-0 max-sm:text-center">
        <p className="eyebrow text-highlight">Your biggest binge</p>
        <h2 id="yr-binge-h" className="font-display mt-3 text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl lg:text-6xl">
          <span className="review-ink">{b.count} episodes.</span> One day.
        </h2>
        <p className="mt-4 text-lg text-fg-2">
          {b.title}, on {longDay(b.day)}. {bingeLine(b.count)}
        </p>
        <div aria-hidden className="mt-6 flex h-12 flex-wrap items-end gap-1.5 max-sm:justify-center">
          {Array.from({ length: Math.min(b.count, 30) }, (_, i) => (
            <span key={i} className="review-bar h-full w-2.5 rounded-full bg-linear-to-t from-accent to-highlight" style={delay(i * 35)} />
          ))}
        </div>
        {onShare && <ShareThis label="Share your highlight" onShare={onShare} className="mt-8" />}
      </div>
    </section>
  )
}

// ---------- Genres ----------

export function Genres({ review: r, byId }: { review: YearReview; byId: ById }) {
  const picks = r.genres.filter((g) => g.titles >= 2).slice(0, 3)
  if (r.genreTitles < 3 || picks.length < 2) return null
  const fan = ['z-0 -rotate-8 -translate-x-[22%]', 'z-0 rotate-8 translate-x-[22%]', 'z-10']
  // Each genre leads with a title no earlier genre led with, so the stacks don't all share a front poster.
  const led = new Set<string>()
  const fronts = picks.map((g) => {
    const ids = g.titleIds.filter((id) => byId(id))
    const ordered = [...ids.filter((id) => !led.has(id)), ...ids.filter((id) => led.has(id))].slice(0, 3)
    if (ordered[0]) led.add(ordered[0])
    return ordered
  })
  return (
    <Spread id="yr-genres" eyebrow="Your top genres" title="What you were into">
      <ol className="grid grid-cols-3 gap-3 sm:gap-8">
        {picks.map((g, i) => {
          const ids = fronts[i]
          return (
            <li key={g.name} className="review-rise group min-w-0 text-center" style={delay(i * 90)}>
              <div className="relative mx-auto aspect-[2/3] w-[62%]">
                {/* Back posters first, so the genre's most-watched title lands on top. */}
                {[ids[1], ids[2], ids[0]].map(
                  (id, j) =>
                    id && (
                      <div key={id} className={`absolute inset-0 transition-transform duration-500 ${fan[j]} ${j < 2 ? 'group-hover:scale-105' : 'group-hover:-translate-y-1'}`}>
                        <Art id={id} byId={byId} className="w-full rounded-xl shadow-pop" />
                      </div>
                    ),
                )}
              </div>
              <p className={`font-display mt-6 text-xl tracking-tight wrap-anywhere sm:text-3xl ${i === 0 ? 'review-ink' : ''}`}>{g.name}</p>
              <p className="mt-1 text-xs text-muted sm:text-sm">{plural(g.titles, 'title')}</p>
            </li>
          )
        })}
      </ol>
    </Spread>
  )
}

// ---------- Awards and the finish line ----------

interface Award {
  label: string
  titleId: string
  line: string
}

/** Small, true awards: each one only when the data backs it, and at most one per title. */
function awardsFor(r: YearReview, byId: ById): Award[] {
  const out: Award[] = [{ label: 'Opened the year', titleId: r.first.titleId, line: `Your first watch, ${formatDay(r.first.day)}` }]
  const fresh = r.started.find((s) => s.titleId !== r.first.titleId)
  if (fresh) out.push({ label: 'First new series', titleId: fresh.titleId, line: `Started from episode 1 on ${formatDay(fresh.day)}` })
  const movies = r.watched.filter((t) => t.mediaType === 'movie')
  const rated = movies.filter((t) => byId(t.titleId)?.rating != null).sort((a, b) => byId(b.titleId)!.rating! - byId(a.titleId)!.rating! || b.count - a.count)[0]
  const again = movies.find((t) => t.count >= 2)
  if (rated) out.push({ label: 'Favourite movie', titleId: rated.titleId, line: `You rated it ${byId(rated.titleId)!.rating}/10` })
  else if (again) out.push({ label: 'Favourite movie', titleId: again.titleId, line: `Watched ${again.count} times` })
  if (r.furthest && r.furthest.episode >= 50) out.push({ label: 'Deepest dive', titleId: r.furthest.titleId, line: `All the way to episode ${r.furthest.episode.toLocaleString()}` })
  const steady = r.watched.slice(1).filter((t) => t.days >= 5 && !out.some((a) => a.titleId === t.titleId)).sort((a, b) => b.days - a.days)[0]
  if (steady && steady.days > (r.top[0]?.days ?? 0) / 2) out.push({ label: 'Steady companion', titleId: steady.titleId, line: `Back for more on ${steady.days} different days` })
  if (!r.inProgress && r.last.titleId !== r.first.titleId) out.push({ label: 'Closed the year', titleId: r.last.titleId, line: `Your last watch, ${formatDay(r.last.day)}` })
  // One award per title: the first one it earned.
  const seen = new Set<string>()
  return out.filter((a) => byId(a.titleId) && !seen.has(a.titleId) && !!seen.add(a.titleId))
}

export function Awards({ review: r, byId }: { review: YearReview; byId: ById }) {
  const awards = awardsFor(r, byId)
  const finished = r.completedTitles.filter((id) => byId(id))
  if (!awards.length && !finished.length) return null
  return (
    <Spread id="yr-awards" eyebrow="Your watching awards" title="And the awards go to…">
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-8 sm:justify-start">
        {awards.map((a, i) => (
          <li key={a.label} className="review-rise w-[calc(50%-0.5rem)] sm:w-44 lg:w-48" style={delay(i * 70)}>
            <Link to={`/title/${a.titleId}`} className="group block">
              <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold tracking-[0.12em] text-highlight uppercase">
                <Trophy className="size-3.5 shrink-0" aria-hidden /> {a.label}
              </p>
              <Art id={a.titleId} byId={byId} className="w-full rounded-xl transition-transform duration-500 group-hover:-translate-y-1" />
              <p className="mt-3 line-clamp-2 font-semibold wrap-anywhere">{byId(a.titleId)?.title}</p>
              <p className="text-sm text-muted">{a.line}</p>
            </Link>
          </li>
        ))}
      </ul>

      {finished.length > 0 && (
        <div className="mt-16">
          <p className="font-display text-2xl tracking-tight sm:text-3xl">The finish line</p>
          <p className="mt-1 text-fg-2">
            {plural(finished.length, 'series', 'series')} completed {r.inProgress ? 'so far' : `in ${r.year}`}.
          </p>
          <ul className="mt-5 flex flex-wrap gap-3">
            {finished.slice(0, 16).map((id, i) => (
              <li key={id} className="review-rise relative w-20 sm:w-24" style={delay(i * 30)}>
                <Link to={`/title/${id}`} title={byId(id)?.title}>
                  <Art id={id} byId={byId} className="w-full rounded-lg" />
                  <span className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full bg-success text-on-accent ring-2 ring-[#17130f]">
                    <Check className="size-3.5" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
            {finished.length > 16 && <li className="flex w-20 items-center justify-center rounded-lg border border-dashed border-white/15 text-sm text-muted sm:w-24">+{finished.length - 16}</li>}
          </ul>
        </div>
      )}
    </Spread>
  )
}

// ---------- Personality ----------

const PERSONALITY_ICON: Record<PersonalityId, LucideIcon> = { marathon: Timer, binge: Flame, completionist: CircleCheckBig, weekend: CalendarRange, consistent: Repeat, anime: Sparkles, movies: Film, explorer: Compass, easygoing: Coffee }

export function PersonalityBadge({ personality, onShare }: { personality: Persona; onShare: () => void }) {
  if (!personality) return null
  const p = personality.main
  const Icon = PERSONALITY_ICON[p.id]
  return (
    <section id="yr-personality" aria-labelledby="yr-personality-h" className="review-rise relative isolate overflow-hidden rounded-[2rem] px-5 py-14 text-center sm:px-10 sm:py-20">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(60%_70%_at_50%_30%,rgb(124_196_164/0.22),transparent_70%)]" />
      <p className="eyebrow text-highlight">Your watching personality</p>
      <div aria-hidden className="relative mx-auto mt-8 size-40 sm:size-48">
        <span className="review-spin absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,#7cc4a4,#b9d9a0,#e9b872,#7cc4a4)] p-1 [mask:radial-gradient(farthest-side,transparent_calc(100%-6px),#000_calc(100%-5px))]" />
        <span className="absolute inset-4 flex items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#2e352d,#15120f)] shadow-pop">
          <Icon className="size-16 text-highlight sm:size-20" strokeWidth={1.5} />
        </span>
      </div>
      <h2 id="yr-personality-h" className="font-display review-ink mx-auto mt-8 max-w-3xl text-5xl leading-[1.02] tracking-tight text-balance sm:text-7xl">
        {p.name}
      </h2>
      <p className="mt-4 text-xl font-medium sm:text-2xl">{p.tagline}</p>
      <p className="mx-auto mt-3 max-w-xl text-fg-2">{p.reason}</p>
      {personality.also.length > 0 && (
        <ul className="mt-6 flex flex-wrap justify-center gap-1.5">
          {personality.also.map((a) => {
            const I = PERSONALITY_ICON[a.id]
            return (
              <li key={a.id} title={a.reason} className="inline-flex items-center gap-1.5 rounded-full border border-accent-line bg-white/5 px-3 py-1 text-xs font-medium text-fg-2">
                <I className="size-3.5 text-accent-text" aria-hidden /> A bit of {a.name.replace(/^The /, 'the ')}
              </li>
            )
          })}
        </ul>
      )}
      <ShareThis label="Share your personality" onShare={onShare} className="mt-8" />
      <details className="mx-auto mt-8 max-w-xl text-left text-xs text-muted">
        <summary className="cursor-pointer text-center font-medium text-fg-2 hover:text-fg">How this is decided</summary>
        <p className="mt-2">Fixed rules on your own watching. The highest score wins, measured as how far past its threshold you are:</p>
        <ul className="mt-2 space-y-1">
          {PERSONALITY_RULES.map((rule) => (
            <li key={rule.id}>
              <span className="font-medium text-fg-2">{rule.name}</span>: {rule.rule}
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}

// ---------- Ending ----------

/** Every title of the year as a fading poster wall, with the share button over it. */
export function Finale({ review: r, byId, compare, onShare }: { review: YearReview; byId: ById; compare: string | null; onShare: () => void }) {
  const own = r.watched.filter((t) => byId(t.titleId)).slice(0, 40)
  // Decoration only (hidden from screen readers): a small year's posters repeat to fill the wall.
  const wall = own.length ? Array.from({ length: Math.max(own.length, 40) }, (_, i) => own[i % own.length]) : []
  return (
    <section aria-labelledby="review-finale" className="review-rise relative isolate overflow-hidden rounded-[2rem] border border-white/8 px-5 py-20 text-center sm:px-10 sm:py-28">
      <ul aria-hidden className="absolute inset-0 -z-20 grid grid-cols-5 content-center gap-2 p-2 opacity-35 sm:grid-cols-8 lg:grid-cols-10">
        {wall.map((t, i) => (
          <li key={i}>
            <Art id={t.titleId} byId={byId} className="w-full rounded-md" />
          </li>
        ))}
      </ul>
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(70%_70%_at_50%_50%,rgb(17_14_11/0.92),rgb(17_14_11/0.6))]" />
      <p className="eyebrow text-highlight">{r.inProgress ? 'So far' : 'That’s a wrap'}</p>
      <h2 id="review-finale" className="font-display mx-auto mt-3 max-w-3xl text-5xl leading-[1.02] tracking-tight text-balance sm:text-7xl">
        That was your {r.year}
        {r.inProgress ? ', so far' : ''}.
      </h2>
      {compare && <p className="mx-auto mt-5 max-w-lg text-lg text-fg-2">{compare}</p>}
      <button type="button" className="btn-primary mt-10 min-h-14 rounded-full px-8 text-base" onClick={onShare}>
        <Share2 className="size-5" aria-hidden /> Share your year
      </button>
      <div className="mt-12 flex flex-col items-center gap-2 text-sm text-muted">
        <Logo className="size-6" />
        Your watching story, your way.
      </div>
    </section>
  )
}

/** The small print: what's counted, and anything that was left out. */
export function DataNotes({ review: r, undated, duplicates }: { review: YearReview; undated: number; duplicates: number }) {
  return (
    <aside className="space-y-1 rounded-2xl border border-dashed border-white/12 p-4 text-xs text-muted">
      <p className="font-medium text-fg-2">About your year</p>
      <p>Worked out on this device from what you logged in WatchTrack. Nothing is uploaded or sent anywhere.</p>
      <p>
        Only episodes and movies you marked watched count; completed series are the ones you marked completed.{' '}
        {r.corrections ? `Your ${plural(r.corrections, 'manual progress change')} this year ${r.corrections === 1 ? "isn't" : "aren't"} counted as watches.` : 'Jumping your progress ahead isn’t counted as watching.'}
      </p>
      {(undated > 0 || duplicates > 0) && (
        <p>
          {undated > 0 && `${plural(undated, 'entry', 'entries')} with an unreadable date ${undated === 1 ? 'was' : 'were'} left out. `}
          {duplicates > 0 && `${plural(duplicates, 'double-logged watch', 'double-logged watches')} (the same episode within two minutes) ${duplicates === 1 ? 'was' : 'were'} counted once.`}
        </p>
      )}
    </aside>
  )
}
