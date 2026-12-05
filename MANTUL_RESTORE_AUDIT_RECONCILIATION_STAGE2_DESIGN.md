# MANTUL RESTORE AUDIT RECONCILIATION — STAGE 2 DESIGN

Status: DESIGN ONLY — NOT APPROVED FOR RUNTIME IMPLEMENTATION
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
- Do not hold the global ScriptLock across Spreadsheet I/O in the restore audit writer.
- Use deterministic event identity plus sink-level lookup/reconciliation to handle concurrent duplicate attempts.
- If the selected sink cannot provide a safe uniqueness/serialization primitive, concurrent append cannot be claimed exactly-once. The contract must report that limitation and use fail-closed reconciliation; do not simulate atomicity with a process-local lock.
- A short ScriptLock may protect Script Properties intent/sequence allocation only. Release it before audit spreadsheet operations.
- Lock timeout/contention is a distinct result (LOCK_UNAVAILABLE), not permission to append without the required intent or to retry blindly.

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

Runtime implementation requires separate explicit user approval after the pure contract and test sink design are reviewed. No runtime audit adapter is authorized by this document.

## 8. Explicit non-goals

No production audit append, gate transition, restore writer, SpreadsheetApp range adapter, FACT access, backup inspection, deployment, trigger, or maintenance operation. Stage 2 design completion does not mean restore is ready.


## 7A. Pure/fake contract implementation checkpoint

Source: `MantulRestoreAuditReconciliationContractStage2.gs`; entrypoint: `testMantulRestoreAuditReconciliationContractStage2()`. The module is pure/in-memory and deliberately does not access Apps Script services or the dedicated audit test sink. It contains 26 cases covering deterministic identity, canonical payload equality, schema rejection, append-once, precheck/readback, definite and ambiguous outcomes, read-only later reconciliation, duplicate/conflict detection, read failures, ACK gating, and concurrent precheck race behavior. The race test intentionally demonstrates that a sink without atomic uniqueness can accept duplicate concurrent appends; later reconciliation detects the duplicate and fails closed. No exactly-once claim is made. Source was pushed to the isolated test Apps Script project successfully in workflow [47486640587](https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47486640587), commit `27f7aaca568fc155f7cf94640b96624a6665f08a`. Operator execution of the 26-case function is still pending. Runtime adapter remains unauthorized.


## 7B. Fake digest helper correction

The first operator execution exposed one shared test-fixture defect: the deterministic fake digest emitted 32 hex characters while the contract validates a 64-character digest representation. The helper now uses eight 32-bit deterministic lanes to emit 64 hex characters. It is explicitly non-cryptographic and test-only; it is not SHA-256 and is prohibited for runtime or production identity. Commit `23f5d7a3509747075d1056b4c808c521fb3a20ee`; isolated source push workflow `47487240384` completed successfully. Await a fresh operator execution before declaring the 26-case contract PASS.

## 7C. Operator execution — pure contract PASS

Operator ran `testMantulRestoreAuditReconciliationContractStage2()` at 13:14:37 on 5 December 2026. Result: `ok:true`, `tests:26`, `failures:[]`. All safety flags were false: no runtime integration; no Spreadsheet, Drive, Script Properties, LockService, Maintenance Gate, restore writer, or production resource access; and no production mutation. The report explicitly states `exactlyOnceClaimed:false` and `concurrentUniquenessProven:false`.

This closes the pure/in-memory contract validation checkpoint only. It does not prove real Spreadsheet concurrency, atomic uniqueness, or exactly-once append. No runtime audit adapter is implemented or authorized; no event was appended to the dedicated test sink. Production restore remains NOT READY. Next work is a design/review of sink-level serialization or uniqueness and race handling. Any runtime implementation or test-sink append requires separate explicit approval.
