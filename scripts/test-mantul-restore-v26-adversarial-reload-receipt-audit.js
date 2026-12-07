'use strict';
// V26 fake-only adversarial reload and compact receipt audit.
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
'FactCompactionProductionRestoreV25ActualCoordinatorDurableVerifierReceiptContract.gs',
'FactCompactionProductionRestoreV26AdversarialReloadReceiptAuditContract.gs'
].forEach(file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{timeout:10000,filename:file}));
const result=vm.runInContext('testMantulRestoreV26AdversarialReloadReceiptAudit()',sandbox,{timeout:30000});
if(!result||result.ok!==true||result.tests!==9||result.failures.length!==0||
 result.restartFromSerializedEnvelopeOnly!==true||
 result.receiptTamperingAndTypeMutationCovered!==true||
 result.stage2DescriptorReceiptBindingVerified!==true||
 result.readOnlyReconciliationOnly!==true||
 result.envelopeLimitChars!==8000||
 result.runtimeAdapterInvoked!==false||result.appsScriptServicesAccessed!==false||
 result.spreadsheetAccessed!==false||result.realSinkCreated!==false||
 result.productionAccessed!==false||result.backupAccessed!==false||
 result.deployment!==false||result.phase5Allowed!==false||
 result.phase6Allowed!==false||result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V26 FAILED:',JSON.stringify(result));process.exit(1);
}
console.log('MANTUL RESTORE V26 PASS:',JSON.stringify(result));module.exports=result;
