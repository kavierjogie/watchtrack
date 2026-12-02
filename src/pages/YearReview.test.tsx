// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearAll, saveTitle } from '../lib/db'
import { createTitle } from '../lib/titles'
import type { HistoryEntry, Title } from '../lib/types'
import { LibraryProvider } from '../state/library'
import { YearReviewPage } from './YearReview'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
const fetchMock = vi.fn(() => Promise.reject(new Error('no network in this test')))
const getContext = HTMLCanvasElement.prototype.getContext
beforeEach(async () => {
  await clearAll()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
  // jsdom has no canvas: the share preview then simply doesn't draw.
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof getContext
  // jsdom has neither a top layer nor matchMedia.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  window.matchMedia ??= (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList
})
afterEach(() => {
  act(() => root?.unmount())
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  HTMLCanvasElement.prototype.getContext = getContext
})

const settle = () => act(() => new Promise((r) => setTimeout(r, 60)))

async function open(url = '/review') {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => {
    root!.render(
      <MemoryRouter initialEntries={[url]}>
        <LibraryProvider>
          <Routes>
            <Route path="review" element={<YearReviewPage />} />
          </Routes>
        </LibraryProvider>
      </MemoryRouter>,
    )
  })
  await settle()
  return document.body
}

let n = 0
const entry = (t: Title, at: Date, kind: HistoryEntry['kind'] = 'episode'): HistoryEntry => ({ id: `p${n++}`, titleId: t.id, at: at.toISOString(), kind, season: null, episode: n, label: null, before: null })

async function seed() {
  const frieren = createTitle({ title: 'Frieren', mediaType: 'anime', status: 'watching' })
  const dune = createTitle({ title: 'Dune', mediaType: 'movie', status: 'completed' })
  await saveTitle(frieren)
  await saveTitle(dune)
  // 2025 from 1 January (a whole year logged), then 2026.
  const dates = [new Date(2025, 0, 1, 20), new Date(2025, 5, 1, 20), new Date(2026, 2, 1, 20), new Date(2026, 2, 2, 20), new Date(2026, 2, 3, 20)]
  for (const d of dates) await saveTitle(frieren, entry(frieren, d))
  await saveTitle(dune, entry(dune, new Date(2026, 3, 4, 20), 'movie'))
  await saveTitle(frieren, entry(frieren, new Date(2026, 3, 5, 20), 'correction'))
}

const text = () => document.body.textContent ?? ''
const yearButtons = () => [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Choose a year"] button')]

describe('Year in review page', () => {
  it('tells the year in posters, from local history, without touching the network', async () => {
    await seed()
    await open()
    expect(document.querySelector('h1')?.textContent).toMatch(/2026/)
    // Frieren leads 2026: title of the year, then the ranked Top Two.
    expect(document.querySelector('#yr-award-h')?.textContent).toBe('Frieren')
    expect(text()).toContain('Your anime of the year')
    expect(text()).toContain('You came back to it on 3 different days')
    expect(document.querySelector('#yr-top-h')?.textContent).toBe('The Top Two')
    expect(text()).toContain('A year in posters')
    expect(text()).toContain('Opened the year')
    expect(document.querySelector('#review-finale')?.textContent).toContain('That was your 2026')
    // The analytics-dashboard chapters are gone.
    for (const gone of ['Month by month', 'Your records', '2026 against 2025', 'Your year, in a few lines']) expect(text()).not.toContain(gone)
    // Corrections aren't counted, and the page says so.
    expect(text()).toContain("Your 1 manual progress change this year isn't counted as watches.")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('switches years without inventing anything', async () => {
    await seed()
    await open()
    expect(yearButtons().map((b) => b.textContent)).toEqual(['2026', '2025'])
    await act(async () => yearButtons()[1].click())
    await settle()
    expect(document.querySelector('h1')?.textContent).toContain('2025')
    // One title is no ranking, and two watches make no binge or personality.
    expect(document.querySelector('#yr-top')).toBeNull()
    expect(document.querySelector('#yr-binge')).toBeNull()
    expect(document.querySelector('#yr-personality')).toBeNull()
    // Logged months that had nothing are quiet, not hidden.
    expect(text()).toContain('A quiet month')
  })

  it('makes no network request when the share panel opens either', async () => {
    await seed()
    await open()
    const make = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Share your year'))!
    expect(document.querySelector('#yr-top button')).toBeNull() // Top Two: too few for a Top Five card
    await act(async () => make.click())
    // The image code is a lazy chunk: give it a moment to load and (in jsdom) fail to draw.
    for (let i = 0; i < 20 && !text().includes("Couldn't draw this card"); i++) await settle()
    expect([...document.querySelectorAll('[aria-label="Card design"] [role=tab]:not(:disabled) span span:first-child')].map((b) => b.textContent)).toContain('The Numbers')
    // jsdom can't draw: the studio says so and offers a retry instead of hanging on a spinner.
    expect(text()).toContain("Couldn't draw this card")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('explains itself when nothing has been logged yet', async () => {
    await open()
    expect(text()).toContain('Nothing logged yet')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Year in review story', () => {
  const current = () => document.querySelector('[aria-label="Chapters"] [aria-current=step]')?.getAttribute('aria-label')
  const chapters = () => [...document.querySelectorAll('[aria-label="Chapters"] button')].map((b) => b.getAttribute('aria-label')!.replace('Go to ', ''))
  const key = async (k: string) => {
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })))
    await settle()
  }
  const pointer = async (x: number, endX = x, target: Element = document.querySelector('.story .review-stage')!) => {
    await act(async () => {
      target.dispatchEvent(new MouseEvent('pointerdown', { clientX: x, clientY: 300, bubbles: true }))
      target.dispatchEvent(new MouseEvent('pointerup', { clientX: endX, clientY: 300, bubbles: true }))
    })
    await settle()
  }

  async function seedRace() {
    const [a, b, c] = ['Black Clover', 'One Piece', 'Frieren'].map((title) => createTitle({ title, mediaType: 'anime', status: 'watching' }))
    for (const t of [a, b, c]) await saveTitle(t)
    // January: One Piece leads. March: Black Clover binges past it.
    await saveTitle(b, entry(b, new Date(2026, 0, 3, 20)))
    await saveTitle(b, entry(b, new Date(2026, 0, 4, 20)))
    await saveTitle(c, entry(c, new Date(2026, 0, 5, 20)))
    for (let i = 0; i < 5; i++) await saveTitle(a, entry(a, new Date(2026, 2, 7, 18, i * 30)))
  }

  it('opens as a story the user moves through, and can always leave for the full report', async () => {
    await seedRace()
    await open()
    expect(document.querySelector('dialog.story')).not.toBeNull()
    expect(chapters()).toEqual(['Intro', 'The numbers', 'Anime of the year', 'Top Five', 'The Watching Race', 'Biggest binge', 'Timeline', 'Awards', 'Your year'])
    expect(current()).toBe('Go to Intro')
    // Keyboard: right and left arrows, End and Home.
    await key('ArrowRight')
    expect(current()).toBe('Go to The numbers')
    expect(text()).toContain('8')
    await key('ArrowLeft')
    expect(current()).toBe('Go to Intro')
    await key('End')
    expect(current()).toBe('Go to Your year')
    expect(text()).toContain('Your 2026 in one card.')
    await key('Home')
    // Taps: the right side goes forward, the left back; a swipe left goes forward too.
    await pointer(900)
    expect(current()).toBe('Go to The numbers')
    await pointer(100)
    expect(current()).toBe('Go to Intro')
    await pointer(600, 400)
    expect(current()).toBe('Go to The numbers')
    // A tap on a control does its own job, never also turning the page.
    await pointer(900, 900, document.querySelector('[aria-label="Previous chapter"]')!)
    expect(current()).toBe('Go to The numbers')
    // Any chapter is one tap away.
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Go to Timeline"]')!.click())
    await settle()
    expect(text()).toContain('was your busiest month')
    // Months before logging began are "not tracked", never zero; months after today are "to come".
    expect(text()).toContain(new Date().getMonth() < 11 ? 'To come' : 'Quiet')
    // Closing leaves the full report.
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Close story and see the full report"]')!.click())
    await settle()
    expect(document.querySelector('dialog.story')).toBeNull()
    expect(document.querySelector('#yr-award-h')?.textContent).toBe('Black Clover')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('builds up to the title of the year, and a tap reveals it instead of skipping it', async () => {
    await seedRace()
    await open()
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Go to Anime of the year"]')!.click())
    await settle()
    expect(text()).toContain('Your anime of the year is…')
    expect(document.querySelector('.story h2[aria-label="Black Clover"]')).toBeNull()
    await key('ArrowRight')
    expect(current()).toBe('Go to Anime of the year')
    expect(document.querySelector('.story h2[aria-label="Black Clover"]')).not.toBeNull()
    expect(text()).toContain('All of it in a single day')
    await key('ArrowRight')
    expect(current()).toBe('Go to Top Five')
  })

  it('races the real monthly standings', async () => {
    await seedRace()
    await open()
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Go to The Watching Race"]')!.click())
    await settle()
    const range = document.querySelector<HTMLInputElement>('.story input[type=range]')!
    // January to December (the year is over by the time the test's clock says so, or up to today if not).
    expect(Number(range.max)).toBeGreaterThanOrEqual(2)
    expect(text()).toContain('How your top 3 got there')
  })

  it('goes straight to the full report with ?view=report', async () => {
    await seed()
    await open('/review?view=report')
    expect(document.querySelector('dialog.story')).toBeNull()
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Play your year'))!.click())
    await settle()
    expect(document.querySelector('dialog.story')).not.toBeNull()
  })
})
