'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const native=read('FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs');
const writer=read('FactCompactionProductionRestoreSessionCore.gs');
const verifier=read('FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs');
const v30=read('FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs');
const v42=read('FactCompactionProductionRestoreV42CanonicalOnlyEnvelopeSizeReconciliationContract.gs');
const v43=read('FactCompactionProductionRestoreV43CanonicalOnlyRestartCutpointsContract.gs');
const v47=read('FactCompactionProductionRestoreV47PayloadOverflowFailClosedContract.gs');
const plan=read('MANTUL_AUDIT_INDEX_ORCHESTRATION_V48_HANDOFF.md');
const checks=[
 ['native_persist_rebases_fresh_revision',native.includes('expectedRevision:current.revision')],
 ['native_persist_lacks_observed_revision_token',/function mantulProdRestoreCrossLayerPersist_\(fixture, updatedAt\)/.test(native)],
 ['legacy_audit_callback_appends_directly',native.includes('return f.store.appendAudit(')],
 ['writer_release_checks_active_batch',/if \(session\.activeBatch!==null\)/.test(writer)],
 ['verifier_compare_clears_active_batch',verifier.includes('next.activeBatch=null;next.updatedAt=at;')],
 ['v30_terminal_receipt_alias_gap',v30.includes('s.session.lastBatchReceipt=')],
 ['v42_serializer_is_not_native_caller',v42.includes('function mantulRestoreV42PersistableSession_')&&!native.includes('mantulRestoreV42PersistableSession_')],
 ['v43_store_is_fake_only',v43.includes('function mantulRestoreV43Store_')&&!native.includes('mantulRestoreV43Store_')],
 ['v47_overflow_fails_before_dispatch',v47.includes('oversizedEventNeverDispatched:true')],
 ['plan_requires_observed_revision',plan.includes('worker-observed revision is not retained')&&plan.includes('immutable token {operationId, observedRevision}')],
 ['plan_requires_exact_revision_step',plan.includes('exactly observedRevision + 1')],
 ['plan_requires_single_canonical_owner',plan.includes('coordinatorAuditState')&&plan.includes('is canonical')],
 ['plan_orders_descriptor_dispatch_ack',plan.includes('persist descriptor (')&&plan.includes('observe explicit ACK')&&plan.includes('persist ACK')],
 ['plan_uses_envelope_guard_not_fixture_cap',plan.includes('call the real envelope builder')&&plan.includes('into production caps')],
 ['plan_interlocks_protected_actions',plan.includes('shared audit interlock')],
 ['plan_separates_receipt_owners',plan.includes('Never alias it into writer')],
 ['plan_requires_read_only_reconciliation',plan.includes('read-only reconcile')&&plan.includes('No automatic retry/rebase')],
 ['plan_keeps_phase5_phase6_unauthorized',plan.includes('Phase 5/6 unauthorized')&&plan.includes('not authorized by V48')]
];
const failures=checks.filter(x=>!x[1]).map(x=>x[0]);
const sb={};vm.createContext(sb);
vm.runInContext(read('FactCompactionProductionRestoreV48BoundedNativeIntegrationBlueprintContract.gs'),sb,{timeout:5000});
const r=vm.runInContext('testMantulRestoreV48BoundedNativeIntegrationBlueprint()',sb,{timeout:5000});
if(failures.length||!r||r.ok!==true||r.tests!==18||r.failures.length||
 r.operationalCoordinatorModified!==false||r.runtimeAdapterInvoked!==false||
 r.appsScriptServicesAccessed!==false||r.spreadsheetAccessed!==false||
 r.scriptPropertiesAccessed!==false||r.realLockAccessed!==false||r.realSinkCreated!==false||
 r.productionAccessed!==false||r.backupAccessed!==false||r.deployment!==false||
 r.phase5Allowed!==false||r.phase6Allowed!==false||r.operationalIntegrationAuthorized!==false||
 r.productionRestoreReady!==false||r.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V48 FAILED:',JSON.stringify({checks,failures,result:r}));process.exit(1);
}
console.log('MANTUL RESTORE V48 PASS:',JSON.stringify({ok:true,tests:checks.length,failures:0,auditKind:r.auditKind,operationalIntegrationAuthorized:false,productionRestoreReady:false}));
module.exports={ok:true,tests:checks.length,failures:[],auditKind:r.auditKind};
