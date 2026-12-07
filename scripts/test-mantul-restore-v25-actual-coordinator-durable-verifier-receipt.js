'use strict';
// V25 Node VM runner; actual pure cross-layer coordinator, fake-only.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),sandbox={console};vm.createContext(sandbox);
[
'FactCompactionProductionRestore.gs',
'MantulRestoreAuditReconciliationContractStage2.gs',
'FactCompactionProductionRestorePersistenceAuditContract.gs',
'FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs',
'FactCompactionProductionRestoreSessionCore.gs',
'FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs',
'FactCompactionProductionRestoreEventDescriptorContract.gs',
'FactCompactionProductionRestoreV24DurableVerifierBatchReceiptContract.gs',
'FactCompactionProductionRestoreV25ActualCoordinatorDurableVerifierReceiptContract.gs'
].forEach(file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{timeout:10000,filename:file}));
const result=vm.runInContext('testMantulRestoreV25ActualCoordinatorDurableVerifierReceipt()',sandbox,{timeout:30000});
if(!result||result.ok!==true||result.tests!==10||result.failures.length!==0||
 result.actualCrossLayerVerifierCoordinatorInvoked!==true||
 result.actualPureVerifierPrepareAndCompareInvoked!==true||
 result.v24ReceiptSemanticsApplied!==true||result.v25CompactReceiptProjection!==true||result.stage2DescriptorContractComposed!==true||
 result.fakePersistenceAndSinkOnly!==true||result.runtimeAdapterInvoked!==false||
 result.appsScriptServicesAccessed!==false||result.spreadsheetAccessed!==false||
 result.productionAccessed!==false||result.backupAccessed!==false||
 result.deployment!==false||result.phase5Allowed!==false||
 result.phase6Allowed!==false||result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V25 FAILED:',JSON.stringify(result));process.exit(1);
}
console.log('MANTUL RESTORE V25 PASS:',JSON.stringify(result));module.exports=result;
