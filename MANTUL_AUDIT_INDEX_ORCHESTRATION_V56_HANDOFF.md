# Mantul Audit EVENT_ID Orchestration — V56 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Three-way writer contention and ABA generation identity fencing. Fake-only.

## Objective
Test three workers preparing from the same committed parent, first-writer-wins CAS, stale worker rejection across restart, and ABA-like reuse of a generation number with a different generation identity.

## Canonical artifacts
- `FactCompactionProductionRestoreV56ThreeWayABAGenerationIdentityContract.gs`
- `scripts/test-mantul-restore-v56-three-way-aba-generation-identity.js`
- Integrated through `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Model
Each committed generation carries both a monotonic generation number and a distinct generation ID, plus parent generation number, parent generation ID, parent digest, and commit ID. Candidate validation compares all parent identity dimensions against the current marker. History records parent links and rejects reused generation IDs. The JSON digest is deterministic fake data, not cryptographic integrity.

## Assertions
24 assertions cover:
- Three workers reading the same parent.
- First of three wins; both losing candidates are rejected.
- Losers remain rejected after restart.
- Winner generation identity survives restart.
- Same generation number with a different generation ID is not treated as the same parent.
- ABA reseed: stale candidate from old generation identity is rejected even when the numeric generation is equal; a fresh candidate bound to the reseeded identity can proceed.
- Duplicate generation IDs in history and candidate generation-ID tampering fail closed.
- Parent number, parent ID, and parent digest are independently fenced.
- Commit replay, consumed-ID uniqueness, history/marker mismatch, generation regression, exact revision increment, operation/event identity, candidate digest tampering, read-only restart, and three-way history monotonicity.

## CI correction
The initial V56 workflow executed the contract and reported 24 passing assertions, but the wrapper expected 23. This is a runner count mismatch, not a contract assertion failure. The wrapper is corrected to expect 24. Require CI on the final handoff commit to pass before marking V56 complete.

## Limits and safety boundaries
The model is an in-memory fake. It does not prove Apps Script atomicity, durable storage, cross-execution CAS, real lock behavior, or external sink truth. No exactly-once or production-readiness claim.

No operational coordinator/adapter changes or execution; no Apps Script service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock, or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore **NOT READY**.
