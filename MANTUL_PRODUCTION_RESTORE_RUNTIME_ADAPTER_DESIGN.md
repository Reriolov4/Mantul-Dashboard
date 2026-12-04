# Mantul Production Restore — Apps Script Runtime Adapter Design Review

Status: DESIGN ONLY — NOT IMPLEMENTED
Date: 4 December 2026
Branch: `perf/page2-single-pass`

## 1. Validation baseline

The operator ran `testMantulProductionRestoreFakeRuntimeAdapter()` at 17:53:12:
- `ok:true`, 25 assertions, `failures:[]`.
- `runtimeIntegrated:false`, `productionResourcesAccessed:false`, `spreadsheetAccessed:false`, `scriptPropertiesAccessed:false`, `lockServiceAccessed:false`, `auditLedgerAccessed:false`, `gateTransitionAllowed:false`, `productionMutationAllowed:false`.

This proves only the in-memory orchestration harness. It does not prove real ScriptLock contention, PropertiesService durability/limits, SpreadsheetApp range behavior, audit delivery, quotas, or production readiness.

Source workflow checks:
- Run #1339 / `47318934716`, commit `bc3f4d1397634becf66b2e34c5ffe2d44fd206c6`: SUCCESS; `Push source to Apps Script`: SUCCESS.
- Run #1340 / `47318979432`, commit `ee213a87267f713e8936697ce04ac37c5898e9dd`: SUCCESS; `Push source to Apps Script`: SUCCESS.
- Run #1341 / `47318993550`, commit `e44357ef7f3808f0ac29953c618d74cfe4b0ed40`: SUCCESS; `Push source to Apps Script`: SUCCESS.

## 2. Existing contracts reviewed

- `FactCompactionProductionRestoreSessionCore.gs` owns pure session validation, lease rules, deterministic batch preparation, receipt validation, cursor advancement, and completion.
- `FactCompactionProductionRestoreFakeRuntimeAdapter.gs` models a two-phase batch: persist active batch under metadata lock; perform backup/target I/O outside lock; exact read-back; reacquire metadata lock and confirm only if active batch and lease still match.
- `FactCompactionProductionBackupOnlyReader.gs` validates backup evidence independently from the current live source.
- `FactCompactionProductionRestoreCore.gs` produces a read-only in-place plan preserving existing FACT sheet IDs and requiring zero grid growth.
- `MaintenanceGateAdapter.gs` already has audited operator lifecycle and a ScriptLock-protected operational audit ledger. The ledger explicitly is operational, not immutable/tamper-proof.

## 3. Critical implementation decisions

### 3.1 Persistent state envelope

Use one versioned Script Properties key for the restore worker's complete mutable metadata envelope, rather than separate session and lease keys. Proposed shape:

```json
{
  "schemaVersion": 1,
  "operationId": "...",
  "revision": 17,
  "session": { "...": "pure restore session record" },
  "lease": { "...": "worker lease record" },
  "updatedAt": 0,
  "stateDigest": "..."
}
```

Rationale:
- A single envelope avoids split-brain states such as a new session with an old lease or vice versa.
- `revision` provides optimistic identity for the read/modify/write cycle and stale-worker detection.
- Digest is a corruption/consistency check only; it is not authentication.
- Never store source/backup FACT cell matrices or row payloads in Script Properties. Store only bounded metadata and active batch descriptors.

Required adapter behavior:
1. Acquire ScriptLock with a bounded wait; fail closed if unavailable.
2. Read and strictly parse the envelope; reject missing, corrupt, wrong-version, wrong-operation, or invalid-digest state.
3. Apply one pure transition to a cloned envelope.
4. Increment revision and serialize deterministically.
5. Check serialized byte/character size against a conservative configured ceiling below the documented per-property limit. Do not assume the quota; verify the current Apps Script Properties limits before implementation and test realistic worst-case session size.
6. Write the single property, read it back, and compare the exact serialized value (or canonical digest plus exact schema). Do not continue to range I/O unless persistence is acknowledged.
7. Release ScriptLock in `finally`.

A failed set/read-back is an ambiguous persistence result. The caller must stop before spreadsheet I/O, retain the operation as unresolved, and use a read-only recovery inspection to determine whether the intended revision was persisted. Never blindly retry a different transition.

### 3.2 Lock scope and ordering

- ScriptLock protects only short read/validate/modify/write/read-back operations on the single metadata envelope.
- Never hold ScriptLock while reading backup ranges, reading/writing/clearing target ranges, flushing SpreadsheetApp, waiting on a user, or doing full-cell verification.
- The existing operational audit writer also obtains ScriptLock. Therefore **never call the audit writer while holding the restore metadata ScriptLock**; nested acquisition can deadlock or time out.
- Use a strict sequence: metadata critical section -> release lock -> audit append/acknowledgement -> spreadsheet I/O -> read-back -> metadata critical section. Where an audit event is required before I/O, failure to acknowledge it prevents I/O.
- All competing restore workers must use the same ScriptLock + envelope. The lock only coordinates cooperating executions in the same Apps Script project; it cannot stop manual spreadsheet edits or code paths that bypass the adapter.

### 3.3 Lease lifecycle

- Lease has an unpredictable token, worker ID, operation/session ID, acquisition timestamp, and envelope revision; no TTL/automatic expiry.
- Acquisition is an atomic check-and-set inside the metadata lock. Any existing lease blocks a second worker.
- Every commit rechecks exact lease token, worker ID, session ID, operation ID, active batch key, and expected revision/cursor.
- Release is allowed only when no active batch is unresolved and the lease identity matches exactly.
- A stale or ambiguous lease is a manual recovery blocker. No auto-expiry, auto-release, or silent takeover.
- A worker that loses its lease during I/O must not confirm the batch. Its range I/O may already have happened; the next admitted worker must replay the same active batch by inspecting the exact target range.

### 3.4 Batch and spreadsheet I/O

For each batch:
1. Under metadata lock, validate session + lease, derive deterministic batch, persist `activeBatch` and new revision.
2. Release lock. Read the exact backup range (WRITE_VALUES only), read exact target range, and compare.
3. If target already equals expected values, skip duplicate write; otherwise write the exact range. For CLEAR_TAIL, clear only the planned schema columns and rows.
4. Read the same target range back and require exact matrix equality (including dimensions and blank-cell representation).
5. If read-back differs or throws, do not advance cursor; leave active batch persisted.
6. Reacquire metadata lock. Re-read envelope and verify revision lineage, active batch key, lease identity, operation binding, and expected cursor. Confirm through the pure core and persist/read-back the next envelope.
7. If confirmation persistence is ambiguous, stop. On resume, inspect persisted state and target; do not invent a new batch key.

External/manual write freeze remains essential: ScriptLock does not lock Google Sheets against human edits or other scripts that do not honor this protocol. Source/backup revision sentinels are not an atomic transaction.

### 3.5 Audit lifecycle and ambiguous delivery

Existing operator lifecycle semantics are strong in one respect: AUTHORIZED and STARTED must be acknowledged before the operation callback runs; failure to record STARTED prevents callback execution; terminal audit failure is surfaced as an uncertain operation result. However, the existing operational audit append routine appends at the next row and read-backs that row; it does not perform event-ID deduplication/reconciliation if a write succeeds but the response/read-back fails.

Required restore-specific audit behavior before runtime implementation:
- Operator-level restore start must use the existing audited operator authorization lifecycle. Do not create a public RPC or client-supplied authorization boolean.
- Every restore operation/batch event needs a deterministic unique event identity, e.g. operation ID + batch key + event phase.
- Audit append must be idempotent or reconcilable: under the audit ledger lock, search/reconcile an existing event ID before appending; exact duplicate payload is acknowledged, conflicting duplicate payload is a hard failure. If append outcome is ambiguous, inspect by event ID before retrying.
- Never claim an event is recorded merely because `appendRow`/setValues returned. Require flush + exact read-back.
- If required PREPARED/STARTED audit cannot be acknowledged, do not start spreadsheet I/O. If terminal audit cannot be acknowledged after I/O, preserve the active batch/session and mark the operation outcome uncertain; resume by reconciliation, not by starting a new batch.
- The audit ledger is operational evidence only, not tamper-proof or authenticated. Continue to label it accordingly.

### 3.6 Independent verification and recovery

- Batch read-back is not the final restore verification.
- After all writes and schema-width tail clears complete, run a separate full-cell verifier from row 1 using an independent cursor and compare every cell against the pinned backup. Do not reuse write receipts as proof.
- Verification cursor/results must be persistent, bounded, resumable, and independently auditable. A timeout or incomplete compare is not PASS.
- A mismatch, corrupt envelope, stale lease, audit ambiguity, source/backup identity mismatch, or external drift moves the operation to a manual recovery-required condition. Preserve blockers and evidence.
- No worker may transition Maintenance Gate or open it. Gate transitions remain separate, explicitly audited operator actions after all evidence is reviewed.
- Existing backup fingerprint is a consistency checksum, not an authenticated signature. Preserve that limitation in all operator reports.

## 4. Required fake-only tests before any real runtime adapter

Add a separate fake persistence/audit adapter suite before implementing Apps Script services:
1. Single-envelope round-trip, canonical serialization, revision increment, and digest verification.
2. Corrupt JSON, unknown schema version, oversized payload, wrong operation ID, and digest mismatch all fail closed.
3. Save succeeds but read-back fails; save fails before write; save succeeds but reports error — all stop before range I/O and require state inspection.
4. Two competing workers: one lease wins, second is rejected; lock timeout/release failure is surfaced; no TTL.
5. Stale revision, stale active batch, changed lease, and duplicate confirmation are rejected.
6. Audit append duplicate event ID with same payload is idempotently acknowledged; same ID with different payload is rejected; ambiguous append is reconciled without duplicate row.
7. Audit STARTED failure prevents any range I/O; terminal audit failure leaves state recoverable and outcome uncertain.
8. Lock ordering tests prove audit is never invoked while metadata lock is held and spreadsheet I/O is never invoked while metadata lock is held.
9. Full verifier tests: exact match, mismatch, blank cells, partial batches, cursor replay, timeout/incomplete state, and no PASS until every cell is compared.
10. Recovery tests: corrupted/ambiguous state never auto-clears lease/session and never opens gate.

These tests remain fake-only. They still cannot prove actual Apps Script concurrency or service semantics.

## 5. Explicit non-goals and stop conditions

Do not implement or invoke production writer, restore entrypoint, real PropertiesService/LockService adapter, full-cell verifier runtime, or gate transitions as part of this design review. Those require a separate implementation review and explicit operator approval.

Do not touch `P1_FACT`, RAW, INDEX, Page 2/3/4 facts, cache, triggers, imports, refresh/build, publish, or deployments. Do not use Manage deployments.

Operational state remains: Maintenance Gate `MAINTENANCE_READY`; external/manual write freeze must remain in place. Production restore is NOT READY.


## 6. Test-only persistence/audit contract added (4 Dec 2026)

The first contract layer is now represented by `FactCompactionProductionRestorePersistenceAuditContract.gs`. It is deliberately an in-memory fake and pure contract, not an Apps Script adapter.

- One canonical envelope binds schema version, operation ID, revision, session, worker lease, update timestamp, and injected digest. Maximum serialized envelope size is 8,000 characters.
- Canonical serialization and revision monotonicity are checked before fake persistence accepts an update.
- Fake property-store cases include corrupt/unknown schema, operation mismatch, digest tampering, oversized metadata, lock contention, nested lock rejection, write failure before apply, write outcome ambiguous after apply, and read-back ambiguity.
- Fake audit cases include deterministic event-ID idempotency for identical payloads, rejection of conflicting payloads, ambiguous append reconciliation, and enforcement that audit cannot run while the metadata lock is held.
- Sequencing assertions require STARTED audit acknowledgement before any modeled range I/O; terminal audit ambiguity remains unresolved. There is no auto-release or gate transition.
- The injected digest is only a consistency checksum, not authentication.

The operator entrypoint is `testMantulProductionRestorePersistenceAuditContract()` (25 assertions). This test has not yet been run in Apps Script. Passing it will validate only the fake contract, not real PropertiesService/ScriptLock/audit spreadsheet behavior. The next stage remains fake independent verifier/recovery invariants; no production adapter or restore runtime is authorized by this test.

## 7. Independent verifier and recovery fake contract — 4 December 2026

The persistence/audit contract suite was run by the operator at 18:14:01 and passed 25/25 with all runtime/resource/gate/mutation flags false. This validates only in-memory contract behavior.

A separate pure contract and in-memory harness was added in `FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs`:
- A distinct verification session and independent row cursor are created from pinned operation/source/target/backup/manifest/currentness/gate bindings.
- The verifier compares all FACT schema cells from row 1 through each targetLastRow. Rows beyond backupLastRow are expected blank, so stale tail values are detected.
- Backup row-1 headers must match pinned schema headers; target cells must then match backup values exactly.
- Cursor advances only after an entire bounded batch compares equal. Active batch replay preserves the same key/range. Batch size is capped at 1,000 rows.
- Any mismatch moves the verifier to RECOVERY_REQUIRED with a sheet/row/column coordinate. No repair is attempted.
- Incomplete/timeout state cannot pass. VERIFIED is emitted only after every row in both FACT sheets has been compared.
- Recovery inspection remains read-only and fail-closed. It blocks on mismatch, unresolved batch, persistence/audit ambiguity, lease, source drift, invalid/unconfirmed backup identity, or a gate phase other than MAINTENANCE_READY. It never clears session/lease or transitions the gate.

The suite `testMantulProductionRestoreIndependentVerifierRecoveryContract()` is a fake-only contract test, not a persistent verifier runtime. It does not exercise SpreadsheetApp, PropertiesService, ScriptLock, audit storage, actual timeouts, or real external-edit races. Its 26 assertions require operator execution after source sync. Do not implement a production verifier or recovery endpoint from this test alone.


## 8. Retest failure: verifier fake harness fixture correction (4 Dec 2026)

The operator's 22:01:46 run reported 9/26 failed assertions, with no Apps Script or production resources accessed. Static review isolated two test-harness defects: (1) the matrix fixture populated row 1 with sample data instead of the pinned schema header, causing downstream exact-match, tail, partial/full completion, and recovery assertions to fail at the header check; (2) two negative-binding assertions omitted the common `MANTUL_PROD_RESTORE_VERIFY_` error prefix. The source correction changes only the in-memory fixture and expected error prefix; it does not change verifier/recovery state-machine behavior or integrate any runtime service.

Correction commit: `24987da9fd2b91badad2de8fed2aa38b52dfd93a`. Operator must rerun the same 26-assertion test only after exact source-push step SUCCESS. Passing remains evidence for the fake contract only, not a runtime verifier or restore readiness. Gate remains MAINTENANCE_READY; no production resource or P1_FACT touched.


## 9. Combined contract validation and runtime readiness gate (4 Dec 2026)

The operator ran `testMantulProductionRestoreIndependentVerifierRecoveryContract()` at 22:07:41: 26/26 PASS, no failures, and all runtime/resource/gate/mutation flags false. The three primary pure/fake layers total 38 + 25 + 26 = **89/89 assertions**. This is not runtime integration. The separate fake runtime adapter (25), in-place planner (13), and backup-only reader (13) suites are separate fake-only results.

A combined review is recorded in `MANTUL_PRODUCTION_RESTORE_RUNTIME_READINESS_REVIEW.md`. Key blockers before a real adapter: canonical FACT schema must be sourced from server-owned constants rather than caller-supplied verifier headers; recovery boundary must strictly validate the complete persisted verifier session/envelope and all operation/evidence bindings; persistence/audit lease-preservation fake tests need strengthening; existing operational audit append does not yet provide restore-specific event-ID reconciliation; real Apps Script service semantics, quotas, timeouts, concurrency, and external edit races remain untested.

Next stage is fake-only contract hardening plus cross-layer coordinator tests. Do not implement or invoke real PropertiesService/ScriptLock/SpreadsheetApp adapter, writer, verifier, recovery endpoint, or restore entrypoint until these gaps are closed and a separate implementation review is approved. Gate remains documented as MAINTENANCE_READY, external/manual write freeze remains mandatory, P1_FACT is untouched, and no Manage deployments action is allowed.


## 10. Canonical FACT schema binding hardening (4 Dec 2026)

The independent verifier contract now derives its schema from the existing server-owned `MANTUL_PROD_RESTORE_SHEETS_` constant in `FactCompactionProductionRestore.gs` through `mantulProdRestoreVerifyCanonicalSchema_()`. This avoids maintaining a second copy of production headers and prevents caller/backup-provided headers from becoming authoritative.

The verifier binding includes the canonical schema version. Session creation rejects:
- an unknown caller schema version;
- any sheet name/order mismatch;
- a header array that differs from the canonical headers, even if its width is unchanged;
- a width that differs from the canonical header count;
- invalid or duplicate backup/target sheet IDs.

Persisted session validation repeats the schema-version, exact-header, exact-width, and sheet-ID checks. The fake suite now uses the canonical full-width schemas (P2: 16 columns; P34: 19 columns) and adds five assertions. The Apps Script operator test target is now 31 assertions.

This closes only the pure schema-trust gap. A future runtime binding must still independently prove spreadsheet IDs, actual sheet IDs, backup manifest identity/fingerprint, currentness binding, source revision, and gate generation using server-side evidence. This change does not implement or authorize any runtime writer, verifier, persistence adapter, recovery endpoint, or production restore.


## 11. Strict verifier-session and recovery evidence validation (4 Dec 2026)

The pure verifier contract now validates the complete session before recovery inspection. Validation includes canonical schema version and exact headers/width, session metadata and phase/status consistency, cursor and per-sheet status consistency, completion flags, and active-batch integrity (deterministic key, operation/session IDs, backup/target sheet IDs, row range, width, and evidence binding fingerprint).

The recovery inspector now requires exact evidence binding for operation ID, source ID, target ID, backup ID, manifest fingerprint, currentness binding fingerprint, source revision, gate generation, and canonical schema version. A forged VERIFIED status with incomplete cursors, an INCOMPLETE session, corrupt/stale active batch, or mismatched operation evidence is rejected. Five additional fake assertions bring the verifier/recovery suite to 36 tests.

The isolated V8 fake harness passed 36/36. This is not an Apps Script operator run and does not test persistent serialization, actual locks, audit storage, SpreadsheetApp, quotas, concurrent executions, or production state. The source commit was pushed by workflow #1376 / run `47363267920`; the exact `Push source to Apps Script` step completed SUCCESS. Operator Apps Script retest remains required.


## 12. Persistence ambiguity must preserve unresolved lease/batch (4 Dec 2026)

The fake persistence/audit suite now exercises a persisted envelope containing an active worker lease and unresolved active batch. The strengthened `NO_AUTOMATIC_LEASE_RELEASE` case injects a property write that applies but returns an ambiguous outcome; it then proves the exact batch key and lease token remain persisted, release is blocked, takeover/acquisition is blocked, and prepare returns the same replay batch rather than a fresh batch. Two additional cases cover ambiguous property read-back and ambiguous STARTED audit append with the same fail-closed preservation requirements.

The persistence/audit fake suite target is now 27 assertions and passed 27/27 in an isolated V8 harness. This still does not test real PropertiesService, ScriptLock, audit spreadsheet append/read-back, or Apps Script execution interruption. Operator Apps Script retest is required after workflow #1381's exact source-push step succeeds.


## 13. Test execution log output (4 Dec 2026)

The persistence/audit contract entrypoint previously returned its report but did not call `Logger.log`, so the Apps Script editor's Execution log could appear empty when run directly. Source commit `bd1c906d277762481abb436766d428bdc2b6a910` adds an explicit labeled JSON log while preserving the return value and all 27 assertions. Isolated V8 retest passed 27/27. Workflow #1386 / run `47365373059` completed SUCCESS with the exact `Push source to Apps Script` step SUCCESS. Operator must rerun only `testMantulProductionRestorePersistenceAuditContract()` after source sync and confirm the labeled report in Execution > Logs.
