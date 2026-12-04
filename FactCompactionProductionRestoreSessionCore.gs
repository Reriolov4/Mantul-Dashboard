/**
 * MANTUL PRODUCTION RESTORE — PURE RESTORE SESSION / RESUMABLE WRITER ORCHESTRATOR
 *
 * Pure state transitions only. This module does not open spreadsheets, write
 * ranges, persist Script Properties, acquire Apps Script locks, write audit
 * rows, or transition the Maintenance Gate.
 *
 * A future runtime adapter must persist the returned session before performing
 * the described batch, write/read-back the exact range, then submit a receipt.
 * No TTL is defined for worker leases. An orphaned lease is a blocker.
 */

const MANTUL_PROD_RESTORE_SESSION_VERSION_ = 1;
const MANTUL_PROD_RESTORE_SESSION_KIND_ = 'MANTUL_PRODUCTION_RESTORE_SESSION';
const MANTUL_PROD_RESTORE_SESSION_SHEETS_ = [
  {name:'P2_OUTLET_FACT',kind:'P2'},
  {name:'P34_EVENT_FACT',kind:'P34'}
];
const MANTUL_PROD_RESTORE_MAX_BATCH_ROWS_ = 1000;

function mantulProdRestoreSessionFail_(code) {
  throw new Error('MANTUL_PROD_RESTORE_SESSION_' + code);
}

function mantulProdRestoreClone_(value) {
  return JSON.parse(JSON.stringify(value));
}

function mantulProdRestoreValidatePlanForSession_(plan) {
  if (!plan || plan.ok !== true || plan.readOnly !== true || plan.planOnly !== true ||
      plan.productionMutationAllowed !== false || plan.gateTransitionAllowed !== false ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(String(plan.operationId || '')) ||
      !String(plan.sourceId || '').trim() || plan.targetId !== plan.sourceId ||
      !String(plan.backupId || '').trim() || plan.backupId === plan.sourceId ||
      !/^[a-f0-9]{64}$/.test(String(plan.manifestFingerprint || '')) ||
      !String(plan.sourceRevision || '').trim() ||
      !/^[a-f0-9]{64}$/.test(String(plan.currentnessBindingFingerprint || '')) ||
      !String(plan.gateGeneration || '').trim() ||
      !Array.isArray(plan.sheets) || plan.sheets.length !== 2) {
    mantulProdRestoreSessionFail_('PLAN_INVALID');
  }

  const sheets = [];
  MANTUL_PROD_RESTORE_SESSION_SHEETS_.forEach(expected => {
    const matches = plan.sheets.filter(s => s && s.name === expected.name);
    if (matches.length !== 1) mantulProdRestoreSessionFail_('PLAN_SHEET_SET_INVALID');
    const s = matches[0];
    const lastRow = Number(s.lastRow), columns = Number(s.columns);
    const targetLastRow = Number(s.targetLastRow);
    const targetSheetId = Number(s.targetSheetId), backupSheetId = Number(s.backupSheetId);
    if (s.kind !== expected.kind ||
        !Number.isSafeInteger(lastRow) || lastRow < 2 ||
        !Number.isSafeInteger(columns) || columns < 1 ||
        !Number.isSafeInteger(targetLastRow) || targetLastRow < 0 ||
        !Number.isSafeInteger(targetSheetId) || targetSheetId < 1 ||
        !Number.isSafeInteger(backupSheetId) || backupSheetId < 1 ||
        !Array.isArray(s.headers) || s.headers.length !== columns ||
        s.writeStartRow !== 1 || s.writeEndRow !== lastRow ||
        s.additionalGridCells !== 0 ||
        (s.clearTailFromRow !== null &&
          (!Number.isSafeInteger(Number(s.clearTailFromRow)) ||
           Number(s.clearTailFromRow) !== lastRow + 1 ||
           targetLastRow < Number(s.clearTailFromRow)))) {
      mantulProdRestoreSessionFail_('PLAN_SHEET_INVALID_' + expected.name);
    }
    sheets.push({
      name:expected.name,kind:expected.kind,
      targetSheetId:targetSheetId,backupSheetId:backupSheetId,
      lastRow:lastRow,columns:columns,headers:s.headers.slice(),
      targetLastRow:targetLastRow,
      writeNextRow:1,rowsWritten:0,
      clearTailNextRow:s.clearTailFromRow === null ? null : Number(s.clearTailFromRow),
      clearTailRows:0
    });
  });
  if (Number(plan.totalDataRows) !== sheets.reduce((n,s)=>n+s.lastRow-1,0)) {
    mantulProdRestoreSessionFail_('PLAN_ROW_TOTAL_INVALID');
  }
  return sheets;
}

/**
 * Builds a versioned, unpersisted restore-session candidate from a validated
 * read-only plan. Persistence is deliberately the responsibility of a future
 * separately reviewed runtime adapter.
 */
function mantulProdRestoreCreateWriteSession_(plan, sessionId, createdAt) {
  const id = String(sessionId || '').trim();
  const at = Number(createdAt);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) ||
      !Number.isSafeInteger(at) || at <= 0) {
    mantulProdRestoreSessionFail_('SESSION_ID_OR_TIME_INVALID');
  }
  const sheets = mantulProdRestoreValidatePlanForSession_(plan);
  return {
    version:MANTUL_PROD_RESTORE_SESSION_VERSION_,
    kind:MANTUL_PROD_RESTORE_SESSION_KIND_,
    sessionId:id,status:'READY',phase:'READY_TO_WRITE',
    operationId:plan.operationId,sourceId:plan.sourceId,targetId:plan.targetId,
    backupId:plan.backupId,manifestFingerprint:plan.manifestFingerprint,
    currentnessBindingFingerprint:plan.currentnessBindingFingerprint,
    sourceRevision:plan.sourceRevision,gateGeneration:plan.gateGeneration,
    createdAt:at,updatedAt:at,
    sheets:sheets,activeBatch:null,lastBatchReceipt:null,
    gateTransitionAllowed:false,productionMutationAllowed:false
  };
}

function mantulProdRestoreValidateSession_(session) {
  if (!session || session.version !== MANTUL_PROD_RESTORE_SESSION_VERSION_ ||
      session.kind !== MANTUL_PROD_RESTORE_SESSION_KIND_ ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(String(session.sessionId || '')) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(String(session.operationId || '')) ||
      !String(session.sourceId || '').trim() || session.targetId !== session.sourceId ||
      !String(session.backupId || '').trim() || session.backupId === session.sourceId ||
      !/^[a-f0-9]{64}$/.test(String(session.manifestFingerprint || '')) ||
      !String(session.sourceRevision || '').trim() ||
      !/^[a-f0-9]{64}$/.test(String(session.currentnessBindingFingerprint || '')) ||
      !String(session.gateGeneration || '').trim() ||
      !['READY_TO_WRITE','WRITING','COMPLETE'].includes(session.phase) ||
      session.status !== (session.phase === 'COMPLETE' ? 'COMPLETE' :
        (session.phase === 'READY_TO_WRITE' ? 'READY' : 'ACTIVE')) ||
      !Array.isArray(session.sheets) || session.sheets.length !== 2 ||
      session.gateTransitionAllowed !== false || session.productionMutationAllowed !== false) {
    mantulProdRestoreSessionFail_('SESSION_INVALID');
  }
  const targetIds=session.sheets.map(s=>s&&s.targetSheetId);
  const backupIds=session.sheets.map(s=>s&&s.backupSheetId);
  if (new Set(targetIds).size!==2 || new Set(backupIds).size!==2) {
    mantulProdRestoreSessionFail_('SESSION_SHEET_IDS_NOT_UNIQUE');
  }
  MANTUL_PROD_RESTORE_SESSION_SHEETS_.forEach(expected => {
    const matches = session.sheets.filter(s=>s&&s.name===expected.name);
    if (matches.length !== 1) mantulProdRestoreSessionFail_('SESSION_SHEET_SET_INVALID');
    const s=matches[0];
    if (s.kind!==expected.kind || !Number.isSafeInteger(s.targetSheetId) || s.targetSheetId<1 ||
        !Number.isSafeInteger(s.backupSheetId) || s.backupSheetId<1 ||
        !Number.isSafeInteger(s.lastRow) || s.lastRow<2 ||
        !Number.isSafeInteger(s.columns) || s.columns<1 ||
        !Array.isArray(s.headers) || s.headers.length!==s.columns ||
        !Number.isSafeInteger(s.targetLastRow) || s.targetLastRow<0 ||
        !Number.isSafeInteger(s.writeNextRow) || s.writeNextRow<1 ||
        s.writeNextRow>s.lastRow+1 ||
        !Number.isSafeInteger(s.rowsWritten) || s.rowsWritten<0 ||
        s.rowsWritten!==s.writeNextRow-1 ||
        (s.clearTailNextRow!==null &&
          (!Number.isSafeInteger(s.clearTailNextRow) ||
           s.clearTailNextRow<s.lastRow+1 || s.clearTailNextRow>s.targetLastRow+1)) ||
        !Number.isSafeInteger(s.clearTailRows) || s.clearTailRows<0 ||
        (s.clearTailNextRow===null && s.clearTailRows!==0) ||
        (s.clearTailNextRow!==null &&
          s.clearTailRows!==s.clearTailNextRow-(s.lastRow+1))) {
      mantulProdRestoreSessionFail_('SESSION_SHEET_INVALID_'+expected.name);
    }
  });
  const allWritesAtStart=session.sheets.every(s=>s.writeNextRow===1&&s.rowsWritten===0&&
    s.clearTailRows===0&&
    s.clearTailNextRow===(s.targetLastRow>s.lastRow?s.lastRow+1:null));
  const allWorkComplete=session.sheets.every(s=>s.writeNextRow===s.lastRow+1&&
    (s.clearTailNextRow===null||s.clearTailNextRow===s.targetLastRow+1));
  if ((session.phase==='READY_TO_WRITE' && (!allWritesAtStart || session.activeBatch!==null)) ||
      (session.phase==='COMPLETE' && !allWorkComplete)) {
    mantulProdRestoreSessionFail_('SESSION_PHASE_CURSOR_MISMATCH');
  }
  if (session.activeBatch !== null) {
    const b=session.activeBatch;
    const matches=b&&session.sheets.filter(x=>x&&x.name===b.sheetName);
    const sheet=matches&&matches.length===1?matches[0]:null;
    const binding=[
      session.operationId,session.targetId,session.backupId,session.manifestFingerprint,
      session.currentnessBindingFingerprint,session.sourceRevision,session.gateGeneration
    ].join('|');
    const write=b&&b.action==='WRITE_VALUES';
    const clear=b&&b.action==='CLEAR_TAIL';
    if (!b || !sheet || b.sessionId!==session.sessionId ||
        b.operationId!==session.operationId ||
        b.manifestFingerprint!==session.manifestFingerprint ||
        b.bindingFingerprint!==binding || (!write&&!clear) ||
        !Number.isSafeInteger(b.startRow) || !Number.isSafeInteger(b.endRow) ||
        b.startRow<1 || b.endRow<b.startRow ||
        b.endRow-b.startRow+1>MANTUL_PROD_RESTORE_MAX_BATCH_ROWS_ ||
        b.sheetId!==sheet.targetSheetId || b.backupSheetId!==sheet.backupSheetId ||
        b.columns!==sheet.columns ||
        !Array.isArray(b.headers) || JSON.stringify(b.headers)!==JSON.stringify(sheet.headers) ||
        !Number.isSafeInteger(b.preparedAt) || b.preparedAt<session.createdAt ||
        (write && (b.startRow!==sheet.writeNextRow || b.endRow>sheet.lastRow)) ||
        (clear && (sheet.clearTailNextRow===null ||
          b.startRow!==sheet.clearTailNextRow || b.endRow>sheet.targetLastRow)) ||
        b.batchKey!==mantulProdRestoreBatchKey_(session,sheet,b.action,b.startRow,b.endRow)) {
      mantulProdRestoreSessionFail_('ACTIVE_BATCH_INVALID');
    }
  }
  return true;
}

function mantulProdRestoreValidateWorkerLease_(session, lease) {
  if (!lease || lease.version!==1 || lease.kind!=='MANTUL_PRODUCTION_RESTORE_WORKER_LEASE' ||
      lease.status!=='ACTIVE' || lease.operationId!==session.operationId ||
      lease.sessionId!==session.sessionId ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(String(lease.workerId||'')) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(String(lease.token||'')) ||
      !Number.isSafeInteger(lease.acquiredAt) || lease.acquiredAt<=0) {
    mantulProdRestoreSessionFail_('WORKER_LEASE_INVALID');
  }
  return true;
}

/** No TTL: an existing lease always blocks a second worker. */
function mantulProdRestoreAcquireWorkerLease_(session, currentLease, workerId, token, acquiredAt) {
  mantulProdRestoreValidateSession_(session);
  if (session.phase==='COMPLETE') mantulProdRestoreSessionFail_('SESSION_ALREADY_COMPLETE');
  if (currentLease !== null && currentLease !== undefined) {
    mantulProdRestoreSessionFail_('WORKER_LEASE_ALREADY_ACTIVE');
  }
  const worker=String(workerId||'').trim(), leaseToken=String(token||'').trim(), at=Number(acquiredAt);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(worker) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(leaseToken) ||
      !Number.isSafeInteger(at) || at<=0) {
    mantulProdRestoreSessionFail_('WORKER_LEASE_INPUT_INVALID');
  }
  return {
    version:1,kind:'MANTUL_PRODUCTION_RESTORE_WORKER_LEASE',
    status:'ACTIVE',operationId:session.operationId,sessionId:session.sessionId,
    workerId:worker,token:leaseToken,acquiredAt:at
  };
}

function mantulProdRestoreBatchKey_(session, sheet, action, startRow, endRow) {
  return [
    session.sessionId,session.operationId,session.targetId,session.backupId,
    session.manifestFingerprint,session.currentnessBindingFingerprint,
    session.sourceRevision,session.gateGeneration,sheet.name,
    action,String(startRow),String(endRow)
  ].join('|');
}

/**
 * Prepares one deterministic batch descriptor. The caller MUST persist the
 * returned session (including activeBatch) before touching a spreadsheet.
 * If a prior write outcome was ambiguous, the same activeBatch is returned
 * unchanged for read-back/replay; it is never silently advanced.
 */
function mantulProdRestorePrepareWriteBatch_(session, lease, maxRows) {
  mantulProdRestoreValidateSession_(session);
  mantulProdRestoreValidateWorkerLease_(session,lease);
  const batchSize=Number(maxRows);
  if (!Number.isSafeInteger(batchSize) || batchSize<1 ||
      batchSize>MANTUL_PROD_RESTORE_MAX_BATCH_ROWS_) {
    mantulProdRestoreSessionFail_('BATCH_SIZE_INVALID');
  }
  if (session.phase==='COMPLETE') {
    return {ok:true,complete:true,session:mantulProdRestoreClone_(session),batch:null,replay:false};
  }
  if (session.activeBatch) {
    const existing=mantulProdRestoreClone_(session.activeBatch);
    return {ok:true,complete:false,session:mantulProdRestoreClone_(session),
      batch:existing,replay:true};
  }

  const next=mantulProdRestoreClone_(session);
  let selected=null;
  for (let i=0;i<next.sheets.length&&!selected;i++) {
    const s=next.sheets[i];
    if (s.writeNextRow<=s.lastRow) {
      const start=s.writeNextRow,end=Math.min(s.lastRow,start+batchSize-1);
      selected={action:'WRITE_VALUES',sheetName:s.name,sheetId:s.targetSheetId,
        backupSheetId:s.backupSheetId,startRow:start,endRow:end,
        columns:s.columns,headers:s.headers.slice()};
    } else if (s.clearTailNextRow!==null && s.clearTailNextRow<=s.targetLastRow) {
      const start=s.clearTailNextRow,end=Math.min(s.targetLastRow,start+batchSize-1);
      selected={action:'CLEAR_TAIL',sheetName:s.name,sheetId:s.targetSheetId,
        backupSheetId:s.backupSheetId,startRow:start,endRow:end,
        columns:s.columns,headers:s.headers.slice()};
    }
  }
  if (!selected) {
    next.phase='COMPLETE';next.status='COMPLETE';
    next.updatedAt=Math.max(Number(next.updatedAt)||0,Number(next.createdAt)||1);
    return {ok:true,complete:true,session:next,batch:null,replay:false};
  }
  selected.batchKey=mantulProdRestoreBatchKey_(next,
    next.sheets.filter(s=>s.name===selected.sheetName)[0],
    selected.action,selected.startRow,selected.endRow);
  selected.operationId=next.operationId;
  selected.sessionId=next.sessionId;
  selected.manifestFingerprint=next.manifestFingerprint;
  selected.bindingFingerprint=[
    next.operationId,next.targetId,next.backupId,next.manifestFingerprint,
    next.currentnessBindingFingerprint,next.sourceRevision,next.gateGeneration
  ].join('|');
  selected.preparedAt=Number(next.updatedAt)||Number(next.createdAt);
  next.phase='WRITING';next.status='ACTIVE';
  next.activeBatch=mantulProdRestoreClone_(selected);
  return {ok:true,complete:false,session:next,batch:selected,replay:false};
}

/**
 * Advances a cursor only after the runtime adapter has verified the exact
 * written/cleared range by read-back and supplies a matching receipt.
 */
function mantulProdRestoreConfirmWriteBatch_(session, lease, receipt, confirmedAt) {
  mantulProdRestoreValidateSession_(session);
  mantulProdRestoreValidateWorkerLease_(session,lease);
  const b=session.activeBatch;
  if (!b) mantulProdRestoreSessionFail_('NO_ACTIVE_BATCH');
  const r=receipt||{};
  const expectedBinding=[
    session.operationId,session.targetId,session.backupId,session.manifestFingerprint,
    session.currentnessBindingFingerprint,session.sourceRevision,session.gateGeneration
  ].join('|');
  if (r.writeConfirmed!==true || r.readbackVerified!==true ||
      r.batchKey!==b.batchKey || r.operationId!==session.operationId ||
      r.sessionId!==session.sessionId || r.bindingFingerprint!==expectedBinding ||
      r.action!==b.action || r.sheetName!==b.sheetName || Number(r.sheetId)!==b.sheetId ||
      Number(r.startRow)!==b.startRow || Number(r.endRow)!==b.endRow ||
      Number(r.columns)!==b.columns) {
    mantulProdRestoreSessionFail_('WRITE_RECEIPT_INVALID');
  }
  const at=Number(confirmedAt);
  if (!Number.isSafeInteger(at)||at<=0||at<Number(session.updatedAt)) mantulProdRestoreSessionFail_('CONFIRM_TIME_INVALID');
  const next=mantulProdRestoreClone_(session);
  const s=next.sheets.filter(x=>x.name===b.sheetName)[0];
  const count=b.endRow-b.startRow+1;
  if (b.action==='WRITE_VALUES') {
    if (s.writeNextRow!==b.startRow || b.endRow>s.lastRow) {
      mantulProdRestoreSessionFail_('WRITE_CURSOR_MISMATCH');
    }
    s.writeNextRow=b.endRow+1;s.rowsWritten+=count;
  } else {
    if (s.writeNextRow!==s.lastRow+1 || s.clearTailNextRow!==b.startRow ||
        b.endRow>s.targetLastRow) {
      mantulProdRestoreSessionFail_('CLEAR_CURSOR_MISMATCH');
    }
    s.clearTailNextRow=b.endRow+1;s.clearTailRows+=count;
  }
  next.lastBatchReceipt={
    batchKey:b.batchKey,action:b.action,sheetName:b.sheetName,sheetId:b.sheetId,
    startRow:b.startRow,endRow:b.endRow,columns:b.columns,
    readbackVerified:true,confirmedAt:at
  };
  next.activeBatch=null;next.updatedAt=at;
  const done=next.sheets.every(x=>
    x.writeNextRow===x.lastRow+1 &&
    (x.clearTailNextRow===null || x.clearTailNextRow===x.targetLastRow+1));
  if (done) { next.phase='COMPLETE';next.status='COMPLETE'; }
  return next;
}

/** Lease release is refused while a batch is unresolved. */
function mantulProdRestoreReleaseWorkerLease_(session, lease) {
  mantulProdRestoreValidateSession_(session);
  mantulProdRestoreValidateWorkerLease_(session,lease);
  if (session.activeBatch!==null) mantulProdRestoreSessionFail_('UNRESOLVED_BATCH_BLOCKS_RELEASE');
  return {ok:true,lease:null,sessionId:session.sessionId,operationId:session.operationId};
}


/** Fake-only tests: no Apps Script services, spreadsheets, locks, properties or audit. */
function testMantulProductionRestoreSessionOrchestrator() {
  let tests=0,failures=[];
  const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}
    catch(e){failures.push(name+':'+String(e&&e.message||e));}};
  const plan={
    ok:true,readOnly:true,planOnly:true,productionMutationAllowed:false,gateTransitionAllowed:false,
    operationId:'OP-SESSION-1',sourceId:'SOURCE-1',targetId:'SOURCE-1',backupId:'BACKUP-1',
    manifestFingerprint:'a'.repeat(64),currentnessBindingFingerprint:'b'.repeat(64),
    sourceRevision:'REV-7',gateGeneration:'GEN-1',
    totalDataRows:5,
    sheets:[
      {name:'P2_OUTLET_FACT',kind:'P2',targetSheetId:11,backupSheetId:21,lastRow:3,
       columns:2,headers:['H1','H2'],targetLastRow:5,clearTailFromRow:4,
       writeStartRow:1,writeEndRow:3,additionalGridCells:0},
      {name:'P34_EVENT_FACT',kind:'P34',targetSheetId:12,backupSheetId:22,lastRow:4,
       columns:3,headers:['H1','H2','H3'],targetLastRow:4,clearTailFromRow:null,
       writeStartRow:1,writeEndRow:4,additionalGridCells:0}
    ]
  };
  const make=()=>mantulProdRestoreCreateWriteSession_(mantulProdRestoreClone_(plan),'SESSION-1',1000);
  const leaseFor=(s)=>mantulProdRestoreAcquireWorkerLease_(s,null,'WORKER-1','TOKEN-1',1100);
  const receiptFor=(s,b)=>({
    writeConfirmed:true,readbackVerified:true,batchKey:b.batchKey,
    operationId:s.operationId,sessionId:s.sessionId,
    bindingFingerprint:[s.operationId,s.targetId,s.backupId,s.manifestFingerprint,
      s.currentnessBindingFingerprint,s.sourceRevision,s.gateGeneration].join('|'),
    action:b.action,sheetName:b.sheetName,sheetId:b.sheetId,
    startRow:b.startRow,endRow:b.endRow,columns:b.columns
  });

  check('VALID_SESSION_CREATED_WITH_SEPARATE_BINDING',()=>{
    const s=make();
    return s.phase==='READY_TO_WRITE'&&s.status==='READY'&&s.sheets.length===2&&
      s.sheets[0].writeNextRow===1&&s.sheets[0].clearTailNextRow===4&&
      s.activeBatch===null&&s.productionMutationAllowed===false&&s.gateTransitionAllowed===false;
  });
  check('PLAN_WITHOUT_READ_ONLY_MARKER_REJECTED',()=>{
    const p=mantulProdRestoreClone_(plan);p.readOnly=false;
    try{mantulProdRestoreCreateWriteSession_(p,'SESSION-1',1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_PLAN_INVALID';}
  });
  check('PLAN_WITH_MUTATION_FLAG_REJECTED',()=>{
    const p=mantulProdRestoreClone_(plan);p.productionMutationAllowed=true;
    try{mantulProdRestoreCreateWriteSession_(p,'SESSION-1',1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_PLAN_INVALID';}
  });
  check('PLAN_DUPLICATE_SHEET_REJECTED',()=>{
    const p=mantulProdRestoreClone_(plan);p.sheets[1].name='P2_OUTLET_FACT';
    try{mantulProdRestoreCreateWriteSession_(p,'SESSION-1',1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_PLAN_SHEET_SET_INVALID';}
  });
  check('PLAN_BAD_TARGET_SHEET_ID_REJECTED',()=>{
    const p=mantulProdRestoreClone_(plan);p.sheets[0].targetSheetId=0;
    try{mantulProdRestoreCreateWriteSession_(p,'SESSION-1',1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_PLAN_SHEET_INVALID_P2_OUTLET_FACT';}
  });
  check('PLAN_CURRENTNESS_BINDING_REQUIRED',()=>{
    const p=mantulProdRestoreClone_(plan);delete p.currentnessBindingFingerprint;
    try{mantulProdRestoreCreateWriteSession_(p,'SESSION-1',1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_PLAN_INVALID';}
  });
  check('PLAN_ROW_TOTAL_MISMATCH_REJECTED',()=>{
    const p=mantulProdRestoreClone_(plan);p.totalDataRows=99;
    try{mantulProdRestoreCreateWriteSession_(p,'SESSION-1',1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_PLAN_ROW_TOTAL_INVALID';}
  });
  check('SESSION_ID_INVALID_REJECTED',()=>{
    try{mantulProdRestoreCreateWriteSession_(plan,'bad id',1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_SESSION_ID_OR_TIME_INVALID';}
  });
  check('WORKER_LEASE_ACQUIRED',()=>{
    const s=make(),l=leaseFor(s);
    return l.status==='ACTIVE'&&l.operationId===s.operationId&&l.sessionId===s.sessionId;
  });
  check('SECOND_WORKER_BLOCKED_WITHOUT_TTL',()=>{
    const s=make(),l=leaseFor(s);
    try{mantulProdRestoreAcquireWorkerLease_(s,l,'WORKER-2','TOKEN-2',1200);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WORKER_LEASE_ALREADY_ACTIVE';}
  });
  check('MALFORMED_EXISTING_LEASE_FAILS_CLOSED',()=>{
    const s=make();
    try{mantulProdRestoreAcquireWorkerLease_(s,{status:'UNKNOWN'},'WORKER-2','TOKEN-2',1200);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WORKER_LEASE_ALREADY_ACTIVE';}
  });
  check('INVALID_WORKER_INPUT_REJECTED',()=>{
    const s=make();
    try{mantulProdRestoreAcquireWorkerLease_(s,null,'worker bad','TOKEN',1100);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WORKER_LEASE_INPUT_INVALID';}
  });
  check('FIRST_BATCH_IS_DETERMINISTIC_AND_BOUNDED',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    return a.batch.action==='WRITE_VALUES'&&a.batch.sheetName==='P2_OUTLET_FACT'&&
      a.batch.startRow===1&&a.batch.endRow===2&&a.batch.batchKey===
      'SESSION-1|OP-SESSION-1|SOURCE-1|BACKUP-1|'+('a'.repeat(64))+'|'+('b'.repeat(64))+'|REV-7|GEN-1|P2_OUTLET_FACT|WRITE_VALUES|1|2'&&
      a.session.activeBatch.batchKey===a.batch.batchKey&&a.replay===false;
  });
  check('BATCH_SIZE_OVER_LIMIT_REJECTED',()=>{
    const s=make(),l=leaseFor(s);
    try{mantulProdRestorePrepareWriteBatch_(s,l,1001);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_BATCH_SIZE_INVALID';}
  });
  check('ACTIVE_BATCH_REPLAY_IS_IDENTICAL',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    const replay=mantulProdRestorePrepareWriteBatch_(a.session,l,900);
    return replay.replay===true&&JSON.stringify(replay.batch)===JSON.stringify(a.batch)&&
      replay.session.activeBatch.batchKey===a.batch.batchKey;
  });
  check('UNBOUND_WORKER_CANNOT_PREPARE',()=>{
    const s=make(),l=leaseFor(s);l.operationId='OTHER';
    try{mantulProdRestorePrepareWriteBatch_(s,l,2);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WORKER_LEASE_INVALID';}
  });
  check('ACTIVE_BATCH_TARGET_ID_TAMPER_REJECTED',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    a.session.activeBatch.sheetId=999;
    try{mantulProdRestoreValidateSession_(a.session);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_ACTIVE_BATCH_INVALID';}
  });
  check('ACTIVE_BATCH_RANGE_TAMPER_REJECTED',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    a.session.activeBatch.startRow=2;
    try{mantulProdRestoreValidateSession_(a.session);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_ACTIVE_BATCH_INVALID';}
  });
  check('RECEIPT_WITHOUT_READBACK_REJECTED',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    const r=receiptFor(s,a.batch);r.readbackVerified=false;
    try{mantulProdRestoreConfirmWriteBatch_(a.session,l,r,1200);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WRITE_RECEIPT_INVALID';}
  });
  check('WRONG_BATCH_KEY_REJECTED',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    const r=receiptFor(s,a.batch);r.batchKey='OTHER';
    try{mantulProdRestoreConfirmWriteBatch_(a.session,l,r,1200);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WRITE_RECEIPT_INVALID';}
  });
  check('WRONG_BINDING_REJECTED',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    const r=receiptFor(s,a.batch);r.bindingFingerprint='OTHER';
    try{mantulProdRestoreConfirmWriteBatch_(a.session,l,r,1200);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WRITE_RECEIPT_INVALID';}
  });
  check('WRONG_TARGET_SHEET_ID_REJECTED',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    const r=receiptFor(s,a.batch);r.sheetId=999;
    try{mantulProdRestoreConfirmWriteBatch_(a.session,l,r,1200);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WRITE_RECEIPT_INVALID';}
  });
  check('CONFIRMED_BATCH_ADVANCES_ONLY_AFTER_READBACK',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    const n=mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),1200);
    return n.sheets[0].writeNextRow===3&&n.sheets[0].rowsWritten===2&&
      n.activeBatch===null&&n.lastBatchReceipt.readbackVerified===true;
  });
  check('RELEASE_BLOCKED_WHILE_BATCH_PENDING',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    try{mantulProdRestoreReleaseWorkerLease_(a.session,l);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_UNRESOLVED_BATCH_BLOCKS_RELEASE';}
  });
  check('CONFIRM_TIME_CANNOT_MOVE_BACKWARDS',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    try{mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),999);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_CONFIRM_TIME_INVALID';}
  });
  check('LEASE_RELEASE_ALLOWED_AFTER_CONFIRMED_BATCH',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    const n=mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),1200);
    return mantulProdRestoreReleaseWorkerLease_(n,l).lease===null;
  });
  check('NEXT_BATCH_RESUMES_AT_CHECKPOINT',()=>{
    const s=make(),l=leaseFor(s),a=mantulProdRestorePrepareWriteBatch_(s,l,2);
    const n=mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),1200);
    const next=mantulProdRestorePrepareWriteBatch_(n,l,2);
    return next.batch.startRow===3&&next.batch.endRow===3&&next.batch.sheetName==='P2_OUTLET_FACT';
  });
  check('TAIL_CLEAR_FOLLOWS_DATA_WRITE',()=>{
    let s=make(),l=leaseFor(s);
    for(let i=0;i<2;i++){const a=mantulProdRestorePrepareWriteBatch_(s,l,1000);
      s=mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),1300+i);}
    const a=mantulProdRestorePrepareWriteBatch_(s,l,1000);
    return a.batch.action==='CLEAR_TAIL'&&a.batch.startRow===4&&a.batch.endRow===5&&
      a.batch.sheetName==='P2_OUTLET_FACT';
  });
  check('TAIL_CLEAR_CONFIRMATION_ADVANCES_TAIL_CURSOR',()=>{
    let s=make(),l=leaseFor(s);
    for(let i=0;i<2;i++){const a=mantulProdRestorePrepareWriteBatch_(s,l,1000);
      s=mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),1300+i);}
    const a=mantulProdRestorePrepareWriteBatch_(s,l,1000);
    const n=mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),1400);
    return n.sheets[0].clearTailNextRow===6&&n.sheets[0].clearTailRows===2;
  });
  check('SECOND_SHEET_STARTS_AFTER_FIRST_COMPLETE',()=>{
    let s=make(),l=leaseFor(s);
    for(let i=0;i<3;i++){const a=mantulProdRestorePrepareWriteBatch_(s,l,1000);
      s=mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),1500+i);}
    const a=mantulProdRestorePrepareWriteBatch_(s,l,1000);
    return a.batch.sheetName==='P34_EVENT_FACT'&&a.batch.startRow===1&&a.batch.endRow===4;
  });
  check('ALL_SHEETS_COMPLETE_ONLY_AFTER_ALL_BATCHES',()=>{
    let s=make(),l=leaseFor(s),guard=0;
    while(s.phase!=='COMPLETE'&&guard++<10){
      const a=mantulProdRestorePrepareWriteBatch_(s,l,1000);
      if(a.complete){s=a.session;break;}
      s=mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),1600+guard);
    }
    return s.phase==='COMPLETE'&&s.status==='COMPLETE'&&
      s.sheets.every(x=>x.writeNextRow===x.lastRow+1&&
        (x.clearTailNextRow===null||x.clearTailNextRow===x.targetLastRow+1));
  });
  check('COMPLETE_SESSION_EMITS_NO_MORE_BATCH',()=>{
    let s=make(),l=leaseFor(s),guard=0;
    while(s.phase!=='COMPLETE'&&guard++<10){
      const a=mantulProdRestorePrepareWriteBatch_(s,l,1000);
      s=a.complete?a.session:mantulProdRestoreConfirmWriteBatch_(a.session,l,receiptFor(s,a.batch),1700+guard);
    }
    const done=mantulProdRestorePrepareWriteBatch_(s,l,1000);
    return done.complete&&done.batch===null&&done.session.phase==='COMPLETE';
  });
  check('STALE_LEASE_IS_NOT_AUTO_EXPIRED',()=>{
    const s=make(),l=leaseFor(s);
    try{mantulProdRestoreAcquireWorkerLease_(s,l,'WORKER-2','TOKEN-2',999999999);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_WORKER_LEASE_ALREADY_ACTIVE';}
  });
  check('TAMPERED_SESSION_BINDING_REJECTED',()=>{
    const s=make();s.backupId='SOURCE-1';
    try{mantulProdRestoreValidateSession_(s);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_SESSION_INVALID';}
  });
  check('SESSION_VALIDATION_REJECTS_TAMPERED_TAIL_COUNT',()=>{
    const s=make();s.sheets[0].clearTailRows=1;
    try{mantulProdRestoreValidateSession_(s);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_SESSION_SHEET_INVALID_P2_OUTLET_FACT';}
  });
  check('SESSION_VALIDATION_REJECTS_FALSE_COMPLETE_PHASE',()=>{
    const s=make();s.phase='COMPLETE';s.status='COMPLETE';
    try{mantulProdRestoreValidateSession_(s);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_SESSION_PHASE_CURSOR_MISMATCH';}
  });
  check('SESSION_VALIDATION_REJECTS_CURSOR_DRIFT',()=>{
    const s=make();s.sheets[0].writeNextRow=2;
    try{mantulProdRestoreValidateSession_(s);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_SESSION_SESSION_SHEET_INVALID_P2_OUTLET_FACT';}
  });
  check('GATE_AND_PRODUCTION_FLAGS_NEVER_GRANTED',()=>{
    const s=make();
    return s.gateTransitionAllowed===false&&s.productionMutationAllowed===false&&
      !('gateAction' in s)&&!('restoreAuthorized' in s);
  });

  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    spreadsheetAccessed:false,scriptPropertiesAccessed:false,
    lockServiceAccessed:false,auditLedgerAccessed:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Fake restore-session/resumable writer orchestration tests passed. No Apps Script service, spreadsheet, Script Properties, lock, audit ledger, gate, or production resource was accessed.'
      : 'Fake restore-session/resumable writer orchestration tests failed. No Apps Script service, spreadsheet, Script Properties, lock, audit ledger, gate, or production resource was accessed.'};
  if(typeof Logger!=='undefined')Logger.log('MANTUL PRODUCTION RESTORE SESSION ORCHESTRATOR TEST\n'+JSON.stringify(report,null,2));
  return report;
}
