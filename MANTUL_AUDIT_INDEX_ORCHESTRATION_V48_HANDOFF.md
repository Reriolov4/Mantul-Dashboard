# Mantul Audit EVENT_ID Orchestration — V48 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Bounded native integration blueprint, static source mapping and fake-only plan validation. No operational integration.

## Objective

Translate V44's native call-site gap audit and V42/V43/V45/V46/V47 persistence findings into a minimal, ordered, reviewable implementation plan. V48 is not an implementation authorization and changes no operational coordinator or adapter behavior.

## Source-to-contract map

| Native source / boundary | Current observed behavior | Required behavior | Proof / acceptance contract | Omission failure |
|---|---|---|---|---|
| `FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs` — worker load/persist | Persist helper parses current state and uses `expectedRevision:current.revision`; worker-observed revision is not retained | Load returns immutable token {operationId, observedRevision}; commit candidate revision is exactly observedRevision + 1 and CAS uses observedRevision | V30 commit invariant + V44/V48 static mapping; fake stale-worker race | Stale worker silently rebases and overwrites newer state |
| Same — audit callback | Fixture-local sequence and legacy `store.appendAudit` | Replace lifecycle with Stage2 descriptor prepare, canonical owner persist, dispatch-intent persist, explicit ACK observation, ACK persist | V30/V32/V33/V34/V43/V47 | Event sequence/descriptor can diverge from coordinator state |
| Same — writer flow | Legacy STARTED/SUCCEEDED audit callbacks around pure writer core | Gate prepare, range write, readback, next batch, lease release and terminal readiness on canonical audit interlocks | V24/V25/V27/V41 plus planned fake acceptance suite | Protected action proceeds with pending/ambiguous audit |
| `FactCompactionProductionRestoreSessionCore.gs` — lease release | Checks writer `activeBatch` only | Also reject pending descriptor, ambiguous append, unresolved terminal receipt and nonterminal writer/verifier state | V27/V44 and planned interlock matrix | Lease released while durable event is unresolved |
| `FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs` + verifier core | Verifier compare can clear activeBatch; caller emits legacy terminal event | Persist distinct terminal verifier receipt before terminal audit; clear activeBatch only in the same revisioned candidate that retains that receipt | V24/V25/V41/V44; terminal-receipt restart tests | Terminal success loses durable proof after activeBatch clear |
| `FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs` | Terminal helper also aliases terminal receipt into generic `session.lastBatchReceipt` | Keep `writerSession.lastBatchReceipt` and coordinator terminal verifier receipt in separate owners | V40/V44/V48 | Writer readback receipt overwritten or misinterpreted |
| `FactCompactionProductionRestoreV42CanonicalOnlyEnvelopeSizeReconciliationContract.gs` | Canonical-only serializer exists in test contract, not native caller | Persist canonical `coordinatorAuditState` once; derive Stage2 projections in memory and regenerate them before persistence | V40/V42/V43 | Duplicate projections inflate envelope or drift |
| Stage2 descriptor + V1 envelope | Stage2 allows 12,000 canonical payload chars; envelope cap is 8,000 chars | Actual envelope builder is authoritative; reject before dispatch; no truncation and no bypass | V45/V46/V47 | Descriptor is accepted but cannot be durably committed |
| Read-only reconciliation | Exact match may be discovered during inspection | Inspection itself must not append, ACK, or advance sequence; require separate explicit ACK-observation and ACK-persistence transitions | V35/V43 plus planned reconciliation acceptance tests | Read path mutates audit truth or falsely acknowledges |
| Recovery / CAS | Fresh-read rebase or retry would hide stale/unknown outcome | Stale revision: stop and reload. Unknown dispatch outcome: stop, read-only reconcile, then explicit ACK only on exact proof. No automatic retry/rebase | V31/V35/V43/V48 | Duplicate append or silent state overwrite |

## Required invariants

1. **Revision ownership:** every worker carries its original `observedRevision`; commit requires exact `observedRevision + 1`. A fresh read may be used to diagnose conflict, never to rebase the stale candidate.
2. **Single durable audit owner:** `coordinatorAuditState` is canonical. Root `pendingAuditDescriptor`, `nextAuditSequence`, `auditAmbiguous`, and root `activeBatch` are derived/transient projections only. Re-derive and validate before serialization.
3. **Append ordering:** persist descriptor (`PREPARED`) → persist dispatch intent (`DISPATCH_MAY_HAVE_STARTED`) → invoke sink → observe explicit ACK → persist ACK. No append before durable dispatch intent.
4. **Envelope guard:** call the real envelope builder before dispatch. Any size/serialization error is fail-closed with no revision advance, no dispatch, and no append. Do not convert V45/V46 fixture thresholds (1,276 / 850 / 600 chars) into production caps.
5. **Protected actions:** writer/verifier prepare, range I/O, comparison, next batch, lease release, terminal readiness and recovery transitions must all consult a shared audit interlock policy.
6. **Receipt ownership:** persist verifier terminal receipt before terminal audit; preserve it after activeBatch clear. Never alias it into writer `lastBatchReceipt`.
7. **Reconciliation:** read-only inspection never appends or ACKs. A separately persisted explicit ACK observation and ACK transition are required.
8. **Uncertainty:** stale CAS or unknown sink outcome stops the worker. Reload and reconcile; never auto-retry or silently rebase.

## Minimal patch sequence (future, gated)

- **P0 — contract freeze:** review this map and define exact session/token/receipt shapes. No operational edits.
- **P1 — revision fencing:** add immutable load token and observed-revision commit API; prove competing workers and write-then-throw behavior with fake CAS.
- **P2 — canonical owner bridge:** route native persistence through canonical-only normalization, projection validation and actual envelope builder; prove restart/tamper/size failure.
- **P3 — descriptor lifecycle:** replace legacy audit callback with prepare → durable descriptor → durable dispatch intent → sink → observed ACK → persisted ACK. Keep sink fake-only in tests.
- **P4 — lifecycle interlocks:** apply one shared guard to every protected writer/verifier/release/recovery callsite; test allowed/blocked action matrix.
- **P5 — terminal receipt ownership:** persist terminal verifier receipt independently from writer readback receipt before activeBatch clear and terminal event.
- **P6 — adversarial integration suite:** stale worker, competing worker, fail-before-write, write-then-throw, unknown append outcome, restart at every cutpoint, tamper, oversized envelope, duplicate/reordered callback and receipt retention. No real services.
- Each patch is separately reviewed and tested. Operational source integration requires separate explicit authorization after this blueprint; it is not authorized by V48.

## Payload capacity finding

The Stage2 event payload limit is 12,000 canonical characters while the persistence envelope is limited to 8,000. Fake fixture measurements were 1,276 chars in the initial pending state (V45), 850 chars in a later writer state, and 600 chars in verifier state (V46). They are fixture-specific observations, not safe global limits. The envelope builder remains the authoritative runtime guard. A future schema/storage compaction design may be needed if real event payloads exceed available capacity; do not truncate, weaken validation, or raise the envelope cap as a shortcut.

## V48 validation

- 18 static source-to-plan assertions passed.
- Workflow #876 / run 47955410585 concluded SUCCESS: full Node audit suite passed and all source files synchronized to the isolated Apps Script test project.
- The first V48 assertion attempt failed because seven documentation string checks did not match the handoff's exact wording; the assertions were corrected to check the actual invariant statements. No native source behavior was changed.
- CI source synchronization only; no Apps Script function was executed.
- No operational coordinator/adapter edits, spreadsheet or range I/O, Script Properties, real ScriptLock, real sink, production/backup access, triggers, deployment or permissions changes.

## Status / boundaries

V48 is a blueprint and gap map only. Native integration remains incomplete and unauthorized. Candidate A2a Phase 4 remains `FAIL_STOP`; Phase 5/6 unauthorized; production restore `NOT READY`. No exactly-once claim.
