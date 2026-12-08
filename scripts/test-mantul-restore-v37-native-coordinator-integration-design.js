'use strict';

const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const sourcePath=path.join(root,'FactCompactionProductionRestoreV37NativeCoordinatorIntegrationDesignContract.gs');
const source=fs.readFileSync(sourcePath,'utf8');
const sandbox={};
vm.createContext(sandbox);
vm.runInContext(source,sandbox,{filename:sourcePath,timeout:5000});
const result=vm.runInContext('testMantulRestoreV37NativeCoordinatorIntegrationDesign()',sandbox,{timeout:5000});
if(!result||result.ok!==true||result.tests!==20||result.failures.length!==0||
 result.operationalCoordinatorModified!==false||result.runtimeAdapterInvoked!==false||
 result.appsScriptServicesAccessed!==false||result.spreadsheetAccessed!==false||
 result.scriptPropertiesAccessed!==false||result.realLockAccessed!==false||
 result.realSinkCreated!==false||result.productionAccessed!==false||
 result.backupAccessed!==false||result.deployment!==false||
 result.phase5Allowed!==false||result.phase6Allowed!==false||
 result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V37 DESIGN CONTRACT FAILED:',JSON.stringify(result));
 process.exit(1);
}
console.log('MANTUL RESTORE V37 DESIGN CONTRACT PASS:',JSON.stringify(result));

const coordinator=fs.readFileSync(path.join(root,'FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs'),'utf8');
const v30=fs.readFileSync(path.join(root,'FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs'),'utf8');
const v34=fs.readFileSync(path.join(root,'FactCompactionProductionRestoreV34CoordinatorAuditEnvelopeBridgeContract.gs'),'utf8');
const v35=fs.readFileSync(path.join(root,'FactCompactionProductionRestoreV35AckFailureRestartAdversarialContract.gs'),'utf8');
const sourceChecks=[
 ['native_coordinator_still_uses_legacy_persistence_helper',coordinator.includes('function mantulProdRestoreCrossLayerPersist_')],
 ['native_persistence_currently_rebases_revision',coordinator.includes('expectedRevision:current.revision')],
 ['native_audit_still_uses_legacy_fixture_callback',coordinator.includes('function mantulProdRestoreCrossLayerAudit_')],
 ['v30_worker_token_has_observed_revision',v30.includes('observedRevision:snapshot.revision')],
 ['v30_commit_uses_loaded_observed_revision',v30.includes('store.commit(loaded.observedRevision,next)')],
 ['v34_bridge_embeds_coordinator_audit_state',v34.includes('session.coordinatorAuditState=')],
 ['v35_has_before_write_and_after_write_cutpoints',v35.includes('BEFORE_COMMIT')&&v35.includes('AFTER_COMMIT')],
 ['v35_models_stale_worker_conflict',v35.includes('REVISION_CONFLICT')],
 ['v37_is_design_only_and_does_not_modify_native_source',result.operationalCoordinatorModified===false]
];
sourceChecks.push(['canonical_owner_matches_fixed_v1_envelope','canonicalAuditOwner: \'session.coordinatorAuditState\''.includes('session.coordinatorAuditState') && source.includes("canonicalAuditOwner: 'session.coordinatorAuditState'")]);
const failed=sourceChecks.filter(x=>!x[1]).map(x=>x[0]);
if(failed.length){console.error('MANTUL RESTORE V37 SOURCE MAPPING FAILED:',JSON.stringify(failed));process.exit(1);}
console.log('MANTUL RESTORE V37 SOURCE MAPPING PASS:',JSON.stringify({tests:sourceChecks.length,failures:0}));
module.exports={ok:true,tests:sourceChecks.length,failures:[]};
