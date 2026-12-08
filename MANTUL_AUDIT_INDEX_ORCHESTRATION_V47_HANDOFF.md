# Mantul Audit EVENT_ID Orchestration — V47 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Fail-closed proof that a Stage2-valid but envelope-oversized descriptor cannot reach dispatch or sink append.

## Why V47

V45/V46 measured a large gap between Stage2's 12,000-character payload allowance and the much smaller payload capacity of the 8,000-character persistence envelope. V47 verifies the safety consequence: the coordinator must persist the immutable descriptor before dispatch; if envelope persistence fails for size, dispatch must not begin.

## 8 assertions

1. Stage2 accepts a payload at its declared 12,000-character canonical limit.
2. Canonical-only persistence rejects the oversized descriptor with `ENVELOPE_TOO_LARGE`.
3. Failed commit leaves revision, pending descriptor and append state unchanged.
4. No dispatch intent is persisted and no fake sink append occurs for the oversized descriptor.
5. A small descriptor persists successfully.
6. Dispatch intent is durably reloaded before the fake sink append.
7. Explicit ACK observation and ACK persistence advance sequence after the fake append.
8. Descriptor rebuild preserves exact event canonical content.

The fake sink is a local counter/object only. This is ordering proof in an in-memory harness, not a real sink integration.

## Artifacts

- `FactCompactionProductionRestoreV47PayloadOverflowFailClosedContract.gs`
- `scripts/test-mantul-restore-v47-payload-overflow-fail-closed.js`
- V47 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

## Verification

Workflow #866 / run `47954417009` concluded **SUCCESS**. V47 passed 8/8 fake-only assertions, the complete Node suite passed, and source synchronization to the isolated Apps Script test project succeeded. The 12,000-character Stage2-valid descriptor was rejected by the 8,000-character envelope builder before dispatch; revision and pending state remained unchanged and fake append count stayed zero. The small control used a 511-character payload canonical form and followed persisted dispatch intent → one fake append → explicit ACK observation/persistence.

## Boundaries

Fake-only and pure serialization. No operational coordinator/adapter modifications or execution; no Apps Script function/service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
