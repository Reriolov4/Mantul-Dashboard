/**
 * MANTUL RESTORE V24 — DURABLE VERIFIER BATCH RECEIPT CONTRACT
 *
 * Design-first, fake-only. Wraps the existing pure verifier prepare/compare
 * transitions without modifying verifier core or coordinator source.
 * The pending receipt is persisted with the session before compare I/O;
 * the terminal receipt survives activeBatch clearing and binds exact outcome.
 */
const MANTUL_RESTORE_VERIFY_RECEIPT_SCHEMA_V24_=1;
function mantulRestoreV24Fail_(code){throw new Error('MANTUL_RESTORE_V24_'+code);}
function mantulRestoreV24Clone_(v){return JSON.parse(JSON.stringify(v));}
function mantulRestoreV24Canonical_(v){return mantulRestoreCanonical_(v);}
function mantulRestoreV24Digest_(v){return mantulRestoreFakeDigest_(mantulRestoreV24Canonical_(v));}
function mantulRestoreV24BatchBody_(batch){
  if(!batch||typeof batch!=='object')mantulRestoreV24Fail_('BATCH_REQUIRED');
  return {
    operationId:batch.operationId,verifySessionId:batch.verifySessionId,
    bindingFingerprint:batch.bindingFingerprint,sheetName:batch.sheetName,
    backupSheetId:batch.backupSheetId,targetSheetId:batch.targetSheetId,
    columns:batch.columns,startRow:batch.startRow,endRow:batch.endRow,
    batchKey:batch.batchKey
  };
}
function mantulRestoreV24BuildPendingReceipt_(session,batch,preparedAt){
  mantulProdRestoreVerifyValidateSession_(session);
  if(!batch||!session.activeBatch||
     mantulRestoreV24Canonical_(session.activeBatch)!==mantulRestoreV24Canonical_(batch))
    mantulRestoreV24Fail_('ACTIVE_BATCH_BINDING_MISMATCH');
  if(session.pendingBatchReceipt!==undefined&&session.pendingBatchReceipt!==null)
    mantulRestoreV24Fail_('PENDING_RECEIPT_ALREADY_EXISTS');
  if(session.lastBatchReceipt&&session.lastBatchReceipt.batchKey===batch.batchKey)
    mantulRestoreV24Fail_('BATCH_RECEIPT_ALREADY_TERMINAL');
  const at=Number(preparedAt);
  if(!Number.isSafeInteger(at)||at<session.createdAt)mantulRestoreV24Fail_('PREPARED_AT_INVALID');
  const body=mantulRestoreV24BatchBody_(batch);
  const receipt={
    schemaVersion:MANTUL_RESTORE_VERIFY_RECEIPT_SCHEMA_V24_,
    kind:'VERIFIER_BATCH_RECEIPT',
    operationId:session.operationId,verifySessionId:session.verifySessionId,
    batchKey:batch.batchKey,batch:body,
    batchCanonical:mantulRestoreV24Canonical_(body),
    batchDigest:mantulRestoreV24Digest_(body),
    preparedAt:at
  };
  const next=mantulRestoreV24Clone_(session);
  next.pendingBatchReceipt=receipt;
  return {session:next,receipt:receipt};
}
function mantulRestoreV24ValidatePendingReceipt_(session,receipt){
  if(!session||!receipt||receipt.schemaVersion!==MANTUL_RESTORE_VERIFY_RECEIPT_SCHEMA_V24_||
    receipt.kind!=='VERIFIER_BATCH_RECEIPT'||receipt.operationId!==session.operationId||
    receipt.verifySessionId!==session.verifySessionId||!receipt.batch||
    receipt.batch.operationId!==session.operationId||
    receipt.batch.verifySessionId!==session.verifySessionId||
    receipt.batchKey!==receipt.batch.batchKey||
    receipt.batchCanonical!==mantulRestoreV24Canonical_(receipt.batch)||
    receipt.batchDigest!==mantulRestoreV24Digest_(receipt.batch))
    mantulRestoreV24Fail_('PENDING_RECEIPT_INVALID');
  if(session.pendingBatchReceipt&&
    mantulRestoreV24Canonical_(session.pendingBatchReceipt)!==mantulRestoreV24Canonical_(receipt))
    mantulRestoreV24Fail_('PENDING_RECEIPT_SESSION_MISMATCH');
  return true;
}
function mantulRestoreV24FinalizeReceipt_(preCompareSession,compareResult,confirmedAt){
  const receipt=preCompareSession&&preCompareSession.pendingBatchReceipt;
  mantulRestoreV24ValidatePendingReceipt_(preCompareSession,receipt);
  if(!compareResult||!compareResult.session||
    compareResult.session.operationId!==preCompareSession.operationId||
    compareResult.session.verifySessionId!==preCompareSession.verifySessionId)
    mantulRestoreV24Fail_('COMPARE_RESULT_BINDING_MISMATCH');
  if(compareResult.session.activeBatch!==null)
    mantulRestoreV24Fail_('COMPARE_DID_NOT_CLOSE_ACTIVE_BATCH');
  const at=Number(confirmedAt);
  if(!Number.isSafeInteger(at)||at<preCompareSession.updatedAt)
    mantulRestoreV24Fail_('CONFIRMED_AT_INVALID');
  const outcome=compareResult.ok===true?'VERIFIED':'MISMATCH';
  if(outcome==='MISMATCH'){
    if(compareResult.session.phase!=='RECOVERY_REQUIRED'||
      !compareResult.mismatch||!compareResult.session.mismatch||
      mantulRestoreV24Canonical_(compareResult.mismatch)!==
      mantulRestoreV24Canonical_(compareResult.session.mismatch))
      mantulRestoreV24Fail_('MISMATCH_EVIDENCE_INVALID');
  }else if(compareResult.session.phase==='RECOVERY_REQUIRED'||compareResult.session.mismatch!==null){
    mantulRestoreV24Fail_('SUCCESS_OUTCOME_CONFLICT');
  }
  const mismatch=outcome==='MISMATCH'?mantulRestoreV24Clone_(compareResult.mismatch):null;
  const terminalBody={
    schemaVersion:MANTUL_RESTORE_VERIFY_RECEIPT_SCHEMA_V24_,
    kind:'VERIFIER_BATCH_TERMINAL_RECEIPT',
    operationId:receipt.operationId,verifySessionId:receipt.verifySessionId,
    batchKey:receipt.batchKey,batch:mantulRestoreV24Clone_(receipt.batch),
    batchCanonical:receipt.batchCanonical,batchDigest:receipt.batchDigest,
    outcome:outcome,mismatch:mismatch,
    mismatchCanonical:mismatch===null?null:mantulRestoreV24Canonical_(mismatch),
    mismatchDigest:mismatch===null?null:mantulRestoreV24Digest_(mismatch),
    confirmedAt:at
  };
  terminalBody.receiptCanonical=mantulRestoreV24Canonical_(terminalBody);
  terminalBody.receiptDigest=mantulRestoreV24Digest_(terminalBody);
  const next=mantulRestoreV24Clone_(compareResult.session);
  next.pendingBatchReceipt=null;
  next.lastBatchReceipt=terminalBody;
  return {session:next,receipt:terminalBody};
}
function mantulRestoreV24ValidateTerminalReceipt_(session,receipt){
  if(!session||!receipt||receipt.schemaVersion!==MANTUL_RESTORE_VERIFY_RECEIPT_SCHEMA_V24_||
    receipt.kind!=='VERIFIER_BATCH_TERMINAL_RECEIPT'||
    receipt.operationId!==session.operationId||receipt.verifySessionId!==session.verifySessionId||
    !receipt.batch||receipt.batchKey!==receipt.batch.batchKey||
    receipt.batchCanonical!==mantulRestoreV24Canonical_(receipt.batch)||
    receipt.batchDigest!==mantulRestoreV24Digest_(receipt.batch)||
    (receipt.outcome!=='VERIFIED'&&receipt.outcome!=='MISMATCH'))
    mantulRestoreV24Fail_('TERMINAL_RECEIPT_INVALID');
  const canonicalBody=mantulRestoreV24Clone_(receipt);
  delete canonicalBody.receiptCanonical;delete canonicalBody.receiptDigest;
  const digestBody=mantulRestoreV24Clone_(receipt);
  delete digestBody.receiptDigest;
  if(receipt.receiptCanonical!==mantulRestoreV24Canonical_(canonicalBody)||
    receipt.receiptDigest!==mantulRestoreV24Digest_(digestBody))
    mantulRestoreV24Fail_('TERMINAL_RECEIPT_DIGEST_MISMATCH');
  if(receipt.outcome==='MISMATCH'){
    if(!receipt.mismatch||receipt.mismatchCanonical!==mantulRestoreV24Canonical_(receipt.mismatch)||
      receipt.mismatchDigest!==mantulRestoreV24Digest_(receipt.mismatch)||
      session.phase!=='RECOVERY_REQUIRED'||
      mantulRestoreV24Canonical_(session.mismatch)!==receipt.mismatchCanonical)
      mantulRestoreV24Fail_('TERMINAL_MISMATCH_EVIDENCE_INVALID');
  }else if(receipt.mismatch!==null||receipt.mismatchCanonical!==null||
    receipt.mismatchDigest!==null||session.phase==='RECOVERY_REQUIRED'){
    mantulRestoreV24Fail_('TERMINAL_SUCCESS_EVIDENCE_INVALID');
  }
  return true;
}
function mantulRestoreV24TerminalEventPayload_(session){
  const r=session&&session.lastBatchReceipt;
  mantulRestoreV24ValidateTerminalReceipt_(session,r);
  return {
    operationId:r.operationId,verifySessionId:r.verifySessionId,
    batchKey:r.batchKey,batch:r.batch,outcome:r.outcome,
    mismatch:r.mismatch,mismatchDigest:r.mismatchDigest,
    receiptDigest:r.receiptDigest
  };
}
/** Fake-only contract tests against actual pure verifier prepare/compare. */
function testMantulRestoreV24DurableVerifierBatchReceiptContract(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const binding=()=>{
  const schema=mantulProdRestoreVerifyCanonicalSchema_();
  return {schemaVersion:schema.version,operationId:'V24-VERIFY-OP',
   sourceId:'V24-SOURCE',targetId:'V24-SOURCE',backupId:'V24-BACKUP',
   manifestFingerprint:'a'.repeat(64),currentnessBindingFingerprint:'b'.repeat(64),
   sourceRevision:'V24-REV',gateGeneration:'V24-GEN',
   sheets:schema.sheets.map((s,i)=>({name:s.name,backupSheetId:31+i,targetSheetId:41+i,
    backupLastRow:2,targetLastRow:3,columns:s.columns,headers:s.headers.slice()}))};
 };
 const base=()=>mantulProdRestoreVerifyCreateSession_(binding(),1000);
 const matrices=(batch,mismatch)=>{
  const schema=mantulProdRestoreVerifyCanonicalSchema_();
  const spec=schema.sheets.find(s=>s.name===batch.sheetName),backup=[],target=[];
  for(let r=0;r<=batch.endRow-batch.startRow;r++){
   const abs=batch.startRow+r;
   const row=abs===1?spec.headers.slice():abs<=2?spec.headers.map((h,i)=>i===0?'R'+abs:'V'+(abs+i)):spec.headers.map(()=> '');
   backup.push(row.slice());target.push(row.slice());
  }
  if(mismatch)target[0][0]='V24-INTENTIONAL-MISMATCH';
  return {backup,target};
 };
 const prepare=(s,at)=>{const p=mantulProdRestoreVerifyPrepareBatch_(s,2);return mantulRestoreV24BuildPendingReceipt_(p.session,p.batch,at);};
 const compare=(p,mismatch,at)=>{
  const m=matrices(p.receipt.batch,mismatch);
  const result=mantulProdRestoreVerifyCompareBatch_(p.session,p.receipt.batch,m.backup,m.target,at);
  return mantulRestoreV24FinalizeReceipt_(p.session,result,at+1);
 };
 const store=(session,lease,rev,at)=>mantulRestoreBuildEnvelope_({
  operationId:session.operationId,revision:rev,session:session,workerLease:lease,updatedAt:at
 },mantulRestoreFakeDigest_);
 check('PENDING_RECEIPT_IS_EXACT_ACTIVE_BATCH_SNAPSHOT',()=>{
  const p=prepare(base(),1001);
  return p.session.activeBatch.batchKey===p.receipt.batchKey&&
   p.receipt.batchCanonical===mantulRestoreV24Canonical_(p.session.activeBatch)&&
   p.receipt.batchDigest===mantulRestoreV24Digest_(p.session.activeBatch);
 });
 check('PENDING_RECEIPT_PERSISTED_BEFORE_COMPARE_IO',()=>{
  const p=prepare(base(),1001),lease={status:'ACTIVE',workerId:'V24-WORKER',token:'V24-LEASE'};
  const e=store(p.session,lease,1,1002);
  const loaded=mantulRestoreParseEnvelope_(e.serialized,p.session.operationId,mantulRestoreFakeDigest_);
  return loaded.session.pendingBatchReceipt.batchKey===p.receipt.batchKey&&
   loaded.session.activeBatch.batchKey===p.receipt.batchKey&&loaded.workerLease.token===lease.token;
 });
 check('WORKER_RESTART_RELOADS_IDENTICAL_PENDING_RECEIPT',()=>{
  const p=prepare(base(),1001),e=store(p.session,null,1,1002);
  const loaded=mantulRestoreParseEnvelope_(e.serialized,p.session.operationId,mantulRestoreFakeDigest_);
  return mantulRestoreV24ValidatePendingReceipt_(loaded.session,loaded.session.pendingBatchReceipt)&&
   mantulRestoreV24Canonical_(loaded.session.pendingBatchReceipt)===mantulRestoreV24Canonical_(p.receipt);
 });
 check('PENDING_RECEIPT_TAMPERING_REJECTED',()=>{
  const p=prepare(base(),1001),bad=mantulRestoreV24Clone_(p.receipt);bad.batch.endRow++;
  try{mantulRestoreV24ValidatePendingReceipt_(p.session,bad);return false;}
  catch(e){return e.message==='MANTUL_RESTORE_V24_PENDING_RECEIPT_INVALID';}
 });
 check('SUCCESS_COMPARE_RETAINS_TERMINAL_RECEIPT_AFTER_ACTIVE_BATCH_CLEAR',()=>{
  const p=prepare(base(),1001),done=compare(p,false,1002);
  return done.session.activeBatch===null&&done.session.pendingBatchReceipt===null&&
   done.session.lastBatchReceipt.batchKey===p.receipt.batchKey&&
   done.session.lastBatchReceipt.outcome==='VERIFIED'&&
   mantulRestoreV24ValidateTerminalReceipt_(done.session,done.receipt);
 });
 check('MISMATCH_COMPARE_RETAINS_CANONICAL_MISMATCH_EVIDENCE',()=>{
  const p=prepare(base(),1001),done=compare(p,true,1002);
  return done.session.phase==='RECOVERY_REQUIRED'&&done.session.activeBatch===null&&
   done.receipt.outcome==='MISMATCH'&&done.receipt.mismatch.row===1&&
   done.receipt.mismatchCanonical===mantulRestoreV24Canonical_(done.session.mismatch)&&
   mantulRestoreV24ValidateTerminalReceipt_(done.session,done.receipt);
 });
 check('TERMINAL_RECEIPT_SURVIVES_WORKER_RESTART',()=>{
  const p=prepare(base(),1001),done=compare(p,false,1002);
  const e=store(done.session,null,2,1004);
  const loaded=mantulRestoreParseEnvelope_(e.serialized,p.session.operationId,mantulRestoreFakeDigest_);
  return loaded.session.activeBatch===null&&
   mantulRestoreV24ValidateTerminalReceipt_(loaded.session,loaded.session.lastBatchReceipt);
 });
 check('TERMINAL_EVENT_PAYLOAD_BINDS_RECEIPT_AND_MISMATCH',()=>{
  const p=prepare(base(),1001),done=compare(p,true,1002);
  const payload=mantulRestoreV24TerminalEventPayload_(done.session);
  return payload.batchKey===p.receipt.batchKey&&payload.outcome==='MISMATCH'&&
   payload.mismatchDigest===done.receipt.mismatchDigest&&payload.receiptDigest===done.receipt.receiptDigest;
 });
 check('COMPARE_RESULT_WITH_DIFFERENT_BATCH_REJECTED',()=>{
  const p=prepare(base(),1001),m=matrices(p.receipt.batch,false);
  const wrong=mantulRestoreV24Clone_(p.receipt.batch);wrong.batchKey+='-OTHER';
  const result=mantulProdRestoreVerifyCompareBatch_(p.session,p.receipt.batch,m.backup,m.target,1002);
  const forged={ok:true,session:result.session,mismatch:null};
  const session=mantulRestoreV24Clone_(p.session);session.pendingBatchReceipt.batchKey=wrong.batchKey;
  try{mantulRestoreV24FinalizeReceipt_(session,forged,1003);return false;}
  catch(e){return true;}
 });
 check('MISMATCH_EVIDENCE_TAMPERING_REJECTED',()=>{
  const p=prepare(base(),1001),done=compare(p,true,1002);
  const bad=mantulRestoreV24Clone_(done.receipt);bad.mismatch.row=999;
  try{mantulRestoreV24ValidateTerminalReceipt_(done.session,bad);return false;}
  catch(e){return true;}
 });
 check('SECOND_RECEIPT_BLOCKED_WHILE_COMPARE_PENDING',()=>{
  const p=prepare(base(),1001);
  try{mantulRestoreV24BuildPendingReceipt_(p.session,p.receipt.batch,1002);return false;}
  catch(e){return e.message==='MANTUL_RESTORE_V24_PENDING_RECEIPT_ALREADY_EXISTS';}
 });
 check('NO_TERMINAL_EVENT_WITHOUT_VALID_RECEIPT',()=>{
  const s=base();
  try{mantulRestoreV24TerminalEventPayload_(s);return false;}
  catch(e){return true;}
 });
 check('MISMATCH_REMAINS_RECOVERY_REQUIRED_AFTER_RECEIPT_ACK_READY',()=>{
  const p=prepare(base(),1001),done=compare(p,true,1002);
  return done.session.phase==='RECOVERY_REQUIRED'&&
   done.session.complete===false&&done.session.verificationPassed===false;
 });
 const report={ok:failures.length===0,testOnly:true,tests,failures,
  actualPureVerifierPrepareAndCompareInvoked:true,coreModified:false,
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
  spreadsheetAccessed:false,rangeIOOnlyInMemory:true,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V24 durable verifier batch receipt design contract passed.':
   'V24 receipt contract exposed a state or evidence binding failure.'};
 return report;
}
