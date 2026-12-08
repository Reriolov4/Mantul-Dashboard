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
 'FactCompactionProductionRestoreV41NativeCoreFakeCompositionContract.gs',
 'FactCompactionProductionRestoreV42CanonicalOnlyEnvelopeSizeReconciliationContract.gs',
 'FactCompactionProductionRestoreV45PayloadEnvelopeBoundaryContract.gs',
 'FactCompactionProductionRestoreV46LaterLifecyclePayloadCapacityContract.gs'
];
const sandbox={console};vm.createContext(sandbox);
for(const file of files)vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{filename:file,timeout:10000});
const r=vm.runInContext('testMantulRestoreV46LaterLifecyclePayloadCapacity()',sandbox,{timeout:90000});
if(!r||r.ok!==true||r.tests!==9||r.failures.length||
 r.actualNativeWriterVerifierCoresInvoked!==true||r.actualStage2DescriptorBuilderInvoked!==true||
 r.actualV30TransitionsInvoked!==true||r.actualV42EnvelopeBuilderParserInvoked!==true||
 r.noTruncation!==true||r.noCapBypass!==true||
 r.operationalCoordinatorModified!==false||r.runtimeAdapterInvoked!==false||
 r.appsScriptServicesAccessed!==false||r.spreadsheetAccessed!==false||
 r.scriptPropertiesAccessed!==false||r.realLockAccessed!==false||r.realSinkCreated!==false||
 r.productionAccessed!==false||r.backupAccessed!==false||r.deployment!==false||
 r.phase5Allowed!==false||r.phase6Allowed!==false||r.exactlyOnceClaimed!==false||r.safeToIntegrate!==false){
 console.error('MANTUL RESTORE V46 FAILED:',JSON.stringify(r));process.exit(1);
}
console.log('MANTUL RESTORE V46 PASS WITH LIFECYCLE METRICS:',JSON.stringify(r));module.exports=r;
