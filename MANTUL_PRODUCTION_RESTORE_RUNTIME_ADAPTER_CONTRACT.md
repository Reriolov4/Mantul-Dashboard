# Mantul Production Restore — Runtime Adapter Contract & Readiness Review

Date: 5 December 2026  
Branch: `perf/page2-single-pass`  
Status: **DESIGN REVIEW COMPLETE — IMPLEMENTATION NOT AUTHORIZED**  
Scope: static source/design review only; no Apps Script services or production resources accessed.

## 1. Decision summary

Continue the existing architecture. Do not rebuild Mantul Dashboard and do not repeat the 81/81 fake/in-memory contract suites without a specific source change or regression reason.

The restore-specific runtime adapter is **not implemented**. This statement is deliberately narrower than saying the Maintenance Gate adapter is absent: `MaintenanceGateAdapter.gs` already contains real Script Properties / ScriptLock-backed gate, admission, lease/session, operator authorization, and operational audit paths. What is missing is the separate runtime adapter that binds the restore planner, restore writer session, restore persistence envelope, independent verifier, restore-specific audit reconciliation, recovery coordinator, and restore gate transitions to real Apps Script services.

The next authorized work is a design-only implementation proposal. No runtime adapter source, restore entrypoint, gate transition, property write, audit write, spreadsheet write, trigger, or deployment is authorized by this review.

## 2. Repository and evidence checkpoint

- Repository: `Reriolov4/Mantul-Dashboard`
- Branch: `perf/page2-single-pass`
- Branch head reviewed: `06408f2075b23b7b5b3f878581a5b7d61768ff2f`
- Latest commit message: `Record 81 of 81 cross-layer restore contract assertions passing`
- Push workflow for that head: run `47370232963` (#1413), completed SUCCESS.
- Exact step `Push source to Apps Script`: completed SUCCESS.
- This confirms source synchronization only, not a web-app deployment.

Operator checkpoint recorded on 4 December 2026:
- Independent verifier/recovery: 36/36 PASS.
- Persistence/audit contract: 27/27 PASS.
- Cross-layer writer → verifier → recovery coordinator: 18/18 PASS.
- Total: 81/81 fake/in-memory contract assertions PASS.
- Each suite reported `testOnly:true`, `runtimeIntegrated:false`, and all production resource, spreadsheet, Script Properties, LockService, audit, gate-transition, and mutation flags false.

The tests prove only the modeled pure/fake contracts. They do not prove real service semantics, concurrency, process restart, quotas, or production restore readiness. Production restore remains **NOT READY**.

## 3. Source architecture reviewed

### 3.1 Existing Maintenance Gate runtime

`MaintenanceGateCore.gs` is the pure gate state machine. It defines:
`OPEN → CLOSING → QUIESCING → MAINTENANCE_READY → SNAPSHOT_VERIFIED → RESTORING → VERIFYING → READY_TO_OPEN → OPEN`, with fail-closed transition to `RECOVERY_REQUIRED`.

`MaintenanceGateAdapter.gs` is not merely a pure fake. It includes real runtime dependencies via:
- `PropertiesService.getScriptProperties()`
- `LockService.getScriptLock()`
- `SpreadsheetApp.openById()`
- operator identity/allowlist checks and editor entrypoints
- maintenance gate lease/import/build-session paths
- operational audit ledger append/read-back

Do not recreate this gate or replace its existing admission integration. Restore integration must compose with its existing primitives without nesting the same ScriptLock or weakening its fail-closed behavior.

### 3.2 Restore-specific code already present

- `FactCompactionProductionRestore.gs`: backup/readiness inspection and isolated rehearsal workflows. The in-place rehearsal uses a separate test target/snapshot and is not a production writer.
- `FactCompactionProductionRestoreCore.gs`: dependency-injected, read-only in-place planner only.
- `FactCompactionProductionBackupOnlyReader.gs`: pure dependency-injected backup-only manifest/tab evidence reader.
- `FactCompactionProductionRestoreSessionCore.gs`: pure writer session, deterministic batch, lease, receipt, cursor, and validation rules.
- `FactCompactionProductionRestoreFakeRuntimeAdapter.gs`: fake in-memory orchestration only.
- `FactCompactionProductionRestorePersistenceAuditContract.gs`: fake envelope/store/audit contract only.
- `FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs`: pure/fake verifier and recovery validation only.
- `FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs`: fake cross-layer orchestration only.

No production restore runtime writer, real restore session store, restore worker lease store, persistent independent verifier, restore recovery endpoint, or restore-specific audited gate-transition adapter exists.

### 3.3 Canonical binding and evidence

- Canonical FACT schemas are owned by `MANTUL_PROD_RESTORE_SHEETS_` in `FactCompactionProductionRestore.gs`; the fake verifier resolves canonical headers from this source.
- The two FACT targets are `P2_OUTLET_FACT` (16 columns) and `P34_EVENT_FACT` (19 columns).
- Operation Evidence is stored in the single slot `MANTUL_MAINTENANCE_OPERATION_EVIDENCE_V1`. Its strict validator checks exact schema, IDs, rows, currentness summary, and recomputed SHA-256 consistency binding.
- Operation Evidence is a binding record, not a mutable restore cursor. Never store writer/verifier progress in it.
- The backup manifest/currentness fingerprints are consistency checksums, not authenticated signatures. Drive modified time and source revision are best-effort drift sentinels, not an atomic snapshot.

## 4. Critical runtime integration findings

### 4.1 One shared ScriptLock; do not nest it

The Maintenance Gate and restore persistence design both use `LockService.getScriptLock()`. It is a script-wide lock, not an independent lock per adapter.

The existing `mantulGateWithLock_()` acquires that lock. Calling a gate helper that acquires it from inside a restore metadata critical section would attempt a nested acquisition and can fail/deadlock/time out. The restore adapter must not:
- hold the restore metadata lock and call a public gate helper that reacquires the ScriptLock;
- hold the gate lock while waiting for a second worker lock;
- hold any ScriptLock while reading/writing FACT ranges.

**Required design:** one short ScriptLock critical section must read the gate state directly through the existing low-level validator, inspect the relevant gate blockers, validate the restore envelope revision, and atomically update the restore envelope/worker lease. Reuse low-level pure/injected primitives inside that one lock boundary; do not call a second lock-owning wrapper. Release the lock before backup, target, audit-sheet, or other long spreadsheet I/O.

The gate and restore envelope are separate Script Properties records, so a multi-record update is not transactional. Persist a deterministic phase intent first, perform the gate transition under the one lock, read it back, then confirm the envelope. If execution stops between these steps, a read-only reconciler must classify the mismatch; it must not guess, auto-clear, or auto-advance.

### 4.2 Existing operational audit writer is not restore-idempotent

`mantulGateAppendOperationalAuditWithDeps_()`:
- acquires the same ScriptLock;
- opens the configured audit spreadsheet;
- validates the audit header;
- appends a row;
- flushes and reads the row back;
- releases the lock in `finally`.

It does **not** search/deduplicate by event ID before append. Repeating an append after an ambiguous outcome can create a second row with the same event ID. It also holds the global ScriptLock across spreadsheet I/O, which can delay gate and restore metadata operations.

`mantulGateExecuteOperatorActionWithDeps_()` reuses one action event ID for STARTED and terminal rows. That is an operator lifecycle record, not proof of restore batch-level idempotency. The fake restore audit contract's deterministic event IDs are not yet connected to the real ledger.

**Required design:** implement a restore-specific audit reconciliation interface. Each immutable event ID must be deterministic from operation ID + phase/event kind + batch key (or a stable operation-level key when there is no batch). Read existing rows for that ID and compare the complete canonical payload:
- exact match: treat as already recorded;
- same ID with different payload: hard conflict, stop;
- absent: append and read back;
- append/read-back ambiguous: inspect by event ID before any retry or range I/O.

A duplicate row with identical ID and payload must be handled by an explicit policy; do not silently claim exactly-once semantics. The adapter must not call audit append while holding the restore metadata lock. The audit append's use of the shared ScriptLock and its latency/10-second lock timeout is a known integration risk that must be measured in the isolated runtime test stage. Do not change the existing operational audit writer in this design-only milestone.

### 4.3 Persistence envelope and real property semantics

The fake persistence contract defines:
- canonical JSON serialization;
- schema/kind/operation binding;
- monotonic revision;
- injected digest validation;
- an 8,000-character envelope cap;
- write then read-back;
- conflict and ambiguous write/read-back scenarios.

The fake digest is explicitly a test checksum, not a MAC. No real `PropertiesService` persistence, value-size boundary, serialization round-trip, durability, or concurrent update behavior has been tested.

**Required design:**
- one dedicated versioned restore envelope, separate from Operation Evidence;
- compact session + worker lease + active batch + verifier checkpoint + audit ambiguity markers;
- exact canonical serialization and strict schema validation on every read;
- compare-and-swap by expected revision inside the ScriptLock;
- `setProperty` followed by `getProperty` read-back and full parse/digest/binding validation;
- never truncate, partially update, or silently split an oversized envelope;
- if the write or read-back outcome is ambiguous, stop range I/O and reconcile the persisted value before proceeding.

The current fake cap is 8,000 characters. Treat it as the initial hard application bound, not proof of the actual service quota. Measure the maximum realistic writer+verifier envelope (including both canonical schemas, active batches, receipts, and failure metadata) in an isolated Apps Script project. If it exceeds the bound, revise the storage design and contract before implementation; do not drop validation fields merely to fit.

### 4.4 Spreadsheet range I/O and in-place capacity

The selected strategy is in-place value replacement of the existing two FACT tabs. It must preserve sheet IDs, write only canonical schema columns, clear only the stale tail within those columns, add zero grid cells, and never resize/create/delete/copy production tabs.

The pure planner checks target sheet IDs, allocated rows/columns, backup evidence, currentness binding, source revision, and gate generation. Its tests use fake dependencies. The isolated rehearsal uses a separate test workbook.

No real production restore range adapter exists. No current live in-place capacity result was established by this static review. The earlier replacement-copy estimate (18,308,084 projected cells against a 10,000,000-cell limit) rejects copied replacement tabs; it does not prove that in-place target allocation is sufficient.

**Required design for each batch:**
1. Re-read and validate the persisted operation/session/lease binding.
2. Persist the deterministic active batch and its expected range before range I/O.
3. Reconcile/confirm the STARTED audit event before any write.
4. Read the exact backup range and validate row/column shape.
5. Read the exact target range.
6. If target already equals expected backup values (or expected blanks for tail clear), skip duplicate write; otherwise write/clear only the same deterministic range.
7. Read the target range again and compare every cell using a type-aware comparator (including Date values and blank normalization).
8. Persist a receipt/cursor confirmation only after exact read-back succeeds.
9. Append/reconcile the terminal audit event outside the metadata lock.
10. If any step is ambiguous, retain active batch and lease. Do not advance cursor or prepare a different batch.

Writer batch maximum in the pure core is 1,000 rows. This is a contract ceiling, not a measured safe runtime batch size. The 16/19-column widths mean a 1,000-row batch can involve 16,000/19,000 cells before read-back. Measure 250/500/1,000-row behavior in the isolated runtime project, including dates, blanks, formulas-as-values, flush behavior, range read-back, execution time, and quota headroom. Do not increase the pure maximum without updating its contract tests.

### 4.5 Independent verifier must be a separate runtime path

The pure verifier has its own cursor and validates canonical headers, dimensions, sheet IDs, full-cell equality, tail blanks, completion state, and operation/evidence binding. The fake verifier does not read a spreadsheet or persist a checkpoint.

The runtime verifier must:
- re-read pinned Operation Evidence and backup-only manifest independently;
- reopen pinned backup and target workbooks from server-side constants;
- verify spreadsheet IDs, tab IDs, exact canonical headers and dimensions;
- compare every cell including headers and stale target tail in bounded batches;
- maintain a persistent cursor distinct from the writer cursor;
- persist comparison progress only after a complete batch;
- fail to RECOVERY_REQUIRED on any mismatch;
- mark VERIFIED only after both sheets and all expected tail rows are complete.

Writer receipts or writer COMPLETE status are not verification evidence. A timeout or partial cursor is never PASS.

### 4.6 Recovery and gate transition integration

The gate core defines restore phases, but the current runtime adapter does not yet provide a complete restore-specific audited lifecycle for SNAPSHOT_VERIFIED, RESTORING, VERIFYING, READY_TO_OPEN, and RECOVERY_REQUIRED. A dedicated server-derived transition adapter is still required.

The adapter must validate actual server-side facts and gate generation; never accept client booleans such as `writesComplete`, `cellsMatch`, or `metadataMatch` as proof. The restore envelope phase and gate phase must be reconciled after every transition. Because they are separate property records, transition intent and read-back receipts must be persisted to recover safely from interruption.

Recovery inspection is read-only by default. It must report:
- gate phase/generation and active gate blockers;
- operation evidence validity/binding;
- backup identity/fingerprint/checkpoint;
- restore envelope schema/revision/digest;
- worker lease and active batch;
- last STARTED/terminal audit events and ambiguity;
- writer cursors and receipts;
- independent verifier cursors/mismatch;
- target sheet IDs/dimensions where safely readable.

No automatic TTL expiry, lease takeover, session deletion, cursor reset, retry of a new batch, or gate opening is allowed. A recovery action requires a separately authorized and audited operator decision.

## 5. Proposed adapter interfaces (design contract, not implemented)

The following are conceptual interfaces, not existing functions.

### 5.1 Runtime dependency boundary

`createMantulRestoreRuntimeDeps_()` should return server-owned dependencies only:
- pinned source/target/backup spreadsheet IDs and canonical sheet specs;
- Script Properties accessor;
- the one ScriptLock accessor;
- Spreadsheet open/range accessors;
- audit ledger read/append accessors;
- clock/ID helpers;
- existing Operation Evidence validator;
- existing gate state parser and low-level lease/session inspectors.

No client-supplied IDs, schema, evidence record, generation, cursor, batch range, or approval booleans may be authoritative.

### 5.2 Persistence API

- `readRestoreEnvelopeLocked_(props, expectedOperationId)`: read, parse, strict-validate schema, revision, digest, operation binding, session, lease, writer/verifier state.
- `writeRestoreEnvelopeCASLocked_(props, expectedRevision, nextEnvelope)`: verify current revision, canonicalize, enforce 8,000-char cap, setProperty, read back, re-parse, verify exact payload and revision.
- `withRestoreMetadataLock_(callback)`: one ScriptLock acquisition only; callback may call low-level non-locking gate/persistence helpers but may not call any wrapper that reacquires ScriptLock.

### 5.3 Worker admission and lease API

- `acquireRestoreWorkerLease_()`: under the single metadata lock, require gate phase MAINTENANCE_READY or the exact allowed restore phase, unchanged gate generation, no app/import/build blockers, valid restore envelope, and no existing worker lease. Persist lease + session revision before returning.
- `releaseRestoreWorkerLease_()`: under the same lock, require exact worker/token/session/operation match, no active writer/verifier batch, no persistence/audit ambiguity, and terminal writer/verifier state appropriate to the release point. Never release after an ambiguous operation.
- No TTL. A stale lease is an operator blocker.

### 5.4 Range adapter API

- `readBackupBatch_(binding, batch)`
- `readTargetBatch_(binding, batch)`
- `writeTargetBatch_(binding, batch, values)`
- `clearTargetTailBatch_(binding, batch)`
- `readTargetBatchBack_(binding, batch)`

Every function validates pinned workbook ID, tab ID, row bounds, column width, and canonical schema. The adapter must never derive a range from untrusted client input.

### 5.5 Audit adapter API

- `ensureRestoreAuditEvent_(event)`: deterministic event ID, exact canonical payload, lookup/reconcile before append, append/read-back, duplicate/conflict/ambiguity classification.
- `readRestoreAuditEvent_(eventId)`: return ABSENT, EXACT_MATCH, CONFLICT, or AMBIGUOUS; never infer success from a thrown append.
- Audit I/O is always outside the restore metadata lock. The shared ScriptLock contention problem must be resolved/measured before implementation.

### 5.6 Writer/verifier/recovery coordinator API

- `runRestoreWriterSlice_()`: one bounded deterministic batch or bounded time slice; no public endpoint.
- `runRestoreVerifierSlice_()`: separate bounded full-cell comparison batch.
- `inspectRestoreRecovery_()`: read-only diagnostic; no state mutation.
- `reconcileRestoreAmbiguity_()`: future explicit operator-authorized action only; not part of the first adapter slice.
- `transitionRestoreGate_()`: future server-derived, audited gate transition; no client-supplied proof booleans.

These names are proposals only. Do not add them to source until implementation is separately approved.

## 6. Failure matrix and mandatory behavior

| Failure point | Required behavior |
|---|---|
| ScriptLock timeout/contention | No operation I/O; retain current state; report lock unavailable |
| Envelope corrupt, oversized, wrong revision, wrong digest, wrong operation | Fail closed; read-only inspect; no range I/O |
| Property write/read-back ambiguous | Do not continue; re-read and reconcile exact revision/payload; no new batch |
| Gate phase/generation/blocker mismatch | No lease acquisition or write; preserve all records |
| STARTED audit absent/ambiguous/conflicting | No range I/O until exact STARTED event is reconciled |
| Backup open/read/schema/manifest mismatch | No target write; preserve lease/session and stop |
| Target sheet ID/schema/grid capacity mismatch | Stop before RESTORING; no resize/create/delete |
| Backup/target range read fails | Keep active batch; no cursor advance |
| setValues/clearContent throws or times out | Keep active batch and lease; re-read exact target range; only replay same batch after binding validation |
| Read-back mismatch | Mark recovery required; no cursor advance, no next batch |
| Terminal audit append/read-back ambiguous | Operation may already have changed cells; inspect target and event ID; no blind write retry or lease release |
| Lease token/session/generation changes during I/O | Reject receipt; preserve unresolved batch; stop |
| Verifier mismatch or incomplete cursor | RECOVERY_REQUIRED / INCOMPLETE; never VERIFY_PASS |
| Execution timeout/process termination | Resume only from persisted active batch/cursor after read-only binding validation |
| Manual/external edit detected or suspected | Stop and require write-freeze/operator review; gate cannot prevent non-cooperating edits |
| Gate/envelope phase disagreement | Read-only reconcile; no automatic phase advancement or gate open |

## 7. Implementation and test sequence after separate approval

### Stage 0 — design sign-off (current stage)
- Review this contract and resolve the shared ScriptLock/audit design decision.
- Confirm the isolated Apps Script project and test workbook strategy.
- Approve the runtime adapter scope explicitly.
- No code/service access in this stage.

### Stage 1 — isolated persistence and lock adapter
- Use a separate non-production Apps Script project so Script Properties and ScriptLock are not shared with production.
- Test canonical serialization, max envelope size, read-back, corrupt/unknown schema, revision conflict, write-before/after-apply ambiguity, lock contention, nested lock rejection, and process interruption.
- Verify no production IDs or production property keys are reachable.

### Stage 2 — isolated audit adapter
- Test deterministic event IDs, exact payload reconciliation, append/read-back, duplicate rows, same-ID/different-payload conflict, ambiguous append-after-apply, read-back failure, concurrent identical events, and lock timeout.
- Measure the existing shared ScriptLock audit I/O behavior; decide whether restore audit can safely reuse it or needs a reviewed sink strategy.

### Stage 3 — isolated Spreadsheet range adapter
- Use only the test workbook and pinned test backup.
- Test exact sheet IDs, headers, dimensions, 250/500/1,000-row batches, dates, blank cells, numeric/string/boolean values, target-already-matches skip, partial write replay, clear-tail bounds, read-back, and injected failures.
- Measure runtime, quotas, and timeout headroom.

### Stage 4 — isolated writer + persistent verifier + recovery
- Integrate the real service adapters in the separate project.
- Force termination at each boundary: before STARTED, after STARTED, after target write, after read-back, after persistence apply, after terminal audit append, and between P2/P34.
- Prove exact resume/reconciliation and fail-closed behavior. Full independent verification must run from a new cursor.

### Stage 5 — production proposal (not authorized by this document)
- Re-run non-production evidence and capacity checks.
- Review backup authenticity limits, external write freeze, operational runbook, operator identity, audit recovery, and all quotas.
- Present a separate production change plan and obtain explicit approval before any production resource is read or mutated for restore.
- Deployment remains user-managed; never use Manage deployments.

## 8. Blockers and disposition

| Priority | Blocker | Disposition |
|---|---|---|
| BLOCKER | No restore-specific real Script Properties/ScriptLock adapter | Implement only after explicit approval, in isolated project first |
| BLOCKER | Existing audit append is not event-ID idempotent and holds shared ScriptLock during Sheets I/O | Design/measure restore-specific reconciliation; do not claim fake audit proves runtime |
| BLOCKER | Gate and restore envelope are separate records; no cross-record atomic transaction | Intent/read-back/reconciliation protocol required |
| BLOCKER | No persistent runtime independent verifier or recovery endpoint | Implement/test in isolated project after writer/persistence contracts |
| BLOCKER | No measured real batch/quota/timeout behavior | Benchmark isolated project before selecting slice budget |
| BLOCKER | No current in-place target capacity proof from this review | Re-read actual target metadata only under a separately approved preflight; no grid growth |
| HIGH | Operation Evidence fingerprint is consistency evidence, not authenticated signature | Keep external write freeze; document trust boundary; consider stronger authenticity only as separate design |
| HIGH | Source revision/Drive timestamps are non-atomic drift sentinels | Use as preflight evidence only; stop on drift; never claim atomic snapshot |
| HIGH | Shared ScriptLock contention with gate/audit/dashboard operations | One-lock ordering and measured timeout budget required |
| HIGH | 8,000-character fake envelope bound not measured against real Apps Script property behavior | Measure max payload in isolated project; never truncate |
| HIGH | External/manual edits bypass Maintenance Gate | Enforce operational write freeze and operator confirmation |

## 9. Final review decision

- The existing architecture is suitable to continue; a rebuild is not justified by the current evidence.
- The 81/81 fake/in-memory operator PASS checkpoint is accepted as the current contract baseline.
- Restore production readiness remains **NOT READY**.
- The next step is to obtain explicit approval for **Stage 1 isolated runtime adapter implementation**, after deciding the shared ScriptLock/audit reconciliation strategy and confirming the separate non-production Apps Script project.
- This review does not authorize runtime adapter implementation, production preflight, production resource access, restore, gate transition, or deployment.
