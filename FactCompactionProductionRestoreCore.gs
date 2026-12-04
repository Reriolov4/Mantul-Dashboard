/**
 * MANTUL PRODUCTION RESTORE — PURE IN-PLACE PREFLIGHT PLANNER
 *
 * This module contains no Apps Script service adapter and performs no writes.
 * It defines the fail-closed contract for a future production in-place writer.
 * The only implemented operation here is building a read-only plan from
 * server-provided dependencies and the existing Operation Evidence record.
 */

function mantulProdRestoreBuildInPlacePlanWithDeps_(deps) {
  const fail = code => { throw new Error('MANTUL_PROD_RESTORE_PLAN_' + code); };
  if (!deps || typeof deps.readGateSnapshot !== 'function' ||
      typeof deps.readOperationEvidence !== 'function' ||
      typeof deps.validateOperationEvidence !== 'function' ||
      typeof deps.readBackupEvidence !== 'function' ||
      typeof deps.readSourceRevision !== 'function' ||
      typeof deps.getSentinel !== 'function' ||
      typeof deps.readTargetSheetMeta !== 'function' ||
      !Array.isArray(deps.specs) || deps.specs.length !== 2) {
    fail('DEPENDENCIES_INVALID');
  }

  const gateStart = deps.readGateSnapshot();
  const gateReady = gate => gate && gate.ok !== false &&
    gate.phase === 'MAINTENANCE_READY' &&
    typeof gate.generation === 'string' && !!gate.generation.trim() &&
    Number(gate.activeLeases || 0) === 0 &&
    Number(gate.activeSessions || 0) === 0 &&
    gate.beginFailure !== true && gate.legacyImportActive !== true;
  if (!gateReady(gateStart)) fail('GATE_BLOCKED');

  const evidenceResult = deps.readOperationEvidence();
  if (!evidenceResult || evidenceResult.ok !== true ||
      evidenceResult.exists !== true || !evidenceResult.record) {
    fail('OPERATION_EVIDENCE_MISSING');
  }
  const record = evidenceResult.record;
  if (deps.validateOperationEvidence(record) !== true) {
    fail('OPERATION_EVIDENCE_BINDING_INVALID');
  }
  if (record.version !== 2 ||
      record.kind !== 'MANTUL_MAINTENANCE_OPERATION_EVIDENCE' ||
      record.status !== 'BACKUP_EVIDENCE_BOUND' ||
      typeof record.operationId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(record.operationId) ||
      !Number.isSafeInteger(record.createdAt) || record.createdAt <= 0 ||
      !record.sourceId || record.targetId !== record.sourceId ||
      !record.backupId || record.backupId === record.sourceId ||
      typeof record.backupName !== 'string' || !record.backupName.trim() ||
      typeof record.backupVerifiedAt !== 'string' || !isFinite(Date.parse(record.backupVerifiedAt)) ||
      record.fingerprintStrength !== 'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED' ||
      !/^[a-f0-9]{64}$/.test(String(record.manifestFingerprint || '')) ||
      !/^[a-f0-9]{64}$/.test(String(record.currentnessBindingFingerprint || '')) ||
      !record.sourceRevision || !Array.isArray(record.sheets) || record.sheets.length !== 2 ||
      !record.currentness ||
      Object.keys(record.currentness).sort().join('|') !== 'batchesCompared|rowsCompared|sentinelEnd|sentinelStart|sheets' ||
      !Number.isSafeInteger(record.currentness.batchesCompared) || record.currentness.batchesCompared < 1 ||
      !Array.isArray(record.currentness.sheets) || record.currentness.sheets.length !== 2 ||
      record.currentness.sentinelStart !== record.currentness.sentinelEnd ||
      !Number.isSafeInteger(record.currentness.rowsCompared) ||
      record.currentness.rowsCompared < 1 ||
      !record.sheets.every(s => s && typeof s.name === 'string' &&
        ['P2','P34'].includes(s.kind) && Number.isSafeInteger(s.rows) && s.rows > 0 &&
        Number.isSafeInteger(s.verifiedRows) && s.verifiedRows === s.rows) ||
      !record.currentness.sheets.every(s => s && typeof s.name === 'string' &&
        Number.isSafeInteger(s.rows) && s.rows > 0 &&
        Number.isSafeInteger(s.comparedRows) && s.comparedRows === s.rows)) {
    fail('OPERATION_EVIDENCE_INVALID');
  }

  const backup = deps.readBackupEvidence(record.backupId);
  if (!backup || backup.ok !== true ||
      backup.evidenceStatus !== 'BACKUP_CELL_VERIFY_PASS_CURRENT_SOURCE_REVISION_MATCH' ||
      backup.fingerprintStrength !== 'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED' ||
      !backup.source || backup.source.id !== record.sourceId ||
      !backup.backup || backup.backup.id !== record.backupId ||
      backup.manifestFingerprint !== record.manifestFingerprint ||
      backup.source.revision !== record.sourceRevision ||
      !Array.isArray(backup.sheets) || backup.sheets.length !== 2) {
    fail('BACKUP_EVIDENCE_MISMATCH');
  }

  const currentRevision = String(deps.readSourceRevision() || '');
  if (!currentRevision || currentRevision !== record.sourceRevision) {
    fail('SOURCE_REVISION_DRIFT');
  }
  const sentinelStart = String(deps.getSentinel() || '');
  if (!sentinelStart || sentinelStart !== record.currentness.sentinelStart) {
    fail('BOUND_SENTINEL_DRIFT');
  }

  const expectedNames = ['P2_OUTLET_FACT', 'P34_EVENT_FACT'];
  const planSheets = [];
  let totalRows = 0;
  expectedNames.forEach(name => {
    const specMatches = deps.specs.filter(s => s && s.name === name);
    const backupMatches = backup.sheets.filter(s => s && s.name === name);
    const recordMatches = (record.sheets || []).filter(s => s && s.name === name);
    if (specMatches.length !== 1 || backupMatches.length !== 1 ||
        recordMatches.length !== 1) fail('SHEET_SET_INVALID_' + name);

    const spec = specMatches[0];
    const source = backupMatches[0];
    const bound = recordMatches[0];
    const currentnessMatches = record.currentness.sheets.filter(s => s && s.name === name);
    const width = spec.headers.length;
    const lastRow = Number(source.lastRow);
    const dataRows = Number(source.rows);
    const sourceSheetId = Number(source.sourceSheetId);
    const backupSheetId = Number(source.backupSheetId);
    if (!Number.isSafeInteger(width) || width < 1 ||
        !Number.isSafeInteger(lastRow) || lastRow < 2 ||
        !Number.isSafeInteger(dataRows) || dataRows !== lastRow - 1 ||
        !Number.isSafeInteger(sourceSheetId) || sourceSheetId < 1 ||
        !Number.isSafeInteger(backupSheetId) || backupSheetId < 1 ||
        source.kind !== spec.kind || Number(source.lastColumn) !== width ||
        JSON.stringify(source.headers) !== JSON.stringify(spec.headers) ||
        Number(bound.rows) !== dataRows || Number(bound.verifiedRows) !== dataRows ||
        currentnessMatches.length !== 1 ||
        Number(currentnessMatches[0].rows) !== dataRows ||
        Number(currentnessMatches[0].comparedRows) !== dataRows) {
      fail('BACKUP_SHEET_METADATA_INVALID_' + name);
    }

    const target = deps.readTargetSheetMeta(name);
    if (!target || Number(target.sheetId) !== sourceSheetId ||
        !Number.isSafeInteger(Number(target.lastColumn)) ||
        Number(target.lastColumn) < 0 || Number(target.lastColumn) > width ||
        !Number.isSafeInteger(Number(target.lastRow)) || Number(target.lastRow) < 0 ||
        !Number.isSafeInteger(Number(target.maxRows)) ||
        !Number.isSafeInteger(Number(target.maxColumns)) ||
        Number(target.lastRow) > Number(target.maxRows) ||
        Number(target.maxRows) < lastRow ||
        Number(target.maxColumns) < width) {
      fail('IN_PLACE_TARGET_INCOMPATIBLE_' + name);
    }

    planSheets.push({
      name:name,
      kind:String(spec.kind || ''),
      targetSheetId:sourceSheetId,
      backupSheetId:backupSheetId,
      lastRow:lastRow,
      dataRows:dataRows,
      columns:width,
      targetLastRow:Number(target.lastRow),
      targetMaxRows:Number(target.maxRows),
      targetMaxColumns:Number(target.maxColumns),
      clearTailFromRow:Number(target.lastRow) > lastRow ? lastRow + 1 : null,
      writeStartRow:1,
      writeNextRow:1,
      writeEndRow:lastRow,
      additionalGridCells:0
    });
    totalRows += dataRows;
  });

  if (record.currentness.rowsCompared !== totalRows) {
    fail('BOUND_ROW_TOTAL_MISMATCH');
  }
  const sentinelEnd = String(deps.getSentinel() || '');
  if (sentinelEnd !== sentinelStart) fail('SENTINEL_DRIFT_DURING_PLAN');
  const gateEnd = deps.readGateSnapshot();
  if (!gateReady(gateEnd) || gateEnd.generation !== gateStart.generation) {
    fail('GATE_CHANGED_DURING_PLAN');
  }

  return {
    ok:true,
    readOnly:true,
    planOnly:true,
    operationId:record.operationId,
    sourceId:record.sourceId,
    targetId:record.targetId,
    backupId:record.backupId,
    sourceRevision:record.sourceRevision,
    manifestFingerprint:record.manifestFingerprint,
    currentnessBindingFingerprint:record.currentnessBindingFingerprint,
    gateGeneration:gateStart.generation,
    sheets:planSheets,
    totalDataRows:totalRows,
    additionalGridCells:0,
    preservesExistingSheetIds:true,
    createsOrDeletesSheets:false,
    resizesGrid:false,
    gateTransitionAllowed:false,
    productionMutationAllowed:false,
    message:'Read-only in-place restore plan passed. No sheet, property, audit, or gate mutation occurred. This plan is not authorization to start restore.'
  };
}


/** Fake-only contract tests. No Apps Script services or production resources. */
function testMantulProductionRestoreInPlacePlanner() {
  let tests=0,failures=[];
  const check=(name,fn)=>{
    tests++;
    try { if (fn() !== true) failures.push(name); }
    catch (err) { failures.push(name+':'+String(err&&err.message||err)); }
  };
  const specs=[
    {kind:'P2',name:'P2_OUTLET_FACT',headers:['H1','H2']},
    {kind:'P34',name:'P34_EVENT_FACT',headers:['H1','H2','H3']}
  ];
  const record={
    version:2,kind:'MANTUL_MAINTENANCE_OPERATION_EVIDENCE',
    operationId:'OP-RESTORE-1',status:'BACKUP_EVIDENCE_BOUND',createdAt:1796374027324,
    sourceId:'SOURCE-1',targetId:'SOURCE-1',backupId:'BACKUP-1',backupName:'Backup-1',
    sourceRevision:'REV-7',backupVerifiedAt:'2026-12-02T01:09:00.000Z',
    manifestFingerprint:'a'.repeat(64),fingerprintStrength:'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED',
    currentnessBindingFingerprint:'b'.repeat(64),
    currentness:{sentinelStart:'REV-7|SRC-1|BAK-1',sentinelEnd:'REV-7|SRC-1|BAK-1',
      rowsCompared:5,batchesCompared:2,
      sheets:[{name:'P2_OUTLET_FACT',rows:2,comparedRows:2},
        {name:'P34_EVENT_FACT',rows:3,comparedRows:3}]},
    sheets:[
      {name:'P2_OUTLET_FACT',kind:'P2',rows:2,verifiedRows:2},
      {name:'P34_EVENT_FACT',kind:'P34',rows:3,verifiedRows:3}
    ]
  };
  const backup={
    ok:true,evidenceStatus:'BACKUP_CELL_VERIFY_PASS_CURRENT_SOURCE_REVISION_MATCH',
    fingerprintStrength:'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED',
    source:{id:'SOURCE-1',revision:'REV-7'},backup:{id:'BACKUP-1',name:'Backup-1'},
    manifestFingerprint:'a'.repeat(64),
    sheets:[
      {kind:'P2',name:'P2_OUTLET_FACT',sourceSheetId:11,backupSheetId:21,lastRow:3,
        rows:2,verifiedRows:2,columns:2,lastColumn:2,headers:['H1','H2']},
      {kind:'P34',name:'P34_EVENT_FACT',sourceSheetId:12,backupSheetId:22,lastRow:4,
        rows:3,verifiedRows:3,columns:3,lastColumn:3,headers:['H1','H2','H3']}
    ]
  };
  const state={
    gateReads:0,evidenceReads:0,backupReads:0,revisionReads:0,sentinelReads:0,
    targetReads:[],mutations:0,
    gate:{ok:true,phase:'MAINTENANCE_READY',activeLeases:0,activeSessions:0,
      beginFailure:false,legacyImportActive:false,generation:'GEN-1'}
  };
  const deps={
    specs:specs,
    readGateSnapshot:()=>{state.gateReads++;return Object.assign({},state.gate);},
    readOperationEvidence:()=>{state.evidenceReads++;return {ok:true,exists:true,record:record};},
    validateOperationEvidence:r=>r===record&&r.currentnessBindingFingerprint==='b'.repeat(64),
    readBackupEvidence:id=>{state.backupReads++;return id==='BACKUP-1'?backup:null;},
    readSourceRevision:()=>{state.revisionReads++;return 'REV-7';},
    getSentinel:()=>{state.sentinelReads++;return 'REV-7|SRC-1|BAK-1';},
    readTargetSheetMeta:name=>{
      state.targetReads.push(name);
      return name==='P2_OUTLET_FACT'
        ? {sheetId:11,lastRow:3,lastColumn:2,maxRows:100,maxColumns:2,headers:['H1','H2']}
        : {sheetId:12,lastRow:6,lastColumn:3,maxRows:100,maxColumns:3,headers:['H1','H2','H3']};
    }
  };
  const originalTargetReader=deps.readTargetSheetMeta;
  const reset=()=>{
    state.gateReads=0;state.evidenceReads=0;state.backupReads=0;
    state.revisionReads=0;state.sentinelReads=0;state.targetReads=[];state.mutations=0;
    state.gate={ok:true,phase:'MAINTENANCE_READY',activeLeases:0,activeSessions:0,
      beginFailure:false,legacyImportActive:false,generation:'GEN-1'};
    record.status='BACKUP_EVIDENCE_BOUND';
    backup.evidenceStatus='BACKUP_CELL_VERIFY_PASS_CURRENT_SOURCE_REVISION_MATCH';
    backup.manifestFingerprint='a'.repeat(64);backup.source.revision='REV-7';
    record.currentness.sentinelStart='REV-7|SRC-1|BAK-1';
    record.currentness.sentinelEnd='REV-7|SRC-1|BAK-1';
  };
  check('VALID_PLAN_IS_READ_ONLY_AND_PRESERVES_IDS',()=>{
    reset();
    const out=mantulProdRestoreBuildInPlacePlanWithDeps_(deps);
    return out.ok&&out.readOnly&&out.planOnly&&out.operationId==='OP-RESTORE-1'&&
      out.sheets.length===2&&out.sheets[0].targetSheetId===11&&
      out.sheets[0].clearTailFromRow===null&&out.sheets[1].clearTailFromRow===5&&
      out.additionalGridCells===0&&out.createsOrDeletesSheets===false&&
      out.resizesGrid===false&&out.productionMutationAllowed===false&&
      state.mutations===0&&state.gateReads===2;
  });
  check('GATE_NOT_READY_BLOCKS_BEFORE_EVIDENCE_READ',()=>{
    reset();state.gate.phase='CLOSING';
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_GATE_BLOCKED'&&state.evidenceReads===0; }
  });
  check('ACTIVE_LEASE_BLOCKS',()=>{
    reset();state.gate.activeLeases=1;
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_GATE_BLOCKED'; }
  });
  check('MISSING_OPERATION_EVIDENCE_BLOCKS',()=>{
    reset();deps.readOperationEvidence=()=>({ok:true,exists:false,record:null});
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_OPERATION_EVIDENCE_MISSING'; }
    finally { deps.readOperationEvidence=()=>({ok:true,exists:true,record:record}); }
  });
  check('OPERATION_EVIDENCE_STATUS_INVALID_BLOCKS',()=>{
    reset();record.status='RESTORE_COMPLETE';
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_OPERATION_EVIDENCE_INVALID'; }
    finally { record.status='BACKUP_EVIDENCE_BOUND'; }
  });
  check('BACKUP_FINGERPRINT_MISMATCH_BLOCKS',()=>{
    reset();backup.manifestFingerprint='c'.repeat(64);
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_BACKUP_EVIDENCE_MISMATCH'; }
  });
  check('SOURCE_REVISION_DRIFT_BLOCKS',()=>{
    reset();deps.readSourceRevision=()=> 'REV-8';
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_SOURCE_REVISION_DRIFT'; }
    finally { deps.readSourceRevision=()=> 'REV-7'; }
  });
  check('BOUND_SENTINEL_DRIFT_BLOCKS',()=>{
    reset();deps.getSentinel=()=> 'DRIFT';
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_BOUND_SENTINEL_DRIFT'; }
    finally { deps.getSentinel=()=> 'REV-7|SRC-1|BAK-1'; }
  });
  check('TARGET_SHEET_ID_MISMATCH_BLOCKS',()=>{
    reset();deps.readTargetSheetMeta=name=>({sheetId:name==='P2_OUTLET_FACT'?999:12,
      lastRow:3,lastColumn:name==='P2_OUTLET_FACT'?2:3,maxRows:100,maxColumns:3,
      headers:name==='P2_OUTLET_FACT'?['H1','H2']:['H1','H2','H3']});
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_IN_PLACE_TARGET_INCOMPATIBLE_P2_OUTLET_FACT'; }
    finally { deps.readTargetSheetMeta=originalTargetReader; }
  });
  check('INSUFFICIENT_ROW_GRID_BLOCKS_WITHOUT_RESIZE',()=>{
    reset();deps.readTargetSheetMeta=name=>({sheetId:name==='P2_OUTLET_FACT'?11:12,
      lastRow:3,lastColumn:name==='P2_OUTLET_FACT'?2:3,maxRows:2,maxColumns:3,
      headers:name==='P2_OUTLET_FACT'?['H1','H2']:['H1','H2','H3']});
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_IN_PLACE_TARGET_INCOMPATIBLE_P2_OUTLET_FACT'; }
    finally { deps.readTargetSheetMeta=originalTargetReader; }
  });
  check('INSUFFICIENT_COLUMN_GRID_BLOCKS_WITHOUT_RESIZE',()=>{
    reset();deps.readTargetSheetMeta=name=>({sheetId:name==='P2_OUTLET_FACT'?11:12,
      lastRow:3,lastColumn:name==='P2_OUTLET_FACT'?2:3,maxRows:100,maxColumns:2,
      headers:name==='P2_OUTLET_FACT'?['H1','H2']:['H1','H2','H3']});
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_IN_PLACE_TARGET_INCOMPATIBLE_P34_EVENT_FACT'; }
    finally { deps.readTargetSheetMeta=originalTargetReader; }
  });
  check('BLANK_EXISTING_TAB_CAN_BE_RESTORED_WITHOUT_RESIZE',()=>{
    reset();deps.readTargetSheetMeta=name=>name==='P2_OUTLET_FACT'
      ? {sheetId:11,lastRow:0,lastColumn:0,maxRows:100,maxColumns:2,headers:[]}
      : {sheetId:12,lastRow:6,lastColumn:3,maxRows:100,maxColumns:3,headers:['H1','H2','H3']};
    try { const out=mantulProdRestoreBuildInPlacePlanWithDeps_(deps);
      return out.ok&&out.sheets[0].targetLastRow===0&&out.sheets[0].additionalGridCells===0; }
    finally { deps.readTargetSheetMeta=originalTargetReader; }
  });
  check('GATE_GENERATION_DRIFT_BLOCKS_PLAN',()=>{
    reset();let reads=0;deps.readGateSnapshot=()=>{reads++;const g=Object.assign({},state.gate);
      if(reads===2)g.generation='GEN-2';return g;};
    try { mantulProdRestoreBuildInPlacePlanWithDeps_(deps); return false; }
    catch(e) { return e.message==='MANTUL_PROD_RESTORE_PLAN_GATE_CHANGED_DURING_PLAN'; }
    finally { deps.readGateSnapshot=()=>{state.gateReads++;return Object.assign({},state.gate);}; }
  });
  const report={
    ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Fake in-place restore planner tests passed. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'
      : 'Fake in-place restore planner tests found failures. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'
  };
  if(typeof Logger!=='undefined')Logger.log('MANTUL PRODUCTION RESTORE IN-PLACE PLANNER TEST\n'+JSON.stringify(report,null,2));
  return report;
}
