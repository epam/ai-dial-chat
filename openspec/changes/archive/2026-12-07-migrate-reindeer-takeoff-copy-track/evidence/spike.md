# Spike record (tasks 2.1–2.5)

## 2.1 Real start-page geometry (2026-12-07)

**How it was measured.** A throwaway probe, not committed, rendered `libs/celebrations/src/stories/ConversationInputHostPage.tsx` in the dev Storybook. That page is the production `ConversationInput` with its greeting "Good evening!", the placeholder "Type a message", three starters below the composer, and the anchors `CONVERSATION_INPUT_ANCHORS`. The probe then called the released modules on that page:

- `getReindeerTargets`: the compiled scene;
- `resolveComposerAnchor`, `findTextRun`, `measureCopyTrackHost` and `chooseCopyTrackSection`: the copy-track `rim` stage.

`chooseCopyTrackSection` was given the sections `rim-word` and `rim` in that order and placeholder span references: far 120–300, overhang 40, entry 260 native px. Each cell ran at scales from 1.05 down to 0.40 in steps of 0.05.

- **Runs:** Chromium (Playwright), Chat `ab9290279` with no change to `libs/`.
- **Cells:** 1024×768, 1280×800, 1440×900, 1920×1080 desktop and 360×740, 390×844 mobile, each LTR/RTL × {placeholder, draft "Plan the New Year party"}.
- **Raw output:** `tmp/reindeer-spike/start-page.json` (git-ignored), sha256 `76a3ce1af7e015e91708eccb54b9012b3f81f618e91180de75dd09150386d205`.

### What the page looks like

- The greeting `H1` is 184 × 40 px and centred. Its bottom sits **36 px above the composer top in every cell**.
- The `rim` band reaches `castHeight·s = 150·s` above the floor (`COPY_TRACK_STAGE_RULES`). So it overlaps the greeting vertically at every scale above 0.24.
- A `rim` section therefore qualifies only where the band's horizontal extent, from the entry edge to `far + overhang`, ends before the greeting ("Band blocked by host text").

In every cell the compiled scene plays: `isStatic = false`, at scale 1.05 on desktop, 0.7 at 390 px and 0.656 at 360 px. It catches the word ("Type" 35 px, "Plan" 31 px, 18 px high). It ignores the greeting: its cast stands near the rim's far end (`origin` x 772 at 1280 px LTR) and draws over the greeting's lower part.

### Room on the rim before the greeting

`rim-word` puts the stance `14·s` before the word's near edge. The column gives the distance from the word's near edge to the greeting, which is the most the cast envelope of the `rim-word` section can reach.

| Cell | Composer | Greeting | Word | Room for `rim-word` | Room for `rim` (stance at composer edge + 40·s, s = 0.7) |
| --- | --- | --- | --- | ---: | ---: |
| 1024–1920 LTR, placeholder or draft | e.g. 290–990 at 1280 | 548–732 | inline-start | **241 px** | 230 px |
| 1024–1920 RTL, placeholder | | | "Type" mid-right | **159 px** | 230 px |
| 1024–1920 RTL, draft (LTR text) | | | "Plan" mid-right | **99 px** | 230 px |
| 390 LTR | 32–358 | 103–287 | 49–84 | **54 px** | 43 px |
| 360 LTR | 32–328 | 88–272 | 49–84 | **39 px** | 28 px |
| 390 / 360 RTL | | | "Type" / "Plan" under the greeting | **−28 to −103 px** | 43 / 28 px |

With the placeholder references, `chooseCopyTrackSection` picked:

- **Desktop LTR:** `rim-word` at every scale, at a shortened span.
- **Desktop RTL, placeholder:** `rim-word`.
- **Desktop RTL, draft:** `rim-word` only at s ≤ 0.65, and `rim` above that.
- **Mobile:** **nothing, at any scale from 0.40 to 1.05.**

### What this means for D4 row 2

- **The compiled formation does not fit.** On the ground, the sleigh, the calf and the adult stand at −110, 0 and +110 native from the stance (`reindeer-composition.ts`), plus their bodies. That is roughly 340 native px, an estimate from those tracks rather than a measured silhouette, or about 360 px at the compiled desktop scale.
- **The band must contain the art.** The band is the adapter's test that host text stays clear. Authoring a band narrower than the drawn cast, so that the check passes while the art covers the greeting, would defeat that rule. So the cast envelope has to fit in the room above.
- **Desktop LTR:** 241 px fits a formation of about 340 native px at s ≈ 0.7. That is smaller than the compiled 1.05, so delta V6 grows.
- **Desktop RTL with a draft in LTR script:** 99 px means s ≈ 0.29, below the compiled scene's own minimum of 0.45. So `rim` with the ice catch plays instead of the word (a new delta).
- **Mobile (360/390):** 28–54 px. **No section can qualify under `interaction-copy-track-v1` on the phone start page**, which is where the phrase is used. The external scene would show its poster where the compiled scene plays today.

**Result: D4 row 2 fails on mobile, and passes on desktop only with a smaller cast.** Under the released rules this cannot be fixed by authoring alone. The adapter's own heading check is what blocks it, and changing that check is a rule change, which needs a new capability ID ("Stages are fixed by the adapter and measured once").

The per-variant scale and the word-width band (the rest of 2.1) wait for the decision on how to handle this.
