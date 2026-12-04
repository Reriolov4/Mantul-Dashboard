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
