# Mantul Audit EVENT_ID Orchestration — V57 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** History truncation, independently pinned trust anchor, and recovery fork detection. Fake-only.

## Objective
Verify that a snapshot cannot hide missing history by changing an anchor stored inside the snapshot, that history forms a complete parent-linked chain from an independently supplied trusted anchor, and that divergent recovery branches are not silently merged.

## Canonical artifacts
- `FactCompactionProductionRestoreV57HistoryTruncationRecoveryForkContract.gs`
- `scripts/test-mantul-restore-v57-history-truncation-recovery-fork.js`
- Wired into `scripts/test-mantul-audit-event-id-index-contract.js`
- `MANTUL_AUDIT_INDEX_ORCHESTRATION_JOURNAL.md`

## Model
A committed envelope carries a history beginning at a pinned anchor. The validator accepts an optional independently supplied anchor and requires the envelope's own anchor plus first history record to match it. Every subsequent record must link to the prior generation number, generation ID, digest, and exact +1 revision. History record digests, commit consumption, and the final marker/payload are checked.

Recovery compares validated branches. An older snapshot is rejected; same-generation distinct identities are rejected; two distinct heads at the same generation from the same parent are rejected as a fork; identical copies reconcile; a validated descendant can outrank its ancestor.

The deterministic JSON digest is a test fingerprint only, not cryptographic integrity. The independently supplied anchor is an explicit fake trust input; this test does not implement a production key or secure anchor store.

## Assertions
26 fake assertions cover:
- Valid genesis and complete multi-generation history.
- Prefix truncation, missing middle record, empty history, wrong anchor, and self-asserted replacement anchor.
- Marker-valid but truncated history and missing head.
- Payload and parent-binding tampering.
- Consumed-commit gaps and duplicates.
- Duplicate generation identity.
- Valid descendant recovery and rollback rejection.
- Same-number/different-ID recovery rejection.
- Same-parent competing branch detection and identical-copy reconciliation.
- Ancestor/descendant comparison and conflicting head identity/digest.
- Read-only restart, append after restart, replay rejection, and no silent fork merge.

## CI
Workflow **#959** passed on source commit `db8d96f23dcbb8d935498c6d2c874d01acda8a44`:
- Integrated EVENT_ID audit: 79 assertions, zero failures.
- V57: 26 assertions, zero failures.
- Clasp setup and isolated Apps Script test-project source sync succeeded.

Require the workflow for the final documentation commit to pass before considering the final branch state verified.

## Limits and safety boundaries
All tests are in-memory fake semantics. They do not prove real Apps Script storage atomicity, durability, trusted-anchor security, cross-execution CAS, lock behavior, or external sink truth. No exactly-once or production readiness is claimed.

No adapter or operational coordinator execution/change; no Apps Script service execution; no spreadsheet/range I/O; no Script Properties, real ScriptLock, or real sink; no production/backup/FACT/Gate/restore writer; no triggers, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; operational integration unauthorized; production restore **NOT READY**.
