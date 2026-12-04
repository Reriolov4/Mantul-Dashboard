/**
 * MANTUL PRODUCTION RESTORE — BACKUP-ONLY EVIDENCE READER
 *
 * Validates the pinned backup manifest and the backup workbook tabs without
 * reading or requiring the current live source FACT dimensions. This is
 * necessary because a future in-place restore/partial write can change live
 * source dimensions while the immutable backup remains the recovery source.
 *
 * This is a pure dependency-injected reader. No Apps Script services, source
 * spreadsheet, Script Properties, audit ledger, gate, or production resource
 * are accessed by this core.
 */

function mantulProdRestoreReadBackupOnlyEvidenceWithDeps_(deps, backupSpreadsheetId) {
  const fail = code => { throw new Error('MANTUL_RESTORE_BACKUP_ONLY_' + code); };
  const backupId = String(backupSpreadsheetId || '').trim();
  if (!backupId) fail('ID_REQUIRED');
  if (!deps || typeof deps.openBackup !== 'function' ||
      typeof deps.readManifest !== 'function' ||
      typeof deps.readBackupSheetMeta !== 'function' ||
      typeof deps.digest !== 'function' ||
      !String(deps.sourceId || '').trim() ||
      !Array.isArray(deps.specs) || deps.specs.length !== 2) {
    fail('DEPENDENCIES_INVALID');
  }
  const expected = [
    {kind:'P2',name:'P2_OUTLET_FACT'},
    {kind:'P34',name:'P34_EVENT_FACT'}
  ];
  expected.forEach(pair => {
    const matches = deps.specs.filter(s => s && s.kind === pair.kind &&
      s.name === pair.name && Array.isArray(s.headers) && s.headers.length > 0);
    if (matches.length !== 1) fail('SPEC_SET_INVALID');
  });

  const backup = deps.openBackup(backupId);
  if (!backup || String(backup.id || '') !== backupId ||
      !String(backup.name || '').trim()) fail('IDENTITY_MISMATCH');
  if (backupId === String(deps.sourceId)) fail('IDENTITY_MISMATCH');

  const manifest = deps.readManifest(backup);
  if (!manifest || manifest.version !== 1 ||
      manifest.kind !== 'MANTUL_PRODUCTION_FACT_BACKUP' ||
      manifest.phase !== 'PRODUCTION_BACKUP_CELL_VERIFY_PASS') {
    fail('NOT_CELL_VERIFIED');
  }
  if (String(manifest.backupId || '') !== backupId ||
      String(manifest.backupName || '') !== String(backup.name) ||
      String(manifest.sourceId || '') !== String(deps.sourceId)) {
    fail('IDENTITY_MISMATCH');
  }

  const revisionBefore = String(manifest.sourceRevisionBefore || '');
  const revisionAfterCopy = String(manifest.sourceRevisionAfterCopy || '');
  if (!revisionBefore || revisionBefore !== revisionAfterCopy) {
    fail('MANIFEST_SOURCE_REVISION_INVALID');
  }
  if (!manifest.verifiedAt || !isFinite(Date.parse(manifest.verifiedAt)) ||
      !Array.isArray(manifest.sheets) ||
      manifest.sheets.length !== deps.specs.length ||
      Number(manifest.verifySheetIndex) !== deps.specs.length ||
      Number(manifest.verifyNextRow) !== 2) {
    fail('CHECKPOINT_INCOMPLETE');
  }

  const fingerprintSheets = [];
  expected.forEach(pair => {
    const specMatches = deps.specs.filter(s => s && s.name === pair.name && s.kind === pair.kind);
    const manifestMatches = manifest.sheets.filter(s => s && s.name === pair.name);
    if (specMatches.length !== 1 || manifestMatches.length !== 1) {
      fail('SHEET_SET_INVALID_' + pair.name);
    }
    const spec = specMatches[0], meta = manifestMatches[0];
    const lastRow = Number(meta.lastRow), lastColumn = Number(meta.lastColumn);
    const dataRows = Number(meta.dataRows), verifiedRows = Number(meta.verifiedRows);
    const sourceSheetId = Number(meta.sourceSheetId), backupSheetId = Number(meta.backupSheetId);
    if (meta.kind !== pair.kind ||
        !Number.isSafeInteger(lastRow) || lastRow < 2 ||
        !Number.isSafeInteger(lastColumn) || lastColumn !== spec.headers.length ||
        !Number.isSafeInteger(dataRows) || dataRows !== lastRow - 1 ||
        !Number.isSafeInteger(verifiedRows) || verifiedRows !== dataRows ||
        !Number.isSafeInteger(sourceSheetId) || sourceSheetId < 1 ||
        !Number.isSafeInteger(backupSheetId) || backupSheetId < 1 ||
        JSON.stringify(meta.headers) !== JSON.stringify(spec.headers)) {
      fail('MANIFEST_SHEET_INVALID_' + pair.name);
    }

    const actual = deps.readBackupSheetMeta(backup, pair.name);
    if (!actual ||
        Number(actual.sheetId) !== backupSheetId ||
        Number(actual.lastRow) !== lastRow ||
        Number(actual.lastColumn) !== lastColumn ||
        JSON.stringify(actual.headers) !== JSON.stringify(spec.headers)) {
      fail('BACKUP_SHEET_MISMATCH_' + pair.name);
    }

    fingerprintSheets.push({
      kind:pair.kind,name:pair.name,
      sourceSheetId:sourceSheetId,backupSheetId:backupSheetId,
      lastRow:lastRow,lastColumn:lastColumn,
      dataRows:dataRows,verifiedRows:verifiedRows,
      headers:spec.headers.slice()
    });
  });

  const fingerprintPayload = JSON.stringify({
    kind:'MANTUL_VERIFIED_BACKUP_EVIDENCE_V1',
    sourceId:String(deps.sourceId),backupId:backupId,
    backupName:String(backup.name),
    sourceRevision:revisionBefore,
    verifiedAt:String(manifest.verifiedAt),
    sheets:fingerprintSheets
  });
  const fingerprint = String(deps.digest(fingerprintPayload) || '');
  if (!/^[a-f0-9]{64}$/i.test(fingerprint)) fail('FINGERPRINT_UNAVAILABLE');

  return {
    ok:true,readOnly:true,evidenceType:'MANTUL_PRODUCTION_FACT_BACKUP',
    evidenceStatus:'BACKUP_CELL_VERIFY_PASS_BACKUP_ONLY',
    source:{id:String(deps.sourceId),revision:revisionBefore},
    backup:{id:backupId,name:String(backup.name)},
    verifiedAt:String(manifest.verifiedAt),
    sheets:fingerprintSheets.map(item => ({
      name:item.name,kind:item.kind,rows:item.dataRows,
      verifiedRows:item.verifiedRows,columns:item.lastColumn,
      sourceSheetId:item.sourceSheetId,backupSheetId:item.backupSheetId,
      lastRow:item.lastRow,lastColumn:item.lastColumn,headers:item.headers.slice()
    })),
    manifestFingerprint:fingerprint,
    fingerprintStrength:'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED',
    currentSourceRevisionChecked:false,
    sourceDimensionsChecked:false,
    gateTransitionAllowed:false,
    productionMutationAllowed:false,
    message:'Backup-only evidence valid: manifest, backup tabs, dimensions, headers and verified checkpoint match. Current source dimensions/revision were deliberately not read or asserted.'
  };
}


/** Fake-only tests for the backup-only evidence reader. */
function testMantulProductionRestoreBackupOnlyEvidenceReader() {
  const specs=[
    {kind:'P2',name:'P2_OUTLET_FACT',headers:['YEAR','VAL']},
    {kind:'P34',name:'P34_EVENT_FACT',headers:['YEAR','VAL','CARTON']}
  ];
  const baseManifest={
    version:1,kind:'MANTUL_PRODUCTION_FACT_BACKUP',
    phase:'PRODUCTION_BACKUP_CELL_VERIFY_PASS',
    sourceId:'SOURCE-1',sourceRevisionBefore:'REV-7',
    sourceRevisionAfterCopy:'REV-7',verifiedAt:'2026-12-03T10:00:00.000Z',
    backupId:'BACKUP-1',backupName:'BACKUP-NAME',
    verifySheetIndex:2,verifyNextRow:2,
    sheets:[
      {kind:'P2',name:'P2_OUTLET_FACT',sourceSheetId:11,backupSheetId:21,
       lastRow:4,lastColumn:2,dataRows:3,verifiedRows:3,headers:['YEAR','VAL']},
      {kind:'P34',name:'P34_EVENT_FACT',sourceSheetId:12,backupSheetId:22,
       lastRow:5,lastColumn:3,dataRows:4,verifiedRows:4,headers:['YEAR','VAL','CARTON']}
    ]
  };
  function make(overrides) {
    const state=Object.assign({
      manifest:JSON.parse(JSON.stringify(baseManifest)),
      backupId:'BACKUP-1',backupName:'BACKUP-NAME',
      backupMeta:{
        P2_OUTLET_FACT:{sheetId:21,lastRow:4,lastColumn:2,headers:['YEAR','VAL']},
        P34_EVENT_FACT:{sheetId:22,lastRow:5,lastColumn:3,headers:['YEAR','VAL','CARTON']}
      },
      digestCalls:0,sourceMetaReads:0,sourceRevisionReads:0,digestFn:null
    },overrides||{});
    return {state:state,deps:{
      sourceId:'SOURCE-1',specs:specs,
      openBackup:id=>({id:state.backupId,name:state.backupName}),
      readManifest:()=>state.manifest,
      readBackupSheetMeta:(b,n)=>state.backupMeta[n]||null,
      digest:p=>{state.digestCalls++;return state.digestFn?state.digestFn(p):'a'.repeat(64);}
    }};
  }
  let tests=0,failures=[];
  const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}
    catch(e){failures.push(name+':'+String(e&&e.message||e));}};
  const rejects=(name,setup,expected)=>check(name,()=>{
    const x=make();setup(x.state);
    try{mantulProdRestoreReadBackupOnlyEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
    catch(e){return e.message==='MANTUL_RESTORE_BACKUP_ONLY_'+expected;}
  });

  check('VALID_BACKUP_ONLY_EVIDENCE_NO_SOURCE_READ',()=>{
    const x=make(),out=mantulProdRestoreReadBackupOnlyEvidenceWithDeps_(x.deps,'BACKUP-1');
    return out.ok&&out.readOnly&&out.evidenceStatus==='BACKUP_CELL_VERIFY_PASS_BACKUP_ONLY'&&
      out.currentSourceRevisionChecked===false&&out.sourceDimensionsChecked===false&&
      out.sheets.length===2&&out.manifestFingerprint==='a'.repeat(64)&&
      x.state.digestCalls===1&&x.state.sourceMetaReads===0&&x.state.sourceRevisionReads===0&&
      out.gateTransitionAllowed===false&&out.productionMutationAllowed===false;
  });
  check('EMPTY_ID_REJECTED',()=>{
    const x=make();
    try{mantulProdRestoreReadBackupOnlyEvidenceWithDeps_(x.deps,'  ');return false;}
    catch(e){return e.message==='MANTUL_RESTORE_BACKUP_ONLY_ID_REQUIRED'&&
      x.state.digestCalls===0;}
  });
  rejects('WRONG_BACKUP_ID_REJECTED',s=>{s.backupId='OTHER';},'IDENTITY_MISMATCH');
  check('SOURCE_AS_BACKUP_REJECTED',()=>{
    const x=make({backupId:'SOURCE-1'});
    try{mantulProdRestoreReadBackupOnlyEvidenceWithDeps_(x.deps,'SOURCE-1');return false;}
    catch(e){return e.message==='MANTUL_RESTORE_BACKUP_ONLY_IDENTITY_MISMATCH';}
  });
  rejects('NON_PASS_PHASE_REJECTED',s=>{s.manifest.phase='VERIFYING_CELLS';},'NOT_CELL_VERIFIED');
  rejects('MANIFEST_SOURCE_REVISION_MISMATCH_REJECTED',s=>{s.manifest.sourceRevisionAfterCopy='REV-8';},'MANIFEST_SOURCE_REVISION_INVALID');
  rejects('INCOMPLETE_CHECKPOINT_REJECTED',s=>{s.manifest.verifySheetIndex=1;},'CHECKPOINT_INCOMPLETE');
  rejects('DUPLICATE_SHEET_REJECTED',s=>{s.manifest.sheets[1].name='P2_OUTLET_FACT';},'SHEET_SET_INVALID_P2_OUTLET_FACT');
  rejects('UNVERIFIED_ROWS_REJECTED',s=>{s.manifest.sheets[0].verifiedRows=2;},'MANIFEST_SHEET_INVALID_P2_OUTLET_FACT');
  rejects('MISSING_BACKUP_TAB_REJECTED',s=>{delete s.backupMeta.P34_EVENT_FACT;},'BACKUP_SHEET_MISMATCH_P34_EVENT_FACT');
  rejects('BACKUP_SHEET_ID_DRIFT_REJECTED',s=>{s.backupMeta.P2_OUTLET_FACT.sheetId=999;},'BACKUP_SHEET_MISMATCH_P2_OUTLET_FACT');
  rejects('HEADER_DRIFT_REJECTED',s=>{s.backupMeta.P2_OUTLET_FACT.headers=['YEAR','WRONG'];},'BACKUP_SHEET_MISMATCH_P2_OUTLET_FACT');
  rejects('INVALID_DIGEST_REJECTED',s=>{s.digestFn=()=> 'not-a-digest';},'FINGERPRINT_UNAVAILABLE');

  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    sourceSpreadsheetAccessed:false,gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Fake backup-only evidence reader tests passed. No Apps Script service, source spreadsheet, backup spreadsheet, Script Properties, audit ledger, gate, or production resource was accessed.'
      : 'Fake backup-only evidence reader tests failed. No Apps Script service, source spreadsheet, backup spreadsheet, Script Properties, audit ledger, gate, or production resource was accessed.'};
  if(typeof Logger!=='undefined')Logger.log('MANTUL PRODUCTION RESTORE BACKUP-ONLY EVIDENCE READER TEST\n'+JSON.stringify(report,null,2));
  return report;
}
