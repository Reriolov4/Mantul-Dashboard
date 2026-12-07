# Mantul Audit EVENT_ID Orchestration — V24 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**V24 verification:** Workflow #663 / run `47846393420` — SUCCESS  
**Journal commit:** `cd42e0b91d0fdffa0fcb1cc1b7d03198fbe0e88c`

## Objective

Design and test a durable verifier batch receipt that preserves exact batch
identity after the pure verifier compare transition clears `activeBatch`.
V24 is design-first and fake-only; verifier core and coordinator source were
not modified.

## Files added / changed

- `FactCompactionProductionRestoreV24DurableVerifierBatchReceiptContract.gs`
- `scripts/test-mantul-restore-v24-durable-verifier-batch-receipt.js`
- `scripts/test-mantul-audit-event-id-index-contract.js` — CI wiring
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md` — V24 results and limitations

## Receipt contract

A pending receipt is built from the exact active verifier batch before compare
I/O. It binds:
- operationId and verifySessionId;
- batchKey and binding fingerprint;
- sheet name, backup/target sheet IDs;
- columns and exact start/end rows;
- canonical batch snapshot and digest;
- preparation timestamp.

After the actual pure compare function clears `activeBatch`, the V24 wrapper
retains a `lastBatchReceipt` with:
- the exact original batch snapshot and digest;
- terminal outcome `VERIFIED` or `MISMATCH`;
- canonical mismatch evidence and digest for mismatch;
- confirmation timestamp and receipt canonical/digest.

A terminal event payload is only exposed from a validated terminal receipt.
Mismatch state remains `RECOVERY_REQUIRED`.

## Final test result

**13/13 V24 fake-only tests passed.**

Coverage includes:
1. Exact active-batch snapshot binding.
2. Pending receipt persistence before compare.
3. Worker restart and exact pending receipt reload.
4. Pending receipt tampering rejection.
5. Success receipt retained after activeBatch clear.
6. Mismatch receipt retains canonical mismatch evidence.
7. Terminal receipt survives restart.
8. Terminal event payload binds receipt and mismatch evidence.
9. Compare result / receipt batch mismatch rejection.
10. Mismatch evidence tampering rejection.
11. Second receipt blocked while one is pending.
12. Terminal event blocked without valid receipt.
13. Mismatch remains RECOVERY_REQUIRED after terminal receipt construction.

CI #663 / run `47846393420`: **SUCCESS**  
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47846393420

The workflow's source sync to the isolated Apps Script test project is not
runtime execution. No Apps Script function or adapter was invoked.

V24 contract commit: `ee4ab85756864a2b673394fbb1e0bed0ba5e6711`  
V24 runner/schema and expected-count commits:
- `4bd7909cc99de75a2795b0062020f7f5cdf3ccd5`
- `99a6de7cd80a3fe5fc8fb4dc99228b82d2540a5f`

## Important limitation

V24 wraps the actual pure verifier prepare/compare functions and proves a
receipt state contract. It is **not yet composed into the actual cross-layer
coordinator persistence/audit lifecycle**. It does not prove Apps Script
concurrency, real persistence atomicity or runtime integration. The V23
coordinator terminal-event gap remains open until V25 composes this receipt
contract into the coordinator lifecycle.

## Next stage — V25

Compose V24 receipt transitions with the actual pure cross-layer verifier
coordinator in a dedicated fake-only runner:
- pending receipt persisted before compare;
- terminal receipt persisted after compare and before terminal audit;
- Stage 2 `VERIFY_BATCH_SUCCEEDED` and
  `VERIFY_BATCH_MISMATCH` built from exact terminal receipt payload;
- append ambiguity and worker restart followed by read-only reconciliation;
- persistence before/after-apply ambiguity;
- mismatch remains RECOVERY_REQUIRED and blocks recovery readiness;
- no sequence advancement or next batch while any descriptor is unresolved.

If current coordinator ordering cannot safely persist the receipt, document
that state mismatch before changing coordinator/core source. No in-memory
cache workaround.

## Hard boundaries

- No EVENT_ID adapter runtime invocation.
- No Apps Script service execution, real sink, spreadsheet/range I/O,
  Script Properties, or real locks.
- No production/backup/FACT/Gate/restore writer, trigger, deployment, or
  permission changes.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.
