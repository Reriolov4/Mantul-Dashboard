# Mantul Audit EVENT_ID Orchestration — V46 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fake-only payload capacity measurements at later writer and verifier lifecycle states.

## Why V46

V45 found that the initial writer-pending fixture fits only 1,276 payload canonical characters even though Stage2 allows 12,000. A later pending event can have additional persisted state: prior `lastAcknowledged`, nested writer readback receipt, completed writer session, and verifier batch state. V46 measures those later states rather than assuming the V45 threshold is globally safe.

## 9 assertions

- Measure maximum payload that fits when a prior writer event is ACK-persisted and a later writer batch is pending.
- Measure maximum payload that fits when writer is complete and a verifier batch is pending.
- Round-trip both measured thresholds through the actual canonical-only envelope builder/parser without truncation.
- Reject one character above each threshold through the actual 8,000-character guard.
- Confirm prior ACK, writer readback receipt, verifier active batch and canonical batch binding remain present.
- Confirm declared event payload cap remains 12,000 and envelope cap remains 8,000.

The contract binary-searches each lifecycle stage independently. It reports fixture-specific capacity; no threshold is automatically adopted as a production configuration.

## Artifacts

- `FactCompactionProductionRestoreV46LaterLifecyclePayloadCapacityContract.gs`
- `scripts/test-mantul-restore-v46-later-lifecycle-payload-capacity.js`
- V46 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

## Verification

Workflow #857 / run `47954139817` concluded **SUCCESS**. V46 passed 9/9 fake-only assertions, the complete Node suite passed, and source synchronization to the isolated Apps Script test project succeeded. Measured maximum fitting payloads: later writer batch after prior ACK/readback = **850 canonical characters** (839 raw blob; envelope exactly 8,000); verifier batch after writer completion = **600 canonical characters** (589 raw blob; envelope 7,998). Both are below the declared 12,000-character Stage2 limit. These thresholds are fixture-specific and not production configuration.

## Boundaries

Fake-only and pure serialization. No operational coordinator/adapter modifications or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
