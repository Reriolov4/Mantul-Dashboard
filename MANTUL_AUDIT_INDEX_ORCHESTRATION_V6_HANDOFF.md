# Mantul Audit EVENT_ID Index — Typed Readback and Lock Verification V6 Handoff

Date: 7 December 2026
Branch: `restore-runtime-stage1-isolated`
Scope: source and documentation only

## Verified checkpoint

Latest verified test source commit:
`87a40692715420a1b09a898cc75690b9502da61d`.

Workflow #531 / run `47829402690`: **SUCCESS**.

Verified CI suites:
- Design contract: 79/79.
- Outer orchestration V1: 13/13.
- Locked-body V2: 15/15.
- Integrated append lifecycle V3: 26/26.
- Integrated read-only reconciliation V4: 11/11.
- Adapter static checks: 8/8.
- Source push to isolated Apps Script test project: SUCCESS.

## Lock ownership and release verification

The adapter uses `Lock.hasLock()` after `tryLock()` and after
`releaseLock()`. It enters the critical section only when ownership is
confirmed. It treats release as confirmed only when the post-release
`hasLock()` returns false. Any thrown, false-at-acquisition, or still-true
post-release state withholds ACK. The read-only reconciliation path follows
the same policy.

## Additional V3 readback cases

Append lifecycle now includes 26 cases. In addition to the earlier cases,
the latest two verify that a Date cell and a non-finite numeric cell in the
readback are rejected by typed-row validation, remain
`COMMITTED_UNVERIFIED`, and release the acquired lock without ACK.

The suite also covers malformed ledger/index readback widths and target range
read exceptions after lock acquisition. Reconciliation V4 remains 11 cases,
each asserting zero batchUpdate calls and unchanged fake data.

## Remaining source-only review

- Review exact input/config validation edges and preflight metadata failures
  using fakes where useful.
- Review all API response shapes and typed-cell edge cases.
- Preserve non-retryable `OUTCOME_UNKNOWN` for ambiguous dispatch.
- Keep reconciliation read-only.
- Do not move to runtime validation or production restore without a separate
  explicit authorization and completed design review.

## Hard boundaries

No adapter invocation in Apps Script runtime. No sink creation. No production,
backup, FACT, Gate, restore-writer, trigger, or deployment access/mutation.
No runtime permission request. Candidate A2a Phase 4 remains `FAIL_STOP`;
Phase 5/6 unauthorized; production restore **NOT READY**.
