/**
 * MANTUL PRODUCTION RESTORE — INDEPENDENT VERIFIER / RECOVERY CONTRACT
 *
 * TEST-ONLY pure state machine + in-memory fake harness.
 * No Apps Script services, spreadsheets, properties, locks, audit ledger,
 * gate, or production resources are accessed.
 *
 * This is not a runtime verifier or recovery adapter.
 */

function mantulProdRestoreVerifyClone_(value) {
  return JSON.parse(JSON.stringify(value));
}

function mantulProdRestoreVerifyFail_(code) {
  throw new Error('MANTUL_PROD_RESTORE_VERIFY_' + code);
}

function mantulProdRestoreVerifyNormalizeCell_(value) {
  if (value === null || typeof value === 'undefined') return '';
  if (value instanceof Date) return 'DATE:' + value.getTime();
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return 'NONFINITE:' + String(value);
  }
  return value;
}

function mantulProdRestoreVerifyCellEqual_(a, b) {
  const x = mantulProdRestoreVerifyNormalizeCell_(a);
  const y = mantulProdRestoreVerifyNormalizeCell_(b);
  return typeof x === typeof y && x === y;
}

/**
 * Canonical schema is sourced from the existing server-owned restore schema
 * constant. It is never accepted from a caller, backup manifest, or client.
 */
function mantulProdRestoreVerifyCanonicalSchema_() {
  const source = typeof MANTUL_PROD_RESTORE_SHEETS_ !== 'undefined'
    ? MANTUL_PROD_RESTORE_SHEETS_ : null;
  const names = ['P2_OUTLET_FACT','P34_EVENT_FACT'];
  const kinds = ['P2','P34'];
  if (!Array.isArray(source) || source.length !== 2) {
    mantulProdRestoreVerifyFail_('CANONICAL_SCHEMA_UNAVAILABLE');
  }
  const sheets = names.map((name,i) => {
    const matches = source.filter(x => x && x.name === name && x.kind === kinds[i]);
    if (matches.length !== 1 || !Array.isArray(matches[0].headers) ||
        !matches[0].headers.length ||
        matches[0].headers.some(h => typeof h !== 'string' || !h.trim())) {
      mantulProdRestoreVerifyFail_('CANONICAL_SCHEMA_INVALID_' + name);
    }
    return {kind:kinds[i],name:name,headers:matches[0].headers.slice(),
      columns:matches[0].headers.length};
  });
  return {version:1,sheets:sheets};
}

function mantulProdRestoreVerifyCreateSession_(binding, now) {
  const b = binding || {};
  const at = Number(now);
  const schema = mantulProdRestoreVerifyCanonicalSchema_();
  if (b.schemaVersion !== schema.version ||
      !b.operationId || !b.sourceId || !b.targetId || !b.backupId ||
      b.targetId !== b.sourceId || b.backupId === b.sourceId ||
      !b.manifestFingerprint || !b.currentnessBindingFingerprint ||
      !b.sourceRevision || !b.gateGeneration ||
      !Number.isSafeInteger(at) || at <= 0 ||
      !Array.isArray(b.sheets) || b.sheets.length !== schema.sheets.length) {
    mantulProdRestoreVerifyFail_('BINDING_INVALID');
  }
  const seen = {};
  const sheets = b.sheets.map((s, i) => {
    const canonical = schema.sheets[i];
    if (!s || s.name !== canonical.name || seen[s.name] ||
        !Number.isSafeInteger(s.backupLastRow) || s.backupLastRow < 1 ||
        !Number.isSafeInteger(s.targetLastRow) || s.targetLastRow < s.backupLastRow ||
        s.columns !== canonical.columns ||
        !Number.isSafeInteger(s.backupSheetId) || s.backupSheetId <= 0 ||
        !Number.isSafeInteger(s.targetSheetId) || s.targetSheetId <= 0 ||
        !Array.isArray(s.headers) ||
        JSON.stringify(s.headers) !== JSON.stringify(canonical.headers)) {
      mantulProdRestoreVerifyFail_('SHEET_BINDING_INVALID_' + canonical.name);
    }
    seen[s.name] = true;
    return {
      name:s.name, backupSheetId:s.backupSheetId, targetSheetId:s.targetSheetId,
      backupLastRow:s.backupLastRow, targetLastRow:s.targetLastRow,
      columns:canonical.columns, headers:canonical.headers.slice(), nextRow:1,
      rowsCompared:0, status:'PENDING'
    };
  });
  if (sheets[0].targetSheetId === sheets[1].targetSheetId ||
      sheets[0].backupSheetId === sheets[1].backupSheetId) {
    mantulProdRestoreVerifyFail_('SHEET_ID_DUPLICATE');
  }
  return {
    schemaVersion:1, factSchemaVersion:schema.version, kind:'INDEPENDENT_FULL_CELL_VERIFY',
    verifySessionId:'VERIFY-' + b.operationId,
    operationId:b.operationId, sourceId:b.sourceId, targetId:b.targetId,
    backupId:b.backupId, manifestFingerprint:b.manifestFingerprint,
    currentnessBindingFingerprint:b.currentnessBindingFingerprint,
    sourceRevision:b.sourceRevision, gateGeneration:b.gateGeneration,
    createdAt:at, updatedAt:at, phase:'VERIFYING', status:'ACTIVE',
    sheets:sheets, activeBatch:null, totalCellsCompared:0,
    mismatch:null, complete:false, verificationPassed:false,
    gateTransitionAllowed:false, productionMutationAllowed:false
  };
}

function mantulProdRestoreVerifyValidateSession_(s) {
  const canonical = mantulProdRestoreVerifyCanonicalSchema_();
  if (!s || s.schemaVersion !== 1 || s.factSchemaVersion !== canonical.version ||
      s.kind !== 'INDEPENDENT_FULL_CELL_VERIFY' ||
      !s.verifySessionId || !s.operationId || !s.sourceId ||
      s.targetId !== s.sourceId || !s.backupId ||
      !s.manifestFingerprint || !s.currentnessBindingFingerprint ||
      !s.sourceRevision || !s.gateGeneration ||
      !Array.isArray(s.sheets) || s.sheets.length !== 2 ||
      s.gateTransitionAllowed !== false || s.productionMutationAllowed !== false) {
    mantulProdRestoreVerifyFail_('SESSION_INVALID');
  }
  s.sheets.forEach((x,i)=>{
    const spec=canonical.sheets[i];
    if (x.name!==spec.name || !Number.isSafeInteger(x.backupLastRow) ||
        !Number.isSafeInteger(x.targetLastRow) || x.targetLastRow<x.backupLastRow ||
        x.columns!==spec.columns || !Number.isSafeInteger(x.backupSheetId) ||
        x.backupSheetId<=0 || !Number.isSafeInteger(x.targetSheetId) ||
        x.targetSheetId<=0 || !Number.isSafeInteger(x.nextRow) || x.nextRow<1 ||
        x.nextRow>x.targetLastRow+1 || x.rowsCompared!==x.nextRow-1 ||
        !Array.isArray(x.headers) ||
        JSON.stringify(x.headers)!==JSON.stringify(spec.headers)) {
      mantulProdRestoreVerifyFail_('SHEET_STATE_INVALID_' + spec.name);
    }
    const expectedStatus=x.nextRow===x.targetLastRow+1?'COMPLETE':'PENDING';
    if (x.status!==expectedStatus) mantulProdRestoreVerifyFail_('SHEET_STATUS_INVALID');
  });
  if (s.sheets[0].targetSheetId===s.sheets[1].targetSheetId ||
      s.sheets[0].backupSheetId===s.sheets[1].backupSheetId) {
    mantulProdRestoreVerifyFail_('SHEET_ID_DUPLICATE');
  }
  const all=s.sheets.every(x=>x.nextRow===x.targetLastRow+1);
  if ((s.phase==='VERIFIED') !== (all && s.complete===true && s.verificationPassed===true)) {
    mantulProdRestoreVerifyFail_('COMPLETION_STATE_INVALID');
  }
  if (s.phase==='RECOVERY_REQUIRED' && (!s.mismatch || s.complete || s.verificationPassed)) {
    mantulProdRestoreVerifyFail_('RECOVERY_STATE_INVALID');
  }
  if (s.activeBatch) {
    const a=s.activeBatch;
    const sheet=s.sheets.filter(x=>x.name===a.sheetName)[0];
    const expectedKey=sheet
      ? [s.verifySessionId,s.operationId,sheet.name,a.startRow,a.endRow].join('|') : '';
    if (!sheet || !Number.isSafeInteger(a.startRow) || !Number.isSafeInteger(a.endRow) ||
        a.startRow!==sheet.nextRow || a.endRow<a.startRow ||
        a.endRow>sheet.targetLastRow || a.columns!==sheet.columns ||
        a.backupSheetId!==sheet.backupSheetId || a.targetSheetId!==sheet.targetSheetId ||
        a.operationId!==s.operationId || a.verifySessionId!==s.verifySessionId ||
        a.batchKey!==expectedKey ||
        a.bindingFingerprint!==mantulProdRestoreVerifyBinding_(s)) {
      mantulProdRestoreVerifyFail_('ACTIVE_BATCH_INVALID');
    }
  }
  if (!Number.isSafeInteger(s.createdAt) || s.createdAt<=0 ||
      !Number.isSafeInteger(s.updatedAt) || s.updatedAt<s.createdAt ||
      !Number.isSafeInteger(s.totalCellsCompared) || s.totalCellsCompared<0) {
    mantulProdRestoreVerifyFail_('SESSION_METADATA_INVALID');
  }
  if (s.phase==='VERIFIED') {
    if (s.status!=='VERIFIED' || s.activeBatch!==null || s.mismatch!==null) {
      mantulProdRestoreVerifyFail_('COMPLETION_STATE_INVALID');
    }
  } else if (s.phase==='RECOVERY_REQUIRED') {
    if (s.status!=='RECOVERY_REQUIRED') mantulProdRestoreVerifyFail_('RECOVERY_STATE_INVALID');
  } else if (s.phase==='VERIFYING') {
    if ((s.status!=='ACTIVE' && s.status!=='INCOMPLETE') ||
        s.complete===true || s.verificationPassed===true || s.mismatch!==null) {
      mantulProdRestoreVerifyFail_('SESSION_PROGRESS_STATE_INVALID');
    }
  } else {
    mantulProdRestoreVerifyFail_('SESSION_PHASE_INVALID');
  }
  return true;
}

function mantulProdRestoreVerifyBinding_(s) {
  return [s.operationId,s.targetId,s.backupId,s.manifestFingerprint,
    s.currentnessBindingFingerprint,s.sourceRevision,s.gateGeneration].join('|');
}

function mantulProdRestoreVerifyPrepareBatch_(session, batchSize) {
  mantulProdRestoreVerifyValidateSession_(session);
  if (session.phase==='RECOVERY_REQUIRED') mantulProdRestoreVerifyFail_('RECOVERY_BLOCKED');
  if (session.phase==='VERIFIED') {
    return {ok:true,complete:true,batch:null,session:mantulProdRestoreVerifyClone_(session),replay:false};
  }
  if (session.activeBatch) {
    return {ok:true,complete:false,batch:mantulProdRestoreVerifyClone_(session.activeBatch),
      session:mantulProdRestoreVerifyClone_(session),replay:true};
  }
  const n=Number(batchSize);
  if (!Number.isSafeInteger(n)||n<1||n>1000) mantulProdRestoreVerifyFail_('BATCH_SIZE_INVALID');
  const next=mantulProdRestoreVerifyClone_(session);
  let sheet=next.sheets.find(x=>x.nextRow<=x.targetLastRow);
  if (!sheet) mantulProdRestoreVerifyFail_('INTERNAL_CURSOR_INVALID');
  const start=sheet.nextRow, end=Math.min(sheet.targetLastRow,start+n-1);
  const batch={
    operationId:next.operationId,verifySessionId:next.verifySessionId,
    bindingFingerprint:mantulProdRestoreVerifyBinding_(next),
    sheetName:sheet.name,backupSheetId:sheet.backupSheetId,
    targetSheetId:sheet.targetSheetId,columns:sheet.columns,
    startRow:start,endRow:end,
    batchKey:[next.verifySessionId,next.operationId,sheet.name,start,end].join('|')
  };
  next.activeBatch=mantulProdRestoreVerifyClone_(batch);
  next.updatedAt++;
  return {ok:true,complete:false,batch:batch,session:next,replay:false};
}

function mantulProdRestoreVerifyCompareBatch_(session, batch, backupMatrix, targetMatrix, confirmedAt) {
  mantulProdRestoreVerifyValidateSession_(session);
  const a=session.activeBatch;
  if (!a || !batch || JSON.stringify(a)!==JSON.stringify(batch)) {
    mantulProdRestoreVerifyFail_('BATCH_BINDING_MISMATCH');
  }
  const rows=a.endRow-a.startRow+1, cols=a.columns;
  if (!Array.isArray(backupMatrix)||!Array.isArray(targetMatrix) ||
      backupMatrix.length!==rows || targetMatrix.length!==rows) {
    mantulProdRestoreVerifyFail_('MATRIX_DIMENSION_MISMATCH');
  }
  const sheet=session.sheets.find(x=>x.name===a.sheetName);
  let mismatch=null;
  for (let r=0;r<rows&&!mismatch;r++) {
    if (!Array.isArray(backupMatrix[r])||!Array.isArray(targetMatrix[r])||
        backupMatrix[r].length!==cols||targetMatrix[r].length!==cols) {
      mantulProdRestoreVerifyFail_('ROW_WIDTH_MISMATCH');
    }
    for (let c=0;c<cols;c++) {
      const absoluteRow=a.startRow+r;
      const expected=absoluteRow<=sheet.backupLastRow?backupMatrix[r][c]:'';
      const actual=targetMatrix[r][c];
      if (absoluteRow===1 && !mantulProdRestoreVerifyCellEqual_(sheet.headers[c],expected)) {
        mismatch={sheetName:sheet.name,row:1,column:c+1,
          expected:mantulProdRestoreVerifyNormalizeCell_(sheet.headers[c]),
          actual:mantulProdRestoreVerifyNormalizeCell_(expected),source:'BACKUP_HEADER'};
        break;
      }
      if (!mantulProdRestoreVerifyCellEqual_(expected,actual)) {
        mismatch={sheetName:sheet.name,row:absoluteRow,column:c+1,
          expected:mantulProdRestoreVerifyNormalizeCell_(expected),
          actual:mantulProdRestoreVerifyNormalizeCell_(actual),source:'TARGET_CELL'};
        break;
      }
    }
  }
  const next=mantulProdRestoreVerifyClone_(session);
  if (mismatch) {
    next.phase='RECOVERY_REQUIRED';next.status='RECOVERY_REQUIRED';
    next.mismatch=mismatch;next.activeBatch=null;next.complete=false;
    next.verificationPassed=false;
    next.updatedAt=Math.max(Number(confirmedAt)||0,Number(next.updatedAt)||0);
    return {ok:false,mismatch:mismatch,session:next};
  }
  const at=Number(confirmedAt);
  if (!Number.isSafeInteger(at)||at<next.updatedAt) mantulProdRestoreVerifyFail_('CONFIRM_TIME_INVALID');
  const target=next.sheets.find(x=>x.name===a.sheetName);
  target.nextRow=a.endRow+1;target.rowsCompared+=rows;
  target.status=target.nextRow===target.targetLastRow+1?'COMPLETE':'PENDING';
  next.totalCellsCompared+=rows*cols;
  next.activeBatch=null;next.updatedAt=at;
  const all=next.sheets.every(x=>x.nextRow===x.targetLastRow+1);
  if (all) {
    next.phase='VERIFIED';next.status='VERIFIED';
    next.complete=true;next.verificationPassed=true;
  }
  return {ok:true,complete:all,session:next};
}

function mantulProdRestoreVerifyMarkIncomplete_(session, reason) {
  mantulProdRestoreVerifyValidateSession_(session);
  const next=mantulProdRestoreVerifyClone_(session);
  next.status='INCOMPLETE';
  next.incompleteReason=String(reason||'TIMEOUT_OR_INTERRUPTED');
  next.complete=false;next.verificationPassed=false;
  return next;
}

function mantulProdRestoreRecoveryInspect_(session, evidence) {
  const s=session||{};
  const e=evidence||{};
  const blockers=[];
  let sessionValid=true;
  try { mantulProdRestoreVerifyValidateSession_(s); }
  catch (err) { sessionValid=false; }
  if (!sessionValid) blockers.push('VERIFY_SESSION_INVALID');
  if (sessionValid && s.phase==='RECOVERY_REQUIRED') blockers.push('CELL_MISMATCH');
  if (sessionValid && s.activeBatch) blockers.push('UNRESOLVED_ACTIVE_BATCH');
  if (sessionValid && (s.phase!=='VERIFIED' || s.status!=='VERIFIED' ||
      s.complete!==true || s.verificationPassed!==true)) blockers.push('VERIFY_NOT_COMPLETE');
  const evidenceMatches=sessionValid &&
    e.operationId===s.operationId && e.sourceId===s.sourceId &&
    e.targetId===s.targetId && e.backupId===s.backupId &&
    e.manifestFingerprint===s.manifestFingerprint &&
    e.currentnessBindingFingerprint===s.currentnessBindingFingerprint &&
    e.sourceRevision===s.sourceRevision && e.gateGeneration===s.gateGeneration &&
    e.schemaVersion===s.factSchemaVersion;
  if (!evidenceMatches) blockers.push('EVIDENCE_BINDING_MISMATCH');
  if (e.persistenceAmbiguous===true) blockers.push('PERSISTENCE_OUTCOME_AMBIGUOUS');
  if (e.auditAmbiguous===true) blockers.push('AUDIT_OUTCOME_AMBIGUOUS');
  if (e.leasePresent===true) blockers.push('WORKER_LEASE_PRESENT');
  if (e.sourceDrift===true) blockers.push('SOURCE_DRIFT');
  if (e.backupIdentityValid!==true) blockers.push('BACKUP_IDENTITY_NOT_CONFIRMED');
  if (e.gatePhase!=='MAINTENANCE_READY') blockers.push('GATE_NOT_MAINTENANCE_READY');
  const ok=blockers.length===0;
  return {
    ok:ok,
    status:ok?'EVIDENCE_READY_FOR_OPERATOR_REVIEW':'RECOVERY_REQUIRED',
    blockers:blockers,
    autoClearLease:false,autoClearSession:false,gateTransitionAllowed:false,
    productionMutationAllowed:false
  };
}

/** Fake-only in-memory verifier and recovery invariant suite. */
function testMantulProductionRestoreIndependentVerifierRecoveryContract() {
  let tests=0,failures=[];
  const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}
    catch(e){failures.push(name+':'+String(e&&e.message||e));}};
  const canonical=mantulProdRestoreVerifyCanonicalSchema_();
  const binding=()=>({
    schemaVersion:canonical.version,
    operationId:'OP-VERIFY-1',sourceId:'SOURCE-1',targetId:'SOURCE-1',backupId:'BACKUP-1',
    manifestFingerprint:'a'.repeat(64),currentnessBindingFingerprint:'b'.repeat(64),
    sourceRevision:'REV-9',gateGeneration:'GEN-2',
    sheets:canonical.sheets.map((spec,i)=>({
      name:spec.name,backupSheetId:21+i,targetSheetId:11+i,
      backupLastRow:2,targetLastRow:i===0?3:2,
      columns:spec.columns,headers:spec.headers.slice()
    }))
  });
  const make=()=>mantulProdRestoreVerifyCreateSession_(binding(),1000);
  const matrices=(batch,changed)=>{
    const rows=batch.endRow-batch.startRow+1;
    const backup=[],target=[];
    const spec=canonical.sheets.find(x=>x.name===batch.sheetName);
    for(let r=0;r<rows;r++){
      const abs=batch.startRow+r;
      let row;
      if(abs===1) row=spec.headers.slice();
      else if(abs<=2) row=spec.headers.map((h,i)=>i===0?'R'+abs:'V'+(abs+i));
      else row=spec.headers.map(()=> '');
      backup.push(row.slice());
      target.push(row.slice());
    }
    if(changed)target[0][0]='WRONG';
    return {backup,target};
  };
  const runAll=(s)=>{
    let guard=0;
    while(s.phase!=='VERIFIED'&&s.phase!=='RECOVERY_REQUIRED'&&guard++<10){
      const p=mantulProdRestoreVerifyPrepareBatch_(s,2);
      const m=matrices(p.batch,false);
      const c=mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,m.backup,m.target,2000+guard);
      s=c.session;
    }
    return s;
  };
  const evidenceFor=(s,overrides)=>Object.assign({
    operationId:s.operationId,sourceId:s.sourceId,targetId:s.targetId,backupId:s.backupId,
    manifestFingerprint:s.manifestFingerprint,
    currentnessBindingFingerprint:s.currentnessBindingFingerprint,
    sourceRevision:s.sourceRevision,gateGeneration:s.gateGeneration,
    schemaVersion:s.factSchemaVersion,backupIdentityValid:true,gatePhase:'MAINTENANCE_READY'
  },overrides||{});

  check('INDEPENDENT_SESSION_CREATED_WITH_SEPARATE_CURSOR',()=>{
    const s=make();
    return s.kind==='INDEPENDENT_FULL_CELL_VERIFY'&&s.factSchemaVersion===canonical.version&&s.verifySessionId!==s.operationId&&
      s.sheets.every(x=>x.nextRow===1&&x.rowsCompared===0)&&s.activeBatch===null;
  });
  check('BINDING_MUST_PIN_SOURCE_TARGET_BACKUP',()=>{
    const b=binding();b.targetId='OTHER';
    try{mantulProdRestoreVerifyCreateSession_(b,1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_BINDING_INVALID';}
  });
  check('BOTH_FACT_SHEETS_REQUIRED_IN_ORDER',()=>{
    const b=binding();b.sheets.reverse();
    try{mantulProdRestoreVerifyCreateSession_(b,1000);return false;}
    catch(e){return e.message.indexOf('MANTUL_PROD_RESTORE_VERIFY_SHEET_BINDING_INVALID_')===0;}
  });
  check('TARGET_MUST_COVER_BACKUP_ROWS',()=>{
    const b=binding();b.sheets[0].targetLastRow=1;
    try{mantulProdRestoreVerifyCreateSession_(b,1000);return false;}
    catch(e){return e.message.indexOf('MANTUL_PROD_RESTORE_VERIFY_SHEET_BINDING_INVALID_')===0;}
  });
  check('DUPLICATE_SHEET_IDS_REJECTED',()=>{
    const b=binding();b.sheets[1].targetSheetId=11;
    try{mantulProdRestoreVerifyCreateSession_(b,1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_SHEET_ID_DUPLICATE';}
  });
  check('CALLER_SCHEMA_VERSION_MUST_MATCH_SERVER_SCHEMA',()=>{
    const b=binding();b.schemaVersion=99;
    try{mantulProdRestoreVerifyCreateSession_(b,1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_BINDING_INVALID';}
  });
  check('CALLER_CANNOT_SUBSTITUTE_HEADERS_WITH_SAME_WIDTH',()=>{
    const b=binding();b.sheets[0].headers=b.sheets[0].headers.slice();
    b.sheets[0].headers[0]='FORGED_HEADER';
    try{mantulProdRestoreVerifyCreateSession_(b,1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_SHEET_BINDING_INVALID_P2_OUTLET_FACT';}
  });
  check('CALLER_CANNOT_SHRINK_SCHEMA_WIDTH',()=>{
    const b=binding();b.sheets[0].columns--;
    try{mantulProdRestoreVerifyCreateSession_(b,1000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_SHEET_BINDING_INVALID_P2_OUTLET_FACT';}
  });
  check('SCHEMA_VERSION_TAMPERED_SESSION_REJECTED',()=>{
    const s=make();s.factSchemaVersion=99;
    try{mantulProdRestoreVerifyValidateSession_(s);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_SESSION_INVALID';}
  });
  check('SESSION_HEADERS_MUST_REMAIN_CANONICAL',()=>{
    const s=make();s.sheets[1].headers[0]='FORGED';
    try{mantulProdRestoreVerifyValidateSession_(s);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_SHEET_STATE_INVALID_P34_EVENT_FACT';}
  });
  check('BATCH_SIZE_BOUNDED_TO_1000',()=>{
    const s=make();
    try{mantulProdRestoreVerifyPrepareBatch_(s,1001);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_BATCH_SIZE_INVALID';}
  });
  check('BATCH_PREPARE_IS_DETERMINISTIC',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),1);
    return p.batch.startRow===1&&p.batch.endRow===1&&p.batch.sheetName==='P2_OUTLET_FACT'&&
      p.batch.batchKey==='VERIFY-OP-VERIFY-1|OP-VERIFY-1|P2_OUTLET_FACT|1|1';
  });
  check('ACTIVE_BATCH_REPLAY_IS_IDENTICAL',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),1);
    const q=mantulProdRestoreVerifyPrepareBatch_(p.session,99);
    return q.replay===true&&JSON.stringify(q.batch)===JSON.stringify(p.batch);
  });
  check('WRONG_BATCH_BINDING_REJECTED',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),1),bad=mantulProdRestoreVerifyClone_(p.batch);
    bad.targetSheetId=999;
    try{mantulProdRestoreVerifyCompareBatch_(p.session,bad,[['R1','V1']],[['R1','V1']],2000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_BATCH_BINDING_MISMATCH';}
  });
  check('MATRIX_ROW_COUNT_MUST_MATCH',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),2);
    try{mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,[],[['R1','V1'],['R2','V2']],2000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_MATRIX_DIMENSION_MISMATCH';}
  });
  check('MATRIX_COLUMN_COUNT_MUST_MATCH',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),1);
    try{mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,[['R1']],[['R1']],2000);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_ROW_WIDTH_MISMATCH';}
  });
  check('EXACT_MATCH_ADVANCES_INDEPENDENT_CURSOR',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),2),m=matrices(p.batch,false);
    const c=mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,m.backup,m.target,2000);
    return c.ok&&c.session.sheets[0].nextRow===3&&c.session.totalCellsCompared===2*canonical.sheets[0].columns;
  });
  check('CELL_MISMATCH_FAILS_CLOSED_WITH_COORDINATE',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),2),m=matrices(p.batch,true);
    const c=mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,m.backup,m.target,2000);
    return !c.ok&&c.session.phase==='RECOVERY_REQUIRED'&&c.session.mismatch.row===1&&
      c.session.mismatch.column===1&&!c.session.verificationPassed;
  });
  check('BACKUP_HEADERS_MUST_MATCH_PINNED_SCHEMA',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),2),m=matrices(p.batch,false);
    m.backup[0][1]='WRONG_HEADER';m.target[0][1]='WRONG_HEADER';
    const x=mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,m.backup,m.target,2000);
    return !x.ok&&x.session.phase==='RECOVERY_REQUIRED'&&
      x.session.mismatch.row===1&&x.session.mismatch.column===2&&
      x.session.mismatch.source==='BACKUP_HEADER';
  });
  check('TAIL_ROWS_EXPECT_BLANKS',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),3),m=matrices(p.batch,false);
    const c=mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,m.backup,m.target,2000);
    return c.ok&&c.session.sheets[0].nextRow===4&&c.session.sheets[0].rowsCompared===3;
  });
  check('NONEMPTY_TAIL_CELL_IS_MISMATCH',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),3),m=matrices(p.batch,false);
    m.target[2][1]='LEFTOVER';
    const c=mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,m.backup,m.target,2000);
    return !c.ok&&c.session.mismatch.row===3&&c.session.mismatch.column===2;
  });
  check('BLANK_NULL_AND_EMPTY_STRING_NORMALIZE',()=>{
    return mantulProdRestoreVerifyCellEqual_(null,'')&&
      mantulProdRestoreVerifyCellEqual_(undefined,'');
  });
  check('ZERO_AND_FALSE_REMAIN_DISTINCT',()=>{
    return !mantulProdRestoreVerifyCellEqual_(0,'')&&
      !mantulProdRestoreVerifyCellEqual_(false,0);
  });
  check('NO_PASS_AFTER_PARTIAL_SHEET',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),1),m=matrices(p.batch,false);
    const c=mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,m.backup,m.target,2000);
    return c.session.phase==='VERIFYING'&&!c.session.verificationPassed&&!c.session.complete;
  });
  check('NO_PASS_UNTIL_BOTH_SHEETS_COMPLETE',()=>{
    const s=runAll(make());
    return s.phase==='VERIFIED'&&s.verificationPassed&&s.complete&&
      s.sheets.every(x=>x.nextRow===x.targetLastRow+1);
  });
  check('INCOMPLETE_TIMEOUT_CANNOT_PASS',()=>{
    const s=mantulProdRestoreVerifyMarkIncomplete_(make(),'TIMEOUT');
    return s.status==='INCOMPLETE'&&!s.complete&&!s.verificationPassed;
  });
  check('MISMATCH_SESSION_CANNOT_RESUME_AS_PASS',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),1),m=matrices(p.batch,true);
    const c=mantulProdRestoreVerifyCompareBatch_(p.session,p.batch,m.backup,m.target,2000);
    try{mantulProdRestoreVerifyPrepareBatch_(c.session,1);return false;}
    catch(e){return e.message==='MANTUL_PROD_RESTORE_VERIFY_RECOVERY_BLOCKED';}
  });
  check('RECOVERY_INSPECTION_BLOCKS_AMBIGUOUS_PERSISTENCE',()=>{
    const s=runAll(make());
    const r=mantulProdRestoreRecoveryInspect_(s,evidenceFor(s,{persistenceAmbiguous:true}));
    return !r.ok&&r.blockers.indexOf('PERSISTENCE_OUTCOME_AMBIGUOUS')>=0;
  });
  check('RECOVERY_INSPECTION_BLOCKS_AUDIT_AND_LEASE',()=>{
    const s=runAll(make());
    const r=mantulProdRestoreRecoveryInspect_(s,evidenceFor(s,{auditAmbiguous:true,leasePresent:true}));
    return !r.ok&&r.blockers.indexOf('AUDIT_OUTCOME_AMBIGUOUS')>=0&&
      r.blockers.indexOf('WORKER_LEASE_PRESENT')>=0;
  });
  check('RECOVERY_INSPECTION_REQUIRES_BACKUP_AND_GATE',()=>{
    const s=runAll(make());
    const r=mantulProdRestoreRecoveryInspect_(s,evidenceFor(s,{backupIdentityValid:false,gatePhase:'OPEN'}));
    return !r.ok&&r.blockers.indexOf('BACKUP_IDENTITY_NOT_CONFIRMED')>=0&&
      r.blockers.indexOf('GATE_NOT_MAINTENANCE_READY')>=0;
  });
  check('RECOVERY_NEVER_AUTO_CLEARS_OR_OPENS_GATE',()=>{
    const s=runAll(make());
    const r=mantulProdRestoreRecoveryInspect_(s,evidenceFor(s));
    return r.ok&&r.autoClearLease===false&&r.autoClearSession===false&&
      r.gateTransitionAllowed===false&&r.productionMutationAllowed===false;
  });
  check('FORGED_VERIFIED_WITH_INCOMPLETE_CURSORS_REJECTED',()=>{
    const s=make();s.phase='VERIFIED';s.status='VERIFIED';
    s.complete=true;s.verificationPassed=true;
    const r=mantulProdRestoreRecoveryInspect_(s,evidenceFor(s));
    return !r.ok&&r.blockers.indexOf('VERIFY_SESSION_INVALID')>=0;
  });
  check('INCOMPLETE_VERIFY_SESSION_CANNOT_BE_RECOVERY_APPROVED',()=>{
    const s=mantulProdRestoreVerifyMarkIncomplete_(make(),'TIMEOUT');
    const r=mantulProdRestoreRecoveryInspect_(s,evidenceFor(s));
    return !r.ok&&r.blockers.indexOf('VERIFY_NOT_COMPLETE')>=0;
  });
  check('STALE_ACTIVE_BATCH_KEY_REJECTED',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),1);
    p.session.activeBatch.batchKey='STALE';
    const r=mantulProdRestoreRecoveryInspect_(p.session,evidenceFor(p.session));
    return !r.ok&&r.blockers.indexOf('VERIFY_SESSION_INVALID')>=0;
  });
  check('ACTIVE_BATCH_RANGE_AND_SHEET_BINDING_TAMPER_REJECTED',()=>{
    const p=mantulProdRestoreVerifyPrepareBatch_(make(),1);
    p.session.activeBatch.targetSheetId=999;
    const r=mantulProdRestoreRecoveryInspect_(p.session,evidenceFor(p.session));
    return !r.ok&&r.blockers.indexOf('VERIFY_SESSION_INVALID')>=0;
  });
  check('RECOVERY_REJECTS_OPERATION_EVIDENCE_MISMATCH',()=>{
    const s=runAll(make());
    const r=mantulProdRestoreRecoveryInspect_(s,evidenceFor(s,{operationId:'OTHER-OP'}));
    return !r.ok&&r.blockers.indexOf('EVIDENCE_BINDING_MISMATCH')>=0;
  });


  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,spreadsheetAccessed:false,
    scriptPropertiesAccessed:false,lockServiceAccessed:false,auditLedgerAccessed:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Independent full-cell verifier and recovery contract tests passed using in-memory fakes only; no Apps Script service or production resource was accessed.'
      : 'Independent full-cell verifier and recovery contract tests failed using in-memory fakes only; no Apps Script service or production resource was accessed.'};
  if(typeof Logger!=='undefined')Logger.log('MANTUL INDEPENDENT VERIFIER / RECOVERY CONTRACT TEST\n'+JSON.stringify(report,null,2));
  return report;
}
