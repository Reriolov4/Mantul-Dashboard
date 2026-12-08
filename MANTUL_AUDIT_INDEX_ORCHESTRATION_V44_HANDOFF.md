# Mantul Audit EVENT_ID Orchestration — V44 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Static mapping of remaining native coordinator integration call sites after V42/V43 canonical-only fake composition. No operational source edits.

## V44 purpose

V42 demonstrated the canonical-only session shape fits the 8,000-character envelope cap across five lifecycle stages. V43 passed fake-only restart and commit cut-point tests. V44 now maps the exact gaps between those contracts and the current native cross-layer coordinator so a later operational patch can be reviewed as a bounded change set.

## 20 static assertions

The source runner verifies:
- native persistence still rebases expected revision from a fresh read and has no worker-observed revision token;
- native audit still increments fixture-local auditSequence and calls legacy `store.appendAudit`;
- writer uses the pure prepare/confirm core and persists its active batch before range I/O, but lifecycle audit calls remain legacy;
- lease release checks writer activeBatch only;
- verifier uses the pure prepare/compare core, but audit calls remain legacy and compare clears activeBatch;
- V30 terminal receipt helper writes both pendingTerminalReceipt and a generic root session.lastBatchReceipt alias;
- V42 canonical-only serializer and V43 fake cut-point store are not native coordinator callers;
- native coordinator fixture has no canonical coordinatorAuditState owner;
- production/gate authorization remains false.

A pass confirms the expected gaps are still present; it is not an integration-ready signal.

## Bounded future operational patch plan (not authorized here)

1. Add a worker load token that carries the original envelope revision; commit exactly against that observed revision and reject stale workers without rebase.
2. Normalize canonical audit state into session.coordinatorAuditState; derive and validate Stage2 projections before calls; strip them before persistence.
3. Replace the legacy appendAudit callback with explicit descriptor persist → dispatch intent persist → sink append once → explicit ACK observation → ACK persistence.
4. Gate writer prepare/range I/O, verifier prepare/compare, next batch, lease release and terminal readiness on pending/ambiguous audit state.
5. Persist terminal verifier receipt in coordinatorAuditState.pendingTerminalReceipt before verifier activeBatch is cleared or terminal audit is emitted; never alias it to writerSession.lastBatchReceipt.
6. Add read-only reload/reconciliation entrypoint; no automatic retry after ambiguous dispatch.
7. Preserve the 8,000-character envelope guard and prove actual maximum-case size before any runtime authorization.
8. Only after isolated fake contracts, runtime-specific design review, and explicit authorization should native operational source changes be considered.

## Artifacts

- `FactCompactionProductionRestoreV44NativeIntegrationDeltaContract.gs`
- `scripts/test-mantul-restore-v44-native-integration-delta.js`
- V44 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

## Verification

Workflow #843 / run `47953631629` concluded **SUCCESS**. V44 passed 20/20 static source assertions, the complete Node suite passed, and 98 files synchronized to the isolated Apps Script test project. The seven findings are confirmed gaps; no operational coordinator or adapter was modified or executed.

## Boundaries

Static source inspection only. No operational coordinator/adapter modifications or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
