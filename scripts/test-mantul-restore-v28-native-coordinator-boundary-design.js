'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),sandbox={console};vm.createContext(sandbox);
[
'FactCompactionProductionRestoreV28NativeCoordinatorBoundaryDesignContract.gs'
].forEach(file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{timeout:10000,filename:file}));
const r=vm.runInContext('testMantulRestoreV28NativeCoordinatorBoundaryDesign()',sandbox,{timeout:30000});
if(!r||r.ok!==true||r.tests!==11||r.failures.length!==0||
 r.operationalCoordinatorModified!==false||r.runtimeAdapterInvoked!==false||
 r.appsScriptServicesAccessed!==false||r.spreadsheetAccessed!==false||
 r.realSinkCreated!==false||r.productionAccessed!==false||r.backupAccessed!==false||
 r.deployment!==false||r.phase5Allowed!==false||r.phase6Allowed!==false||r.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V28 DESIGN FAILED:',JSON.stringify(r));process.exit(1);
}
console.log('MANTUL RESTORE V28 DESIGN PASS:',JSON.stringify(r));module.exports=r;
