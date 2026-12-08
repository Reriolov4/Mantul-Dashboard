# Mantul Audit EVENT_ID Orchestration — V49 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Adversarial immutable worker-token and revision-fencing contract. Fake-only in-memory CAS; no operational integration.

## Objective

Strengthen V30's basic stale-worker CAS tests into an adversarial proof of the worker revision boundary. V49 does not modify or wire the operational coordinator or EVENT_ID adapter.

## Design under test

A V49 reference fake store issues a one-shot worker token containing:
- immutable `operationId`;
- immutable `observedRevision`;
- deeply frozen loaded snapshot;
- store-local token identity.

Commit requires a token issued by that exact store, not previously consumed, matching operation identity, a candidate revision exactly equal to `observedRevision + 1`, and current store revision equal to the original observed revision. No refresh/rebase is permitted. A failed/uncertain commit consumes the token; the caller must reload and obtain a new token.

This is a proposed reference contract for later review, not proof that the native coordinator already enforces immutable tokens.

## Adversarial cases

1. Token and nested snapshot are immutable.
2. Two workers loading the same revision: one commit wins, the other receives revision conflict.
3. Losing worker cannot overwrite the winner.
4. Caller cannot mutate observed revision to rebase.
5. Caller cannot rewrite the nested snapshot revision.
6. Fail-before-write requires reload and a fresh token; old token cannot be replayed.
7. Write-then-throw leaves durable state discoverable after reload; old token cannot retry.
8. Revision skip greater than one is rejected before write.
9. Cross-operation candidate is rejected.
10. Token from another store is rejected.
11. Successful token cannot be replayed.
12. Stale worker must reload rather than auto-retry.

## Interpretation

A CAS revision check alone is not a complete immutable-token guarantee if the caller can mutate its load token object. V49 therefore freezes the token and snapshot and tracks one-shot token identity in the fake store. This is a stronger proposed contract. It must be mapped to native worker ownership and persistence in a later separately authorized integration step.

The fake store models revision compare-and-swap and injected fail-before-write/write-then-throw cutpoints only. It does not prove Apps Script ScriptLock behavior, external sink semantics, or exactly-once delivery.

## Validation

- 12/12 adversarial assertions passed in `scripts/test-mantul-restore-v49-adversarial-revision-fencing.js`.
- Uses actual V30 transition preparation/commit validation with a V49 in-memory fake CAS/token boundary.
- Wired into the existing isolated Node audit runner.
- Workflow #884 / run 47956172641 concluded SUCCESS; full Node audit suite passed and all 112 source files synchronized to the isolated Apps Script test project.
- The first wired run failed two assertions because non-strict JavaScript silently ignores writes to frozen objects rather than throwing. Assertions were corrected to verify the immutable values remain unchanged; no operational source behavior was modified.
- CI source synchronization is not Apps Script function execution.

## Boundaries

No operational coordinator/adapter changes or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore `NOT READY`; no exactly-once claim.
