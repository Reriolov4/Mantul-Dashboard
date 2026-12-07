'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs'),'utf8');
const context={JSON,Number,Error,console};
vm.createContext(context);vm.runInContext(source,context,{filename:'FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs'});
const result=context.testMantulRestoreV30PersistedCoordinatorAuditState();
console.log('MANTUL RESTORE V30 PERSISTED COORDINATOR AUDIT STATE:',JSON.stringify(result));
if(!result.ok)process.exit(1);
module.exports=result;
