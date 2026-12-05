# LESSONS - auto-maintained by scripts/lessons.py

> Machine-owned. Do NOT hand-edit. Changes are overwritten on the next `lessons.py` write.
> Canonical state lives in `.specs/lessons.json`. Edit lessons only via the script.
> promote_threshold=2 distinct features · window_days=45 · quarantine_threshold=2

## Confirmed (load these at Plan/Checks)

Corroborated across multiple features. Safe to apply as guidance.

_none_

## Candidates (under observation - do NOT load as guidance yet)

Seen once or not yet corroborated. Tracked, not trusted.

### L-001 - When a library maps an unknown error to a generic code (Baileys: 500), read its source before treating that code as a permanent state like logout; wiping credentials needs a code that only means that.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `src/services` · harmful: 0
- features: whatsapp-baileys
- evidence: C17 / whatsappSessions.ts (src/services)
- last seen: 2026-11-01T00:54:49Z

### L-002 - A test for a resolution order must make the lower-priority source return a different value and assert it was not asked; a source that returns null passes under any order.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `test` · harmful: 0
- features: whatsapp-baileys
- evidence: C14 (test)
- last seen: 2026-11-01T00:54:49Z

### L-003 - A rule built in a task (limit on startup, restart-required reopen) that no criterion names has no check; append a criterion with an ID and a check when you add the rule.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `spec` · harmful: 0
- features: whatsapp-baileys
- evidence: tasks.md C28-C30 (spec)
- last seen: 2026-11-01T00:54:49Z

### L-004 - Test a time-window limit at the exact boundary and one millisecond past it, not only a day on each side.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `exports` · harmful: 0
- features: export-braid
- evidence: verification.md C7 (exportBraid.test.ts) (exports)
- last seen: 2026-11-01T01:42:40Z

### L-005 - Implement a counting rule exactly as the criterion words it, and test the case where a second event falls between the trigger and the one counted, instead of adding a deduplication the spec does not ask for
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `services` · harmful: 0
- features: conversation-analysis
- evidence: C19 MET-01 AC08 (services)
- last seen: 2026-11-23T16:47:38Z

### L-006 - When a criterion names an algorithm or a stored format, assert the format of what is stored, not only that the plain value is absent
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: conversation-analysis
- evidence: C27 ARQ-01 AC03 (tests)
- last seen: 2026-11-23T16:47:38Z

### L-007 - When a criterion requires a documentation text, read the file in the test that proves it
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `docs` · harmful: 0
- features: conversation-analysis
- evidence: C83 EDGE-04 (docs)
- last seen: 2026-11-23T16:47:38Z

### L-008 - Give each criterion ID to one test only, so the proof line selects the test that holds the claim
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: conversation-analysis
- evidence: C42 LER-01 AC05 (tests)
- last seen: 2026-11-23T16:47:38Z

### L-009 - Delete test data through the service the product uses, so the test also covers the side effects of the real delete.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: client-results
- evidence: C34 (tests)
- last seen: 2026-11-28T10:46:31Z

### L-010 - Define the count behind every named card or column in the criterion, not only its label.
- signal: `spec_precision_gap` · recurrence: 1 feature(s) · scope: `spec` · harmful: 0
- features: client-results
- evidence: C38 (spec)
- last seen: 2026-11-28T10:46:31Z

### L-011 - When a rule asks about a record's state at a past instant, test it after later edits overwrite the current fields
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `services` · harmful: 0
- features: unanswered-lead-alert
- evidence: C55 (services)
- last seen: 2026-11-28T23:04:01Z

### L-012 - When the server builds a value the browser consumes, feed the browser test from the real server function
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `browser` · harmful: 0
- features: unanswered-lead-alert
- evidence: C27 (browser)
- last seen: 2026-11-28T23:04:01Z

### L-013 - Assert server-built user-facing texts from the real builder, never from a test fake
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `views` · harmful: 0
- features: unanswered-lead-alert
- evidence: C29 (views)
- last seen: 2026-11-28T23:04:01Z

### L-014 - Prove a page criterion on the served page through app.inject, not on the view function alone
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `views` · harmful: 0
- features: unanswered-lead-alert
- evidence: C20 (views)
- last seen: 2026-11-28T23:04:01Z

### L-015 - When a behavior depends on a client script, assert the served page loads it and its URL answers
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `views` · harmful: 0
- features: unanswered-lead-alert
- evidence: C14, C45 (views)
- last seen: 2026-11-28T23:04:01Z

### L-016 - Seed distinct values for fields a form could confuse and submit the values read from the rendered page
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `routes` · harmful: 0
- features: unanswered-lead-alert
- evidence: C33 (routes)
- last seen: 2026-11-28T23:04:01Z

### L-017 - For a time threshold, include a case that has not reached it yet
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `services` · harmful: 0
- features: unanswered-lead-alert
- evidence: C53 (services)
- last seen: 2026-11-28T23:04:01Z

### L-018 - Seed another store and a row past the period end when testing a filtered count
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `services` · harmful: 0
- features: unanswered-lead-alert
- evidence: C52 (services)
- last seen: 2026-11-28T23:04:01Z

### L-019 - Prove store-timezone rules with a store whose local date differs from the default zone
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `routes` · harmful: 0
- features: unanswered-lead-alert
- evidence: C50, C51 (routes)
- last seen: 2026-11-28T23:04:01Z

### L-020 - Give browser fakes every injected dependency so each browser rule has an assertion
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `browser` · harmful: 0
- features: unanswered-lead-alert
- evidence: verification.md finding 10 (browser)
- last seen: 2026-11-28T23:04:01Z

### L-021 - Exclude folders from a path matcher with the trailing slash and test a sibling path that only shares the prefix
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `web/proxy` · harmful: 0
- features: nextjs-spike
- evidence: web/proxy.ts matcher; C28 (web/proxy)
- last seen: 2026-11-29T02:56:26Z

### L-022 - Test every branch of a rule shown on screen, including the ones fed by values from another process
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web/tests` · harmful: 0
- features: nextjs-spike
- evidence: C1 (web/tests)
- last seen: 2026-11-29T02:56:26Z

### L-023 - Give every polling screen a criterion for how it recovers after a failed request
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `web/ui` · harmful: 0
- features: nextjs-spike
- evidence: web/lib/view.ts; NEXT-07 (web/ui)
- last seen: 2026-11-29T02:56:26Z

### L-024 - Prove browser behaviour such as timers and confirmations with an automated browser test
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web/tests` · harmful: 0
- features: nextjs-spike
- evidence: C14-C16, C30 (web/tests)
- last seen: 2026-11-29T02:56:26Z

### L-025 - Use case-sensitive route matchers in the proxy and test an uppercase path
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `proxy` · harmful: 0
- features: nextjs-spike
- evidence: Caddyfile.spike; C25 (proxy)
- last seen: 2026-11-29T02:56:26Z

### L-026 - Every status change of a contact must check the current status inside the write transaction, including calls from a stale screen
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `services` · harmful: 0
- features: next-panel-contacts
- evidence: verification.md: duas vendas; src/services/panel.ts markNotBought (services)
- last seen: 2026-12-02T19:11:14Z

### L-027 - An error of a request sent from a window must still be shown when the window is closed before the answer
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-panel-contacts
- evidence: verification.md: falha de venda some; web/app/painel/use-contacts.ts (web)
- last seen: 2026-12-02T19:11:14Z

### L-028 - Prove the absence of several files by testing each one, never with a negated ls over all of them
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `proofs` · harmful: 0
- features: next-panel-contacts
- evidence: C72 (proofs) (+1 more)
- last seen: 2026-12-02T19:11:14Z

### L-029 - A proof of a refusal must require the failing exit status, not only a word in the output
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `proofs` · harmful: 0
- features: next-panel-contacts
- evidence: C76 (proofs)
- last seen: 2026-12-02T19:11:14Z

### L-030 - Test every invalid session case on each route that guards access, not only on one of them
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-panel-contacts
- evidence: C61 (web)
- last seen: 2026-12-02T19:11:14Z

### L-031 - A check that names several endpoints needs a test that requests each of them
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: next-panel-contacts
- evidence: C60 (tests)
- last seen: 2026-12-02T19:11:14Z

### L-032 - A test that proves web/ repeats no service rule scans every file of the screen, not only its route
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-panel-store
- evidence: next-panel-store C3 (web)
- last seen: 2026-12-03T01:23:27Z

### L-033 - Assert every conditional line a screen can show, including the ones that need a special data state
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-panel-store
- evidence: next-panel-store resultsDto aguardando (web)
- last seen: 2026-12-03T01:23:27Z

### L-034 - A new client-side read gets its own tests for expired session and for overlapping an action in flight
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-panel-store
- evidence: next-panel-store use-contacts showFirstPage (web)
- last seen: 2026-12-03T01:23:27Z

### L-035 - Prove browser retry intervals with the Playwright clock, never with wall-clock gaps
- signal: `gate_fail` · recurrence: 1 feature(s) · scope: `test/web` · harmful: 0
- features: next-panel-store
- evidence: next-panel-store NPS-01 AC8 (test/web)
- last seen: 2026-12-03T01:23:27Z

### L-036 - Give seeded rows explicit timestamps when the test asserts their order
- signal: `gate_fail` · recurrence: 1 feature(s) · scope: `test/web` · harmful: 0
- features: next-panel-store
- evidence: next-panel-store NPS-05 AC3 (test/web)
- last seen: 2026-12-03T01:23:27Z

### L-037 - Validate dates and times by value and round-trip, not only by the shape of the string
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `services` · harmful: 0
- features: next-admin-daily
- evidence: src/services/adminActions.ts:73 C30 (services)
- last seen: 2026-12-03T04:30:37Z

### L-038 - Test the one-send rule on every control that writes, not on a sample of them
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-admin-daily
- evidence: C37 sales-view.tsx:76 (web)
- last seen: 2026-12-03T04:30:37Z

### L-039 - Test each way of leaving a screen that must forget a secret, including pagehide
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-admin-daily
- evidence: C34 new-store-view.tsx:23 (web)
- last seen: 2026-12-03T04:30:37Z

### L-040 - A guard against duplicated rules must scan every file of the layer and forbid value imports of data modules
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `tests` · harmful: 0
- features: next-admin-daily
- evidence: C19 adminView.test.ts:147 (tests)
- last seen: 2026-12-03T04:30:37Z

### L-041 - Give every branch added by a diff a test, including the other mode of each store setting
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-admin-daily
- evidence: api/[...rota]/route.ts:46 (web)
- last seen: 2026-12-03T04:30:37Z

### L-042 - Let only one code path navigate to the login when a session expires
- signal: `gate_fail` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-admin-rest
- evidence: test/web/alerts.test.ts NPC-EDGE 2 (web)
- last seen: 2026-12-03T16:45:51Z

### L-043 - Never let an older write response replace a newer list on screen
- signal: `gate_fail` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-admin-rest
- evidence: test/web/adminOptions.test.ts NAR-06 AC1 (web)
- last seen: 2026-12-03T16:45:51Z

### L-044 - Limit a layout repair to the window widths the user approved
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `css` · harmful: 0
- features: next-admin-rest
- evidence: public/app.css .grid-form (css)
- last seen: 2026-12-03T16:45:51Z

### L-045 - Prove a rules-live-in-services criterion with an assertion that fails when the rule is rewritten in the screen
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-admin-rest
- evidence: verification.md C22 (web)
- last seen: 2026-12-03T16:45:51Z

### L-046 - Keep what is typed while the form own save is pending
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `web` · harmful: 0
- features: next-admin-rest
- evidence: verification.md finding 7 (web)
- last seen: 2026-12-03T16:45:51Z

## Quarantined (failed when applied - ignore)

A confirmed lesson that recurred alongside failure. Kept for the maintainer to review.

_none_
