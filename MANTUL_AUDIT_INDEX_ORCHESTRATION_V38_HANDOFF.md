# Mantul Audit EVENT_ID Orchestration — V38 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Adversarial composition of the V37 single-owner aggregate with a serialized fake envelope store. No operational coordinator integration.

## V37 verification checkpoint

Workflow #782 / run `47950862995` concluded **SUCCESS**:
- V37 single-owner aggregate: 12 pure assertions + 7 static source assertions.
- V37 native-coordinator lifecycle design: 20 invariant assertions + 10 static source-mapping assertions.
- Isolated Apps Script source synchronization: 88 files pushed successfully.
- This was source synchronization only; no Apps Script function was executed and no deployment occurred.

The earlier #781 failure was due to the canonical-owner assertion not matching the fixed V1 envelope mapping. The assertion was corrected to `session.coordinatorAuditState`; #782 verifies the corrected contract.

## V38 purpose

V38 composes the V37 normalization, transient Stage2 projection, and observed-revision commit guard with a serialized in-memory fake store. The store uses a minimal V1-shaped envelope serializer/parser stub so tests can exercise persistence cut-points without calling Apps Script services or touching a real store.

### Assertions (12)

1. Canonical audit owner round-trips without serializing duplicate Stage2 projections.
2. Tampered Stage2 sequence projection is rejected.
3. Stale worker CAS is rejected at the serialized fake-store boundary.
4. Fail-before-write preserves the prior durable revision.
5. Write-then-throw reload reveals the committed pending descriptor; no append retry occurs.
6. All writer/verifier/next-batch/lease-release/readiness interlocks block while pending.
7. Dispatch intent is committed before the fake append is allowed.
8. Sink ACK observation and ACK persistence are separate durable commits.
9. Restart/read-only reconciliation candidate neither commits nor appends and remains blocked.
10. Terminal receipt survives active-batch clearing and reload.
11. Lease release remains blocked after an unknown write outcome.
12. Runtime/production/Phase 5/6/exactly-once authorization flags remain false.

## V38 artifacts

- `FactCompactionProductionRestoreV38SingleOwnerEnvelopeAdversarialContract.gs`
- `scripts/test-mantul-restore-v38-single-owner-envelope-adversarial.js`
- V38 hook in `scripts/test-mantul-audit-event-id-index-contract.js`
- This handoff and journal entry.

## Interpretation and limitations

V38's envelope serializer/parser are test stubs, not the production persistence implementation. V38 reuses V37 pure normalization/projection/commit-guard functions, but does not prove actual Apps Script Properties atomicity, real ScriptLock behavior, cross-execution CAS, crash durability, or operational coordinator call ordering. The fake append counter is not a real sink.

Workflow #788 / run `47951159900` concluded **SUCCESS**. V38 passed 12/12 fake-only assertions, the full Node contract suite passed, and source synchronization to the isolated Apps Script test project succeeded. No Apps Script function was executed and no deployment occurred. A passing fake contract does not authorize operational integration.

## Boundaries

Fake-only and source/documentation changes. No operational coordinator or adapter execution, no Apps Script function/service execution, no spreadsheet/range I/O, Script Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission changes. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
