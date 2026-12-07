# Mantul Audit EVENT_ID Index — Verified Lock Lifecycle V5 Handoff

Date: 7 December 2026
Branch: `restore-runtime-stage1-isolated`
Scope: source and documentation only

## Verified checkpoint

Source commit: `6081e4e8a45047ec23322e885ea88cf0a77ee2f3`.
Workflow #526 / run `47829118343`: **SUCCESS**.

CI suites:
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated append lifecycle V3: 24/24.
- Integrated read-only reconciliation lifecycle V4: 11/11.
- Adapter static checks: 8/8.
- Source push to isolated Apps Script test project: SUCCESS.

## Critical lock ownership hardening

The adapter now uses Apps Script `Lock.hasLock()`:
- After `tryLock()` returns true, `hasLock()` must also return true before entering the locked operation.
- After `releaseLock()` returns, `hasLock()` must return false before release is treated as confirmed.
- A false/throwing/inconsistent ownership check fails closed; no ACK is returned.
- Reconciliation applies the same acquisition and release verification and remains read-only.
- If lock acquisition was reported true but `hasLock()` returns false, the operation does not enter the critical section and does not claim a release.
- If acquisition verification throws after tryLock true, the adapter makes a safe release attempt, checks hasLock again, but still withholds ACK.

This follows the documented Apps Script Lock contract: `hasLock()` returns false after
`releaseLock()` is called. Reference:
https://developers.google.com/apps-script/reference/lock/lock.html

## Expanded fake lifecycle cases

Append lifecycle V3 now has 24 cases, including:
- target ledger/index read exceptions after lock acquisition;
- malformed ledger and index readback row widths;
- tryLock true but hasLock false;
- hasLock acquisition exception;
- releaseLock returns but hasLock still true;
- hasLock release-verification exception.

Read-only reconciliation V4 now has 11 cases, including acquisition ownership
mismatch and release ownership verification failure. Every reconciliation
case still asserts zero batchUpdate calls and unchanged in-memory data.

## Remaining work

Continue source-only review for exceptional typed-cell values, malformed
service responses, and all remaining public API branches. Do not infer
definitive post-dispatch rejection from generic exceptions. Keep ambiguous
dispatch non-retryable.

## Hard boundaries

No adapter invocation in Apps Script runtime. No sink creation. No production,
backup, FACT, Gate, restore-writer, trigger, or deployment access/mutation.
No runtime permission request until source-only review is complete.
Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized.
Production restore remains **NOT READY**.
