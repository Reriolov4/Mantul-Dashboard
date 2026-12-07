# Mantul Audit EVENT_ID Orchestration — V31 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only adversarial serialization, reload, tampering, persistence cut-points and size checks layered over the V30 proposed schema.

## Added artifacts

- `FactCompactionProductionRestoreV31AdversarialReloadContract.gs`
- `scripts/test-mantul-restore-v31-adversarial-reload.js`
- CI hook in `scripts/test-mantul-audit-event-id-index-contract.js`

## Adversarial coverage

The V31 model checks:
1. Pending descriptor survives JSON serialization/reload.
2. Event ID, sequence, batch identity and envelope-canonical tampering fail closed.
3. Corrupt JSON and inconsistent pending state fail closed.
4. A commit failure before write leaves old state.
5. An exception after write is treated as unknown until reload reveals durable state.
6. A stale load token cannot be reused after unknown commit.
7. Terminal receipt must match the session's durable batch receipt.
8. ACK sequence and identity survive serialization.
9. Serialized state is measured against the existing 8,000-character limit; the cap is not raised.

Descriptor tamper detection uses a deterministic canonical seal in this fake model.
It is not a cryptographic digest and does not replace Stage 2 descriptor rebuild/
digest verification in a future native implementation.

## Verification

All 15/15 V31 fake-only tests passed in workflow #719 / run `47946550614`:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47946550614
The Node suite and isolated Apps Script source synchronization succeeded.
This is source synchronization only, not Apps Script function execution or
deployment.

## Limitations

- All storage and cut-point behavior is simulated in process.
- This does not establish Apps Script Properties durability, ScriptLock
  semantics, or cross-execution atomic compare-and-set.
- No real Stage 2 descriptor builder or adapter is invoked by this runner.
- No operational coordinator integration.
- Persistence-size test measures the proposed model object, not the final
  combined production envelope with all real session/lease fields; that
  combined-size proof remains open.
- Actor provenance and authorization remain outside this model.

## Hard boundaries

No Apps Script function/service execution, adapter invocation, real sink,
spreadsheet/range I/O, Script Properties, real locks, production/backup/FACT/
Gate/restore writer, trigger, deployment, or permission changes.

Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized;
production restore **NOT READY**. No exactly-once claim.
