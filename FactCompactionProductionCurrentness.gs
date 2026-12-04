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
