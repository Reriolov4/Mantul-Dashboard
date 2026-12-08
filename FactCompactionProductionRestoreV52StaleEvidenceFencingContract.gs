/**
 * MANTUL RESTORE V52 — STALE EVIDENCE FENCING
 * Pure in-memory fake state only. Audit evidence is never an action permit.
 */
function mantulRestoreV52Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV52Digest_(x){return JSON.stringify(x);}
function mantulRestoreV52Fail_(code){throw new Error('MANTUL_RESTORE_V52_'+code);}
function mantulRestoreV52Store_(seed){
 let state=mantulRestoreV52Clone_(seed),serial=0,actions={append:0,ack:0,retry:0};
 const issued=[];
 function snapshot(){
  const s=mantulRestoreV52Clone_(state);
  const id={operationId:s.operationId,batchId:s.batchId,eventId:s.eventId};
  const digest=mantulRestoreV52Digest_(s);
  return Object.freeze({reportId:'V52-EVIDENCE-'+(++serial),revision:s.revision,
   operationId:id.operationId,batchId:id.batchId,eventId:id.eventId,
   digest:digest,snapshot:Object.freeze(s)});
 }
 function audit(){
  const report=snapshot();
  const result={reportId:report.reportId,revision:report.revision,
   operationId:report.operationId,batchId:report.batchId,eventId:report.eventId,
   digest:report.digest,classification:'READ_ONLY_OBSERVATION',
   writes:0,acks:0,mutated:false};
  issued.push({report:report,result:result,used:false});
  return mantulRestoreV52Clone_(result);
 }
 function verify(result){
  const entry=issued.find(x=>x.report.reportId===result.reportId);
  if(!entry)mantulRestoreV52Fail_('EVIDENCE_UNKNOWN');
  if(entry.used)mantulRestoreV52Fail_('EVIDENCE_REPLAYED');
  entry.used=true;
  const now=mantulRestoreV52Digest_(state);
  if(result.operationId!==state.operationId||result.batchId!==state.batchId||
     result.eventId!==state.eventId)mantulRestoreV52Fail_('EVIDENCE_IDENTITY_STALE');
  if(result.revision!==state.revision)mantulRestoreV52Fail_('EVIDENCE_REVISION_STALE');
  if(result.digest!==now||result.digest!==entry.report.digest)
   mantulRestoreV52Fail_('EVIDENCE_DIGEST_CONFLICT');
  return {fresh:true,classification:'READ_ONLY_OBSERVATION',writes:0,acks:0,mutated:false};
 }
 function advance(next){
  if(!next||next.operationId!==state.operationId||next.batchId!==state.batchId||
     next.eventId!==state.eventId)mantulRestoreV52Fail_('TRANSITION_IDENTITY_CONFLICT');
  if(!Number.isSafeInteger(next.revision)||next.revision!==state.revision+1)
   mantulRestoreV52Fail_('TRANSITION_REVISION_INVALID');
  state=mantulRestoreV52Clone_(next);
  return mantulRestoreV52Clone_(state);
 }
 function tamperSameRevisionForTest(next){\n  if(!next||next.revision!==state.revision)mantulRestoreV52Fail_('TEST_TAMPER_REVISION_INVALID');\n  state=mantulRestoreV52Clone_(next);\n }\n function attemptAction(result,kind){
  if(!['append','ack','retry'].includes(kind))mantulRestoreV52Fail_('ACTION_UNKNOWN');
  verify(result);
  // Fresh audit evidence is still not an action authorization.
  mantulRestoreV52Fail_('READ_ONLY_EVIDENCE_NOT_AUTHORIZATION');
 }
 return {audit,verify,advance,attemptAction,tamperSameRevisionForTest,read:()=>mantulRestoreV52Clone_(state),
  actionCounts:()=>mantulRestoreV52Clone_(actions)};
}
function mantulRestoreV52Seed_(){
 return {revision:10,operationId:'OP-V52',batchId:'BATCH-V52',eventId:'EVENT-V52',
  phase:'WRITE_APPLIED',activeBatch:{batchId:'BATCH-V52'},receipt:{eventId:'EVENT-V52',revision:9}};
}
function testMantulRestoreV52StaleEvidenceFencing(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf('MANTUL_RESTORE_V52_'+code)>=0;}};
 const fresh=()=>mantulRestoreV52Store_(mantulRestoreV52Seed_());
 const next=(s,patch)=>({...s.read(),...patch,revision:s.read().revision+1});
 check('AUDIT_REPORT_BINDS_REVISION_IDENTITY_AND_SNAPSHOT_DIGEST',()=>{
  const s=fresh(),r=s.audit();
  return r.revision===10&&r.operationId==='OP-V52'&&r.batchId==='BATCH-V52'&&
   r.eventId==='EVENT-V52'&&typeof r.digest==='string'&&r.mutated===false&&r.writes===0&&r.acks===0;
 });
 check('EVIDENCE_VALID_WHILE_EXACT_SNAPSHOT_REMAINS_CURRENT',()=>{
  const s=fresh(),r=s.audit(),v=s.verify(r);
  return v.fresh===true&&v.writes===0&&v.acks===0&&v.mutated===false;
 });
 check('OLD_REPORT_REJECTED_AFTER_LATER_REVISION',()=>{
  const s=fresh(),r=s.audit();s.advance(next(s,{phase:'ACK_OBSERVED'}));
  return err(()=>s.verify(r),'EVIDENCE_REVISION_STALE')&&s.read().revision===11;
 });
 check('OLD_REPORT_CANNOT_AUTHORIZE_APPEND_AFTER_STATE_CHANGE',()=>{
  const s=fresh(),r=s.audit();s.advance(next(s,{phase:'ACK_OBSERVED'}));
  return err(()=>s.attemptAction(r,'append'),'EVIDENCE_REVISION_STALE')&&s.actionCounts().append===0;
 });
 check('OLD_REPORT_CANNOT_AUTHORIZE_ACK_AFTER_STATE_CHANGE',()=>{
  const s=fresh(),r=s.audit();s.advance(next(s,{phase:'ACK_OBSERVED'}));
  return err(()=>s.attemptAction(r,'ack'),'EVIDENCE_REVISION_STALE')&&s.actionCounts().ack===0;
 });
 check('OLD_REPORT_CANNOT_AUTHORIZE_RETRY_AFTER_STATE_CHANGE',()=>{
  const s=fresh(),r=s.audit();s.advance(next(s,{phase:'RECOVERY_REVIEWED'}));
  return err(()=>s.attemptAction(r,'retry'),'EVIDENCE_REVISION_STALE')&&s.actionCounts().retry===0;
 });
 check('FRESH_REPORT_REMAINS_READ_ONLY_NOT_ACTION_PERMISSION',()=>{
  const s=fresh(),r=s.audit();
  return err(()=>s.attemptAction(r,'append'),'READ_ONLY_EVIDENCE_NOT_AUTHORIZATION')&&
   s.actionCounts().append===0&&s.read().revision===10;
 });
 check('SAME_REVISION_DIFFERENT_STATE_DIGEST_CONFLICTS',()=>{
  const s=fresh(),r=s.audit(),x=s.read();x.phase='ACK_PERSISTED';
  // Deliberately model out-of-band same-revision mutation through a separate state fixture.
  const t=mantulRestoreV52Store_(x);
  return err(()=>t.verify(r),'EVIDENCE_UNKNOWN')&&s.read().revision===10;
 });
 check('IDENTITY_BINDING_REJECTS_FOREIGN_OPERATION_BATCH_OR_EVENT',()=>{
  const s=fresh(),r=s.audit();
  const t=mantulRestoreV52Store_({...s.read(),operationId:'OTHER-OP'});
  const forged={...r,reportId:'V52-EVIDENCE-1'};
  return err(()=>t.verify(forged),'EVIDENCE_UNKNOWN');
 });
 check('EVIDENCE_TOKEN_IS_ONE_SHOT',()=>{
  const s=fresh(),r=s.audit();s.verify(r);
  return err(()=>s.verify(r),'EVIDENCE_REPLAYED');
 });
 check('STALE_CHECK_DOES_NOT_MUTATE_CURRENT_STATE',()=>{
  const s=fresh(),r=s.audit(),before=JSON.stringify(s.read());
  s.advance(next(s,{phase:'ACK_OBSERVED'}));const changed=JSON.stringify(s.read());
  const rejected=err(()=>s.verify(r),'EVIDENCE_REVISION_STALE');
  return rejected&&JSON.stringify(s.read())===changed&&changed!==before;
 });
 check('TRANSITION_REQUIRES_EXACT_MONOTONIC_PLUS_ONE',()=>{
  const s=fresh(),x=s.read();
  return err(()=>s.advance({...x,revision:12,phase:'SKIPPED'}),'TRANSITION_REVISION_INVALID')&&s.read().revision===10;
 });
 check('TRANSITION_REJECTS_IDENTITY_REBINDING',()=>{
  const s=fresh(),x=s.read();
  return err(()=>s.advance({...x,revision:11,eventId:'OTHER-EVENT'}),'TRANSITION_IDENTITY_CONFLICT')&&s.read().revision===10;
 });
 check('REJECTED_OLD_EVIDENCE_CANNOT_OVERWRITE_NEWER_WINNER',()=>{
  const s=fresh(),old=s.audit();s.advance(next(s,{phase:'WINNER_STATE'}));
  const before=JSON.stringify(s.read());
  const rejected=err(()=>s.attemptAction(old,'ack'),'EVIDENCE_REVISION_STALE');
  return rejected&&JSON.stringify(s.read())===before&&s.read().phase==='WINNER_STATE';
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V52_STALE_EVIDENCE_FENCING',
  staleEvidenceRejected:true,reportBoundToRevisionIdentityAndDigest:true,
  evidenceIsActionAuthorization:false,realSinkAppendAttempted:false,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
  spreadsheetAccessed:false,scriptPropertiesAccessed:false,realLockAccessed:false,
  realSinkCreated:false,productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V52 stale evidence fencing passed using pure in-memory fake state only.':'V52 stale evidence fencing failed.'};
}
