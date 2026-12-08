# Mantul Audit EVENT_ID Index — Work Journal

## 7 December 2026 — Fake Orchestration V2

### Scope
Source and documentation only on `restore-runtime-stage1-isolated`. The actual
locked operation body was tested in Node VM with in-memory fake dependencies.
No Apps Script adapter execution was performed.

### Changes
- Added `scripts/test-mantul-audit-event-id-index-locked.js`.
- Wired the suite into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Fake API decodes the nested `UpdateCells.userEnteredValue` payload and
  simulates the two range writes/readbacks.
- The first CI attempts exposed a test-harness mapping defect: the fake API
  initially read cell values from the wrong object level, writing blanks. The
  harness was corrected to unwrap `userEnteredValue`; no adapter source change
  was required for that correction.

### Final verification
- Commit: `22f82105ac1e1a8857d727b0b2c6da01a6bcc0b6`.
- Workflow #499 / run `47826732934`: **SUCCESS**.
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Internal locked-body V2: 15/15.
- Static checks: 8/8.
- Isolated Apps Script source push: SUCCESS.

### V2 assertions
1. Actual locked body writes both sides and returns pending release only.
2. Truncated index probe fails closed.
3. Corrupt slot blocks dispatch.
4. Duplicate EVENT_ID blocks dispatch.
5. Empty slot before a matching ID is chain corruption.
6. Full probe window is not insertable.
7. Ledger capacity exhaustion blocks dispatch.
8. Occupied target discovered during recheck blocks dispatch.
9. Invalid batch plan is rejected before dispatch.
10. Dispatch exception remains ambiguous and non-retryable.
11. Malformed batch response remains ambiguous.
12. Ledger readback exception withholds confirmation.
13. Two-sided readback mismatch withholds confirmation.
14. Exact replay verifies the full ledger/index pair without dispatch.
15. Ledger-envelope tampering blocks exact replay.

### Remaining review gates
- Integrate actual public append entry point + actual locked body + fake lock,
  proving release on every internal branch and ACK ordering end-to-end.
- The current definite rejection case is pre-dispatch plan rejection only.
  Generic dispatch exceptions remain `OUTCOME_UNKNOWN`; no speculative
  post-dispatch error classifier has been added.
- No real ScriptLock, Sheets API, spreadsheet, sink, production, backup, FACT,
  Gate, restore writer, trigger, or deployment behavior has been tested.

### Status
Fake V2 passes. This is not runtime readiness. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; production restore **NOT READY**.


## 7 December 2026 — Fake Orchestration V3 integrated lifecycle

### Integrated suite
Added `scripts/test-mantul-audit-event-id-index-lifecycle.js`. It executes
both the actual public append entry point and actual locked operation body in
one Node VM run, with fake spreadsheet ranges, fake Advanced Sheets API, and
fake ScriptLock. No Google service is contacted.

Workflow #504 / run `47828083020`: **SUCCESS**.
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated lifecycle V3: 16/16.
- Static checks: 8/8.
- Source push to isolated Apps Script project: SUCCESS.

### Lifecycle assertions
The 16 cases cover ACK ordering, lock release after internal early returns and
exceptions, corrupt index, capacity exhaustion, occupied target, pre-dispatch
rejection, ambiguous dispatch, malformed response, readback exception and
mismatch, release failure, lock unavailable/acquisition exceptions, and exact
replay with successful/failed release.

### Review correction discovered during V3
A locked-body exception before dispatch was incorrectly classified as
`LOCK_ACQUIRE_UNKNOWN` despite a successful lock acquisition. Updated the
outer catch to return `RUNTIME_OPERATION_FAILED` when the lock is known to
have been acquired, while retaining `OUTCOME_UNKNOWN` for possibly started
dispatch and `LOCK_ACQUIRE_UNKNOWN` for uncertain acquisition. Added an
assertion checking the corrected status and confirmed release.

Correction commit: `fc49279d22da757fdfb924b38b5fbeab1101c437`.
CI #505 is the verification gate; do not mark this correction complete until
that workflow succeeds.

### Boundaries and remaining gates
All work remains source/documentation-only. No adapter runtime execution,
sink creation, production/backup/FACT/Gate/restore-writer/trigger/deployment
access or mutation. Next: complete #505, then review all remaining append and
read-only reconciliation failure paths with fake dependencies. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
**NOT READY**.


## 7 December 2026 — Fake Orchestration V4 read-only reconciliation lifecycle

Added `scripts/test-mantul-audit-event-id-index-reconcile-lifecycle.js` and
wired it into the existing CI runner. It executes the actual
`reconcileMantulRestoreAuditEventIndexedV1()` public function and actual
probe/pair-verification helpers in a Node VM using in-memory fake ranges,
ScriptLock, and Advanced Sheets API.

Workflow #511 / run `47828446362`: **SUCCESS**.
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated append lifecycle V3: 16/16.
- Integrated read-only reconciliation lifecycle V4: 8/8.
- Static checks: 8/8.
- Source push to isolated Apps Script test project: SUCCESS.

The eight reconciliation cases cover absent index, exact ledger/index pair,
lock-release failure, index-read exception, ledger-read exception, corrupt
index, lock unavailable, and lock-service acquisition exception. Each
asserts zero batchUpdate calls and unchanged in-memory ledger/index state.
An exact pair is intentionally returned as committed-but-unacknowledged:
reconciliation is not an append ACK path.

The V3 correction classifying pre-dispatch locked-body exceptions after
successful lock acquisition as `RUNTIME_OPERATION_FAILED` was verified by
CI #505 and its assertion by #506.

Remaining source-only review: exceptional range shapes, target recheck errors,
typed-value failures, and exact one-time release on all acquired-lock paths.
Do not infer a definitive post-dispatch rejection from generic exceptions.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
**NOT READY**.


## 7 December 2026 — Verified lock ownership V5

The official Apps Script Lock reference confirms `hasLock()` reports whether
the current execution owns the lock and returns false after `releaseLock()`.
The adapter now checks `hasLock() === true` after successful `tryLock()`
before entering the critical section, and checks `hasLock() === false` after
`releaseLock()` before treating release as confirmed. The same rule is
applied to read-only reconciliation. Source reference:
https://developers.google.com/apps-script/reference/lock/lock.html

Fake suites were expanded:
- Append lifecycle V3: 24/24.
- Read-only reconciliation V4: 11/11.
- Existing design contract 79/79, outer orchestration 13/13, locked body 15/15,
  static checks 8/8.

Workflow #526 / run `47829118343`: **SUCCESS**, including source push to the
isolated Apps Script test project. Verified source commit:
`6081e4e8a45047ec23322e885ea88cf0a77ee2f3`.

The tests include lock acquisition ownership mismatch, acquisition verification
exception, silent release with hasLock still true, release verification
exception, target range read failures, and malformed readback row widths.
No adapter runtime invocation, sink creation, or production/backup/FACT/Gate/
restore-writer/trigger/deployment access or mutation. Candidate A2a Phase 4
remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore **NOT READY**.


## 7 December 2026 — Typed readback and verified lock lifecycle V6

Added two append lifecycle cases to reject unsupported typed readback values:
- Date value in ledger readback -> `DATE_CELL_UNSUPPORTED`, result remains
  `COMMITTED_UNVERIFIED`, lock released, no ACK.
- Non-finite numeric value in ledger readback -> `CELL_VALUE_NONFINITE`,
  result remains `COMMITTED_UNVERIFIED`, lock released, no ACK.

Append lifecycle V3 now verifies 26/26; reconciliation lifecycle V4 11/11.
Design contract 79/79; outer orchestration 13/13; locked body 15/15; static
checks 8/8.

Workflow #531 / run `47829402690`: **SUCCESS**, including source push to the
isolated Apps Script test project. Verified test commit:
`87a40692715420a1b09a898cc75690b9502da61d`.

The current adapter confirms lock ownership with `hasLock()` after acquisition
and confirms release with `hasLock() === false` after release. Uncertain
ownership/release never produces ACK. All tests remain fake-only; no adapter
runtime invocation, sink creation, production/backup/FACT/Gate/restore-writer/
trigger/deployment access or mutation. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; production restore **NOT READY**.


## 7 December 2026 — Actual fake SpreadsheetApp preflight V7

Added `scripts/test-mantul-audit-event-id-index-preflight.js`. It runs the
actual `mantulAuditIdxRT1Preflight_()` and workbook metadata validator with
fake SpreadsheetApp/spreadsheet/sheet/range objects. It also calls the actual
public append entry point with a preflight failure and asserts no lock
acquisition and no batch dispatch.

Nine cases cover valid metadata, spreadsheet identity mismatch, missing tab,
header mismatch, target grid mismatch, workbook cell budget, header read
exception, append stopping before lock/dispatch, and openById exception.

Workflow #538 / run `47829765203`: **SUCCESS**, including source push to the
isolated Apps Script test project. Test commit:
`96744c384dc806aa98cd13ceadbe4e6e7bb25179`.

Verified suites: design 79/79; outer V1 13/13; locked-body V2 15/15;
append lifecycle V3 26/26; reconciliation V4 11/11; actual fake preflight
9/9; static checks 8/8.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
**NOT READY**.


## 7 December 2026 — Config validation V8

Added `scripts/test-mantul-audit-event-id-index-config.js`, exercising the
actual `mantulAuditIdxRT1Config_()` and public append entry point. Nine
cases cover defensive copying, required strings, safe numeric values,
distinct sheet IDs, power-of-two index capacity, bounded probe size,
distinct tab titles, supported hash version, and invalid config stopping
before preflight/lock.

Workflow #543 / run `47829959075`: **SUCCESS**, including source push to the
isolated Apps Script test project. Test commit:
`8636e78b0f14b191d722c080879da790d43125b5`.

Verified suites: design 79/79; outer V1 13/13; locked-body V2 15/15;
append V3 26/26; reconciliation V4 11/11; fake preflight V7 9/9; config V8
9/9; static checks 8/8. V7 handoff/journal/design documentation workflows
#539–#541 also completed successfully.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
**NOT READY**.


## 7 December 2026 — Ambiguous lock acquisition/release V9

Closed an additional lock lifecycle edge. If `tryLock()` throws, append and
read-only reconciliation now re-check `hasLock()`; when ownership is
confirmed, they release and verify the lock. They do not enter the protected
operation after a throwing acquisition call, and remain
`LOCK_ACQUIRE_UNKNOWN` with ACK withheld.

Release handling now verifies `hasLock() === false` even if
`releaseLock()` throws. A thrown release call is not automatically treated
as a held lock: the postcondition determines whether release is confirmed.
A still-held lock or failed verification remains unknown and withholds ACK.

Added fake tests for tryLock throwing after actually acquiring the lock in
both append and reconciliation, plus releaseLock throwing after it has
actually released the lock. Append lifecycle V3: 28/28; reconciliation
lifecycle V4: 13/13.

Workflow #554 / run `47830838639`: **SUCCESS**, including the complete Node
fake suite and source push to the isolated Apps Script test project. Verified
source/test commit: `dad1df884924617316d1202a2fa32237b5802bb9`.
Other suites: design 79/79; outer V1 13/13; locked-body V2 15/15;
preflight V7 9/9; config V8 9/9; static checks 8/8.

Intermediate runs #548 and #551 were red only because their runner commits
had not yet incorporated the updated suite counts; their test logs showed
the expanded test assertions themselves passed. Consolidated run #554 passed.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. No runtime
permission request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore **NOT READY**.


## 7 December 2026 — Full lock and workbook metadata review V10

Expanded append lifecycle to 29 cases and read-only reconciliation to 14.
New tests cover a ledger `getLastRow()` exception after lock acquisition and
a reconciliation `hasLock()` acquisition-verification exception. Both
prove the acquired lock is released, no write is dispatched, and ACK is
withheld.

The actual fake SpreadsheetApp preflight suite is now 14/14. Added cases for
duplicate sheet IDs, duplicate tab titles, nonpositive auxiliary grid
dimensions, unsafe workbook grid cell totals, and `getSheets()` exceptions.
All fail closed.

Workflow #562 / run `47831333176`: **SUCCESS**, including source push to the
isolated Apps Script test project. Consolidated commit:
`e93941e42d2f15f6228d16f68b6f019f7177d04c`.

Verified suites: design 79/79; outer orchestration 13/13; locked-body 15/15;
append V3 29/29; reconciliation V4 14/14; fake preflight V10 14/14;
config V8 9/9; static checks 8/8.

Workflow #560 was an intermediate red run because the lifecycle runner count
had not yet been updated for the new `getLastRow()` test. Consolidated #562
passed with the final expected counts. Workflows #555–#559 succeeded,
including V9 handoff/journal/design docs and preflight V10.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. No runtime
permission request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore **NOT READY**.


## 7 December 2026 — Public API failure matrix V11

Hardened the append locked-body row allocator: `getLastRow()` must now return a
safe integer at least 1 (the header row is required by preflight). NaN,
negative, fractional, and infinite values fail closed with
`LEDGER_LAST_ROW_INVALID`; no batch dispatch occurs, and the acquired lock
is released and verified.

Expanded append lifecycle V3 from 29 to **33/33** with four abnormal
`getLastRow()` cases. Expanded read-only reconciliation lifecycle V4 from 14
to **17/17** with invalid-config, preflight-failure, and tryLock-exception
before-acquisition cases. Reconciliation remains strictly read-only on all
paths.

Workflow #569 / run `47831992252`: **SUCCESS**. The workflow reports design
79/79, outer orchestration 13/13, locked body 15/15, append lifecycle 33/33,
reconciliation lifecycle 17/17, fake SpreadsheetApp preflight 14/14, config
9/9, and adapter static checks 8/8. Source push to the isolated Apps Script
test project also succeeded (54 files). Test checkpoint commit:
`56431ae9f340127899653c83aa6a64df109ff9e8`.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. No runtime
permission request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore **NOT READY**.


## 7 December 2026 — Strict public API result contracts V12

Hardened the runtime adapter against malformed-but-nonthrowing dependency
results. The output of the authoritative event validator is now independently
shape-checked before config or spreadsheet access: event identity/digest/
canonical envelope must be usable, actor and event type must be nonblank
strings, and occurredAt must be a finite number. Both append and read-only
reconciliation apply this guard.

Preflight metadata verdicts must be objects with a boolean `valid` and a
nonempty string `status`. A legitimate `valid:false` verdict preserves its
specific `PREFLIGHT_<status>` failure code; malformed verdict shapes fail
with `PREFLIGHT_VERDICT_INVALID`. Batch-plan verdicts likewise require
`valid === true` and a nonempty status before dispatch. BatchUpdate responses
must contain exactly two non-null, non-array object replies; malformed reply
entries are treated as ambiguous dispatch, with readback/ACK withheld and
lock release still verified.

Fake-only coverage added: locked-body 16/16 (nonboolean batch-plan verdict),
append lifecycle 35/35 (null validator result and malformed reply with lock
release/no ACK), reconciliation lifecycle 18/18 (null validator result before
I/O), preflight 16/16 (truthy nonboolean and missing-status metadata verdicts).
Other suites remain design 79/79, orchestration 13/13, config 9/9, static
checks 8/8. Workflow #580 / run `47832853554` completed **SUCCESS**, including
source push to the isolated Apps Script test project. Checkpoint commit:
`b839306fd997ba3430fe2e25c97807d630a81334`.

Two intermediate workflows (#578 and #579) were red while the strict preflight
contract was being introduced: first, legacy preflight tests expected specific
validator rejection codes; then the public preflight fixture lacked the
canonical envelope required by the newly enforced event shape. Both test
fixtures/status mapping were corrected; final consolidated #580 passed all
suites.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. No runtime
permission request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore **NOT READY**.


## 7 December 2026 — Readback and lock service failure matrix V13

Introduced `mantulAuditIdxRT1ReadValues_` as the single strict boundary for
Spreadsheet Range reads used by the adapter. It verifies that the sheet has
`getRange`, the returned range has `getValues`, and the returned data is an
array with exactly the requested row count and column width. Distinct failure
codes identify invalid range services, missing read methods, incomplete rows,
and malformed row widths. Probe reads, ledger reads, index slot reads, target
blank checks, and both post-dispatch raw readbacks now use this boundary.

Fake tests now cover null Range objects, absent getValues methods, non-array
read results, malformed probe/readback results, non-boolean hasLock acquisition
and release verification, and missing releaseLock behavior. Every malformed
pre-dispatch read fails without batch dispatch and releases an acquired lock.
Malformed post-dispatch reads produce COMMITTED_UNVERIFIED, withhold ACK, and
still require verified lock release. Reconciliation remains strictly
read-only and releases its lock for malformed read services.

Workflow #588 / run `47833410970` completed **SUCCESS**, including isolated
Apps Script source push. Verified suites: design 79/79, orchestration 13/13,
locked body 19/19, append lifecycle 44/44, read-only reconciliation 20/20,
fake SpreadsheetApp preflight 16/16, config 9/9, static checks 8/8. Test
checkpoint: `bf424a46c230e88ebab6b77c4310bd5157f52646`.

An earlier workflow #584 was red because several per-file pushes triggered
concurrent CI runs while the branch was advancing; its runner/test-count
snapshot was not aligned. The final consolidated latest-branch workflow #588
ran all suites against the completed V13 source and passed. This was test/CI
sequencing, not a failing assertion in the final V13 test set.

No Apps Script adapter runtime invocation, sink creation, production/backup/
FACT/Gate/restore-writer/trigger/deployment access or mutation. No runtime
permission request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore **NOT READY**.


## 7 December 2026 — End-to-end lock acquisition invariant V14

The end-to-end review identified a lock acquisition contract gap: the append
and read-only reconciliation entry points previously treated any truthy
`tryLock()` return as acquisition success. Both paths now require the exact
boolean `true`. Exact `false` remains LOCK_UNAVAILABLE. Any other return shape
is LOCK_ACQUIRE_UNKNOWN; the adapter performs an ownership re-check only to
release a lock positively confirmed as held, and never enters append or
reconciliation reads. No malformed acquisition value can reach batchUpdate.

Added fake lifecycle tests for a truthy string result (`'true'`) in both
append and reconciliation. They prove no dispatch/read occurs, any positively
owned lock is released, the postcondition is checked, and ACK remains false.

Workflow #594 / run `47834032895` completed **SUCCESS** against the consolidated
latest source and completed isolated Apps Script source push. Verified suites:
design 79/79, orchestration 13/13, locked body 19/19, append lifecycle 45/45,
read-only reconciliation 21/21, fake SpreadsheetApp preflight 16/16, config
9/9, static checks 8/8. V14 code checkpoint: `8bc4f5d22aac2566679ce241a057e47f01e6f6fa`.

Workflow #592 was red because it tested an intermediate source commit before
the expected lifecycle count was updated; the test itself reported 45/45 with
zero failures. Consolidated latest-branch workflow #594 includes the matching
runner count and all suites passed. Workflow #593 also passed; #594 is the
final consolidated verification.

No adapter runtime invocation, sink creation, production/backup/FACT/Gate/
restore-writer/trigger/deployment access or mutation. No runtime permission
request. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore **NOT READY**.


## 7 December 2026 — Public ACK boundary normalization V15

The V15 public-result review found that the outer append and read-only
reconciliation functions trusted the `acknowledged` property of a returned
internal result object on generic return paths. Normal internal paths already
set it false, but a malformed/inconsistent helper result could otherwise leak
`acknowledged: true` with an ambiguous status.

Hardened the public boundaries:
- Append's generic result path now forcibly normalizes
  `acknowledged:false` and `automaticRetry:false`. Only the explicitly handled
  `PENDING_LOCK_RELEASE` path (finalized through exact dispatch/readback/release
  checks) and `ALREADY_RECORDED_EXACT` replay path can produce ACK.
- Read-only reconciliation now forcibly returns
  `acknowledged:false` and `automaticRetry:false` for every final result,
  regardless of internal helper fields. Reconciliation never emits append ACK.

Added fake lifecycle tests that deliberately inject malformed internal
results carrying `acknowledged:true` and `automaticRetry:true`. Append
normalizes an ambiguous `OUTCOME_UNKNOWN` result to ACK false after verified
lock release; reconciliation similarly suppresses ACK and remains read-only.

Final consolidated workflow #601 / run `47834625416`: **SUCCESS**. The full
Node fake-only suite passed, and the isolated Apps Script source synchronization
step also succeeded. V15 lifecycle counts: append V3 **46/46** and read-only
reconciliation V4 **22/22**. Existing suites remain design 79/79, orchestration
13/13, locked body 19/19, fake SpreadsheetApp preflight 16/16, config 9/9, and
adapter static checks 8/8. V15 code checkpoint:
`9fa696a6a106d1f00f0f267db615911bea0a685b`.

Workflow #600 was an intermediate red run because it executed after the append
case was added but before the runner's expected count had been updated. The
consolidated #601 run used the matching final counts and passed all tests and
source synchronization.

No adapter runtime invocation, sink creation, production/backup/FACT/Gate/
restore-writer/trigger/deployment access or mutation. No runtime permission
request. Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized;
production restore remains **NOT READY**.


## 7 December 2026 — Exact typed ledger/index pair verification V16

V16 reviewed the existing-pair read path and found a concrete type-coercion
risk. `mantulAuditIdxRT1ReadLedger_` converted ledger cells to strings before
pair verification, while the design pair verifier also used `String()` and
`Number()` coercion. Consequently, a malformed numeric cell could compare as
the same text as an expected string value instead of being rejected as a
storage-integrity fault.

Corrections:
- The runtime adapter now preserves raw Spreadsheet values in the ledger
  object. It parses the canonical envelope only when the stored envelope cell
  is actually a string; it does not stringify other types first.
- The design pair verifier now requires exact types for event ID, digest,
  ledger row pointer, and canonical envelope. The event ID/digest/envelope
  comparisons are strict string comparisons; the row pointer must be a safe
  integer number and exactly equal to the index pointer.
- Existing event metadata checks remain strict and the index slot validator
  continues to require a string state/event ID/digest and numeric safe row
  pointer/schema version.

Fake regression coverage added:
- Append exact replay rejects a numeric ledger EVENT_ID instead of ACKing it.
- Read-only reconciliation rejects a numeric ledger EVENT_ID.
- Read-only reconciliation rejects a numeric envelope cell instead of
  coercing it to canonical JSON text.

V16 consolidated workflow #610 / run `47835266813`: **SUCCESS**, including
all Node fake suites and isolated Apps Script source synchronization. Counts:
design 79/79; orchestration 13/13; locked-body 19/19; append lifecycle **47/47**;
read-only reconciliation **24/24**; fake SpreadsheetApp preflight 16/16;
config 9/9; adapter static checks 8/8.
V16 source checkpoint: `62e13b40e9e814e8fa506a05744c2d72000e4d7b`.

Workflow #608 was an intermediate red run because the reconciliation runner
still expected the pre-V16 count (22) while the suite already executed 24
cases with zero assertion failures. Consolidated #610 used the updated count
and passed all tests plus source synchronization.

No adapter runtime invocation, sink creation, production/backup/FACT/Gate/
restore-writer/trigger/deployment access or mutation. No runtime permission
request. Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized;
production restore remains **NOT READY**.


## 7 December 2026 — Public status/retry consistency audit V17

V17 inventoried the public append and read-only reconciliation result paths
in the runtime adapter. The audit found one concrete response-shape
inconsistency: reconciliation returned `INPUT_OR_CONFIG_INVALID` and
`PREFLIGHT_FAILED` without an explicit `automaticRetry:false`, while every
later reconciliation outcome carried that field. This did not enable a
retry, but it left callers with an incomplete retry contract on early exits.

Correction:
- Both reconciliation early-return paths now explicitly return
  `automaticRetry:false`.
- Existing fake lifecycle assertions for invalid input, invalid config, and
  preflight failure now verify the explicit false value.
- The reconciliation runner's expected case count remains unchanged because
  existing cases were strengthened rather than adding new cases.

Status semantics confirmed from source:
- Public append ACK is possible only for `ACKNOWLEDGED` after exact two-sided
  readback and verified lock release, or `ALREADY_RECORDED_EXACT` after exact
  replay verification and verified lock release.
- All other append outcomes are normalized to `acknowledged:false` and
  `automaticRetry:false`.
- Before-dispatch locked-body outcomes carry `appendAttempted:false`; after
  the dispatch boundary, uncertain or unverified outcomes carry
  `appendAttempted:true`. The outer catch uses the conservative
  `MAY_HAVE_STARTED` state.
- Reconciliation is read-only, always forces `acknowledged:false` and
  `automaticRetry:false`, and never dispatches a write.

V17 is a source-level audit and fake-test change only. It does not establish
real Apps Script runtime behavior, exactly-once delivery, or production
restore readiness. CI execution of the V17 test changes must be recorded
separately when available.

No adapter runtime invocation, sink creation, production/backup/FACT/Gate/
restore-writer/trigger/deployment access or mutation. No runtime permission
request. Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized;
production restore remains **NOT READY**.


V17 verification addendum: workflows #614 / run `47836007293` and #615 /
run `47836028079` both completed **SUCCESS**. Both runs passed design
79/79, orchestration 13/13, locked-body 19/19, append lifecycle 47/47,
read-only reconciliation lifecycle 24/24, fake SpreadsheetApp preflight
16/16, config 9/9, and adapter static checks 8/8. The workflow also completed
the isolated Apps Script source push step. This is source synchronization
only; no adapter runtime invocation occurred.


## 7 December 2026 — Caller/orchestrator integration audit V18

V18 inspected the actual application source for integration with
`appendMantulRestoreAuditEventIndexedV1()` and
`reconcileMantulRestoreAuditEventIndexedV1()`. The audit checked all 36
`.gs` source files in the branch, including the production restore
orchestrators, runtime adapters, cross-layer coordinator contract, recovery
contracts, rehearsal code, and Maintenance Gate sources.

**Finding: no operational caller exists in this branch.** The EVENT_ID index
adapter identifies itself as source-only and not invoked by existing
workflows. The public entrypoint identifiers are present in the adapter and
fake test harnesses, but no production/application orchestrator calls them.
Candidate A2a, Stage 2, and Stage 3 are separate adapter paths and do not
integrate with this EVENT_ID index adapter.

Therefore V18 cannot claim caller contract compliance. There is no caller
whose ACK handling, ambiguous-result handling, or retry decision can be
reviewed or fake-tested. The adapter's `automaticRetry:false` output alone
does not prove that a future external caller will avoid retrying.

No adapter/orchestrator/test source was changed and no synthetic caller was
created. No fake caller test was added because no existing caller behavior
exists to serve as a regression target. The next bounded step is to identify
and approve the intended orchestration boundary and event lifecycle before
designing a caller contract or adding an integrated fake harness.

V18 handoff: `MANTUL_AUDIT_INDEX_ORCHESTRATION_V18_HANDOFF.md`.

No Apps Script runtime invocation, sink creation, spreadsheet read/write,
production/backup/FACT/Gate/restore-writer/trigger/cache/deployment access or
mutation, or runtime permission request. Candidate A2a Phase 4 remains
**FAIL_STOP**; Phase 5/6 unauthorized; production restore remains
**NOT READY**.


## 7 December 2026 — Orchestration boundary mapping V19

V19 followed the V18 finding by mapping the existing restore event lifecycle
and identifying the closest source-level orchestration boundary. This was a
read-only source audit; no code or test files were changed.

### Candidate boundary identified

FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs contains
the closest existing writer/verifier lifecycle and audit call sequence. It
emits STARTED, SUCCEEDED, VERIFY_STARTED, VERIFY_SUCCEEDED, and
VERIFY_MISMATCH events around writer and verifier work. It also models the
important stop conditions: an ambiguous STARTED audit blocks writer range
I/O; an ambiguous terminal audit blocks further writer work/finalization;
ambiguous verifier STARTED audit blocks compare I/O; and ambiguous verifier
terminal audit blocks a VERIFIED/ready outcome.

### Why this is not yet an integration target

The file header explicitly identifies the coordinator as a TEST-ONLY
harness. It uses in-memory arrays and mantulRestoreFakeStore_(); its audit
helper calls f.store.appendAudit(), not either EVENT_ID index adapter public
entrypoint. The fake store is a separate idempotent audit model and is not a
production sink or runtime adapter.

The other reviewed layers reinforce the boundary:
- FactCompactionProductionRestoreSessionCore.gs is pure state-transition
  logic. Its header assigns persistence and range write/readback to a future
  separately reviewed runtime adapter.
- FactCompactionProductionRestoreRuntimeAdapterStage1.gs is explicitly a
  Script Properties/ScriptLock smoke-test adapter; it does not access audit
  sheets or restore sessions.
- FactCompactionProductionRestore.gs describes the implemented production
  restore surface as preflight plus isolated rehearsal only; production
  restore/promotion is intentionally not implemented there.
- FactCompactionProductionRestorePersistenceAuditContract.gs provides a
  fake persistence/audit store for contract tests, not a runtime caller.

### V19 decision

Result: CANDIDATE_BOUNDARY_IDENTIFIED — RUNTIME_INTEGRATION_STILL_ABSENT.
The cross-layer coordinator is the best existing place to specify and later
fake-test caller semantics, but it is not evidence that an operational caller
exists. The current EVENT_ID adapter must remain independent and uninvoked.

No synthetic production caller, new integration harness, adapter wiring, or
source/test modification was made. A future fake caller harness should only
be designed after the user explicitly confirms whether the EVENT_ID index is
intended to replace the fake audit-store abstraction at this coordinator
boundary, or is intended for a different event lifecycle.

### Required caller invariants if that boundary is approved

1. Persist the active batch/session before any range I/O, as the current
   session contract requires.
2. Require an explicitly acknowledged append terminal result before
   proceeding past an audit boundary.
3. If dispatch may have started, or the result is OUTCOME_UNKNOWN /
   COMMITTED_UNACKNOWLEDGED, stop the worker and preserve unresolved state;
   do not issue a second append or range operation.
4. Use only the adapter's read-only reconciliation entrypoint to inspect an
   uncertain append; reconciliation must never be treated as an append ACK or
   repair operation.
5. Keep the worker lease and active-batch state unresolved until an explicit,
   separately reviewed recovery decision proves the next transition safe.
6. Do not interpret automaticRetry:false as permission for a scheduler or
   operator to retry externally.

### Boundaries

Source/documentation review only. No Apps Script adapter runtime invocation,
spreadsheet/sink access, production or backup mutation, Maintenance Gate,
restore-writer, trigger, cache, deployment, or runtime permission request.
Candidate A2a Phase 4 remains FAIL_STOP; Phase 5/6 remain unauthorized;
production restore remains NOT READY.

## 7 December 2026 — EVENT_ID / restore lifecycle compatibility audit V20

V20 compared the EVENT_ID index adapter and Stage 2 canonical event identity
with the restore session, persistence/audit, writer/verifier coordinator,
and recovery contracts. This is a source/design-only audit. No application
source, adapter source, or tests were changed.

### 1. What is compatible

The EVENT_ID adapter is designed for the Stage 2 canonical event envelope.
It calls mantulAuditRT2Validate_ before its own spreadsheet/lock work and
stores the canonical envelope in the seven-column MANTUL_RESTORE_AUDIT
ledger. It offers exact replay verification, payload conflict detection,
bounded index lookup, explicit append acknowledgement, and read-only
reconciliation. These capabilities match the restore runtime design's
requirement for deterministic event identity, idempotent audit delivery,
and reconciliation after ambiguous delivery.

The restore persistence/audit fake already models the right high-level
ordering: metadata lock is not held while audit append runs; an uncertain
STARTED audit blocks range I/O; an uncertain terminal audit preserves an
unresolved operation; and an existing event with identical payload can be
recognized as a duplicate. The cross-layer fake coordinator applies the
same fail-closed policy to writer and verifier batches.

### 2. Concrete compatibility gap — event identity and sequence

The canonical Stage 2 event builder derives EVENT_ID from the tuple
(domain, operationId, sequence, eventType). It does not derive identity
from batchKey. The payload digest separately binds the canonical payload.

The cross-layer test coordinator currently derives its fake event ID from
(operationId, phase, batchKey) using the fake digest. It increments
auditSequence, but that counter is not part of stableKey and is not passed
to a Stage 2 event builder. Consequently the current coordinator fake proves
its own idempotency model, but does NOT prove compatibility with the real
Stage 2 EVENT_ID identity contract.

This is the main V20 finding. Simply replacing f.store.appendAudit() with
appendMantulRestoreAuditEventIndexedV1() would be unsafe: the caller must
first provide a stable Stage 2 event descriptor with a persisted sequence,
event type, actor, occurredAt, and canonical payload. An in-memory increment
or a newly generated timestamp on replay could produce a different event
envelope/payload and defeat exact reconciliation.

### 3. Required event lifecycle boundary

Operation-level operator authorization remains governed by the existing
Maintenance Gate / audited operator authorization path. The restore runtime
design explicitly requires this and does not authorize replacing it with
the EVENT_ID index adapter.

The restore-specific EVENT_ID stream should be limited to restore execution
events, with a stable descriptor per logical transition:

- Writer batch start: persist the active batch and immutable audit descriptor
  before calling the audit adapter; require explicit append ACK before any
  target range read/write for that batch.
- Writer batch completion: after exact range read-back and pure session
  confirmation are persisted, append the corresponding terminal event;
  do not prepare another batch, release the lease, or begin verification
  while its audit outcome remains ambiguous.
- Verifier batch start: persist the active verifier batch and immutable
  descriptor; require append ACK before backup/target compare I/O.
- Verifier batch result: persist the compare result, then append the exact
  success or mismatch event. A mismatch remains RECOVERY_REQUIRED even if
  its audit event is acknowledged; audit success never converts a mismatch
  into verification success.

Event types and payload schemas must be fixed by a future reviewed contract.
Do not silently reuse fake phase labels as production eventType values.

### 4. Sequence and descriptor persistence requirement

Before the audit adapter is called, the restore persistence envelope must
contain an immutable pending audit descriptor, including at least operation
ID, monotonically allocated sequence, eventType, actor identity from a
server-owned authorization context, occurredAt, canonical payload, and the
associated batch/verify key. The descriptor must survive worker restart and
be replayed byte-for-byte for read-only reconciliation.

The next sequence must not be advanced or reassigned while a prior event is
unresolved. The caller must distinguish an explicit pre-dispatch failure
from any result with appendAttempted=true, OUTCOME_UNKNOWN, or
COMMITTED_UNACKNOWLEDGED. For the latter states, stop; reconcile the same
descriptor only. Reconciliation is read-only, never an ACK, append, repair,
or permission to start a new event. automaticRetry=false is not an external
retry policy.

The current fake persistence envelope has session + workerLease and digest,
but does not yet define a pending Stage 2 audit descriptor/sequence field.
The current fake coordinator has an auditSequence counter, but it is not
persisted as a canonical Stage 2 event descriptor. This is an explicit
contract gap, not an adapter defect.

### 5. V20 decision

**Result: COMPATIBLE_CAPABILITY / CALLER_IDENTITY_CONTRACT_GAP.**

The EVENT_ID adapter is a suitable future transport/index for restore
execution events, but it cannot yet be safely substituted for the fake
appendAudit() abstraction. The missing bridge is a persistent immutable
Stage 2 event descriptor and sequence-allocation contract, plus explicit
mapping of writer/verifier lifecycle transitions to canonical event types.

Operation-level authorization remains separate. No existing operational
restore caller exists. The coordinator remains test-only. Runtime integration
remains absent and unauthorized.

### 6. V21 fake-only scope proposed

Before any runtime wiring, add a source-only/fake-only contract that:
1. Persists a pending audit descriptor before any adapter dispatch or range
   I/O, and reloads the exact descriptor after simulated worker restart.
2. Proves replay uses the identical operationId/sequence/eventType/actor/
   occurredAt/payload and therefore the same Stage 2 EVENT_ID and digest.
3. Proves a changed payload under the same identity is a conflict, not a
   second logical event.
4. Proves sequence allocation is monotonic, persisted, and blocked while a
   prior descriptor is unresolved.
5. Proves STARTED append ACK gates writer/verifier range I/O.
6. Proves ambiguous append never dispatches range I/O, never creates a new
   sequence, never releases the lease, and only invokes read-only
   reconciliation with the exact persisted descriptor.
7. Proves terminal audit ambiguity blocks next batch, lease release,
   verifier start, and any READY/VERIFIED disposition as applicable.
8. Proves acknowledged mismatch audit still leaves verifier state in
   RECOVERY_REQUIRED.
9. Proves operator AUTHORIZED/STARTED lifecycle remains outside this adapter
   and is not bypassed by a restore execution event.

No runtime caller or synthetic Apps Script caller should be created. Keep
the next stage in-memory/fake-only and preserve all existing test suites.

### Boundaries

No adapter runtime invocation, sink creation, spreadsheet read/write,
production/backup/FACT/Gate/restore-writer/trigger/cache/deployment access or
mutation, or runtime permission request. Candidate A2a Phase 4 remains
FAIL_STOP; Phase 5/6 remain unauthorized; production restore remains
NOT READY. No exactly-once or production-readiness claim.

## 7 December 2026 — Persisted Stage 2 audit descriptor contract V21

V21 implemented the V20 fake-only bridge as a separate pure contract:
`FactCompactionProductionRestoreEventDescriptorContract.gs`, with Node
runner `scripts/test-mantul-restore-persisted-stage2-audit-descriptor.js`.
The existing audit-index test runner now invokes this suite as part of CI.

The new contract composes only:
- the pure Stage 2 canonical event builder and fake digest;
- the in-memory restore persistence envelope/store contract;
- the in-memory Stage 2 audit sink and append/read-only reconciliation
  contract.

It does not load or invoke `MantulAuditEventIdIndexRuntimeAdapterV1.gs`,
does not create a sink, and does not instantiate Apps Script services.

### V21 checks

19 fake-only tests pass:
1. Pending descriptor uses Stage 2 operationId/sequence/eventType identity.
2. Pending descriptor is persisted in the restore envelope before dispatch.
3. Simulated worker restart reloads the exact descriptor.
4. Replay preserves timestamp, sequence, EVENT_ID and canonical envelope.
5. Changed payload under the same identity is detected as a digest conflict.
6. A second event is blocked while a descriptor is pending.
7. Sequence advances only after explicit acknowledgement.
8. The next event receives the next monotonic sequence after ACK.
9. ACK cannot clear a different descriptor.
10. Writer STARTED ACK gates range I/O.
11. Ambiguous STARTED preserves descriptor/lease and blocks range I/O.
12. Ambiguous reconciliation is read-only and reuses the exact descriptor.
13. An absent event remains OUTCOME_UNKNOWN and is not appended by reconcile.
14. Terminal ambiguity blocks next sequence and lease release.
15. Verifier STARTED ACK gates compare I/O.
16. Acknowledged mismatch remains RECOVERY_REQUIRED.
17. Operator authorization event types are excluded from this stream.
18. Descriptor tampering is rejected.
19. The allowed restore execution event types are explicit and bounded.

### Implementation detail / limitation

The new helper defines a future caller-boundary contract and a proposed
bounded event vocabulary: WRITER_BATCH_STARTED, WRITER_BATCH_SUCCEEDED,
VERIFY_BATCH_STARTED, VERIFY_BATCH_SUCCEEDED, VERIFY_BATCH_MISMATCH.
This vocabulary is only a fake contract proposal and is not approved
production schema or runtime wiring. Actor input is normalized by the Stage
2 builder; a future runtime caller must source actor identity from a
server-owned authorization context. The test does not prove persistence
atomicity, Apps Script concurrency, real adapter behavior, or production
readiness.

### Verification

GitHub Actions workflow #636 completed the pure audit-index and V21 tests
successfully and completed the source push to the isolated Apps Script test
project. This was source synchronization only; no function/adapter was
executed in Apps Script. Earlier V21 iterations exposed and corrected two
test-harness issues (VM realm object prototypes and the duplicate runner
assertion); the final branch-head workflow is the authoritative pass.

### V21 decision

**Result: FAKE_DESCRIPTOR_CONTRACT_PASS — RUNTIME_CALLER_ABSENT.**

The Stage 2 event identity, descriptor persistence, replay, sequence
reservation, append-ACK gates, and read-only reconciliation boundaries are
now represented by fake-only tests. The actual restore coordinator still
uses its own fake appendAudit() helper; no production caller exists and no
adapter integration has been performed.

### Boundaries

No EVENT_ID adapter runtime invocation, sink creation, spreadsheet read/write,
production/backup/FACT/Gate/restore-writer/trigger/cache/deployment access or
mutation, or runtime permission request. Candidate A2a Phase 4 remains
FAIL_STOP; Phase 5/6 remain unauthorized; production restore remains
NOT READY. No exactly-once or production-readiness claim.

## 7 December 2026 — V22 adversarial persisted descriptor / coordinator-boundary contract

### Scope and implementation
Added a separate fake-only V22 contract and isolated Node VM runner:
- `FactCompactionProductionRestoreV22AdversarialCoordinatorContract.gs`
- `scripts/test-mantul-restore-v22-adversarial-coordinator.js`
- Wired the runner into `scripts/test-mantul-audit-event-id-index-contract.js`.

The contract exercises Stage 2 descriptor identity and fake persistence/sink behavior against a coordinator-shaped active-batch and lease state. It covers writer STARTED/terminal sequence progression, multiple batches, exact active-batch binding, descriptor tampering, persistence failure before/after apply, restart replay, append ambiguity followed by read-only reconciliation, absent-event reconciliation, lease/active-batch blockers, verifier STARTED/success/mismatch, recovery-required preservation, unresolved-state blocking, operator-event exclusion, and operation binding.

### Final verification
- V22 fake-only adversarial contract: **15/15 PASS**.
- Full existing design / orchestration / append / reconciliation / preflight / config / V21 descriptor test chain: PASS.
- Workflow #645 / run `47841865734`: **SUCCESS**.
  https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47841865734
- The workflow pushed source to the isolated Apps Script test project. This was source synchronization only; no Apps Script function or adapter was executed.
- V22 contract commit: `1d71f1b248a98ca5e7b26bda0d8e138257476ec8`.
- V22 runner commit: `01e3338a0f011fc3ee16bf7659c3fc572220818a`.
- V22 active-batch binding hardening: `de75b779ec04c6be3d0b678fc888ea701c1a36f4`.
- V22 final test correction: `2ea3da0530674267bd1a14a7ced01eaa5dc8fdf7`.

### Adversarial correction
The first integrated CI attempt exposed that ACK must be applied to the returned pending session, not the pre-prepare session. The test helper was corrected to acknowledge the exact session that owns the pending descriptor. A second review tightened V22 preparation so a descriptor cannot be prepared against a batch different from the current active batch. Final 15/15 suite passes.

### Explicit limitation — do not overstate integration
V22 is a coordinator-boundary contract using coordinator-shaped in-memory state; it does **not yet invoke the existing full cross-layer writer/verifier coordinator functions** as one composed lifecycle. It therefore does not close the V20 runtime-caller gap or prove end-to-end coordinator integration. The existing cross-layer coordinator still uses its fake `appendAudit()` path, not the Stage 2 descriptor contract or EVENT_ID runtime adapter. The next stage must compose the actual pure coordinator functions with this descriptor contract in a new fake-only runner, without creating an operational caller or touching runtime services.

### Boundaries and status
No EVENT_ID runtime adapter invocation, Apps Script service execution, sink creation, spreadsheet/range I/O, Script Properties, real locks, production/backup/FACT/Gate/restore writer, trigger, deployment, or runtime permission changes. No exactly-once claim. Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized; production restore **NOT READY**.


## 7 December 2026 — V23 actual cross-layer coordinator / Stage 2 descriptor composition

### Scope
V23 invokes the existing pure functions in
`FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs` for writer
and verifier orchestration. Its audit callback is replaced only inside the
Node VM by a fake bridge that uses the V21 persisted Stage 2 descriptor
builder, fake persistence envelope, and in-memory read-only reconciliation
sink. No Apps Script service or operational adapter is called.

Added:
- `FactCompactionProductionRestoreV23ActualCoordinatorDescriptorContract.gs`
- `scripts/test-mantul-restore-v23-actual-coordinator-descriptor.js`
- CI wiring in `scripts/test-mantul-audit-event-id-index-contract.js`.

### Final verification
V23: **6/6 PASS**. Existing consolidated test chain also passed.
Workflow #655 / run `47845067534`: **SUCCESS**:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47845067534

The workflow's final step synchronized source to the isolated Apps Script test
project only. No Apps Script function or adapter was executed.

Final V23 contract commit: `769442b490b9d011ad295e78693097555d330f98`.
Final V23 runner/count commit: `528c3ab597e1035300aad6ba3d2b9d767364643d`.

### What V23 actually proved
1. The actual writer coordinator can use persisted Stage 2 descriptors for
   STARTED and terminal events. Its terminal writer receipt remains available
   after the active batch is cleared, so the bridge binds the terminal event
   to `lastBatchReceipt`.
2. A writer STARTED append ambiguity persists the exact descriptor before
   range I/O; range I/O remains zero. After simulated restart, read-only
   reconciliation finds the same event and does not append again.
3. A definite no-write result leaves the pending descriptor and active batch
   intact, with no writer range I/O.
4. A verifier STARTED append ambiguity persists the descriptor and stops
   before compare I/O. The exact event can be reconstructed and reconciled
   read-only after simulated restart.
5. The actual verifier mismatch state remains `RECOVERY_REQUIRED`; the
   coordinator does not promote it to ready.

### V23 integration gap — explicit finding, not hidden
The actual verifier coordinator clears `verifierSession.activeBatch` inside
`mantulProdRestoreVerifyCompareBatch_()` before it calls the terminal audit
callback for `VERIFY_SUCCEEDED` or `VERIFY_MISMATCH`. Unlike the writer
session, the verifier session does not retain a durable `lastBatchReceipt`
or equivalent immutable completed-batch descriptor. The callback receives
only `phase` and `batchKey`, so the bridge cannot reconstruct and bind the
terminal descriptor from persisted state.

The V23 fake bridge therefore fails closed for verifier terminal events:
- successful compare stops at `VERIFY_TERMINAL_AUDIT`;
- mismatch remains `RECOVERY_REQUIRED` and stops at `MISMATCH_AUDIT`;
- no verifier terminal descriptor is appended;
- coordinator marks `auditAmbiguous=true`, a conservative blocker, even
  though the missing batch descriptor is detected before an audit dispatch.

This is a real state-contract gap in the existing pure coordinator, not a
failure of the EVENT_ID index adapter. Do not patch around it with an
in-memory-only cache: that would not survive worker restart and would not
prove persisted identity binding.

### Next stage — V24
Design and test a durable immutable verifier batch receipt/descriptor that is
stored in the verifier session before compare I/O and remains available after
the compare transition clears `activeBatch`. Bind terminal success/mismatch
events to that exact persisted descriptor, including mismatch evidence.
Test restart, persistence ambiguity, append ambiguity, and exact replay.
Only after the state contract is explicitly reviewed should the verifier core
or coordinator be changed. Keep V24 fake-only and do not wire the real
EVENT_ID runtime adapter.

### Boundaries and status
No EVENT_ID adapter invocation, Apps Script service execution, sink creation,
real spreadsheet/range I/O, Script Properties, real locks, production/backup/
FACT/Gate/restore writer, trigger, deployment, or runtime permission changes.
All range I/O in V23 is in-memory fake data. No exactly-once claim.
Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized;
production restore **NOT READY**.


## 7 December 2026 — V24 durable verifier batch receipt design contract

### Scope
Added a separate fake-only design contract and Node VM runner:
- `FactCompactionProductionRestoreV24DurableVerifierBatchReceiptContract.gs`
- `scripts/test-mantul-restore-v24-durable-verifier-batch-receipt.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`.

V24 invokes the actual pure verifier `mantulProdRestoreVerifyPrepareBatch_()`
and `mantulProdRestoreVerifyCompareBatch_()` functions. It wraps their
in-memory state transitions with a versioned immutable receipt contract. No
verifier core/coordinator source was modified.

### Receipt design
- Before compare, snapshot the exact active verifier batch into
  `pendingBatchReceipt`, including operation/session binding, sheet IDs,
  range, columns, batch key, canonical body and digest.
- Persist the verifier session with that pending receipt before compare I/O.
- After compare clears `activeBatch`, finalize an immutable
  `lastBatchReceipt` retaining the exact original batch identity.
- Successful terminal receipt records `VERIFIED`.
- Mismatch terminal receipt records canonical mismatch evidence and digest,
  while verifier phase remains `RECOVERY_REQUIRED`.
- A terminal event payload can be constructed only from a valid terminal
  receipt; it binds batch identity, outcome, mismatch evidence and receipt
  digest.
- Worker restart can reload and validate both pending and terminal receipts.

### Final verification
V24: **13/13 PASS**.
Workflow #663 / run `47846393420`: **SUCCESS**:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47846393420

The workflow synchronized source to the isolated Apps Script test project
only. It did not execute any Apps Script function or runtime adapter.

Final V24 contract commit: `ee4ab85756864a2b673394fbb1e0bed0ba5e6711`.
V24 runner count/schema commits: `99a6de7cd80a3fe5fc8fb4dc99228b82d2540a5f`
and `4bd7909cc99de75a2795b0062020f7f5cdf3ccd5`.

### Test-harness corrections
The first CI run revealed the runner needed to load the canonical restore
schema constants before invoking the verifier core. A later run exposed an
incorrect receipt-digest verification order: the receipt digest includes the
canonical receipt field, while the canonical receipt itself excludes both
self-referential fields. The runner load order and digest validation were
corrected; final 13/13 passed. No verifier or coordinator production source
was altered to make the tests pass.

### Limitations
V24 is a durable receipt state contract around the pure verifier prepare and
compare functions. It has not yet been composed into the actual cross-layer
coordinator's persistence/audit lifecycle. It does not prove Apps Script
concurrency, real persistence atomicity, or runtime integration. It does not
close the V23 coordinator terminal-event gap yet.

### Next stage — V25
Compose the V24 pending/terminal receipt transitions with the actual pure
cross-layer verifier coordinator in a dedicated fake-only runner:
- persist pending receipt before compare;
- use the exact terminal receipt after compare clears activeBatch;
- create Stage 2 `VERIFY_BATCH_SUCCEEDED` and
  `VERIFY_BATCH_MISMATCH` events from terminal receipt payloads;
- test persistence failures before/after apply, append ambiguity,
  restart/reconciliation, mismatch recovery blockers, and sequence rules.
If coordinator transition ordering cannot safely accommodate receipt
persistence, document the mismatch before changing coordinator/core source.
Do not wire the real EVENT_ID adapter.

### Boundaries and status
No EVENT_ID adapter invocation, Apps Script service execution, sink creation,
real spreadsheet/range I/O, Script Properties, real locks, production/backup/
FACT/Gate/restore writer, trigger, deployment, or runtime permission changes.
All V24 persistence is fake in-memory serialization; all compare matrices are
in-memory. No exactly-once claim. Candidate A2a Phase 4 remains **FAIL_STOP**;
Phase 5/6 unauthorized; production restore **NOT READY**.


## 7 December 2026 — V25 actual verifier coordinator + durable receipt composition

### Scope
V25 adds a fake-only composition around the actual pure cross-layer verifier
coordinator:
- `FactCompactionProductionRestoreV25ActualCoordinatorDurableVerifierReceiptContract.gs`
- `scripts/test-mantul-restore-v25-actual-coordinator-durable-verifier-receipt.js`
- CI wiring in `scripts/test-mantul-audit-event-id-index-contract.js`.

The runner invokes the actual
`mantulProdRestoreCrossLayerRunVerifier_()`, which in turn invokes the
existing pure verifier prepare/compare transitions. Only the audit callback
is replaced by a fake bridge. Persistence is the existing in-memory fake
envelope/store and audit is the in-memory fake reconciliation sink.

### Persistence-size finding and design refinement
The first V25 composition attempt exceeded the existing
`MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_` limit of **8,000 characters**.
This exposed a practical constraint: persisting a full batch snapshot,
canonical copy, terminal copy, and Stage 2 payload copy in the combined
writer/verifier envelope duplicates the same identity too many times.

V25 therefore uses a compact durable receipt projection, aligned with V24
receipt semantics:
- operationId and verifySessionId;
- batchKey, binding fingerprint, sheet name;
- backup/target sheet IDs, columns, exact start/end rows;
- canonical digest of the complete identity projection;
- terminal outcome and mismatch evidence/digest;
- terminal receipt digest.

The full batch is checked against the active batch before the compact
projection is persisted. The terminal event carries compact identity and
receipt/mismatch digests rather than another full nested copy. The 8,000
character envelope limit is unchanged. This V25 projection does not call
V24's standalone receipt builder; it reuses V24 canonical/digest primitives
and applies the same pending/terminal binding rules in a compact form.

### V25 final verification
**10/10 fake-only tests passed.**

Workflow #675 / run `47848519218`: **SUCCESS**:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47848519218

The V25 test report confirms:
- actual cross-layer verifier coordinator invoked;
- actual pure verifier prepare/compare invoked;
- compact V24-aligned receipt semantics and Stage 2 descriptor lifecycle;
- fake persistence and fake sink only;
- no runtime adapter, Apps Script services, spreadsheet access, production/
  backup/Gate access, deployment, Phase 5/6, or exactly-once claim.

V25 test coverage:
1. Actual verifier coordinator success emits STARTED and terminal success
   events from durable receipts, with monotonic acknowledged sequence.
2. Actual verifier mismatch emits a terminal mismatch event bound to
   mismatch evidence/digest and remains `RECOVERY_REQUIRED`.
3. STARTED append ambiguity leaves the pending receipt and Stage 2 descriptor
   persisted; compare I/O is blocked; read-only reconciliation does not append.
4. Terminal append ambiguity leaves the terminal receipt and pending event
   descriptor persisted; read-only reconciliation reuses the same event.
5. Absent terminal event reconciliation returns unknown without append/ACK.
6. Pending receipt persistence failure before apply blocks compare.
7. Pending receipt persistence ambiguity after apply blocks compare.
8. Terminal receipt persistence failure prevents terminal event dispatch;
   coordinator remains conservatively audit-ambiguous.
9. No next batch or sequence advancement while terminal descriptor unresolved.
10. ACK of a mismatch event does not promote verifier or recovery readiness.

Final V25 composition contract commit:
`d2a206749cf8c8cf3cafd29ad3ca579722899a8e`.
Compact projection refinement:
`6f604da7a40e49085e141e5aaac124f69e262121`.
Final metadata accuracy and runner commits:
`86720ed38ab62c269e5b03d6663d5789eaa999ef`,
`7d9910be308b0459240a1336d5b40b5a56b652b4`.

### Limitations / remaining boundary
V25 proves a fake-only composition of the actual pure coordinator with a
compact durable receipt projection and Stage 2 descriptors. It does not
prove real Apps Script property atomicity, ScriptLock concurrency, Sheets
read/write behavior, actual EVENT_ID adapter integration, or production
runtime safety. The bridge is a test harness, not an operational caller.
Read-only reconciliation is exercised against the fake sink; no automatic
append retry is introduced.

### Next stage — V26
Before any real runtime adapter integration, perform an adversarial
persistence/restart audit of V25's compact projection:
- validate compact receipt fields and digest after reload, including type
  mutations, identity swaps, cross-operation/session binding and replay;
- simulate worker restart by rebuilding from the serialized envelope only;
- verify event descriptor payload binds the same receipt digest after reload;
- exercise before/after-apply persistence ambiguity at each boundary;
- prove no next batch, lease release, or sequence advance while either
  pending receipt or pending audit descriptor is unresolved;
- verify receipt/envelope size headroom at the 8,000-character cap with
  explicit measured lengths, without increasing the cap.
Do not wire the real EVENT_ID adapter or modify operational caller source.

### Boundaries and status
No EVENT_ID adapter runtime invocation, Apps Script service execution,
real sink, real spreadsheet/range I/O, Script Properties, real locks,
production/backup/FACT/Gate/restore writer, trigger, deployment, or permission
changes. All data and range operations were fake/in-memory. No exactly-once
claim. Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized;
production restore **NOT READY**.


## 7 December 2026 — V26 adversarial reload, receipt binding, and envelope-size audit

### Scope
Added a fake-only adversarial contract and Node VM runner:
- `FactCompactionProductionRestoreV26AdversarialReloadReceiptAuditContract.gs`
- `scripts/test-mantul-restore-v26-adversarial-reload-receipt-audit.js`
- Wired the V26 runner into `scripts/test-mantul-audit-event-id-index-contract.js`.

V26 builds on the V25 actual pure cross-layer verifier coordinator composition. It does not modify operational caller source or invoke the runtime EVENT_ID adapter.

### Coverage
The V26 suite contains **9 adversarial tests**:
1. Reconstruct terminal verifier state from the serialized envelope only, rebuild the exact pending Stage 2 descriptor, and reconcile read-only without a second append.
2. Reconstruct STARTED ambiguity from the serialized envelope and retain the exact active batch/pending receipt identity.
3. Reject operation, verifier-session, batch, row-range, target-sheet, and sheet-name identity swaps.
4. Reject type mutations and digest/outcome tampering.
5. Reject mismatch evidence and mismatch digest swaps while retaining `RECOVERY_REQUIRED`.
6. Reject Stage 2 descriptor payload receipt-digest tampering after reload.
7. Reject serialized envelope receipt tampering through envelope checksum validation.
8. Confirm unresolved pending descriptor retains sequence and active batch state.
9. Measure serialized envelope lengths at persistence checkpoints for both successful and mismatch verifier paths against the unchanged 8,000-character cap.

### Verification
Workflow #680 / run `47849838177`: **SUCCESS**  
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47849838177

The CI job confirms:
- pure audit/index contract test step: SUCCESS;
- V26 fake-only suite: SUCCESS (9/9);
- isolated Apps Script source synchronization step: SUCCESS.

The V26 runner emits measured checkpoint counts, maximum serialized envelope length, final envelope length, and the unchanged 8,000-character limit in its test report. The workflow log values are not duplicated into this journal because the available GitHub fetch response exposes job status but not the job log body.

### Findings and limitations
- Serialized-envelope reload reproduces the pending receipt and Stage 2 descriptor binding in the fake persistence model.
- Read-only reconciliation uses the rebuilt exact event and does not issue a second append.
- Receipt and envelope tampering are rejected by the corresponding digest/canonical checks.
- V26 size assertions pass for the exercised success and mismatch fixtures without increasing the 8,000-character limit.
- This is not proof of Apps Script property atomicity, real worker restart semantics, ScriptLock concurrency, Sheets behavior, or runtime adapter integration.
- The fake sink and fake persistence remain test harnesses only; no exactly-once claim is made.

### Boundaries and status
No runtime adapter invocation, Apps Script service execution, real sink, spreadsheet/range I/O, Script Properties, real locks, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission change. Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized; production restore **NOT READY**.


## 8 December 2026 — V27 lifecycle interlock audit

### Scope
Audit-only, fake/source-contract review on `restore-runtime-stage1-isolated`.
No operational coordinator source was changed. No EVENT_ID runtime adapter,
Apps Script service, spreadsheet, real sink, Script Properties, real lock,
production/backup/FACT/Gate resource, trigger, or deployment was invoked.

### Files
- Added `FactCompactionProductionRestoreV27LifecycleInterlockAuditContract.gs`.
- Added `scripts/test-mantul-restore-v27-lifecycle-interlock-audit.js`.
- Wired V27 audit runner into `scripts/test-mantul-audit-event-id-index-contract.js`.

### Audit findings
V27 is designed to pass only when the expected gaps are detected. The review
identifies:
1. The core writer lease-release helper checks unresolved `activeBatch`, but
   does not itself bind release to coordinator-level `pendingAuditDescriptor`
   or `auditAmbiguous` state.
2. The actual cross-layer verifier loop calls the legacy
   `mantulProdRestoreCrossLayerAudit_` callback. Stage 2 descriptor creation,
   acknowledgement, and sequence persistence are injected by the V25 fake
   bridge, not natively owned by the coordinator.
3. No native coordinator read-only resume/reconciliation entry point for a
   pending Stage 2 descriptor was found.
4. The legacy audit callback increments an in-memory audit counter and writes
   a fake audit record; it does not persist the Stage 2 descriptor/sequence.
5. The fake property store serializes saves under one in-memory lock. The
   envelope helper rejects a stale expected revision, but the fake store does
   not model a concurrent stale-writer/CAS race.

### ACK persistence and revision interpretation
The native coordinator does not yet own the Stage 2 ACK lifecycle, so ACK
persistence ambiguity is not proven at the native coordinator boundary.
The V25 bridge's fake append/reconciliation behavior is not a substitute.
The pure envelope helper rejects a mismatched expected revision; this is
useful validation but not proof of real Script Properties atomicity or
concurrent revision conflict handling.

### Verification
V27 runner: **6/6 source-contract checks passed** and all five expected gap
findings were detected. CI #683 (contract), #684 (runner), and #685 (CI hook)
all completed **SUCCESS**. The workflow's Node test step passed. The workflow
also synchronized source to the isolated Apps Script test project; it did not
execute an Apps Script function or deploy the project.

### Status
V27 is an audit milestone, not an integration milestone. No source-level
operational fix was made because the native coordinator lacks a safe
read-only resume boundary and descriptor ownership contract. Candidate A2a
Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
`NOT READY`. No exactly-once claim.


## 8 December 2026 — V27 lifecycle interlock audit

### Scope
Added an audit-only source-contract review and Node VM runner:
- `FactCompactionProductionRestoreV27LifecycleInterlockAuditContract.gs`
- `scripts/test-mantul-restore-v27-lifecycle-interlock-audit.js`
- Wired V27 into `scripts/test-mantul-audit-event-id-index-contract.js`.

V27 does not modify the operational coordinator, legacy audit callback, or EVENT_ID adapter. It detects and reports known lifecycle gaps rather than converting them into a false pass.

### Audit findings
1. Worker lease release validates only the writer session's active batch; it is not directly bound to coordinator-level pending audit descriptor / audit ambiguity.
2. The actual verifier loop still uses the legacy audit callback. Stage 2 descriptor preparation and ACK are supplied by the V25 test bridge only.
3. There is no native coordinator-level read-only resume/reconciliation entrypoint for a persisted pending descriptor.
4. The legacy audit callback uses fixture-local sequence/key behavior and does not persist the Stage 2 descriptor or next sequence.
5. ACK persistence ambiguity is not proven by native coordinator integration; the V25 bridge remains a fake-only composition.
6. Revision helper rejects stale expected revisions, but fake store serialization does not model a concurrent stale-writer CAS race.

### Verification
- V27 audit contract: 6 source-contract checks.
- Workflow #683 / run `47945002908`: pure Node audit test step SUCCESS.
- Workflow #684 / run `47945008500`: pure Node audit test step SUCCESS.
- The full workflow may still be completing the isolated source synchronization step. That step is not Apps Script execution or deployment.

### Decision
V27 is an **audit with findings**, not a lifecycle safety pass. Native coordinator integration remains absent. Do not patch operational source merely to hide these findings. A separate coordinator-owned descriptor/reconciliation/ACK state-machine design review is required before another fake-only implementation stage.

### Boundaries and status
No runtime adapter invocation, Apps Script function execution, real sink, spreadsheet/range I/O, Script Properties, real locks, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission changes. Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized; production restore **NOT READY**. No exactly-once claim.


## 8 December 2026 — V28 proposed native coordinator boundary design

### Purpose
Translate V27's five native-integration gaps into an executable, isolated
boundary model before proposing any operational coordinator change.

### Files
- Added `FactCompactionProductionRestoreV28NativeCoordinatorBoundaryDesignContract.gs`.
- Added `scripts/test-mantul-restore-v28-native-coordinator-boundary-design.js`.
- Wired the V28 runner into `scripts/test-mantul-audit-event-id-index-contract.js`.

### Proposed invariants under test
1. Pending descriptor blocks range I/O, compare I/O, next-batch progression,
   and lease release.
2. Audit ambiguity independently blocks those same transitions.
3. The immutable descriptor is persisted before any protected I/O.
4. ACK must match the exact pending descriptor.
5. Sequence advances only after exact ACK state transition.
6. Read-only reconciliation never appends and never acknowledges.
7. Exact reconciliation preserves the pending descriptor pending a separate
   persisted ACK transition.
8. If sink ACK is followed by metadata persistence ambiguity, persisted
   pending state continues to block progression.
9. A compare-and-swap revision store rejects the second stale writer.
10. Lease release requires no active batch.
11. Next batch requires the previous batch to be terminal.

### Interpretation
This is a proposed pure model, not an implementation in the actual
cross-layer coordinator. The CAS fake is an abstract single-process
compare-and-swap model; it does not prove Apps Script Script Properties,
ScriptLock, or distributed concurrency semantics. The descriptor fields
in this model are illustrative and do not replace Stage 2 canonical event
construction.

### Verification
V28 CI status is pending until the runner commit workflow succeeds. Do not
treat the model passing as native integration or production readiness.

### Boundaries
No operational coordinator source changed. No EVENT_ID adapter invocation,
Apps Script service, real sink, spreadsheet, Script Properties, real lock,
production/backup/FACT/Gate/restore writer, trigger, deployment, or permission
change. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore `NOT READY`. No exactly-once claim.


### V28 harness correction
The initial V28 CI runs (#691–#696) were red because four override test
cases called the state factory without its trailing underscore. The CI log
isolated this to test harness symbol resolution; the invariant model itself
was not changed. Corrected the call sites in commit
`babeb04d6e1aaad8683bd5f14bb257aa7ffd347b`. The full suite's Node test step and isolated source synchronization both
completed successfully in workflow #697:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47945512861
Final workflow conclusion: **SUCCESS**. Source synchronization did not execute
an Apps Script function or deploy the project.


## 8 December 2026 — V29 source-to-contract mapping

### Scope
Static review only on `restore-runtime-stage1-isolated`. Mapped V28
proposed boundary invariants to the actual session core, independent verifier
core, cross-layer coordinator, persistence envelope helpers, Stage 2 event
descriptor primitives, and V25 fake bridge. No operational coordinator
source changed.

### Findings
1. Writer lease release checks only `activeBatch`; it has no coordinator
   pending-descriptor or audit-ambiguity input.
2. Writer and verifier batch preparation are session-core functions and do
   not know coordinator audit state.
3. Verifier compare clears `activeBatch` on terminal success and mismatch.
   Durable terminal receipt is added by V25's injected test bridge, not the
   native verifier core.
4. The actual cross-layer coordinator calls legacy
   `mantulProdRestoreCrossLayerAudit_`, which increments an in-memory
   `auditSequence` and appends to its fake audit store. It does not invoke
   Stage 2 descriptor prepare/ack.
5. The coordinator persistence helper stores session and worker lease in a
   revisioned envelope, but derives the expected revision from a fresh
   store read at save time. It does not bind the worker's originally loaded
   revision to its state transition; stale-state overwrite remains a design
   concern.
6. The fake metadata store serializes operations under one in-memory lock;
   this is not real Apps Script concurrency/CAS proof.
7. No native cross-layer read-only resume/reconciliation entrypoint was found.
8. Stage 2 descriptor primitives exist, but native coordinator ownership
   and invocation are absent. V25 is a fake-only injected bridge.

### V29 artifacts
- Added `scripts/test-mantul-restore-v29-source-to-contract-mapping.js`
  with 11 static source assertions.
- Wired it into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V29_HANDOFF.md`.

### Decision
No runtime integration. The minimum future design must define persisted
coordinator audit state, writer/verifier interlocks, durable verifier terminal
receipt, Stage 2 prepare/ack/read-only reconcile, and caller-observed revision
token semantics. Keep the operational coordinator unchanged until that
contract is reviewed.

### Verification
V29 CI status pending at journal preparation; update this entry only after
the Node runner and CI hook workflow have completed.

### Boundaries
No adapter runtime invocation, Apps Script service/function execution,
spreadsheet/range I/O, Script Properties, real locks/sink, production/backup/
FACT/Gate/restore writer, trigger, deployment, or permission changes.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V30 persisted coordinator audit-state schema

### Scope
Proposed schema and pure transition model only. No operational coordinator
source was modified or executed.

### Schema
Proposed envelope-owned `coordinatorAudit` state:
- schemaVersion, nextSequence;
- immutable pendingDescriptor;
- appendState (NONE, PREPARED, DISPATCH_MAY_HAVE_STARTED,
  SINK_ACK_OBSERVED, RECONCILIATION_EXACT, ACK_PERSISTED);
- auditAmbiguous;
- lastAcknowledged identity;
- pendingTerminalReceipt.

A load token carries operationId and the exact caller-observed revision.
Every commit compares that revision. Conflict means reject, reload, inspect;
never silently rebase stale in-memory state.

### Transition rules
- Persist descriptor before dispatch or protected range/compare I/O.
- Persist possible-dispatch state before crossing append boundary.
- Verified sink ACK and metadata ACK are separate persisted transitions.
- Read-only reconciliation never appends and does not itself ACK.
- Exact reconciliation still requires a separate persisted ACK transition.
- Pending descriptor/ambiguity blocks range I/O, compare I/O, next batch,
  and lease release.
- Verifier terminal receipt is persisted before terminal audit and retained
  across clearing activeBatch.

### Artifacts
- Added `FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs`.
- Added `scripts/test-mantul-restore-v30-persisted-coordinator-audit-state.js`.
- Wired V30 runner into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V30_HANDOFF.md`.

### Verification
15/15 fake-only assertions passed. Workflow #711 / run `47946234842`:
**SUCCESS**, including isolated source synchronization. The workflow ran Node
tests and pushed source to the isolated Apps Script test project only; no Apps
Script function was executed and no deployment occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47946234842

### Limitations
The CAS store is a single-process fake, not proof of Apps Script Script
Properties atomicity, ScriptLock behavior, or cross-execution CAS. The model
does not call the Stage 2 builder or adapter and is not wired into the
operational coordinator. Terminal receipt persistence is modeled; complete
terminal descriptor/ACK linkage remains a future test gate.

### Boundaries
No adapter invocation, Apps Script function/service execution, real sink,
spreadsheet/range I/O, Script Properties, real locks, production/backup/FACT/
Gate/restore writer, trigger, deployment, or permission changes.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V31 adversarial persisted-state reload audit

### Scope
Fake-only adversarial model layered over the V30 proposal. No operational
coordinator source was changed.

### Coverage
Added serialization/reload checks, tamper rejection for event identity,
sequence, batch key and canonical envelope, corrupt JSON and inconsistent
state rejection, before-write and after-write persistence cut-points, stale
revision-token rejection after unknown commit, terminal receipt binding,
ACK sequence roundtrip, and the existing 8,000-character limit.

Descriptor integrity uses a deterministic canonical seal in this test model;
it is not cryptographic and does not replace Stage 2 descriptor digest
verification. The size check measures the proposed model object, not the
complete production envelope with real session and lease fields.

### Artifacts
- Added `FactCompactionProductionRestoreV31AdversarialReloadContract.gs`.
- Added `scripts/test-mantul-restore-v31-adversarial-reload.js`.
- Wired V31 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V31_HANDOFF.md`.

### Verification
All 15/15 V31 fake-only tests passed in workflow #719 / run `47946550614`.
The Node suite and isolated Apps Script source synchronization succeeded;
no Apps Script function was executed and no deployment occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47946550614

Review note: V30's generic state validator does not independently recompute
Stage 2 descriptor identity. V31 adds a deterministic test-only canonical seal
to catch tampering in its model, but this is not cryptographic and does not
replace Stage 2 descriptor rebuild/digest verification. Combined real
production-envelope size remains unproven.

### Boundaries
Fake-only; no adapter invocation, Apps Script function/service execution,
real sink, spreadsheet/range I/O, Script Properties, real locks, production/
backup/FACT/Gate/restore writer, trigger, deployment, or permission changes.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V32 Stage2 descriptor and envelope composition

### Scope
Composed the actual pure Stage 2 event/descriptor builder and rebuilder with
the actual persistence envelope builder/parser in a single Node VM fake-only
contract. No operational coordinator was modified.

### Artifacts
- Added `FactCompactionProductionRestoreV32Stage2EnvelopeCompositionContract.gs`.
- Added `scripts/test-mantul-restore-v32-stage2-envelope-composition.js`.
- Wired V32 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V32_HANDOFF.md`.

### Checks
Descriptor creation/rebuild after reload, EVENT_ID and payload digest,
sequence/event-type/batch binding, envelope digest tampering, coordinator /
Stage2 pending identity and sequence alignment, ACK clearing, next sequence,
terminal receipt coexistence, and actual serialized envelope length against
the existing 8,000-character cap.

### Findings
An omitted empty `pendingEventId` is not equivalent to explicit null under
the fail-closed validator; V32 schema now makes it explicit. V30's proposed
transition model also has a lifecycle issue: after `ACK_PERSISTED`, its
prepare guard only accepts `appendState === NONE`, potentially preventing
the next event after a successful ACK. This must be fixed in a follow-up
design contract before operational integration.

### Verification
All 14/14 V32 fake-only tests passed in workflow #729 / run `47947076488`.
Node suite and isolated Apps Script source synchronization both succeeded;
no Apps Script function execution or deployment occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47947076488
Measured combined envelope sample: 2,191 characters of the existing 8,000
character limit. This is representative, not a maximum-size proof.

### Boundaries
Pure/fake-only. No operational coordinator, adapter invocation, Apps Script
function/service execution, real sink, spreadsheet/range I/O, Script Properties,
real locks, production/backup/FACT/Gate/restore writer, trigger, deployment,
or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V33 ACK_PERSISTED next-event lifecycle refinement

### Scope
Refined the V30 proposed transition model and composed it with the actual
pure Stage 2 descriptor prepare/ack/rebuild functions and actual persistence
envelope builder/parser. Fake-only; no operational coordinator change.

### Change
The V30 prepare guard now accepts either `appendState === NONE` or
`appendState === ACK_PERSISTED`, provided there is no pending descriptor and
`auditAmbiguous === false`. Preparing the next event changes state back to
`PREPARED` and retains `lastAcknowledged`. Pending, ambiguous, dispatching,
sink-ACK-observed, and reconciliation states remain blocked.

### Artifacts
- Refined `mantulRestoreV30Prepare_` in
  `FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs`.
- Added `FactCompactionProductionRestoreV33AckPersistedNextEventContract.gs`.
- Added `scripts/test-mantul-restore-v33-ack-persisted-next-event.js`.
- Wired V33 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V33_HANDOFF.md`.

### Verification
V33 passed 12/12 assertions and complete workflow #739 / run
`47947848897` concluded **SUCCESS**, including isolated Apps Script source
synchronization. No Apps Script function was executed and no deployment
occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47947848897

### Boundaries
Fake-only; no adapter invocation, Apps Script function/service execution,
real sink, spreadsheet/range I/O, Script Properties, real locks, production/
backup/FACT/Gate/restore writer, trigger, deployment, or permission changes.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V34 coordinator audit-state envelope bridge

### Finding
V33's persistence composition passed `coordinatorAudit` as an extra top-level
input to the actual envelope builder. The builder serializes only its defined
envelope fields, so that extra property was not included. V33 reload assertions
proved Stage 2 descriptor/sequence restoration, but did not prove durable
round-trip of the complete V30 coordinator ACK state.

### Change
Added a fake-only envelope bridge that embeds V30 `coordinatorAudit` in the
serialized session as `coordinatorAuditState`, extracts it on reload, and
validates both state owners:
- Stage 2 `pendingAuditDescriptor` must match V30 `pendingDescriptor`.
- Stage 2 `nextAuditSequence` must match V30 `nextSequence`.
- Legacy envelopes without coordinator audit state and mismatched owner states
  fail closed.

### Artifacts
- `FactCompactionProductionRestoreV34CoordinatorAuditEnvelopeBridgeContract.gs`
- `scripts/test-mantul-restore-v34-coordinator-audit-envelope-bridge.js`
- V34 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V34_HANDOFF.md`

### Verification
V34 passed **8/8** fake-only assertions. Workflow #747 / run
`47948382186` concluded **SUCCESS**, including the full Node fake-only suite
and source synchronization to the isolated Apps Script test project. No Apps
Script function was executed; no deployment occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47948382186

The first V34 runner attempt exposed a harness input-shape mismatch between a
V30 load token and a raw snapshot. The bridge was corrected to accept both;
the final #747 run passed.

### Remaining gates
V34 is a proposed persistence mapping contract, not operational coordinator
integration. It does not prove Apps Script Properties atomicity, real
ScriptLock behavior, cross-execution CAS, or crash durability. Adversarial
cut-point coverage for sink ACK followed by metadata commit failure, unknown
commit outcomes, restart/reconciliation, and two-worker concurrency remains
the next fake-only target.

No adapter invocation, Apps Script function/service execution, real sink,
spreadsheet/range I/O, Script Properties, real locks, production/backup/FACT/
Gate/restore writer, trigger, deployment, or permission changes. Candidate
A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
`NOT READY`; no exactly-once claim.


## 8 December 2026 — V35 ACK failure, restart and two-worker adversarial cut-points

### Scope
Added a fake serialized-envelope persistence store around the V34 bridge and
exercised V30 coordinator transitions with actual Stage2 descriptor
prepare/rebuild/acknowledge functions. No operational caller integration.

### Change
- Fail-before-write metadata ACK commit: persisted state remains
  `SINK_ACK_OBSERVED`, descriptor remains pending, and event 2 is blocked.
- Write-then-throw metadata ACK commit: reload observes the durable
  `ACK_PERSISTED` state and advances both sequence owners; event 2 may be
  prepared without a retry append.
- Restart before dispatch preserves the exact prepared descriptor.
- Restart after dispatch but before ACK remains ambiguous and blocks event 2.
- Read-only reconciliation changes no durable envelope and performs no append
  or ACK. An exact reconciliation result still requires a separate explicit
  sink-ACK observation and ACK persistence transition.
- Two workers loaded from the same revision derive the same deterministic
  next-event identity; the first commit wins and the stale revision is rejected.
- V34 reload snapshot now preserves `schemaVersion: 1`, as required by the
  V30 validator.

### Artifacts
- `FactCompactionProductionRestoreV35AckFailureRestartAdversarialContract.gs`
- `scripts/test-mantul-restore-v35-ack-failure-restart-adversarial.js`
- V35 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V35_HANDOFF.md`

### Verification
V35 passed **10/10** fake-only assertions; V34 passed 8/8 in the same suite.
Workflow #756 / run `47948968082` concluded **SUCCESS**, including complete
Node fake-only tests and source synchronization to the isolated Apps Script
test project. No Apps Script function was executed; no deployment occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47948968082

Intermediate red runs identified harness/model integration issues and are not
counted as passing evidence. The final consolidated run is the verification
checkpoint.

### Remaining gates
Fake serialized storage does not prove Apps Script Properties atomicity,
crash durability, real ScriptLock semantics, or cross-execution CAS. The
two-worker test proves only the V30 in-memory expected-revision guard. No
operational coordinator or adapter caller was integrated. Fake digest is not
cryptographic authentication.

No adapter invocation, Apps Script function/service execution, real sink,
spreadsheet/range I/O, Script Properties, real locks, production/backup/FACT/
Gate/restore writer, trigger, deployment, or permission changes. Candidate
A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
`NOT READY`; no exactly-once claim.


## 8 December 2026 — V36 static native coordinator integration gap audit

### Scope
Static source-to-contract mapping only. Inspected the cross-layer coordinator,
writer session core, independent verifier, persistence contract, Stage2 event
descriptor, V25 test bridge, V30 transition model, V34 envelope bridge,
Stage1 isolated persistence smoke adapter, indexed audit adapter, Stage2 sink
adapter, Stage4 Candidate A2a, and restore entry/core. No operational source
was modified or invoked.

### Main findings
1. V30 pure transition model captures `observedRevision` and commits against
   that exact worker-observed revision. Stage1 isolated smoke adapter also
   has a ScriptLock-protected expected-revision check.
2. The actual cross-layer coordinator persistence helper instead reads the
   latest envelope immediately before save and derives its expected revision
   from that fresh read. This rebases worker state and does not preserve the
   original worker-observed revision token; V30 CAS semantics are not
   integrated.
3. Native writer and verifier continue calling the legacy
   `mantulProdRestoreCrossLayerAudit_`, which increments a fixture-local
   counter and appends to a fake store. V25 installs Stage2 descriptor lifecycle
   only by replacing that callback in a fake test fixture.
4. Writer prepare, verifier prepare/compare, and lease release do not consume
   V30 pending-descriptor / audit-ambiguity interlocks. Verifier compare clears
   `activeBatch` without native terminal audit-receipt linkage.
5. V34 envelope bridge is not called by the native coordinator.
6. No native cross-layer coordinator read-only reconcile/resume/recover-audit
   entrypoint is declared.
7. Stage1 persistence helper is an isolated Script Properties/ScriptLock
   smoke test using namespaced temporary keys; it is not the native
   coordinator persistence adapter.
8. Event-ID Index V1 is source-only and not invoked by existing workflows;
   Stage2 real sink adapter is pinned to its dedicated isolated test sink;
   A2a remains a separate isolated candidate. Restore entry remains preflight
   and isolated rehearsal only; restore core remains a read-only planner.

### Artifacts
- Added `scripts/test-mantul-restore-v36-native-integration-gap-audit.js`
  with 24 static source assertions.
- Wired V36 into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V36_HANDOFF.md`.

### Verification
V36 passed **24/24** static assertions. Workflow #762 / run
`47949637512` concluded **SUCCESS**, including the complete Node contract
suite and source synchronization to the isolated Apps Script test project.
No Apps Script function was executed; no deployment occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47949637512

Intermediate V36 runs #759–#761 failed due to test assertion mismatches against
actual source names/shapes. These were corrected; only #762 is the passing
verification checkpoint.

### Next gate
V37 should specify the minimum native coordinator integration contract and
single source of truth for persisted audit state. It must resolve how the
existing cross-layer persistence envelope will carry a worker-observed
revision token and V30 audit state, without maintaining duplicate independent
copies. Continue static/fake-only; do not wire runtime yet.

### Boundaries
No adapter invocation, Apps Script function/service execution, spreadsheet/
range I/O, Script Properties, real ScriptLock, real sink, production/backup/
FACT/Gate/restore writer, trigger, deployment, or permission changes.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V37 single-owner persisted coordinator aggregate design

### Scope
Defined a single-owner persisted aggregate and added pure/fake-only tests. No
operational coordinator or adapter source was changed or invoked.

### Design decision
Keep the existing V1 envelope shape. Its builder serializes a fixed set of
fields, so audit state remains nested exactly once in
`session.coordinatorAuditState`. The envelope revision is the only concurrency
revision; envelope workerLease is the only persisted lease record; session
holds writer/verifier progress. EVENT_ID descriptor, sequence, append state,
ambiguity, last ACK and terminal receipt have one canonical owner in the
coordinator audit state.

Stage2-compatible `pendingAuditDescriptor`, `nextAuditSequence`, and legacy
`lastBatchReceipt` are transient projections. They are checked against the
canonical owner, stripped before serialization, and reconstructed after reload.
Divergence fails closed. This avoids the V34 pattern of storing both
coordinatorAuditState and duplicate Stage2 pending/sequence fields.

The worker's exact observed revision must flow from load to commit. A conflict
or unknown outcome cannot trigger read-latest/rebase/retry. The cross-layer
harness's current persistence helper still rebases from a fresh revision, so
this design is not wired into it.

### Artifacts
- `FactCompactionProductionRestoreV37SingleOwnerAggregateDesignContract.gs`
- `scripts/test-mantul-restore-v37-single-owner-aggregate-design.js`
- Companion lifecycle-order/interlock design contract and Node source-mapping runner
- V37 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V37_HANDOFF.md`

The V37 single-owner contract has 12 pure assertions and 7 static source assertions. A companion lifecycle-order/interlock contract adds 20 invariant assertions and 10 static source assertions. Its canonical owner was aligned to `session.coordinatorAuditState`, because the existing V1 builder does not serialize arbitrary top-level fields. Workflow #782 / run `47950862995` concluded **SUCCESS**, including all V37 assertions and source synchronization of 88 files to the isolated Apps Script test project. No Apps Script function was executed; no deployment occurred.

### Boundaries
Design/fake-only. No operational source modification, Apps Script execution,
Script Properties, real ScriptLock, spreadsheet/range I/O, real sink,
production/backup/FACT/Gate/restore writer, triggers, deployment or permission
changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore `NOT READY`; no exactly-once claim.

## 8 December 2026 — V37 single-owner native coordinator integration design

### Decision
Defined one canonical persisted audit owner: `coordinatorAuditState` in the existing persistence envelope session. The envelope revision is the CAS revision. Stage2 session fields `pendingAuditDescriptor` and `nextAuditSequence` remain compatibility projections because existing pure Stage2 descriptor functions consume them; they must be derived from the canonical owner on load/before Stage2 calls and regenerated before serialization. They are not independently mutable owners.

Every worker load carries `{operationId, observedRevision}`. Candidate revision must be exactly observedRevision + 1, and durable commit must compare the original observedRevision. No read-latest/rebase, implicit reload, or automatic retry is permitted.

### Lifecycle and interlocks
Specified persist-prepared-descriptor -> persist-dispatch-intent -> dispatch once -> explicit sink ACK observation -> persist ACK/sequence advance. Unknown outcomes remain blocked until reload and read-only reconciliation; reconciliation never appends or ACKs by itself. Writer prepare/range I/O, verifier prepare/compare I/O, next batch, lease release, and verifier readiness all consume canonical audit state. Verifier terminal receipt must be durable before terminal audit and retained after activeBatch clear.

### Artifacts
- Added `FactCompactionProductionRestoreV37NativeCoordinatorIntegrationDesignContract.gs`.
- Added `scripts/test-mantul-restore-v37-native-coordinator-integration-design.js`.
- Wired V37 into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V37_HANDOFF.md`.

### Verification scope
V37 contains 20 design invariants and 10 static source-mapping assertions. These verify the design contract and confirm the currently observed native gaps; they do not test operational behavior. Workflow #782 / run `47950862995` passed the full Node suite and isolated source synchronization. The native coordinator was not modified or invoked.

### Next gate
V38 should compose a fake-only single-owner envelope contract: projection round-trip/tamper rejection, stale-worker CAS, before-write and write-then-throw commit outcomes, all writer/verifier/lease interlocks, restart/read-only reconciliation, and terminal receipt retention. Do not integrate operational source before that contract and a separate authorization decision.

### Boundaries
No EVENT_ID adapter invocation, Apps Script function/service execution, spreadsheet/range I/O, Script Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission change. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V38 single-owner envelope adversarial composition

### Scope
Added a serialized in-memory fake envelope store around the V37 single-owner
normalization/projection/commit guard. The fake uses a minimal V1-shaped
serializer/parser stub; it does not call Apps Script services or the production
persistence implementation.

### Assertions
The 12 V38 cases cover canonical-owner round-trip and projection stripping,
projection tamper rejection, stale-worker CAS, fail-before-write, write-then-throw
and reload, writer/verifier/next-batch/lease-release interlocks, durable
dispatch intent before fake append, separate ACK observation and ACK
persistence commits, read-only reconciliation, terminal receipt retention
after activeBatch clear, unknown-outcome lease-release blocking, and
authorization boundaries.

### Artifacts
- Added `FactCompactionProductionRestoreV38SingleOwnerEnvelopeAdversarialContract.gs`.
- Added `scripts/test-mantul-restore-v38-single-owner-envelope-adversarial.js`.
- Wired V38 into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V38_HANDOFF.md`.

### Verification
V38 is awaiting CI verification. Do not mark it passed until the full Node
suite and isolated Apps Script source synchronization complete successfully.

### Boundaries and limitations
This is a fake-only serialized-store model. It does not prove Apps Script
Properties atomicity, real ScriptLock semantics, cross-execution CAS, crash
durability, operational coordinator behavior, or real sink behavior. No
operational coordinator/adapter source was modified or executed. Candidate
A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore
`NOT READY`; no exactly-once claim.


### Final verification
V38 passed **12/12** fake-only assertions in workflow #788 / run
`47951159900`: **SUCCESS**. The complete Node contract suite passed and
88-file source synchronization to the isolated Apps Script test project
completed successfully. No Apps Script function was executed; no deployment
occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47951159900

The first integrated V38 run #785 failed on a test assertion that read
`session` from the wrapper root rather than `body.session`. The fake
serializer's envelope shape was clarified in the assertion; #788 is the
passing checkpoint. No operational source change was required.

### Status and limitations
V38's serializer/parser are fake V1-shaped stubs, not the production
persistence implementation. The tests do not prove Apps Script Properties
atomicity, real ScriptLock semantics, cross-execution CAS, crash durability,
operational coordinator behavior, or real sink behavior. Operational
integration remains unauthorized. Candidate A2a Phase 4 remains `FAIL_STOP`;
Phase 5/6 unauthorized; production restore `NOT READY`; no exactly-once
claim.


## 8 December 2026 — V39 native state shape and owner mapping audit

### Scope
Static source inspection only. Mapped the fixed V1 envelope, native cross-layer
coordinator session, writer session, verifier session, Stage2 descriptor API,
V37 single-owner projection, and current persistence helper. No operational
source was changed or invoked.

### Findings
1. The native coordinator already persists top-level `auditAmbiguous`, while
   V37 proposes `coordinatorAuditState.auditAmbiguous`. The former must be a
   derived transient projection or be stripped before serialization; it cannot
   remain a second independently mutable owner. `persistenceAmbiguous` is a
   distinct commit-outcome state.
2. `writerSession.lastBatchReceipt` is a per-writer-batch range readback
   receipt. It is not the terminal verifier receipt under
   `coordinatorAuditState.pendingTerminalReceipt`; the two records must remain
   distinct.
3. Stage2 descriptor functions consume root-level
   `pendingAuditDescriptor` and `nextAuditSequence` projections.
4. Writer prepare/confirm, verifier prepare/compare, and lease release do not
   currently consume the canonical coordinator audit state.
5. The native cross-layer persistence helper still derives expected revision
   from a fresh read instead of the original worker-observed revision.

### Artifacts
- Added `FactCompactionProductionRestoreV39NativeStateShapeMappingContract.gs`.
- Added `scripts/test-mantul-restore-v39-native-state-shape-mapping.js`.
- Wired V39 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V39_HANDOFF.md`.

### Verification
V39 passed **11/11** static source assertions in workflow #796 / run
`47951462755`: **SUCCESS**. The complete Node contract suite passed and 92
files synchronized to the isolated Apps Script test project. No Apps Script
function was executed; no deployment occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47951462755

The audit reproduces six important findings: duplicate top-level versus
canonical audit ambiguity state; distinct writer-batch and terminal verifier
receipts; root-level Stage2 projections; writer/verifier/lease functions not
consuming the canonical audit owner; and fresh-read revision rebasing. A pass
means these source shapes were confirmed, not that integration is safe.

### Boundaries
No operational coordinator or adapter changes, no Apps Script execution,
spreadsheet/range I/O, Script Properties, real ScriptLock, real sink,
production/backup/FACT/Gate/restore writer, trigger, deployment, or permission
changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V40 native-shape single-owner refinement

### Rationale
V39 found that the generic V37 design did not fully distinguish the current
native coordinator's top-level audit ambiguity projection, nested writer
readback receipt, terminal verifier receipt, and transient persistence
uncertainty. V40 refines the proposed state mapping before any operational
integration.

### Refined rules
- Canonical EVENT_ID lifecycle owner remains
  `session.coordinatorAuditState`.
- Root-level `pendingAuditDescriptor`, `nextAuditSequence`, and
  `auditAmbiguous` are transient Stage2/compatibility projections and are
  validated then stripped before persistence.
- `writerSession.lastBatchReceipt` remains an independent writer range
  readback receipt. It is not a terminal verifier receipt.
- `coordinatorAuditState.pendingTerminalReceipt` is the terminal verifier
  receipt owner.
- `persistenceAmbiguous` is an execution-local stop guard for uncertain
  storage outcomes, not a second sink-audit state owner.
- Writer and verifier progress remain nested in their respective sessions;
  lease and CAS revision remain in envelope fields.

### Artifacts
- Added `FactCompactionProductionRestoreV40NativeShapeSingleOwnerRefinementContract.gs`.
- Added `scripts/test-mantul-restore-v40-native-shape-single-owner-refinement.js`.
- Wired V40 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V40_HANDOFF.md`.

### Verification
V40 passed **12/12** pure design assertions in workflow #802 / run
`47951757740`: **SUCCESS**. The complete Node contract suite passed and 92
files synchronized to the isolated Apps Script test project. No Apps Script
function was executed; no deployment occurred.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47951757740

### Boundaries
No operational coordinator/adapter changes or execution, Apps Script
function/service execution, spreadsheet/range I/O, Script Properties, real
ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger,
deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`;
Phase 5/6 unauthorized; production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V41 native core fake-only composition

### Objective
Compose existing pure writer/verifier cores with Stage2 descriptor lifecycle,
V30 persisted audit transitions, V34 envelope bridge, V40 owner normalization,
and the actual V1 persistence envelope builder/parser. The goal is to test
native nested writer/verifier session shapes without modifying or executing
the operational coordinator.

### Composition
- Native writer prepare/confirm and writer session validation.
- Native verifier create/prepare/compare using in-memory mirrored matrices.
- Stage2 descriptor prepare/rebuild/acknowledge.
- V30 descriptor persistence, dispatch intent, explicit sink ACK observation,
  ACK persistence, and action interlocks.
- V34 envelope bridge and actual persistence envelope builder/parser.
- V40 canonical owner normalization and projection stripping.
- In-memory fake CAS using actual next-envelope revision helper.

### Assertions
12 tests cover writer batch preparation, descriptor persistence, full native
envelope size measurement, four protected action interlocks, durable ACK
sequence advancement, writer receipt preservation, fake writer completion,
fake verifier completion, terminal receipt separation, compact-envelope owner
normalization, stale revision rejection, and tampered projection rejection.

The first V41 CI run failed because the full native writer session plus audit
state exceeds the actual 8,000-character V1 envelope cap. The size guard is
not bypassed. V41 now records this as an explicit blocking finding and uses a
separately labeled compact fixture only for isolated envelope/CAS/normalizer
checks; this does not prove the full native session is persistable.

The terminal verifier receipt is synthesized by the fake test wrapper after
the actual pure verifier core reaches VERIFIED. The native verifier core does
not currently create or durably link that receipt; this remains an operational
integration gap. Fake CAS is not evidence of Apps Script Properties/ScriptLock
atomicity or real cross-execution behavior.

### Artifacts
- Added `FactCompactionProductionRestoreV41NativeCoreFakeCompositionContract.gs`.
- Added `scripts/test-mantul-restore-v41-native-core-fake-composition.js`.
- Wired V41 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V41_HANDOFF.md`.

### Verification
Workflow #817 / run `47952694686` concluded **SUCCESS**: 12/12 V41
fake-only assertions passed, the complete Node suite passed, and source
synchronization to the isolated Apps Script test project succeeded. The full
native writer-plus-audit envelope measured **8,152 characters**, exceeding
the V1 **8,000-character** cap by **152 characters**. The actual V34 builder
rejects this envelope; the guard was not bypassed. Separate compact fixtures
are used only for isolated CAS and owner-normalizer roundtrip checks.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47952694686

This is a concrete blocking storage-design finding. It must be resolved before
native integration; do not shrink/remove required native state or disable the
size cap merely to force a roundtrip.

### Boundaries
No operational coordinator or adapter changes/execution; no Apps Script
function/service execution; no spreadsheet/range I/O; no Script Properties,
real ScriptLock, or real sink; no production/backup/FACT/Gate/restore writer;
no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`; no
exactly-once claim.


## 8 December 2026 — V42 canonical-only envelope size reconciliation

### Rationale
V41 found the full native writer-plus-audit envelope at 8,152 characters,
152 over the V1 limit of 8,000. V42 tests the canonical-owner rule from V40:
persist the coordinator audit state once, strip root compatibility projections
and derived root activeBatch, then rehydrate Stage2 projections in memory.

### Method
- Use actual V40 normalizer to validate and strip duplicate projections.
- Use actual V1 envelope builder/parser with the 8,000-character limit intact.
- Rehydrate Stage2 projections from canonical coordinatorAuditState after reload.
- Measure pending, acknowledged, writer-complete, verifier-complete and
  terminal-receipt lifecycle states.
- If a stage exceeds the cap, assert the builder rejects it and record it as
  a blocker; never truncate state or bypass the size check.
- Exercise stale-worker revision rejection on the canonical-only fake envelope.

### Artifacts
- Added `FactCompactionProductionRestoreV42CanonicalOnlyEnvelopeSizeReconciliationContract.gs`.
- Added `scripts/test-mantul-restore-v42-canonical-only-envelope-size-reconciliation.js`.
- Wired V42 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V42_HANDOFF.md`.

### Verification
The first V42 run found that the coordinator's canonical descriptor has an
additional `batchKey` binding field not present in the Stage2 projection. The
corrected V42 model keeps that field in the canonical owner, strips it only
when deriving the Stage2 projection, validates the projection before
serialization, and tests tamper rejection. The corrected run awaits CI. Even
if all 11 test assertions pass, any lifecycle stage
reported in `blockingStages` remains a storage-design blocker.

### Boundaries
Fake-only and pure serialization. No operational coordinator/adapter
modification or execution; no Apps Script function/service execution; no
spreadsheet/range I/O; no Script Properties, real ScriptLock, or real sink;
no production/backup/FACT/Gate/restore writer; no triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V43 canonical-only restart / commit cut-point audit

### Objective
Test canonical-only envelope reload and uncertain commit outcomes after V42
demonstrated that the normalized state fits within the 8,000-character cap.

### Composition
- Actual V1 envelope builder/parser.
- V40 canonical owner normalization and Stage2 projection hydration.
- V42 projection validation/stripping, preserving coordinator-only `batchKey`
  in the canonical owner.
- V30 prepare/dispatch/ACK observation/ACK persistence and action interlocks.
- In-memory fake serialized-envelope store with fail-before-write and
  write-then-throw outcomes.

### 9 adversarial assertions
Exact pending descriptor survives restart; fail-before-write preserves PREPARED;
write-then-throw reloads ambiguous dispatch state; all protected actions remain
blocked while ambiguous; explicit ACK observation and persistence advance
sequence; stale worker is rejected; terminal verifier receipt survives reload
separately from writer readback receipt; tampered projections fail closed; no
sink append/runtime service exists in the harness.

### Artifacts
- Added `FactCompactionProductionRestoreV43CanonicalOnlyRestartCutpointsContract.gs`.
- Added `scripts/test-mantul-restore-v43-canonical-only-restart-cutpoints.js`.
- Wired V43 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V43_HANDOFF.md`.

### Verification
Workflow #838 / run `47953418329` concluded **SUCCESS**: 9/9 V43
fake-only adversarial assertions passed, the complete Node suite passed, and
source synchronization to the isolated Apps Script test project succeeded.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47953418329

The first V43 attempt found that V30 dispatch transitions updated canonical
`auditAmbiguous` but left the root projection stale. The corrected fake store
re-derives `pendingAuditDescriptor`, `nextAuditSequence`, `auditAmbiguous`, and
root `activeBatch` from canonical/nested owners before serializing a transition.
A direct build still validates projections and rejects tampering. This does
not prove Apps Script Properties atomicity, real ScriptLock behavior, or
cross-execution CAS.

### Boundaries
Fake-only and pure serialization. No operational coordinator/adapter
modification or execution; no Apps Script function/service execution; no
spreadsheet/range I/O; no Script Properties, real ScriptLock, or real sink;
no production/backup/FACT/Gate/restore writer; no triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V44 native integration delta mapping

### Purpose
Map exact native cross-layer coordinator call-site gaps after V42 canonical-only
envelope size reconciliation and V43 canonical-only restart/cut-point tests.
Static source mapping only; no operational source edits.

### Findings to verify
- Native persistence helper still rebases against a fresh revision instead of
  the original worker-observed revision.
- Native audit callback still uses fixture-local sequence and legacy
  `store.appendAudit`.
- Writer and verifier batch cores are called, but audit lifecycle callbacks
  remain legacy and do not consume the canonical V30/Stage2 owner.
- Writer lease release only checks activeBatch.
- Verifier compare clears activeBatch without native durable terminal receipt
  linkage.
- V30 terminal receipt helper aliases terminal receipt into generic
  `session.lastBatchReceipt`, contrary to V40's separate writer/terminal owners.
- V42 canonical-only serializer and V43 fake restart store are not native
  coordinator callers.

### Artifacts
- Added `FactCompactionProductionRestoreV44NativeIntegrationDeltaContract.gs`.
- Added `scripts/test-mantul-restore-v44-native-integration-delta.js`.
- Wired V44 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V44_HANDOFF.md`.

### Verification
Workflow #843 / run `47953631629` concluded **SUCCESS**: 20/20 static
source assertions passed, the complete Node suite passed, and 98 files
synchronized to the isolated Apps Script test project. Seven native
integration gaps were reproduced. No operational coordinator or adapter was
modified or executed.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47953631629

The pass is a gap confirmation, not a readiness signal or authorization.

### Boundaries
Static source inspection only. No operational coordinator/adapter
modifications or execution; no Apps Script function/service execution; no
spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no
production/backup/FACT/Gate/restore writer; no triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V45 payload / envelope boundary compatibility

### Rationale
Stage2 accepts event payload canonical text up to 12,000 characters, while
the persistence envelope is capped at 8,000 characters. A persisted descriptor
duplicates payload information across payload, payloadCanonical and
envelopeCanonical. The event-level cap may therefore exceed what the
coordinator envelope can persist.

### Method
Use actual Stage2 descriptor prepare/rebuild, V30 pending descriptor
transition, V42 canonical-only session normalization, and actual V1 envelope
builder/parser. Binary-search the maximum payload that fits the complete fake
native writer session. Assert the declared Stage2 maximum is accepted by the
event builder but rejected by the envelope cap, and that one character above
the measured fitting threshold is rejected without truncation.

### Artifacts
- Added `FactCompactionProductionRestoreV45PayloadEnvelopeBoundaryContract.gs`.
- Added `scripts/test-mantul-restore-v45-payload-envelope-boundary.js`.
- Wired V45 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V45_HANDOFF.md`.

### Verification
Workflow #851 / run `47953889175` concluded **SUCCESS**: 8/8 fake-only
assertions passed, the complete Node suite passed, and source synchronization
to the isolated Apps Script test project succeeded.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47953889175

The Stage2 payload builder accepts up to 12,000 canonical characters, but a
maximum-sized event yields a 40,171-character canonical-only envelope and is
rejected by the 8,000-character cap. Binary search found the maximum fitting
payload in the initial writer-pending fixture at 1,276 canonical characters
(1,265 raw blob characters), producing a 7,999-character envelope. This is
fixture-specific and not a production-safe limit; later lifecycle stages may
have less available capacity. Do not change the declared limit without a
broader lifecycle-boundary study.

### Boundaries
Fake-only and pure serialization. No operational coordinator/adapter
modifications or execution; no Apps Script function/service execution; no
spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no
production/backup/FACT/Gate/restore writer; no triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V46 later-lifecycle payload capacity

### Rationale
V45 measured a 1,276-character maximum fitting payload in the initial
writer-pending fixture. This is not a global safe cap: later states can retain
prior ACK data, writer readback receipt, completed writer state and verifier
batch state.

### Method
Binary-search actual Stage2 payload size separately for:
- a later writer batch after a prior event ACK and writer readback receipt;
- a verifier batch after writer completion.

For each state, round-trip the maximum fitting payload with the actual
canonical-only envelope builder/parser and assert one character above the
threshold is rejected by the 8,000-character guard. No truncation or digest
bypass.

### Artifacts
- Added `FactCompactionProductionRestoreV46LaterLifecyclePayloadCapacityContract.gs`.
- Added `scripts/test-mantul-restore-v46-later-lifecycle-payload-capacity.js`.
- Wired V46 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V46_HANDOFF.md`.

### Verification
Workflow #857 / run `47954139817` concluded **SUCCESS**: 9/9 fake-only
assertions passed, the complete Node suite passed, and source synchronization
to the isolated Apps Script test project succeeded.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47954139817

Measured thresholds: later writer batch after prior ACK/readback fits at 850
payload canonical characters (839 raw blob; envelope 8,000 exactly); verifier
batch after writer completion fits at 600 payload canonical characters (589
raw blob; envelope 7,998). Both are below the declared 12,000 Stage2 cap.
These are fixture-specific and not production settings. They demonstrate
that later lifecycle metadata reduces payload capacity compared with V45's
initial-pending fixture (1,276 canonical characters).

### Boundaries
Fake-only and pure serialization. No operational coordinator/adapter
modifications or execution; no Apps Script function/service execution; no
spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink;
no production/backup/FACT/Gate/restore writer; no triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore `NOT READY`; no exactly-once claim.


## 8 December 2026 — V47 payload overflow fail-closed before dispatch

### Objective
Verify that a descriptor accepted by Stage2 but too large for the 8,000
character canonical-only envelope is rejected before dispatch or sink append.

### Method
- Prepare a maximum 12,000-character Stage2 payload and bind it to a writer
  batch using actual descriptor and V30 prepare functions.
- Attempt canonical-only fake-store persistence through V43/V42/V1 builder.
- Confirm size rejection leaves revision, pending descriptor and append state
  unchanged; dispatch and fake sink append are not reached.
- Run a small-payload control through descriptor persistence, durable dispatch
  intent, one fake append, explicit ACK observation and ACK persistence.

### Artifacts
- Added `FactCompactionProductionRestoreV47PayloadOverflowFailClosedContract.gs`.
- Added `scripts/test-mantul-restore-v47-payload-overflow-fail-closed.js`.
- Wired V47 into the audit index CI runner.
- Added `MANTUL_AUDIT_INDEX_ORCHESTRATION_V47_HANDOFF.md`.

### Verification
Workflow #866 / run `47954417009` concluded **SUCCESS**: 8/8 fake-only
assertions passed, the complete Node suite passed, and source synchronization
to the isolated Apps Script test project succeeded.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47954417009

The maximum 12,000-character Stage2-valid payload was rejected by the actual
8,000-character envelope builder before dispatch; revision and pending audit
state remained unchanged and fake append count stayed zero. A small control
with 511-character payload canonical form followed persisted dispatch intent,
one fake append, explicit ACK observation and ACK persistence. The fake sink
is not a real sink or concurrency guarantee.

### Boundaries
Fake-only and pure serialization. No operational coordinator/adapter
modifications or execution; no Apps Script function/service execution; no
spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink;
no production/backup/FACT/Gate/restore writer; no triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6
unauthorized; production restore `NOT READY`; no exactly-once claim.

 
## 8 December 2026 — V48 bounded native integration blueprint

### Objective
Translate V44 native call-site gaps and V42/V43 canonical persistence plus V45/V46/V47 payload findings into an ordered, reviewable integration blueprint. Static design only; no operational source changes.

### Required invariants
- Preserve immutable worker observedRevision; commit only against that exact revision and exact +1. Never fresh-read/rebase stale work.
- coordinatorAuditState is the sole durable audit owner. Derive and validate compatibility projections before persistence.
- Order descriptor persistence → dispatch-intent persistence → sink invocation → explicit ACK observation → ACK persistence.
- Actual envelope builder is the authoritative size guard. V45/V46 fixture measurements (1,276 / 850 / 600 chars) are not production caps; overflow fails before dispatch and is never truncated.
- Apply shared audit interlocks to writer/verifier protected actions, lease release and terminal readiness.
- Persist verifier terminal receipt independently before terminal audit/activeBatch clear; keep it separate from writer readback receipt.
- Reconciliation stays read-only until explicit ACK observation/persistence. Stale revision or unknown outcome stops for reload/reconciliation; no automatic retry/rebase.

### Artifacts
- Added FactCompactionProductionRestoreV48BoundedNativeIntegrationBlueprintContract.gs.
- Added scripts/test-mantul-restore-v48-bounded-native-integration-blueprint.js.
- Added MANTUL_AUDIT_INDEX_ORCHESTRATION_V48_HANDOFF.md.
- Wired V48 into the isolated audit-index Node runner.

### Validation
V48 contains 18 static source-to-plan assertions. They confirm the previously observed native gaps and required blueprint invariants. CI is pending. A pass validates plan consistency only, not operational integration or readiness.

### Boundaries
No operational coordinator/adapter edits or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains FAIL_STOP; Phase 5/6 unauthorized; operational integration unauthorized; production restore NOT READY; no exactly-once claim.

### Final V48 verification
Workflow #876 / run 47955410585 concluded SUCCESS:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47955410585

All 18 V48 static source-to-plan assertions passed, the full Node audit suite passed, and source synchronization to the isolated Apps Script test project succeeded. An initial assertion-only failure was corrected by aligning the plan checks to the actual handoff wording; no operational code changed. This result validates the blueprint only, not native integration or production readiness.

 
## 8 December 2026 — V49 adversarial immutable revision fencing

### Objective
Strengthen the basic V30 stale-worker CAS checks with adversarial fake-only tests for competing workers, token immutability, fail-before-write, write-then-throw, replay, revision-step validation and operation/store binding.

### Design
V49 adds a proposed reference fake store that issues immutable, deeply frozen, store-local one-shot worker tokens. Commit requires the original observed revision and exact +1 candidate revision. A failed or uncertain attempt consumes the token; reload is mandatory. This is not yet native coordinator behavior.

### Adversarial coverage
12 assertions cover immutable token/snapshot, two workers at same revision, winner retention, attempted rebase mutation, fail-before-write reload, write-then-throw reload, revision skip, operation mismatch, foreign-store token, successful token replay and stale-worker reload requirement.

### Artifacts
- Added FactCompactionProductionRestoreV49AdversarialRevisionFencingContract.gs.
- Added scripts/test-mantul-restore-v49-adversarial-revision-fencing.js.
- Added MANTUL_AUDIT_INDEX_ORCHESTRATION_V49_HANDOFF.md.
- Wired V49 into the isolated audit-index Node runner.

### Boundaries
Only in-memory fake CAS and pure V30 transition functions. No operational coordinator/adapter changes or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment or permission changes. Candidate A2a Phase 4 remains FAIL_STOP; Phase 5/6 unauthorized; operational integration unauthorized; production restore NOT READY; no exactly-once claim. CI pending.

### V49 assertion correction
The first wired run (#882) failed two mutation assertions because the test expected a thrown exception when assigning to frozen objects. The contract executes in non-strict JavaScript, where writes to frozen objects may be silently ignored. The assertions now verify the actual invariant directly: token and nested snapshot remain frozen and their revision values remain unchanged after attempted mutation. This is a test expectation correction, not a change to the fake store's revision protocol. Re-run pending.

### Final V49 verification
Workflow #884 / run 47956172641 concluded SUCCESS:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47956172641

V49 passed 12/12 adversarial assertions. The full Node audit suite passed and all 112 source files synchronized to the isolated Apps Script test project. The initial mutation-assertion failure was corrected by checking the unchanged frozen values rather than expecting a thrown exception in non-strict JavaScript. This validates only the proposed fake token/CAS contract; it does not prove native coordinator integration, Apps Script lock semantics, sink behavior, or production readiness.


## 8 December 2026 — V50 adversarial recovery after ambiguous commit

### Objective
Exercise the recovery boundary after a commit whose caller-visible outcome is
uncertain. Distinguish fail-before-write, write-then-throw, lost ACK response,
and durable terminal state. Keep all effects and persistence in memory.

### Artifacts
- Added FactCompactionProductionRestoreV50AmbiguousCommitRecoveryContract.gs.
- Added scripts/test-mantul-restore-v50-ambiguous-commit-recovery.js.
- Wired V50 into scripts/test-mantul-audit-event-id-index-contract.js.
- Added MANTUL_AUDIT_INDEX_ORCHESTRATION_V50_HANDOFF.md.

### Adversarial assertions
15 cases cover: no effect on fail-before-write; fresh-load requirement after
failed attempt; durable evidence after write-then-throw; no duplicate effect
during recovery; discovery of lost response after ACK persistence; ambiguous
stop when evidence is absent; competing recovery CAS; stale recovery fencing;
strictly read-only reconciliation; explicit ACK observation; matching receipt
and effect evidence; terminal receipt retention after active-batch clear;
one-shot recovery token; operation/batch/event identity binding; and exact
+1 revision transitions.

### Interpretation
The fake model demonstrates recovery rules under its own in-memory contract
only. It does not prove native coordinator persistence, external sink behavior,
Apps Script concurrency, or exactly-once delivery. A read-only reconcile result
is evidence for a human/authorized next step, not permission to append again.

### Boundaries
No operational coordinator/adapter modifications or execution; no Apps Script
function/service execution; no spreadsheet/range I/O; no Script Properties,
real ScriptLock or real sink; no production/backup/FACT/Gate/restore writer;
no triggers, deployment or permission changes. Candidate A2a Phase 4 remains
FAIL_STOP; Phase 5/6 unauthorized; operational integration unauthorized;
production restore NOT READY; no exactly-once claim. CI pending.


### V50 initial test correction
The first wired run (#890) exposed a fixture mistake in the fresh-load
assertion: the test called the intentionally failing BEFORE cut-point without
wrapping it in the expected-error assertion, so the test exited before it
could verify token consumption and reload. The contract's fake behavior was
correct; the assertion now explicitly verifies FAIL_BEFORE_WRITE, then checks
that the consumed token cannot be replayed and that a fresh token can proceed.
This is a test-harness correction, not an operational source change. Re-run
pending.


## 8 December 2026 — V51 contradictory durable-evidence audit

### Objective
Audit contradictions among coordinator phase, effect evidence, write receipt,
ACK observation, terminal receipt, active-batch marker, and revision linkage.
This is a read-only classifier over cloned in-memory inputs; it does not
repair, append, acknowledge, or mutate source state.

### Artifacts
- `FactCompactionProductionRestoreV51ContradictoryEvidenceAuditContract.gs`
- `scripts/test-mantul-restore-v51-contradictory-evidence-audit.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V51_HANDOFF.md`

### Adversarial coverage
17 cases: consistent terminal state; missing effect; duplicate effect;
foreign effect identity; receipt identity conflict; terminal receipt identity
conflict; ACK identity conflict; ACK revision-chain conflict; active batch
remaining after terminal ACK; missing terminal receipt; consistent
WRITE_APPLIED pending ACK; WRITE_APPLIED without effect; COMMIT_INTENT with
write evidence; COMMIT_INTENT without evidence (still ambiguous, no retry
authorization); invalid receipt revision; input immutability; unknown phase.

### Interpretation
V51 classifies consistency only. `CONSISTENT_COMPLETE` is a statement about
the supplied fake snapshot, not external sink truth. `CONSISTENT_NO_EFFECT_AMBIGUOUS`
does not authorize retry. Any contradiction returns `AMBIGUOUS_STOP` and
performs zero writes and zero ACKs. No exactly-once or production-readiness
claim follows.

### Boundaries
Fake-only / pure read-only audit. No operational coordinator/adapter changes
or execution; no Apps Script services, spreadsheet/range I/O, Script Properties,
real ScriptLock, real sink, production/backup/FACT/Gate/restore writer,
triggers, deployment, or permissions. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized;
production restore `NOT READY`; no exactly-once claim. CI pending.


### V51 initial CI finding and fixture correction
The first wired run (#899) failed only the unknown-phase assertion: the
fixture retained terminal/ACK evidence from the completed-state fixture, so
the classifier correctly stopped earlier at the contradictory terminal
evidence guard. The test now clears those fields before asserting the
unknown-phase branch. No classifier logic or operational source changed.
Corrected CI is pending.


## 8 December 2026 — V52 stale evidence fencing

V51 CI correction and source synchronization completed successfully:
- Workflow #901 / run `47957479683`: **SUCCESS**.
- Workflow #902 / run `47957496764`: **SUCCESS**.
- Workflow #903 / run `47957504885`: **SUCCESS**.
The three runs include the corrected V51 test and isolated source-sync workflow.

Added V52 pure in-memory fake contract:
- `FactCompactionProductionRestoreV52StaleEvidenceFencingContract.gs`
- `scripts/test-mantul-restore-v52-stale-evidence-fencing.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`.

V52 models an audit report bound to operation/batch/event identity, observed revision,
and a deterministic snapshot representation. Validation rejects an old report after
a later revision, rejects identity/digest conflicts, and consumes report tokens once.
Even a fresh report is explicitly read-only and cannot authorize append, ACK, or retry.
Revision transitions require exact monotonic +1 and preserve operation/batch/event identity.

Fourteen assertions cover report binding, current-snapshot acceptance, stale revision
rejection, stale append/ACK/retry denial, fresh-report non-authorization, digest/identity
separation, one-shot replay denial, immutability during stale checks, monotonic revision,
and stale-worker protection of a newer winner.

CI verification for V52 is pending; do not call V52 complete until the wired Node audit
and isolated source-sync workflow pass. The digest is a deterministic fake snapshot
binding, not a cryptographic integrity proof or external durable receipt.

All V52 work remains source/documentation-only and fake-only. No Apps Script adapter
execution, Apps Script service execution, spreadsheet/range I/O, Script Properties,
real ScriptLock or real sink, production/backup/FACT/Gate/restore writer, trigger,
deployment, or permission change. Candidate A2a Phase 4 remains `FAIL_STOP`;
Phase 5/6 unauthorized; operational integration unauthorized; production restore
**NOT READY**; no exactly-once claim.


### V52 CI correction

Initial workflows #904–#909 were red because the Node wrapper expected 13 tests,
while the contract executed 14 checks. The detailed job log confirms V52 itself
returned `ok:true`, `tests:14`, and `failures:[]`; the wrapper count mismatch
caused the workflow failure before source synchronization. The wrapper count is
corrected, and same-revision digest tampering plus identity-conflict fixtures
are included in the latest isolated branch. Require the corrected wired audit
and isolated source-sync workflow to pass before marking V52 complete.


### V52 final verification

Workflow #914 / run `47959234936` on `428fb8ec0047fc0b5258c412f7ef87bb1f65dddb`: **SUCCESS**.
The complete wired Node audit passed, followed by successful `clasp` setup and
source push to the isolated Apps Script test project. V52 executed 14 assertions
with zero failures. The final result remains fake-only; no Apps Script function
was executed. Branch head and main head were independently verified, with main
unchanged at `40f4e4d4eabfefb9474772d0c8627be9e913443a`.


## 8 December 2026 — V53 serialized evidence / restart fencing

V52 final validation was completed by workflow #916 / run `47959349341` on
`65a53427520f8e666ebfe3e9e6e7bbdef55f6e96`: SUCCESS. The full wired Node
audit, `clasp` setup, and isolated source push passed. V52 had 14 assertions
with zero failures. No Apps Script function was executed.

Added V53 JSON round-trip fake persistence contract:
- `FactCompactionProductionRestoreV53SerializedEvidenceRestartFencingContract.gs`
- `scripts/test-mantul-restore-v53-serialized-evidence-restart-fencing.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V53_HANDOFF.md`

The versioned fake envelope serializes state, evidence ledger, consumed marker,
and sequence counter. Re-instantiation simulates a process restart. Evidence
must match the persisted ledger, identity, revision, and current state. Consumed
and stale reports remain rejected after further JSON round trips. Unknown
envelope schema, duplicate evidence IDs, malformed ledger entries, and invalid
revision transitions fail closed.

15 assertions cover successful evidence validation after restart; stale evidence
after transition/restart; replay rejection after restart; persisted consumption
of stale reports; unconsumed ledger survival; same-revision snapshot tampering;
identity/revision/digest tampering; foreign operation; duplicate ledger IDs;
unknown schema; malformed ledger; exact +1 revision; and read-only behavior.

The JSON round trip is an in-memory fake only. It does not establish real
durability, cryptographic integrity, Apps Script persistence, or sink truth.
V53 CI pending until the complete wired Node audit and isolated source-sync
workflow pass.

All V53 work remains source/documentation-only and fake-only. No operational
coordinator/adapter change or execution; no Apps Script function/service
execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock,
or real sink; no production/backup/FACT/Gate/restore writer; no triggers,
deployment, or permission changes. Candidate A2a Phase 4 remains FAIL_STOP;
Phase 5/6 unauthorized; operational integration unauthorized; production
restore NOT READY; no exactly-once claim.


### V53 CI correction and final verification

The first V53 runs (#917–#921) failed because the malformed-ledger fixture
attempted to mutate `evidence[0]` before an evidence entry had been issued.
The contract's other restart and fencing assertions passed; the failure was
isolated to fixture setup. The fixture now issues one audit report before
changing the persisted ledger entry to an invalid type.

Workflow #922 / run `47960918726` on
`634b89009bdda7d3809c9bd204e09f38f8d456da`: **SUCCESS**. The complete wired
Node audit passed, `clasp` setup completed, and source push to the isolated
Apps Script test project succeeded. The V53 test executed 15 assertions with
zero failures. Branch and main were independently checked; main remained
`40f4e4d4eabfefb9474772d0c8627be9e913443a`.

This is JSON round-trip fake persistence only. It does not prove real Apps
Script durability, cryptographic integrity, external sink truth, or exactly-once.
No Apps Script function was executed.


## 8 December 2026 — V54 crash-consistent envelope persistence

### Objective
Audit restart behavior across persistence cut-points using a pure in-memory
fake store. The commit marker is modelled as the single atomic visibility
boundary; staged payload bytes are not committed merely because a write began
or completed.

### Changes
- Added `FactCompactionProductionRestoreV54CrashConsistentEnvelopeContract.gs`.
- Added `scripts/test-mantul-restore-v54-crash-consistent-envelope.js`.
- Wired V54 into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Four cut-points are exercised: before write, during a partial write, after a
  complete staged write but before commit marker, and after commit marker but
  before the caller receives a response.
- Recovery validates schema, generation/parent relation, deterministic
  payload digest, and commit-marker generation/digest. A stale worker is
  fenced by expected-generation compare-and-set.

### Assertions
V54 contains 20 fake-only assertions:
1. Before-write crash retains old committed generation.
2. Partial-write crash ignores incomplete staging on restart.
3. Complete staging without commit marker retains old generation.
4. Lost response after commit recovers the new generation.
5. Normal commit exposes the next generation.
6. Uncommitted staging remains separate from committed record.
7. Torn staging never exposes hybrid state.
8. Committed payload digest mismatch fails closed.
9. Commit-marker generation mismatch fails closed.
10. Commit-marker digest mismatch fails closed.
11. Missing commit marker fails closed.
12. Parent-generation mismatch fails closed.
13. Generation regression is rejected by CAS.
14. Stale worker cannot overwrite the winning generation.
15. State revision must advance exactly once.
16. Forked parent generation fails closed.
17. Retrying blindly after lost response is rejected by CAS.
18. Unknown schema fails closed.
19. Partial envelope cannot replace the committed record.
20. Restart read is observation-only.

### Validation
Workflow #928 / run `47962402328` on commit
`5d33b3c5f9a578dd8d2a20c9910da8dece71d239`: **SUCCESS**. The complete wired
Node audit passed, `clasp` setup completed, and source synchronization to the
isolated Apps Script test project succeeded. This is source push only; no
Apps Script function was executed.

### Interpretation and limits
The fake store models a single atomic commit-marker visibility point. It does
not prove that Apps Script Properties, Drive, Sheets, or any real storage
provider offers that atomicity or durability. The digest is deterministic
test data, not cryptographic integrity. Recovery only proves the fake
committed record selected by this model; it does not establish external sink
truth, exactly-once behavior, or production restore readiness.

No operational coordinator/adapter changes or execution; no Apps Script
service execution; no spreadsheet/range I/O; no Script Properties, real
ScriptLock or real sink; no production/backup/FACT/Gate/restore writer;
no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized;
production restore **NOT READY**; no exactly-once claim.


## 8 December 2026 — V55 competing writers across restart and commit-marker races

### Scope
Added a pure in-memory fake contract for two or more workers preparing from the
same committed generation, racing to advance the generation, and resuming with
serialized worker tokens after a simulated process restart. The suite is
deterministic and does not invoke the Apps Script adapter or any operational
coordinator.

### Changes
- Added `FactCompactionProductionRestoreV55CompetingWritersContract.gs`.
- Added `scripts/test-mantul-restore-v55-competing-writers.js`.
- Wired the V55 runner into `scripts/test-mantul-audit-event-id-index-contract.js`.
- The fake store binds each worker token to worker ID, commit ID, expected
  generation/revision, candidate parent generation, payload digest, and
  revision. A single modeled marker replacement advances the visible state.
- The fake history checks monotonic generations, parent links, unique commit
  IDs, and agreement with the current marker. Same commit ID + same digest is
  treated as an idempotent observation; reuse of an ID for another candidate
  fails closed.

### Assertions
20 cases cover same-parent competing preparation, first-writer-wins CAS,
stale worker restart rejection, lost-response readback, identical retry,
commit-ID reuse, marker replay, forked candidate, worker-token restart,
candidate/parent/identity tampering, exact revision advance, pre-marker and
post-marker crash cut-points, duplicate/gapped history, marker digest mismatch,
generation regression, read-only restart, and monotonic multi-generation history.

### Validation status
The contract and runner have been added and wired. CI validation is pending;
do not mark V55 passed until the integrated workflow for the final handoff
commit succeeds and the branch/main refs are independently checked.

### Interpretation and boundaries
The marker swap, CAS, history, and restart token are deterministic fake
semantics only. They do not establish that Apps Script properties, Sheets,
ScriptLock, or any production persistence mechanism provides atomicity,
durability, or cross-execution compare-and-set. No cryptographic guarantee,
external sink truth, exactly-once behavior, or production readiness is claimed.

No Apps Script adapter execution; no Apps Script service, spreadsheet/range,
Script Properties, real ScriptLock, or sink access; no production, backup,
FACT, Gate, restore writer, trigger, deployment, or permission changes.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 remain unauthorized;
operational integration remains unauthorized; production restore remains
`NOT READY`.


## 8 December 2026 — V55 competing writers across restart and commit-marker races

### Scope and canonical implementation
Audited two workers preparing candidates from the same committed generation,
then racing to advance the commit marker. The canonical pre-existing V55
contract and runner were retained after repository review; a redundant second
V55 implementation was removed to avoid duplicate contracts and conflicting
runner counts.

Canonical artifacts:
- `FactCompactionProductionRestoreV55CompetingWritersRestartRacesContract.gs`
- `scripts/test-mantul-restore-v55-competing-writers-restart-races.js`
- Wired once into `scripts/test-mantul-audit-event-id-index-contract.js`
- Handoff: `MANTUL_AUDIT_INDEX_ORCHESTRATION_V55_HANDOFF.md`

### Coverage
The canonical contract covers 22 fake assertions: two workers observe the
same parent; first-writer-wins CAS; loser rejection after process restart;
stale candidate non-rebase; winner retention across loser restart/retry;
commit-ID consumption and replay rejection; lost-response readback and retry;
old candidate with a changed commit ID; uncommitted staging visibility;
parent-digest and generation/revision fencing; operation/event identity;
candidate digest tampering; duplicate consumed IDs; split marker/payload;
read-only restart; and monotonic marker winner.

### CI correction
The first integrated run exposed a stale runner expectation: the contract
returned 22 assertions while its runner expected 21. The contract assertions
themselves reported zero failures. The runner expectation was corrected to
22. A redundant second V55 suite briefly added during continuation was
removed, leaving exactly one canonical V55 runner in the audit orchestrator.
Final CI must pass on the final handoff commit before V55 is marked complete.

### Interpretation and boundaries
All state, marker, staging, CAS, and restart behavior remains deterministic
in-memory fake semantics. It does not prove real Apps Script atomicity,
durability, cross-execution CAS, external sink truth, cryptographic integrity,
exactly-once behavior, or production readiness.

No Apps Script adapter execution; no Apps Script service, spreadsheet/range,
Script Properties, real ScriptLock, or sink access; no production, backup,
FACT, Gate, restore writer, trigger, deployment, or permission changes.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 remain unauthorized;
operational integration remains unauthorized; production restore remains
`NOT READY`.


## 8 December 2026 — V56 three-way contention and ABA generation identity

Added a fake-only contract with three competing workers and explicit generation
identity in addition to the numeric generation. Candidate tokens bind parent
generation number, parent generation ID, and parent digest. History records
parent links and rejects duplicate generation IDs.

Artifacts:
- `FactCompactionProductionRestoreV56ThreeWayABAGenerationIdentityContract.gs`
- `scripts/test-mantul-restore-v56-three-way-aba-generation-identity.js`
- Wired into the integrated audit runner
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V56_HANDOFF.md`

The contract has 24 assertions covering three-way first-writer-wins, stale
worker restart rejection, same-number/different-identity ABA reseed, fresh
candidate acceptance against the reseeded identity, history uniqueness,
parent identity/digest fencing, replay, revision, identity and digest tamper,
and read-only restart.

Initial CI executed the contract successfully with 24 assertions and zero
contract failures, but the runner expected 23. The runner expectation is
corrected to 24. Final CI on the final handoff commit remains required.

All behavior is deterministic in-memory fake semantics only. No Apps Script
atomicity, durability, real lock/CAS, sink truth, exactly-once, or production
readiness is established. No operational coordinator/adapter change or
execution; no Apps Script services, spreadsheet/range I/O, Script Properties,
real ScriptLock, real sink, production/backup/FACT/Gate/restore writer,
triggers, deployment, or permission changes. Candidate A2a Phase 4 remains
FAIL_STOP; Phase 5/6 unauthorized; operational integration unauthorized;
production restore NOT READY.


## 8 December 2026 — V57 history truncation and recovery fork audit

Added a fake-only history validator and recovery comparator. The validator can
receive an independently pinned trusted anchor and requires the envelope anchor
and first history record to match it. Each later record must link to the
previous generation number, generation ID, digest, and exact +1 state revision.
It also checks record fingerprints, consumed commit IDs, and final
marker/payload agreement.

Recovery rejects rollback, same-generation identity conflicts, and competing
same-parent branch heads; identical copies reconcile and a verified descendant
can outrank its ancestor.

Artifacts:
- `FactCompactionProductionRestoreV57HistoryTruncationRecoveryForkContract.gs`
- `scripts/test-mantul-restore-v57-history-truncation-recovery-fork.js`
- Wired into integrated audit runner
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V57_HANDOFF.md`

The contract contains 26 assertions. Initial test runs exposed two issues:
the first model trusted an envelope-local anchor, and one assertion expected
the wrong error category for a parent metadata/payload binding mismatch.
The validator now accepts an independently pinned anchor; the test confirms
that a self-asserted replacement anchor cannot hide truncation. Parent
metadata mismatch is asserted as a binding failure.

Workflow #959 passed: V57 26/26, integrated EVENT_ID audit 79/79, clasp setup
and isolated test-project source sync succeeded. The final documentation
commit still requires its own CI pass.

Limits: deterministic in-memory fake only; no cryptographic trust anchor,
Apps Script atomicity/durability, real CAS/lock, sink truth, exactly-once, or
production readiness is established. No adapter/operational coordinator
execution or change; no Apps Script services, spreadsheet/range I/O, Script
Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore
writer, triggers, deployment, or permission changes. Candidate A2a Phase 4
remains FAIL_STOP; Phase 5/6 unauthorized; operational integration
unauthorized; production restore NOT READY.


## 8 December 2026 — V58 checkpoint compaction and trusted anchor rotation

Added a fake-only checkpoint model for compacting a validated history while
retaining a checkpoint record and a deterministic fingerprint of the complete
pre-compaction history. The checkpoint binds the covered-through generation,
generation identity, digest, epoch, and prior checkpoint identity/digest.
Compaction returns a new witness; subsequent events extend from the checkpoint
using parent generation, parent identity, parent digest, and revision links.

Validation compares the checkpoint and envelope against an independently
pinned witness. Witness rotation requires the next epoch and a direct link to
the previous checkpoint. Stale pre-compaction snapshots fail when checked
against the rotated witness. The model also exercises post-checkpoint recovery,
fork detection, and repeated compaction.

Artifacts:
- `FactCompactionProductionRestoreV58CheckpointCompactionRotationContract.gs`
- `scripts/test-mantul-restore-v58-checkpoint-compaction-rotation.js`
- Wired into integrated audit runner
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V58_HANDOFF.md`

V58 has 26 fake assertions. Initial CI exposed a witness-rotation linkage
mismatch; the witness descriptor was extended to carry the prior checkpoint
ID and digest. The final V58 contract run passed 26/26 in workflow #965.
Temporary diagnostic detail was removed after the successful run; the final
documentation commit requires its own CI pass.

Critical limit: after compaction the removed prefix is not independently
reconstructed. Its deterministic JSON fingerprint is only useful because a
separately trusted witness binds it. This fake witness is not a secure,
durable, cryptographic external trust store. The tests do not prove real Apps
Script durability, atomicity, secure anchor storage, cross-execution CAS,
real lock behavior, sink truth, exactly-once, or production readiness.

No adapter/operational coordinator execution or change; no Apps Script
services, spreadsheet/range I/O, Script Properties, real ScriptLock, real
sink, production/backup/FACT/Gate/restore writer, triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains FAIL_STOP; Phase 5/6
unauthorized; operational integration unauthorized; production restore
NOT READY.


## 8 December 2026 — V59 checkpoint witness loss, corruption and disaster recovery

Added a deterministic fake-only witness resolution and backup recovery contract.
Witnesses are independent test inputs with explicit authority IDs and a quorum
policy. Invalid records do not count; duplicate authority IDs fail closed.
Conflicting checkpoint claims at the same epoch are rejected independent of
input order. When adjacent epochs are present, the newer witness must link to
the prior checkpoint ID and digest. The highest observed epoch must itself
meet quorum, preventing a stale majority from overriding a newer minority
claim.

Backup recovery requires exact agreement with the resolved high-water
checkpoint, including checkpoint ID, epoch, generation, generation identity,
digest, history root, prior checkpoint linkage and head identity. Missing
primary storage may fall back to backup only when the backup matches the
independently resolved witness. Missing quorum, stale backup, same-epoch
split brain, corrupt descriptors, or broken witness continuity fail closed.
Recovery paths are read-only.

Artifacts:
- `FactCompactionProductionRestoreV59WitnessDisasterRecoveryContract.gs`
- `scripts/test-mantul-restore-v59-witness-disaster-recovery.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V59_HANDOFF.md`

The suite has 31 deterministic fake assertions. CI validation for the final
V59 commit is pending; do not mark V59 complete until the integrated Node
audit and isolated source-sync workflow pass.

Critical limitations: witness quorum members, independence, authenticity and
monotonicity are assumed inputs in this fake. Digests are deterministic JSON
fingerprints, not cryptographic hashes or signatures. No real external trust
store, high-water persistence, Apps Script atomicity/durability, real lock/CAS,
sink truth, exactly-once behavior, or production readiness is established.
If a newer checkpoint cannot be established by an independently trusted
high-water witness, an older backup must not be accepted.

All work remains source/documentation-only and fake-only. No Apps Script
adapter execution/change; no Apps Script service execution; no spreadsheet or
range I/O; no Script Properties, real ScriptLock or real sink; no
production/backup/FACT/Gate/restore writer; no triggers, deployment or
permission changes. Candidate A2a Phase 4 remains FAIL_STOP; Phase 5/6
unauthorized; operational integration unauthorized; production restore
NOT READY; no exactly-once claim.


### V59 CI corrections and final contract verification

Initial integrated runs exposed fixture/model issues rather than failures in
older suites. Duplicate authority detection was refined to reject duplicate
authority records within the same epoch while allowing the same authority to
publish successive epochs. Conflict fixtures were given distinct authority
identities so split-brain checks are reached. Higher-epoch fixtures were
completed with their prior-checkpoint linkage so the intended quorum failure
is evaluated after chain validation. The tests now independently exercise
same-epoch conflict, authority duplication, epoch-chain continuity, and
latest-epoch quorum.

Workflow #980 / run `47967015476` on
`e74194b5095f80bbb7757eade1409c6c73525ce7`: **SUCCESS**. V59 passed 31/31,
the integrated Node audit passed, clasp setup completed, and source push to
the isolated Apps Script test project succeeded. No Apps Script function was
executed. Final handoff/journal commit validation remains required.



### V60 CI correction and contract verification

The first integrated run exposed two fixture errors in the threshold-change
tests: the approval records reused a digest from a different proposal. The
governance implementation correctly rejected those approvals as
`APPROVAL_PROPOSAL_MISMATCH`. The fixtures now bind each approval to the
exact digest of the threshold-change proposal, allowing the intended
below-old-quorum rejection and successful old-quorum authorization to be
tested independently.

Workflow #988 / run `47968644834` on
`18d1511900f409baa0be08d95d5be35676615f45`: **SUCCESS**. V60 passed 30/30,
the integrated audit passed, clasp setup completed, and isolated Apps Script
test-project source synchronization succeeded. No Apps Script function was
executed. Final handoff/journal commit validation remains required.

The accidental main-branch journal-file addition was deleted. The current
main tree SHA is verified identical to the pre-incident main tree
`25e91be97ec89b6911504626ca00e785caadcc33`; V60 artifacts and journal
remain on the isolated branch.



## 8 December 2026 — V61 trusted policy high-water anchor and rollback recovery

Added a fake-only policy anchor model on top of V60 governance. An anchor binds
its monotonic version, policy epoch/digest, and prior anchor ID/digest.
Advancement first checks that the current policy matches the currently pinned
anchor, then requires a V60-approved next policy transition under the old
governance quorum. The new anchor increments by exactly one and links to the
previous anchor.

Recovery resolves anchor replicas under an explicit quorum. It rejects
same-version split brain, duplicate authority identities, insufficient latest
version quorum, invalid/tampered anchors, broken prior-anchor links, and gaps
in observed anchor history. A policy candidate must match the independently
resolved high-water epoch and digest. Older policies, even if internally
valid, cannot roll back the latest trusted policy.

Artifacts:
- `FactCompactionProductionRestoreV61PolicyHighWaterAnchorContract.gs`
- `scripts/test-mantul-restore-v61-policy-high-water-anchor.js`
- Uses V60 policy governance helpers
- Wired into the integrated audit runner
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V61_HANDOFF.md`

The suite contains 29 deterministic fake assertions. CI validation is pending;
do not mark V61 complete until the integrated audit and isolated source-sync
workflow pass.

Limits: anchor replicas, authority identities, quorum, and the initial trusted
anchor are assumed fake inputs. Digests are JSON fingerprints, not
cryptographic hashes/signatures. No real external monotonic anchor, durable
policy store, key management, Apps Script atomicity/durability, real lock/CAS,
sink truth, exactly-once, or production readiness is established. Missing
trusted high-water evidence must fail closed.

All work remains isolated-branch, source/documentation-only, fake-only. No
Apps Script adapter/runtime execution; no Apps Script services,
spreadsheet/range I/O, Script Properties, real ScriptLock, real sink,
production/backup/FACT/Gate/restore writer, triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains FAIL_STOP; Phase 5/6
unauthorized; operational integration unauthorized; production restore
NOT READY; no exactly-once claim.



### V61 CI corrections and contract verification

The first integrated runs exposed three fake-test issues, which were corrected
before the passing run:
- Anchor authority uniqueness is scoped to an anchor version, allowing the
  same authority to publish successive monotonic anchor versions while still
  rejecting duplicate authority records for one version.
- A stale anchor with enough replicas but no matching current policy is
  correctly reported as `POLICY_HIGH_WATER_UNAVAILABLE`, not as a missing
  anchor quorum.
- The split-brain fixture now recomputes the anchor digest over the canonical
  descriptor fields, excluding the digest field itself. This ensures the test
  reaches the same-version conflicting-anchor check rather than failing
  earlier on malformed test data.

Workflow #999 / run `47969383828` on
`9ddb724d18771d05be5c74c9f78e0283fdabb859`: **SUCCESS**. V61 passed 29/29,
the integrated audit passed, clasp setup completed, and isolated Apps Script
test-project source synchronization succeeded. No Apps Script function was
executed. Final handoff/journal commit validation remains required.



## 8 December 2026 — V62 governance deadlock and independent recovery-root comparison

Added a fake-only governance-deadlock model. Normal governance approvals are
validated against the current active authority set; malformed, duplicate, or
outsider records do not count as proof of deadlock. If the normal governance
quorum is already available, the emergency route is blocked.

An alternative emergency transition requires a separately pinned recovery
root with its own fixed quorum and authority set. Root authorities must be
disjoint from both current and target policy membership. Recovery approvals
bind the root identity/digest, current policy and anchor digests, exact target
policy digest/epoch, and incident ID. The transition also requires a caller
supplied consumed-incident ledger to reject replay. All failure paths are
fail-closed and read-only.

Artifacts:
- `FactCompactionProductionRestoreV62GovernanceDeadlockRecoveryContract.gs`
- `scripts/test-mantul-restore-v62-governance-deadlock-recovery.js`
- Uses V60/V61 fake policy helpers
- Wired into integrated audit runner
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V62_HANDOFF.md`

The suite contains 32 deterministic fake assertions. CI validation is pending;
do not mark V62 complete until integrated audit and isolated source-sync
workflow pass.

Important open decision: whether the future production architecture should
remain fail-closed with no emergency override, or support an independent,
separately administered recovery root. V62 compares the semantics but does
not choose or authorize either production design. All trust inputs, identities,
approvals, and incident-ledger state remain fake. No real break-glass service,
key custody, durable replay prevention, Apps Script atomicity/durability,
real lock/CAS, sink truth, exactly-once, or production readiness is established.

All work remains isolated-branch, source/documentation-only, fake-only. No
Apps Script adapter/runtime execution; no Apps Script services,
spreadsheet/range I/O, Script Properties, real ScriptLock, real sink,
production/backup/FACT/Gate/restore writer, triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains FAIL_STOP; Phase 5/6
unauthorized; operational integration unauthorized; production restore
NOT READY; no exactly-once claim.



### V62 CI corrections and contract verification

Initial CI surfaced fixture and model gaps, corrected before the passing run:
- Added the missing fake clone helper used by tamper cases.
- Distinguished policy-anchor mismatch from recovery-root pin mismatch.
- Bound the below-normal-quorum recovery approvals to their own incident ID.
- Explicitly prohibited recovery-root authorities from entering the target active
  policy, preserving root separation after transition.
- Validated normal-governance approval records for active membership and
  uniqueness before treating the governance path as unavailable. Invalid or
  duplicate records cannot be used to manufacture a deadlock condition.

Workflow #1009 / run `47970094515` on
`e8c37d5c91b5edbeedcc52a7029b4709f88e71c5`: **SUCCESS**. V62 passed 32/32,
the integrated audit passed, clasp setup completed, and isolated Apps Script
test-project source synchronization succeeded. No Apps Script function was
executed. Final handoff/journal commit validation remains required.



## 8 December 2026 — V63 permanent fail-closed governance decision

The architecture decision is now explicit: the isolated design adopts permanent
fail-closed behavior when normal governance loses quorum. No independent
recovery root, break-glass quorum, emergency transition, or automatic bypass is
supported. Recovery must be handled by a separately governed manual process
outside this system; V63 does not implement or authorize that external process.

V62 remains a comparison experiment only. Its recovery-root route is not
adopted for production and V63 never calls the V62 emergency transition.

Added:
- `FactCompactionProductionRestoreV63PermanentFailClosedContract.gs`
- `scripts/test-mantul-restore-v63-permanent-fail-closed.js`
- Integrated the V63 suite into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_V63_HANDOFF.md`

The 21 fake assertions cover normal governance quorum success and failure,
emergency/recovery request rejection (including empty and disabled-looking
objects), recovery-root substitution, malformed/duplicate/outsider approvals,
stale and tampered proposals, input immutability, and absence of a V62 fallback.

Workflow #1016 / run `47971108120` on commit
`fa951f066033d86e9f48ac05d9fd1453adef79e9`: **SUCCESS**. V63 passed 21/21;
the integrated audit passed; clasp setup and source synchronization to the
isolated Apps Script test project succeeded. No Apps Script function was
executed.

This remains a pure fake policy contract. It does not implement a real
out-of-band manual recovery process, human custody, identity verification,
signatures, cryptographic integrity, durable storage, Apps Script
atomicity/durability, real lock/CAS, sink truth, exactly-once, or production
readiness.

No Apps Script adapter execution/change, Apps Script service execution,
spreadsheet/range I/O, Script Properties, real ScriptLock, real sink,
production/backup/FACT/Gate/restore writer, trigger, deployment, or permission
change. Candidate A2a Phase 4 remains FAIL_STOP; Phase 5/6 unauthorized;
operational integration unauthorized; production restore NOT READY; no
exactly-once claim.
