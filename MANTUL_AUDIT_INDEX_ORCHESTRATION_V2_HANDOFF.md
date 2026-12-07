# Mantul Audit EVENT_ID Index — Fake Orchestration V2 Handoff

Date: 7 December 2026
Branch: `restore-runtime-stage1-isolated`
Status: **FAKE V2 PASS — 15/15; SOURCE-ONLY**

## Verified checkpoint

- Latest verified source commit for the V2 test suite: `22f82105ac1e1a8857d727b0b2c6da01a6bcc0b6`.
- Workflow #499 / run `47826732934`: **SUCCESS**.
- Design contract: 79/79.
- Outer entry-point orchestration V1: 13/13.
- Direct locked-body orchestration V2: 15/15.
- Adapter syntax/static checks: 8/8.
- Push to the isolated Apps Script test project: SUCCESS.

## What V2 actually exercises

`scripts/test-mantul-audit-event-id-index-locked.js` loads the actual
`mantulAuditIdxRT1RunLocked_()` implementation in a Node VM. Fake sheet/range
objects and a fake `Sheets.Spreadsheets.batchUpdate` implementation replace
all Apps Script services.

Cases cover: exact two-sided readback before returning pending lock release;
truncated probe; corrupt slot; duplicate EVENT_ID; broken probe chain; full
probe window; ledger capacity exhaustion; target occupied between probe and
recheck; pre-dispatch plan rejection; ambiguous dispatch exception; malformed
batch response; readback exception; readback mismatch; exact replay; and
ledger-envelope tampering.

The outer V1 suite separately tests lock unavailable/acquisition exceptions,
release failure, ACK withheld after release failure, preflight ordering, and
read-only reconciliation.

## Important limits / next work

1. V2 invokes the locked body directly. It does not yet combine the real public
   append entry point, actual locked body, and fake lock in one integrated
   scenario for every internal failure branch.
2. The rejection test is a definitive **pre-dispatch batch-plan rejection**.
   A post-dispatch service rejection with an authoritative no-write signal is
   not yet classified separately; generic dispatch exceptions remain
   `OUTCOME_UNKNOWN`, intentionally fail-closed.
3. Real ScriptLock concurrency, Advanced Sheets API atomicity, Apps Script
   readback semantics, quotas, and runtime timing remain untested.
4. Continue with source-only fake integration tests and review. Do not invoke
   the adapter in Apps Script runtime or create any sink.

## Non-negotiable boundaries

- No adapter invocation in Apps Script runtime.
- No new sink/index/ledger spreadsheet or tab.
- No production, backup, FACT, Gate, restore writer, trigger, or deployment
  access or mutation.
- Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 remain unauthorized.
- Production restore remains **NOT READY**.
- No new runtime permission request until source-only review is complete.

## Next step

Build a fake integration suite that calls the public append entry point while
using the actual locked body and injected fake sheets, batch API, and lock.
Verify lock release after every internal early-return/exception branch and
assert ACK can occur only after exact two-sided readback plus confirmed release.
Keep ambiguous dispatch non-retryable; do not invent a definitive rejection
classifier without a reliable API error contract.
