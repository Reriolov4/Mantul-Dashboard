/**
 * MANTUL RESTORE V53 — SERIALIZED EVIDENCE / RESTART FENCING
 * JSON round-trip fake persistence only; no external storage or cryptographic claim.
 */
function mantulRestoreV53Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV53Digest_(x){return JSON.stringify(x);}
function mantulRestoreV53Fail_(code){throw new Error('MANTUL_RESTORE_V53_'+code);}
function mantulRestoreV53Initial_(state){
 return {schema:'MANTUL_V53_FAKE_ENVELOPE_V1',state:mantulRestoreV53Clone_(state),
  nextEvidenceSequence:1,evidence:[]};
}
function mantulRestoreV53Store_(input){
 let envelope=mantulRestoreV53Clone_(input);
 function validateEnvelope(){
  if(!envelope||envelope.schema!=='MANTUL_V53_FAKE_ENVELOPE_V1')
   mantulRestoreV53Fail_('ENVELOPE_SCHEMA_INVALID');
  const s=envelope.state;
  if(!s||!Number.isSafeInteger(s.revision)||s.revision<1||
   !s.operationId||!s.batchId||!s.eventId||
   !Number.isSafeInteger(envelope.nextEvidenceSequence)||envelope.nextEvidenceSequence<1||
   !Array.isArray(envelope.evidence))mantulRestoreV53Fail_('ENVELOPE_SHAPE_INVALID');
  const ids=new Set();
  for(const e of envelope.evidence){
   if(!e||typeof e.reportId!=='string'||ids.has(e.reportId)||
    !Number.isSafeInteger(e.revision)||typeof e.digest!=='string'||
    typeof e.operationId!=='string'||typeof e.batchId!=='string'||
    typeof e.eventId!=='string'||typeof e.consumed!=='boolean')
    mantulRestoreV53Fail_('EVIDENCE_LEDGER_INVALID');
   ids.add(e.reportId);
  }
 }
 validateEnvelope();
 function state(){return envelope.state;}
 function persist(){return JSON.stringify(envelope);}
 function audit(){
  const s=mantulRestoreV53Clone_(state()),digest=mantulRestoreV53Digest_(s);
  const report={reportId:'V53-EVIDENCE-'+envelope.nextEvidenceSequence++,
   revision:s.revision,operationId:s.operationId,batchId:s.batchId,eventId:s.eventId,
   digest:digest,classification:'READ_ONLY_OBSERVATION',writes:0,acks:0,mutated:false};
  envelope.evidence.push({reportId:report.reportId,revision:report.revision,
   operationId:report.operationId,batchId:report.batchId,eventId:report.eventId,
   digest:report.digest,consumed:false});
  return mantulRestoreV53Clone_(report);
 }
 function verify(report){
  if(!report||typeof report.reportId!=='string')mantulRestoreV53Fail_('REPORT_INVALID');
  const entry=envelope.evidence.find(x=>x.reportId===report.reportId);
  if(!entry)mantulRestoreV53Fail_('REPORT_UNKNOWN');
  if(entry.consumed)mantulRestoreV53Fail_('REPORT_REPLAYED');
  // Persisted one-shot consumption happens before comparisons; even rejected evidence cannot be retried.
  entry.consumed=true;
  const s=state();
  if(report.operationId!==entry.operationId||report.batchId!==entry.batchId||
   report.eventId!==entry.eventId||report.revision!==entry.revision||
   report.digest!==entry.digest)mantulRestoreV53Fail_('REPORT_LEDGER_MISMATCH');
  if(report.operationId!==s.operationId||report.batchId!==s.batchId||
   report.eventId!==s.eventId)mantulRestoreV53Fail_('REPORT_IDENTITY_STALE');
  if(report.revision!==s.revision)mantulRestoreV53Fail_('REPORT_REVISION_STALE');
  if(report.digest!==mantulRestoreV53Digest_(s))mantulRestoreV53Fail_('REPORT_DIGEST_CONFLICT');
  return {fresh:true,readOnly:true,writes:0,acks:0,mutated:false};
 }
 function transition(next){
  const s=state();
  if(!next||next.operationId!==s.operationId||next.batchId!==s.batchId||next.eventId!==s.eventId)
   mantulRestoreV53Fail_('TRANSITION_IDENTITY_CONFLICT');
  if(!Number.isSafeInteger(next.revision)||next.revision!==s.revision+1)
   mantulRestoreV53Fail_('TRANSITION_REVISION_INVALID');
  envelope.state=mantulRestoreV53Clone_(next);
 }
 return {audit,verify,transition,persist,read:()=>mantulRestoreV53Clone_(state()),
  evidenceLedger:()=>mantulRestoreV53Clone_(envelope.evidence)};
}
function mantulRestoreV53Seed_(){
 return {revision:20,operationId:'OP-V53',batchId:'BATCH-V53',eventId:'EVENT-V53',
  phase:'WRITE_APPLIED',receipt:{eventId:'EVENT-V53',revision:19}};
}
function testMantulRestoreV53SerializedEvidenceRestartFencing(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf('MANTUL_RESTORE_V53_'+code)>=0;}};
 const boot=()=>mantulRestoreV53Store_(mantulRestoreV53Initial_(mantulRestoreV53Seed_()));
 const reload=s=>mantulRestoreV53Store_(JSON.parse(s.persist()));
 const advance=(s,patch)=>({...s.read(),...patch,revision:s.read().revision+1});
 check('CURRENT_REPORT_VALIDATES_AFTER_JSON_RESTART',()=>{
  const s=boot(),r=s.audit(),t=reload(s);
  const v=t.verify(r);
  return v.fresh===true&&v.readOnly===true&&v.writes===0&&v.acks===0;
 });
 check('OLD_REPORT_REMAINS_STALE_AFTER_TRANSITION_AND_RESTART',()=>{
  const s=boot(),r=s.audit();s.transition(advance(s,{phase:'ACK_OBSERVED'}));
  const t=reload(s);
  return err(()=>t.verify(r),'REPORT_REVISION_STALE')&&t.read().revision===21;
 });
 check('CONSUMED_REPORT_REPLAY_DENIED_AFTER_RESTART',()=>{
  const s=boot(),r=s.audit();s.verify(r);const t=reload(s);
  return err(()=>t.verify(r),'REPORT_REPLAYED');
 });
 check('STALE_REJECTION_CONSUMPTION_SURVIVES_ANOTHER_RESTART',()=>{
  const s=boot(),r=s.audit();s.transition(advance(s,{phase:'ACK_OBSERVED'}));
  const t=reload(s);if(!err(()=>t.verify(r),'REPORT_REVISION_STALE'))return false;
  const u=reload(t);return err(()=>u.verify(r),'REPORT_REPLAYED');
 });
 check('UNCONSUMED_REPORT_LEDGER_SURVIVES_RESTART',()=>{
  const s=boot(),r=s.audit(),t=reload(s);
  return t.evidenceLedger().length===1&&t.evidenceLedger()[0].consumed===false&&t.verify(r).fresh===true;
 });
 check('SAME_REVISION_STATE_TAMPER_AFTER_SERIALIZATION_DETECTED',()=>{
  const s=boot(),r=s.audit(),raw=JSON.parse(s.persist());raw.state.phase='ACK_PERSISTED';
  const t=mantulRestoreV53Store_(raw);
  return err(()=>t.verify(r),'REPORT_DIGEST_CONFLICT')&&t.read().revision===20;
 });
 check('REPORT_IDENTITY_TAMPER_DETECTED_AFTER_RESTART',()=>{
  const s=boot(),r=s.audit(),t=reload(s),bad={...r,eventId:'FOREIGN-EVENT'};
  return err(()=>t.verify(bad),'REPORT_LEDGER_MISMATCH');
 });
 check('REPORT_REVISION_TAMPER_DETECTED_AFTER_RESTART',()=>{
  const s=boot(),r=s.audit(),t=reload(s),bad={...r,revision:r.revision+1};
  return err(()=>t.verify(bad),'REPORT_LEDGER_MISMATCH');
 });
 check('REPORT_DIGEST_TAMPER_DETECTED_AFTER_RESTART',()=>{
  const s=boot(),r=s.audit(),t=reload(s),bad={...r,digest:'forged-digest'};
  return err(()=>t.verify(bad),'REPORT_LEDGER_MISMATCH');
 });
 check('FOREIGN_OPERATION_REPORT_CANNOT_BE_IMPORTED',()=>{
  const a=boot(),r=a.audit(),raw=JSON.parse(a.persist());
  raw.state.operationId='OTHER-OP';
  const b=mantulRestoreV53Store_(raw);
  return err(()=>b.verify(r),'REPORT_IDENTITY_STALE');
 });
 check('DUPLICATE_LEDGER_IDENTIFIERS_FAIL_CLOSED',()=>{
  const s=boot(),r=s.audit(),raw=JSON.parse(s.persist());
  raw.evidence.push({...raw.evidence[0]});
  return err(()=>mantulRestoreV53Store_(raw),'EVIDENCE_LEDGER_INVALID');
 });
 check('UNKNOWN_ENVELOPE_VERSION_FAILS_CLOSED',()=>{
  const s=boot(),raw=JSON.parse(s.persist());raw.schema='V99';
  return err(()=>mantulRestoreV53Store_(raw),'ENVELOPE_SCHEMA_INVALID');
 });
 check('INVALID_LEDGER_SHAPE_FAILS_CLOSED',()=>{
  const s=boot();s.audit();const raw=JSON.parse(s.persist());raw.evidence[0].consumed='false';
  return err(()=>mantulRestoreV53Store_(raw),'EVIDENCE_LEDGER_INVALID');
 });
 check('REVISION_TRANSITION_MUST_BE_EXACT_PLUS_ONE',()=>{
  const s=boot(),x=s.read();
  return err(()=>s.transition({...x,revision:22}),'TRANSITION_REVISION_INVALID')&&s.read().revision===20;
 });
 check('RESTARTED_READ_ONLY_REPORT_CANNOT_AUTHORIZE_ACTION',()=>{
  const s=boot(),r=s.audit(),t=reload(s),before=t.persist(),v=t.verify(r),after=t.persist();
  return v.readOnly===true&&v.writes===0&&v.acks===0&&
   JSON.parse(before).state.revision===JSON.parse(after).state.revision&&
   JSON.parse(after).state.phase==='WRITE_APPLIED';
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V53_SERIALIZED_EVIDENCE_RESTART_FENCING',
  jsonRoundTripRestart:true,persistedOneShotLedger:true,staleEvidenceRejected:true,
  evidenceIsActionAuthorization:false,realSinkAppendAttempted:false,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
  spreadsheetAccessed:false,scriptPropertiesAccessed:false,realLockAccessed:false,
  realSinkCreated:false,productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V53 serialized evidence restart fencing passed using JSON round-trip fake persistence only.':'V53 serialized evidence restart fencing failed.'};
}
