/**
 * MANTUL RESTORE V41 — NATIVE CORE FAKE-ONLY COMPOSITION
 * Composes existing pure writer/verifier cores, Stage2 descriptor lifecycle,
 * V30 transitions, V34 envelope bridge, V40 native-shape owner mapping,
 * and the actual persistence envelope builder/parser.
 * All range data, receipts, and persistence commits are in-memory fakes.
 */
function mantulRestoreV41Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV41Input_(type,batchKey){
 return {eventType:type,actor:'restore.operator@example.invalid',
  occurredAt:1796680000000,payload:{batchKey:batchKey,phase:type,source:'V41_FAKE_COMPOSITION'}};
}
function mantulRestoreV41Receipt_(writer,batch,at){
 const binding=[writer.operationId,writer.targetId,writer.backupId,writer.manifestFingerprint,
  writer.currentnessBindingFingerprint,writer.sourceRevision,writer.gateGeneration].join('|');
 return {writeConfirmed:true,readbackVerified:true,batchKey:batch.batchKey,
  operationId:writer.operationId,sessionId:writer.sessionId,bindingFingerprint:binding,
  action:batch.action,sheetName:batch.sheetName,sheetId:batch.sheetId,
  startRow:batch.startRow,endRow:batch.endRow,columns:batch.columns,confirmedAt:at};
}
function mantulRestoreV41CommitSession_(store,loaded,session){
 const next=mantulRestoreV30Clone_(loaded.snapshot);
 next.session=mantulRestoreV41Clone_(session);
 next.revision=loaded.observedRevision+1;
 mantulRestoreV30Commit_(store,loaded,next);
 return mantulRestoreV30Load_(store);
}
function mantulRestoreV41Boot_(){
 const fixture=mantulProdRestoreCrossLayerBuildFixture_();
 const prepared=mantulProdRestorePrepareWriteBatch_(fixture.coordinator.writerSession,
  fixture.workerLease,1000);
 const session={operationId:fixture.coordinator.operationId,phase:'WRITING',
  writerSession:prepared.session,verifierSession:null,activeBatch:prepared.batch,
  pendingAuditDescriptor:null,nextAuditSequence:1};
 const initial=mantulRestoreV30Initial_(fixture.coordinator.operationId);
 initial.session=session;initial.workerLease=fixture.workerLease;
 const store=mantulRestoreV30Store_(initial);
 return {fixture:fixture,store:store,loaded:mantulRestoreV30Load_(store),
  writerBatch:prepared.batch};
}
function mantulRestoreV41PrepareAudit_(b){
 const session=b.loaded.snapshot.session;
 const p=mantulRestoreEventDescriptorPrepare_(session,
  mantulRestoreV41Input_('WRITER_BATCH_STARTED',b.writerBatch.batchKey));
 const descriptor=mantulRestoreEventDescriptorClone_(p.descriptor);
 descriptor.batchKey=b.writerBatch.batchKey;
 b.loaded.snapshot.session=p.session;
 const next=mantulRestoreV30Prepare_(b.loaded,descriptor);
 mantulRestoreV30Commit_(b.store,b.loaded,next);
 b.loaded=mantulRestoreV30Load_(b.store);
 b.descriptor=descriptor;
 return b;
}
function mantulRestoreV41Envelope_(loaded){
 return mantulRestoreV34BuildEnvelope_(loaded);
}
function mantulRestoreV41EnvelopeSize_(loaded){
 const snapshot=loaded.snapshot;
 const session=mantulRestoreV41Clone_(snapshot.session);
 session.coordinatorAuditState=mantulRestoreV41Clone_(snapshot.coordinatorAudit);
 const envelope={schemaVersion:MANTUL_RESTORE_PERSISTENCE_SCHEMA_V1_,
  kind:MANTUL_RESTORE_PERSISTENCE_KIND_V1_,operationId:snapshot.operationId,
  revision:snapshot.revision,session:session,
  workerLease:snapshot.workerLease===undefined?null:mantulRestoreV41Clone_(snapshot.workerLease),
  updatedAt:1796680000000};
 envelope.digest=mantulRestoreFakeDigest_(mantulRestoreCanonical_(mantulRestoreEnvelopePayload_(envelope)));
 return mantulRestoreCanonical_(envelope).length;
}
function mantulRestoreV41CompactEnvelope_(b){
 const snap=b.loaded.snapshot,session=snap.session,audit=snap.coordinatorAudit;
 const compact={operationId:snap.operationId,phase:session.phase,
  writerSession:{lastBatchReceipt:mantulRestoreV41Clone_(session.writerSession.lastBatchReceipt)},
  verifierSession:session.verifierSession?{phase:session.verifierSession.phase,
   verificationPassed:session.verifierSession.verificationPassed}:null,
  coordinatorAuditState:mantulRestoreV41Clone_(audit),
  pendingAuditDescriptor:mantulRestoreV41Clone_(session.pendingAuditDescriptor),
  nextAuditSequence:session.nextAuditSequence,auditAmbiguous:audit.auditAmbiguous};
 return mantulRestoreBuildEnvelope_({operationId:snap.operationId,revision:snap.revision,
  session:compact,workerLease:snap.workerLease,updatedAt:1796680000000},mantulRestoreFakeDigest_);
}
function mantulRestoreV41FinishAck_(b){
 let next=mantulRestoreV30MarkDispatch_(b.loaded);
 mantulRestoreV30Commit_(b.store,b.loaded,next);
 b.loaded=mantulRestoreV30Load_(b.store);
 next=mantulRestoreV30ObserveSinkAck_(b.loaded,b.descriptor);
 mantulRestoreV30Commit_(b.store,b.loaded,next);
 b.loaded=mantulRestoreV30Load_(b.store);
 next=mantulRestoreV30PersistAck_(b.loaded,b.descriptor);
 next.session=mantulRestoreEventDescriptorAcknowledge_(next.session,b.descriptor);
 mantulRestoreV30Commit_(b.store,b.loaded,next);
 b.loaded=mantulRestoreV30Load_(b.store);
 return b;
}
function mantulRestoreV41CompleteWriter_(b){
 let loaded=b.loaded,session=mantulRestoreV41Clone_(loaded.snapshot.session);
 let writer=session.writerSession,lease=loaded.snapshot.workerLease,at=4000;
 while(writer.phase!=='COMPLETE'){
  const p=mantulProdRestorePrepareWriteBatch_(writer,lease,1000);
  writer=p.session;
  if(p.complete)break;
  const receipt=mantulRestoreV41Receipt_(writer,p.batch,at++);
  writer=mantulProdRestoreConfirmWriteBatch_(writer,lease,receipt,at++);
 }
 session.writerSession=writer;session.activeBatch=null;session.phase='WRITER_COMPLETE';
 b.loaded=mantulRestoreV41CommitSession_(b.store,loaded,session);
 return b;
}
function mantulRestoreV41VerifyAll_(b){
 const loaded=b.loaded,session=mantulRestoreV41Clone_(loaded.snapshot.session);
 const writer=session.writerSession,fixture=b.fixture;
 const binding={schemaVersion:fixture.schema.version,operationId:writer.operationId,
  sourceId:writer.sourceId,targetId:writer.targetId,backupId:writer.backupId,
  manifestFingerprint:writer.manifestFingerprint,
  currentnessBindingFingerprint:writer.currentnessBindingFingerprint,
  sourceRevision:writer.sourceRevision,gateGeneration:writer.gateGeneration,
  sheets:writer.sheets.map(s=>({name:s.name,backupSheetId:s.backupSheetId,
   targetSheetId:s.targetSheetId,backupLastRow:s.lastRow,targetLastRow:s.targetLastRow,
   columns:s.columns,headers:s.headers.slice()}))};
 let verifier=mantulProdRestoreVerifyCreateSession_(binding,5000);
 // Fake successful writer effect: mirror in-memory backup rows to in-memory target rows.
 fixture.schema.sheets.forEach(s=>{
  fixture.targetRows[s.name]=mantulRestoreV41Clone_(fixture.backupRows[s.name]);
 });
 let at=5100;
 while(verifier.phase==='VERIFYING'){
  const p=mantulProdRestoreVerifyPrepareBatch_(verifier,2);
  const batch=p.batch;verifier=p.session;
  const backup=fixture.backupRows[batch.sheetName].slice(batch.startRow-1,batch.endRow);
  const target=fixture.targetRows[batch.sheetName].slice(batch.startRow-1,batch.endRow);
  const compared=mantulProdRestoreVerifyCompareBatch_(verifier,batch,backup,target,at++);
  verifier=compared.session;
  if(!compared.ok)throw new Error('V41_FAKE_VERIFY_MISMATCH');
 }
 session.verifierSession=verifier;session.phase=verifier.phase;
 b.loaded=mantulRestoreV41CommitSession_(b.store,b.loaded,session);
 b.verifier=verifier;
 return b;
}
function mantulRestoreV41BuildTerminalReceipt_(b){
 const loaded=b.loaded,s=mantulRestoreV41Clone_(loaded.snapshot.session);
 if(!s.verifierSession||s.verifierSession.phase!=='VERIFIED')
  throw new Error('V41_VERIFIER_NOT_TERMINAL');
 const material=JSON.stringify({operationId:s.operationId,verifySessionId:s.verifierSession.verifySessionId,
  totalCellsCompared:s.verifierSession.totalCellsCompared,phase:s.verifierSession.phase});
 const receipt={receiptVersion:1,operationId:s.operationId,
  verifySessionId:s.verifierSession.verifySessionId,receiptDigest:mantulRestoreFakeDigest_(material),
  verificationPassed:true,totalCellsCompared:s.verifierSession.totalCellsCompared};
 const audit=mantulRestoreV30Clone_(loaded.snapshot.coordinatorAudit);
 audit.pendingTerminalReceipt=receipt;
 const next=mantulRestoreV30Clone_(loaded.snapshot);
 next.session=s;next.coordinatorAudit=audit;next.revision=loaded.observedRevision+1;
 mantulRestoreV30Commit_(b.store,loaded,next);
 b.loaded=mantulRestoreV30Load_(b.store);b.terminalReceipt=receipt;
 return b;
}
function testMantulRestoreV41NativeCoreFakeComposition(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf(code)>=0;}};
 check('ACTUAL_NATIVE_WRITER_PREPARE_CREATES_BOUND_BATCH',()=>{
  const b=mantulRestoreV41Boot_(),w=b.loaded.snapshot.session.writerSession;
  return b.writerBatch&&w.activeBatch.batchKey===b.writerBatch.batchKey&&
   w.activeBatch.operationId===w.operationId&&w.lastBatchReceipt===null;
 });
 check('ACTUAL_STAGE2_DESCRIPTOR_AND_V30_PREPARE_PERSIST_PENDING_EVENT',()=>{
  const b=mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_());
  const a=b.loaded.snapshot.coordinatorAudit,s=b.loaded.snapshot.session;
  const rebuilt=mantulRestoreEventDescriptorRebuild_(s.pendingAuditDescriptor);
  return a.appendState==='PREPARED'&&a.pendingDescriptor.eventId===b.descriptor.eventId&&
   rebuilt.envelope.eventId===b.descriptor.eventId&&s.nextAuditSequence===1;
 });
 let nativeEnvelopeChars=0;
 check('FULL_NATIVE_WRITER_PLUS_AUDIT_STATE_IS_BLOCKED_BY_8K_ENVELOPE_CAP',()=>{
  const b=mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_());
  nativeEnvelopeChars=mantulRestoreV41EnvelopeSize_(b.loaded);
  return nativeEnvelopeChars>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_&&
   err(()=>mantulRestoreV41Envelope_(b.loaded),'ENVELOPE_TOO_LARGE');
 });
 check('PENDING_AUDIT_INTERLOCK_BLOCKS_ALL_PROTECTED_ACTIONS',()=>{
  const b=mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_());
  return ['RANGE_IO','COMPARE_IO','NEXT_BATCH','RELEASE_LEASE'].every(action=>
   err(()=>mantulRestoreV30Decision_(b.loaded,action),'PENDING_AUDIT_INTERLOCK'));
 });
 check('STAGE2_ACK_PERSISTENCE_CLEARS_PENDING_AND_ADVANCES_SEQUENCE',()=>{
  const b=mantulRestoreV41FinishAck_(mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_()));
  const s=b.loaded.snapshot.session,a=b.loaded.snapshot.coordinatorAudit;
  return a.pendingDescriptor===null&&a.appendState==='ACK_PERSISTED'&&
   a.lastAcknowledged.eventId===b.descriptor.eventId&&a.nextSequence===2&&
   s.pendingAuditDescriptor===null&&s.nextAuditSequence===2&&
   mantulRestoreV30Decision_(b.loaded,'RANGE_IO')===true;
 });
 check('ACTUAL_WRITER_CONFIRM_PRESERVES_NESTED_READBACK_RECEIPT',()=>{
  const b=mantulRestoreV41FinishAck_(mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_()));
  const session=mantulRestoreV41Clone_(b.loaded.snapshot.session);
  const w=session.writerSession,receipt=mantulRestoreV41Receipt_(w,b.writerBatch,6000);
  session.writerSession=mantulProdRestoreConfirmWriteBatch_(w,b.loaded.snapshot.workerLease,receipt,6001);
  session.activeBatch=null;
  b.loaded=mantulRestoreV41CommitSession_(b.store,b.loaded,session);
  const stored=b.loaded.snapshot.session;
  return stored.writerSession.lastBatchReceipt.batchKey===b.writerBatch.batchKey&&
   stored.writerSession.lastBatchReceipt.readbackVerified===true&&
   b.loaded.snapshot.coordinatorAudit.lastAcknowledged.eventId===b.descriptor.eventId&&
   stored.lastBatchReceipt===undefined;
 });
 check('ACTUAL_WRITER_CORE_CAN_COMPLETE_USING_ONLY_FAKE_RECEIPTS',()=>{
  const b=mantulRestoreV41CompleteWriter_(mantulRestoreV41FinishAck_(
   mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_())));
  return b.loaded.snapshot.session.writerSession.phase==='COMPLETE'&&
   b.loaded.snapshot.session.writerSession.activeBatch===null&&
   b.loaded.snapshot.session.writerSession.lastBatchReceipt.readbackVerified===true;
 });
 check('ACTUAL_VERIFIER_CORE_REACHES_VERIFIED_ON_FAKE_MIRRORED_ROWS',()=>{
  const b=mantulRestoreV41VerifyAll_(mantulRestoreV41CompleteWriter_(mantulRestoreV41FinishAck_(
   mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_()))));
  return b.loaded.snapshot.session.verifierSession.phase==='VERIFIED'&&
   b.loaded.snapshot.session.verifierSession.verificationPassed===true&&
   b.loaded.snapshot.session.verifierSession.totalCellsCompared>0;
 });
 check('TERMINAL_VERIFIER_RECEIPT_REMAINS_DISTINCT_FROM_WRITER_RECEIPT',()=>{
  const b=mantulRestoreV41BuildTerminalReceipt_(mantulRestoreV41VerifyAll_(
   mantulRestoreV41CompleteWriter_(mantulRestoreV41FinishAck_(
    mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_())))));
  const s=b.loaded.snapshot.session,a=b.loaded.snapshot.coordinatorAudit;
  return a.pendingTerminalReceipt.receiptDigest===b.terminalReceipt.receiptDigest&&
   s.writerSession.lastBatchReceipt.batchKey!==a.pendingTerminalReceipt.verifySessionId&&
   s.writerSession.lastBatchReceipt.readbackVerified===true;
 });
 check('V40_OWNER_NORMALIZATION_PRESERVES_BOTH_RECEIPTS_IN_COMPACT_ENVELOPE_FIXTURE',()=>{
  const b=mantulRestoreV41BuildTerminalReceipt_(mantulRestoreV41VerifyAll_(
   mantulRestoreV41CompleteWriter_(mantulRestoreV41FinishAck_(
    mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_())))));
  const saved=mantulRestoreV41CompactEnvelope_(b);
  const parsed=mantulRestoreParseEnvelope_(saved.serialized,b.loaded.operationId,mantulRestoreFakeDigest_);
  const normalized=mantulRestoreV40Normalize_(parsed.session);
  return normalized.coordinatorAuditState.pendingTerminalReceipt.receiptDigest===b.terminalReceipt.receiptDigest&&
   normalized.writerSession.lastBatchReceipt.readbackVerified===true&&
   normalized.auditAmbiguous===undefined&&normalized.pendingAuditDescriptor===undefined&&
   normalized.nextAuditSequence===undefined;
 });
 check('STALE_WORKER_REVISION_IS_REJECTED_BY_FAKE_ENVELOPE_CAS_ON_COMPACT_FIXTURE',()=>{
  const b=mantulRestoreV41FinishAck_(mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_()));
  const saved=mantulRestoreV41CompactEnvelope_(b);
  const raw=saved.serialized;
  const w1=mantulRestoreParseEnvelope_(raw,b.loaded.operationId,mantulRestoreFakeDigest_);
  const w2=mantulRestoreParseEnvelope_(raw,b.loaded.operationId,mantulRestoreFakeDigest_);
  const n1=mantulRestoreNextEnvelope_(w1,{operationId:w1.operationId,
   expectedRevision:w1.revision,session:w1.session,workerLease:w1.workerLease,updatedAt:1796680000001},mantulRestoreFakeDigest_);
  const n2=mantulRestoreNextEnvelope_(w2,{operationId:w2.operationId,
   expectedRevision:w2.revision,session:w2.session,workerLease:w2.workerLease,updatedAt:1796680000002},mantulRestoreFakeDigest_);
  let current=raw;
  const commit=(expected,serialized)=>{
   const parsed=mantulRestoreParseEnvelope_(current,b.loaded.operationId,mantulRestoreFakeDigest_);
   if(parsed.revision!==expected)throw new Error('V41_FAKE_REVISION_CONFLICT');
   current=serialized;
  };
  commit(w1.revision,n1.serialized);
  return err(()=>commit(w2.revision,n2.serialized),'V41_FAKE_REVISION_CONFLICT');
 });
 check('V40_REJECTS_TAMPERED_STAGE2_PROJECTION_AFTER_COMPACT_ENVELOPE_RELOAD',()=>{
  const b=mantulRestoreV41FinishAck_(mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_()));
  const saved=mantulRestoreV41CompactEnvelope_(b);
  const parsed=mantulRestoreParseEnvelope_(saved.serialized,b.loaded.operationId,mantulRestoreFakeDigest_);
  parsed.session.nextAuditSequence=88;
  return err(()=>mantulRestoreV40Normalize_(parsed.session),'SEQUENCE_PROJECTION_MISMATCH');
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  nativeEnvelopeChars:nativeEnvelopeChars,envelopeMaxChars:MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_,
  blockingFindings:nativeEnvelopeChars>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_?
   ['FULL_NATIVE_WRITER_PLUS_AUDIT_STATE_EXCEEDS_8K_ENVELOPE_CAP']:[],
  contractKind:'V41_NATIVE_CORE_FAKE_ONLY_COMPOSITION',
  actualWriterCoreInvoked:true,actualVerifierCoreInvoked:true,
  actualStage2PrepareRebuildAcknowledgeInvoked:true,
  actualV30CoordinatorTransitionsInvoked:true,
  actualV34EnvelopeBridgeInvoked:true,actualV40OwnerNormalizerInvoked:true,
  actualPersistenceEnvelopeBuilderParserInvoked:true,
  fakeRangeDataOnly:true,fakeReceiptsOnly:true,fakePersistenceStoreOnly:true,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V41 actual pure cores composed successfully against in-memory fakes; this is not operational runtime proof.':'V41 composition failed; do not integrate.'};
}
