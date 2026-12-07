# Mantul Audit EVENT_ID Orchestration — V26 Handoff

**Date:** 7 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**V26 verification:** Workflow #680 / run `47849838177` — SUCCESS  
**Journal commit:** `4072a3f31edfd67af945f869f00e3a2f0822e540`

## Objective

Adversarially audit V25's compact persisted verifier receipt and Stage 2 descriptor across serialized-envelope reload, identity/type tampering, read-only reconciliation, and the existing 8,000-character envelope limit.

V26 remains fake-only. It does not invoke the EVENT_ID runtime adapter or alter an operational caller.

## Files added / changed

- `FactCompactionProductionRestoreV26AdversarialReloadReceiptAuditContract.gs`
- `scripts/test-mantul-restore-v26-adversarial-reload-receipt-audit.js`
- `scripts/test-mantul-audit-event-id-index-contract.js` — V26 CI hook
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md` — V26 record

## Test coverage

**9/9 V26 adversarial tests passed.**

1. Terminal ambiguity: parse the serialized envelope into a new coordinator-state object, rebuild the exact pending Stage 2 event descriptor, compare its receipt digest with the reloaded terminal receipt, and reconcile against the fake sink read-only. No second append.
2. STARTED ambiguity: reload the serialized envelope and verify the active batch and pending receipt remain bound to the same batch identity and digest.
3. Operation/session/batch/range/sheet identity swaps are rejected.
4. Type mutations and receipt digest/outcome tampering are rejected.
5. Mismatch evidence/digest swaps are rejected; mismatch state remains `RECOVERY_REQUIRED`.
6. Tampering with the Stage 2 descriptor's receipt digest is rejected by descriptor rebuild.
7. Serialized envelope receipt tampering is rejected by envelope checksum validation.
8. An unresolved descriptor retains the same sequence and active batch; no progression is accepted by this test path.
9. Serialized envelope lengths are measured at persistence checkpoints for both success and mismatch flows and checked against the unchanged 8,000-character cap.

## CI

Workflow #680 / run `47849838177`: **SUCCESS**  
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47849838177

The workflow reports the pure audit/index test step and isolated Apps Script source synchronization as successful. Source synchronization is not Apps Script execution or deployment.

The V26 runner includes measured envelope checkpoint counts, maximum/final serialized lengths, and the 8,000-character limit in its JSON report. The available GitHub response did not expose the job log body, so exact measured lengths are intentionally not transcribed here.

## Interpretation

V26 strengthens confidence in the fake serialized-envelope lifecycle:
- reloaded receipt and pending descriptor remain digest-bound;
- descriptor rebuild rejects payload tampering;
- envelope checksum rejects serialized receipt tampering;
- read-only reconciliation can reuse the exact descriptor without a second append;
- tested success/mismatch envelope checkpoints remain within the existing cap.

This does **not** prove real worker restart behavior in Apps Script, Script Properties atomicity, ScriptLock concurrency, Sheets behavior, or runtime adapter integration. The V26 "restart" is reconstruction from a serialized fake envelope within a Node VM process, not a live Apps Script worker restart.

The 8,000-character result is limited to exercised fixtures and does not prove every possible future payload shape fits. Do not trim evidence silently or increase the cap without a separate design review.

## Next recommended stage — V27

Before any runtime integration, conduct a focused lifecycle interlock audit around the full writer/verifier coordinator:
- verify that pending receipt or pending descriptor blocks lease release and all next-batch transitions at coordinator boundaries;
- inspect whether the actual coordinator has an explicit, safe read-only recovery/resume entry point after reloading a pending descriptor;
- test ACK persistence ambiguity after fake sink ACK, ensuring sequence is not advanced in the durable envelope unless the ACK state is itself verified;
- test stale-revision / persistence conflict behavior during reload and reconciliation;
- keep the audit bridge and sink fake-only; do not wire the real EVENT_ID adapter.

Do not modify operational caller source merely to make a test pass. If the coordinator does not expose a safe transition, document the gap and stop.

## Hard boundaries

- No EVENT_ID adapter runtime invocation or Apps Script function execution.
- No Apps Script services, real sink, spreadsheet/range I/O, Script Properties, or real locks.
- No production/backup/FACT/Gate/restore writer, trigger, deployment, or permission changes.
- Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized.
- Production restore remains **NOT READY**.
- No exactly-once or production-readiness claim.
