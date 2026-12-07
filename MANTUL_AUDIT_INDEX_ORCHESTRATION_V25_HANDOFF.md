# Mantul Audit EVENT_ID Orchestration — V25 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**V25 verification:** Workflow #675 / run `47848519218` — SUCCESS  
**Journal commit:** `d614a38c78ccade3041aa2b8df9597d78ab16476`

## Objective

Compose durable verifier batch identity with the actual pure cross-layer
verifier coordinator, including Stage 2 audit descriptors and fake
persistence/reconciliation behavior. V25 remains entirely fake-only.

## Files added / changed

- `FactCompactionProductionRestoreV25ActualCoordinatorDurableVerifierReceiptContract.gs`
- `scripts/test-mantul-restore-v25-actual-coordinator-durable-verifier-receipt.js`
- `scripts/test-mantul-audit-event-id-index-contract.js` — CI wiring
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md` — V25 record

## Important design refinement — 8,000 character envelope

The first full receipt composition exceeded the existing
`MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_` limit of 8,000 characters. The
limit was not increased.

V25 uses a compact persisted receipt projection, checked against the exact
active batch before it is stored. It retains operation/session identity,
batchKey, binding fingerprint, sheet and sheet IDs, columns, exact row
range, digest of the complete identity projection, terminal outcome,
mismatch evidence/digest, and terminal receipt digest.

The terminal Stage 2 payload carries the compact identity and digests, not a
second full nested batch. This applies V24 receipt semantics using V24
canonical/digest primitives; it does not call V24's standalone receipt
builder. This distinction is intentional and must be preserved in future
handoffs.

## Actual coordinator composition

V25 invokes `mantulProdRestoreCrossLayerRunVerifier_()`. The coordinator
continues to own its actual prepare/compare transitions. The test-only bridge
replaces only the fake audit callback:
- On `VERIFY_STARTED`, it snapshots the active batch into a compact pending
  receipt and persists it before event dispatch and compare I/O.
- It builds and persists the Stage 2 descriptor before fake append.
- It advances sequence only after explicit fake ACK and persists the ACK.
- After compare clears `activeBatch`, it finalizes and persists a terminal
  receipt before constructing the terminal event.
- The terminal event is `VERIFY_BATCH_SUCCEEDED` or
  `VERIFY_BATCH_MISMATCH`, bound to receipt and mismatch digests.
- Append ambiguity leaves the exact descriptor pending for read-only
  reconciliation; no automatic second append is performed.

## Final result

**10/10 V25 fake-only tests passed.**

CI #675 / run `47848519218`: **SUCCESS**  
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47848519218

Coverage:
1. Actual verifier coordinator success and durable terminal receipts.
2. Mismatch terminal event binds canonical evidence/digest and remains
   `RECOVERY_REQUIRED`.
3. STARTED append ambiguity, persisted pending receipt/descriptor, blocked
   compare and read-only reconciliation.
4. Terminal append ambiguity, persisted terminal receipt/descriptor and
   read-only reconciliation.
5. Absent event reconciliation remains unknown without append or ACK.
6. Pending receipt persistence failure before apply blocks compare.
7. Pending receipt persistence ambiguity after apply blocks compare.
8. Terminal receipt persistence failure blocks terminal event dispatch.
9. No next batch or sequence advance while terminal descriptor unresolved.
10. Mismatch ACK does not promote verifier or recovery readiness.

Final V25 contract commit: `d2a206749cf8c8cf3cafd29ad3ca579722899a8e`  
Compact receipt refinement: `6f604da7a40e49085e141e5aaac124f69e262121`  
Final report metadata / runner commits:
- `86720ed38ab62c269e5b03d6663d5789eaa999ef`
- `7d9910be308b0459240a1336d5b40b5a56b652b4`

## Limitations

This is fake-only composition. It does not prove real Apps Script property
atomicity, ScriptLock concurrency, Sheets behavior, EVENT_ID adapter runtime
integration, or production readiness. The bridge is not an operational
caller. The fake sink is not a production audit ledger.

## Next stage — V26

Adversarial audit of the compact receipt projection:
- tampering/type mutation and operation/session/batch identity swaps;
- worker restart from serialized envelope only;
- descriptor payload binds the exact same receipt digest after reload;
- before/after-apply persistence ambiguity at every boundary;
- no next batch, lease release, or sequence advance while receipt or event
  descriptor is unresolved;
- measured envelope size and headroom against the 8,000-character cap.

Do not wire the real EVENT_ID adapter or modify operational caller source.

## Hard boundaries

- No runtime adapter or Apps Script function execution.
- No Apps Script services, real sink, spreadsheet/range I/O, Script Properties,
  or real locks.
- No production/backup/FACT/Gate/restore writer, trigger, deployment, or
  permission changes.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.
