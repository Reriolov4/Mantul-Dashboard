# Mantul Audit EVENT_ID Orchestration — V36 Handoff

**Date:** 8 December 2026  
**Branch:** `restore-runtime-stage1-isolated`  
**Scope:** Static source-to-contract audit of native coordinator integration gaps. No operational source changes and no runtime invocation.

## V36 artifacts
- Added `scripts/test-mantul-restore-v36-native-integration-gap-audit.js`.
- Wired V36 into `scripts/test-mantul-audit-event-id-index-contract.js`.
- Added this handoff and journal entry.
- No operational coordinator, adapter, session, verifier, persistence, or audit sink source was modified.

## Verification
**24/24 static assertions passed.** Workflow #762 / run `47949637512`: **SUCCESS**.
- Full Node contract suite passed.
- Source synchronization to the isolated Apps Script test project succeeded.
- This workflow did not execute Apps Script functions and did not deploy.
https://github.com/Reriolov4/Mantul-Dashboard/actions/runs/47949637512

Intermediate runs #759–#761 were red due to V36 test assertion mismatches against the exact source names/shape. Those were corrected. Only #762 is the passing verification checkpoint.

## Findings — actual source mapping

### 1. Revision/CAS is not connected
- V30 pure model captures `observedRevision` on load and commits against that exact revision.
- Stage1 isolated smoke adapter has a ScriptLock-protected `SaveVerified` helper that accepts `expectedRevision`, checks current revision, and requires a monotonic next revision.
- However, the cross-layer coordinator persistence helper reads the latest stored envelope immediately before saving, then sets `expectedRevision: current.revision`. It therefore rebases its in-memory state onto a fresh revision instead of carrying the worker's originally observed revision. The V30 stale-worker guard is not integrated into this coordinator path.
- Stage1 adapter is explicitly an isolated Script Properties/ScriptLock smoke test using temporary namespaced keys; it is not called by the cross-layer coordinator and does not persist the full coordinator lifecycle.

### 2. Native audit lifecycle still uses legacy callback
- Cross-layer writer and verifier call `mantulProdRestoreCrossLayerAudit_`.
- That callback increments fixture-local `auditSequence` and appends a legacy event to the fake store. It does not call Stage2 descriptor prepare/rebuild/acknowledge.
- V25 injects Stage2 by replacing `mantulProdRestoreCrossLayerAudit_` in a fake fixture. This proves a test composition, not native integration.
- V34's `coordinatorAuditState` envelope bridge is not referenced by the native cross-layer coordinator.

### 3. Interlocks are not connected to coordinator audit state
- Writer session prepare is unaware of pending descriptor / audit ambiguity.
- Verifier prepare is unaware of pending descriptor / audit ambiguity.
- Verifier compare clears `activeBatch` without native durable terminal audit-receipt linkage.
- Worker lease release checks `activeBatch` only.
- Verifier admission checks coarse `auditAmbiguous` / `persistenceAmbiguous` flags, not the V30 descriptor owner and append-state lifecycle.
- No native cross-layer coordinator read-only reconcile/resume/recover-audit entrypoint is declared.

### 4. Audit adapters are separate candidates, not coordinator integrations
- Event-ID Index Runtime Adapter V1 is marked source-only / not invoked by existing workflows; it requires caller-supplied reviewed configuration. Its reconciliation function is read-only and never ACKs or retries.
- Stage2 real audit adapter is pinned to its dedicated isolated test sink.
- Stage4 Candidate A2a is separately guarded to an isolated project, separate Script Property, and deny-list. This does not integrate it into the restore coordinator.
- The restore entry file remains preflight + isolated rehearsal only; the core remains a read-only planner. Production restore/promotion is not implemented.
- Fake runtime adapter remains a dependency-injected test contract only.

## V36 decision
The codebase has several useful independent components (Stage2 descriptor primitives, V30 state-transition model, V34 envelope mapping, V35 failure cut-point model, Stage1 Script Properties/ScriptLock smoke adapter, and separate audit sink adapters). The critical missing piece is a reviewed native coordinator adapter that composes them with a worker-observed revision token and enforces all audit interlocks at the actual writer/verifier/lease boundaries.

Do **not** jump to runtime integration. Next should be V37: design a minimal native coordinator integration contract and exact state ownership/migration mapping, still static/fake-only. In particular, resolve whether to evolve the existing cross-layer persistence envelope or introduce a single explicit wrapper schema; do not duplicate independent copies of the same state.

## Hard boundaries
No EVENT_ID adapter invocation, Apps Script function/service execution, spreadsheet/range I/O, Script Properties, real ScriptLock, real sink, production/backup/FACT/Gate/restore writer, trigger, deployment, or permission change. Candidate A2a Phase 4 remains **FAIL_STOP**; Phase 5/6 unauthorized; production restore **NOT READY**. No exactly-once claim.
