/**
 * MANTUL PRODUCTION RESTORE — CROSS-LAYER WRITER / VERIFIER / RECOVERY CONTRACT
 *
 * Test-only coordinator harness. It composes the existing pure writer session,
 * fake persistence/audit store, independent verifier and recovery inspector.
 * All workbook ranges are ordinary in-memory arrays. No Apps Script services,
 * spreadsheets, properties, locks, audit ledger, gate or production resources
 * are accessed.
 */

function mantulProdRestoreCrossLayerFail_(code) {
  throw new Error('MANTUL_PROD_RESTORE_CROSS_LAYER_' + code);
}

function mantulProdRestoreCrossLayerClone_(value) {
  return JSON.parse(JSON.stringify(value));
}

function mantulProdRestoreCrossLayerBuildFixture_() {
  const schema = mantulProdRestoreVerifyCanonicalSchema_();
  const operationId = 'CROSS-LAYER-OP-1';
  const sourceId = 'CROSS-LAYER-SOURCE';
  const backupId = 'CROSS-LAYER-BACKUP';
  const manifestFingerprint = 'a'.repeat(64);
  const currentnessBindingFingerprint = 'b'.repeat(64);
  const sourceRevision = 'CROSS-LAYER-REV-1';
  const gateGeneration = 'CROSS-LAYER-GEN-1';
  const sheets = [];
  const backupRows = {};
  const targetRows = {};

  schema.sheets.forEach((spec, index) => {
    const lastRow = index === 0 ? 2 : 3;
    const targetLastRow = 3;
    const targetSheetId = 110 + index;
    const backupSheetId = 210 + index;
    const headers = spec.headers.slice();
    const rows = [headers];
    for (let row = 2; row <= lastRow; row++) {
      rows.push(headers.map((h, col) => spec.kind + '-R' + row + '-C' + (col + 1)));
    }
    backupRows[spec.name] = mantulProdRestoreCrossLayerClone_(rows);
    while (backupRows[spec.name].length < targetLastRow) {
      backupRows[spec.name].push(Array(spec.columns).fill(''));
    }
    targetRows[spec.name] = Array.from({length:targetLastRow}, () =>
      Array(spec.columns).fill('STALE-TARGET'));
    sheets.push({
      name:spec.name,kind:spec.kind,targetSheetId:targetSheetId,
      backupSheetId:backupSheetId,lastRow:lastRow,columns:spec.columns,
      headers:headers,targetLastRow:targetLastRow,
      clearTailFromRow:targetLastRow > lastRow ? lastRow + 1 : null,
      writeStartRow:1,writeEndRow:lastRow,additionalGridCells:0
    });
  });

  const plan = {
    ok:true,readOnly:true,planOnly:true,
    productionMutationAllowed:false,gateTransitionAllowed:false,
    operationId:operationId,sourceId:sourceId,targetId:sourceId,backupId:backupId,
    manifestFingerprint:manifestFingerprint,
    currentnessBindingFingerprint:currentnessBindingFingerprint,
    sourceRevision:sourceRevision,gateGeneration:gateGeneration,
    totalDataRows:sheets.reduce((sum,s)=>sum+s.lastRow-1,0),
    sheets:sheets
  };
  const writerSession = mantulProdRestoreCreateWriteSession_(plan,'CROSS-LAYER-SESSION-1',1000);
  const workerLease = mantulProdRestoreAcquireWorkerLease_(
    writerSession,null,'CROSS-LAYER-WORKER-1','CROSS-LAYER-LEASE-1',1010);
  const coordinator = {
    operationId:operationId,phase:'WRITING',
    writerSession:writerSession,verifierSession:null,
    auditAmbiguous:false,persistenceAmbiguous:false,
    gateTransitionAllowed:false,productionMutationAllowed:false
  };
  const store = mantulRestoreFakeStore_();
  const fixture = {
    schema:schema,plan:plan,coordinator:coordinator,workerLease:workerLease,
    store:store,backupRows:backupRows,targetRows:targetRows,
    rangeIO:0,auditSequence:0,persistedRevision:0,
    activeBatchWasPersistedBeforeIO:true
  };
  return fixture;
}

function mantulProdRestoreCrossLayerPersist_(fixture, updatedAt) {
  const f=fixture, store=f.store, state=f.coordinator;
  const current=store.state.raw===null?null:
    mantulRestoreParseEnvelope_(store.state.raw,state.operationId,mantulRestoreFakeDigest_);
  const built=current
    ? mantulRestoreNextEnvelope_(current,{
        operationId:state.operationId,expectedRevision:current.revision,
        session:state,workerLease:f.workerLease,updatedAt:updatedAt
      },mantulRestoreFakeDigest_)
    : mantulRestoreBuildEnvelope_({
        operationId:state.operationId,revision:1,session:state,
        workerLease:f.workerLease,updatedAt:updatedAt
      },mantulRestoreFakeDigest_);
  const saved=store.saveVerified(built.serialized,state.operationId);
  f.persistedRevision=saved.revision;
  return saved;
}

function mantulProdRestoreCrossLayerAudit_(fixture, phase, batchKey) {
  const f=fixture;
  f.auditSequence++;
  const stableKey=[
    f.coordinator.operationId,String(phase),String(batchKey || 'NO_BATCH')
  ].join('|');
  const eventId='CL-' + String(phase).replace(/[^A-Za-z0-9_-]/g,'_') +
    '-' + mantulRestoreFakeDigest_(stableKey);
  return f.store.appendAudit({
    eventId:eventId,
    payload:{
      operationId:f.coordinator.operationId,phase:phase,
      batchKey:batchKey || null
    }
  });
}

function mantulProdRestoreCrossLayerMatrixEqual_(expected, actual) {
  if (!Array.isArray(expected)||!Array.isArray(actual)||expected.length!==actual.length) return false;
  for(let r=0;r<expected.length;r++) {
    if(!Array.isArray(expected[r])||!Array.isArray(actual[r])||
       expected[r].length!==actual[r].length) return false;
    for(let c=0;c<expected[r].length;c++) {
      if(!mantulProdRestoreVerifyCellEqual_(expected[r][c],actual[r][c])) return false;
    }
  }
  return true;
}

function mantulProdRestoreCrossLayerApplyWriterBatch_(fixture, batch) {
  const f=fixture, name=batch.sheetName;
  const source=f.backupRows[name], target=f.targetRows[name];
  if(!source||!target) mantulProdRestoreCrossLayerFail_('FAKE_RANGE_MISSING');
  if(batch.action==='WRITE_VALUES') {
    for(let row=batch.startRow;row<=batch.endRow;row++) {
      target[row-1]=mantulProdRestoreCrossLayerClone_(source[row-1]);
    }
  } else if(batch.action==='CLEAR_TAIL') {
    for(let row=batch.startRow;row<=batch.endRow;row++) {
      target[row-1]=Array(batch.columns).fill('');
    }
  } else {
    mantulProdRestoreCrossLayerFail_('WRITER_ACTION_UNKNOWN');
  }
  const expected=[];
  for(let row=batch.startRow;row<=batch.endRow;row++) {
    expected.push(batch.action==='CLEAR_TAIL'
      ? Array(batch.columns).fill('')
      : source[row-1]);
  }
  const actual=target.slice(batch.startRow-1,batch.endRow);
  if(!mantulProdRestoreCrossLayerMatrixEqual_(expected,actual)) {
    mantulProdRestoreCrossLayerFail_('WRITER_READBACK_MISMATCH');
  }
  return expected;
}

function mantulProdRestoreCrossLayerEvidence_(fixture) {
  const f=fixture, p=f.plan, schema=f.schema;
  return {
    operationId:p.operationId,sourceId:p.sourceId,targetId:p.targetId,
    backupId:p.backupId,manifestFingerprint:p.manifestFingerprint,
    currentnessBindingFingerprint:p.currentnessBindingFingerprint,
    sourceRevision:p.sourceRevision,gateGeneration:p.gateGeneration,
    schemaVersion:schema.version,
    persistenceAmbiguous:f.coordinator.persistenceAmbiguous===true,
    auditAmbiguous:f.coordinator.auditAmbiguous===true,
    leasePresent:f.workerLease!==null,
    sourceDrift:false,backupIdentityValid:true,gatePhase:'MAINTENANCE_READY'
  };
}

/**
 * The single coordinator decision deliberately combines writer completion,
 * unresolved batch/lease state, persistence/audit ambiguity and independent
 * verifier evidence. It never releases state or transitions the gate.
 */
function mantulProdRestoreCrossLayerCoordinateRecovery_(coordinator, evidence) {
  const c=coordinator||{}, blockers=[];
  if(!c.writerSession || c.writerSession.phase!=='COMPLETE') blockers.push('WRITER_NOT_COMPLETE');
  if(c.writerSession) {
    try { mantulProdRestoreValidateSession_(c.writerSession); }
    catch(err) { blockers.push('WRITER_SESSION_INVALID'); }
  }
  if(c.writerSession && c.writerSession.activeBatch!==null) blockers.push('WRITER_BATCH_UNRESOLVED');
  if(c.writerSession && c.operationId!==c.writerSession.operationId) {
    blockers.push('WRITER_OPERATION_BINDING_MISMATCH');
  }
  if(c.writerSession && c.verifierSession) {
    const w=c.writerSession, v=c.verifierSession;
    const scalarFields=['operationId','sourceId','targetId','backupId',
      'manifestFingerprint','currentnessBindingFingerprint','sourceRevision','gateGeneration'];
    const scalarMismatch=scalarFields.some(key=>w[key]!==v[key]);
    const sheetMismatch=!Array.isArray(w.sheets)||!Array.isArray(v.sheets)||
      w.sheets.length!==v.sheets.length||w.sheets.some(ws=>{
        const vs=v.sheets.find(x=>x&&x.name===ws.name);
        return !vs || vs.backupSheetId!==ws.backupSheetId ||
          vs.targetSheetId!==ws.targetSheetId ||
          vs.backupLastRow!==ws.lastRow || vs.targetLastRow!==ws.targetLastRow ||
          vs.columns!==ws.columns || JSON.stringify(vs.headers)!==JSON.stringify(ws.headers);
      });
    if(scalarMismatch||sheetMismatch) blockers.push('WRITER_VERIFIER_BINDING_MISMATCH');
  }
  if(c.persistenceAmbiguous===true) blockers.push('PERSISTENCE_OUTCOME_AMBIGUOUS');
  if(c.auditAmbiguous===true) blockers.push('AUDIT_OUTCOME_AMBIGUOUS');
  if(!c.verifierSession) blockers.push('VERIFY_SESSION_MISSING');
  let inspection=null;
  if(c.verifierSession) {
    inspection=mantulProdRestoreRecoveryInspect_(c.verifierSession,evidence||{});
    inspection.blockers.forEach(x=>{if(blockers.indexOf(x)<0)blockers.push(x);});
  }
  if(evidence && evidence.leasePresent===true && blockers.indexOf('WORKER_LEASE_PRESENT')<0) {
    blockers.push('WORKER_LEASE_PRESENT');
  }
  const ok=blockers.length===0 && !!inspection && inspection.ok===true;
  return {
    ok:ok,status:ok?'EVIDENCE_READY_FOR_OPERATOR_REVIEW':'RECOVERY_REQUIRED',
    blockers:blockers,verifierStatus:inspection?inspection.status:'NOT_STARTED',
    autoReleaseLease:false,autoClearSession:false,
    gateTransitionAllowed:false,productionMutationAllowed:false
  };
}

function mantulProdRestoreCrossLayerRunWriter_(fixture, options) {
  const f=fixture, opts=options||{};
  let now=1100;
  mantulProdRestoreCrossLayerPersist_(f,now++);
  let firstBatch=true;
  while(f.coordinator.writerSession.phase!=='COMPLETE') {
    const prepared=mantulProdRestorePrepareWriteBatch_(
      f.coordinator.writerSession,f.workerLease,2);
    f.coordinator.writerSession=prepared.session;
    if(firstBatch && opts.ambiguousPersistenceOnFirstBatch) {
      f.store.state.failAfterWrite=true;
    }
    try {
      mantulProdRestoreCrossLayerPersist_(f,now++);
    } catch(e) {
      f.coordinator.persistenceAmbiguous=true;
      const persisted=mantulRestoreParseEnvelope_(
        f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
      f.coordinator=persisted.session;
      f.workerLease=persisted.workerLease;
      f.coordinator.persistenceAmbiguous=true;
      return {ok:false,stoppedAt:'PERSIST_ACTIVE_BATCH',error:String(e.message||e)};
    }
    if(firstBatch && opts.ambiguousStartedAudit) f.store.state.failAuditAfterAppend=true;
    try {
      mantulProdRestoreCrossLayerAudit_(f,'STARTED',prepared.batch.batchKey);
    } catch(e) {
      f.coordinator.auditAmbiguous=true;
      mantulProdRestoreCrossLayerPersist_(f,now++);
      return {ok:false,stoppedAt:'STARTED_AUDIT',error:String(e.message||e)};
    }
    if(f.coordinator.writerSession.activeBatch.batchKey!==prepared.batch.batchKey) {
      mantulProdRestoreCrossLayerFail_('ACTIVE_BATCH_NOT_PERSISTED');
    }
    f.rangeIO++;
    const readback=mantulProdRestoreCrossLayerApplyWriterBatch_(f,prepared.batch);
    const s=f.coordinator.writerSession, b=prepared.batch;
    const receipt={
      writeConfirmed:true,readbackVerified:true,batchKey:b.batchKey,
      operationId:s.operationId,sessionId:s.sessionId,
      bindingFingerprint:[
        s.operationId,s.targetId,s.backupId,s.manifestFingerprint,
        s.currentnessBindingFingerprint,s.sourceRevision,s.gateGeneration
      ].join('|'),
      action:b.action,sheetName:b.sheetName,sheetId:b.sheetId,
      startRow:b.startRow,endRow:b.endRow,columns:b.columns
    };
    f.coordinator.writerSession=mantulProdRestoreConfirmWriteBatch_(
      s,f.workerLease,receipt,now++);
    mantulProdRestoreCrossLayerPersist_(f,now++);
    if(opts.ambiguousTerminalAudit && firstBatch) f.store.state.failAuditAfterAppend=true;
    try {
      mantulProdRestoreCrossLayerAudit_(f,'SUCCEEDED',b.batchKey);
    } catch(e) {
      f.coordinator.auditAmbiguous=true;
      mantulProdRestoreCrossLayerPersist_(f,now++);
      return {ok:false,stoppedAt:'TERMINAL_AUDIT',error:String(e.message||e)};
    }
    firstBatch=false;
  }
  if(f.coordinator.writerSession.phase==='COMPLETE') {
    if(f.coordinator.auditAmbiguous || f.coordinator.persistenceAmbiguous) {
      return {ok:false,stoppedAt:'WRITER_FINALIZE_BLOCKED'};
    }
    const released=mantulProdRestoreReleaseWorkerLease_(
      f.coordinator.writerSession,f.workerLease);
    f.workerLease=released.lease;
    f.coordinator.phase='WRITER_COMPLETE';
    mantulProdRestoreCrossLayerPersist_(f,now++);
    return {ok:true,stoppedAt:'WRITER_COMPLETE'};
  }
  return {ok:false,stoppedAt:'WRITER_INCOMPLETE'};
}

function mantulProdRestoreCrossLayerStartVerifier_(fixture, now) {
  const f=fixture, writer=f.coordinator.writerSession;
  if(writer.phase!=='COMPLETE' || writer.activeBatch!==null ||
     f.workerLease!==null || f.coordinator.auditAmbiguous ||
     f.coordinator.persistenceAmbiguous) {
    mantulProdRestoreCrossLayerFail_('WRITER_NOT_SAFE_FOR_VERIFY');
  }
  const binding={
    schemaVersion:f.schema.version,operationId:writer.operationId,
    sourceId:writer.sourceId,targetId:writer.targetId,backupId:writer.backupId,
    manifestFingerprint:writer.manifestFingerprint,
    currentnessBindingFingerprint:writer.currentnessBindingFingerprint,
    sourceRevision:writer.sourceRevision,gateGeneration:writer.gateGeneration,
    sheets:writer.sheets.map(s=>({
      name:s.name,backupSheetId:s.backupSheetId,targetSheetId:s.targetSheetId,
      backupLastRow:s.lastRow,targetLastRow:s.targetLastRow,
      columns:s.columns,headers:s.headers.slice()
    }))
  };
  f.coordinator.verifierSession=mantulProdRestoreVerifyCreateSession_(binding,now);
  f.coordinator.phase='VERIFYING';
  mantulProdRestoreCrossLayerPersist_(f,now+1);
}

function mantulProdRestoreCrossLayerRunVerifier_(fixture, options) {
  const f=fixture, opts=options||{};
  let now=3000, processed=0;
  mantulProdRestoreCrossLayerStartVerifier_(f,now++);
  if(opts.mismatchAfterWrite) {
    f.targetRows.P2_OUTLET_FACT[1][1]='INTENTIONAL-CELL-MISMATCH';
  }
  while(f.coordinator.verifierSession.phase==='VERIFYING') {
    const prepared=mantulProdRestoreVerifyPrepareBatch_(f.coordinator.verifierSession,2);
    f.coordinator.verifierSession=prepared.session;
    mantulProdRestoreCrossLayerPersist_(f,now++);
    if(opts.ambiguousVerifierStartedAudit && processed===0) f.store.state.failAuditAfterAppend=true;
    try {
      mantulProdRestoreCrossLayerAudit_(f,'VERIFY_STARTED',prepared.batch.batchKey);
    } catch(e) {
      f.coordinator.auditAmbiguous=true;
      mantulProdRestoreCrossLayerPersist_(f,now++);
      return {ok:false,stoppedAt:'VERIFY_STARTED_AUDIT',error:String(e.message||e)};
    }
    f.rangeIO++;
    const backup=f.backupRows[prepared.batch.sheetName]
      .slice(prepared.batch.startRow-1,prepared.batch.endRow);
    const target=f.targetRows[prepared.batch.sheetName]
      .slice(prepared.batch.startRow-1,prepared.batch.endRow);
    const result=mantulProdRestoreVerifyCompareBatch_(
      f.coordinator.verifierSession,prepared.batch,backup,target,now++);
    f.coordinator.verifierSession=result.session;
    f.coordinator.phase=result.ok?'VERIFYING':'RECOVERY_REQUIRED';
    mantulProdRestoreCrossLayerPersist_(f,now++);
    if(!result.ok) {
      try {
        mantulProdRestoreCrossLayerAudit_(f,'VERIFY_MISMATCH',prepared.batch.batchKey);
      } catch(e) {
        f.coordinator.auditAmbiguous=true;
        mantulProdRestoreCrossLayerPersist_(f,now++);
        return {ok:false,stoppedAt:'MISMATCH_AUDIT',error:String(e.message||e),
          mismatch:result.mismatch};
      }
      return {ok:false,stoppedAt:'VERIFY_MISMATCH',mismatch:result.mismatch};
    }
    if(opts.ambiguousVerifierTerminalAudit && processed===0) {
      f.store.state.failAuditAfterAppend=true;
    }
    try {
      mantulProdRestoreCrossLayerAudit_(f,'VERIFY_SUCCEEDED',prepared.batch.batchKey);
    } catch(e) {
      f.coordinator.auditAmbiguous=true;
      mantulProdRestoreCrossLayerPersist_(f,now++);
      return {ok:false,stoppedAt:'VERIFY_TERMINAL_AUDIT',error:String(e.message||e)};
    }
    processed++;
    if(opts.stopAfterOneVerifyBatch && processed===1) {
      f.coordinator.verifierSession=mantulProdRestoreVerifyMarkIncomplete_(
        f.coordinator.verifierSession,'TEST_INTERRUPTED');
      f.coordinator.phase='VERIFY_INCOMPLETE';
      mantulProdRestoreCrossLayerPersist_(f,now++);
      return {ok:false,stoppedAt:'VERIFY_INCOMPLETE'};
    }
  }
  if(f.coordinator.verifierSession.phase==='VERIFIED') {
    f.coordinator.phase='VERIFIED';
    mantulProdRestoreCrossLayerPersist_(f,now++);
    return {ok:true,stoppedAt:'VERIFIED'};
  }
  return {ok:false,stoppedAt:f.coordinator.verifierSession.phase};
}

/** Apps Script entrypoint: all scenarios below are in-memory fakes only. */
function testMantulProductionRestoreCrossLayerCoordinator() {
  let tests=0,failures=[];
  const check=(name,fn)=>{
    tests++;
    try { if(fn()!==true) failures.push(name); }
    catch(e) { failures.push(name+':'+String(e&&e.message||e)); }
  };
  const readyDecision=f=>{
    return mantulProdRestoreCrossLayerCoordinateRecovery_(
      f.coordinator,mantulProdRestoreCrossLayerEvidence_(f));
  };

  check('HAPPY_PATH_WRITER_VERIFIER_RECOVERY_READY',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const w=mantulProdRestoreCrossLayerRunWriter_(f);
    if(!w.ok || f.coordinator.writerSession.phase!=='COMPLETE' ||
       f.workerLease!==null || f.coordinator.writerSession.activeBatch!==null) return false;
    const v=mantulProdRestoreCrossLayerRunVerifier_(f);
    const d=readyDecision(f);
    return v.ok && f.coordinator.verifierSession.phase==='VERIFIED' &&
      d.ok && d.status==='EVIDENCE_READY_FOR_OPERATOR_REVIEW' &&
      d.blockers.length===0 && d.autoReleaseLease===false &&
      d.gateTransitionAllowed===false && d.productionMutationAllowed===false;
  });

  check('WRITER_BATCH_PERSISTED_BEFORE_RANGE_IO',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const prepared=mantulProdRestorePrepareWriteBatch_(f.coordinator.writerSession,f.workerLease,2);
    f.coordinator.writerSession=prepared.session;
    mantulProdRestoreCrossLayerPersist_(f,1200);
    const persisted=mantulRestoreParseEnvelope_(
      f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
    return persisted.session.writerSession.activeBatch.batchKey===prepared.batch.batchKey &&
      persisted.workerLease.token===f.workerLease.token && f.rangeIO===0;
  });

  check('VERIFIER_CURSOR_IS_INDEPENDENT_FROM_WRITER_RECEIPTS',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const w=mantulProdRestoreCrossLayerRunWriter_(f);
    if(!w.ok) return false;
    mantulProdRestoreCrossLayerStartVerifier_(f,2500);
    const v=f.coordinator.verifierSession;
    return v.sheets.every(s=>s.nextRow===1&&s.rowsCompared===0) &&
      v.totalCellsCompared===0 && v.activeBatch===null;
  });

  check('CELL_MISMATCH_RETURNS_TO_COORDINATOR_FAIL_CLOSED',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    if(!mantulProdRestoreCrossLayerRunWriter_(f).ok) return false;
    const v=mantulProdRestoreCrossLayerRunVerifier_(f,{mismatchAfterWrite:true});
    const d=readyDecision(f);
    return !v.ok && v.stoppedAt==='VERIFY_MISMATCH' &&
      f.coordinator.verifierSession.phase==='RECOVERY_REQUIRED' &&
      d.ok===false && d.blockers.indexOf('CELL_MISMATCH')>=0 &&
      d.gateTransitionAllowed===false && d.productionMutationAllowed===false;
  });

  check('INCOMPLETE_VERIFICATION_CANNOT_BECOME_READY',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    if(!mantulProdRestoreCrossLayerRunWriter_(f).ok) return false;
    const v=mantulProdRestoreCrossLayerRunVerifier_(f,{stopAfterOneVerifyBatch:true});
    const d=readyDecision(f);
    return !v.ok && v.stoppedAt==='VERIFY_INCOMPLETE' &&
      f.coordinator.verifierSession.status==='INCOMPLETE' &&
      d.ok===false && d.blockers.indexOf('VERIFY_NOT_COMPLETE')>=0;
  });

  check('AMBIGUOUS_STARTED_AUDIT_STOPS_BEFORE_WRITER_RANGE_IO',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const w=mantulProdRestoreCrossLayerRunWriter_(f,{ambiguousStartedAudit:true});
    const d=readyDecision(f);
    const persisted=mantulRestoreParseEnvelope_(
      f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
    return !w.ok && w.stoppedAt==='STARTED_AUDIT' && f.rangeIO===0 &&
      f.coordinator.writerSession.activeBatch!==null &&
      persisted.session.writerSession.activeBatch.batchKey===f.coordinator.writerSession.activeBatch.batchKey &&
      persisted.workerLease.token===f.workerLease.token &&
      d.ok===false && d.blockers.indexOf('AUDIT_OUTCOME_AMBIGUOUS')>=0 &&
      d.autoReleaseLease===false;
  });

  check('AMBIGUOUS_PROPERTY_WRITE_PRESERVES_ACTIVE_BATCH_AND_LEASE',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const w=mantulProdRestoreCrossLayerRunWriter_(f,{ambiguousPersistenceOnFirstBatch:true});
    const persisted=mantulRestoreParseEnvelope_(
      f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
    const d=readyDecision(f);
    return !w.ok && w.stoppedAt==='PERSIST_ACTIVE_BATCH' && f.rangeIO===0 &&
      persisted.session.writerSession.activeBatch!==null &&
      persisted.workerLease.token===f.workerLease.token &&
      f.coordinator.persistenceAmbiguous===true &&
      d.ok===false && d.blockers.indexOf('PERSISTENCE_OUTCOME_AMBIGUOUS')>=0;
  });

  check('AMBIGUOUS_TERMINAL_AUDIT_BLOCKS_FURTHER_WRITER_WORK',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const w=mantulProdRestoreCrossLayerRunWriter_(f,{ambiguousTerminalAudit:true});
    const persisted=mantulRestoreParseEnvelope_(
      f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
    const d=readyDecision(f);
    return !w.ok && w.stoppedAt==='TERMINAL_AUDIT' &&
      persisted.session.writerSession.activeBatch===null &&
      persisted.session.writerSession.sheets[0].writeNextRow===3 &&
      persisted.workerLease.token===f.workerLease.token &&
      f.coordinator.auditAmbiguous===true &&
      d.ok===false && d.blockers.indexOf('AUDIT_OUTCOME_AMBIGUOUS')>=0 &&
      f.workerLease.status==='ACTIVE' && f.rangeIO===1;
  });

  check('AMBIGUOUS_VERIFIER_STARTED_AUDIT_BLOCKS_COMPARE_IO',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    if(!mantulProdRestoreCrossLayerRunWriter_(f).ok) return false;
    const before=f.rangeIO;
    const v=mantulProdRestoreCrossLayerRunVerifier_(f,{ambiguousVerifierStartedAudit:true});
    const d=readyDecision(f);
    const persisted=mantulRestoreParseEnvelope_(
      f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
    return !v.ok && v.stoppedAt==='VERIFY_STARTED_AUDIT' &&
      f.rangeIO===before && persisted.session.verifierSession.activeBatch!==null &&
      d.ok===false && d.blockers.indexOf('AUDIT_OUTCOME_AMBIGUOUS')>=0;
  });

  check('AMBIGUOUS_VERIFIER_TERMINAL_AUDIT_BLOCKS_READY',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    if(!mantulProdRestoreCrossLayerRunWriter_(f).ok) return false;
    const v=mantulProdRestoreCrossLayerRunVerifier_(f,{ambiguousVerifierTerminalAudit:true});
    const d=readyDecision(f);
    const persisted=mantulRestoreParseEnvelope_(
      f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
    return !v.ok && v.stoppedAt==='VERIFY_TERMINAL_AUDIT' &&
      persisted.session.verifierSession.sheets[0].nextRow===3 &&
      persisted.session.auditAmbiguous===true &&
      d.ok===false && d.blockers.indexOf('AUDIT_OUTCOME_AMBIGUOUS')>=0;
  });

  check('VERIFIER_ACTIVE_BATCH_BLOCKS_RECOVERY_COORDINATOR',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    if(!mantulProdRestoreCrossLayerRunWriter_(f).ok) return false;
    mantulProdRestoreCrossLayerStartVerifier_(f,2600);
    const prepared=mantulProdRestoreVerifyPrepareBatch_(f.coordinator.verifierSession,2);
    f.coordinator.verifierSession=prepared.session;
    const evidence=mantulProdRestoreCrossLayerEvidence_(f);
    const d=readyDecision(f);
    return prepared.batch!==null && d.ok===false &&
      d.blockers.indexOf('UNRESOLVED_ACTIVE_BATCH')>=0;
  });

  check('EVIDENCE_BINDING_MISMATCH_BLOCKS_COORDINATOR',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    if(!mantulProdRestoreCrossLayerRunWriter_(f).ok ||
       !mantulProdRestoreCrossLayerRunVerifier_(f).ok) return false;
    const evidence=mantulProdRestoreCrossLayerEvidence_(f);
    evidence.backupId='WRONG-BACKUP';
    const d=mantulProdRestoreCrossLayerCoordinateRecovery_(f.coordinator,evidence);
    return !d.ok && d.blockers.indexOf('EVIDENCE_BINDING_MISMATCH')>=0;
  });

  check('FORGED_WRITER_COMPLETE_WITH_INCOMPLETE_CURSOR_BLOCKS_READY',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    if(!mantulProdRestoreCrossLayerRunWriter_(f).ok ||
       !mantulProdRestoreCrossLayerRunVerifier_(f).ok) return false;
    f.coordinator.writerSession.sheets[0].writeNextRow=1;
    f.coordinator.writerSession.sheets[0].rowsWritten=0;
    const d=readyDecision(f);
    return !d.ok && d.blockers.indexOf('WRITER_SESSION_INVALID')>=0;
  });

  check('WRITER_VERIFIER_SHEET_BINDING_MISMATCH_BLOCKS_READY',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    if(!mantulProdRestoreCrossLayerRunWriter_(f).ok ||
       !mantulProdRestoreCrossLayerRunVerifier_(f).ok) return false;
    f.coordinator.verifierSession.sheets[0].targetSheetId=999;
    const d=readyDecision(f);
    return !d.ok && d.blockers.indexOf('WRITER_VERIFIER_BINDING_MISMATCH')>=0;
  });

  check('AUDIT_EVENT_ID_IS_STABLE_FOR_REPLAY',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const first=mantulProdRestoreCrossLayerAudit_(f,'STARTED','BATCH-STABLE-1');
    f.auditSequence=900;
    const replay=mantulProdRestoreCrossLayerAudit_(f,'STARTED','BATCH-STABLE-1');
    return first.ok&&!first.duplicate&&replay.ok&&replay.duplicate&&
      f.store.state.auditRows.length===1;
  });

  check('AMBIGUOUS_AUDIT_REPLAY_RECONCILES_WITHOUT_AUTO_CLEAR',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const w=mantulProdRestoreCrossLayerRunWriter_(f,{ambiguousStartedAudit:true});
    const batchKey=f.coordinator.writerSession.activeBatch.batchKey;
    const replay=mantulProdRestoreCrossLayerAudit_(f,'STARTED',batchKey);
    return !w.ok&&w.stoppedAt==='STARTED_AUDIT'&&replay.ok&&replay.duplicate&&
      f.store.state.auditRows.length===1&&f.coordinator.auditAmbiguous===true&&
      f.rangeIO===0&&f.workerLease.status==='ACTIVE';
  });

  check('WRITER_CANNOT_START_VERIFY_WITH_UNRESOLVED_BATCH',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const prepared=mantulProdRestorePrepareWriteBatch_(f.coordinator.writerSession,f.workerLease,2);
    f.coordinator.writerSession=prepared.session;
    try { mantulProdRestoreCrossLayerStartVerifier_(f,2000); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_CROSS_LAYER_WRITER_NOT_SAFE_FOR_VERIFY'; }
  });

  check('COORDINATOR_NEVER_AUTO_RELEASES_OR_OPENS_GATE',()=>{
    const f=mantulProdRestoreCrossLayerBuildFixture_();
    const d=readyDecision(f);
    return d.ok===false && d.autoReleaseLease===false &&
      d.autoClearSession===false && d.gateTransitionAllowed===false &&
      d.productionMutationAllowed===false;
  });

  const report={
    ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    spreadsheetAccessed:false,scriptPropertiesAccessed:false,
    lockServiceAccessed:false,auditLedgerAccessed:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Cross-layer writer, persistence/audit, independent verifier and recovery coordinator contracts passed using in-memory fakes only; no Apps Script service or production resource was accessed.'
      : 'Cross-layer fake contract tests found failures; no Apps Script service or production resource was accessed.'
  };
  if(typeof Logger!=='undefined') Logger.log(
    'MANTUL PRODUCTION RESTORE CROSS-LAYER COORDINATOR TEST\n'+
    JSON.stringify(report,null,2));
  return report;
}
