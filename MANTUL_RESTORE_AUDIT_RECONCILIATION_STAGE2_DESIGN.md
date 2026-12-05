# MANTUL RESTORE AUDIT RECONCILIATION — STAGE 2 DESIGN

Status: DESIGN BASELINE + ISOLATED RUNTIME ADAPTER IMPLEMENTED — OPERATOR VALIDATION PENDING; PRODUCTION NOT APPROVED
Branch: restore-runtime-stage1-isolated
Date: 5 December 2026

## 1. Purpose and boundaries

Define an isolated, restore-specific audit reconciliation contract before implementing any Apps Script audit writer. This document does not create a spreadsheet, write an audit row, configure Script Properties, integrate Maintenance Gate, or authorize a restore.

Stage 1 has passed its isolated Script Properties/ScriptLock smoke tests. Stage 2 is limited to deterministic audit identity, canonical payload comparison, duplicate/ambiguous append reconciliation, and fail-closed decisions in a test-only design/contract. Production restore remains NOT READY.

## 2. Source review findings

The existing `MaintenanceGateAdapter.gs` operational audit sink:
- Uses headers `EVENT_ID, EVENT, ACTOR_EMAIL, ACTION, REASON_JSON, AT_EPOCH_MS, OUTCOME`.
- Validates required event fields and normalized actor identity.
- Acquires the shared ScriptLock before opening/writing/reading the audit spreadsheet and releases it in `finally`.
- Appends at `getLastRow()+1`, flushes, then reads back that row and checks the payload.
- Does not search/deduplicate by EVENT_ID before append.
- A write/flush exception is surfaced as write failure; an ambiguous result after a successful append can therefore be retried by a caller and create a duplicate row.
- Holding the global ScriptLock across Spreadsheet I/O increases contention with Maintenance Gate and other ScriptLock users.

Do not call or modify this production operational sink as part of Stage 2. Its current behavior is not a restore-specific idempotency protocol.

## 3. Required event envelope

A restore audit event must be immutable once its ID is assigned and contain at least:
- `schemaVersion`
- `eventId`
- `operationId`
- `sequence` (monotonic within operation)
- `eventType`
- `actor` (explicit operator identity or an explicitly defined SYSTEM actor)
- `occurredAt` (UTC epoch milliseconds; stable across retries)
- `payload` (canonical, schema-validated object)
- `payloadDigest` (SHA-256 of canonical payload bytes)

Event ID must be deterministic for the logical event, for example derived from a versioned canonical tuple of operationId + sequence + eventType. The exact encoding/domain-separation rule must be fixed in the pure contract before runtime implementation. Do not include retry time, row number, or random UUID in the deterministic identity. Reusing an eventId with a different payload is a hard conflict, never an update.

Canonicalization requirements:
- Stable key ordering and explicit treatment of null, absent, strings, numbers, booleans, and arrays.
- Reject unsupported values (undefined, NaN, Infinity, functions, cyclic objects, Date objects unless normalized explicitly).
- Normalize actor and event type before computing identity/digest.
- Preserve exact semantic payload; do not silently coerce values.
- Compare both eventId and canonical full payload/digest on reconciliation; digest alone is not sufficient proof of exact equality.

## 4. Append/reconciliation protocol

The writer must be a state machine, not a blind append retry:

1. VALIDATE: validate envelope, schema, deterministic eventId, canonical payload and digest. Invalid input => FAIL_CLOSED, no I/O.
2. PRECHECK: query audit sink for eventId before append.
   - Zero matches: continue to append attempt.
   - One exact match: return ALREADY_RECORDED / acknowledged without appending.
   - One same-ID but different payload: EVENT_ID_PAYLOAD_CONFLICT, fail closed.
   - More than one match: DUPLICATE_EVENT_ID, fail closed and require explicit reconciliation.
3. APPEND_ONCE: append one row for the event. Do not retry append in the same invocation after any uncertain write/flush outcome.
4. VERIFY: read by eventId, not merely by assumed row number.
   - Exactly one exact match: ACKNOWLEDGED.
   - Zero matches after a definite no-write result: APPEND_NOT_CONFIRMED; retry may be considered only through a fresh invocation and a new precheck.
   - Zero matches after ambiguous write/flush/timeout: OUTCOME_UNKNOWN; fail closed. A later read-only reconciliation may determine whether it committed.
   - One mismatching payload: EVENT_ID_PAYLOAD_CONFLICT.
   - Multiple matches: DUPLICATE_EVENT_ID.
5. ACK: only ACKNOWLEDGED or ALREADY_RECORDED_EXACT may authorize the caller to advance the restore protocol. Every other result blocks progress.

A caller must persist its own transition intent before invoking the audit sink and must reconcile after interruption. It must never generate a new eventId to escape an uncertain result.

## 5. Locking and concurrency contract

- Never nest ScriptLock acquisition. Never call a gate adapter while already holding the shared ScriptLock.
- For a Google Sheets audit sink, the event-ID precheck, append, flush, and exact read-back must be one serialized critical section guarded by the same project-wide ScriptLock. Releasing the lock between precheck and append reopens the concurrent duplicate race.
- This audit critical section is a deliberate exception to the general restore rule that metadata locks must not be held during range I/O. Keep it separate from gate/session metadata transactions: release any metadata lock before entering the audit writer; the audit writer acquires and releases its own ScriptLock.
- Apps Script `getScriptLock()` serializes executions across users/processes in one script project. It does not coordinate a different Apps Script project, manual spreadsheet edits, or other clients that bypass the writer. Therefore this protocol is safe only under a single-writer boundary: every append to this ledger must pass through the same project and lock. Restrict direct editor/writer access operationally; treat out-of-band edits as integrity incidents.
- The ScriptLock is project-wide, not a named/per-event lock. Holding it during Spreadsheet I/O blocks every other execution in that project that uses the same lock, including gate/refresh/build paths. Measure wait time, hold time, timeout rate, and impact in the isolated project first. Do not carry this strategy into production without a separate contention review.
- Do not substitute UserLock: different operators can execute concurrently. A separate audit service project is an alternative only if every writer routes through that one service and its lock; this introduces a separately authenticated service boundary and is not part of this stage.
- If writers cannot be constrained to one project/lock, Google Sheets does not supply the required unique-key primitive. Use a datastore with an enforced unique key / transactional create-if-absent operation (for example, a properly secured database service) or retain the explicit no-exactly-once/fail-closed limitation. A second index tab or Script Properties marker is only an acceleration/reconciliation aid; it is not an atomic uniqueness constraint with the ledger.
- Lock timeout/contention is a distinct result (LOCK_UNAVAILABLE), not permission to append without the lock or to retry blindly. Always release the lock in `finally`; flush pending spreadsheet writes before release.

## 6. Minimum test matrix (pure/fake first)

Required contract cases:
1. Missing/invalid event fields rejected before sink I/O.
2. Canonicalization stable across object key order.
3. Null/absent/type differences produce distinct canonical payloads where semantically distinct.
4. Deterministic eventId stable for same operation/sequence/type.
5. Same eventId + exact payload precheck => ALREADY_RECORDED_EXACT; no append.
6. Same eventId + different payload => conflict; no append.
7. No match => exactly one append attempt.
8. Append succeeds + exact readback => ACKNOWLEDGED.
9. Append writes row then throws (ambiguous) => OUTCOME_UNKNOWN; no second append in same call.
10. Flush throws after row write => OUTCOME_UNKNOWN; no blind retry.
11. Ambiguous first invocation followed by later exact read-only reconciliation => ALREADY_RECORDED_EXACT.
12. No row after ambiguous write => OUTCOME_UNKNOWN / manual or bounded reconciliation; no automatic duplicate append.
13. Duplicate eventId rows => DUPLICATE_EVENT_ID.
14. Readback payload mismatch => EVENT_ID_PAYLOAD_CONFLICT.
15. Lookup/read failure => RECONCILIATION_UNAVAILABLE; fail closed.
16. Lock contention => LOCK_UNAVAILABLE; no sink write.
17. Concurrent same-event attempts demonstrate the sink's actual uniqueness behavior; if not enforceable, document at-least-once risk and fail closed.
18. Retry preserves original eventId, timestamp, sequence, and payload bytes.
19. Audit ACK is required before state transition/restore phase advancement.
20. Corrupt/unsupported schema => fail closed, no append.

Tests must assert append call counts and exact persisted rows, not only return status. Fake tests are not proof of real Spreadsheet concurrency or atomicity.

## 7. Test sink and runtime gate

Before any runtime implementation is proposed:
- Select or create a dedicated non-production audit test spreadsheet explicitly approved for this purpose; never reuse production audit ledger or production spreadsheet.
- Define exact header/schema and data validation/formatting behavior.
- Decide how concurrent same-ID writers are serialized or rejected. Spreadsheet append plus ScriptLock-free I/O does not itself guarantee uniqueness.
- Define retention, manual duplicate repair, operator identity and access boundaries.
- Benchmark read-by-eventId cost and sheet growth; consider bounded index/partition strategy without claiming uniqueness not enforced by the sink.
- Review scopes/authorization and confirm no production IDs/secrets are referenced.

At the initial design checkpoint, runtime implementation required separate explicit user approval after the pure contract and test sink design were reviewed. That separate approval was received on 5 December 2026 for the isolated runtime adapter and dedicated test sink only; see §7E. Production runtime integration, restore writer integration, triggers, deployment, and production operations remain unapproved.

## 8. Explicit non-goals

No production audit append, gate transition, restore writer, SpreadsheetApp range adapter, FACT access, backup inspection, deployment, trigger, or maintenance operation. Stage 2 design completion does not mean restore is ready.


## 7A. Pure/fake contract implementation checkpoint

Source: `MantulRestoreAuditReconciliationContractStage2.gs`; entrypoint: `testMantulRestoreAuditReconciliationContractStage2()`. The module is pure/in-memory and deliberately does not access Apps Script services or the dedicated audit test sink. It contains 26 cases covering deterministic identity, canonical payload equality, schema rejection, append-once, precheck/readback, definite and ambiguous outcomes, read-only later reconciliation, duplicate/conflict detection, read failures, ACK gating, and concurrent precheck race behavior. The race test intentionally demonstrates that a sink without atomic uniqueness can accept duplicate concurrent appends; later reconciliation detects the duplicate and fails closed. No exactly-once claim is made. Source was pushed to the isolated test Apps Script project successfully in workflow [47486640587](https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47486640587), commit `27f7aaca568fc155f7cf94640b96624a6665f08a`. Operator execution of the 26-case function is still pending. Runtime adapter remains unauthorized.


## 7B. Fake digest helper correction

The first operator execution exposed one shared test-fixture defect: the deterministic fake digest emitted 32 hex characters while the contract validates a 64-character digest representation. The helper now uses eight 32-bit deterministic lanes to emit 64 hex characters. It is explicitly non-cryptographic and test-only; it is not SHA-256 and is prohibited for runtime or production identity. Commit `23f5d7a3509747075d1056b4c808c521fb3a20ee`; isolated source push workflow `47487240384` completed successfully. Await a fresh operator execution before declaring the 26-case contract PASS.

## 7C. Operator execution — pure contract PASS

Operator ran `testMantulRestoreAuditReconciliationContractStage2()` at 13:14:37 on 5 December 2026. Result: `ok:true`, `tests:26`, `failures:[]`. All safety flags were false: no runtime integration; no Spreadsheet, Drive, Script Properties, LockService, Maintenance Gate, restore writer, or production resource access; and no production mutation. The report explicitly states `exactlyOnceClaimed:false` and `concurrentUniquenessProven:false`.

This closes the pure/in-memory contract validation checkpoint only. It does not prove real Spreadsheet concurrency, atomic uniqueness, or exactly-once append. No runtime audit adapter is implemented or authorized; no event was appended to the dedicated test sink. Production restore remains NOT READY. Next work is a design/review of sink-level serialization or uniqueness and race handling. Any runtime implementation or test-sink append requires separate explicit approval.

## 7D. Concurrency and sink decision — design review checkpoint (5 December 2026)

### Decision for the isolated Google Sheets test sink

Use **one project-wide ScriptLock around the complete event critical section** as the candidate serialization mechanism to test:

1. Acquire the shared ScriptLock; timeout => `LOCK_UNAVAILABLE`, no sheet I/O.
2. Validate the sink ID/schema and find exact `eventId` matches while still holding the lock.
3. Zero matches: append exactly one immutable row, call `SpreadsheetApp.flush()`, then search/read by eventId and compare the complete canonical event payload.
4. One exact match: return `ALREADY_RECORDED_EXACT` without append.
5. One mismatch or more than one match: fail closed as conflict/duplicate.
6. Any ambiguous append/flush/readback result: return `OUTCOME_UNKNOWN`; never append again in that invocation. A later invocation may acquire the lock and perform read-only reconciliation. If zero rows remain after an ambiguous outcome, keep the operation blocked for manual review; do not infer that retry is safe.
7. Release the lock in `finally`, after flush/readback where applicable.

This is a **single-project cooperative-writer serialization protocol**, not a Sheets-native unique constraint and not an unconditional exactly-once guarantee. It only serializes writers that execute through the same Apps Script project and honor the same ScriptLock. Manual edits, external API clients, or another Apps Script project bypass this lock and can still create conflicts. Direct writer access must be restricted and the ledger treated as append-only by policy.

### Alternatives evaluated

| Option | Concurrency property | Decision |
|---|---|---|
| Sheets precheck + append without lock | Race: two writers can both observe zero and append | Reject |
| ScriptLock around precheck → append → flush → read-back | Serializes cooperating executions in one Apps Script project; project-wide contention | Candidate for isolated test sink only |
| UserLock | Different operators can write concurrently | Reject |
| Script Properties event marker + Sheet append | No atomic transaction across properties and spreadsheet; split-brain/ambiguous commit remains | Not a uniqueness primitive |
| Separate audit service project | Can centralize one lock only if every writer routes through it; adds authenticated service boundary | Defer; design separately if production contention requires it |
| Datastore with enforced unique key / transactional create-if-absent | Can reject duplicate event IDs at storage boundary when correctly configured | Preferred fallback if single-project writer boundary cannot be guaranteed |

### Contention and performance controls

- The lock is project-wide, not per-event. It can block Maintenance Gate and other code paths that use ScriptLock while the audit writer performs Spreadsheet I/O. The isolated test must record lock wait duration, lock hold duration, lookup duration, append/flush/read-back duration, and lock timeout.
- Use the event ID column as the lookup key and compare the full stored event after locating candidate rows. An index tab may reduce lookup cost but is only a rebuildable hint: the append-only ledger remains authoritative, and index/ledger writes are not transactional.
- Benchmark empty, small, and growing ledger states; record row count and latency at each checkpoint. Do not invent a maximum safe row count or promise constant-time lookup.
- If lock wait/hold time or contention is unacceptable, stop. Do not shorten the critical section by moving append outside the lock; move to a single-writer service or a datastore with enforced uniqueness.
- A successful same-project lock smoke test proves only cooperative serialization for the tested executions. It does not prove exclusion of manual edits or writers in other projects.

### Required isolated runtime test plan (not yet approved or implemented)

1. Run two independent invocations with the exact same deterministic eventId and identical payload, deliberately overlapping their attempts. Expected ledger result: exactly one row; one caller gets `ACKNOWLEDGED`, the other `ALREADY_RECORDED_EXACT`.
2. Repeat with the same eventId but different payload. Expected: one immutable row, the other caller gets `EVENT_ID_PAYLOAD_CONFLICT`; no update or second append.
3. Inject append-after-write exception and flush/readback failures. Verify no blind retry, then invoke read-only reconciliation.
4. Force lock timeout. Verify zero spreadsheet writes.
5. Verify all event writes use the same project/lock path; document that manual/out-of-project writes are outside the guarantee.
6. Measure lock wait/hold and lookup/readback latency at increasing ledger sizes. Set an explicit operational threshold before considering production use.

No trigger, deployment, audit append, or runtime adapter is authorized by this design checkpoint. The dedicated test sink remains empty until a separate explicit approval for isolated runtime implementation and operator execution. Production restore remains NOT READY.

## 7E. Isolated real Apps Script adapter implemented — operator execution pending (5 December 2026)

Source: `MantulRestoreAuditRuntimeAdapterStage2.gs`; source commit `cae0fd030eca1942664fc0769c32715b7ba31b6b`, followed by lock-timeout probe commit `22967e402f823f5876d039dd29e13a047866f7cb`. Latest isolated source push workflow `47488866952` completed successfully; exact step `Push source to isolated test Apps Script project` is SUCCESS.

Runtime behavior implemented:
- Real `Utilities.computeDigest(SHA_256)` hex digest, deterministic event identity and canonical envelope validation.
- Adapter is pinned to the exact dedicated test sink ID `1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw` and verifies the configured Script Property, one-tab layout and exact seven headers before use.
- Acquires project ScriptLock before sheet lookup; holds it over eventId precheck, one append, `SpreadsheetApp.flush()`, and exact full-envelope read-back; releases in `finally`.
- Exact replay returns `ALREADY_RECORDED_EXACT`; same ID/different envelope returns `EVENT_ID_PAYLOAD_CONFLICT`; multiple rows return `DUPLICATE_EVENT_ID`; timeout returns `LOCK_UNAVAILABLE` without sheet I/O.
- Any exception after append attempt returns `OUTCOME_UNKNOWN`; no blind append retry. Read-only reconciliation never appends.
- Test-only fault injection covers exception after flush/before read-back. Test-only concurrency probe prepares a stable event in Script Properties and asks the operator to launch two independent executions within a 2.5-second lock hold. Separate lock-holder/short-timeout probe has no spreadsheet I/O.
- Audit row mapping: EVENT_ID = deterministic ID; EVENT = MANTUL_RESTORE_AUDIT; ACTOR_EMAIL = normalized actor; ACTION = eventType; REASON_JSON = canonical complete envelope; AT_EPOCH_MS = occurredAt; OUTCOME = RECORDED.

Operator entrypoints (run only in the isolated test Apps Script project):
1. `testMantulRestoreAuditRuntimeAdapterStage2()` — writes two dedicated test rows (append/replay/conflict and ambiguous-after-flush/read-only reconciliation scenarios); inspect the complete JSON result and sink rows.
2. `prepareMantulRestoreAuditConcurrencyProbeStage2()` — prepares one stable event without appending.
3. Launch `runMantulRestoreAuditConcurrencyProbeStage2()` twice from two independent executions within 2.5 seconds; then run `verifyMantulRestoreAuditConcurrencyProbeStage2()`. Expected one ledger row, one ACKNOWLEDGED, one ALREADY_RECORDED_EXACT, and exact read-only reconciliation with matchCount=1.
4. For lock timeout: run `holdMantulRestoreAuditScriptLockForTestStage2()`, then while it is active run `probeMantulRestoreAuditLockTimeoutStage2()`. Expected LOCK_UNAVAILABLE and spreadsheetIo=false. The probe does not write.
5. If any result differs, stop and inspect; do not clear or manually edit the append-only test ledger.

Current status: source has been pushed to the isolated Apps Script project, but no operator execution of the runtime adapter has yet been reported. The test sink may still be empty. Do not claim runtime PASS, concurrency proven, or exactly-once. No production, backup, Maintenance Gate, FACT, restore writer, trigger, deployment, refresh/build/import, or production audit ledger access is part of this source. Production restore remains NOT READY.

## 7F. Operator runtime validation complete — isolated PASS (5 December 2026)

The isolated real Apps Script runtime adapter and both contention probes have now been executed by the operator.

### Runtime adapter — 5/5 PASS
testMantulRestoreAuditRuntimeAdapterStage2() returned ok:true, tests:5, failures:[]
- Initial append: ACKNOWLEDGED, one exact match.
- Exact replay: ALREADY_RECORDED_EXACT, no append.
- Same event ID with changed payload: EVENT_ID_PAYLOAD_CONFLICT, no append.
- Injected exception after flush/before read-back: OUTCOME_UNKNOWN; no blind retry.
- Later read-only reconciliation: ALREADY_RECORDED_EXACT, one exact match.

The adapter's report kept production/backup/Maintenance Gate/restore writer/FACT/trigger/deployment/production mutation flags false and exactlyOnceClaimed:false.

### Same-project concurrency — PASS within tested boundary
Two independent executions of the same prepared event started at 13:47:50 and 13:47:53:
- Invocation A: ACKNOWLEDGED, appendAttempted:true.
- Invocation B: ALREADY_RECORDED_EXACT, appendAttempted:false.
- Both reported one expected row; read-only verifier returned ok:true, matchCount:1, expectedRows:1, concurrencyProven:true, exactlyOnceClaimed:false.

Observed lock wait was 92 ms and 1,934 ms; lock hold was 3,877 ms and 2,864 ms. This demonstrates serialization only for cooperating executions in the same Apps Script project. It does not protect against manual edits, external API clients, or another Apps Script project. It is not a Sheets-native unique-key constraint and must not be described as unconditional exactly-once.

### Lock timeout — PASS
The lock holder held the project ScriptLock for 10,000 ms with no spreadsheet I/O. A concurrent probe returned LOCK_UNAVAILABLE after 628 ms, with spreadsheetIo:false and appendAttempted:false. This confirms the probe fails closed before sheet access when the project lock is unavailable.

### Design implications / unresolved gates
- Stage 2 isolated runtime validation is complete: adapter 5/5, same-project concurrency PASS, lock-timeout PASS.
- The measured 2.9–3.9 second lock holds are material because ScriptLock is project-wide and may block gate/refresh/build paths using the same lock. A separate contention/latency review and explicit threshold are required before production consideration.
- The single-project writer boundary must be operationally enforceable. If manual/out-of-project writers cannot be excluded, use a datastore with an enforced unique key/transactional create-if-absent or preserve the explicit no-global-exactly-once limitation.
- No production integration, restore writer, Maintenance Gate integration, production audit append, trigger, deployment, FACT access, backup access, or production operation is approved by these results. Production restore remains NOT READY.
- No further test-sink writes are required for this Stage 2 validation. Next step is design review only: quantify project-wide lock contention and decide whether the cooperative writer boundary is acceptable or a transactional datastore is necessary.

## 7G. Post-validation contention and lookup-complexity review (5 December 2026)

### Source-level findings

A follow-up source review was completed after the operator PASS in §7F.

1. In the Stage 2 adapter, mantulAuditRT2Find_() reads the entire EVENT_ID column from row 2 through getLastRow() while the project ScriptLock is held. It then reads each matching seven-column row individually. Lookup work therefore grows with total ledger row count (O(N) ID scan), and duplicate/match read-back adds additional range calls.
2. appendMantulRestoreAuditEventStage2() acquires ScriptLock before sink open/layout/header validation and retains it across lookup, append, flush, and exact read-back. This is the correct atomic ordering for cooperating same-project writers, but it makes the full spreadsheet latency part of project-wide lock hold time.
3. The observed 2.864–3.877 second lock holds occurred on the small dedicated test sink. They are a measured baseline, not a production latency forecast or an acceptable threshold. As the ledger grows, the full-column scan may increase lock hold time.
4. MaintenanceGateAdapter.gs uses the same LockService.getScriptLock() project lock. mantulGateAppendOperationalAuditWithDeps_() also holds it while opening the audit spreadsheet, validating the seven-column header, appending, flushing, and reading the appended row back. That existing writer does not precheck/deduplicate EVENT_ID. Gate metadata helpers use the same project lock for short property/lease/state transactions.
5. The authorized gate mutation wrapper is designed so STARTED audit is written before the gate mutator acquires its metadata lock, and terminal audit is written after the mutator releases it. Do not nest these lock-taking helpers. Nevertheless, audit lock holds can delay other project functions that need the shared ScriptLock, including gate admission/lease/status paths.

These are static source findings plus the operator's isolated timing logs. No production timing, real gate contention, or growing-ledger benchmark was performed.

### Decision

**Do not carry the Stage 2 adapter unchanged into production.** It is a successful correctness experiment for a small isolated sink, but production suitability is not established.

- Keep the critical serialization invariant: same-event precheck → append once → flush → exact read-back must remain protected from competing cooperative writers. Do not "fix" contention by releasing ScriptLock between precheck and append; that reopens the duplicate race.
- Reduce avoidable work inside the lock in a future isolated design: resolve pinned sink configuration, open the spreadsheet, and validate immutable layout/header outside the critical section where safe; revalidate any mutable binding required by the protocol before writing.
- Replace the unbounded full-ledger scan with a bounded operation-scoped partition/index strategy only if its consistency and recovery semantics are specified. An index is an acceleration hint, not a uniqueness constraint; the append-only ledger remains authoritative and index/ledger writes are not atomic.
- If production requires duplicate rejection across manual, external, or other-project writers, use a datastore that enforces a unique event key / transactional create-if-absent. ScriptLock cannot supply that boundary.
- The existing Maintenance Gate audit writer must not be assumed to be idempotent: it appends and reads back a known row but has no event-ID deduplication. A separate migration/reconciliation design is required before any restore event is routed through it.

### Required evidence before reconsideration

A separate isolated performance/concurrency stage must use a disposable non-production benchmark sink (not the completed append-only validation sink) and measure at increasing ledger sizes, for example 0, 100, 500, 1,000, and 5,000 rows. Capture:
- lock wait p50/p95/max;
- lock hold p50/p95/max;
- event lookup duration and rows scanned;
- append + flush + exact read-back duration;
- timeout/failure rate under concurrent gate-like short-lock probes;
- same-ID/same-payload and same-ID/different-payload race outcomes;
- behavior after injected append/flush/read-back ambiguity.

Do not create a new sink or run additional writes until separately approved. No safe row-count ceiling or latency threshold is established by current evidence. A proposed acceptance threshold must be defined before the benchmark, not selected after seeing the results.

### Production boundary remains closed

No production restore writer, gate integration, audit-ledger migration, datastore connection, trigger, deployment, FACT access, backup access, or production operation is authorized. Production restore remains **NOT READY**. Stage 2 remains an isolated adapter validation PASS only.
