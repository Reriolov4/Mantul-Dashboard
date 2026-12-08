'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const files=[
 'FactCompactionProductionRestore.gs',
 'MantulRestoreAuditReconciliationContractStage2.gs',
 'FactCompactionProductionRestorePersistenceAuditContract.gs',
 'FactCompactionProductionRestoreSessionCore.gs',
 'FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs',
 'FactCompactionProductionRestoreEventDescriptorContract.gs',
 'FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs',
 'FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs',
 'FactCompactionProductionRestoreV33AckPersistedNextEventContract.gs',
 'FactCompactionProductionRestoreV34CoordinatorAuditEnvelopeBridgeContract.gs',
 'FactCompactionProductionRestoreV40NativeShapeSingleOwnerRefinementContract.gs',
 'FactCompactionProductionRestoreV41NativeCoreFakeCompositionContract.gs'
];
const sandbox={console};vm.createContext(sandbox);
for(const file of files)vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{filename:file,timeout:10000});
const r=vm.runInContext('testMantulRestoreV41NativeCoreFakeComposition()',sandbox,{timeout:30000});
if(!r||r.ok!==true||r.tests!==12||r.failures.length||
 r.actualWriterCoreInvoked!==true||r.actualVerifierCoreInvoked!==true||
 r.actualStage2PrepareRebuildAcknowledgeInvoked!==true||
 r.actualV30CoordinatorTransitionsInvoked!==true||r.actualV34EnvelopeBridgeInvoked!==true||
 r.actualV40OwnerNormalizerInvoked!==true||r.actualPersistenceEnvelopeBuilderParserInvoked!==true||
 r.operationalCoordinatorModified!==false||r.runtimeAdapterInvoked!==false||
 r.appsScriptServicesAccessed!==false||r.spreadsheetAccessed!==false||
 r.scriptPropertiesAccessed!==false||r.realLockAccessed!==false||r.realSinkCreated!==false||
 r.productionAccessed!==false||r.backupAccessed!==false||r.deployment!==false||
 r.phase5Allowed!==false||r.phase6Allowed!==false||r.exactlyOnceClaimed!==false||r.safeToIntegrate!==false){
 console.error('MANTUL RESTORE V41 FAILED:',JSON.stringify(r));process.exit(1);
}
console.log('MANTUL RESTORE V41 PASS WITH BLOCKER:',JSON.stringify(r));module.exports=r;
