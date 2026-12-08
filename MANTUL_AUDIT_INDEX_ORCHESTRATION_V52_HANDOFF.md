# Mantul Audit EVENT_ID Orchestration — V52 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Stale audit-evidence fencing. Pure in-memory fake state only.

## V51 completion

V51 corrected fixture and isolated source synchronization passed:
- #901 / run `47957479683`: SUCCESS
- #902 / run `47957496764`: SUCCESS
- #903 / run `47957504885`: SUCCESS

## V52 objective

Prove that an audit result observed at revision N cannot be replayed after a later state transition, and that even a fresh read-only audit result is not an action authorization.

## Artifacts

- `FactCompactionProductionRestoreV52StaleEvidenceFencingContract.gs`
- `scripts/test-mantul-restore-v52-stale-evidence-fencing.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- Journal: `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Contract

An audit report binds:
- operationId, batchId, eventId
- observed revision
- deterministic representation of the observed fake snapshot

A report is one-shot. Validation rejects unknown/replayed reports, identity mismatch,
revision staleness, and snapshot digest mismatch. State transitions require exact
revision +1 and cannot rebind operation/batch/event identity. A fresh report remains
read-only and cannot authorize append, ACK, or retry.

The deterministic snapshot representation is a fake test binding only; it is not a
cryptographic digest, durable receipt, or external truth proof.

## Assertions

14 assertions cover report binding, current report validation, stale report rejection,
append/ACK/retry denial after state change, fresh report non-authorization, digest and
identity separation, one-shot replay, stale-check immutability, monotonic revision,
and protection of a newer winning state from an old worker.

## Validation

The initial Node wrapper expected 13 checks while the contract correctly executed 14; the wrapper count is corrected. Same-revision snapshot tampering and identity-conflict cases are explicitly covered. V52 CI pending. Require the wired Node test and isolated source-sync workflow to pass.
Verify branch and main heads independently after commits. Do not infer success from
a Node sub-step alone.

## Boundaries

No operational coordinator/adapter change or execution; no Apps Script function or
service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock or
real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or
permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized;
operational integration unauthorized; production restore **NOT READY**; no
exactly-once claim.
