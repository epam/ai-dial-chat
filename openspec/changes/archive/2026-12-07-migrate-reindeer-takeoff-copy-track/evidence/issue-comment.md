# #9226 comment: batch 2 gate

Posted on #9226 on 2026-12-07 after the user approved the draft: https://github.com/epam/ai-dial-chat/issues/9226#issuecomment-7478543545

---

**S7 batch 2 (ReindeerTakeoff → `interaction-copy-track-v1`): no-go for this season**

Revisions: Chat `ab9290279` (base); `origin/release-1.4` `4f95a9762` and `origin/development` `37cb4cfd5` have identical celebrations code. Themes `57643b3`, unchanged.

**What was measured.** The first gate row, start-page reachability, was measured before any asset was authored. The `happy new year` phrase is consumed only by the start-page composer, so the scene can only start there.

A throwaway probe rendered the production start page used by our stories: `ConversationInput` with the greeting "Good evening!", three starters below it, and the real anchors. It ran the released compiled-scene targets and the copy-track `rim` stage solver on that page, at 1024–1920 px desktop and 360/390 px mobile, LTR and RTL, with the placeholder and with a draft.

**Result.**

- **The greeting.** It sits 36 px above the composer in every cell. The copy-track `rim` band (`150·s` high) therefore always overlaps it vertically. A rim section qualifies only where the band ends before the greeting horizontally ("Band blocked by host text").
- **Room from the word to the greeting.**

  | Layout | Room |
  | --- | ---: |
  | Desktop, LTR | 241 px |
  | Desktop, RTL, placeholder | 159 px |
  | Desktop, RTL, Latin-script draft | 99 px |
  | Phones (360/390) | 28–54 px |

- **Phones.** Neither `rim-word` nor `rim` qualifies at any scale from 0.40 to 1.05. The external scene would show its poster where the compiled scene plays today.
- **Desktop.** The formation (about 340 native px on the ground) fits only at about two thirds of the compiled scale. RTL with a draft would lose the word.
- **The compiled scene.** It plays in every cell because it ignores the greeting and draws over it.

Allowing that in the adapter is a stage-rule change, so it needs a new capability ID and a Chat release. That rules out a pack-only release to `release-1.4`, the gate's "no Chat change needed" row.

**Decision.** No-go. `reindeer-takeoff` stays `retain`, `adapter-pending`. It reopens when a released copy-track rule set lets a `composer-word` section play on the start page with the greeting, or the start page leaves the cast room above the composer. The compiled ReindeerTakeoff stays the only implementation. Nothing was published, the Themes repository is untouched, and the planned retirement of `new-year-default` 1.2.0/1.3.0 waits for the next publication that needs it.

Rows not run (nothing was authored): no Chat change, stage parity, contacts, word copy, word-width band, player stepping, pre-measure validation, asset and timing.

Baseline on `ab9290279`: typecheck and lint pass. Only `chat-api:test` fails, in its order-dependent `app-config`/`config` suites (213 tests).
