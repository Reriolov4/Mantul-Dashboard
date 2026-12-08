# Mantul Audit EVENT_ID Orchestration — V45 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only measurement of the Stage2 payload limit against the canonical-only V1 persistence envelope.

## Why V45

V42 measured ordinary lifecycle fixtures below the 8,000-character envelope cap. However, Stage2 allows `payloadCanonical` up to 12,000 characters, while the persisted descriptor carries payload data plus both `payloadCanonical` and `envelopeCanonical`. The event-level payload limit may therefore permit descriptors that cannot fit in the persistence envelope.

V45 uses the actual Stage2 descriptor builder/rebuilder, V30 pending descriptor transition, V42 canonical-only normalization, and actual V1 envelope builder/parser. It binary-searches the largest payload that fits without truncation or bypassing either limit.

## 8 assertions

1. Stage2 accepts its declared maximum canonical payload length.
2. That maximum descriptor is rejected by the actual 8,000-character envelope builder.
3. Binary search finds the largest untruncated payload that fits the full fake native writer session.
4. The maximum fitting payload round-trips without truncation.
5. One character above the fit threshold is rejected by the real envelope guard.
6. Rebuilt descriptor canonical payload/envelope exactly match the prepared values.
7. Canonical owner retains the writer batch binding.
8. The 12,000-character payload cap and 8,000-character envelope cap are reported separately.

## Artifacts

- `FactCompactionProductionRestoreV45PayloadEnvelopeBoundaryContract.gs`
- `scripts/test-mantul-restore-v45-payload-envelope-boundary.js`
- V45 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

## Verification

Workflow #851 / run `47953889175` concluded **SUCCESS**. V45 passed 8/8 fake-only assertions, the complete Node suite passed, and source synchronization to the isolated Apps Script test project succeeded. The declared Stage2 payload maximum is 12,000 canonical characters, but a payload at that limit produces a 40,171-character canonical-only envelope and is rejected by the 8,000-character envelope guard. Binary search found a maximum fitting payload of 1,276 canonical characters (1,265 raw blob characters) in the initial writer-pending fixture; its envelope is 7,999 characters. This is a fixture-specific upper boundary, not a production-safe configurable limit.

## Boundaries

Fake-only and pure serialization. No operational coordinator/adapter modifications or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
