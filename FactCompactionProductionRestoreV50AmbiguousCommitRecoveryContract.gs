/**
 * MANTUL RESTORE V50 — AMBIGUOUS COMMIT RECOVERY
 * In-memory fake store/effect ledger only. No operational integration.
 */
function mantulRestoreV50Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV50Fail_(code){throw new Error('MANTUL_RESTORE_V50_'+code);}
function mantulRestoreV50Store_(seed){
 let state=mantulRestoreV50Clone_(seed), effects=[], serial=0;
 const tokens=[];
 function load(){
  const snapshot=Object.freeze(mantulRestoreV50Clone_(state));
  const token=Object.freeze({id:++serial,revision:snapshot.revision,
   operationId:snapshot.operationId,batchId:snapshot.batchId,eventId:snapshot.eventId,
   snapshot:snapshot});
  tokens.push({token,used:false});
  return token;
 }
 function commit(token,next,cut){
  const entry=tokens.find(x=>x.token===token);
  if(!entry||entry.used)mantulRestoreV50Fail_('TOKEN_USED_OR_UNKNOWN');
  entry.used=true;
  if(token.operationId!==next.operationId||token.batchId!==next.batchId||
     token.eventId!==next.eventId)mantulRestoreV50Fail_('IDENTITY_MISMATCH');
  if(next.revision!==token.revision+1)mantulRestoreV50Fail_('REVISION_STEP_INVALID');
  if(state.revision!==token.revision)mantulRestoreV50Fail_('REVISION_CONFLICT');
  if(cut==='BEFORE')mantulRestoreV50Fail_('FAIL_BEFORE_WRITE');
  state=mantulRestoreV50Clone_(next);
  if(cut==='AFTER')mantulRestoreV50Fail_('WRITE_THEN_THROW');
  return mantulRestoreV50Clone_(state);
 }
 function applyEffectAndReceipt(token,cut){
  const e=tokens.find(x=>x.token===token);
  if(!e||e.used)mantulRestoreV50Fail_('TOKEN_USED_OR_UNKNOWN');
  e.used=true;
  if(state.revision!==token.revision)mantulRestoreV50Fail_('REVISION_CONFLICT');
  if(state.operationId!==token.operationId||state.batchId!==token.batchId||
     state.eventId!==token.eventId)mantulRestoreV50Fail_('IDENTITY_MISMATCH');
  if(cut==='BEFORE')mantulRestoreV50Fail_('FAIL_BEFORE_WRITE');
  if(!effects.some(x=>x.eventId===token.eventId)){
   effects.push({operationId:token.operationId,batchId:token.batchId,eventId:token.eventId});
  }
  state.revision++;
  state.phase='WRITE_APPLIED';
  state.receipt={operationId:token.operationId,batchId:token.batchId,eventId:token.eventId,
   effectCount:effects.filter(x=>x.eventId===token.eventId).length,revision:state.revision};
  if(cut==='AFTER')mantulRestoreV50Fail_('WRITE_THEN_THROW');
  return mantulRestoreV50Clone_(state);
 }
 function observeAck(token){
  const next=mantulRestoreV50Clone_(state);
  if(next.revision!==token.revision)mantulRestoreV50Fail_('REVISION_CONFLICT');
  if(!next.receipt||next.receipt.eventId!==token.eventId||
     effects.filter(x=>x.eventId===token.eventId).length!==1)
   mantulRestoreV50Fail_('ACK_EVIDENCE_MISSING');
  next.revision++;next.phase='ACK_OBSERVED';
  next.ackObservation={eventId:token.eventId,receiptRevision:next.receipt.revision};
  state=next;return mantulRestoreV50Clone_(state);
 }
 function persistAck(token){
  const next=mantulRestoreV50Clone_(state);
  if(next.revision!==token.revision)mantulRestoreV50Fail_('REVISION_CONFLICT');
  if(next.phase!=='ACK_OBSERVED'||!next.ackObservation||
     next.ackObservation.eventId!==token.eventId)mantulRestoreV50Fail_('ACK_NOT_OBSERVED');
  next.revision++;next.phase='ACK_PERSISTED';
  next.terminalReceipt={operationId:next.operationId,batchId:next.batchId,
   eventId:next.eventId,ackRevision:next.revision};
  next.activeBatch=null;state=next;return mantulRestoreV50Clone_(state);
 }
 return {
  load,read:()=>mantulRestoreV50Clone_(state),effectCount:()=>effects.length,
  effects:()=>mantulRestoreV50Clone_(effects),commit,
  applyEffectAndReceipt,observeAck,persistAck,
  reconcile:()=>({state:mantulRestoreV50Clone_(state),
   matchingEffects:effects.filter(x=>x.operationId===state.operationId&&
    x.batchId===state.batchId&&x.eventId===state.eventId).length,
   writes:0,acks:0,mutated:false})
 };
}
function mantulRestoreV50Seed_(){
 return {revision:1,operationId:'OP-V50',batchId:'BATCH-V50',eventId:'EVENT-V50',
  phase:'COMMIT_INTENT',activeBatch:{batchId:'BATCH-V50'},receipt:null,
  ackObservation:null,terminalReceipt:null};
}
function testMantulRestoreV50AmbiguousCommitRecovery(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf('MANTUL_RESTORE_V50_'+code)>=0;}};
 const store=()=>mantulRestoreV50Store_(mantulRestoreV50Seed_());
 check('FAIL_BEFORE_WRITE_HAS_NO_EFFECT_OR_RECEIPT',()=>{
  const s=store(),t=s.load();
  return err(()=>s.applyEffectAndReceipt(t,'BEFORE'),'FAIL_BEFORE_WRITE')&&
   s.effectCount()===0&&s.read().receipt===null&&s.read().revision===1;
 });
 check('FAIL_BEFORE_WRITE_RETRY_REQUIRES_FRESH_LOAD',()=>{
  const s=store(),t=s.load();
  if(!err(()=>s.applyEffectAndReceipt(t,'BEFORE'),'FAIL_BEFORE_WRITE'))return false;
  if(!err(()=>s.applyEffectAndReceipt(t),'TOKEN_USED_OR_UNKNOWN'))return false;
  const fresh=s.load();s.applyEffectAndReceipt(fresh);
  return s.effectCount()===1&&s.read().phase==='WRITE_APPLIED';
 });
 check('WRITE_THEN_THROW_IS_RECONCILED_FROM_DURABLE_EVIDENCE',()=>{
  const s=store(),t=s.load();
  if(!err(()=>s.applyEffectAndReceipt(t,'AFTER'),'WRITE_THEN_THROW'))return false;
  const r=s.reconcile();
  return r.matchingEffects===1&&r.state.receipt.eventId==='EVENT-V50'&&
   r.state.phase==='WRITE_APPLIED'&&s.effectCount()===1;
 });
 check('RECOVERY_DOES_NOT_APPEND_A_SECOND_EFFECT',()=>{
  const s=store(),t=s.load();try{s.applyEffectAndReceipt(t,'AFTER');}catch(e){}
  const r=s.reconcile();
  return r.matchingEffects===1&&s.effectCount()===1&&r.writes===0;
 });
 check('LOST_RESPONSE_AFTER_ACK_PERSISTENCE_IS_DISCOVERABLE',()=>{
  const s=store(),t=s.load();s.applyEffectAndReceipt(t);
  const a=s.load();s.observeAck(a);
  const p=s.load();s.persistAck(p);
  const r=s.reconcile();
  return r.state.phase==='ACK_PERSISTED'&&r.state.terminalReceipt.eventId==='EVENT-V50'&&
   r.state.activeBatch===null&&r.matchingEffects===1;
 });
 check('NO_DURABLE_EVIDENCE_REMAINS_AMBIGUOUS_AND_STOPPED',()=>{
  const s=store(),r=s.reconcile();
  return r.matchingEffects===0&&r.state.receipt===null&&
   r.state.phase==='COMMIT_INTENT'&&r.writes===0&&r.acks===0;
 });
 check('TWO_RECOVERY_WORKERS_AT_SAME_REVISION_ONLY_ONE_CAS_WINS',()=>{
  const s=store(),w1=s.load(),w2=s.load();
  const next={...w1.snapshot,revision:w1.revision+1,phase:'RECOVERY_REVIEWED'};
  s.commit(w1,next);
  const loser={...w2.snapshot,revision:w2.revision+1,phase:'RECOVERY_REVIEWED_BY_LOSER'};
  return err(()=>s.commit(w2,loser),'REVISION_CONFLICT')&&
   s.read().phase==='RECOVERY_REVIEWED'&&s.read().revision===2;
 });
 check('STALE_RECOVERY_CANNOT_OVERWRITE_A_LATER_STATE',()=>{
  const s=store(),stale=s.load(),winner=s.load();
  s.commit(winner,{...winner.snapshot,revision:2,phase:'WINNER_STATE'});
  return err(()=>s.commit(stale,{...stale.snapshot,revision:2,phase:'STALE_OVERWRITE'}),
   'REVISION_CONFLICT')&&s.read().phase==='WINNER_STATE';
 });
 check('READ_ONLY_RECONCILIATION_DOES_NOT_MUTATE_OR_ACK',()=>{
  const s=store(),before=s.read(),r=s.reconcile(),after=s.read();
  return r.writes===0&&r.acks===0&&r.mutated===false&&
   JSON.stringify(before)===JSON.stringify(after)&&s.effectCount()===0;
 });
 check('ACK_REQUIRES_EXPLICIT_OBSERVATION',()=>{
  const s=store(),t=s.load();s.applyEffectAndReceipt(t);
  const p=s.load();
  return err(()=>s.persistAck(p),'ACK_NOT_OBSERVED')&&s.read().phase==='WRITE_APPLIED';
 });
 check('ACK_OBSERVATION_REQUIRES_MATCHING_EFFECT_AND_RECEIPT',()=>{
  const s=store(),t=s.load(),next={...t.snapshot,revision:2,phase:'WRITE_APPLIED',
   receipt:{operationId:t.operationId,batchId:t.batchId,eventId:t.eventId,effectCount:0,revision:2}};
  s.commit(t,next);const a=s.load();
  return err(()=>s.observeAck(a),'ACK_EVIDENCE_MISSING')&&s.read().phase==='WRITE_APPLIED';
 });
 check('TERMINAL_RECEIPT_SURVIVES_ACTIVE_BATCH_CLEAR',()=>{
  const s=store(),t=s.load();s.applyEffectAndReceipt(t);
  s.observeAck(s.load());s.persistAck(s.load());
  const x=s.read();
  return x.activeBatch===null&&x.terminalReceipt.eventId==='EVENT-V50'&&
   x.terminalReceipt.operationId==='OP-V50'&&x.terminalReceipt.batchId==='BATCH-V50';
 });
 check('REPLAYED_RECOVERY_TOKEN_CANNOT_CREATE_SECOND_EFFECT',()=>{
  const s=store(),t=s.load();s.applyEffectAndReceipt(t);
  return err(()=>s.applyEffectAndReceipt(t),'TOKEN_USED_OR_UNKNOWN')&&s.effectCount()===1;
 });
 check('MISMATCHED_OPERATION_BATCH_OR_EVENT_ID_FAILS_CLOSED',()=>{
  const s=store(),t=s.load(),bad={...t.snapshot,revision:2,eventId:'OTHER-EVENT'};
  return err(()=>s.commit(t,bad),'IDENTITY_MISMATCH')&&s.read().revision===1;
 });
 check('REVISION_TRANSITIONS_ARE_MONOTONIC_EXACT_PLUS_ONE',()=>{
  const s=store(),t=s.load(),bad={...t.snapshot,revision:3,phase:'SKIP'};
  return err(()=>s.commit(t,bad),'REVISION_STEP_INVALID')&&s.read().revision===1;
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V50_ADVERSARIAL_AMBIGUOUS_COMMIT_RECOVERY',
  failBeforeWrite:true,writeThenThrow:true,lostAckRecovery:true,readOnlyReconcile:true,
  competingRecoveryCas:true,terminalReceiptRetention:true,realSinkAppendAttempted:false,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
  spreadsheetAccessed:false,scriptPropertiesAccessed:false,realLockAccessed:false,
  realSinkCreated:false,productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V50 ambiguous-commit recovery contract passed with in-memory fake store/effect ledger only.':'V50 ambiguous-commit recovery contract failed.'};
}
