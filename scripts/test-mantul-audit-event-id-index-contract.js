'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourcePath = path.join(__dirname, '..', 'MantulAuditEventIdIndexDesignContract.gs');
const source = fs.readFileSync(sourcePath, 'utf8');
const adapterPath = path.join(__dirname, '..', 'MantulAuditEventIdIndexRuntimeAdapterV1.gs');
const adapterSource = fs.readFileSync(adapterPath, 'utf8');
new vm.Script(adapterSource, { filename: adapterPath });
const staticChecks = [
  ['authoritative_stage2_validator_before_preflight',
    adapterSource.indexOf('expected=mantulAuditRT2Validate_(event)') < adapterSource.indexOf('context=mantulAuditIdxRT1Preflight_(cfg)')],
  ['single_atomic_batch_update_shape',
    adapterSource.includes('Sheets.Spreadsheets.batchUpdate({requests:plan.requests},cfg.spreadsheetId)')],
  ['cooperative_script_lock',
    adapterSource.includes('LockService.getScriptLock()') && adapterSource.includes('lock.tryLock(15000)')],
  ['controlled_lock_release_with_haslock_readback',
    adapterSource.includes('lock.releaseLock();') &&
    adapterSource.includes("release=lock.hasLock()===false?'RELEASED':'UNKNOWN'") &&
    adapterSource.includes('lock.hasLock()!==false')],
  ['read_only_reconciliation',
    adapterSource.includes('function reconcileMantulRestoreAuditEventIndexedV1') &&
    !adapterSource.slice(adapterSource.indexOf('function reconcileMantulRestoreAuditEventIndexedV1'), adapterSource.indexOf('function mantulAuditIdxRT1RunLocked_')).includes('batchUpdate(')],
  ['no_grid_growth_or_legacy_append',
    !adapterSource.includes('.setValues(') && !adapterSource.includes('.insertRows(') &&
    !adapterSource.includes('.appendRow(')],
  ['no_hardcoded_spreadsheet_identifiers',
    !/\\b[A-Za-z0-9_-]{40,}\\b/.test(adapterSource)],
  ['no_finally_ack_shortcut',
    !/finally\\s*\\{[^}]*ACKNOWLEDGED/.test(adapterSource)]
];
const staticFailures = staticChecks.filter(x => !x[1]).map(x => x[0]);
if (staticFailures.length) {
  console.error('MANTUL INDEX ADAPTER STATIC REVIEW FAILED:', JSON.stringify(staticFailures));
  process.exit(1);
}
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: sourcePath, timeout: 5000 });

const result = vm.runInContext(
  'testMantulAuditEventIdIndexDesignContractStage1()',
  sandbox,
  { timeout: 5000 }
);

if (!result || result.ok !== true || result.tests !== 79 ||
    !Array.isArray(result.failures) || result.failures.length !== 0 ||
    result.spreadsheetAccess !== false ||
    result.advancedSheetsAccess !== false ||
    result.scriptPropertiesAccess !== false ||
    result.realLockAccess !== false ||
    result.sinkCreated !== false ||
    result.productionAccess !== false ||
    result.backupAccess !== false ||
    result.gateAccess !== false ||
    result.factAccess !== false ||
    result.restoreWriterAccess !== false ||
    result.triggerAccess !== false ||
    result.deployment !== false ||
    result.productionMutation !== false ||
    result.exactlyOnceClaimed !== false) {
  console.error('MANTUL AUDIT EVENT_ID INDEX CONTRACT FAILED:', JSON.stringify(result));
  process.exit(1);
}

console.log('MANTUL AUDIT EVENT_ID INDEX CONTRACT PASS:', JSON.stringify({
  ok: result.ok,
  tests: result.tests,
  failures: result.failures.length,
  testOnly: result.testOnly,
  runtimeServicesAccessed: false,
  spreadsheetAccess: result.spreadsheetAccess,
  realLockAccess: result.realLockAccess,
  sinkCreated: result.sinkCreated,
  productionMutation: result.productionMutation,
  exactlyOnceClaimed: result.exactlyOnceClaimed,
  adapterSyntax: 'PASS',
  adapterStaticChecks: staticChecks.length
}));

const orchestration = require('./test-mantul-audit-event-id-index-orchestration.js');
if (!orchestration || orchestration.ok !== true || orchestration.tests !== 13 ||
    !Array.isArray(orchestration.failures) || orchestration.failures.length !== 0) {
  console.error('MANTUL AUDIT EVENT_ID INDEX ORCHESTRATION FAILED:', JSON.stringify(orchestration));
  process.exit(1);
}
console.log('MANTUL AUDIT EVENT_ID INDEX ORCHESTRATION PASS:', JSON.stringify(orchestration));

const lockedBody = require('./test-mantul-audit-event-id-index-locked.js');
if (!lockedBody || lockedBody.ok !== true || lockedBody.tests !== 19 ||
    !Array.isArray(lockedBody.failures) || lockedBody.failures.length !== 0 ||
    lockedBody.realSpreadsheetAccess !== false ||
    lockedBody.realAdvancedSheetsAccess !== false ||
    lockedBody.realLockAccess !== false ||
    lockedBody.sinkCreated !== false ||
    lockedBody.productionAccess !== false ||
    lockedBody.backupAccess !== false ||
    lockedBody.gateAccess !== false ||
    lockedBody.factAccess !== false ||
    lockedBody.restoreWriterAccess !== false ||
    lockedBody.triggerAccess !== false ||
    lockedBody.deployment !== false ||
    lockedBody.productionMutation !== false) {
  console.error('MANTUL AUDIT EVENT_ID INDEX LOCKED-BODY TEST FAILED:', JSON.stringify(lockedBody));
  process.exit(1);
}
console.log('MANTUL AUDIT EVENT_ID INDEX LOCKED-BODY PASS:', JSON.stringify(lockedBody));

const lifecycle = require('./test-mantul-audit-event-id-index-lifecycle.js');
if (!lifecycle || lifecycle.ok !== true || lifecycle.tests !== 47 ||
    !Array.isArray(lifecycle.failures) || lifecycle.failures.length !== 0 ||
    lifecycle.realSpreadsheetAccess !== false ||
    lifecycle.realAdvancedSheetsAccess !== false ||
    lifecycle.realLockAccess !== false ||
    lifecycle.sinkCreated !== false ||
    lifecycle.productionAccess !== false ||
    lifecycle.backupAccess !== false ||
    lifecycle.gateAccess !== false ||
    lifecycle.factAccess !== false ||
    lifecycle.restoreWriterAccess !== false ||
    lifecycle.triggerAccess !== false ||
    lifecycle.deployment !== false ||
    lifecycle.productionMutation !== false) {
  console.error('MANTUL AUDIT EVENT_ID INDEX LIFECYCLE TEST FAILED:', JSON.stringify(lifecycle));
  process.exit(1);
}
console.log('MANTUL AUDIT EVENT_ID INDEX LIFECYCLE PASS:', JSON.stringify(lifecycle));

const reconciliationLifecycle = require('./test-mantul-audit-event-id-index-reconcile-lifecycle.js');
if (!reconciliationLifecycle || reconciliationLifecycle.ok !== true || reconciliationLifecycle.tests !== 24 ||
    !Array.isArray(reconciliationLifecycle.failures) || reconciliationLifecycle.failures.length !== 0 ||
    reconciliationLifecycle.realSpreadsheetAccess !== false ||
    reconciliationLifecycle.realAdvancedSheetsAccess !== false ||
    reconciliationLifecycle.realLockAccess !== false ||
    reconciliationLifecycle.writesDispatched !== false ||
    reconciliationLifecycle.sinkCreated !== false ||
    reconciliationLifecycle.productionAccess !== false ||
    reconciliationLifecycle.backupAccess !== false ||
    reconciliationLifecycle.gateAccess !== false ||
    reconciliationLifecycle.factAccess !== false ||
    reconciliationLifecycle.restoreWriterAccess !== false ||
    reconciliationLifecycle.triggerAccess !== false ||
    reconciliationLifecycle.deployment !== false ||
    reconciliationLifecycle.productionMutation !== false) {
  console.error('MANTUL AUDIT EVENT_ID INDEX RECONCILIATION LIFECYCLE TEST FAILED:', JSON.stringify(reconciliationLifecycle));
  process.exit(1);
}
console.log('MANTUL AUDIT EVENT_ID INDEX RECONCILIATION LIFECYCLE PASS:', JSON.stringify(reconciliationLifecycle));

const preflight = require('./test-mantul-audit-event-id-index-preflight.js');
if (!preflight || preflight.ok !== true || preflight.tests !== 16 ||
    !Array.isArray(preflight.failures) || preflight.failures.length !== 0 ||
    preflight.realSpreadsheetAccess !== false ||
    preflight.realAdvancedSheetsAccess !== false ||
    preflight.realLockAccess !== false ||
    preflight.productionAccess !== false ||
    preflight.backupAccess !== false ||
    preflight.sinkCreated !== false ||
    preflight.productionMutation !== false) {
  console.error('MANTUL AUDIT EVENT_ID INDEX PREFLIGHT TEST FAILED:', JSON.stringify(preflight));
  process.exit(1);
}
console.log('MANTUL AUDIT EVENT_ID INDEX PREFLIGHT PASS:', JSON.stringify(preflight));

const configValidation = require('./test-mantul-audit-event-id-index-config.js');
if (!configValidation || configValidation.ok !== true || configValidation.tests !== 9 ||
    !Array.isArray(configValidation.failures) || configValidation.failures.length !== 0 ||
    configValidation.spreadsheetAccess !== false ||
    configValidation.advancedSheetsAccess !== false ||
    configValidation.realLockAccess !== false ||
    configValidation.productionAccess !== false ||
    configValidation.backupAccess !== false ||
    configValidation.sinkCreated !== false ||
    configValidation.productionMutation !== false) {
  console.error('MANTUL AUDIT EVENT_ID INDEX CONFIG TEST FAILED:', JSON.stringify(configValidation));
  process.exit(1);
}
console.log('MANTUL AUDIT EVENT_ID INDEX CONFIG PASS:', JSON.stringify(configValidation));


require('./test-mantul-restore-persisted-stage2-audit-descriptor.js');

// V22 fake-only persisted descriptor / coordinator adversarial contract.
require('./test-mantul-restore-v22-adversarial-coordinator.js');

// V23 composes the actual pure cross-layer coordinator with persisted Stage 2 descriptors.
require('./test-mantul-restore-v23-actual-coordinator-descriptor.js');

// V24 fake-only durable verifier batch receipt contract.
require('./test-mantul-restore-v24-durable-verifier-batch-receipt.js');

// V25 fake-only actual verifier coordinator + durable receipt composition.
require('./test-mantul-restore-v25-actual-coordinator-durable-verifier-receipt.js');

// V26 fake-only adversarial reload, receipt binding, and envelope-size audit.
require('./test-mantul-restore-v26-adversarial-reload-receipt-audit.js');

// V27 audit-only lifecycle interlock review; expected gaps are reported, not hidden.
require('./test-mantul-restore-v27-lifecycle-interlock-audit.js');

// V28 proposed native coordinator-boundary design model; pure/fake-only.
require('./test-mantul-restore-v28-native-coordinator-boundary-design.js');

// V29 static source-to-contract mapping audit; no runtime invocation.
require('./test-mantul-restore-v29-source-to-contract-mapping.js');

// V30 proposed persisted coordinator audit state schema and transitions.
require('./test-mantul-restore-v30-persisted-coordinator-audit-state.js');

// V31 adversarial persisted-state reload, tamper and cut-point tests.
require('./test-mantul-restore-v31-adversarial-reload.js');

// V32 actual Stage2 descriptor builder/rebuilder + persistence envelope composition.
require('./test-mantul-restore-v32-stage2-envelope-composition.js');

// V33 ACK_PERSISTED -> next event lifecycle composition.
require('./test-mantul-restore-v33-ack-persisted-next-event.js');

// V34 fake-only coordinator audit state + actual persistence envelope bridge.
require('./test-mantul-restore-v34-coordinator-audit-envelope-bridge.js');

// V35 fake-only ACK failure, restart, reconciliation and competing-worker cut-points.
require('./test-mantul-restore-v35-ack-failure-restart-adversarial.js');

// V36 static mapping of native coordinator integration gaps.
require('./test-mantul-restore-v36-native-integration-gap-audit.js');

// V37 single-owner persisted aggregate design; pure/fake-only, no runtime integration.
require('./test-mantul-restore-v37-single-owner-aggregate-design.js');
// V37 single-owner native coordinator integration design; design/static only.
require('./test-mantul-restore-v37-native-coordinator-integration-design.js');

// V38 adversarial single-owner envelope composition; fake-only serialized store.
require('./test-mantul-restore-v38-single-owner-envelope-adversarial.js');

// V39 static mapping of native session/audit/receipt ownership gaps.
require('./test-mantul-restore-v39-native-state-shape-mapping.js');

// V40 native-shape single-owner refinement; pure design-only contract.
require('./test-mantul-restore-v40-native-shape-single-owner-refinement.js');

// V41 composes actual pure writer/verifier cores and audit/envelope contracts against in-memory fakes.
require('./test-mantul-restore-v41-native-core-fake-composition.js');

// V42 persists canonical audit state once and measures envelope size across native lifecycle stages.
require('./test-mantul-restore-v42-canonical-only-envelope-size-reconciliation.js');

// V43 adversarial restart and commit cut-points over canonical-only envelope storage.
require('./test-mantul-restore-v43-canonical-only-restart-cutpoints.js');

// V44 static source-to-contract map of remaining native integration call sites.
require('./test-mantul-restore-v44-native-integration-delta.js');

// V45 measures the maximum Stage2 payload that fits the canonical-only V1 envelope.
require('./test-mantul-restore-v45-payload-envelope-boundary.js');

// V46 measures event payload capacity after prior ACK/readback and during verifier batches.
require('./test-mantul-restore-v46-later-lifecycle-payload-capacity.js');

// V47 proves oversized Stage2-valid descriptors fail before dispatch or fake sink append.
require('./test-mantul-restore-v47-payload-overflow-fail-closed.js');

// V48 bounded native integration blueprint; static mapping only.
require('./test-mantul-restore-v48-bounded-native-integration-blueprint.js');

// V49 adversarial immutable worker-token and revision-fencing fake CAS.
require('./test-mantul-restore-v49-adversarial-revision-fencing.js');

// V50 adversarial ambiguous-commit recovery with in-memory fake effect evidence.
require('./test-mantul-restore-v50-ambiguous-commit-recovery.js');

// V51 read-only adversarial classification of contradictory durable evidence.
require('./test-mantul-restore-v51-contradictory-evidence-audit.js');

// V52 stale audit evidence is revision/identity/digest fenced and never authorizes actions.
require('./test-mantul-restore-v52-stale-evidence-fencing.js');

// V53 JSON round-trip restart fencing for persisted stale evidence; fake persistence only.
require('./test-mantul-restore-v53-serialized-evidence-restart-fencing.js');

// V54 fake-only crash-consistent envelope cutpoints and restart recovery.
require('./test-mantul-restore-v54-crash-consistent-envelope.js');

// V55 fake-only competing-writer CAS races across restart and commit-marker visibility.
require('./test-mantul-restore-v55-competing-writers-restart-races.js');

// V56 fake-only three-way contention and ABA generation identity fencing.
require('./test-mantul-restore-v56-three-way-aba-generation-identity.js');

// V57 fake-only history truncation and recovery fork fencing.
require('./test-mantul-restore-v57-history-truncation-recovery-fork.js');

// V58 fake-only checkpoint compaction and trusted anchor rotation.
require('./test-mantul-restore-v58-checkpoint-compaction-rotation.js');


// V59 fake-only checkpoint witness loss, corruption and disaster recovery.
require('./test-mantul-restore-v59-witness-disaster-recovery.js');

// V60 fake-only authority governance and quorum-policy transition.
require('./test-mantul-restore-v60-authority-governance.js');

// V61 fake-only trusted policy high-water anchor and rollback recovery.
require('./test-mantul-restore-v61-policy-high-water-anchor.js');

// V62 fake-only governance deadlock and independent recovery-root comparison.
require('./test-mantul-restore-v62-governance-deadlock-recovery.js');

// V63 adopts permanent fail-closed governance: no emergency override or recovery-root bypass.
require('./test-mantul-restore-v63-permanent-fail-closed.js');
