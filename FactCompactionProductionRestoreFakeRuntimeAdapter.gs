/**
 * MANTUL PRODUCTION RESTORE — ISOLATED FAKE RUNTIME ADAPTER
 *
 * Dependency-injected orchestration contract for tests only. This file has no
 * Apps Script service access and contains no production adapter/entrypoint.
 * All metadata reads/writes must occur inside deps.withMetadataLock().
 * All spreadsheet-shaped I/O must occur outside that lock.
 *
 * The fake adapter models persist-before-I/O, exact-range write/read-back,
 * idempotent replay after ambiguous outcomes, and cursor confirmation.
 */

function mantulProdRestoreFakeRuntimeFail_(code) {
  throw new Error('MANTUL_PROD_RESTORE_FAKE_RUNTIME_' + code);
}

function mantulProdRestoreFakeRuntimeClone_(value) {
  return value === null || value === undefined ? value : JSON.parse(JSON.stringify(value));
}

function mantulProdRestoreFakeRuntimeDepsValid_(deps) {
  const names = [
    'withMetadataLock','readSession','saveSession','readLease','saveLease',
    'readBackupRange','readTargetRange','writeTargetRange','clearTargetRange'
  ];
  if (!deps || names.some(name => typeof deps[name] !== 'function')) {
    mantulProdRestoreFakeRuntimeFail_('DEPENDENCY_CONTRACT_INVALID');
  }
}

function mantulProdRestoreFakeRuntimeAcquireLeaseWithDeps_(deps, workerId, token, acquiredAt) {
  mantulProdRestoreFakeRuntimeDepsValid_(deps);
  return deps.withMetadataLock(() => {
    const session = deps.readSession();
    const currentLease = deps.readLease();
    const lease = mantulProdRestoreAcquireWorkerLease_(
      session,currentLease,workerId,token,acquiredAt
    );
    deps.saveLease(lease);
    return {ok:true,lease:mantulProdRestoreFakeRuntimeClone_(lease)};
  });
}

function mantulProdRestoreFakeRuntimeReleaseLeaseWithDeps_(deps, lease) {
  mantulProdRestoreFakeRuntimeDepsValid_(deps);
  return deps.withMetadataLock(() => {
    const session = deps.readSession();
    const currentLease = deps.readLease();
    if (!currentLease || currentLease.token !== lease.token ||
        currentLease.workerId !== lease.workerId ||
        currentLease.sessionId !== lease.sessionId) {
      mantulProdRestoreFakeRuntimeFail_('LEASE_CHANGED');
    }
    const result = mantulProdRestoreReleaseWorkerLease_(session,currentLease);
    deps.saveLease(null);
    return result;
  });
}

function mantulProdRestoreFakeRuntimeMatrixEqual_(a,b) {
  return Array.isArray(a) && Array.isArray(b) &&
    JSON.stringify(a) === JSON.stringify(b);
}

function mantulProdRestoreFakeRuntimeValidateMatrix_(matrix, rows, columns) {
  if (!Array.isArray(matrix) || matrix.length !== rows ||
      matrix.some(row => !Array.isArray(row) || row.length !== columns)) {
    mantulProdRestoreFakeRuntimeFail_('RANGE_SHAPE_INVALID');
  }
  return matrix;
}

/**
 * Executes at most one batch. The active-batch session is persisted while the
 * metadata lock is held before any backup/target range I/O starts. Range I/O
 * and read-back happen without the metadata lock. Cursor confirmation is a
 * second short locked metadata transaction.
 *
 * A failed/ambiguous I/O leaves activeBatch persisted. Re-entry reuses the
 * same batch; if the target already matches the backup/blank expectation,
 * the adapter skips a duplicate write and verifies by read-back.
 */
function mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(deps, maxRows, now) {
  mantulProdRestoreFakeRuntimeDepsValid_(deps);
  const prepared = deps.withMetadataLock(() => {
    const session = deps.readSession();
    const lease = deps.readLease();
    const result = mantulProdRestorePrepareWriteBatch_(session,lease,maxRows);
    if (result.session.activeBatch !== session.activeBatch ||
        result.session.phase !== session.phase ||
        result.session.status !== session.status) {
      deps.saveSession(result.session);
    }
    return {
      complete:result.complete,
      batch:mantulProdRestoreFakeRuntimeClone_(result.batch),
      lease:mantulProdRestoreFakeRuntimeClone_(lease),
      sessionId:session.sessionId,
      operationId:session.operationId
    };
  });

  if (prepared.complete || !prepared.batch) {
    return {ok:true,complete:true,batch:null,replayed:false,sessionId:prepared.sessionId};
  }

  const batch = prepared.batch;
  const rowCount = batch.endRow - batch.startRow + 1;
  let expected;
  if (batch.action === 'WRITE_VALUES') {
    expected = deps.readBackupRange(mantulProdRestoreFakeRuntimeClone_(batch));
    mantulProdRestoreFakeRuntimeValidateMatrix_(expected,rowCount,batch.columns);
  } else if (batch.action === 'CLEAR_TAIL') {
    expected = Array.from({length:rowCount},() =>
      Array.from({length:batch.columns},()=>'')
    );
  } else {
    mantulProdRestoreFakeRuntimeFail_('ACTION_INVALID');
  }

  const current = deps.readTargetRange(mantulProdRestoreFakeRuntimeClone_(batch));
  mantulProdRestoreFakeRuntimeValidateMatrix_(current,rowCount,batch.columns);
  const alreadyMatches = mantulProdRestoreFakeRuntimeMatrixEqual_(current,expected);
  if (!alreadyMatches) {
    if (batch.action === 'WRITE_VALUES') {
      deps.writeTargetRange(mantulProdRestoreFakeRuntimeClone_(batch),
        mantulProdRestoreFakeRuntimeClone_(expected));
    } else {
      deps.clearTargetRange(mantulProdRestoreFakeRuntimeClone_(batch));
    }
  }

  const readback = deps.readTargetRange(mantulProdRestoreFakeRuntimeClone_(batch));
  mantulProdRestoreFakeRuntimeValidateMatrix_(readback,rowCount,batch.columns);
  if (!mantulProdRestoreFakeRuntimeMatrixEqual_(readback,expected)) {
    mantulProdRestoreFakeRuntimeFail_('READBACK_MISMATCH');
  }

  const receipt = {
    writeConfirmed:true,readbackVerified:true,
    batchKey:batch.batchKey,operationId:batch.operationId,
    sessionId:batch.sessionId,bindingFingerprint:batch.bindingFingerprint,
    action:batch.action,sheetName:batch.sheetName,sheetId:batch.sheetId,
    startRow:batch.startRow,endRow:batch.endRow,columns:batch.columns
  };
  const confirmedAt = Number(now);
  const committed = deps.withMetadataLock(() => {
    const latest = deps.readSession();
    const latestLease = deps.readLease();
    if (!latest.activeBatch || latest.activeBatch.batchKey !== batch.batchKey ||
        !latestLease || latestLease.token !== prepared.lease.token ||
        latestLease.workerId !== prepared.lease.workerId ||
        latestLease.sessionId !== prepared.lease.sessionId) {
      mantulProdRestoreFakeRuntimeFail_('SESSION_OR_LEASE_CHANGED_DURING_IO');
    }
    const next = mantulProdRestoreConfirmWriteBatch_(
      latest,latestLease,receipt,confirmedAt
    );
    deps.saveSession(next);
    return next;
  });

  return {
    ok:true,complete:committed.phase==='COMPLETE',
    batch:mantulProdRestoreFakeRuntimeClone_(batch),
    replayed:alreadyMatches,readbackVerified:true,
    session:mantulProdRestoreFakeRuntimeClone_(committed)
  };
}

/** Test-only in-memory fake dependencies. Never calls Apps Script services. */
function mantulProdRestoreFakeRuntimeBuildTestDeps_(session, lease, backupRows, targetRows) {
  const state = {
    session:mantulProdRestoreFakeRuntimeClone_(session),
    lease:mantulProdRestoreFakeRuntimeClone_(lease),
    backup:mantulProdRestoreFakeRuntimeClone_(backupRows),
    target:mantulProdRestoreFakeRuntimeClone_(targetRows),
    lockDepth:0,calls:[],failWriteAfterApply:false,failReadback:false,
    saveSessionCount:0,failSaveSessionOnCall:0,failClearAfterApply:false,mutateSessionAtReadback:false
  };
  const requireLock = name => {
    if (state.lockDepth !== 1) mantulProdRestoreFakeRuntimeFail_('METADATA_OUTSIDE_LOCK_'+name);
  };
  const requireUnlocked = name => {
    if (state.lockDepth !== 0) mantulProdRestoreFakeRuntimeFail_('RANGE_IO_INSIDE_LOCK_'+name);
  };
  const deps = {
    state:state,
    withMetadataLock:fn => {
      if (state.lockDepth !== 0) mantulProdRestoreFakeRuntimeFail_('NESTED_LOCK');
      state.lockDepth++;
      state.calls.push('LOCK_BEGIN');
      try { return fn(); }
      finally { state.lockDepth--;state.calls.push('LOCK_END'); }
    },
    readSession:() => {
      requireLock('READ_SESSION');state.calls.push('READ_SESSION');
      return mantulProdRestoreFakeRuntimeClone_(state.session);
    },
    saveSession:value => {
      requireLock('SAVE_SESSION');state.calls.push('SAVE_SESSION');state.saveSessionCount++;
      if (state.failSaveSessionOnCall===state.saveSessionCount) {
        state.failSaveSessionOnCall=0;
        mantulProdRestoreFakeRuntimeFail_('FAKE_SESSION_SAVE_FAILED');
      }
      state.session=mantulProdRestoreFakeRuntimeClone_(value);
    },
    readLease:() => {
      requireLock('READ_LEASE');state.calls.push('READ_LEASE');
      return mantulProdRestoreFakeRuntimeClone_(state.lease);
    },
    saveLease:value => {
      requireLock('SAVE_LEASE');state.calls.push('SAVE_LEASE');
      state.lease=mantulProdRestoreFakeRuntimeClone_(value);
    },
    readBackupRange:batch => {
      requireUnlocked('READ_BACKUP');state.calls.push('READ_BACKUP');
      const rows=state.backup[batch.sheetName];
      if (!Array.isArray(rows)) mantulProdRestoreFakeRuntimeFail_('FAKE_BACKUP_SHEET_MISSING');
      return mantulProdRestoreFakeRuntimeClone_(
        rows.slice(batch.startRow-1,batch.endRow)
      );
    },
    readTargetRange:batch => {
      requireUnlocked('READ_TARGET');state.calls.push('READ_TARGET');
      if (state.mutateSessionAtReadback) {
        state.mutateSessionAtReadback=false;
        state.session.updatedAt+=1;
      }
      if (state.failReadback && state.calls.filter(x=>x==='READ_TARGET').length>1) {
        return Array.from({length:batch.endRow-batch.startRow+1},()=>
          Array.from({length:batch.columns},()=>'READBACK_MISMATCH')
        );
      }
      const rows=state.target[batch.sheetName];
      if (!Array.isArray(rows)) mantulProdRestoreFakeRuntimeFail_('FAKE_TARGET_SHEET_MISSING');
      return mantulProdRestoreFakeRuntimeClone_(
        rows.slice(batch.startRow-1,batch.endRow)
      );
    },
    writeTargetRange:(batch,values) => {
      requireUnlocked('WRITE_TARGET');state.calls.push('WRITE_TARGET');
      const rows=state.target[batch.sheetName];
      values.forEach((row,i)=>{rows[batch.startRow-1+i]=row.slice();});
      if (state.failWriteAfterApply) {
        state.failWriteAfterApply=false;
        mantulProdRestoreFakeRuntimeFail_('FAKE_WRITE_OUTCOME_AMBIGUOUS');
      }
    },
    clearTargetRange:batch => {
      requireUnlocked('CLEAR_TARGET');state.calls.push('CLEAR_TARGET');
      const rows=state.target[batch.sheetName];
      for(let row=batch.startRow;row<=batch.endRow;row++) {
        rows[row-1]=Array.from({length:batch.columns},()=>'');
      }
      if (state.failClearAfterApply) {
        state.failClearAfterApply=false;
        mantulProdRestoreFakeRuntimeFail_('FAKE_CLEAR_OUTCOME_AMBIGUOUS');
      }
    }
  };
  return deps;
}

function testMantulProductionRestoreFakeRuntimeAdapter() {
  const failures=[],names=[];
  let tests=0;
  const check=(name,fn)=>{
    tests++;names.push(name);
    try {if(fn()!==true)failures.push(name);}
    catch(e){failures.push(name+':'+e.message);}
  };
  const fingerprint='a'.repeat(64),binding='b'.repeat(64);
  const plan={
    ok:true,readOnly:true,planOnly:true,productionMutationAllowed:false,
    gateTransitionAllowed:false,operationId:'OP-FAKE-1',sourceId:'SOURCE-FAKE',
    targetId:'SOURCE-FAKE',backupId:'BACKUP-FAKE',
    manifestFingerprint:fingerprint,sourceRevision:'REV-FAKE-1',
    currentnessBindingFingerprint:binding,gateGeneration:'GEN-FAKE-1',
    totalDataRows:4,
    sheets:[
      {name:'P2_OUTLET_FACT',kind:'P2',lastRow:3,columns:2,targetLastRow:4,
       targetSheetId:11,backupSheetId:21,headers:['H1','H2'],
       writeStartRow:1,writeEndRow:3,clearTailFromRow:4,additionalGridCells:0},
      {name:'P34_EVENT_FACT',kind:'P34',lastRow:3,columns:2,targetLastRow:3,
       targetSheetId:12,backupSheetId:22,headers:['H1','H2'],
       writeStartRow:1,writeEndRow:3,clearTailFromRow:null,additionalGridCells:0}
    ]
  };
  const make=()=>{
    const session=mantulProdRestoreCreateWriteSession_(plan,'SESSION-FAKE-1',100);
    const lease=mantulProdRestoreAcquireWorkerLease_(session,null,'WORKER-1','TOKEN-1',101);
    const backup={
      P2_OUTLET_FACT:[['H1','H2'],['P2-A',1],['P2-B',2]],
      P34_EVENT_FACT:[['H1','H2'],['P34-A',4],['P34-B',5]]
    };
    const target={
      P2_OUTLET_FACT:[['OLD','OLD'],['OLD','OLD'],['OLD','OLD'],['TAIL','TAIL']],
      P34_EVENT_FACT:[['OLD','OLD'],['OLD','OLD'],['OLD','OLD']]
    };
    return mantulProdRestoreFakeRuntimeBuildTestDeps_(session,lease,backup,target);
  };
  const run=deps=>mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(deps,1000,200);
  check('DEPENDENCY_CONTRACT_REJECTS_MISSING_METHOD',()=>{
    try{mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_({},1000,200);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_FAKE_RUNTIME_DEPENDENCY_CONTRACT_INVALID';}
  });
  check('LEASE_ACQUISITION_USES_METADATA_LOCK',()=>{
    const d=make();
    // Acquisition starts with no lease; make() normally seeds one for worker tests.
    d.state.lease=null;
    const got=mantulProdRestoreFakeRuntimeAcquireLeaseWithDeps_(d,'WORKER-2','TOKEN-2',102);
    return got.ok&&d.state.lease.token==='TOKEN-2'&&
      d.state.lease.workerId==='WORKER-2'&&d.state.lockDepth===0&&
      d.state.calls.indexOf('LOCK_BEGIN')===0&&
      d.state.calls.indexOf('SAVE_LEASE')>d.state.calls.indexOf('LOCK_BEGIN')&&
      d.state.calls.indexOf('LOCK_END')>d.state.calls.indexOf('SAVE_LEASE');
  });
  check('SECOND_WORKER_IS_REJECTED',()=>{
    const d=make();
    try{mantulProdRestoreFakeRuntimeAcquireLeaseWithDeps_(d,'WORKER-2','TOKEN-2',102);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WORKER_LEASE_ALREADY_ACTIVE';}
  });
  check('PERSISTED_LEASE_HAS_NO_TTL_FIELD',()=>{
    const d=make();
    return !('expiresAt' in d.state.lease)&&!('ttl' in d.state.lease);
  });
  check('SESSION_METADATA_IS_LOCKED',()=>{
    const d=make();run(d);
    const lockBegin=d.state.calls.indexOf('LOCK_BEGIN');
    const lockEnd=d.state.calls.indexOf('LOCK_END');
    return lockBegin>=0&&lockEnd>lockBegin&&d.state.lockDepth===0;
  });
  check('ACTIVE_BATCH_PERSISTED_BEFORE_BACKUP_READ',()=>{
    const d=make();run(d);
    return d.state.calls.indexOf('SAVE_SESSION')<d.state.calls.indexOf('READ_BACKUP');
  });
  check('RANGE_IO_OCCURS_OUTSIDE_METADATA_LOCK',()=>{
    const d=make();run(d);
    return d.state.calls.indexOf('READ_BACKUP')>d.state.calls.indexOf('LOCK_END')&&
      d.state.calls.lastIndexOf('READ_TARGET')>d.state.calls.indexOf('LOCK_END');
  });
  check('WRITE_BATCH_READBACK_CONFIRMS_AND_ADVANCES_CURSOR',()=>{
    const d=make();const out=run(d);
    return out.ok&&out.readbackVerified&&d.state.session.sheets[0].writeNextRow===4&&
      d.state.session.sheets[0].rowsWritten===3&&d.state.session.activeBatch===null;
  });
  check('WRITE_BATCH_USES_EXACT_BACKUP_RANGE',()=>{
    const d=make();const out=run(d);
    return out.batch.startRow===1&&out.batch.endRow===3&&
      JSON.stringify(d.state.target.P2_OUTLET_FACT.slice(0,3))===
      JSON.stringify(d.state.backup.P2_OUTLET_FACT.slice(0,3));
  });
  check('TAIL_CLEAR_OCCURS_ONLY_AFTER_WRITE_CURSOR_COMPLETE',()=>{
    const d=make();run(d);
    const out=mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(d,1000,201);
    return out.batch.action==='CLEAR_TAIL'&&d.state.session.sheets[0].writeNextRow===4;
  });
  check('TAIL_CLEAR_LIMITED_TO_SCHEMA_WIDTH',()=>{
    const d=make();run(d);
    mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(d,1000,201);
    return d.state.target.P2_OUTLET_FACT[3].length===2&&
      d.state.target.P2_OUTLET_FACT[3].every(x=>x==='');
  });
  check('SECOND_SHEET_STARTS_AFTER_FIRST_SHEET_COMPLETE',()=>{
    const d=make();run(d);
    mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(d,1000,201);
    const out=mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(d,1000,202);
    return out.batch.sheetName==='P34_EVENT_FACT'&&out.batch.action==='WRITE_VALUES';
  });
  check('AMBIGUOUS_WRITE_REPLAY_DOES_NOT_DUPLICATE_WRITE',()=>{
    const d=make();d.state.failWriteAfterApply=true;
    try{run(d);}catch(e){}
    const before=d.state.calls.filter(x=>x==='WRITE_TARGET').length;
    const out=mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(d,1000,201);
    const after=d.state.calls.filter(x=>x==='WRITE_TARGET').length;
    return out.ok&&out.replayed&&before===1&&after===1&&
      d.state.session.sheets[0].writeNextRow===4;
  });
  check('AMBIGUOUS_WRITE_LEAVES_ACTIVE_BATCH_PERSISTED',()=>{
    const d=make();d.state.failWriteAfterApply=true;
    try{run(d);}catch(e){}
    return d.state.session.activeBatch!==null&&
      d.state.session.activeBatch.action==='WRITE_VALUES'&&
      d.state.session.sheets[0].writeNextRow===1;
  });
  check('READBACK_MISMATCH_DOES_NOT_ADVANCE_CURSOR',()=>{
    const d=make();d.state.failReadback=true;
    try{run(d);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_FAKE_RUNTIME_READBACK_MISMATCH'&&
      d.state.session.activeBatch!==null&&d.state.session.sheets[0].writeNextRow===1;}
  });
  check('SESSION_SAVE_FAILURE_AFTER_IO_REMAINS_REPLAYABLE',()=>{
    const d=make();d.state.failSaveSessionOnCall=2;
    try{run(d);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_FAKE_RUNTIME_FAKE_SESSION_SAVE_FAILED'&&
      d.state.session.activeBatch!==null;}
  });
  check('REPLAY_AFTER_CONFIRM_SAVE_FAILURE_SKIPS_DUPLICATE_WRITE',()=>{
    const d=make();d.state.failSaveSessionOnCall=2;
    try{run(d);}catch(e){}
    const before=d.state.calls.filter(x=>x==='WRITE_TARGET').length;
    const out=mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(d,1000,201);
    return out.ok&&out.replayed&&
      d.state.calls.filter(x=>x==='WRITE_TARGET').length===before;
  });
  check('WORKER_LEASE_REQUIRED_FOR_BATCH',()=>{
    const d=make();d.state.lease=null;
    try{run(d);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WORKER_LEASE_INVALID';}
  });
  check('CHANGED_LEASE_BLOCKS_COMMIT',()=>{
    const d=make();
    const original=d.writeTargetRange;
    d.writeTargetRange=(batch,values)=>{
      original(batch,values);
      d.state.lease.token='REPLACED-TOKEN';
    };
    try{run(d);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_FAKE_RUNTIME_SESSION_OR_LEASE_CHANGED_DURING_IO'&&
      d.state.session.activeBatch!==null;}
  });
  check('RELEASE_BLOCKED_WHILE_BATCH_UNRESOLVED',()=>{
    const d=make();
    // Persist a prepared batch but deliberately do not perform range I/O/confirm it.
    d.withMetadataLock(()=>{
      const prepared=mantulProdRestorePrepareWriteBatch_(
        d.readSession(),d.readLease(),1000
      );
      d.saveSession(prepared.session);
    });
    return d.state.session.activeBatch!==null&&
      d.state.session.sheets[0].writeNextRow===1&&
      d.state.calls.indexOf('SAVE_SESSION')>=0&&
      (()=>{try{
        mantulProdRestoreFakeRuntimeReleaseLeaseWithDeps_(d,d.state.lease);
        return false;
      }catch(e){
        return e.message==='MANTUL_PROD_RESTORE_SESSION_UNRESOLVED_BATCH_BLOCKS_RELEASE'&&
          d.state.lease!==null;
      }})();
  });
  check('LEASE_RELEASE_ALLOWED_AFTER_CONFIRMED_BATCH',()=>{
    const d=make();run(d);
    const result=mantulProdRestoreFakeRuntimeReleaseLeaseWithDeps_(d,d.state.lease);
    return result.ok&&d.state.lease===null;
  });
  check('BATCH_SIZE_IS_BOUNDED_BY_CORE',()=>{
    const d=make();
    try{mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(d,1001,200);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_BATCH_SIZE_INVALID';}
  });
  check('COMPLETE_SESSION_PERFORMS_NO_RANGE_IO',()=>{
    const d=make();
    let s=d.state.session;
    s.sheets.forEach(x=>{x.writeNextRow=x.lastRow+1;x.rowsWritten=x.lastRow;
      x.clearTailNextRow=x.targetLastRow>x.lastRow?x.targetLastRow+1:null;
      x.clearTailRows=x.targetLastRow>x.lastRow?x.targetLastRow-x.lastRow:0;});
    s.phase='COMPLETE';s.status='COMPLETE';d.state.session=s;
    const before=d.state.calls.length;
    const out=run(d);
    return out.complete&&d.state.calls.slice(before).every(x=>
      !['READ_BACKUP','READ_TARGET','WRITE_TARGET','CLEAR_TARGET'].includes(x));
  });
  check('AMBIGUOUS_TAIL_CLEAR_REPLAY_DOES_NOT_DUPLICATE_CLEAR',()=>{
    const d=make();run(d);d.state.failClearAfterApply=true;
    try{mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(d,1000,201);}catch(e){}
    const before=d.state.calls.filter(x=>x==='CLEAR_TARGET').length;
    const out=mantulProdRestoreFakeRuntimeRunOneBatchWithDeps_(d,1000,202);
    const after=d.state.calls.filter(x=>x==='CLEAR_TARGET').length;
    return out.ok&&out.replayed&&before===1&&after===1&&
      d.state.target.P2_OUTLET_FACT[3].every(x=>x==='');
  });
  check('NO_GATE_OR_PRODUCTION_AUTHORIZATION_IS_CREATED',()=>{
    const d=make();run(d);
    return d.state.session.gateTransitionAllowed===false&&
      d.state.session.productionMutationAllowed===false&&
      !('restoreAuthorized' in d.state.session)&&
      !('gateAction' in d.state.session);
  });

  const report={
    ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    spreadsheetAccessed:false,scriptPropertiesAccessed:false,
    lockServiceAccessed:false,auditLedgerAccessed:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Isolated fake restore runtime adapter tests passed. Only in-memory dependencies were used; no Apps Script service, spreadsheet, Script Properties, lock service, audit ledger, gate, or production resource was accessed.'
      : 'Isolated fake restore runtime adapter tests failed. Only in-memory dependencies were used; no Apps Script service, spreadsheet, Script Properties, lock service, audit ledger, gate, or production resource was accessed.'
  };
  if(typeof Logger!=='undefined')Logger.log(
    'MANTUL PRODUCTION RESTORE FAKE RUNTIME ADAPTER TEST\n'+JSON.stringify(report,null,2)
  );
  return report;
}
