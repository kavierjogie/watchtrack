import { getImage } from './db'
import { publicPosterUrl } from './posters'
import { genreStacks, MONTHS, topGenres, type TopTitle, type WatchingRace, type YearReview } from './review'
import type { Personality, PersonalityId } from './reviewStory'
import { SITE_URL } from './share'
import type { MediaType, Title } from './types'

/**
 * Year in review share cards, drawn on this device as 1080×1350 PNGs (4:5, the size Instagram and most feeds show
 * uncropped). Every number on a card comes from the same YearReview the page shows; nothing is estimated (watch time
 * is left off, as runtimes aren't stored). Poster artwork is the device's own saved copy where there is one; a remote
 * poster is only drawn when its host allows it (CORS), so the canvas can't be tainted, and anything missing gets a
 * lettered tile instead. Nothing about you is sent anywhere.
 */

export type ShareVariant = 'title' | 'top' | 'race' | 'binge' | 'stats' | 'genres' | 'personality' | 'summary'
export type ShareTheme = 'midnight' | 'daylight'

export interface ShareData {
  review: YearReview
  personality: { main: Personality; also: Personality[] } | null
  /** The Watching Race, when the year has one (see watchingRace). */
  race?: WatchingRace | null
}

type Art = ImageBitmap | HTMLImageElement
/** Poster images by title id, loaded once per share session (loadArtwork). */
export type Artwork = Map<string, Art>

export const W = 1080
export const H = 1350
/** Safe margin: feeds and story crops eat into the edges, so nothing that matters sits within 80px of one. */
export const PAD = 80
const INNER = W - PAD * 2
/** Everything above this line is the viewer's year; below it, the WatchTrack sign-off. */
export const FOOTER_TOP = 1150
const CONTENT_END = FOOTER_TOP - 36
export const SITE_HOST = new URL(SITE_URL).host
/** Top Five needs at least this many titles; with 3 or 4 it's a Top Three, never padded out. */
export const TOP_MIN = 3
export const topCount = (r: YearReview) => (r.top.length >= 5 ? 5 : r.top.length >= TOP_MIN ? TOP_MIN : 0)

const PALETTES = {
  midnight: {
    bg: ['#1d1813', '#110e0b', '#17130f'],
    glow: ['rgba(124,196,164,0.30)', 'rgba(233,184,114,0.16)', 'rgba(166,220,196,0.08)'],
    ring: 'rgba(190,226,208,',
    fg: '#f3eee7',
    fg2: '#cfc8bf',
    muted: '#a09990',
    accent: '#7cc4a4',
    cyan: '#e9b872',
    ink: ['#7cc4a4', '#b9d9a0', '#e9b872'],
    panel: 'rgba(255,255,255,0.045)',
    panelLine: 'rgba(232,224,212,0.12)',
    line: 'rgba(232,224,212,0.14)',
    track: 'rgba(232,224,212,0.08)',
    bar: ['#5f9d82', '#2f4a3d'],
    chip: ['rgba(124,196,164,0.16)', 'rgba(124,196,164,0.45)', '#cfe8dc'],
    /** Midnight: heavy Figtree, posters run to their edges, the backdrop poster glows through a dark scrim. */
    serif: false,
    mat: '',
    shadow: 'rgba(0,0,0,0.6)',
    backdrop: 0.6,
    scrim: ['rgba(17,14,11,0.55)', 'rgba(17,14,11,0.3)', 'rgba(17,14,11,0.94)'],
  },
  daylight: {
    bg: ['#fbf8f4', '#f4efe9', '#efe6da'],
    glow: ['rgba(47,125,97,0.18)', 'rgba(144,96,31,0.12)', 'rgba(124,196,164,0.16)'],
    ring: 'rgba(47,125,97,',
    fg: '#221c17',
    fg2: '#57514c',
    muted: '#76716b',
    accent: '#2f7d61',
    cyan: '#90601f',
    ink: ['#2f7d61', '#5f7d3a', '#90601f'],
    panel: 'rgba(255,255,255,0.62)',
    panelLine: 'rgba(47,125,97,0.16)',
    line: 'rgba(34,28,23,0.14)',
    track: 'rgba(34,28,23,0.08)',
    bar: ['#8fc4ac', '#3f8a6c'],
    chip: ['rgba(47,125,97,0.1)', 'rgba(47,125,97,0.35)', '#26644e'],
    /** Daylight: a printed look. Fraunces serif, posters mounted on paper mats, the backdrop a pale wash. */
    serif: true,
    mat: '#fffdf9',
    shadow: 'rgba(92,62,30,0.26)',
    backdrop: 0.4,
    scrim: ['rgba(251,248,244,0.6)', 'rgba(251,248,244,0.4)', 'rgba(244,239,233,0.96)'],
  },
}
type Palette = (typeof PALETTES)['midnight']
// ponytail: one palette per draw, set by drawReview; drawing is synchronous so two cards can't interleave.
let C: Palette = PALETTES.midnight
/** Poster overlays sit on a dark scrim in both themes. */
const ON_POSTER = { fg: '#ffffff', fg2: 'rgba(255,255,255,0.74)', ink: PALETTES.midnight.ink }

// The app's own face (self-hosted, see index.css), so the image matches the app. renderReview waits for it.
const FONT = 'Figtree, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
const MEDIA: Record<MediaType, string> = { anime: 'Anime', tv: 'Series', movie: 'Movie' }
type Ctx = CanvasRenderingContext2D

const SERIF = 'Fraunces, Georgia, "Times New Roman", serif'
const font = (ctx: Ctx, size: number, weight = 500) => {
  ctx.font = `${weight} ${size}px ${FONT}`
}
/** Headline type: Midnight's heavy Figtree or Daylight's Fraunces, the main thing that makes them two identities. */
const display = (ctx: Ctx, size: number) => {
  ctx.font = C.serif ? `600 ${size}px ${SERIF}` : `800 ${size}px ${FONT}`
}
function fitDisplay(ctx: Ctx, s: string, start: number, min: number, max: number): number {
  for (let n = start; n > min; n -= 2) {
    display(ctx, n)
    if (ctx.measureText(s).width <= max) return n
  }
  display(ctx, min)
  return min
}

/** Shortens `text` with an ellipsis until it fits `max` pixels at the current font. */
export function fit(ctx: Ctx, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let s = text
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1)
  return `${s.trimEnd()}…`
}

/** Word-wraps `text` into at most `maxLines` lines of `max` pixels; the last line gets an ellipsis if text is left over. */
export function wrap(ctx: Ctx, text: string, max: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i]
    if (ctx.measureText(next).width <= max) {
      line = next
      continue
    }
    if (line) {
      // Out of lines: what's left goes on this one, shortened.
      if (lines.length === maxLines - 1) {
        lines.push(fit(ctx, [line, ...words.slice(i)].join(' '), max))
        return lines
      }
      lines.push(line)
    }
    line = words[i]
  }
  if (line) lines.push(fit(ctx, line, max))
  return lines.slice(0, maxLines)
}

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, stroke?: string | CanvasGradient, lw = 2) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = lw
    ctx.stroke()
  }
}

function text(ctx: Ctx, s: string, x: number, y: number, color: string | CanvasGradient, align: CanvasTextAlign = 'left') {
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.fillText(s, x, y)
  ctx.textAlign = 'left'
}

function eyebrow(ctx: Ctx, s: string, x: number, y: number, color = C.muted, max = INNER, size = 24) {
  font(ctx, size, 700)
  ctx.letterSpacing = '4px'
  text(ctx, fit(ctx, s.toUpperCase(), max), x, y, color)
  ctx.letterSpacing = '0px'
}

/** Mint → sage → honey across what it fills: the review's signature. */
function ink(ctx: Ctx, x0: number, x1: number, stops = C.ink, y0 = 0, y1 = 0) {
  const g = ctx.createLinearGradient(x0, y0, Math.max(x0 + 1, x1), y1)
  g.addColorStop(0, stops[0])
  g.addColorStop(0.55, stops[1])
  g.addColorStop(1, stops[2])
  return g
}

function glow(ctx: Ctx, x: number, y: number, radius: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
}

function rings(ctx: Ctx, x: number, y: number, radii: number[], alpha: number) {
  ctx.lineWidth = 2
  radii.forEach((radius, i) => {
    ctx.strokeStyle = `${C.ring}${alpha / (i + 1)})`
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.stroke()
  })
}

// ---------- Icons (lucide's own 24×24 outlines, so the cards match the app) ----------

const ICONS = {
  flame: ['M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4'],
  timer: ['M10 2h4', 'M12 14l3-3', 'M4 14a8 8 0 1 0 16 0a8 8 0 1 0-16 0'],
  check: ['M21.801 10A10 10 0 1 1 17 3.335', 'm9 11 3 3L22 4'],
  calendar: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M16 2v3', 'M3 9h18', 'M8 2v3', 'M17 13h-6', 'M13 17H7', 'M7 13h.01', 'M17 17h.01'],
  repeat: ['m17 2 4 4-4 4', 'M3 11v-1a4 4 0 0 1 4-4h14', 'm7 22-4-4 4-4', 'M21 13v1a4 4 0 0 1-4 4H3'],
  sparkles: [
    'M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z',
    'M20 2v4',
    'M22 4h-4',
    'M2 20a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  ],
  film: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M7 3v18', 'M3 7.5h4', 'M3 12h18', 'M3 16.5h4', 'M17 3v18', 'M17 7.5h4', 'M17 16.5h4'],
  coffee: ['M10 2v2', 'M14 2v2', 'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1', 'M6 2v2'],
  compass: ['M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0', 'm16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z'],
  trophy: [
    'M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2',
    'M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2',
    'M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3',
    'M4 22h16',
    'M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z',
    'M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3',
  ],
  milestone: ['M12 13v8', 'M12 3v3', 'M18.172 6a2 2 0 0 1 1.414.586l2.06 2.06a1.207 1.207 0 0 1 0 1.708l-2.06 2.06a2 2 0 0 1-1.414.586H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z'],
  heart: ['M12.127 21H5a2 2 0 01-2-2V5a2 2 0 012-2h14a2 2 0 012 2v5.125', 'M14.62 17.8A2.25 2.25 0 1118 14.836a2.25 2.25 0 113.38 2.966l-2.626 2.856a.998.998 0 01-1.507 0z', 'M16 2v3', 'M3 9h18', 'M8 2v3'],
  layers: [
    'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z',
    'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12',
    'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17',
  ],
  tv: ['m17 2-5 5-5-5', 'M4 7h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z'],
  crown: ['M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z', 'M5 21h14'],
}
type IconName = keyof typeof ICONS

const PERSONALITY_ICON: Record<PersonalityId, IconName> = {
  marathon: 'timer',
  binge: 'flame',
  completionist: 'check',
  weekend: 'calendar',
  consistent: 'repeat',
  anime: 'sparkles',
  movies: 'film',
  explorer: 'compass',
  easygoing: 'coffee',
}

function icon(ctx: Ctx, name: IconName, x: number, y: number, size: number, color: string | CanvasGradient, stroke = 2) {
  if (typeof Path2D === 'undefined') return
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 24, size / 24)
  ctx.strokeStyle = color
  ctx.lineWidth = stroke
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const d of ICONS[name]) ctx.stroke(new Path2D(d))
  ctx.restore()
}

/** A round badge with an icon in it. */
function badge(ctx: Ctx, name: IconName, x: number, y: number, size: number) {
  ctx.beginPath()
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2)
  ctx.fillStyle = ink(ctx, x, x + size, C.ink, y, y + size)
  ctx.fill()
  const s = size * 0.5
  icon(ctx, name, x + (size - s) / 2, y + (size - s) / 2, s, '#ffffff', 2.2)
}

// ---------- Frame ----------

/** The app icon (public/icon.svg), drawn rather than loaded: a W as a scrub track, watched part in mint. */
function logo(ctx: Ctx, x: number, y: number, size: number) {
  const k = size / 512
  rect(ctx, x, y, size, size, 116 * k, '#221d19', 'rgba(124,196,164,0.35)')
  const pts: [number, number][] = [
    [104, 150],
    [188, 362],
    [256, 226],
    [324, 362],
    [408, 150],
  ]
  const line = (ps: [number, number][], color: string) => {
    ctx.strokeStyle = color
    ctx.beginPath()
    ps.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * k, y + py * k) : ctx.moveTo(x + px * k, y + py * k)))
    ctx.stroke()
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 60 * k
  line(pts, '#445c4e')
  line([...pts.slice(0, 4), [372.7, 239]], '#7cc4a4')
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'miter'
  for (const [r, color] of [
    [49, '#221d19'],
    [38, '#f3eee7'],
  ] as const) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x + 372.7 * k, y + 239 * k, r * k, 0, Math.PI * 2)
    ctx.fill()
  }
}

/**
 * A title's poster, blurred to fill the card behind everything, under a scrim so text stays readable. Skipped where
 * the canvas can't blur (older Safari), since a sharp poster behind the text would be noise.
 */
function backdrop(ctx: Ctx, id: string | undefined, art: Artwork | undefined) {
  const img = id ? art?.get(id) : undefined
  const [iw, ih] = img ? size(img) : [0, 0]
  if (!img || !iw || !ih || !('filter' in ctx)) return
  ctx.save()
  ctx.filter = 'blur(56px) saturate(1.25)'
  ctx.globalAlpha = C.backdrop
  const k = Math.max(W / iw, H / ih) * 1.2
  ctx.drawImage(img, (W - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k)
  ctx.restore()
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, C.scrim[0])
  g.addColorStop(0.5, C.scrim[1])
  g.addColorStop(0.86, C.scrim[2])
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
}

/** Background, brand row and sign-off: the same frame on every card, so any one of them reads as WatchTrack. */
function frame(ctx: Ctx, r: YearReview, hero?: string, art?: Artwork) {
  const bg = ctx.createLinearGradient(0, 0, W * 0.4, H)
  bg.addColorStop(0, C.bg[0])
  bg.addColorStop(0.55, C.bg[1])
  bg.addColorStop(1, C.bg[2])
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  backdrop(ctx, hero, art)
  glow(ctx, W * 0.92, 40, 820, C.glow[0])
  glow(ctx, -80, H * 0.62, 760, C.glow[1])
  glow(ctx, W + 40, H - 160, 560, C.glow[2])
  rings(ctx, W - 30, 30, [300, 450, 600], 0.14)

  logo(ctx, PAD, PAD, 60)
  font(ctx, 36, 750)
  text(ctx, 'Watch', PAD + 78, PAD + 43, C.fg)
  text(ctx, 'Track', PAD + 78 + ctx.measureText('Watch').width, PAD + 43, C.accent)

  const chip = (r.inProgress ? `${r.year} so far` : `${r.year} in review`).toUpperCase()
  font(ctx, 22, 700)
  ctx.letterSpacing = '3px'
  const cw = ctx.measureText(chip).width + 52
  rect(ctx, W - PAD - cw, PAD + 4, cw, 52, 26, C.chip[0], C.chip[1])
  text(ctx, chip, W - PAD - cw / 2 + 1.5, PAD + 38, C.chip[2], 'center')
  ctx.letterSpacing = '0px'

  ctx.fillStyle = C.line
  ctx.fillRect(PAD, FOOTER_TOP, INNER, 2)
  font(ctx, 26, 750)
  const hw = ctx.measureText(SITE_HOST).width
  text(ctx, SITE_HOST, W - PAD, FOOTER_TOP + 54, C.accent, 'right')
  font(ctx, 30, 750)
  text(ctx, fit(ctx, 'Your watching story, your way.', INNER - hw - 32), PAD, FOOTER_TOP + 54, C.fg)
  font(ctx, 24, 500)
  text(ctx, fit(ctx, 'Create your own Year in Review with WatchTrack.', INNER), PAD, FOOTER_TOP + 94, C.muted)
}

/** Eyebrow and a one-line title under it. Returns the title's baseline. */
function heading(ctx: Ctx, kicker: string, title: string): number {
  eyebrow(ctx, kicker, PAD, 232, C.accent)
  fitDisplay(ctx, title, 60, 40, INNER)
  ctx.letterSpacing = C.serif ? '0px' : '-1px'
  text(ctx, fit(ctx, title, INNER), PAD - 2, 300, C.fg)
  ctx.letterSpacing = '0px'
  return 300
}

const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString()} ${n === 1 ? word : many}`
const countLabel = (t: TopTitle) => (t.mediaType === 'movie' ? plural(t.count, 'watch', 'watches') : plural(t.count, 'episode'))
const soFar = (r: YearReview) => (r.inProgress ? ' so far' : '')

// ---------- Posters ----------

const size = (img: Art) => ('naturalWidth' in img ? [img.naturalWidth, img.naturalHeight] : [img.width, img.height])

/** A poster cropped to fill the box, or, with no artwork, a lettered tile in the brand colours. */
function poster(ctx: Ctx, t: { titleId: string; title: string }, art: Artwork | undefined, x: number, y: number, w: number, h: number, r: number) {
  const img = art?.get(t.titleId)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.clip()
  const [iw, ih] = img ? size(img) : [0, 0]
  if (img && iw && ih) {
    const k = Math.max(w / iw, h / ih)
    ctx.drawImage(img, x + (w - iw * k) / 2, y + (h - ih * k) / 2, iw * k, ih * k)
  } else {
    const g = ctx.createLinearGradient(x, y, x + w, y + h)
    g.addColorStop(0, '#2f5a48')
    g.addColorStop(0.6, '#2a221b')
    g.addColorStop(1, '#3d2f1f')
    ctx.fillStyle = g
    ctx.fillRect(x, y, w, h)
    glow(ctx, x + w * 0.8, y + h * 0.1, w, 'rgba(233,184,114,0.18)')
    const initial = [...t.title.trim()][0]?.toUpperCase() ?? '?'
    font(ctx, Math.round(w * 0.42), 800)
    // High in the tile: the bottom is kept for the rank and title laid over it.
    text(ctx, initial, x + w / 2, y + h * 0.3 + w * 0.15, 'rgba(243,238,231,0.9)', 'center')
  }
  ctx.restore()
}

/**
 * Lifts a poster off the card with a soft shadow. Daylight also mounts it on a paper mat, like a print; Midnight lets
 * the artwork run to its edge. Returns the box the artwork itself fills.
 */
function mount(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): [number, number, number, number, number] {
  ctx.save()
  ctx.shadowColor = C.shadow
  ctx.shadowBlur = Math.min(60, w * 0.12)
  ctx.shadowOffsetY = Math.min(24, w * 0.05)
  rect(ctx, x, y, w, h, r, C.mat || '#000')
  ctx.restore()
  if (!C.mat) return [x, y, w, h, r]
  const m = w >= 300 ? 14 : 8
  return [x + m, y + m, w - m * 2, h - m * 2, Math.max(6, r - m / 2)]
}

/** A poster on its own, mounted, with nothing laid over it. */
function featured(ctx: Ctx, t: { titleId: string; title: string }, art: Artwork | undefined, x: number, y: number, w: number, h: number, r: number) {
  const [ix, iy, iw, ih, ir] = mount(ctx, x, y, w, h, r)
  poster(ctx, t, art, ix, iy, iw, ih, ir)
  if (C.mat) return
  ctx.beginPath()
  ctx.roundRect(ix, iy, iw, ih, ir)
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'
  ctx.lineWidth = 2
  ctx.stroke()
}

/** A poster with its rank and title over a dark scrim. Only number one says more (its type and how much). */
function rankedPoster(ctx: Ctx, t: TopTitle, rank: number, art: Artwork | undefined, x0: number, y0: number, w0: number, h0: number, big: boolean) {
  const [x, y, w, h, r] = mount(ctx, x0, y0, w0, h0, big ? 28 : 20)
  poster(ctx, t, art, x, y, w, h, r)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.clip()
  const s = ctx.createLinearGradient(0, y + h * (big ? 0.42 : 0.3), 0, y + h)
  s.addColorStop(0, 'rgba(10,8,6,0)')
  s.addColorStop(0.55, 'rgba(10,8,6,0.7)')
  s.addColorStop(1, 'rgba(10,8,6,0.94)')
  ctx.fillStyle = s
  ctx.fillRect(x, y, w, h)
  ctx.restore()
  if (!C.mat) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.strokeStyle = big ? ink(ctx, x, x + w, ON_POSTER.ink, y, y + h) : 'rgba(255,255,255,0.14)'
    ctx.lineWidth = big ? 4 : 2
    ctx.stroke()
  }

  const pad = big ? 32 : 18
  const tw = w - pad * 2
  if (big) {
    font(ctx, 18, 750)
    ctx.letterSpacing = '3px'
    const label = 'MY NUMBER ONE'
    const lw = ctx.measureText(label).width + 36
    rect(ctx, x + 24, y + 24, lw, 42, 21, 'rgba(10,8,6,0.62)', 'rgba(255,255,255,0.22)')
    text(ctx, label, x + 24 + 18 + 1.5, y + 52, ON_POSTER.fg)
    ctx.letterSpacing = '0px'
  }
  let bottom = y + h - pad
  if (big) {
    font(ctx, 20, 750)
    ctx.letterSpacing = '3px'
    text(ctx, fit(ctx, `${MEDIA[t.mediaType]} · ${countLabel(t)}`.toUpperCase(), tw), x + pad, bottom, ON_POSTER.fg2)
    ctx.letterSpacing = '0px'
    bottom -= 46
  }
  font(ctx, big ? 44 : 24, 800)
  const lh = big ? 52 : 29
  const lines = wrap(ctx, t.title, tw, 2)
  lines.forEach((l, i) => text(ctx, l, x + pad, bottom - (lines.length - 1 - i) * lh, ON_POSTER.fg))
  const top = bottom - (lines.length - 1) * lh
  display(ctx, big ? 140 : 64)
  ctx.letterSpacing = big ? '-6px' : '-2px'
  const num = String(rank).padStart(2, '0')
  text(ctx, num, x + pad - (big ? 6 : 2), top - (big ? 58 : 36), ink(ctx, x + pad, x + pad + ctx.measureText(num).width, ON_POSTER.ink))
  ctx.letterSpacing = '0px'
}

/** A small caps line centred across the card. */
function kicker(ctx: Ctx, s: string, y: number) {
  font(ctx, 24, 700)
  ctx.letterSpacing = '5px'
  text(ctx, fit(ctx, s.toUpperCase(), INNER), W / 2 + 2.5, y, C.accent, 'center')
  ctx.letterSpacing = '0px'
}

/** The largest display size from `start` down at which `s` wraps into `lines` lines without being cut. */
function fitLines(ctx: Ctx, s: string, start: number, min: number, max: number, lines: number): number {
  let n = start
  for (; n > min; n -= 4) {
    display(ctx, n)
    if (!wrap(ctx, s, max, lines).some((l) => l.endsWith('…'))) return n
  }
  display(ctx, min)
  return min
}

// ---------- 1. Anime (or series, or movie) of the year ----------

function drawTitle(ctx: Ctx, d: ShareData, art?: Artwork) {
  const r = d.review
  const t = r.top[0]
  kicker(ctx, `My ${t ? MEDIA[t.mediaType].toLowerCase() : 'title'} of the year`, 226)
  if (!t) return
  const ts = fitLines(ctx, t.title, 76, 44, INNER, 2)
  const lines = wrap(ctx, t.title, INNER, 2)
  const lh = Math.round(ts * 1.08)
  const meta = [t.mediaType === 'movie' ? (t.count === 1 ? 'Watched once' : `Watched ${t.count} times`) : countLabel(t), t.completed && 'Completed'].filter(Boolean).join('   ·   ')
  // Poster, title and the one line under it, centred between the kicker and the sign-off.
  const ph = lines.length > 1 ? 560 : 660
  const pw = Math.round((ph * 2) / 3)
  const block = ph + 64 + ts * 0.8 + (lines.length - 1) * lh + 52
  const top = 264 + Math.max(0, (CONTENT_END - 264 - block) / 2)
  const px = (W - pw) / 2
  glow(ctx, W / 2, top + ph * 0.45, ph * 0.9, C.glow[0])
  featured(ctx, t, art, px, top, pw, ph, 28)
  badge(ctx, 'crown', px + pw - 48, top - 26, 76)

  let y = top + ph + 64 + ts * 0.8
  display(ctx, ts)
  ctx.letterSpacing = C.serif ? '0px' : '-1px'
  for (const l of lines) {
    text(ctx, l, W / 2, y, C.fg, 'center')
    y += lh
  }
  ctx.letterSpacing = '0px'
  font(ctx, 28, 600)
  text(ctx, fit(ctx, meta, INNER), W / 2, y - lh + 52, C.fg2, 'center')
}

// ---------- 2. The Top Five ----------

function drawTop(ctx: Ctx, d: ShareData, art?: Artwork) {
  const r = d.review
  const n = topCount(r)
  const word = n === 5 ? 'five' : 'three'
  heading(ctx, `My top ${word} of ${r.year}`, `The ${word} that defined my year${soFar(r)}.`)
  const top = r.top.slice(0, n)
  if (!top.length) return
  const y0 = 350
  const gh = CONTENT_END - y0
  if (n === 5) {
    // Number one tall on the left, two to five in a two-by-two beside it.
    const bw = 500
    rankedPoster(ctx, top[0], 1, art, PAD, y0, bw, gh, true)
    const gx = PAD + bw + 24
    const cw = (W - PAD - gx - 20) / 2
    const ch = (gh - 20) / 2
    top.slice(1).forEach((t, i) => rankedPoster(ctx, t, i + 2, art, gx + (i % 2) * (cw + 20), y0 + Math.floor(i / 2) * (ch + 20), cw, ch, false))
  } else {
    // A podium: bottoms level, number one taller in the middle.
    const cw = (INNER - 48) / 3
    const slots = [
      [PAD + cw + 24, y0],
      [PAD, y0 + 120],
      [PAD + (cw + 24) * 2, y0 + 120],
    ]
    top.forEach((t, i) => rankedPoster(ctx, t, i + 1, art, slots[i][0], slots[i][1], cw, CONTENT_END - slots[i][1], i === 0))
  }
}

// ---------- 3. The Numbers ----------

function drawStats(ctx: Ctx, d: ShareData, art?: Artwork) {
  const r = d.review
  const s = r.stats
  heading(ctx, 'By the numbers', `My ${r.year}${soFar(r)}, in numbers.`)

  // One big number: episodes, unless movies outnumber them.
  const eps = s.episodes >= s.movies
  const lead = eps ? { n: s.episodes, unit: s.episodes === 1 ? 'episode' : 'episodes' } : { n: s.movies, unit: s.movies === 1 ? 'movie' : 'movies' }
  const mix = eps ? [r.animeEpisodes && `${r.animeEpisodes.toLocaleString()} anime`, r.tvEpisodes && `${r.tvEpisodes.toLocaleString()} series`].filter(Boolean).join(' · ') : ''
  const value = lead.n.toLocaleString()
  const vs = fitDisplay(ctx, value, 240, 110, INNER - 320)
  ctx.letterSpacing = '-6px'
  const vw = ctx.measureText(value).width
  const base = 566
  text(ctx, value, PAD - 8, base, ink(ctx, PAD, PAD + vw))
  ctx.letterSpacing = '0px'
  const ux = PAD + vw + 28
  display(ctx, 52)
  text(ctx, fit(ctx, lead.unit, W - PAD - ux), ux, base - Math.round(vs * 0.4), C.fg)
  font(ctx, 26, 500)
  text(ctx, fit(ctx, mix.includes(' · ') ? mix : 'watched', W - PAD - ux), ux, base - 8, C.muted)

  // Up to three supporting numbers, quietly: no panels, just hairlines between them.
  const streak = s.longestStreak && s.longestStreak.days >= 2 ? s.longestStreak.days : 0
  const all: [number, string][] = [
    [r.titles, r.titles === 1 ? 'title' : 'titles'],
    [s.activeDays, s.activeDays === 1 ? 'active day' : 'active days'],
    [streak, 'day streak'],
    [s.completedSeries, 'series completed'],
    eps ? [s.movies, s.movies === 1 ? 'movie' : 'movies'] : [s.episodes, s.episodes === 1 ? 'episode' : 'episodes'],
  ]
  const shown = all.filter(([v]) => v > 0).slice(0, 3)
  const ty = 628
  ctx.fillStyle = C.line
  ctx.fillRect(PAD, ty, INNER, 2)
  const cw = INNER / Math.max(1, shown.length)
  shown.forEach(([v, label], i) => {
    const x = PAD + i * cw
    if (i) {
      ctx.fillStyle = C.line
      ctx.fillRect(x, ty + 32, 2, 110)
    }
    const tx = i ? x + 36 : x
    fitDisplay(ctx, v.toLocaleString(), 76, 40, cw - 56)
    text(ctx, v.toLocaleString(), tx, ty + 108, C.fg)
    font(ctx, 24, 600)
    text(ctx, fit(ctx, label, cw - 56), tx, ty + 146, C.muted)
  })

  // The year's top titles along the bottom: the numbers have faces.
  const strip = r.top.slice(0, 5)
  if (!strip.length) return
  const gap = 16
  const pw = (INNER - gap * 4) / 5
  const ph = pw * 1.5
  const total = strip.length * pw + (strip.length - 1) * gap
  strip.forEach((t, i) => featured(ctx, t, art, PAD + (INNER - total) / 2 + i * (pw + gap), CONTENT_END - ph, pw, ph, 16))
}

// ---------- 5. The Personality ----------

function drawPersonality(ctx: Ctx, d: ShareData) {
  const p = d.personality
  kicker(ctx, 'My watching personality', 226)
  if (!p) return
  const main = p.main

  // Lay it all out first, so the whole block can sit centred between the kicker and the sign-off.
  const es = 196
  const ns = fitLines(ctx, main.name, 112, 60, INNER, 2)
  const name = wrap(ctx, main.name, INNER, 2)
  font(ctx, 36, 600)
  const tag = wrap(ctx, main.tagline, INNER - 80, 2)
  const vs = fitDisplay(ctx, main.stat.value, 96, 56, INNER)
  font(ctx, 26, 600)
  const proof = wrap(ctx, main.stat.label, INNER - 160, 2)
  const height = es + 70 + ns * 0.78 + (name.length - 1) * ns * 1.02 + 66 + (tag.length - 1) * 46 + 92 + vs * 0.5 + proof.length * 34 + (p.also.length ? 74 : 0)
  const ex = (W - es) / 2
  const ey = Math.round(280 + Math.max(0, (CONTENT_END - 280 - height) / 2))

  // The emblem: the trait's icon in a gradient tile, haloed and ringed.
  glow(ctx, W / 2, ey + es / 2, 400, C.glow[0])
  rings(ctx, W / 2, ey + es / 2, [138, 182, 230], 0.34)
  rect(ctx, ex, ey, es, es, 54, ink(ctx, ex, ex + es, C.ink, ey, ey + es), 'rgba(255,255,255,0.3)')
  icon(ctx, PERSONALITY_ICON[main.id], ex + 48, ey + 48, es - 96, '#ffffff', 1.8)

  display(ctx, ns)
  ctx.letterSpacing = C.serif ? '-1px' : '-3px'
  let y = ey + es + 70 + Math.round(ns * 0.78)
  for (const line of name) {
    const lw = ctx.measureText(line).width
    text(ctx, line, W / 2, y, ink(ctx, W / 2 - lw / 2, W / 2 + lw / 2), 'center')
    y += Math.round(ns * 1.02)
  }
  ctx.letterSpacing = '0px'
  y += 66 - Math.round(ns * 1.02)
  font(ctx, 36, 600)
  for (const line of tag) {
    text(ctx, line, W / 2, y, C.fg2, 'center')
    y += 46
  }

  // The number behind it.
  y += 92
  display(ctx, vs)
  const vw = ctx.measureText(main.stat.value).width
  text(ctx, main.stat.value, W / 2, y, ink(ctx, W / 2 - vw / 2, W / 2 + vw / 2), 'center')
  y += Math.round(vs * 0.5)
  font(ctx, 26, 600)
  for (const line of proof) {
    text(ctx, line, W / 2, y, C.muted, 'center')
    y += 34
  }

  // Other traits it also qualified for, as chips, while there's room.
  if (!p.also.length || y + 70 > CONTENT_END) return
  font(ctx, 24, 650)
  const chips = p.also.map((a) => ({ a, label: a.name.replace(/^The /, ''), w: 0 }))
  for (const c of chips) c.w = ctx.measureText(c.label).width + 76
  while (chips.length && chips.reduce((s, c) => s + c.w + 12, -12) > INNER) chips.pop()
  let x = W / 2 - chips.reduce((s, c) => s + c.w + 12, -12) / 2
  const cy = y + 4
  for (const c of chips) {
    rect(ctx, x, cy, c.w, 50, 25, C.chip[0], C.chip[1])
    icon(ctx, PERSONALITY_ICON[c.a.id], x + 18, cy + 13, 24, C.accent)
    font(ctx, 24, 650)
    text(ctx, c.label, x + 52, cy + 34, C.fg)
    x += c.w + 12
  }
}

// ---------- 4. Top genres ----------

/** One genre's posters, fanned: the front one straight, the two behind it smaller and tilted out to either side. */
function fan(ctx: Ctx, ids: string[], r: YearReview, art: Artwork | undefined, cx: number, y: number, w: number, h: number) {
  const name = (id: string) => r.watched.find((t) => t.titleId === id)?.title ?? '?'
  const back = [
    [ids[1], -1],
    [ids[2], 1],
  ] as const
  for (const [id, side] of back) {
    if (!id) continue
    const bw = w * 0.86
    const bh = h * 0.86
    ctx.save()
    ctx.translate(cx + side * w * 0.2, y + h * 0.56)
    ctx.rotate((side * 8 * Math.PI) / 180)
    featured(ctx, { titleId: id, title: name(id) }, art, -bw / 2, -bh / 2, bw, bh, 18)
    ctx.restore()
  }
  featured(ctx, { titleId: ids[0], title: name(ids[0]) }, art, cx - w / 2, y, w, h, 20)
}

function drawGenres(ctx: Ctx, d: ShareData, art?: Artwork) {
  const r = d.review
  heading(ctx, 'My top genres', `What I was into in ${r.year}${soFar(r)}.`)
  const picks = topGenres(r)
  if (!picks.length) return
  const stacks = genreStacks(picks)
  const gap = 40
  const cw = (INNER - gap * 2) / 3
  const pw = Math.round(cw * 0.86)
  const ph = Math.round(pw * 1.5)
  // The stacks, names and counts, centred between the heading and the sign-off.
  const block = ph + 40 + 96 + 44
  const y = Math.round(372 + Math.max(0, (CONTENT_END - 372 - block) / 2))
  const total = picks.length * cw + (picks.length - 1) * gap
  picks.forEach((g, i) => {
    const cx = PAD + (INNER - total) / 2 + i * (cw + gap) + cw / 2
    if (stacks[i][0]) fan(ctx, stacks[i], r, art, cx, y, pw, ph)
    const ny = y + ph + 40 + 60
    fitDisplay(ctx, g.name, 52, 30, cw)
    const nw = ctx.measureText(g.name).width
    text(ctx, fit(ctx, g.name, cw), cx, ny, i === 0 ? ink(ctx, cx - nw / 2, cx + nw / 2) : C.fg, 'center')
    font(ctx, 24, 600)
    text(ctx, g.titles === 1 ? '1 title' : `${g.titles} titles`, cx, ny + 44, C.muted, 'center')
  })
}


// ---------- 6. Biggest binge ----------

function drawBinge(ctx: Ctx, d: ShareData, art?: Artwork) {
  const r = d.review
  const b = r.biggestBinge
  kicker(ctx, 'My biggest binge', 226)
  if (!b) return
  const pw = 420
  const ph = 630
  const py = 300
  glow(ctx, PAD + pw / 2, py + ph / 2, 520, C.glow[0])
  // The day's episodes stacked up behind the poster.
  ctx.save()
  ctx.translate(PAD + pw / 2 + 26, py + ph / 2 + 12)
  ctx.rotate((5 * Math.PI) / 180)
  rect(ctx, -pw / 2, -ph / 2, pw, ph, 28, 'rgba(124,196,164,0.22)', 'rgba(124,196,164,0.4)')
  ctx.restore()
  featured(ctx, b, art, PAD, py, pw, ph, 28)

  const x = PAD + pw + 80
  const cw = W - PAD - x
  const value = String(b.count)
  const vs = fitDisplay(ctx, value, 260, 120, cw)
  ctx.letterSpacing = '-8px'
  const vw = ctx.measureText(value).width
  text(ctx, value, x - 6, py + vs * 0.78, ink(ctx, x, x + vw))
  ctx.letterSpacing = '0px'
  let y = py + vs * 0.78 + 76
  display(ctx, 56)
  text(ctx, 'episodes.', x, y, C.fg)
  y += 68
  text(ctx, 'One day.', x, y, C.fg)
  y += 76
  font(ctx, 34, 800)
  for (const l of wrap(ctx, b.title, cw, 3)) {
    text(ctx, l, x, y, C.fg)
    y += 42
  }
  const [yy, mo, dd] = b.day.split('-').map(Number)
  font(ctx, 26, 600)
  text(ctx, fit(ctx, new Date(yy, mo - 1, dd).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), cw), x, y + 4, C.muted)

  // That day against an average watching day, both from the log.
  const typical = Math.round(r.perActiveDay * 10) / 10
  const rows: [string, number][] = [
    ['That day', b.count],
    ['My average watching day', typical],
  ]
  const by = 1000
  rows.forEach(([label, n], i) => {
    const ry = by + i * 64
    font(ctx, 24, 650)
    text(ctx, label, PAD, ry, C.fg2)
    text(ctx, n.toLocaleString(), W - PAD, ry, C.fg2, 'right')
    rect(ctx, PAD, ry + 14, INNER, 16, 8, C.track)
    const w = Math.max(16, (INNER * n) / Math.max(b.count, typical))
    rect(ctx, PAD, ry + 14, w, 16, 8, i === 0 ? ink(ctx, PAD, PAD + w) : C.line)
  })
}

// ---------- 7. The Watching Race ----------

// Number one draws in the signature gradient; the rest get hues that can't be mistaken for it.
const RACE_COLOURS = ['#7cc4a4', '#86a9e6', '#e38ca0', '#c9a7f0', '#8fd0dc']

function drawRace(ctx: Ctx, d: ShareData, art?: Artwork) {
  const r = d.review
  const race = d.race
  heading(ctx, 'The Watching Race', `How my top ${race?.racers.length ?? 5} got there${soFar(r)}.`)
  if (!race) return
  const n = race.racers.length
  const frames = race.frames
  // A bump chart: one line per title, its rank at the end of each month.
  const top = 410
  const bottom = 970
  const x0 = PAD + 44
  const x1 = W - PAD - 300
  const rowH = (bottom - top) / (n - 1)
  const xs = (f: number) => (frames.length === 1 ? x0 : x0 + (f * (x1 - x0)) / (frames.length - 1))
  const ys = (pos: number) => top + pos * rowH

  font(ctx, 26, 800)
  for (let k = 0; k < n; k++) text(ctx, String(k + 1), PAD, ys(k) + 9, C.muted)
  ctx.fillStyle = C.track
  for (let k = 0; k < n; k++) ctx.fillRect(x0, ys(k) - 1, x1 - x0, 2)

  font(ctx, 20, 650)
  const every = frames.length > 8 ? 2 : 1
  frames.forEach((f, j) => {
    if (j % every && j !== frames.length - 1) return
    text(ctx, MONTHS[f.month].slice(0, 3), xs(j), bottom + 56, C.muted, 'center')
  })

  // Back to front, so number one's line is drawn last, on top.
  for (let i = n - 1; i >= 0; i--) {
    const pts = frames.map((f, j) => (f.counts[i] > 0 ? [xs(j), ys(f.order.indexOf(i))] : null))
    ctx.strokeStyle = i === 0 ? ink(ctx, x0, x1) : RACE_COLOURS[i % RACE_COLOURS.length]
    ctx.globalAlpha = i === 0 ? 1 : 0.85
    ctx.lineWidth = i === 0 ? 12 : 7
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    let pen = false
    for (const p of pts) {
      if (!p) {
        pen = false
        continue
      }
      if (pen) ctx.lineTo(p[0], p[1])
      else ctx.moveTo(p[0], p[1])
      pen = true
    }
    ctx.stroke()
    ctx.globalAlpha = 1
    for (const p of pts) {
      if (!p) continue
      ctx.beginPath()
      ctx.arc(p[0], p[1], i === 0 ? 9 : 6, 0, Math.PI * 2)
      ctx.fillStyle = i === 0 ? C.ink[2] : RACE_COLOURS[i % RACE_COLOURS.length]
      ctx.fill()
    }
  }

  // The finishing order, with faces.
  const fx = x1 + 40
  const tw = W - PAD - fx - 76
  race.racers.forEach((t, k) => {
    const cy = ys(k)
    featured(ctx, t, art, fx, cy - 48, 64, 96, 10)
    font(ctx, 22, 800)
    const lines = wrap(ctx, t.title, tw, 2)
    const ty = cy - (lines.length - 1) * 13 - 4
    lines.forEach((l, li) => text(ctx, l, fx + 80, ty + li * 26, k === 0 ? C.fg : C.fg2))
    font(ctx, 18, 600)
    text(ctx, fit(ctx, countLabel(t), tw), fx + 80, ty + lines.length * 26, k === 0 ? C.accent : C.muted)
  })

  const leader = race.racers[0]
  const caption = race.leadChanges ? `The lead changed hands ${race.leadChanges === 1 ? 'once' : `${race.leadChanges} times`} before ${leader.title} took it.` : `${leader.title} led from the moment it started.`
  font(ctx, 26, 600)
  text(ctx, fit(ctx, caption, INNER), PAD, 1098, C.fg2)
}

// ---------- 8. My year in one card ----------

function drawSummary(ctx: Ctx, d: ShareData, art?: Artwork) {
  const r = d.review
  const s = r.stats
  const t = r.top[0]
  eyebrow(ctx, r.inProgress ? 'My year so far, in one card' : 'My year in one card', PAD, 232, C.accent)
  display(ctx, 190)
  ctx.letterSpacing = '-8px'
  const yw = ctx.measureText(String(r.year)).width
  text(ctx, String(r.year), PAD - 8, 400, ink(ctx, PAD, PAD + yw))
  ctx.letterSpacing = '0px'

  const py = 450
  const pw = 330
  const ph = 495
  if (t) featured(ctx, t, art, PAD, py, pw, ph, 24)
  const x = t ? PAD + pw + 44 : PAD
  const cw = W - PAD - x
  let y = py + 30
  if (t) {
    eyebrow(ctx, `My ${MEDIA[t.mediaType].toLowerCase()} of the year`, x, y, C.cyan, cw, 22)
    const ts = fitLines(ctx, t.title, 56, 34, cw, 3)
    const lines = wrap(ctx, t.title, cw, 3)
    y += 22 + ts
    for (const l of lines) {
      text(ctx, l, x, y, C.fg)
      y += Math.round(ts * 1.08)
    }
    font(ctx, 26, 600)
    text(ctx, fit(ctx, countLabel(t), cw), x, y + 4, C.muted)
    y += 80
  }
  if (d.personality) {
    eyebrow(ctx, 'Watching personality', x, y, C.cyan, cw, 22)
    const ns = fitLines(ctx, d.personality.main.name, 48, 30, cw, 2)
    let ny = y + 18 + ns
    for (const l of wrap(ctx, d.personality.main.name, cw, 2)) {
      const lw = ctx.measureText(l).width
      text(ctx, l, x, ny, ink(ctx, x, x + lw))
      ny += Math.round(ns * 1.06)
    }
  }

  const facts: [number, string][] = (
    [
      [s.episodes, s.episodes === 1 ? 'episode' : 'episodes'],
      [s.movies, s.movies === 1 ? 'movie' : 'movies'],
      [r.titles, r.titles === 1 ? 'title' : 'titles'],
      [s.completedSeries, 'completed'],
    ] as [number, string][]
  ).filter(([v]) => v > 0)
  const ty = 985
  ctx.fillStyle = C.line
  ctx.fillRect(PAD, ty, INNER, 2)
  const colW = INNER / Math.max(1, facts.length)
  facts.forEach(([v, label], i) => {
    const fx = PAD + i * colW + (i ? 28 : 0)
    if (i) {
      ctx.fillStyle = C.line
      ctx.fillRect(PAD + i * colW, ty + 24, 2, 90)
    }
    fitDisplay(ctx, v.toLocaleString(), 64, 36, colW - 40)
    text(ctx, v.toLocaleString(), fx, ty + 82, C.fg)
    font(ctx, 22, 600)
    text(ctx, fit(ctx, label, colW - 40), fx, ty + 116, C.muted)
  })
}

const DRAW: Record<ShareVariant, (ctx: Ctx, d: ShareData, art?: Artwork) => void> = {
  title: drawTitle,
  top: drawTop,
  race: drawRace,
  binge: drawBinge,
  stats: drawStats,
  genres: drawGenres,
  personality: drawPersonality,
  summary: drawSummary,
}
/** Whose poster washes the background, for the cards that are about one title. */
const BACKDROP: Record<ShareVariant, (d: ShareData) => string | undefined> = {
  title: (d) => d.review.top[0]?.titleId,
  top: (d) => d.review.top[0]?.titleId,
  genres: (d) => genreStacks(topGenres(d.review))[0]?.[0],
  race: () => undefined,
  binge: (d) => d.review.biggestBinge?.titleId,
  stats: () => undefined,
  personality: () => undefined,
  summary: (d) => d.review.top[0]?.titleId,
}

export function drawReview(d: ShareData, variant: ShareVariant, art?: Artwork, theme: ShareTheme = 'midnight'): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error("This browser can't make images.")
  C = PALETTES[theme]
  ctx.textBaseline = 'alphabetic'
  frame(ctx, d.review, BACKDROP[variant](d), art)
  DRAW[variant](ctx, d, art)
  return canvas
}

const SLUG: Record<ShareVariant, string> = { title: 'title-of-the-year', top: 'top-five', race: 'watching-race', binge: 'biggest-binge', stats: 'numbers', personality: 'personality', genres: 'genres', summary: 'year-summary' }
export const fileName = (r: YearReview, variant: ShareVariant, theme: ShareTheme = 'midnight') => `watchtrack-${r.year}-${SLUG[variant]}${theme === 'daylight' ? '-light' : ''}.png`

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't make the image."))), 'image/png'))

/**
 * The finished PNG. The preview shows this exact blob and sharing sends it, so what you see is what you post. Waits for
 * fonts first; if a poster somehow tainted the canvas, it's drawn again without artwork rather than failing.
 */
export async function renderReview(d: ShareData, variant: ShareVariant, art?: Artwork, theme: ShareTheme = 'midnight'): Promise<Blob> {
  // A canvas never triggers a font download itself: ask for Figtree explicitly, then wait for anything still loading.
  if (document.fonts) {
    await Promise.all(['500 40px Figtree', '700 40px Figtree', '600 40px Fraunces'].map((f) => document.fonts.load(f).catch(() => [])))
    await document.fonts.ready
  }
  try {
    return await toBlob(drawReview(d, variant, art, theme))
  } catch (err) {
    if (art?.size && (err as Error).name === 'SecurityError') return toBlob(drawReview(d, variant, undefined, theme))
    throw err
  }
}

// ---------- Artwork ----------

const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])

async function loadPoster(t: Title): Promise<Art | null> {
  if (t.poster?.kind === 'local') {
    const stored = await getImage(t.poster.imageId).catch(() => undefined)
    if (stored) return createImageBitmap(stored.blob)
  }
  // A remote poster only when online, and only if its host allows canvas use (otherwise it fails here, not later).
  const url = publicPosterUrl(t.poster)
  if (!url || !navigator.onLine) return null
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.decoding = 'async'
  img.src = url
  await img.decode()
  return img
}

/** Posters for the given titles. Missing or failing ones are left out, and their cards use lettered tiles. */
export async function loadArtwork(titles: (Title | undefined)[], timeoutMs = 5000): Promise<Artwork> {
  const out: Artwork = new Map()
  await Promise.all(
    titles.map(async (t) => {
      if (!t?.poster) return
      const img = await withTimeout(loadPoster(t), timeoutMs).catch(() => null)
      if (img) out.set(t.id, img)
    }),
  )
  return out
}

// ---------- Getting it off the device ----------

/** Whether this browser can hand an image to the system share sheet. */
export function canShareFiles(): boolean {
  try {
    return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'x.png', { type: 'image/png' })] })
  } catch {
    return false
  }
}

/** Whether the image can go on the clipboard (the fallback where there's no share sheet: paste into a chat or post). */
export const canCopyImage = () => typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function'

export const copyImage = (blob: Blob) => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])

/** Opens the share sheet with the card. 'cancelled' when the user closes it. */
export async function shareImage(blob: Blob, name: string, year: number): Promise<'shared' | 'cancelled'> {
  const file = new File([blob], name, { type: 'image/png' })
  try {
    await navigator.share({ files: [file], title: `My ${year} in WatchTrack` })
    return 'shared'
  } catch (err) {
    if ((err as Error).name === 'AbortError') return 'cancelled'
    throw err
  }
}

export function downloadImage(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
