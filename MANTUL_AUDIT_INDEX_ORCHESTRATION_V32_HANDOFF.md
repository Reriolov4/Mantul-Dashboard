# Mantul Audit EVENT_ID Orchestration — V32 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only composition of the real pure Stage 2 descriptor builder/rebuilder with the real persistence envelope builder/parser.

## Artifacts

- `FactCompactionProductionRestoreV32Stage2EnvelopeCompositionContract.gs`
- `scripts/test-mantul-restore-v32-stage2-envelope-composition.js`
- CI hook in `scripts/test-mantul-audit-event-id-index-contract.js`

## What this contract composes

V32 loads the existing pure components in one Node VM:
- `mantulRestoreEventDescriptorPrepare_` and `mantulRestoreEventDescriptorRebuild_`
  from `FactCompactionProductionRestoreEventDescriptorContract.gs`;
- `mantulRestoreBuildEnvelope_` and `mantulRestoreParseEnvelope_`
  from `FactCompactionProductionRestorePersistenceAuditContract.gs`;
- the actual canonical event identity/payload digest builder from
  `MantulRestoreAuditReconciliationContractStage2.gs`.

It persists the Stage 2 descriptor inside a realistic session shape with
active batch metadata, writer/verifier session metadata, coordinator audit
state, and worker lease. It verifies rebuild after reload, event identity and
payload digest binding, sequence alignment, pending-ID alignment, explicit ACK
clearing both representations, next event sequence, terminal receipt
coexistence, envelope digest tampering, and the existing 8,000-character cap.

## Findings

- The actual combined envelope sample with a pending Stage 2 descriptor and
  representative worker lease/session metadata is measured from the actual
  envelope builder output; this is a sample, not a worst-case proof.
- Stage 2 session fields `nextAuditSequence` and `pendingAuditDescriptor`
  coexist with the proposed coordinator audit fields only when the pending
  event identity and sequence are explicitly mirrored and validated.
- An explicit `pendingEventId: null` is required in the empty state; omission
  is not equivalent to null under the proposed fail-closed consistency check.
- V30's standalone transition model still needs a lifecycle refinement:
  after `ACK_PERSISTED`, its prepare guard currently permits only
  `appendState === NONE`. This can block a later event even though the prior
  descriptor was acknowledged. Do not integrate V30 unchanged. A follow-up
  contract must allow a new descriptor only after prior ACK metadata is
  durably persisted, while retaining lastAcknowledged and sequence monotonicity.

## Verification

All 14/14 V32 fake-only tests passed in workflow #729 / run `47947076488`:
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47947076488
The Node suite and isolated Apps Script source synchronization succeeded.
This was source synchronization only; no Apps Script function was executed
and no deployment occurred.

## Limitations

- The digest functions are fake checksums in tests, not cryptographic
  authentication.
- No real sink/adapter is invoked; no Apps Script runtime or services.
- The envelope size result is a representative serialized sample, not a
  maximum-size bound for every real session/lease/receipt combination.
- This composition is still not wired into the operational cross-layer
  coordinator.
- Apps Script Properties, ScriptLock, and cross-execution CAS are not proven.

## Hard boundaries

No operational coordinator changes, EVENT_ID adapter invocation, Apps Script
function/service execution, real sink, spreadsheet/range I/O, Script Properties,
real locks, production/backup/FACT/Gate/restore writer, trigger, deployment,
or permission changes.

Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized;
production restore **NOT READY**. No exactly-once claim.
