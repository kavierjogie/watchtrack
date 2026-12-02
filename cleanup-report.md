# Codebase cleanup report: audit

Mode: **audit** (nothing in the code was changed). Branch `main` @ `0510e7f`, working tree clean before the audit.
Stack: Vite 8 + React 19 + TS 7 (strict) PWA, Vercel serverless functions in `api/`, Vitest, Oxlint. CI runs `npm run check`.

## Baseline

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` (oxlint src) | 0 errors, **12 warnings** |
| Types | `npm run typecheck` (tsc -b) | pass, 0 errors |
| Tests | `vitest run` | **33 files, 496 passed**, 0 failed, 0 skipped |
| Build | `vite build` | pass, no warnings (app + service worker) |

All test files are wired into `vitest run` (it picks up every `*.test.*`, including `api/` and `src/theme-studio/`).

Tools: knip / ts-prune / depcheck aren't installed, and I didn't add them. I scanned every export in `src/` and `api/` for references in other files, checked file-level imports (every source file is imported by something), then checked each lead by hand with `git log -S`.

---

## 1. Safe to remove

### 1.1 `reviewHighlights()` and its `Highlight` / `HighlightId` types: dead since the latest commit
- **Where:** `src/lib/reviewStory.ts:211-298` (~88 lines, including `MILESTONE_STEPS` at :230, which only this function uses).
- **What:** builds the achievements list for the "Highlight Reel" share card.
- **Why unnecessary:** `0510e7f` ("add top genres feature") removed the Highlight Reel card, the `highlights` field on `ShareData`, `drawHighlight` and the function's call in `YearReview.tsx`, plus its tests. Nothing calls it now.
- **Evidence:** `git grep reviewHighlights` finds only the definition. No test imports it. `git show 0510e7f` shows the call sites removed (`-import { reviewHighlights … }`, `-highlights: reviewHighlights(review)`).
- **Action:** delete the section. Keep `standoutMonth`, `pct`, `plural`, `formatDay` and `MONTHS`, because other code still uses them.
- **Risk:** Low (tsc and tests confirm). It's from today's commit, so if you plan to bring the card back, say so and I'll leave it.

### 1.2 `YearReview.completedByMonth`: only fed `reviewHighlights`
- **Where:** `src/lib/review.ts:318` (field), `:469` and `:475` (array build), `:539` (return).
- **Why unnecessary:** its only reader was `reviewStory.ts:267-269`, inside 1.1. No test asserts it.
- **Action:** drop the field and the two lines that fill it. Keep the loop, because it also builds `finished` (used by `completedTitles`).
- **Risk:** Low, but only together with 1.1.

---

## 2. Potentially redundant (needs your decision)

### 2.1 Year-review stats that are computed but never shown
`review.ts` computes these on `YearReview`, but no UI, story or share-image code reads them. Only `review.test.ts` asserts them:

| Field | Last UI use |
|---|---|
| `byWeekday` (exposed copy) | removed with WeekdayChart in `7070cf0`. Still needed *internally* for `favouriteWeekday` / `weekendShare`, so only the returned field goes. |
| `biggestWeek` | never used outside `review.ts` (`git log -S` finds nothing) |
| `perActiveDay`, `perMonth` | removed from the UI in `a449925` |

- **Action if you want them gone:** remove the fields, their computation (`biggestWeek` is ~15 lines at :408-425) and their test assertions.
- **Risk:** Low technically. It's a product call: the year review was reworked today, so you may want them back.

### 2.2 `.claude/launch.json`: 4 configs point to local, gitignored brag-output folders
- `brag-demo`, `brag-reel`, `brag-walkthrough` and `brag-pro-demo` use `brag-output-*/…/vite.demo.config.mts`. Those folders are gitignored, so the configs break on any other checkout. Locally the folders take up **~3.4 GB**.
- **Action:** your call. Drop the configs (and delete old output folders) if the videos are done.

### 2.3 `src/theme-studio/refs/*.jpg`: 16 screenshots of other products (~1.1 MB, tracked)
- The studio is a dev tool, and it's **in use**: `index.css` cites `themes.ts` as its colour source, and `themes.test.ts` runs in the suite. The screenshots show third-party brands (Letterboxd, Crunchyroll, MUBI…).
- **Action:** keep them if the repo is private. If it's public, consider untracking them.

---

## 3. Worth refactoring (optional, low value)

- **Lint warnings (12):**
  - 9 × `only-export-components` (non-component exports next to components: `Modal.tsx`, `ProgressEditor.tsx` ×2, `Settings.tsx`, `cards.tsx`, `filters.tsx`, `Poster.tsx`, `InAppBrowserBanner.tsx`, `library.tsx`). These only affect HMR in dev. Fixing them means moving helpers into new files, which isn't worth the churn unless HMR bothers you.
  - 2 × `set-state-in-effect` (`state/library.tsx:54`, `TitleForm.tsx:442`).
  - 1 × `purity` (`TitleDetails.tsx:94`, `new Date()` inside an event handler; likely a false positive).
- **Test speed:** Vitest notes that `isolate: false` would save ~10 s. That's a behaviour change for test isolation (globals, fake IndexedDB), so it's not a cleanup item.

## 4. Keep as-is (looks unused, isn't)

| Item | Why it stays |
|---|---|
| Exports used only in their own file or in tests (`getTitle`, `resolveImport`, `BACKUP_*`, `inferMetadata`, `mergeEpisodeInfo`, `isDue`, many `type`s…) | They're the test surface or part of public module types. Removing `export` saves nothing and breaks tests. |
| `updateBadge` (`alerts.ts:193`), exported but only called internally | Also runs in the service worker through `recordAlerts → publish`, so the comment is accurate. |
| `workbox-*` as devDependencies | Imported by `src/sw.ts`, which vite-plugin-pwa bundles at build time. |
| `@types/node` | `tsconfig.node.json` covers `api/` (`process.env`, `node:crypto`) and `vite.config.ts`. |
| `fake-indexeddb`, `jsdom` | Used by 9 and 8 test files. |
| `theme-studio.html` + `src/theme-studio/` | Dev-only page, deliberately left out of the build inputs. |
| The localStorage read pattern (`try { JSON.parse(localStorage…) } catch`) in 5 files | Each one validates a different shape. A shared helper would only take away the try/catch. |
| `src/lib/storage.test.ts` (there's no `storage.ts`) | Tests persistence across `db.ts` and `backup.ts`. The name describes the concern. |

## 5. Potential bugs / tech debt (report only)

- None found that needs action. The `set-state-in-effect` warnings above are the closest. `library.tsx:54` is the standard load-on-mount effect and is fine.
- `dist/` exists locally but is gitignored. Fine.

---

**Next step:** say the word and I'll apply 1.1 + 1.2 (≈100 lines, `reviewStory.ts` and `review.ts`), then re-run lint, typecheck, tests and build against the baseline above. 2.1 needs your yes/no. Nothing has been committed.

---

## Cleanup applied (1.1 + 1.2)

**Changed:**
- `src/lib/reviewStory.ts`: removed the Highlight reel section (`reviewHighlights`, `Highlight`, `HighlightId`, `MILESTONE_STEPS`): -89 lines.
- `src/lib/review.ts`: removed `completedByMonth` (field, array, increment, return entry) and made the loop's comment accurate: +1 / -6 lines.
- Net: 2 files, **+1 / -95**. No files deleted, no packages changed.

| Check | Before | After |
|---|---|---|
| Lint | 0 errors, 12 warnings | 0 errors, 12 warnings |
| Typecheck | pass | pass |
| Tests | 33 files, 496 passed | 33 files, 496 passed |
| Build | pass, no warnings | pass, no warnings |

**Runtime check:** I didn't run one in the browser. Only code that nothing called was removed. tsc proves nothing referenced it, and `YearReview.test.tsx` (which renders the page) still passes.

**Line endings:** `reviewStory.ts` keeps its CRLF working-copy line endings. They were briefly lost during the edit and then restored.

**Not done:** item 2.1 (the year-review numbers nothing displays) and items 2.2 and 2.3 still need your decision. Nothing committed.
