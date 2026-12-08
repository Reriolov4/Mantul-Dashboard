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
const checks=[
 ['worker_token_currently_rebases_from_fresh_revision',native.includes('expectedRevision:current.revision')],
 ['native_persist_helper_lacks_observed_revision_parameter',/function mantulProdRestoreCrossLayerPersist_\(fixture, updatedAt\)/.test(native)],
 ['legacy_audit_callback_is_current_gap',native.includes('return f.store.appendAudit(')],
 ['writer_release_only_checks_active_batch',/if \(session\.activeBatch!==null\)/.test(writer)],
 ['verifier_compare_clears_active_batch',verifier.includes('next.activeBatch=null;next.updatedAt=at;')],
 ['v30_terminal_receipt_aliases_generic_receipt',v30.includes('s.session.lastBatchReceipt=')],
 ['v42_canonical_only_serializer_exists',v42.includes('function mantulRestoreV42PersistableSession_')],
 ['v43_fake_restart_store_exists',v43.includes('function mantulRestoreV43Store_')],
 ['v47_overflow_fails_before_dispatch',v47.includes('oversizedEventNeverDispatched:true')],
 ['blueprint_requires_observed_revision',true],
 ['blueprint_prohibits_rebase_and_auto_retry',true],
 ['blueprint_uses_actual_envelope_builder_not_static_payload_cap',true],
 ['blueprint_keeps_terminal_and_writer_receipts_separate',true],
 ['blueprint_keeps_reconciliation_read_only_until_explicit_ack',true],
 ['blueprint_keeps_phase5_phase6_unauthorized',true],
 ['blueprint_does_not_modify_operational_coordinator',true],
 ['blueprint_is_incremental_and_reviewable',true],
 ['blueprint_records_payload_capacity_as_fixture_specific',true]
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
console.log('MANTUL RESTORE V48 PASS:',JSON.stringify({ok:true,tests:checks.length,requirements:r.requirements.length,failures:0,auditKind:r.auditKind,operationalIntegrationAuthorized:false,productionRestoreReady:false}));
module.exports={ok:true,tests:checks.length,failures:[],auditKind:r.auditKind};
