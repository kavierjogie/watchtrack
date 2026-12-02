import { BINGE_EPISODES, formatDay, MONTHS, percentChange, toHours, WEEKDAYS, type TopTitle, type YearReview } from './review'
import type { Title } from './types'

/**
 * The words around the numbers: a watching personality, personal insights and the headline. Every line is
 * computed from the review, with fixed thresholds, so the same history always says the same thing, and nothing is
 * said when there isn't enough data to back it up.
 */

// ---------- Watching personality ----------

export type PersonalityId = 'marathon' | 'binge' | 'completionist' | 'weekend' | 'consistent' | 'anime' | 'movies' | 'explorer' | 'easygoing'

export interface Personality {
  id: PersonalityId
  name: string
  tagline: string
  /** Why you got it, in your own numbers. */
  reason: string
  /** The one number behind it, for the share card: "62%" / "of your episodes came in binges". */
  stat: { value: string; label: string }
  /** How far past its threshold you are (1 = just made it). Highest wins. */
  score: number
}

/** Below this the year is too thin to say anything about habits. */
export const PERSONALITY_MIN_WATCHES = 10
const pct = (n: number) => `${Math.round(n * 100)}%`
const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString()} ${n === 1 ? word : many}`

/**
 * The rules, in tie-break order. Each is "measured value / threshold": a trait applies at 1 or more. The thresholds are
 * shown in the page's "How this works", so the result can be checked by hand.
 */
export const PERSONALITY_RULES: { id: PersonalityId; name: string; tagline: string; rule: string; test: (r: YearReview) => { score: number; reason: string; stat: Personality['stat'] } | null }[] = [
  {
    id: 'marathon',
    name: 'The Marathon Watcher',
    tagline: 'When you sit down, you settle in.',
    rule: '3 or more days with 8+ watches',
    test: (r) => (r.marathonDays >= 3 ? { score: r.marathonDays / 3, stat: { value: r.marathonDays.toLocaleString(), label: 'days with 8 or more watches' }, reason: `On ${plural(r.marathonDays, 'day')} you watched 8 or more in a single day${r.biggestDay ? `, with a record of ${r.biggestDay.count} on ${formatDay(r.biggestDay.day)}` : ''}.` } : null),
  },
  {
    id: 'binge',
    name: 'The Binge Watcher',
    tagline: 'One more episode is never just one.',
    rule: '40%+ of episodes in binges (4+ of one show in a day), over 3+ binges',
    test: (r) =>
      r.bingeSessions >= 3 && r.bingeShare >= 0.4
        ? { score: r.bingeShare / 0.4, stat: { value: pct(r.bingeShare), label: 'of your episodes came in binges' }, reason: `${pct(r.bingeShare)} of your episodes came in binges of 4 or more of the same show in a day, across ${plural(r.bingeSessions, 'binge')}.` }
        : null,
  },
  {
    id: 'completionist',
    name: 'The Completionist',
    tagline: 'You finish what you start.',
    rule: '4+ series watched and completed this year, at least 40% of the series you watched',
    test: (r) => {
      // Only series both watched and finished this year: one marked completed without a logged episode this year
      // would otherwise push the share past 100%.
      const done = r.watched.filter((t) => t.completed && t.mediaType !== 'movie').length
      const share = r.seriesWatched ? done / r.seriesWatched : 0
      return done >= 4 && share >= 0.4 ? { score: share / 0.4, stat: { value: done.toLocaleString(), label: `series completed, ${pct(share)} of those you watched` }, reason: `You completed ${plural(done, 'series', 'series')}: ${pct(share)} of the ${plural(r.seriesWatched, 'series', 'series')} you watched this year.` } : null
    },
  },
  {
    id: 'weekend',
    name: 'The Weekend Watcher',
    tagline: 'Saturdays and Sundays are for watching.',
    rule: '15+ watches, half or more on Saturday and Sunday',
    test: (r) =>
      r.stats.watches >= 15 && r.weekendShare >= 0.5 ? { score: r.weekendShare / 0.5, stat: { value: pct(r.weekendShare), label: 'of your watching on Saturdays and Sundays' }, reason: `${pct(r.weekendShare)} of everything you watched was on a Saturday or Sunday. An even spread would be 29%.` } : null,
  },
  {
    id: 'consistent',
    name: 'The Consistent Viewer',
    tagline: 'A little, often, all year.',
    rule: 'Something watched in 60%+ of weeks, over 8+ weeks',
    test: (r) => {
      const share = r.activeWeeks / r.coveredWeeks
      return r.coveredWeeks >= 8 && share >= 0.6 ? { score: share / 0.6, stat: { value: `${r.activeWeeks}/${r.coveredWeeks}`, label: 'weeks with something watched' }, reason: `You watched something in ${r.activeWeeks} of the ${r.coveredWeeks} weeks ${r.inProgress ? 'so far' : 'of the year'}.` } : null
    },
  },
  {
    id: 'anime',
    name: 'The Anime Enthusiast',
    tagline: 'Your year was drawn, not filmed.',
    rule: '60%+ of episodes were anime, across 4+ anime series',
    test: (r) => {
      const share = r.stats.episodes ? r.animeEpisodes / r.stats.episodes : 0
      const titles = r.animeSeries
      return share >= 0.6 && titles >= 4 ? { score: share / 0.6, stat: { value: pct(share), label: `of your episodes were anime, across ${plural(titles, 'series', 'series')}` }, reason: `${pct(share)} of your episodes were anime, across ${plural(titles, 'series', 'series')}.` } : null
    },
  },
  {
    id: 'movies',
    name: 'The Movie Buff',
    tagline: 'Two hours and a story: perfect.',
    rule: '6+ movies, making up 35%+ of everything watched',
    test: (r) => {
      const share = r.stats.movies / r.stats.watches
      return r.stats.movies >= 6 && share >= 0.35
        ? { score: share / 0.35, stat: { value: r.stats.movies.toLocaleString(), label: `movies, ${pct(share)} of everything you watched` }, reason: `You watched ${plural(r.stats.movies, 'movie')}${r.movieRewatches ? ` (${plural(r.distinctMovies, 'different one')})` : ''}: ${pct(share)} of everything you logged.` }
        : null
    },
  },
  {
    id: 'explorer',
    name: 'The Genre Explorer',
    tagline: 'No single genre could keep you.',
    rule: '8+ genres across 6+ titles, with no genre in more than half of them',
    test: (r) => {
      const [first, second] = r.genres
      const lead = first ? first.titles / r.genreTitles : 1
      return r.genreTitles >= 6 && r.genres.length >= 8 && lead <= 0.5
        ? {
            score: r.genres.length / 8,
            stat: { value: r.genres.length.toLocaleString(), label: `genres across ${plural(r.genreTitles, 'title')}` },
            reason: `You covered ${r.genres.length} genres this year. ${first.name}${second ? ` and ${second.name}` : ''} led, but nothing ran the show.`,
          }
        : null
    },
  },
]

/** Your main personality plus any other traits you qualified for, or null when the year is too thin to judge. */
export function watchingPersonality(r: YearReview): { main: Personality; also: Personality[] } | null {
  if (r.stats.watches < PERSONALITY_MIN_WATCHES || r.stats.activeDays < 3) return null
  const matched: Personality[] = []
  for (const rule of PERSONALITY_RULES) {
    const hit = rule.test(r)
    if (hit) matched.push({ id: rule.id, name: rule.name, tagline: rule.tagline, reason: hit.reason, stat: hit.stat, score: hit.score })
  }
  // Stable sort: equal scores keep the rule order above.
  matched.sort((a, b) => b.score - a.score)
  if (!matched.length)
    return {
      main: {
        id: 'easygoing',
        name: 'The Easygoing Viewer',
        tagline: 'No rules, just good stuff when you feel like it.',
        reason: `No single habit dominated: ${plural(r.stats.watches, 'watch', 'watches')} across ${plural(r.titles, 'title')} on ${plural(r.stats.activeDays, 'day')}, at your own pace.`,
        stat: { value: r.titles.toLocaleString(), label: `titles on ${plural(r.stats.activeDays, 'day')}, no habit in charge` },
        score: 0,
      },
      also: [],
    }
  return { main: matched[0], also: matched.slice(1) }
}

// ---------- Insights ----------

/** The busiest month, when it means something: 10+ watches over 2+ months of coverage. */
const standoutMonth = (r: YearReview) => (r.stats.watches >= 10 && r.coverage.days >= 60 ? r.busiestMonth : null)

export interface Insight {
  id: string
  text: string
}

/** Personal observations, most interesting first. Each only appears when the data behind it is solid enough. */
export function reviewInsights(r: YearReview): Insight[] {
  const out: Insight[] = []
  const c = r.comparison

  if (c?.fair && c.previous.episodes >= 10) {
    const change = percentChange(c.current.episodes, c.previous.episodes)
    const when = c.narrowed ? `over the same dates in ${c.previousYear}` : c.toToday ? `by this point in ${c.previousYear}` : `in ${c.previousYear}`
    if (change !== null && Math.abs(change) >= 5) out.push({ id: 'compare', text: `You watched ${Math.abs(change)}% ${change > 0 ? 'more' : 'fewer'} episodes than ${when}.` })
    else if (change !== null)
      out.push({ id: 'compare', text: `You kept pace with ${c.previousYear}: ${plural(c.current.episodes, 'episode')} against ${c.previous.episodes.toLocaleString()}${c.narrowed || c.toToday ? ' over the same dates' : ''}.` })
  }
  const top = r.top[0]
  if (top && top.count >= 3 && top.mediaType !== 'movie' && r.stats.episodes) {
    out.push({ id: 'top', text: `${top.title} was your show of the year: ${plural(top.count, 'episode')}, ${pct(top.count / r.stats.episodes)} of all your episodes.` })
  }
  const month = standoutMonth(r)
  if (month) out.push({ id: 'month', text: `You were most active in ${MONTHS[month.month]}, with ${plural(month.count, 'watch', 'watches')}.` })
  if (r.favouriteWeekday) out.push({ id: 'weekday', text: `${WEEKDAYS[r.favouriteWeekday.weekday]} was your favourite day to watch: ${pct(r.favouriteWeekday.share)} of everything you logged.` })
  if (r.stats.completedSeries) out.push({ id: 'completed', text: `You completed ${plural(r.stats.completedSeries, 'series', 'series')} ${r.inProgress ? 'so far this year' : 'this year'}.` })
  if (r.stats.longestStreak && r.stats.longestStreak.days >= 3)
    out.push({ id: 'streak', text: `Your longest streak was ${r.stats.longestStreak.days} days in a row, from ${formatDay(r.stats.longestStreak.from)} to ${formatDay(r.stats.longestStreak.to)}.` })
  if (r.biggestBinge && r.biggestBinge.count >= 5) out.push({ id: 'binge', text: `Your biggest binge: ${r.biggestBinge.count} episodes of ${r.biggestBinge.title} on ${formatDay(r.biggestBinge.day)}.` })
  if (r.seriesStarted >= 2) out.push({ id: 'started', text: `You started ${plural(r.seriesStarted, 'new series', 'new series')} from episode 1.` })
  if (r.furthest && r.furthest.episode >= 100) out.push({ id: 'furthest', text: `You made it to episode ${r.furthest.episode.toLocaleString()} of ${r.furthest.title}.` })
  const h = toHours(r.stats.minutes)
  if (h >= 24) out.push({ id: 'time', text: `That's roughly ${Math.round(h).toLocaleString()} hours, or ${(h / 24).toFixed(1)} days, of watching.` })
  if (r.distinctMovies >= 3) out.push({ id: 'movies', text: `You watched ${plural(r.distinctMovies, 'different movie')}${r.movieRewatches ? `, and rewatched ${plural(r.movieRewatches, 'time')}` : ''}.` })
  return out
}

// ---------- Headline ----------

const HEADLINES: Partial<Record<PersonalityId, string>> = {
  anime: 'A year full of anime adventures.',
  binge: 'One more episode? Apparently, many.',
  marathon: 'A year of marathon nights.',
  completionist: 'A year of finishing what you started.',
  weekend: 'Weekends, well spent.',
  consistent: 'A little, often, all year long.',
  movies: 'A year at the movies.',
  explorer: 'A year that went everywhere.',
}

/** The opening line, chosen from the year's dominant habit so it always says something true about you. */
export function reviewHeadline(r: YearReview, personality: Personality | null): string {
  const picked = personality && HEADLINES[personality.id]
  if (picked) return picked
  if (!r.stats.episodes) return `Your ${r.year}, one movie at a time.`
  if (r.stats.episodes >= 300) return 'Your year, measured in episodes.'
  return r.inProgress ? `Your ${r.year}, one episode at a time.` : `You watched your way through ${r.year}.`
}

// ---------- Why it won, the binge, and the awards ----------

/** A line for the biggest binge, by its size. */
export function bingeLine(n: number): string {
  if (n >= 12) return 'That’s not a binge, that’s a season.'
  if (n >= 8) return 'Snacks were had. Sleep was not.'
  return 'Just one more, right?'
}


/** Why the title of the year won, from its own numbers: how often you came back, and how far ahead of the rest it was. */
export function whyItWon(r: YearReview, t: TopTitle): string {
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

export interface Award {
  id: string
  label: string
  /** 'title' awards go to one title each; 'record' awards are about the year (a day, a month, a streak). */
  kind: 'title' | 'record'
  /** The title it's for, when there is one. */
  titleId: string | null
  /** The record's headline number or name ("34", "March"). */
  value?: string
  line: string
}

/**
 * Small, true awards: each only when the data backs it. Title awards go one per title (the first one it earned);
 * records follow. `byId` supplies ratings and leaves out deleted titles.
 */
export function reviewAwards(r: YearReview, byId: (id: string) => Pick<Title, 'rating'> | undefined): Award[] {
  const titles: Award[] = [{ id: 'first', label: 'Opened the year', kind: 'title', titleId: r.first.titleId, line: `Your first watch, ${formatDay(r.first.day)}` }]
  const fresh = r.started.find((s) => s.titleId !== r.first.titleId)
  if (fresh) titles.push({ id: 'started', label: 'First new series', kind: 'title', titleId: fresh.titleId, line: `Started from episode 1 on ${formatDay(fresh.day)}` })
  const done = r.completedTitles.find((id) => byId(id))
  if (done) titles.push({ id: 'finished', label: 'First series finished', kind: 'title', titleId: done, line: `The first series you completed ${r.inProgress ? 'this year' : `in ${r.year}`}` })
  const movies = r.watched.filter((t) => t.mediaType === 'movie')
  const rating = (id: string) => byId(id)?.rating ?? null
  const rated = movies.filter((t) => rating(t.titleId) != null).sort((a, b) => rating(b.titleId)! - rating(a.titleId)! || b.count - a.count)[0]
  const again = movies.find((t) => t.count >= 2)
  if (rated) titles.push({ id: 'movie', label: 'Favourite movie', kind: 'title', titleId: rated.titleId, line: `You rated it ${rating(rated.titleId)}/10` })
  else if (again) titles.push({ id: 'movie', label: 'Favourite movie', kind: 'title', titleId: again.titleId, line: `Watched ${again.count} times` })
  if (r.furthest && r.furthest.episode >= 50) titles.push({ id: 'deepest', label: 'Deepest dive', kind: 'title', titleId: r.furthest.titleId, line: `All the way to episode ${r.furthest.episode.toLocaleString()}` })
  const steady = r.watched.slice(1).filter((t) => t.days >= 5 && !titles.some((a) => a.titleId === t.titleId)).sort((a, b) => b.days - a.days)[0]
  if (steady && steady.days > (r.top[0]?.days ?? 0) / 2) titles.push({ id: 'steady', label: 'Steady companion', kind: 'title', titleId: steady.titleId, line: `Back for more on ${steady.days} different days` })
  if (!r.inProgress && r.last.titleId !== r.first.titleId) titles.push({ id: 'last', label: 'Closed the year', kind: 'title', titleId: r.last.titleId, line: `Your last watch, ${formatDay(r.last.day)}` })
  const seen = new Set<string>()
  const out = titles.filter((a) => a.titleId && byId(a.titleId) && !seen.has(a.titleId) && !!seen.add(a.titleId))

  const b = r.biggestBinge
  if (b && b.count >= BINGE_EPISODES && byId(b.titleId)) out.push({ id: 'binge', label: 'Biggest binge', kind: 'record', titleId: b.titleId, value: String(b.count), line: `episodes of ${b.title} on ${formatDay(b.day)}` })
  const day = r.biggestDay
  if (day && day.count >= 3 && !(b && b.day === day.day && b.count === day.count)) out.push({ id: 'day', label: 'Most prolific day', kind: 'record', titleId: null, value: String(day.count), line: `watched on ${formatDay(day.day)}` })
  if (r.busiestMonth && r.byMonth.filter((m) => m.watches).length > 1) out.push({ id: 'month', label: 'Most active month', kind: 'record', titleId: null, value: MONTHS[r.busiestMonth.month], line: plural(r.busiestMonth.count, 'watch', 'watches') })
  const streak = r.stats.longestStreak
  if (streak && streak.days >= 3) out.push({ id: 'streak', label: 'Longest streak', kind: 'record', titleId: null, value: String(streak.days), line: `days in a row, ${formatDay(streak.from)} – ${formatDay(streak.to)}` })
  return out
}
