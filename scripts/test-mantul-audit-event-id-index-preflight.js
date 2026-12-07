'use strict';

// Actual read-only preflight against fake SpreadsheetApp objects.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const sandbox={console,Date,JSON,Math,Number,String,Object,Array,RegExp,Error,Set};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'MantulAuditEventIdIndexDesignContract.gs'),'utf8'),sandbox,{timeout:5000});
vm.runInContext(fs.readFileSync(path.join(root,'MantulAuditEventIdIndexRuntimeAdapterV1.gs'),'utf8'),sandbox,{timeout:5000});
const cfg={spreadsheetId:'fake-spreadsheet',ledgerTitle:'FAKE_LEDGER',indexTitle:'FAKE_INDEX',
 ledgerSheetId:11,indexSheetId:22,ledgerCapacity:10,indexCapacity:16,maxProbe:4,
 reserveCells:0,workbookCellLimit:10000,hashVersion:'MRA1_SHA256_PREFIX32_V1'};
const ledgerHeaders=['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'];
const indexHeaders=['STATE','EVENT_ID','PAYLOAD_DIGEST','LEDGER_ROW','SCHEMA_VERSION'];
let tests=0;const failures=[];
function check(name,ok,detail){tests++;if(!ok)failures.push({name,detail:detail||null});}
function makeSheet(name,id,rows,cols,headers,o){
 o=o||{};
 return {getName:()=>name,getSheetId:()=>id,getMaxRows:()=>rows,getMaxColumns:()=>cols,
   getRange(){return{getDisplayValues(){if(o.headerThrows)throw new Error('fake header read failure');return[headers||[]];}};}};
}
function makeSpreadsheet(o){
 o=o||{};
 const sheets=[];
 if(!o.missingLedger)sheets.push(makeSheet('FAKE_LEDGER',o.ledgerId===undefined?11:o.ledgerId,
   o.ledgerRows===undefined?11:o.ledgerRows,o.ledgerCols===undefined?7:o.ledgerCols,
   o.ledgerHeaders===undefined?ledgerHeaders:o.ledgerHeaders,{headerThrows:o.ledgerHeaderThrows}));
 if(!o.missingIndex)sheets.push(makeSheet('FAKE_INDEX',22,
   o.indexRows===undefined?17:o.indexRows,o.indexCols===undefined?5:o.indexCols,
   o.indexHeaders===undefined?indexHeaders:o.indexHeaders,{headerThrows:o.indexHeaderThrows}));
 sheets.push(makeSheet('AUX',33,10,10,[]));
 return {getId:()=>o.spreadsheetId||cfg.spreadsheetId,getSheets:()=>sheets};
}
function setSpreadsheet(o){
 sandbox.SpreadsheetApp={openById(id){if(o&&o.openThrows)throw new Error('fake openById failure');return makeSpreadsheet(o);}};
}
function invokePreflight(o){
 setSpreadsheet(o);
 const testCfg=Object.assign({},cfg,o&&o.workbookCellLimit!==undefined?{workbookCellLimit:o.workbookCellLimit}:{});
 try{return{value:sandbox.mantulAuditIdxRT1Preflight_(testCfg),error:null};}
 catch(e){return{value:null,error:String(e&&e.message||e)};}
}
const valid=invokePreflight({});
check('valid_metadata_preflight_returns_expected_tabs',
 valid.value!==null&&valid.value.ledger.getSheetId()===11&&valid.value.index.getSheetId()===22&&valid.value.metadata.status==='METADATA_VALID');

let r=invokePreflight({spreadsheetId:'wrong-id'});
check('spreadsheet_identity_mismatch_fails_closed',r.error==='MANTUL_AUDIT_IDX_RT1_PREFLIGHT_SPREADSHEET_ID_MISMATCH');

r=invokePreflight({missingLedger:true});
check('missing_required_tab_fails_closed',r.error==='MANTUL_AUDIT_IDX_RT1_PREFLIGHT_REQUIRED_TAB_MISSING_OR_COLLIDED');

r=invokePreflight({ledgerHeaders:['WRONG','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME']});
check('header_schema_mismatch_fails_closed',r.error==='MANTUL_AUDIT_IDX_RT1_PREFLIGHT_HEADER_SCHEMA_MISMATCH');

r=invokePreflight({indexRows:18});
check('target_grid_dimension_mismatch_fails_closed',r.error==='MANTUL_AUDIT_IDX_RT1_PREFLIGHT_TARGET_GRID_DIMENSION_MISMATCH');

r=invokePreflight({workbookCellLimit:100});
check('workbook_cell_budget_exceeded_fails_closed',r.error==='MANTUL_AUDIT_IDX_RT1_PREFLIGHT_WORKBOOK_CELL_BUDGET_EXCEEDED');

r=invokePreflight({ledgerHeaderThrows:true});
check('header_read_exception_propagates_to_preflight_failure',r.error==='fake header read failure');

let lockCalls=0,batchCalls=0;
sandbox.mantulAuditRT2Validate_=()=>({envelope:{eventId:'MRA1_'+'0'.repeat(64),payloadDigest:'b'.repeat(64),actor:'a',eventType:'TEST',occurredAt:1}});
setSpreadsheet({ledgerHeaders:['BAD']});
sandbox.LockService={getScriptLock(){lockCalls++;return{tryLock(){return true;},hasLock(){return true;},releaseLock(){}};}};
sandbox.Sheets={Spreadsheets:{batchUpdate(){batchCalls++;return{replies:[{},{}]};}}};
const appendResult=sandbox.appendMantulRestoreAuditEventIndexedV1({},cfg);
check('public_append_preflight_failure_stops_before_lock_and_dispatch',
 appendResult.status==='PREFLIGHT_FAILED'&&appendResult.acknowledged===false&&lockCalls===0&&batchCalls===0);

r=invokePreflight({openThrows:true});
check('open_by_id_exception_fails_closed',r.error==='fake openById failure');

module.exports={ok:failures.length===0,tests,failures,testOnly:true,
 realSpreadsheetAccess:false,realAdvancedSheetsAccess:false,realLockAccess:false,
 productionAccess:false,backupAccess:false,sinkCreated:false,productionMutation:false};
