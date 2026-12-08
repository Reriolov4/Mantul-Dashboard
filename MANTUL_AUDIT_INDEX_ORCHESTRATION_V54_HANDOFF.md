# Mantul Audit EVENT_ID Orchestration — V54 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Crash-consistent fake envelope persistence and restart recovery.

## V53 baseline
V53 completed 15/15 assertions. Workflow #925 / run `47961123936` succeeded
on commit `3840c1ed10dfd671a9fbab259b5ea42275f25d72`. V53 used JSON
round-trip fake persistence to test serialized evidence and restart fencing.

## V54 objective
Test whether crash cut-points during envelope persistence can expose a
partially written or hybrid state after restart. The fake model treats a
commit marker as the single atomic visibility point. Staging data alone is
never authoritative.

## Artifacts
- `FactCompactionProductionRestoreV54CrashConsistentEnvelopeContract.gs`
- `scripts/test-mantul-restore-v54-crash-consistent-envelope.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- Journal: `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Contract
The fake persisted record separates:
- committed slot: complete payload plus deterministic digest;
- commit marker: generation and digest that establish visibility;
- staging slot: candidate data that may be incomplete or uncommitted.

The next generation must name the prior generation as its parent. State
revision advances exactly once. A writer must supply the expected current
generation; stale workers fail compare-and-set instead of overwriting a newer
winner. After a response is lost, restart/readback determines whether the
commit marker advanced; blindly repeating the write is rejected.

Four simulated crash cut-points:
1. Before write begins.
2. During partial staging write.
3. After complete staging write but before commit marker.
4. After commit marker but before response delivery.

## Coverage
20 assertions cover old-generation recovery, partial/torn staging, complete
but uncommitted staging, lost-response recovery, normal commit, committed vs
staging separation, no hybrid state, payload digest mismatch, marker mismatch
and absence, parent mismatch, generation regression, stale worker fencing,
exact revision increment, fork rejection, duplicate retry after lost response,
unknown schema, partial envelope replacement, and read-only restart.

## Validation
Workflow #928 / run `47962402328` on commit
`5d33b3c5f9a578dd8d2a20c9910da8dece71d239`: **SUCCESS**. The complete wired
Node audit passed, clasp setup completed, and source synchronization to the
isolated Apps Script test project succeeded. No Apps Script function was
executed.

## Interpretation
This is a fake persistence model, not proof that any real Apps Script storage
service provides an atomic commit marker or durable writes. The deterministic
digest is not cryptographic. It does not prove external sink truth, exactly-once
semantics, or production readiness.

## Boundaries
No operational coordinator/adapter changes or execution; no Apps Script
service execution; no spreadsheet/range I/O; no Script Properties, real
ScriptLock or real sink; no production/backup/FACT/Gate/restore writer;
no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized;
production restore **NOT READY**; no exactly-once claim.

## Next recommended step
V55 should audit **competing writers across restart and commit-marker races**:
two workers read the same parent generation, one commits first, the other
must fail CAS even if it resumes after a simulated restart. Include duplicated
commit attempts, marker replay, and forked candidate records. Keep it
fake-only and do not change the operational coordinator/adapter.
