// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { clearAll, saveTitle } from '../lib/db'
import { createTitle } from '../lib/titles'
import type { HistoryEntry, Title } from '../lib/types'
import { LibraryProvider } from '../state/library'
import { YearReviewPage } from './YearReview'

// Reduce Motion on. framer-motion reads the media query once per page, so it's set here, for this whole file.
vi.mock('framer-motion', async (original) => ({ ...(await original<typeof import('framer-motion')>()), useReducedMotion: () => true }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
window.matchMedia ??= (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList

let root: ReturnType<typeof createRoot> | null = null
afterEach(async () => {
  act(() => root?.unmount())
  document.body.innerHTML = ''
  await clearAll()
})
const settle = () => act(() => new Promise((r) => setTimeout(r, 60)))
let n = 0
const entry = (t: Title, at: Date): HistoryEntry => ({ id: `r${n++}`, titleId: t.id, at: at.toISOString(), kind: 'episode', season: null, episode: n, label: null, before: null })
const go = async (label: string) => {
  await act(async () => document.querySelector<HTMLButtonElement>(`[aria-label="Go to ${label}"]`)!.click())
  await settle()
}

it('with Reduce Motion, shows the title of the year and the race result at once, with nothing counting up', async () => {
  const [a, b, c] = ['Black Clover', 'One Piece', 'Frieren'].map((title) => createTitle({ title, mediaType: 'anime', status: 'watching' }))
  for (const t of [a, b, c]) await saveTitle(t)
  await saveTitle(b, entry(b, new Date(2026, 0, 3, 20)))
  await saveTitle(c, entry(c, new Date(2026, 0, 5, 20)))
  for (let i = 0; i < 5; i++) await saveTitle(a, entry(a, new Date(2026, 2, 7, 18, i * 30)))
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () =>
    root!.render(
      <MemoryRouter initialEntries={['/review']}>
        <LibraryProvider>
          <Routes>
            <Route path="review" element={<YearReviewPage />} />
          </Routes>
        </LibraryProvider>
      </MemoryRouter>,
    ),
  )
  await settle()
  await go('The numbers')
  // Final numbers straight away, not a count from zero.
  expect(document.querySelector('.story .review-ink [aria-hidden]')?.textContent).toBe('7')
  await go('Anime of the year')
  expect(document.querySelector('.story h2[aria-label="Black Clover"]')).not.toBeNull()
  await go('The Watching Race')
  const range = document.querySelector<HTMLInputElement>('.story input[type=range]')!
  expect(range.value).toBe(range.max)
  expect(document.body.textContent).toContain('Replay the race')
})
