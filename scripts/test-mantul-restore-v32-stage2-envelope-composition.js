'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const files=[
 'FactCompactionProductionRestorePersistenceAuditContract.gs',
 'MantulRestoreAuditReconciliationContractStage2.gs',
 'FactCompactionProductionRestoreEventDescriptorContract.gs',
 'FactCompactionProductionRestoreV32Stage2EnvelopeCompositionContract.gs'
];
const context={JSON,Number,Math,Date,Error,String,Object,Array,RegExp};
vm.createContext(context);
for(const file of files){
 const source=fs.readFileSync(path.join(root,file),'utf8');
 vm.runInContext(source,context,{filename:file,timeout:5000});
}
const result=context.testMantulRestoreV32Stage2EnvelopeComposition();
console.log('MANTUL RESTORE V32 STAGE2 + ENVELOPE COMPOSITION:',JSON.stringify(result));
if(!result.ok)process.exit(1);
module.exports=result;
