# Mantul Audit EVENT_ID Orchestration — V53 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Serialized evidence and restart fencing. JSON round-trip fake persistence only.

## V52 final verification
Workflow #916 / run `47959349341` on commit
`65a53427520f8e666ebfe3e9e6e7bbdef55f6e96`: **SUCCESS**.
The complete wired Node audit, `clasp` setup, and source push to the isolated
Apps Script test project passed. V52 executed 14 assertions with zero failures.
No Apps Script function was executed.

## V53 objective
Verify that evidence fencing survives serialization and process restart, rather
than relying on an in-memory token registry. The fake envelope persists the
state, evidence ledger, consumed marker, and next evidence sequence through a
JSON round trip.

## Artifacts
- `FactCompactionProductionRestoreV53SerializedEvidenceRestartFencingContract.gs`
- `scripts/test-mantul-restore-v53-serialized-evidence-restart-fencing.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- Journal: `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Contract and coverage
The envelope uses a versioned fake schema. It carries current state and a
one-shot evidence ledger. On reload, evidence is checked against its persisted
ledger entry, operation/batch/event identity, observed revision, and current
snapshot representation. Consumed status survives reload, including a stale
report rejected after a revision change. Invalid schema and malformed/duplicate
ledger records fail closed.

15 assertions cover current evidence after restart, stale evidence after
transition/restart, consumed replay after restart, persisted consumption after
stale rejection, unconsumed ledger survival, same-revision state tampering,
identity/revision/digest tampering, foreign operation, duplicate ledger ID,
unknown schema, invalid ledger shape, exact +1 revision, and read-only behavior.

The JSON serialization and digest are deterministic fake mechanisms only.
They are not encryption, cryptographic integrity, durable storage guarantees,
or proof of external sink truth.

## Validation
Workflow #922 / run `47960918726` on commit
`634b89009bdda7d3809c9bd204e09f38f8d456da`: **SUCCESS**. The complete wired Node
audit passed, `clasp` setup completed, and source push to the isolated Apps Script
test project succeeded. Branch head was independently verified at that SHA;
`main` remained `40f4e4d4eabfefb9474772d0c8627be9e913443a`.

Initial V53 runs #917–#921 failed because the malformed-ledger fixture mutated
an entry before issuing a report. The fixture now issues evidence first and then
corrupts the ledger shape; the corrected full workflow passed.

## Boundaries
No operational coordinator/adapter changes or execution; no Apps Script function
or service execution; no spreadsheet/range I/O; no Script Properties, real
ScriptLock or real sink; no production/backup/FACT/Gate/restore writer; no
triggers, deployment, or permission changes. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized;
production restore **NOT READY**; no exactly-once claim.
