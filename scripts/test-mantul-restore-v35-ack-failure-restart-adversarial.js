'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const files=[
 'FactCompactionProductionRestorePersistenceAuditContract.gs',
 'MantulRestoreAuditReconciliationContractStage2.gs',
 'FactCompactionProductionRestoreEventDescriptorContract.gs',
 'FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs',
 'FactCompactionProductionRestoreV33AckPersistedNextEventContract.gs',
 'FactCompactionProductionRestoreV34CoordinatorAuditEnvelopeBridgeContract.gs',
 'FactCompactionProductionRestoreV35AckFailureRestartAdversarialContract.gs'
];
const context={console};vm.createContext(context);
for(const file of files)vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context,{filename:file,timeout:5000});
const result=context.testMantulRestoreV35AckFailureRestartAdversarial();
console.log('MANTUL RESTORE V35 ACK FAILURE / RESTART ADVERSARIAL:',JSON.stringify(result));
if(!result.ok)process.exit(1);
module.exports=result;
