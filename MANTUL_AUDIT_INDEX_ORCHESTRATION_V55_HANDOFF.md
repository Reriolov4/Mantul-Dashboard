# Mantul Audit EVENT_ID Orchestration — V55 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Competing writers across restart, compare-and-set fencing, and commit-marker races. Fake-only.

## Baseline
V54 tested crash-consistent envelope cut-points with 20/20 fake assertions.
V54 used an atomic commit-marker *model* and explicitly did not prove that
Apps Script persistence offers the same behavior.

## V55 objective
Prove in a deterministic fake model that two workers reading the same parent
generation cannot both advance it. The first successful commit wins; a second
worker, including one resumed from a serialized token after restart, must not
overwrite that winner. Also test duplicate commits, commit-ID reuse, stale
marker replay, and forked candidate records.

## Artifacts
- `FactCompactionProductionRestoreV55CompetingWritersContract.gs`
- `scripts/test-mantul-restore-v55-competing-writers.js`
- Runner wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- Work journal: `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Model
A worker token binds:
- worker identity and commit identity;
- expected parent generation and revision;
- candidate generation, parent, revision, state, and deterministic digest.

The fake store validates its current slot, commit marker, and monotonic commit
history before accepting an operation. A successful commit replaces the
visible slot, marker, and history in one modeled visibility step. The token's
expected generation must still equal the current generation (CAS). A retry
with the same commit ID and digest is an idempotent observation; reusing the
same ID for a different candidate fails closed.

## Coverage
20 assertions cover:
1. Two workers prepare from the same parent.
2. First commit wins; second worker receives CAS conflict.
3. Stale worker token survives restart but cannot overwrite the winner.
4. Lost response is resolved by readback.
5. Same commit ID + digest retry is idempotent and non-mutating.
6. Commit ID reuse with a different candidate is rejected.
7. Old marker/token replay cannot replace a later winner.
8. Forked candidate from an old parent is rejected.
9. Worker identity and commit ID survive token serialization.
10. Candidate tampering is rejected.
11. Expected-parent tampering is rejected.
12. Commit-ID binding tampering is rejected.
13. Revision must advance exactly once.
14. Crash before marker leaves the old generation visible.
15. Crash after marker but before response recovers the new generation.
16. Duplicate generation history is rejected.
17. History parent fork/gap is rejected.
18. Marker digest mismatch/replay is rejected.
19. Generation regression is rejected.
20. Read-only restart and monotonic multi-generation history are checked.

## Validation
CI status must be confirmed for the final handoff/journal commit before V55 is
called complete. The Node runner is wired into the existing audit runner; CI
must execute that integrated path and the isolated source synchronization.
No Apps Script function execution is part of this validation.

## Interpretation
This is a deterministic in-memory model. Its atomic marker replacement,
history, CAS, and token restart semantics do not prove that real Apps Script
storage or locks provide atomic commit, durable writes, or cross-execution CAS.
The digest is deterministic test data, not cryptographic integrity. No
external sink truth, exactly-once semantics, or production readiness is
established.

## Boundaries
No adapter or operational coordinator execution/modification; no Apps Script
service execution; no spreadsheet/range I/O; no Script Properties, real
ScriptLock, or real sink; no production/backup/FACT/Gate/restore writer;
no trigger, deployment, or permission changes. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized;
production restore **NOT READY**; no exactly-once claim.

## Next review
If V55 passes, V56 should audit **three-way contention and ABA-style generation
identity reuse**: multiple workers with different candidate payloads, restart
and retry interleavings, and whether generation-number reuse or a stale token
can appear current after a reset/restore. Keep it fake-only; do not alter the
operational coordinator/adapter.
