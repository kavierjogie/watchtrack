// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearAll, saveTitle } from '../lib/db'
import { createTitle } from '../lib/titles'
import type { HistoryEntry, Title } from '../lib/types'
import { LibraryProvider } from '../state/library'
import { ReviewFeature } from './ReviewFeature'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
beforeEach(async () => {
  await clearAll()
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no network in this test'))))
})
afterEach(() => {
  act(() => root?.unmount())
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

async function open() {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => {
    root!.render(
      <MemoryRouter>
        <LibraryProvider>
          <ReviewFeature />
        </LibraryProvider>
      </MemoryRouter>,
    )
  })
  // The card loads the review code on demand: wait for the skeleton to go.
  for (let i = 0; i < 100 && document.querySelector('.skeleton'); i++) await act(() => new Promise((r) => setTimeout(r, 20)))
}

let n = 0
const entry = (t: Title, at: Date, kind: HistoryEntry['kind'] = 'episode'): HistoryEntry => ({ id: `f${n++}`, titleId: t.id, at: at.toISOString(), kind, season: null, episode: n, label: null, before: null })
const reviewLink = () => document.querySelector<HTMLAnchorElement>('a[href="/review"]:not([tabindex])')
const text = () => document.body.textContent ?? ''

describe('Year in review card on Home', () => {
  it('features the latest year with its own numbers and links to the review', async () => {
    const frieren = createTitle({ title: 'Frieren', mediaType: 'anime', status: 'watching' })
    const dune = createTitle({ title: 'Dune', mediaType: 'movie', status: 'completed' })
    await saveTitle(frieren)
    await saveTitle(dune)
    for (let d = 1; d <= 12; d++) await saveTitle(frieren, entry(frieren, new Date(2025, 2, d, 20)))
    await saveTitle(dune, entry(dune, new Date(2025, 3, 4, 20), 'movie'))
    await open()
    expect(text()).toContain('Your year in watching, wrapped up.')
    expect(text()).toMatch(/Year in review · 2025/)
    expect(reviewLink()?.textContent).toContain('Explore your review')
    // 2 titles, 12 episodes, 1 movie.
    const figures = [...document.querySelectorAll('dl > div')].map((d) => d.textContent)
    expect(figures).toEqual(expect.arrayContaining(['titles2', 'episodes12', 'movie1']))
  })

  it('says a thin year is still taking shape', async () => {
    const frieren = createTitle({ title: 'Frieren', mediaType: 'anime', status: 'watching' })
    await saveTitle(frieren)
    await saveTitle(frieren, entry(frieren, new Date(2025, 2, 1, 20)))
    await open()
    expect(text()).toContain('taking shape')
    expect(reviewLink()?.textContent).toContain('See it so far')
    // Under an hour isn't shown as "0 hours".
    expect(text()).not.toContain('hours')
  })

  it("doesn't point at an empty review before anything is watched", async () => {
    await saveTitle(createTitle({ title: 'Frieren', mediaType: 'anime', status: 'plan' }))
    await open()
    expect(text()).toContain('starts with your first watch')
    expect(document.querySelector('a[href="/review"]')).toBeNull()
  })
})
