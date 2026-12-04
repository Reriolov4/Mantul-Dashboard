/**
 * MANTUL — FULL-CELL BACKUP CURRENTNESS VERIFIER (PURE / DI-INJECTED)
 *
 * This module deliberately has no runtime wrapper. It can compare a verified
 * backup against the live source through injected readers, but cannot open
 * spreadsheets, write checkpoints, change gate state, or create evidence.
 *
 * A successful result proves equality during this invocation only. The
 * caller must enforce an operational write freeze for the whole maintenance
 * window; revision/Drive-modified sentinels are drift detectors, not locks or
 * cryptographic proof.
 */

function mantulProdCurrentnessCompareWithDeps_(deps, request) {
  request = request || {};
  if (!deps || typeof deps.getSentinel !== 'function' ||
      typeof deps.readSheetMeta !== 'function' ||
      typeof deps.readRows !== 'function') {
    throw new Error('CURRENTNESS_DEPENDENCIES_INVALID');
  }
  const sourceId = String(request.sourceId || '');
  const backupId = String(request.backupId || '');
  const specs = request.specs;
  const expectedSheets = request.expectedSheets;
  const batchRows = Number(request.batchRows || 500);
  const maxBatches = request.maxBatches == null ? Infinity : Number(request.maxBatches);
  if (!sourceId || !backupId || sourceId === backupId ||
      !Array.isArray(specs) || !Array.isArray(expectedSheets) ||
      specs.length !== 2 || expectedSheets.length !== 2 ||
      !Number.isSafeInteger(batchRows) || batchRows < 1 ||
      !(maxBatches === Infinity || (Number.isSafeInteger(maxBatches) && maxBatches >= 1))) {
    throw new Error('CURRENTNESS_REQUEST_INVALID');
  }

  const requiredNames = ['P2_OUTLET_FACT','P34_EVENT_FACT'];
  const requestedNames = specs.map(item => item && String(item.name || ''));
  const expectedNames = expectedSheets.map(item => item && String(item.name || ''));
  if (requiredNames.some(name => requestedNames.filter(x => x === name).length !== 1) ||
      requiredNames.some(name => expectedNames.filter(x => x === name).length !== 1) ||
      requestedNames.length !== 2 || expectedNames.length !== 2) {
    throw new Error('CURRENTNESS_SHEET_SET_INVALID');
  }

  const sentinelStart = String(deps.getSentinel() || '');
  if (!sentinelStart) throw new Error('CURRENTNESS_SENTINEL_UNAVAILABLE');
  let batches = 0;
  let comparedRows = 0;
  const summaries = [];
  let complete = true;
  let next = null;

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const expected = expectedSheets.find(x => x && x.name === spec.name);
    if (!expected || !Array.isArray(spec.headers) ||
        Number(expected.lastColumn) !== spec.headers.length ||
        Number(expected.lastRow) < 2 ||
        Number(expected.dataRows) !== Number(expected.lastRow) - 1) {
      throw new Error('CURRENTNESS_EXPECTED_SHEET_INVALID:' + spec.name);
    }
    const sourceMeta = deps.readSheetMeta('SOURCE', sourceId, spec.name);
    const backupMeta = deps.readSheetMeta('BACKUP', backupId, spec.name);
    const metaList = [
      {role:'SOURCE', actual:sourceMeta, expectedId:expected.sourceSheetId},
      {role:'BACKUP', actual:backupMeta, expectedId:expected.backupSheetId}
    ];
    metaList.forEach(item => {
      const actual = item.actual;
      if (!actual ||
          Number(actual.sheetId) !== Number(item.expectedId) ||
          Number(actual.lastRow) !== Number(expected.lastRow) ||
          Number(actual.lastColumn) !== Number(expected.lastColumn) ||
          JSON.stringify(actual.headers) !== JSON.stringify(spec.headers)) {
        throw new Error('CURRENTNESS_' + item.role + '_METADATA_MISMATCH:' + spec.name);
      }
    });

    let offset = 2;
    while (offset <= Number(expected.lastRow)) {
      if (batches >= maxBatches) {
        complete = false;
        next = {sheetIndex:i,row:offset};
        break;
      }
      const count = Math.min(batchRows, Number(expected.lastRow) - offset + 1);
      const sourceRows = deps.readRows('SOURCE', sourceId, spec.name, offset, count, spec.headers.length);
      const backupRows = deps.readRows('BACKUP', backupId, spec.name, offset, count, spec.headers.length);
      if (!Array.isArray(sourceRows) || !Array.isArray(backupRows) ||
          sourceRows.length !== count || backupRows.length !== count) {
        throw new Error('CURRENTNESS_RANGE_LENGTH_MISMATCH:' + spec.name + ':' + offset);
      }
      for (let r = 0; r < count; r++) {
        if (!Array.isArray(sourceRows[r]) || !Array.isArray(backupRows[r]) ||
            sourceRows[r].length !== spec.headers.length ||
            backupRows[r].length !== spec.headers.length) {
          throw new Error('CURRENTNESS_ROW_WIDTH_MISMATCH:' + spec.name + ':' + (offset + r));
        }
        if (JSON.stringify(sourceRows[r]) !== JSON.stringify(backupRows[r])) {
          throw new Error('CURRENTNESS_CELL_MISMATCH:' + spec.name + ':' + (offset + r));
        }
      }
      batches++;
      comparedRows += count;
      offset += count;
    }
    summaries.push({name:spec.name,rows:expected.dataRows,comparedRows:
      complete ? expected.dataRows : Math.max(0, Math.min(expected.dataRows, offset - 2))});
    if (!complete) break;
  }

  const sentinelEnd = String(deps.getSentinel() || '');
  if (!sentinelEnd || sentinelEnd !== sentinelStart) {
    throw new Error('CURRENTNESS_SOURCE_SENTINEL_DRIFT');
  }
  return {
    ok:complete,complete:complete,readOnly:true,
    sourceId:sourceId,backupId:backupId,
    sentinelStart:sentinelStart,sentinelEnd:sentinelEnd,
    batchesCompared:batches,rowsCompared:comparedRows,
    sheets:summaries,nextCursor:next,
    evidenceUsable:false,
    gateTransitionAllowed:false,
    productionMutationAllowed:false,
    message:complete
      ? 'Full-cell equality confirmed for this invocation only; no operation evidence was created.'
      : 'Comparison incomplete. Cursor is diagnostic only; restart from row 2 for a new full pass after rechecking the write freeze.'
  };
}

/** Fake-only tests. No Apps Script services or production resources are used. */
function testMantulProductionFactCurrentnessVerifier() {
  const specs = [
    {kind:'P2',name:'P2_OUTLET_FACT',headers:['YEAR','VAL']},
    {kind:'P34',name:'P34_EVENT_FACT',headers:['YEAR','VAL','CARTON']}
  ];
  const expectedSheets = [
    {name:'P2_OUTLET_FACT',sourceSheetId:11,backupSheetId:21,lastRow:4,lastColumn:2,dataRows:3},
    {name:'P34_EVENT_FACT',sourceSheetId:12,backupSheetId:22,lastRow:3,lastColumn:3,dataRows:2}
  ];
  function make() {
    const sourceRows = {
      P2_OUTLET_FACT:[[2026,10],[2026,20],[2026,30]],
      P34_EVENT_FACT:[[2026,1,2],[2026,3,4]]
    };
    const backupRows = JSON.parse(JSON.stringify(sourceRows));
    const state = {sentinel:'REV-1|DRIVE-1',sourceRows:sourceRows,
      backupRows:backupRows,readCount:0,driftAtRead:0};
    const deps = {
      getSentinel:()=>state.sentinel,
      readSheetMeta:(role,id,name)=>{
        const e=expectedSheets.find(x=>x.name===name);
        return {sheetId:role==='SOURCE'?e.sourceSheetId:e.backupSheetId,
          lastRow:e.lastRow,lastColumn:e.lastColumn,
          headers:specs.find(x=>x.name===name).headers.slice()};
      },
      readRows:(role,id,name,start,count,width)=>{
        state.readCount++;
        if(state.driftAtRead && state.readCount===state.driftAtRead) state.sentinel='REV-2|DRIVE-2';
        const rows = role==='SOURCE' ? state.sourceRows[name] : state.backupRows[name];
        return rows.slice(start-2,start-2+count).map(row=>row.slice(0,width));
      }
    };
    return {state:state,deps:deps};
  }
  let tests=0,failures=[];
  function check(name,fn) {
    tests++;
    try {if(fn()!==true)failures.push(name);}
    catch(err){failures.push(name+':'+String(err&&err.message||err));}
  }
  function rejects(name,mutate,expected) {
    check(name,()=>{
      const x=make();mutate(x);
      try {mantulProdCurrentnessCompareWithDeps_(x.deps,{sourceId:'SOURCE-1',backupId:'BACKUP-1',
        specs:specs,expectedSheets:expectedSheets,batchRows:2});return false;}
      catch(err){return String(err.message)===expected;}
    });
  }
  check('FULL_CELL_MATCH_PASS_READ_ONLY',()=>{
    const x=make(),out=mantulProdCurrentnessCompareWithDeps_(x.deps,{
      sourceId:'SOURCE-1',backupId:'BACKUP-1',specs:specs,expectedSheets:expectedSheets,batchRows:2
    });
    return out.ok&&out.complete&&out.readOnly&&out.rowsCompared===5&&
      out.gateTransitionAllowed===false&&out.productionMutationAllowed===false&&
      out.evidenceUsable===false&&out.batchesCompared===3;
  });
  rejects('CELL_MISMATCH_REJECTED',x=>{x.state.backupRows.P2_OUTLET_FACT[1][1]=999;},
    'CURRENTNESS_CELL_MISMATCH:P2_OUTLET_FACT:3');
  rejects('SOURCE_SENTINEL_DRIFT_REJECTED',x=>{x.state.driftAtRead=1;},
    'CURRENTNESS_SOURCE_SENTINEL_DRIFT');
  rejects('SOURCE_SHEET_ID_MISMATCH_REJECTED',x=>{
    const original=x.deps.readSheetMeta;
    x.deps.readSheetMeta=(role,id,name)=>{
      const m=original(role,id,name);if(role==='SOURCE'&&name==='P2_OUTLET_FACT')m.sheetId=999;return m;
    };
  },'CURRENTNESS_SOURCE_METADATA_MISMATCH:P2_OUTLET_FACT');
  rejects('HEADER_MISMATCH_REJECTED',x=>{
    const original=x.deps.readSheetMeta;
    x.deps.readSheetMeta=(role,id,name)=>{
      const m=original(role,id,name);if(role==='BACKUP'&&name==='P34_EVENT_FACT')m.headers[0]='BAD';return m;
    };
  },'CURRENTNESS_BACKUP_METADATA_MISMATCH:P34_EVENT_FACT');
  check('BATCH_LIMIT_RETURNS_INCOMPLETE_NO_EVIDENCE',()=>{
    const x=make(),out=mantulProdCurrentnessCompareWithDeps_(x.deps,{
      sourceId:'SOURCE-1',backupId:'BACKUP-1',specs:specs,expectedSheets:expectedSheets,
      batchRows:1,maxBatches:1
    });
    return out.ok===false&&out.complete===false&&out.evidenceUsable===false&&
      out.gateTransitionAllowed===false&&out.nextCursor.row===3;
  });
  // Exercise invalid pair separately because rejects() uses the standard pair.
  check('SAME_SOURCE_AND_BACKUP_REJECTED',()=>{
    const x=make();
    try {mantulProdCurrentnessCompareWithDeps_(x.deps,{sourceId:'SOURCE-1',backupId:'SOURCE-1',
      specs:specs,expectedSheets:expectedSheets});return false;}
    catch(err){return err.message==='CURRENTNESS_REQUEST_INVALID';}
  });
  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Fake full-cell currentness verifier tests passed. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'
      : 'Fake full-cell currentness verifier tests found failures. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'};
  Logger.log('MANTUL PRODUCTION FACT CURRENTNESS VERIFIER TEST\n'+JSON.stringify(report,null,2));
  return report;
}


/**
 * SERVER-SIDE ORCHESTRATION CONTRACT (dependency-injected; no runtime wrapper).
 *
 * Public input is deliberately only backupSpreadsheetId. Evidence is read
 * afresh by the server-side dependency, then currentness is compared, then
 * the gate is checked again immediately before the injected record creator.
 * The real record creator MUST recheck phase/blockers under its own ScriptLock.
 */
function mantulProdBindCurrentBackupEvidenceWithDeps_(deps, backupSpreadsheetId) {
  // Accept only a primitive string ID. Never coerce objects or client evidence.
  if (typeof backupSpreadsheetId !== 'string')
    throw new Error('CURRENTNESS_BACKUP_ID_REQUIRED');
  const backupId = backupSpreadsheetId.trim();
  if (!backupId) throw new Error('CURRENTNESS_BACKUP_ID_REQUIRED');
  if (!deps || typeof deps.readEvidence !== 'function' ||
      typeof deps.compareCurrentness !== 'function' ||
      typeof deps.readGateSnapshot !== 'function' ||
      typeof deps.createOperationEvidence !== 'function' ||
      typeof deps.digest !== 'function') {
    throw new Error('CURRENTNESS_ORCHESTRATION_DEPENDENCIES_INVALID');
  }

  function assertGateReady(snapshot, stage) {
    if (!snapshot || snapshot.phase !== 'MAINTENANCE_READY' ||
        Number(snapshot.activeLeases) !== 0 ||
        Number(snapshot.activeSessions) !== 0 ||
        snapshot.beginFailure === true ||
        snapshot.legacyImportActive === true ||
        typeof snapshot.generation !== 'string' ||
        !snapshot.generation.trim()) {
      throw new Error('CURRENTNESS_GATE_BLOCKED_' + stage);
    }
  }

  // Never accept a caller-supplied evidence object: the only caller input is ID.
  const initialGate = deps.readGateSnapshot();
  assertGateReady(initialGate, 'BEFORE_COMPARE');

  const evidence = deps.readEvidence(backupId);
  if (!evidence || evidence.ok !== true || evidence.readOnly !== true ||
      evidence.operationBinding !== null ||
      evidence.gateTransitionAllowed !== false ||
      String(evidence.backup && evidence.backup.id || '') !== backupId ||
      !evidence.source || !evidence.source.id ||
      !evidence.manifestFingerprint ||
      evidence.fingerprintStrength !== 'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED' ||
      !Array.isArray(evidence.sheets) || evidence.sheets.length !== 2) {
    throw new Error('CURRENTNESS_BACKUP_EVIDENCE_INVALID');
  }
  const requiredSheets = [
    {name:'P2_OUTLET_FACT',kind:'P2'},
    {name:'P34_EVENT_FACT',kind:'P34'}
  ];
  const evidenceSheetRows = requiredSheets.map(required => {
    const matches = evidence.sheets.filter(sheet =>
      sheet && sheet.name === required.name && sheet.kind === required.kind);
    if (matches.length !== 1 ||
        !Number.isSafeInteger(matches[0].rows) || matches[0].rows < 1 ||
        !Number.isSafeInteger(matches[0].verifiedRows) ||
        matches[0].verifiedRows !== matches[0].rows) {
      throw new Error('CURRENTNESS_BACKUP_EVIDENCE_SHEETS_INVALID');
    }
    return {name:required.name,rows:matches[0].rows};
  });
  const expectedTotalRows = evidenceSheetRows.reduce((sum, sheet) => sum + sheet.rows, 0);

  const comparison = deps.compareCurrentness({
    sourceId:String(evidence.source.id),backupId:backupId,evidence:evidence
  });
  if (!comparison || comparison.ok !== true || comparison.complete !== true ||
      comparison.readOnly !== true || comparison.evidenceUsable !== false ||
      comparison.gateTransitionAllowed !== false ||
      comparison.productionMutationAllowed !== false ||
      String(comparison.sourceId || '') !== String(evidence.source.id) ||
      String(comparison.backupId || '') !== backupId ||
      typeof comparison.sentinelStart !== 'string' ||
      !comparison.sentinelStart.trim() ||
      comparison.sentinelStart !== comparison.sentinelEnd ||
      !Number.isSafeInteger(comparison.rowsCompared) ||
      comparison.rowsCompared !== expectedTotalRows ||
      !Number.isSafeInteger(comparison.batchesCompared) ||
      comparison.batchesCompared < 1 ||
      !Array.isArray(comparison.sheets) || comparison.sheets.length !== 2) {
    throw new Error('CURRENTNESS_FULL_COMPARE_NOT_COMPLETE');
  }
  requiredSheets.forEach(required => {
    const expected = evidenceSheetRows.find(sheet => sheet.name === required.name);
    const matches = comparison.sheets.filter(sheet => sheet && sheet.name === required.name);
    if (matches.length !== 1 ||
        !Number.isSafeInteger(matches[0].rows) ||
        matches[0].rows !== expected.rows ||
        !Number.isSafeInteger(matches[0].comparedRows) ||
        matches[0].comparedRows !== expected.rows) {
      throw new Error('CURRENTNESS_FULL_COMPARE_SHEET_SUMMARY_INVALID');
    }
  });

  // The existing adapter create helper takes its own short lock and rechecks
  // MAINTENANCE_READY + zero blockers. This second snapshot is an early
  // rejection only; it does not replace that atomic check.
  const finalGate = deps.readGateSnapshot();
  assertGateReady(finalGate, 'BEFORE_RECORD');
  if (String(finalGate.generation || '') !== String(initialGate.generation || '')) {
    throw new Error('CURRENTNESS_GATE_CHANGED_DURING_COMPARE');
  }

  const bindingCurrentness={
    sentinelStart:String(comparison.sentinelStart),
    sentinelEnd:String(comparison.sentinelEnd),
    rowsCompared:comparison.rowsCompared,
    batchesCompared:comparison.batchesCompared,
    sheets:comparison.sheets.map(s=>({
      name:String(s.name),rows:s.rows,comparedRows:s.comparedRows
    }))
  };
  const boundPayload=mantulGateOperationEvidenceBindingPayload_(
    String(evidence.source.id),backupId,String(evidence.manifestFingerprint),bindingCurrentness
  );
  const boundFingerprint = String(deps.digest(boundPayload) || '');
  if (!/^[a-f0-9]{64}$/i.test(boundFingerprint)) {
    throw new Error('CURRENTNESS_BOUND_FINGERPRINT_INVALID');
  }

  // Build adapter input from server-read evidence only. The callback must be
  // the existing locked mantulGateCreateOperationEvidenceWithDeps_ wrapper.
  const recordInput = {
    sourceId:String(evidence.source.id),
    targetId:String(evidence.source.id),
    backupId:backupId,
    backupEvidence:Object.assign({}, evidence, {
      currentness:{
        verified:true,bindingFingerprint:boundFingerprint,
        rowsCompared:comparison.rowsCompared,
        batchesCompared:comparison.batchesCompared,
        sentinelStart:String(comparison.sentinelStart),
        sentinelEnd:String(comparison.sentinelEnd),
        sheets:comparison.sheets
      }
    })
  };
  const created = deps.createOperationEvidence(recordInput,initialGate.generation);
  if (!created || created.ok !== true || created.created !== true ||
      !created.record || created.record.backupId !== backupId ||
      created.record.currentnessBindingFingerprint !== boundFingerprint ||
      created.gateTransitionAllowed !== false ||
      created.productionMutationAllowed !== false) {
    throw new Error('CURRENTNESS_OPERATION_EVIDENCE_CREATE_UNCONFIRMED');
  }
  return {
    ok:true,created:true,readOnly:false,
    operationId:created.record.operationId,
    sourceId:String(evidence.source.id),backupId:backupId,
    rowsCompared:comparison.rowsCompared,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:'Fresh server-read backup evidence was full-cell compared and bound to one operation record. No gate transition or production mutation occurred.'
  };
}


/**
 * Audited operation-evidence binding lifecycle.
 * Performs a single-slot preflight before the expensive full compare, then
 * re-reads the persisted record after the locked creator returns. The only
 * mutation is the operation record in Script Properties plus operational
 * audit rows. It never transitions the gate or writes production spreadsheets.
 */
function mantulProdRunAuditedOperationEvidenceBindingWithDeps_(deps, backupSpreadsheetId) {
  if (typeof backupSpreadsheetId !== 'string' || !backupSpreadsheetId.trim())
    throw new Error('CURRENTNESS_BACKUP_ID_REQUIRED');
  if (!deps || !deps.operatorDeps || typeof deps.bindOperationEvidence !== 'function' ||
      typeof deps.readOperationEvidence !== 'function')
    throw new Error('CURRENTNESS_OPERATION_BINDING_LIFECYCLE_DEPENDENCIES_INVALID');

  const action = 'BIND_BACKUP_EVIDENCE';
  const request = {
    action:action,
    reason:'Bind freshly verified backup and complete currentness comparison to the single maintenance operation evidence record.'
  };
  return mantulGateRunAuthorizedMutationWithDeps_(
    deps.operatorDeps, request, action, () => {
      const prior = deps.readOperationEvidence();
      if (!prior || prior.ok !== true)
        throw new Error('CURRENTNESS_OPERATION_EVIDENCE_PREFLIGHT_FAILED');
      if (prior.exists === true)
        throw new Error('MAINTENANCE_OPERATION_EVIDENCE_SLOT_OCCUPIED');

      let bound;
      try {
        bound = deps.bindOperationEvidence(backupSpreadsheetId.trim());
      } catch (err) {
        // Best-effort ambiguity check. A write/readback failure must not be
        // blindly retried if the single slot may already have been populated.
        try {
          const afterError = deps.readOperationEvidence();
          if (afterError && afterError.exists === true) {
            err.operationMayHaveMutated = true;
            err.operationId = afterError.record && afterError.record.operationId || null;
          }
        } catch (readError) {
          err.operationMayHaveMutated = true;
          err.operationEvidenceStateUncertain = true;
        }
        throw err;
      }
      if (!bound || bound.ok !== true || bound.created !== true ||
          typeof bound.operationId !== 'string' || !bound.operationId)
        throw new Error('CURRENTNESS_OPERATION_EVIDENCE_BINDING_UNCONFIRMED');

      const confirmed = deps.readOperationEvidence();
      if (!confirmed || confirmed.ok !== true || confirmed.exists !== true ||
          !confirmed.record || confirmed.record.operationId !== bound.operationId ||
          confirmed.record.backupId !== backupSpreadsheetId.trim()) {
        const error = new Error('CURRENTNESS_OPERATION_EVIDENCE_READBACK_MISMATCH');
        error.operationMayHaveMutated = true;
        error.operationId = bound.operationId;
        throw error;
      }
      return {
        ok:true,created:true,action:action,
        operationId:bound.operationId,
        record:confirmed.record,
        gateTransitionAllowed:false,productionMutationAllowed:false
      };
    }
  );
}

/**
 * Runtime dependency composition for the audited editor entrypoint.
 * Spreadsheet/Drive access remains lazy: the orchestration's first action is
 * a locked gate snapshot, and the existing-record preflight touches only
 * Script Properties. All source/backup readers are server-pinned.
 */
function mantulProdOperationEvidenceRuntimeDeps_() {
  const sourceId = MANTUL_PROD_BACKUP_SOURCE_ID_;
  const backupId = '1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc';
  let source = null, backup = null;
  const ensureOpened = () => {
    if (!source) source = mantulProdBackupSource_();
    if (!backup) {
      backup = SpreadsheetApp.openById(backupId);
      if (backup.getId() !== backupId)
        throw new Error('CURRENTNESS_BACKUP_IDENTITY_MISMATCH');
    }
  };
  const gateDeps = {
    props:PropertiesService.getScriptProperties(),
    lockFactory:() => LockService.getScriptLock()
  };
  const evidenceDeps = {
    sourceId:sourceId,specs:MANTUL_PROD_BACKUP_SPECS_,
    openBackup:id => {
      if (id !== backupId) throw new Error('CURRENTNESS_BACKUP_IDENTITY_MISMATCH');
      ensureOpened();
      return {id:backup.getId(),name:backup.getName(),spreadsheet:backup};
    },
    readManifest:item => mantulProdBackupReadManifest_(item.spreadsheet),
    getSourceRevision:() => mantulProdBackupRevision_(),
    readBackupSheetMeta:(item,name) => {
      const sh=item.spreadsheet.getSheetByName(name);
      if(!sh)return null;
      return {sheetId:sh.getSheetId(),lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn(),
        headers:sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(String)};
    },
    readSourceSheetMeta:name => {
      ensureOpened();
      const sh=source.getSheetByName(name);
      if(!sh)return null;
      return {sheetId:sh.getSheetId(),lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn(),
        headers:sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(String)};
    },
    digest:payload => mantulGateSha256Hex_(payload)
  };
  const getDriveStamp = id => String(DriveApp.getFileById(id).getLastUpdated().getTime());
  const currentnessDeps = {
    getSentinel:() => [
      mantulProdBackupRevision_(),getDriveStamp(sourceId),getDriveStamp(backupId)
    ].join('|'),
    readSheetMeta:(role,id,name) => {
      ensureOpened();
      const ss=role==='SOURCE'?source:backup;
      const sh=ss.getSheetByName(name);
      if(!sh)return null;
      return {sheetId:sh.getSheetId(),lastRow:sh.getLastRow(),
        lastColumn:sh.getLastColumn(),
        headers:sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(String)};
    },
    readRows:(role,id,name,start,count,width) => {
      ensureOpened();
      const ss=role==='SOURCE'?source:backup;
      const sh=ss.getSheetByName(name);
      if(!sh)throw new Error('CURRENTNESS_RUNTIME_SHEET_MISSING:'+name);
      return sh.getRange(start,1,count,width).getValues();
    }
  };
  const gateRuntimeDeps = mantulGateRuntimeDeps_();
  gateRuntimeDeps.expectedSourceId = sourceId;
  gateRuntimeDeps.digest = payload => mantulGateSha256Hex_(payload);
  const orchestration = {
    expectedSourceId:sourceId,
    readGateSnapshot:() => mantulGateEvidenceSnapshotWithDeps_(gateDeps),
    readEvidence:id => {
      if(id!==backupId)throw new Error('CURRENTNESS_BACKUP_IDENTITY_MISMATCH');
      ensureOpened();
      return mantulProdBackupReadVerifiedEvidenceWithDeps_(evidenceDeps,id);
    },
    compareCurrentness:req => mantulProdCurrentnessCompareWithDeps_(currentnessDeps,{
      sourceId:req.sourceId,backupId:req.backupId,
      specs:MANTUL_PROD_BACKUP_SPECS_,
      expectedSheets:req.evidence.sheets.map(sheet=>({
        name:sheet.name,sourceSheetId:sheet.sourceSheetId,
        backupSheetId:sheet.backupSheetId,lastRow:sheet.lastRow,
        lastColumn:sheet.lastColumn,dataRows:sheet.rows
      })),
      batchRows:MANTUL_PROD_BACKUP_BATCH_ROWS_
    }),
    digest:payload => mantulGateSha256Hex_(payload),
    createOperationEvidence:(input,generation) =>
      mantulGateCreateOperationEvidenceWithDeps_(gateRuntimeDeps,input,generation)
  };
  return {
    operatorDeps:mantulGateOperatorRuntimeDeps_(),
    bindOperationEvidence:id => mantulProdBindCurrentBackupEvidenceWithDeps_(orchestration,id),
    readOperationEvidence:() => mantulGateReadOperationEvidenceWithDeps_(gateRuntimeDeps)
  };
}

/**
 * Explicit editor-only production entrypoint. It is audited as
 * BIND_BACKUP_EVIDENCE. It creates one Script Properties record and audit rows;
 * it does not modify FACT sheets, gate phase, imports, caches, triggers or deploy.
 */
function runMantulBindProductionBackupEvidence() {
  const backupId = '1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc';
  const result = mantulProdRunAuditedOperationEvidenceBindingWithDeps_(
    mantulProdOperationEvidenceRuntimeDeps_(), backupId);
  const report = {
    ok:result.ok===true,
    action:result.action,
    auditEventId:result.eventId,
    actor:result.actor,
    auditOutcomeRecorded:result.audited===true,
    operationId:result.result && result.result.operationId || null,
    backupId:result.result && result.result.record && result.result.record.backupId || backupId,
    rowsCompared:result.result && result.result.record && result.result.record.currentness &&
      result.result.record.currentness.rowsCompared || null,
    gateTransitionAllowed:false,
    productionMutationAllowed:false,
    message:'Operation Evidence bound through a fresh server-side full-cell compare. Only Script Properties and operational audit ledger were written; no production spreadsheet or gate transition was performed.'
  };
  Logger.log('MANTUL AUDITED OPERATION EVIDENCE BINDING\\n'+JSON.stringify(report,null,2));
  return report;
}

/** Fake-only tests for audited operation-evidence binding lifecycle. */
function testMantulProductionOperationEvidenceBindingLifecycle() {
  let tests=0,failures=[];
  const check=(name,fn)=>{
    tests++;
    try{if(fn()!==true)failures.push(name);}
    catch(err){failures.push(name+':'+String(err&&err.message||err));}
  };
  function make() {
    const state={record:null,bindCalls:0,audit:[],auditFailOn:null};
    const operatorDeps={
      getActorEmail:()=>'operator@example.com',
      getAllowedEmails:()=>['operator@example.com'],
      now:()=>1764800000000,
      newId:()=> 'AUDIT-EVENT-1',
      appendAudit:event=>{
        state.audit.push(event);
        if(state.auditFailOn===event.event)throw new Error('FAKE_AUDIT_FAILURE');
        return {ok:true,acknowledged:true};
      }
    };
    return {state:state,deps:{
      operatorDeps:operatorDeps,
      bindOperationEvidence:id=>{
        state.bindCalls++;
        state.record={operationId:'OP-1',backupId:id,
          currentness:{rowsCompared:216907}};
        return {ok:true,created:true,operationId:'OP-1'};
      },
      readOperationEvidence:()=>({ok:true,exists:!!state.record,record:state.record})
    }};
  }
  check('AUDITED_BIND_SUCCESS',()=>{
    const x=make();
    const out=mantulProdRunAuditedOperationEvidenceBindingWithDeps_(x.deps,'BACKUP-1');
    return out.ok&&out.action==='BIND_BACKUP_EVIDENCE'&&out.result.operationId==='OP-1'&&
      x.state.bindCalls===1&&
      x.state.audit.some(e=>e.event==='OPERATOR_ACTION_STARTED'&&e.outcome==='STARTED')&&
      x.state.audit.some(e=>e.event==='OPERATOR_ACTION_SUCCEEDED'&&e.outcome==='SUCCEEDED');
  });
  check('OCCUPIED_SLOT_STOPS_BEFORE_COMPARE',()=>{
    const x=make();x.state.record={operationId:'EXISTING',backupId:'BACKUP-1'};
    try{mantulProdRunAuditedOperationEvidenceBindingWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='MAINTENANCE_OPERATION_EVIDENCE_SLOT_OCCUPIED'&&
      x.state.bindCalls===0&&x.state.audit.some(v=>v.event==='OPERATOR_ACTION_FAILED');}
  });
  check('AUDIT_START_FAILURE_STOPS_BEFORE_COMPARE',()=>{
    const x=make();x.state.auditFailOn='OPERATOR_ACTION_STARTED';
    try{mantulProdRunAuditedOperationEvidenceBindingWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='MAINTENANCE_GATE_OPERATOR_START_AUDIT_WRITE_FAILED'&&
      x.state.bindCalls===0;}
  });
  check('BIND_FAILURE_AUDITED',()=>{
    const x=make();x.deps.bindOperationEvidence=()=>{throw new Error('FAKE_COMPARE_FAILURE');};
    try{mantulProdRunAuditedOperationEvidenceBindingWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='FAKE_COMPARE_FAILURE'&&
      x.state.audit.some(v=>v.event==='OPERATOR_ACTION_FAILED'&&v.outcome==='FAILED');}
  });
  check('AMBIGUOUS_WRITE_MARKED_DO_NOT_RETRY',()=>{
    const x=make();x.deps.bindOperationEvidence=()=>{x.state.record={
      operationId:'OP-PARTIAL',backupId:'BACKUP-1'};throw new Error('FAKE_WRITE_READBACK_FAILURE');};
    try{mantulProdRunAuditedOperationEvidenceBindingWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.operationMayHaveMutated===true&&e.operationId==='OP-PARTIAL'&&
      x.state.audit.some(v=>v.event==='OPERATOR_ACTION_FAILED');}
  });
  check('AUDIT_TERMINAL_FAILURE_REPORTS_COMPLETED_OPERATION',()=>{
    const x=make();x.state.auditFailOn='OPERATOR_ACTION_SUCCEEDED';
    try{mantulProdRunAuditedOperationEvidenceBindingWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.operationCompleted===true&&!!x.state.record&&x.state.bindCalls===1;}
  });
  check('INVALID_BACKUP_ID_REJECTED',()=>{
    const x=make();
    try{mantulProdRunAuditedOperationEvidenceBindingWithDeps_(x.deps,{});return false;}
    catch(e){return e.message==='CURRENTNESS_BACKUP_ID_REQUIRED'&&x.state.audit.length===0;}
  });
  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    operationEvidenceCreated:false,gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Fake audited operation-evidence binding lifecycle tests passed. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'
      : 'Fake audited operation-evidence binding lifecycle tests found failures. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'};
  Logger.log('MANTUL PRODUCTION OPERATION EVIDENCE BINDING LIFECYCLE TEST\\n'+JSON.stringify(report,null,2));
  return report;
}


/** Fake-only orchestration tests; all services are injected in-memory fakes. */
function testMantulProductionCurrentnessOrchestration() {
  let tests=0,failures=[];
  function check(name,fn) {
    tests++;
    try {if(fn()!==true)failures.push(name);}
    catch(err){failures.push(name+':'+String(err&&err.message||err));}
  }
  function make() {
    const state={gate:{phase:'MAINTENANCE_READY',activeLeases:0,activeSessions:0,
      beginFailure:false,legacyImportActive:false,generation:'G1'},
      evidenceReads:0,compareCalls:0,createCalls:0,lastInput:null};
    const evidence={
      ok:true,readOnly:true,operationBinding:null,
      evidenceStatus:'BACKUP_CELL_VERIFY_PASS_CURRENT_SOURCE_REVISION_MATCH',
      fingerprintStrength:'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED',
      manifestFingerprint:'a'.repeat(64),source:{id:'SOURCE-1',revision:'REV-1'},
      backup:{id:'BACKUP-1',name:'Verified backup'},gateTransitionAllowed:false,
      sheets:[{name:'P2_OUTLET_FACT',kind:'P2',rows:3,verifiedRows:3},
        {name:'P34_EVENT_FACT',kind:'P34',rows:4,verifiedRows:4}]
    };
    const comparison={ok:true,complete:true,readOnly:true,evidenceUsable:false,
      gateTransitionAllowed:false,productionMutationAllowed:false,
      sourceId:'SOURCE-1',backupId:'BACKUP-1',
      sentinelStart:'REV-1|DRIVE-1',sentinelEnd:'REV-1|DRIVE-1',
      rowsCompared:7,batchesCompared:3,
      sheets:[{name:'P2_OUTLET_FACT',rows:3,comparedRows:3},
        {name:'P34_EVENT_FACT',rows:4,comparedRows:4}]};
    const deps={
      readGateSnapshot:()=>Object.assign({},state.gate),
      readEvidence:id=>{state.evidenceReads++;return id==='BACKUP-1'?evidence:null;},
      compareCurrentness:req=>{state.compareCalls++;return comparison;},
      digest:()=> 'b'.repeat(64),
      createOperationEvidence:(input,expectedGeneration)=>{
        state.createCalls++;state.lastInput=input;state.expectedGeneration=expectedGeneration;
        return {ok:true,created:true,record:{operationId:'OP-1',
          backupId:input.backupId,
          manifestFingerprint:input.backupEvidence.manifestFingerprint,
          currentnessBindingFingerprint:input.backupEvidence.currentness.bindingFingerprint},
          gateTransitionAllowed:false,productionMutationAllowed:false};
      }
    };
    return {state:state,deps:deps,evidence:evidence,comparison:comparison};
  }

  check('SERVER_READ_COMPARE_AND_BIND_SUCCESS',()=>{
    const x=make(),out=mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');
    return out.ok&&out.created&&out.operationId==='OP-1'&&
      x.state.evidenceReads===1&&x.state.compareCalls===1&&x.state.createCalls===1&&
      x.state.lastInput.sourceId==='SOURCE-1'&&
      x.state.lastInput.backupEvidence.currentness.verified===true&&
      x.state.lastInput.backupEvidence.manifestFingerprint==='a'.repeat(64)&&
      x.state.lastInput.backupEvidence.currentness.bindingFingerprint==='b'.repeat(64)&&
      x.state.expectedGeneration==='G1'&&
      out.gateTransitionAllowed===false&&out.productionMutationAllowed===false;
  });
  check('MISSING_BACKUP_ID_REJECTED',()=>{
    const x=make();try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'');return false;}
    catch(e){return e.message==='CURRENTNESS_BACKUP_ID_REQUIRED';}
  });
  check('MISSING_GATE_GENERATION_REJECTED',()=>{
    const x=make();delete x.state.gate.generation;
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_GATE_BLOCKED_BEFORE_COMPARE'&&x.state.compareCalls===0;}
  });
  check('GATE_BLOCKED_BEFORE_COMPARE',()=>{
    const x=make();x.state.gate.activeLeases=1;
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_GATE_BLOCKED_BEFORE_COMPARE'&&x.state.compareCalls===0;}
  });
  check('CLIENT_EVIDENCE_NOT_AN_INPUT',()=>{
    const x=make();
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,{backupSpreadsheetId:'BACKUP-1',evidence:x.evidence});return false;}
    catch(e){return e.message==='CURRENTNESS_BACKUP_ID_REQUIRED'&&x.state.evidenceReads===0;}
  });
  check('INCOMPLETE_COMPARE_REJECTED',()=>{
    const x=make();x.comparison.complete=false;
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_FULL_COMPARE_NOT_COMPLETE'&&x.state.createCalls===0;}
  });
  check('SENTINEL_DRIFT_REJECTED',()=>{
    const x=make();x.comparison.sentinelEnd='REV-2';
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_FULL_COMPARE_NOT_COMPLETE'&&x.state.createCalls===0;}
  });
  check('INCOMPLETE_SHEET_SUMMARY_REJECTED',()=>{
    const x=make();x.comparison.sheets[1].comparedRows=3;
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_FULL_COMPARE_SHEET_SUMMARY_INVALID'&&x.state.createCalls===0;}
  });
  check('INVALID_BATCH_COUNT_REJECTED',()=>{
    const x=make();x.comparison.batchesCompared=0;
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_FULL_COMPARE_NOT_COMPLETE'&&x.state.createCalls===0;}
  });
  check('GATE_BLOCKED_AFTER_COMPARE',()=>{
    const x=make();let reads=0;
    x.deps.readGateSnapshot=()=>{reads++;const g=Object.assign({},x.state.gate);
      if(reads===2)g.activeSessions=1;return g;};
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_GATE_BLOCKED_BEFORE_RECORD'&&x.state.createCalls===0;}
  });
  check('GATE_GENERATION_DRIFT_REJECTED',()=>{
    const x=make();let reads=0;
    x.deps.readGateSnapshot=()=>{reads++;const g=Object.assign({},x.state.gate);
      if(reads===2)g.generation='G2';return g;};
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_GATE_CHANGED_DURING_COMPARE'&&x.state.createCalls===0;}
  });
  check('RECORD_WRITE_UNCONFIRMED_REJECTED',()=>{
    const x=make();x.deps.createOperationEvidence=()=>({ok:false,created:false});
    try{mantulProdBindCurrentBackupEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_OPERATION_EVIDENCE_CREATE_UNCONFIRMED';}
  });
  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Fake server-side currentness orchestration tests passed. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'
      : 'Fake server-side currentness orchestration tests found failures. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'};
  Logger.log('MANTUL PRODUCTION CURRENTNESS ORCHESTRATION TEST\\n'+JSON.stringify(report,null,2));
  return report;
}


/**
 * READ-ONLY orchestration for backup/currentness diagnostics.
 * This deliberately stops before Operation Evidence creation. It accepts
 * only a backup ID; every evidence item and sheet locator is freshly read
 * from the pinned server-side source and backup manifest.
 */
function mantulProdInspectCurrentBackupReadinessWithDeps_(deps, backupSpreadsheetId) {
  if (typeof backupSpreadsheetId !== 'string' || !backupSpreadsheetId.trim())
    throw new Error('CURRENTNESS_BACKUP_ID_REQUIRED');
  const backupId=backupSpreadsheetId.trim();
  if(!deps||typeof deps.readGateSnapshot!=='function'||
     typeof deps.readEvidence!=='function'||typeof deps.compareCurrentness!=='function'||
     typeof deps.expectedSourceId!=='string'||!deps.expectedSourceId)
    throw new Error('CURRENTNESS_READ_ONLY_DEPENDENCIES_INVALID');

  function assertReady(gate,stage) {
    if(!gate||gate.phase!=='MAINTENANCE_READY'||
       gate.activeLeases!==0||gate.activeSessions!==0||
       gate.beginFailure!==false||gate.legacyImportActive!==false||
       typeof gate.generation!=='string'||!gate.generation.trim()||
       gate.readOnly!==true||gate.gateTransitionAllowed!==false||
       gate.productionMutationAllowed!==false)
      throw new Error('CURRENTNESS_READ_ONLY_GATE_BLOCKED_'+stage);
  }

  const initialGate=deps.readGateSnapshot();
  assertReady(initialGate,'BEFORE_COMPARE');
  const evidence=deps.readEvidence(backupId);
  if(!evidence||evidence.ok!==true||evidence.readOnly!==true||
     evidence.operationBinding!==null||evidence.gateTransitionAllowed!==false||
     !evidence.source||evidence.source.id!==deps.expectedSourceId||
     !evidence.backup||evidence.backup.id!==backupId||
     evidence.fingerprintStrength!=='CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED'||
     !/^[a-f0-9]{64}$/i.test(String(evidence.manifestFingerprint||''))||
     !Array.isArray(evidence.sheets)||evidence.sheets.length!==2)
    throw new Error('CURRENTNESS_READ_ONLY_BACKUP_EVIDENCE_INVALID');

  const specs=MANTUL_PROD_BACKUP_SPECS_;
  const required=['P2_OUTLET_FACT','P34_EVENT_FACT'];
  const expectedSheets=required.map(name=>{
    const matches=evidence.sheets.filter(x=>x&&x.name===name);
    const spec=specs.find(x=>x.name===name);
    if(matches.length!==1||!spec)throw new Error('CURRENTNESS_READ_ONLY_SHEET_SET_INVALID');
    const item=matches[0];
    if(item.kind!==spec.kind||!Number.isSafeInteger(item.rows)||item.rows<1||
       item.verifiedRows!==item.rows||item.columns!==spec.headers.length||
       item.lastColumn!==spec.headers.length||!Number.isSafeInteger(item.lastRow)||
       item.lastRow!==item.rows+1||!Number.isSafeInteger(item.sourceSheetId)||
       !Number.isSafeInteger(item.backupSheetId)||item.sourceSheetId<1||
       item.backupSheetId<1||
       JSON.stringify(item.headers)!==JSON.stringify(spec.headers))
      throw new Error('CURRENTNESS_READ_ONLY_SHEET_METADATA_INVALID:'+name);
    return {
      name:name,sourceSheetId:item.sourceSheetId,backupSheetId:item.backupSheetId,
      lastRow:item.lastRow,lastColumn:item.lastColumn,dataRows:item.rows
    };
  });

  const comparison=deps.compareCurrentness({
    sourceId:deps.expectedSourceId,backupId:backupId,
    specs:specs,expectedSheets:expectedSheets,batchRows:500
  });
  const totalRows=expectedSheets.reduce((n,x)=>n+x.dataRows,0);
  if(!comparison||comparison.ok!==true||comparison.complete!==true||
     comparison.readOnly!==true||comparison.evidenceUsable!==false||
     comparison.gateTransitionAllowed!==false||comparison.productionMutationAllowed!==false||
     comparison.sourceId!==deps.expectedSourceId||comparison.backupId!==backupId||
     typeof comparison.sentinelStart!=='string'||!comparison.sentinelStart.trim()||
     comparison.sentinelStart!==comparison.sentinelEnd||
     comparison.rowsCompared!==totalRows||
     !Number.isSafeInteger(comparison.batchesCompared)||comparison.batchesCompared<1||
     !Array.isArray(comparison.sheets)||comparison.sheets.length!==2)
    throw new Error('CURRENTNESS_READ_ONLY_FULL_COMPARE_INCOMPLETE');
  required.forEach(name=>{
    const expected=expectedSheets.find(x=>x.name===name);
    const found=comparison.sheets.filter(x=>x&&x.name===name);
    if(found.length!==1||found[0].rows!==expected.dataRows||
       found[0].comparedRows!==expected.dataRows)
      throw new Error('CURRENTNESS_READ_ONLY_COMPARE_SHEET_INVALID:'+name);
  });

  const finalGate=deps.readGateSnapshot();
  assertReady(finalGate,'AFTER_COMPARE');
  if(finalGate.generation!==initialGate.generation)
    throw new Error('CURRENTNESS_READ_ONLY_GATE_GENERATION_CHANGED');

  return {
    ok:true,ready:true,readOnly:true,evidenceUsable:false,
    sourceId:deps.expectedSourceId,backupId:backupId,
    manifestFingerprint:evidence.manifestFingerprint,
    fingerprintStrength:'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED',
    rowsCompared:comparison.rowsCompared,batchesCompared:comparison.batchesCompared,
    sentinelStart:comparison.sentinelStart,sentinelEnd:comparison.sentinelEnd,
    gateGeneration:initialGate.generation,
    sheets:comparison.sheets,
    operationEvidenceCreated:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:'Read-only backup/currentness diagnostic passed for this invocation. No operation record, audit entry, gate transition, or production mutation was performed. Sentinels are drift detectors, not an atomic snapshot.'
  };
}

/**
 * Editor-invoked server-side diagnostic only. Not called by doGet, RPC,
 * menus, triggers, or client code. No writes, operation-record creation,
 * audit writes, gate transitions, cache changes, or trigger changes.
 */
function inspectMantulProductionBackupCurrentnessReadOnly(backupSpreadsheetId) {
  if(typeof backupSpreadsheetId!=='string'||!backupSpreadsheetId.trim())
    throw new Error('CURRENTNESS_BACKUP_ID_REQUIRED');
  const sourceId=MANTUL_PROD_BACKUP_SOURCE_ID_;
  const backupId=backupSpreadsheetId.trim();
  if(backupId===sourceId)throw new Error('CURRENTNESS_BACKUP_ID_REQUIRED');

  // Defer all spreadsheet opens until after the first locked gate snapshot
  // has admitted the read-only inspection.
  let source=null,backup=null;
  const ensureOpened=()=>{
    if(!source)source=mantulProdBackupSource_();
    if(!backup) {
      backup=SpreadsheetApp.openById(backupId);
      if(backup.getId()!==backupId)throw new Error('CURRENTNESS_BACKUP_IDENTITY_MISMATCH');
    }
  };
  const evidenceDeps={
    sourceId:sourceId,specs:MANTUL_PROD_BACKUP_SPECS_,
    openBackup:id=>{
      ensureOpened();
      return {id:backup.getId(),name:backup.getName(),spreadsheet:backup};
    },
    readManifest:item=>mantulProdBackupReadManifest_(item.spreadsheet),
    getSourceRevision:()=>mantulProdBackupRevision_(),
    readBackupSheetMeta:(item,name)=>{
      const sh=item.spreadsheet.getSheetByName(name);if(!sh)return null;
      return {sheetId:sh.getSheetId(),lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn(),
        headers:sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(String)};
    },
    readSourceSheetMeta:name=>{
      ensureOpened();
      const sh=source.getSheetByName(name);if(!sh)return null;
      return {sheetId:sh.getSheetId(),lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn(),
        headers:sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(String)};
    },
    digest:payload=>mantulGateSha256Hex_(payload)
  };
  const gateDeps={
    props:PropertiesService.getScriptProperties(),
    lockFactory:()=>LockService.getScriptLock()
  };
  const getDriveStamp=id=>{
    const file=DriveApp.getFileById(id);
    return String(file.getLastUpdated().getTime());
  };
  const currentnessDeps={
    getSentinel:()=>[
      mantulProdBackupRevision_(),
      getDriveStamp(sourceId),
      getDriveStamp(backupId)
    ].join('|'),
    readSheetMeta:(role,id,name)=>{
      ensureOpened();
      const ss=role==='SOURCE'?source:backup;
      const sh=ss.getSheetByName(name);if(!sh)return null;
      return {sheetId:sh.getSheetId(),lastRow:sh.getLastRow(),
        lastColumn:sh.getLastColumn(),
        headers:sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(String)};
    },
    readRows:(role,id,name,start,count,width)=>{
      ensureOpened();
      const ss=role==='SOURCE'?source:backup;
      const sh=ss.getSheetByName(name);
      if(!sh)throw new Error('CURRENTNESS_RUNTIME_SHEET_MISSING:'+name);
      return sh.getRange(start,1,count,width).getValues();
    }
  };
  const deps={
    expectedSourceId:sourceId,
    readGateSnapshot:()=>mantulGateEvidenceSnapshotWithDeps_(gateDeps),
    readEvidence:id=>{
      ensureOpened();
      return mantulProdBackupReadVerifiedEvidenceWithDeps_(evidenceDeps,id);
    },
    compareCurrentness:req=>mantulProdCurrentnessCompareWithDeps_(currentnessDeps,{
      sourceId:req.sourceId,backupId:req.backupId,
      specs:req.specs,expectedSheets:req.expectedSheets,batchRows:MANTUL_PROD_BACKUP_BATCH_ROWS_
    })
  };
  const result=mantulProdInspectCurrentBackupReadinessWithDeps_(deps,backupId);
  Logger.log('MANTUL PRODUCTION BACKUP CURRENTNESS READ-ONLY\\n'+JSON.stringify(result,null,2));
  return result;
}

/** Fake-only tests for read-only orchestration; no runtime services are touched. */
function testMantulProductionBackupCurrentnessReadOnlyAdapter() {
  const state={gateReads:0,evidenceReads:0,compareCalls:0,gate:{
    phase:'MAINTENANCE_READY',activeLeases:0,activeSessions:0,
    beginFailure:false,legacyImportActive:false,generation:'GEN-1',
    readOnly:true,gateTransitionAllowed:false,productionMutationAllowed:false
  }};
  const evidence={ok:true,readOnly:true,operationBinding:null,gateTransitionAllowed:false,
    source:{id:'SOURCE-1'},backup:{id:'BACKUP-1'},
    manifestFingerprint:'a'.repeat(64),
    fingerprintStrength:'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED',
    sheets:[
      {name:'P2_OUTLET_FACT',kind:'P2',rows:2,verifiedRows:2,columns:16,lastColumn:16,
       lastRow:3,sourceSheetId:11,backupSheetId:21,headers:MANTUL_PROD_BACKUP_SPECS_[0].headers.slice()},
      {name:'P34_EVENT_FACT',kind:'P34',rows:3,verifiedRows:3,columns:19,lastColumn:19,
       lastRow:4,sourceSheetId:12,backupSheetId:22,headers:MANTUL_PROD_BACKUP_SPECS_[1].headers.slice()}
    ]};
  const comparison={ok:true,complete:true,readOnly:true,evidenceUsable:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    sourceId:'SOURCE-1',backupId:'BACKUP-1',
    sentinelStart:'REV|SRC-1|BAK-1',sentinelEnd:'REV|SRC-1|BAK-1',
    rowsCompared:5,batchesCompared:2,
    sheets:[{name:'P2_OUTLET_FACT',rows:2,comparedRows:2},
      {name:'P34_EVENT_FACT',rows:3,comparedRows:3}]};
  const deps={expectedSourceId:'SOURCE-1',
    readGateSnapshot:()=>{state.gateReads++;return Object.assign({},state.gate);},
    readEvidence:id=>{state.evidenceReads++;return id==='BACKUP-1'?evidence:null;},
    compareCurrentness:req=>{state.compareCalls++;state.compareRequest=req;return comparison;}
  };
  let tests=0,failures=[];
  const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}
    catch(e){failures.push(name+':'+String(e&&e.message||e));}};
  const reset=()=>{state.gateReads=0;state.evidenceReads=0;state.compareCalls=0;
    state.gate=Object.assign({},state.gate,{generation:'GEN-1',phase:'MAINTENANCE_READY',
      activeLeases:0,activeSessions:0,beginFailure:false,legacyImportActive:false});
    comparison.ok=true;comparison.complete=true;comparison.sentinelEnd=comparison.sentinelStart;
    comparison.rowsCompared=5;comparison.sheets[1].comparedRows=3;};
  check('READ_ONLY_SUCCESS_NO_RECORD_OR_GATE_MUTATION',()=>{
    reset();const out=mantulProdInspectCurrentBackupReadinessWithDeps_(deps,'BACKUP-1');
    return out.ok&&out.ready&&out.readOnly&&out.evidenceUsable===false&&
      out.operationEvidenceCreated===false&&out.gateTransitionAllowed===false&&
      out.productionMutationAllowed===false&&state.gateReads===2&&
      state.evidenceReads===1&&state.compareCalls===1&&
      state.compareRequest.expectedSheets[0].sourceSheetId===11;
  });
  check('NON_PRIMITIVE_CLIENT_INPUT_REJECTED',()=>{
    reset();try{mantulProdInspectCurrentBackupReadinessWithDeps_(deps,{id:'BACKUP-1'});return false;}
    catch(e){return e.message==='CURRENTNESS_BACKUP_ID_REQUIRED'&&state.evidenceReads===0;}
  });
  check('GATE_BLOCKED_BEFORE_EVIDENCE_READ',()=>{
    reset();state.gate.activeLeases=1;
    try{mantulProdInspectCurrentBackupReadinessWithDeps_(deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_READ_ONLY_GATE_BLOCKED_BEFORE_COMPARE'&&state.evidenceReads===0;}
  });
  check('GATE_GENERATION_DRIFT_AFTER_COMPARE_REJECTED',()=>{
    reset();deps.readGateSnapshot=()=>{state.gateReads++;const g=Object.assign({},state.gate);
      if(state.gateReads===2)g.generation='GEN-2';return g;};
    try{mantulProdInspectCurrentBackupReadinessWithDeps_(deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_READ_ONLY_GATE_GENERATION_CHANGED';}
    finally{deps.readGateSnapshot=()=>{state.gateReads++;return Object.assign({},state.gate);};}
  });
  check('INCOMPLETE_FULL_COMPARE_REJECTED',()=>{
    reset();comparison.complete=false;
    try{mantulProdInspectCurrentBackupReadinessWithDeps_(deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_READ_ONLY_FULL_COMPARE_INCOMPLETE';}
  });
  check('SENTINEL_DRIFT_REJECTED',()=>{
    reset();comparison.sentinelEnd='CHANGED';
    try{mantulProdInspectCurrentBackupReadinessWithDeps_(deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_READ_ONLY_FULL_COMPARE_INCOMPLETE';}
  });
  check('TAMPERED_MANIFEST_SHEET_LOCATOR_REJECTED',()=>{
    reset();evidence.sheets[0].backupSheetId=0;
    try{mantulProdInspectCurrentBackupReadinessWithDeps_(deps,'BACKUP-1');return false;}
    catch(e){return e.message==='CURRENTNESS_READ_ONLY_SHEET_METADATA_INVALID:P2_OUTLET_FACT';}
    finally{evidence.sheets[0].backupSheetId=21;}
  });
  check('NO_OPERATION_CREATOR_DEPENDENCY_REQUIRED',()=>{
    reset();return typeof deps.createOperationEvidence==='undefined'&&
      typeof deps.createRecord==='undefined';
  });
  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    operationEvidenceCreated:false,gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Fake read-only backup/currentness adapter tests passed. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'
      : 'Fake read-only backup/currentness adapter tests found failures. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'};
  Logger.log('MANTUL PRODUCTION BACKUP CURRENTNESS READ-ONLY ADAPTER TEST\\n'+JSON.stringify(report,null,2));
  return report;
}

/**
 * Operator-friendly editor entrypoint for the one approved read-only backup
 * currentness inspection. The backup ID is pinned server-side so the operator
 * does not need to paste or supply any identifier.
 *
 * SAFETY: This reads the production source and backup FACT sheets in full.
 * Run only during an operational write freeze. It does not create operation
 * evidence, write the audit ledger, transition the gate, or mutate production.
 */
function runMantulProductionBackupCurrentnessInspection() {
  const backupSpreadsheetId = '1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc';
  return inspectMantulProductionBackupCurrentnessReadOnly(backupSpreadsheetId);
}
