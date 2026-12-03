import { Copy, Download, Lock, Moon, RefreshCw, Share2, ShieldCheck, Sun } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { toast } from 'sonner'
import { errMsg } from '../../lib/format'
import { BINGE_EPISODES, topGenres } from '../../lib/review'
import type { Artwork, ShareData, ShareTheme, ShareVariant } from '../../lib/reviewImage'
import type { Title } from '../../lib/types'
import { Modal } from '../Modal'

type ImageModule = typeof import('../../lib/reviewImage')

interface CardInfo {
  id: ShareVariant
  label: (d: ShareData) => string
  /** One line about what's on it for this year, under the tab's name. */
  peek: (d: ShareData) => string
  blurb: string
  /** Why it can't be made yet, or null when it can. */
  locked: (d: ShareData) => string | null
}

// Top Five needs 3+ titles (3 or 4 make a Top Three): the same rule as topCount in reviewImage, kept here so the
// tabs don't wait for the image code to load.
const MEDIA = { anime: 'Anime', tv: 'Series', movie: 'Movie' } as const
const CARDS: CardInfo[] = [
  {
    id: 'title',
    label: (d) => `${MEDIA[d.review.top[0]?.mediaType ?? 'anime']} of the Year`,
    peek: (d) => d.review.top[0]?.title ?? '',
    blurb: 'Your number one, poster first. Just the title and how much you watched.',
    locked: (d) => (d.review.top[0] ? null : 'Watch something to unlock'),
  },
  {
    id: 'top',
    label: (d) => (d.review.top.length >= 3 && d.review.top.length < 5 ? 'The Top Three' : 'The Top Five'),
    peek: (d) => (d.review.top[0] ? `#1 ${d.review.top[0].title}` : ''),
    blurb: 'Your most-watched titles, ranked, with number one up front.',
    locked: (d) => (d.review.top.length >= 3 ? null : 'Watch 3+ titles to unlock'),
  },
  {
    id: 'race',
    label: () => 'The Watching Race',
    peek: (d) => (d.race ? `${d.race.racers[0].title} wins` : ''),
    blurb: 'How your top titles climbed, month by month, from your real watch dates.',
    locked: (d) => (d.race ? null : 'Needs 3+ titles watched across 2+ months'),
  },
  {
    id: 'binge',
    label: () => 'Biggest Binge',
    peek: (d) => (d.review.biggestBinge ? `${d.review.biggestBinge.count} episodes in a day` : ''),
    blurb: 'Your biggest day with one show, set against an average watching day.',
    locked: (d) => (d.review.biggestBinge && d.review.biggestBinge.count >= BINGE_EPISODES ? null : `Watch ${BINGE_EPISODES}+ episodes of a show in a day`),
  },
  {
    id: 'stats',
    label: () => 'The Numbers',
    peek: (d) => {
      const s = d.review.stats
      return s.episodes >= s.movies ? `${s.episodes.toLocaleString()} episodes` : `${s.movies.toLocaleString()} movies`
    },
    blurb: 'One big number, three quiet ones, and the posters behind them. Nothing estimated.',
    locked: () => null,
  },
  {
    id: 'genres',
    label: () => 'Your Top Genres',
    peek: (d) => topGenres(d.review)[0]?.name ?? '',
    blurb: 'What you were into: your top genres, each with the posters behind it.',
    locked: (d) => (topGenres(d.review).length ? null : 'Needs 2+ genres across 3+ titles'),
  },
  {
    id: 'personality',
    label: () => 'The Personality',
    peek: (d) => d.personality?.main.name ?? '',
    blurb: 'Your viewing identity and the one number that earned it.',
    locked: (d) => (d.personality ? null : 'Log 10+ watches on 3+ days'),
  },
  {
    id: 'summary',
    label: () => 'My Year in One Card',
    peek: (d) => `${d.review.year} · ${d.review.titles.toLocaleString()} titles`,
    blurb: 'The whole year on one card: your number one, your personality and the totals.',
    locked: () => null,
  },
]

const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
const keyOf = (theme: ShareTheme, v: ShareVariant) => `${theme}:${v}`

/**
 * Pick a card, see it, share it. Cards are drawn on this device, the chosen one first and the rest after so the tabs get
 * thumbnails; the preview shows the exact PNG that sharing, copying or downloading sends. The image code loads only
 * when this opens.
 */
export function ShareStudio({ data, titles, initial, onClose }: { data: ShareData; titles: (Title | undefined)[]; initial?: ShareVariant; onClose: () => void }) {
  const open = useMemo(() => CARDS.filter((c) => !c.locked(data)), [data])
  const [variant, setVariant] = useState<ShareVariant>(() => open.find((c) => c.id === initial)?.id ?? open[0]?.id ?? 'stats')
  const [theme, setTheme] = useState<ShareTheme>('midnight')
  const [cards, setCards] = useState<Record<string, { blob: Blob; url: string }>>({})
  const [failed, setFailed] = useState<Record<string, true>>({})
  const [caps, setCaps] = useState({ share: false, copy: false })
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const mod = useRef<Promise<ImageModule> | null>(null)
  /** The image code once loaded, so Share and Copy can call the browser in the same tick as the click (Safari requires it). */
  const lib = useRef<ImageModule | null>(null)
  const art = useRef<Promise<Artwork> | null>(null)
  const drawing = useRef(false)
  const urls = useRef<string[]>([])
  const alive = useRef(true)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    alive.current = true
    const made = urls.current
    return () => {
      alive.current = false
      for (const u of made) URL.revokeObjectURL(u)
    }
  }, [])

  // Opened from a section, the chosen card may sit off-screen in the phone's scrolling strip: bring it into view.
  useEffect(() => {
    tabs.current[CARDS.findIndex((c) => c.id === variant)]?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [variant])

  // One card at a time: the selected one, then the others in this style for their thumbnails.
  useEffect(() => {
    if (drawing.current) return
    const next = [variant, ...open.map((c) => c.id).filter((v) => v !== variant)].find((v) => !cards[keyOf(theme, v)] && !failed[keyOf(theme, v)])
    if (!next) return
    const key = keyOf(theme, next)
    drawing.current = true
    mod.current ??= import('../../lib/reviewImage')
    void mod.current
      .then(async (m) => {
        lib.current = m
        setCaps({ share: m.canShareFiles(), copy: m.canCopyImage() })
        art.current ??= m.loadArtwork(titles)
        const blob = await m.renderReview(data, next, await art.current, theme)
        if (!alive.current) return
        const url = URL.createObjectURL(blob)
        urls.current.push(url)
        setCards((c) => ({ ...c, [key]: { blob, url } }))
      })
      .catch(() => alive.current && setFailed((f) => ({ ...f, [key]: true })))
      .finally(() => {
        drawing.current = false
        if (alive.current) setTick((t) => t + 1)
      })
  }, [variant, theme, cards, failed, data, titles, open, tick])

  const key = keyOf(theme, variant)
  const card = cards[key]
  const info = CARDS.find((c) => c.id === variant)!
  const label = info.label(data)

  async function deliver(kind: 'share' | 'download' | 'copy') {
    const m = lib.current
    if (!card || !m) return
    setBusy(true)
    try {
      const name = m.fileName(data.review, variant, theme)
      if (kind === 'share') {
        if ((await m.shareImage(card.blob, name, data.review.year)) === 'shared') toast.success(`Shared ${label}`)
      } else if (kind === 'copy') {
        await m.copyImage(card.blob)
        toast.success('Image copied', { description: 'Paste it into a chat or post.' })
      } else {
        m.downloadImage(card.blob, name)
        toast.success('Image saved', { description: name })
      }
    } catch (err) {
      const what = { share: "Couldn't open the share sheet", copy: "Couldn't copy the image", download: "Couldn't save the image" }[kind]
      toast.error(what, { description: `${errMsg(err)}${kind === 'download' ? '' : ' Try Download instead.'}` })
    } finally {
      setBusy(false)
    }
  }

  // Arrow keys move between the cards that can be made, as in any tab list.
  function onTabKey(e: KeyboardEvent) {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!dir || !open.length) return
    e.preventDefault()
    const i = open.findIndex((c) => c.id === variant)
    const next = open[(i + dir + open.length) % open.length]
    setVariant(next.id)
    tabs.current[CARDS.indexOf(next)]?.focus()
  }

  const touch = isTouch()
  const share = caps.share && (
    <button key="share" type="button" className={touch ? 'btn-primary' : 'btn-secondary'} onClick={() => void deliver('share')} disabled={!card || busy}>
      <Share2 className="size-4" aria-hidden /> Share
    </button>
  )
  const copy = caps.copy && !caps.share && (
    <button key="copy" type="button" className="btn-secondary" onClick={() => void deliver('copy')} disabled={!card || busy}>
      <Copy className="size-4" aria-hidden /> Copy image
    </button>
  )
  const download = (
    <button key="download" type="button" className={touch && caps.share ? 'btn-secondary' : 'btn-primary'} onClick={() => void deliver('download')} disabled={!card || busy}>
      <Download className="size-4" aria-hidden /> Download PNG
    </button>
  )
  const footer = (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="text-xs text-muted">
        <span className="font-semibold text-fg-2">1080 × 1350 px</span> · 4:5 PNG, exactly as shown
      </p>
      <div className="ml-auto flex flex-wrap gap-2">{touch ? [download, share] : [copy, share, download]}</div>
    </div>
  )

  return (
    <Modal open onClose={onClose} title="Share a card" size="xl" footer={footer}>
      {/* Phones: cards, then the preview, then the style. Desktop: the preview is the page, the controls sit beside it.
          On desktop the preview alone sets the height: the card list takes no height of its own (h-0 min-h-full) and
          scrolls in what's left, so a tall list can't stretch the grid and push the preview down and out of view. */}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_17.5rem] md:grid-rows-[minmax(0,1fr)_auto] md:gap-x-6">
        <div role="tablist" aria-label="Card design" onKeyDown={onTabKey} className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:col-start-2 md:row-start-1 md:-m-1 md:h-0 md:min-h-full md:flex-col md:overflow-y-auto md:overscroll-contain md:p-1 md:[scrollbar-width:thin]">
          {CARDS.map((c, i) => {
            const lock = c.locked(data)
            const thumb = cards[keyOf(theme, c.id)]
            const selected = c.id === variant
            return (
              <button
                key={c.id}
                ref={(el) => {
                  tabs.current[i] = el
                }}
                type="button"
                role="tab"
                id={`share-tab-${c.id}`}
                aria-selected={selected}
                aria-controls="share-preview"
                tabIndex={selected ? 0 : -1}
                disabled={!!lock}
                onClick={() => setVariant(c.id)}
                className={`press group flex min-w-[12rem] shrink-0 snap-start items-center gap-3 rounded-2xl border p-1.5 pr-3 text-left transition-colors md:min-w-0 ${
                  selected ? 'border-accent bg-accent-soft shadow-[0_0_0_1px_var(--accent)]' : 'border-line hover:border-line-strong/70'
                } disabled:cursor-not-allowed disabled:opacity-55`}
              >
                <span className="relative aspect-[4/5] w-10 shrink-0 overflow-hidden rounded-lg border border-white/8 bg-surface-2">
                  {lock ? (
                    <Lock className="absolute inset-0 m-auto size-4 text-muted" aria-hidden />
                  ) : thumb ? (
                    <img src={thumb.url} alt="" className="review-fade size-full object-cover" />
                  ) : (
                    <span className="skeleton absolute inset-0" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className={`block text-sm font-semibold ${selected ? 'text-fg' : 'text-fg-2 group-hover:text-fg'}`}>{c.label(data)}</span>
                  <span className="block truncate text-xs text-muted">{lock ?? c.peek(data)}</span>
                </span>
              </button>
            )
          })}
        </div>

        {/* The preview is the PNG itself, so it can't differ from the download. Sized by the screen's height on desktop. */}
        <div className="flex items-start justify-center md:col-start-1 md:row-span-2 md:row-start-1 md:items-center">
          <div
            id="share-preview"
            role="tabpanel"
            aria-labelledby={`share-tab-${variant}`}
            className={`aspect-[4/5] w-full max-w-[min(100%,calc((92dvh-17rem)*0.8))] overflow-hidden rounded-[1.25rem] shadow-pop ring-1 ring-white/10 md:max-w-[min(100%,calc((92dvh-10.5rem)*0.8))] ${theme === 'daylight' ? 'bg-[#f4efe9]' : 'bg-[#17130f]'}`}
          >
            {card ? (
              <img key={card.url} src={card.url} alt={`Preview of ${label}, the 1080 × 1350 share card`} className="review-fade size-full object-cover" />
            ) : failed[key] ? (
              <div className="flex size-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted">
                <p>Couldn't draw this card in this browser.</p>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    setFailed((f) => {
                      const rest = { ...f }
                      delete rest[key]
                      return rest
                    })
                  }
                >
                  <RefreshCw className="size-4" aria-hidden /> Try again
                </button>
              </div>
            ) : (
              <div className="skeleton size-full" aria-busy aria-label="Drawing preview" />
            )}
          </div>
        </div>

        <div className="space-y-4 md:col-start-2 md:row-start-2 md:self-end">
          <p className="text-sm text-fg-2">{info.blurb}</p>
          <div>
            <p className="eyebrow">Card style</p>
            <div role="radiogroup" aria-label="Card style" className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg-2 p-1">
              {(
                [
                  ['midnight', 'Midnight', Moon],
                  ['daylight', 'Daylight', Sun],
                ] as const
              ).map(([id, name, Icon]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={theme === id}
                  onClick={() => setTheme(id)}
                  className="press flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted hover:text-fg aria-checked:bg-surface-2 aria-checked:text-fg aria-checked:shadow-card"
                >
                  <Icon className="size-4" aria-hidden /> {name}
                </button>
              ))}
            </div>
          </div>
          <p className="flex gap-2 text-xs text-muted">
            <ShieldCheck className="mt-px size-4 shrink-0 text-accent-text" aria-hidden />
            Made on this device. Only what's on the card leaves it, and only when you share it.
          </p>
        </div>
      </div>
    </Modal>
  )
}
