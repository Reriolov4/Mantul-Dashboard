# Mantul Audit EVENT_ID Orchestration — V29 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Static source-to-contract mapping only. No operational integration.

## Purpose

V29 maps the V28 proposed invariants to the actual current source owners.
The goal is to identify the minimum native integration boundary and determine
whether current source already provides the required guarantees.

## Source map

| Contract area | Actual source owner | Current behavior | Mapping result |
|---|---|---|---|
| Writer batch lifecycle | `FactCompactionProductionRestoreSessionCore.gs` | `mantulProdRestorePrepareWriteBatch_` replays an existing active batch; `mantulProdRestoreConfirmWriteBatch_` stores `lastBatchReceipt` and clears `activeBatch` | No coordinator audit descriptor interlock in session core |
| Writer lease release | `mantulProdRestoreSessionCore.gs` | `mantulProdRestoreReleaseWorkerLease_` validates session/lease and blocks only when `activeBatch !== null` | Pending audit descriptor / ambiguity not represented in helper contract |
| Verifier batch lifecycle | `FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs` | `mantulProdRestoreVerifyPrepareBatch_` binds active batch; `mantulProdRestoreVerifyCompareBatch_` clears active batch on success and mismatch | No native durable terminal receipt in verifier core; V25 adds it in a test bridge |
| Cross-layer orchestration | `FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs` | Writer/verifier coordinator persists sessions, calls legacy audit callback, performs fake range I/O | No native Stage 2 descriptor owner or native reconcile/resume entrypoint |
| Cross-layer persistence | `FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs` | Persists coordinator session + worker lease in revisioned envelope | Pending descriptor could be carried as session data, but no native owner/state transition enforces it |
| Envelope revision helper | `FactCompactionProductionRestorePersistenceAuditContract.gs` | `mantulRestoreNextEnvelope_` rejects supplied expected revision mismatch | Pure helper only; does not itself establish multi-execution CAS |
| Fake metadata store | `FactCompactionProductionRestorePersistenceAuditContract.gs` | One in-memory `withLock` serializes save/readback; fake audit sink is separate | Not evidence of Script Properties atomicity or cross-execution stale-writer protection |
| Stage 2 event identity | `FactCompactionProductionRestoreEventDescriptorContract.gs` | Prepare/rebuild/ack primitives create canonical immutable descriptor and advance sequence after matching ACK | Primitives exist; current legacy coordinator callback does not invoke them |
| V25 verifier receipt composition | `FactCompactionProductionRestoreV25ActualCoordinatorDurableVerifierReceiptContract.gs` | Test bridge replaces `mantulProdRestoreCrossLayerAudit_` and injects receipt/descriptor lifecycle | Test-only proof, not native source ownership |
| Operator authorization / Maintenance Gate | Separate Gate lifecycle | Not part of Stage 2 batch audit descriptor contract | Must remain separate; V29 does not merge or replace it |

## Findings

1. The smallest *conceptual* owner is the cross-layer coordinator session
   envelope: it already persists the writer/verifier sessions and worker
   lease. A future native owner could persist the pending Stage 2 descriptor,
   its ACK state, and audit ambiguity there.
2. The lease release helper is lower-level and currently knows only the
   writer session. It cannot independently guard a coordinator-owned pending
   audit descriptor. Release must therefore be gated by the coordinator
   before invoking the lower-level release helper, or the API must be widened
   under a separately reviewed implementation proposal.
3. Verifier prepare and compare functions are pure session transitions.
   The coordinator must persist a terminal receipt before descriptor
   preparation after compare clears `activeBatch`; V25 demonstrates this
   only through an injected test bridge.
4. The legacy audit callback uses an in-memory `auditSequence` and direct
   fake-store append. It does not call the Stage 2 descriptor builder.
5. The persistence helper derives its expected revision from a fresh store
   read inside coordinator persistence. This checks monotonic revision for
   that save, but it does not compare against the revision originally read
   by the worker when it made its state transition. A stale in-memory
   coordinator state could therefore be re-enveloped against a newer revision
   unless a caller-observed revision / generation is explicitly bound.
6. The fake store's single-process lock serializes calls within one object.
   It does not establish real Script Properties atomicity, ScriptLock
   coordination across executions, or distributed CAS.
7. No native read-only coordinator resume/reconciliation entry point was
   found. Stage 2 read-only reconciliation exists as a separate contract,
   and V25 calls it only from its fake bridge test.

## V29 static verification

Added:
- `scripts/test-mantul-restore-v29-source-to-contract-mapping.js`
- CI hook in `scripts/test-mantul-audit-event-id-index-contract.js`

The runner contains 12 source assertions. All 12/12 passed in workflow #703:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47945851137
The full Node suite and isolated Apps Script source synchronization succeeded.
This was source push only: no Apps Script function execution and no deployment.

## Decision

**Do not integrate yet.** The mapping confirms that a native implementation
requires a coordinated change across:
- coordinator envelope/session ownership,
- writer and verifier transition guards,
- verifier terminal receipt retention,
- Stage 2 descriptor prepare/ack/reconcile lifecycle,
- caller-observed revision conflict handling.

This is not a safe one-line adapter substitution. Keep operational
coordinator unchanged. Next design step should specify an explicit persisted
coordinator audit state schema and transition API, including a revision
token captured at load and compared at commit. Only after that schema is
reviewed should implementation be considered.

## Hard boundaries

No EVENT_ID adapter runtime invocation, Apps Script function execution,
Apps Script services, real sink, spreadsheet/range I/O, Script Properties,
real locks, production/backup/FACT/Gate/restore writer, trigger, deployment,
or permission changes.

Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
Production restore remains **NOT READY**. No exactly-once claim.
