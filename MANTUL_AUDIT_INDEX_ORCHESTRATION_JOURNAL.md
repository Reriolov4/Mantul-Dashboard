# Mantul Audit EVENT_ID Index — Work Journal

## 7 December 2026 — Fake Orchestration V2

### Scope
Source and documentation only on `restore-runtime-stage1-isolated`. The actual
locked operation body was tested in Node VM with in-memory fake dependencies.
No Apps Script adapter execution was performed.

### Changes
- Added `scripts/test-mantul-audit-event-id-index-locked.js`.
- Wired the suite into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Fake API decodes the nested `UpdateCells.userEnteredValue` payload and
  simulates the two range writes/readbacks.
- The first CI attempts exposed a test-harness mapping defect: the fake API
  initially read cell values from the wrong object level, writing blanks. The
  harness was corrected to unwrap `userEnteredValue`; no adapter source change
  was required for that correction.

### Final verification
- Commit: `22f82105ac1e1a8857d727b0b2c6da01a6bcc0b6`.
- Workflow #499 / run `47826732934`: **SUCCESS**.
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Internal locked-body V2: 15/15.
- Static checks: 8/8.
- Isolated Apps Script source push: SUCCESS.

### V2 assertions
1. Actual locked body writes both sides and returns pending release only.
2. Truncated index probe fails closed.
3. Corrupt slot blocks dispatch.
4. Duplicate EVENT_ID blocks dispatch.
5. Empty slot before a matching ID is chain corruption.
6. Full probe window is not insertable.
7. Ledger capacity exhaustion blocks dispatch.
8. Occupied target discovered during recheck blocks dispatch.
9. Invalid batch plan is rejected before dispatch.
10. Dispatch exception remains ambiguous and non-retryable.
11. Malformed batch response remains ambiguous.
12. Ledger readback exception withholds confirmation.
13. Two-sided readback mismatch withholds confirmation.
14. Exact replay verifies the full ledger/index pair without dispatch.
15. Ledger-envelope tampering blocks exact replay.

### Remaining review gates
- Integrate actual public append entry point + actual locked body + fake lock,
  proving release on every internal branch and ACK ordering end-to-end.
- The current definite rejection case is pre-dispatch plan rejection only.
  Generic dispatch exceptions remain `OUTCOME_UNKNOWN`; no speculative
  post-dispatch error classifier has been added.
- No real ScriptLock, Sheets API, spreadsheet, sink, production, backup, FACT,
  Gate, restore writer, trigger, or deployment behavior has been tested.

### Status
Fake V2 passes. This is not runtime readiness. Candidate A2a Phase 4 remains
`FAIL_STOP`; Phase 5/6 unauthorized; production restore **NOT READY**.
