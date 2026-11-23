# Conversation analysis verification

**Verdict**: PASS
**Proofs**: `proofs.md` at e45f97a
**Verifier**: self-verified (degraded - no sub-agent)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `convRecorder.test.ts` `MSG-01 AC01` | yes - sender, time and kind for text, audio, image, video, document and sticker |
| C2 | `convRecorder.test.ts` `MSG-01 AC02` | yes - 'off' leaves both tables empty |
| C3 | `convInbound.test.ts` `MSG-01 AC03` | yes - groups, status, broadcast and newsletter, from client and store |
| C4 | `convInbound.test.ts` `MSG-01 AC04` | yes - old chat without ref records nothing and creates no contact |
| C5 | `convInbound.test.ts` `MSG-01 AC05` | yes - ref wins over known chat |
| C6 | `convInbound.test.ts` `MSG-01 AC06` | yes - known chat, 'antiga' and 'sem_resposta' verdicts |
| C7 | `convInbound.test.ts` `MSG-01 AC07` | yes - no contact, probe asked once, reply becomes contact |
| C8 | `convRecorder.test.ts` `MSG-01 AC08` | yes - same waId twice leaves one row |
| C9 | `convInbound.test.ts` `MSG-01 AC09` | yes - notify 7 days and append 1 day, both senders |
| C10 | `convInbound.test.ts` `MSG-01 AC10` | yes - contacts, sales and exports compared before and after |
| C11 | `convInbound.test.ts` `MSG-01 AC11` | yes - warning reason lid-sem-telefone counted |
| C12 | `convAttendanceScreen.test.ts` `MET-01 AC01` | yes - default 30 days, 2 of 3 conversations counted |
| C13 | `convAttendanceScreen.test.ts` `MET-01 AC02` | yes - shortcuts, De/ate and the refused range |
| C14 | `convAttendance.test.ts` `MET-01 AC03` | yes - both sides of 5 min, 30 min and 2 h |
| C15 | `convAttendance.test.ts` `MET-01 AC04` | yes - never, only client messages, answer after 24 h, and the open 24 h window |
| C16 | `convAttendance.test.ts` `MET-01 AC05` | yes - the 2 min, 40 min and never example gives 21 min, odd count and empty |
| C17 | `convAttendance.test.ts` `MET-01 AC06` | yes - Sunday and 22h out, and the configured hours change the split |
| C18 | `convAttendance.test.ts` `MET-01 AC07` | yes - by last sender, and nothing stalled inside 24 h |
| C19 | `convAttendance.test.ts` `MET-01 AC08` | yes - after the fix: late reply then 25 h, exactly 24 h, 23 h 59, client replied between, store-only conversation |
| C20 | `convAttendance.test.ts` `MET-01 AC09` | yes - outcome per band (the screen hides bands with no conversation) |
| C21 | `convAttendance.test.ts` `MET-01 AC10` | yes - origin and campaign, no-campaign bucket |
| C22 | `convAttendance.test.ts` `MET-01 AC11` | yes - counted in the bands, left out of outcome and origin |
| C23 | `convAttendance.test.ts` `MET-01 AC12` | yes - null when empty, earliest message even outside the period |
| C24 | `convAttendanceScreen.test.ts` `MET-01 AC13` | yes - off and empty period, with the Sistema link |
| C25 | `convSettings.test.ts` `ARQ-01 AC01` | yes - refused without the box, author and time stored |
| C26 | `convSettings.test.ts` `ARQ-01 AC02` | yes - radio disabled, warning, POST refused |
| C27 | `convContent.test.ts` `ARQ-01 AC03` | yes - after the fix it reads the stored blob: version, IV, tag, length, decrypts with the key and not with another |
| C28 | `convContent.test.ts` `ARQ-01 AC04` | yes - encrypted file under audio/, bytes not readable in clear |
| C29 | `convContent.test.ts` `ARQ-01 AC05` | yes - failure and 20 ms timeout, no retry, nothing left on disk |
| C30 | `convContent.test.ts` `ARQ-01 AC06` | yes - only caption kept, no download for non-audio |
| C31 | `conversationBackup.test.ts` `ARQ-01 AC07` | yes - backup has only tracelead-*.db, no message_contents table and no text |
| C32 | `convRetention.test.ts` `ARQ-01 AC08` | yes - exactly 60 days is cleared, times, kinds and the note stay |
| C33 | `convRetention.test.ts` `ARQ-01 AC09` | yes - the summary with conversations and audios, in job_runs |
| C34 | `convScreen.test.ts` `ARQ-01 AC10` | yes - painel, admin pages, CSV route and the log, with the secret text and audio bytes |
| C35 | `convSettings.test.ts` `ARQ-01 AC11` | yes - nothing wiped without the box, audio file and text removed with it |
| C36 | `convEditRevoke.test.ts` `ARQ-01 AC12` | yes - marker text, audio removed, state revogado |
| C37 | `convEditRevoke.test.ts` `ARQ-01 AC13` | yes - conversation and extendedText edits replace the text |
| C38 | `convListScreen.test.ts` `LER-01 AC01` | yes - every listed column and the order |
| C39 | `convList.test.ts` `LER-01 AC02` | yes - each filter alone and combined, period bounds |
| C40 | `convList.test.ts` `LER-01 AC03` | yes - phone with and without formatting, name, wildcard typed |
| C41 | `convList.test.ts` `LER-01 AC04` | yes - injected random, no repeats, never a conversation with a note |
| C42 | `convScreen.test.ts` `LER-01 AC05` | yes - order, text, audio player; the service test lost the duplicate ID |
| C43 | `convDetail.test.ts` `LER-01 AC06` | yes - the five fields, null without contact, other store gets null |
| C44 | `convDetail.test.ts` `LER-01 AC07` | yes - cleared state, and a revoked message keeps its own marker |
| C45 | `convScreen.test.ts` `LER-01 AC08` | yes - bytes, no-store, ranges and 416 |
| C46 | `convScreen.test.ts` `LER-01 AC09` | yes - store user and anonymous, page and audio |
| C47 | `convListScreen.test.ts` `LER-01 AC10` | yes - notice present in metrics, absent in content |
| C48 | `convLifecycle.test.ts` `ENC-01 AC01` | yes - text, audio file, times, senders and the note |
| C49 | `convLifecycle.test.ts` `ENC-01 AC02` | yes - every table, no audio file left |
| C50 | `convLifecycle.test.ts` `ENC-01 AC03` | yes - client and store messages, other number still recorded |
| C51 | `convLifecycle.test.ts` `ENC-01 AC04` | yes - sales, exports and contact kept, and the contact still updated |
| C52 | `convButtons.test.ts` `ENC-01 AC05` | yes - the data-confirm text says it cannot be undone, on both screens |
| C53 | `convButtons.test.ts` `ENC-01 AC06` | yes - on the contacts list and on the conversation |
| C54 | `convButtons.test.ts` `ENC-01 AC07` | yes - only on the conversation |
| C55 | `convLifecycle.test.ts` `ENC-01 AC08` | yes - a slow audio download racing the action, and concurrent writes |
| C56 | `convLifecycle.test.ts` `ENC-01 AC09` | yes - repeat, clear after ignore keeps ignorada |
| C57 | `convLifecycle.test.ts` `ENC-01 AC10` | yes - block survives purgeStaleContacts |
| C58 | `convSettings.test.ts` `CFG-01 AC01` | yes - new store has off checked |
| C59 | `convSettings.test.ts` `CFG-01 AC02` | yes - defaults shown, day-by-day edit saved and reloaded |
| C60 | `convAttendanceScreen.test.ts` `CFG-01 AC03` | yes - open and closed hours flip the split of recorded conversations |
| C61 | `convSettings.test.ts` `CFG-01 AC04` | yes - the following message ignored, earlier rows kept |
| C62 | `convSettings.test.ts` `CFG-01 AC05` | yes - 400 with the message, nothing saved, empty hour and unknown mode |
| C63 | `convSettings.test.ts` `CFG-01 AC06` | yes - 7-day window, only audio in 'indisponivel' |
| C64 | `convNoteForm.test.ts` `FIC-01 AC01` | yes - the form sits after the thread, with every field |
| C65 | `convNoteForm.test.ts` `FIC-01 AC02` | yes - saved values come back, 5/6 example, list shows the grade |
| C66 | `convReadingNotes.test.ts` `FIC-01 AC03` | yes - 2/1/0 and 'não se aplica' out of the maximum |
| C67 | `convReadingNotes.test.ts` `FIC-01 AC04` | yes - the reason is dropped when a sale row exists |
| C68 | `convReadingNotes.test.ts` `FIC-01 AC05` | yes - date and edit replace everything |
| C69 | `convReadingNotes.test.ts` `FIC-01 AC06` | yes - note edited after content is gone |
| C70 | `convOptionsScreen.test.ts` `FIC-01 AC07` | yes - add, rename, hide, and criteria cannot be added or hidden |
| C71 | `convReadingNotes.test.ts` `FIC-01 AC08` | yes - old note keeps it, a new one cannot pick it |
| C72 | `convReadingNotes.test.ts` `FIC-01 AC09` | yes - no contact, note saved |
| C73 | `convReadingsScreen.test.ts` `REL-01 AC01` | yes - tiles with the numbers computed by hand |
| C74 | `convReadingReport.test.ts` `REL-01 AC02` | yes - counts and order |
| C75 | `convReadingReport.test.ts` `REL-01 AC03` | yes - shares and the worst criterion, tie-less case and none case |
| C76 | `convReadingReport.test.ts` `REL-01 AC04` | yes - 100 and 50 percent with n/a and no-contact cases |
| C77 | `convReadingReport.test.ts` `REL-01 AC05` | yes - the matrix, 'sem' quality and the no-contact exclusion |
| C78 | `convReadingReport.test.ts` `REL-01 AC06` | yes - averages per band, unanswered and n/a |
| C79 | `convReadingReport.test.ts` `REL-01 AC07` | yes - 0, 4 and 5 notes |
| C80 | `convRecorder.test.ts` `EDGE-01` | yes - burst of the same id |
| C81 | `convContent.test.ts` `EDGE-02` | yes - broken store and missing key, batch goes on |
| C82 | `convContent.test.ts` `EDGE-03` | yes - tampered blob returns 'ilegivel'; the screen shows it in convDetail.test.ts |
| C83 | `convContent.test.ts` `EDGE-04` | yes - after the fix it also reads .env.example for the warning |
| C84 | `convDetail.test.ts` `EDGE-05` | yes - 450 messages, 200 per page, newest first, bounds |
| C85 | `convLifecycle.test.ts` `EDGE-06` | yes - messages, note and block survive purge-old-contacts |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Follow-up did not follow the spec: a store message 25 h after the client's last was not counted when another store message came in between, and the rule deduplicated messages the spec counts | probe `followUps([c@0, l@20h, l@25h])` returned 0, MET-01 AC08 says 1; `src/services/attendance.ts` compared against the previous message of any sender | count every store message sent 24 h or more after the last client message; test covers the late reply, exactly 24 h and the burst | cd48f05 - C19 |
| C27 proved only that the plaintext is absent, not the AES-256-GCM format | `convContent.test.ts` ARQ-01 AC03 checked `includes(...) === false` | read the stored blob: version, IV, tag, length, decrypts with the key and fails with another | f160328 - C27 |
| C83 says `.env.example` must warn about changing the key and no test read it | EDGE-04 test only opened the store with another key | the test now reads `.env.example` for the warning | f160328 - C83 |
| Two tests named `LER-01 AC05` (service and screen) made the proof line ambiguous | `convDetail.test.ts` and `convScreen.test.ts` | the service test lost the ID, the screen test keeps it | f160328 - C42 |
| The attendance screen described a follow-up differently from the rule | label said 'loja volta a falar 24 h ou mais depois' | label now matches the spec wording | e45f97a - C19 |

## Own examples

- Follow-up: a late reply at 20 h followed by a message at 25 h, and a message at exactly 24 h. The first broke (finding 1).
- First response: exactly 24 h is still an answer ('mais de 2 h') and 24 h plus 1 ms is 'sem resposta'. Held.
- Retention boundary and search wildcard were probed while writing the tests: a conversation whose last message is exactly 60 days old is cleared, and a typed `%` finds nothing instead of everything. Held.

## Limits of this verification

Written by the author in the same session, since no sub-agent was started (the user did not ask for one). The tests were read and probed again, but the independence the process asks for is missing; a fresh session should repeat it if that matters. The screens were not walked in a real browser: pages were checked as HTML in tests only, and `**Walked:** none` stands in tasks.md.
