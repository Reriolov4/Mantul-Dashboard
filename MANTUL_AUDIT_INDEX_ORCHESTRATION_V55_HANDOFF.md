# Mantul Audit EVENT_ID Orchestration — V55 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Competing writers across restart, CAS fencing, and commit-marker races. Fake-only.

## Baseline and objective
V54 completed 20/20 fake assertions for crash cut-points. V55 audits two
workers preparing from the same committed generation, racing to advance the
marker. The first valid commit wins; a stale candidate must not overwrite it,
including after its worker token/candidate is carried across a simulated
restart.

## Canonical artifacts
- `FactCompactionProductionRestoreV55CompetingWritersRestartRacesContract.gs`
- `scripts/test-mantul-restore-v55-competing-writers-restart-races.js`
- Wired once into `scripts/test-mantul-audit-event-id-index-contract.js`
- Journal: `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

A redundant duplicate V55 contract/runner introduced during continuation was
removed after discovering that the isolated branch already contained the
canonical V55 implementation. The integrated runner now invokes one V55 suite.

## Model and coverage
The canonical fake store binds each candidate to operation/event identity,
worker and commit ID, parent generation and digest, next generation, state,
and deterministic digest. It checks consumed commit IDs and compare-and-set
against the current marker. Uncommitted staging does not advance visibility.
A successful marker/payload swap is modeled as one fake atomic visibility step.

The 22 assertions cover:
- two workers observing the same parent and first-writer-wins CAS;
- loser rejection after restart, stale candidate non-rebase, and winner
  retention across loser restart/retry;
- commit-ID consumption/replay, lost-response readback/retry, and retry with
  a changed ID;
- uncommitted staging, parent digest, generation, and revision fencing;
- operation/event identity and candidate digest tampering;
- duplicate consumed IDs, split marker/payload, read-only restart, and
  monotonic marker winner.

## CI correction and status
The first integrated run showed 22 passing assertions but the runner expected
21, causing a count-contract failure. The runner expectation has been updated
to 22. A final integrated workflow on the final handoff commit is still
required before declaring V55 complete. Source synchronization is not Apps
Script function execution.

## Interpretation
The model's CAS, staging, restart, and marker behavior are deterministic fake
semantics only. They do not establish that Apps Script storage or locks provide
atomic commit, durable writes, or cross-execution CAS. The digest is not
cryptographic integrity. No external sink truth, exactly-once behavior, or
production readiness is established.

## Boundaries
No adapter or operational coordinator execution/modification; no Apps Script
service execution; no spreadsheet/range I/O; no Script Properties, real
ScriptLock, or real sink; no production/backup/FACT/Gate/restore writer;
no trigger, deployment, or permission changes. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized;
production restore **NOT READY**; no exactly-once claim.

## Next review
After V55 passes, V56 can examine three-way contention and ABA-style generation
identity reuse under restart/retry interleavings. Keep it fake-only and do not
alter the operational coordinator or adapter.
