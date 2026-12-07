/**
 * MANTUL RESTORE V23 — ACTUAL PURE CROSS-LAYER COORDINATOR COMPOSITION
 *
 * Test-only composition: invokes the existing cross-layer writer/verifier
 * coordinator functions while replacing only its legacy fake audit callback
 * with the V21 persisted Stage 2 descriptor + in-memory reconciliation sink.
 * No Apps Script service or production resource is invoked.
 */
function mantulRestoreV23Fail_(code){throw new Error('MANTUL_RESTORE_V23_'+code);}
function mantulRestoreV23EventType_(phase){
  const map={STARTED:'WRITER_BATCH_STARTED',SUCCEEDED:'WRITER_BATCH_SUCCEEDED',
    VERIFY_STARTED:'VERIFY_BATCH_STARTED',VERIFY_SUCCEEDED:'VERIFY_BATCH_SUCCEEDED',
    VERIFY_MISMATCH:'VERIFY_BATCH_MISMATCH'};
  if(!map[phase])mantulRestoreV23Fail_('PHASE_NOT_MAPPED');
  return map[phase];
}
function mantulRestoreV23InstallAuditBridge_(fixture){
  fixture.v23Sink=mantulAuditReconFakeSink_();
  fixture.v23Clock=4000;
  fixture.v23AuditEvents=[];
  fixture.v23OriginalAudit=mantulProdRestoreCrossLayerAudit_;
  mantulProdRestoreCrossLayerAudit_=function(fixtureArg,phase,batchKey){
    const f=fixtureArg;
    if(f!==fixture)mantulRestoreV23Fail_('FIXTURE_MISMATCH');
    const writer=f.coordinator.writerSession;
    const verifier=f.coordinator.verifierSession;
    const wb=writer&&writer.activeBatch&&writer.activeBatch.batchKey===batchKey?writer.activeBatch:
      writer&&writer.lastBatchReceipt&&writer.lastBatchReceipt.batchKey===batchKey?writer.lastBatchReceipt:null;
    const vb=verifier&&verifier.activeBatch&&verifier.activeBatch.batchKey===batchKey?verifier.activeBatch:null;
    const batch=wb||vb;
    if(!batch)mantulRestoreV23Fail_('ACTIVE_BATCH_NOT_FOUND');
    const eventType=mantulRestoreV23EventType_(phase);
    const payload={operationId:f.coordinator.operationId,phase:phase,batchKey:batchKey,
      batchKind:vb?'VERIFY':String(batch.action||'WRITE'),
      sheetName:batch.sheetName,startRow:batch.startRow,endRow:batch.endRow,
      columns:batch.columns};
    const prepared=mantulRestoreEventDescriptorPrepare_(f.coordinator,{
      eventType:eventType,actor:'restore-worker@example.invalid',
      occurredAt:f.v23Clock++,payload:payload
    });
    f.coordinator=prepared.session;
    // The pending descriptor is durably represented in fake persistence before
    // any audit dispatch. A failed save therefore prevents range/compare I/O.
    mantulProdRestoreCrossLayerPersist_(f,f.v23Clock++);
    const result=mantulAuditReconAppendOnce_(f.v23Sink,prepared.event,mantulAuditReconFakeDigest_);
    f.v23AuditEvents.push({eventType:eventType,eventId:prepared.descriptor.eventId,
      sequence:prepared.descriptor.sequence,status:result.status});
    if(result.acknowledged!==true ||
       (result.status!=='ACKNOWLEDGED'&&result.status!=='ALREADY_RECORDED_EXACT')){
      mantulRestoreV23Fail_('AUDIT_NOT_ACKNOWLEDGED_'+result.status);
    }
    f.coordinator=mantulRestoreEventDescriptorAcknowledge_(f.coordinator,prepared.descriptor);
    // Persist the ACK/next sequence before the coordinator can cross its I/O boundary.
    mantulProdRestoreCrossLayerPersist_(f,f.v23Clock++);
    return {ok:true,eventId:prepared.descriptor.eventId,sequence:prepared.descriptor.sequence};
  };
}
function mantulRestoreV23RestoreAuditBridge_(fixture){
  if(fixture&&fixture.v23OriginalAudit)mantulProdRestoreCrossLayerAudit_=fixture.v23OriginalAudit;
}
function testMantulRestoreV23ActualCoordinatorDescriptorComposition(){
  let tests=0;const failures=[];
  const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
  const fresh=()=>{const f=mantulProdRestoreCrossLayerBuildFixture_();
    f.coordinator.nextAuditSequence=1;f.coordinator.pendingAuditDescriptor=null;
    mantulRestoreV23InstallAuditBridge_(f);return f;};
  const writerWithLegacyAudit=()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const w=mantulProdRestoreCrossLayerRunWriter_(f);
    if(!w.ok)mantulRestoreV23Fail_('LEGACY_WRITER_FIXTURE_FAILED');
    f.coordinator.nextAuditSequence=1;f.coordinator.pendingAuditDescriptor=null;
    mantulRestoreV23InstallAuditBridge_(f);return f;
  };
  check('ACTUAL_WRITER_COORDINATOR_BINDS_TERMINAL_EVENT_TO_PERSISTED_RECEIPT',()=>{
    const f=fresh();
    try{
      const w=mantulProdRestoreCrossLayerRunWriter_(f);
      const seq=f.v23AuditEvents.map(x=>x.sequence);
      return w.ok&&f.coordinator.writerSession.phase==='COMPLETE'&&f.workerLease===null&&
        f.coordinator.pendingAuditDescriptor===null&&
        f.coordinator.nextAuditSequence===f.v23AuditEvents.length+1&&
        seq.every((x,i)=>x===i+1)&&
        f.v23AuditEvents.some(x=>x.eventType==='WRITER_BATCH_STARTED')&&
        f.v23AuditEvents.some(x=>x.eventType==='WRITER_BATCH_SUCCEEDED')&&
        f.v23Sink.state.rows.length===f.v23AuditEvents.length;
    }finally{mantulRestoreV23RestoreAuditBridge_(f);}
  });
  check('ACTUAL_WRITER_STARTED_AMBIGUITY_PERSISTS_DESCRIPTOR_AND_BLOCKS_RANGE_IO',()=>{
    const f=fresh();
    try{
      f.v23Sink.state.failAppendAfter=true;
      const w=mantulProdRestoreCrossLayerRunWriter_(f);
      const saved=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
      const d=saved.session.pendingAuditDescriptor;
      if(w.ok||w.stoppedAt!=='STARTED_AUDIT'||f.rangeIO!==0||!d||
         saved.session.writerSession.activeBatch===null||saved.workerLease===null)return false;
      const before=f.v23Sink.state.appendCalls;
      const replay=mantulRestoreEventDescriptorRebuild_(d);
      const recon=mantulAuditReconReadOnly_(f.v23Sink,replay,mantulAuditReconFakeDigest_);
      return recon.status==='ALREADY_RECORDED_EXACT'&&recon.acknowledged===true&&
        f.v23Sink.state.appendCalls===before&&f.coordinator.auditAmbiguous===true&&
        f.coordinator.pendingAuditDescriptor.eventId===d.eventId;
    }finally{mantulRestoreV23RestoreAuditBridge_(f);}
  });
  check('DEFINITE_NO_WRITE_REMAINS_PENDING_AND_DOES_NOT_ENTER_WRITER_IO',()=>{
    const f=fresh();
    try{
      f.v23Sink.state.failAppendBefore=true;
      const w=mantulProdRestoreCrossLayerRunWriter_(f);
      const persisted=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
      return !w.ok&&w.stoppedAt==='STARTED_AUDIT'&&f.rangeIO===0&&
        persisted.session.pendingAuditDescriptor!==null&&
        persisted.session.writerSession.activeBatch!==null&&
        persisted.workerLease.token===f.workerLease.token&&
        f.v23Sink.state.appendCalls===1&&f.v23Sink.state.rows.length===0;
    }finally{mantulRestoreV23RestoreAuditBridge_(f);}
  });
  check('VERIFIER_MISMATCH_TERMINAL_EVENT_LACKS_PERSISTED_BATCH_DESCRIPTOR',()=>{
    const f=writerWithLegacyAudit();
    try{
      const v=mantulProdRestoreCrossLayerRunVerifier_(f,{mismatchAfterWrite:true});
      const d=mantulProdRestoreCrossLayerCoordinateRecovery_(f.coordinator,mantulProdRestoreCrossLayerEvidence_(f));
      const mismatch=f.v23AuditEvents.filter(x=>x.eventType==='VERIFY_BATCH_MISMATCH');
      return !v.ok&&v.stoppedAt==='MISMATCH_AUDIT'&&
        f.coordinator.verifierSession.phase==='RECOVERY_REQUIRED'&&mismatch.length===0&&
        f.coordinator.auditAmbiguous===true&&f.coordinator.pendingAuditDescriptor===null&&
        d.ok===false&&d.blockers.indexOf('AUDIT_OUTCOME_AMBIGUOUS')>=0;
    }finally{mantulRestoreV23RestoreAuditBridge_(f);}
  });
  check('VERIFIER_STARTED_AMBIGUITY_BLOCKS_COMPARE_IO_AND_RESTART_REUSES_EVENT',()=>{
    const f=writerWithLegacyAudit();
    try{
      const before=f.rangeIO;f.v23Sink.state.failAppendAfter=true;
      const v=mantulProdRestoreCrossLayerRunVerifier_(f);
      const persisted=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
      const d=persisted.session.pendingAuditDescriptor;
      if(v.ok||v.stoppedAt!=='VERIFY_STARTED_AUDIT'||f.rangeIO!==before||!d||
        !persisted.session.verifierSession.activeBatch)return false;
      const event=mantulRestoreEventDescriptorRebuild_(d),calls=f.v23Sink.state.appendCalls;
      const recon=mantulAuditReconReadOnly_(f.v23Sink,event,mantulAuditReconFakeDigest_);
      return recon.status==='ALREADY_RECORDED_EXACT'&&
        f.v23Sink.state.appendCalls===calls&&event.envelope.eventId===d.eventId&&
        persisted.workerLease===null&&persisted.session.auditAmbiguous===true;
    }finally{mantulRestoreV23RestoreAuditBridge_(f);}
  });
  check('VERIFIER_TERMINAL_SUCCESS_EVENT_LACKS_PERSISTED_BATCH_DESCRIPTOR',()=>{
    const f=writerWithLegacyAudit();
    try{
      const v=mantulProdRestoreCrossLayerRunVerifier_(f);
      return !v.ok&&v.stoppedAt==='VERIFY_TERMINAL_AUDIT'&&
        f.coordinator.verifierSession.sheets[0].nextRow>1&&
        f.coordinator.auditAmbiguous===true&&
        !f.v23AuditEvents.some(x=>x.eventType==='VERIFY_BATCH_SUCCEEDED');
    }finally{mantulRestoreV23RestoreAuditBridge_(f);}
  });
  const report={ok:failures.length===0,testOnly:true,tests,failures,
    actualCrossLayerCoordinatorInvoked:true,descriptorBridgeFakeOnly:true,
    runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
    spreadsheetAccessed:false,rangeIOOnlyInMemory:true,productionAccessed:false,
    backupAccessed:false,gateAccessed:false,sinkIsInMemoryFake:true,
    deployment:false,phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
    message:failures.length===0
      ?'V23 composed the actual pure cross-layer writer/verifier coordinator with persisted Stage 2 descriptors and an in-memory fake sink.'
      :'V23 actual coordinator / descriptor composition exposed failures; no runtime services or production resources were accessed.'};
  return report;
}

function testMantulRestoreV23Diagnostics_(){
 const out={};
 const f=mantulProdRestoreCrossLayerBuildFixture_();
 f.coordinator.nextAuditSequence=1;f.coordinator.pendingAuditDescriptor=null;
 mantulRestoreV23InstallAuditBridge_(f);
 try{
  const w=mantulProdRestoreCrossLayerRunWriter_(f);
  out.writer={result:w,phase:f.coordinator.writerSession.phase,rangeIO:f.rangeIO,
   seq:f.coordinator.nextAuditSequence,pending:f.coordinator.pendingAuditDescriptor,
   audit:f.v23AuditEvents,rows:f.v23Sink.state.rows.length,lease:f.workerLease};
  if(w.ok){
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const d=mantulProdRestoreCrossLayerCoordinateRecovery_(f.coordinator,mantulProdRestoreCrossLayerEvidence_(f));
   out.verifier={result:v,phase:f.coordinator.verifierSession.phase,seq:f.coordinator.nextAuditSequence,
    pending:f.coordinator.pendingAuditDescriptor,events:f.v23AuditEvents,rows:f.v23Sink.state.rows.length,
    decision:d};
  }
 }catch(e){out.error=String(e&&e.stack||e);}
 finally{mantulRestoreV23RestoreAuditBridge_(f);}
 const m=mantulProdRestoreCrossLayerBuildFixture_();
 m.coordinator.nextAuditSequence=1;m.coordinator.pendingAuditDescriptor=null;
 mantulRestoreV23InstallAuditBridge_(m);
 try{
  const w=mantulProdRestoreCrossLayerRunWriter_(m);
  if(w.ok){
   const v=mantulProdRestoreCrossLayerRunVerifier_(m,{mismatchAfterWrite:true});
   out.mismatch={result:v,phase:m.coordinator.verifierSession.phase,seq:m.coordinator.nextAuditSequence,
    pending:m.coordinator.pendingAuditDescriptor,events:m.v23AuditEvents,
    decision:mantulProdRestoreCrossLayerCoordinateRecovery_(m.coordinator,mantulProdRestoreCrossLayerEvidence_(m))};
  }
 }catch(e){out.mismatchError=String(e&&e.stack||e);}
 finally{mantulRestoreV23RestoreAuditBridge_(m);}
 const q=mantulProdRestoreCrossLayerBuildFixture_();
 q.coordinator.nextAuditSequence=1;q.coordinator.pendingAuditDescriptor=null;
 mantulRestoreV23InstallAuditBridge_(q);
 try{
  const w=mantulProdRestoreCrossLayerRunWriter_(q);
  if(w.ok){q.v23Sink.state.failAppendAfter=true;
   const v=mantulProdRestoreCrossLayerRunVerifier_(q);
   const p=mantulRestoreParseEnvelope_(q.store.state.raw,q.coordinator.operationId,mantulRestoreFakeDigest_);
   out.verifyAmbiguous={result:v,rangeIO:q.rangeIO,phase:q.coordinator.phase,
    coordPhase:q.coordinator.verifierSession.phase,coordAuditAmbig:q.coordinator.auditAmbiguous,
    pending:p.session.pendingAuditDescriptor,seq:p.session.nextAuditSequence,
    workerLease:p.workerLease,events:q.v23AuditEvents,sink:q.v23Sink.state};
  }
 }catch(e){out.verifyAmbiguousError=String(e&&e.stack||e);}
 finally{mantulRestoreV23RestoreAuditBridge_(q);}
 return out;
}
