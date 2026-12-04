/**
 * MANTUL PRODUCTION FACT BACKUP — SOURCE TOOLING ONLY
 *
 * This file defines an explicitly invoked backup workflow. Nothing runs on
 * load. START reads the two pinned production FACT tabs and writes copies to
 * a newly created, separate spreadsheet. It never writes to production,
 * Script Properties, cache, selectors, triggers, RAW, or INDEX.
 *
 * IMPORTANT: this is not a restore or publish tool.
 */
const MANTUL_PROD_BACKUP_SOURCE_ID_ = '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI';
const MANTUL_PROD_BACKUP_MANIFEST_SHEET_ = '__MANTUL_PROD_BACKUP_MANIFEST';
const MANTUL_PROD_BACKUP_BATCH_ROWS_ = 1000;
const MANTUL_PROD_BACKUP_SLICE_MS_ = 150000;
const MANTUL_PROD_BACKUP_SPECS_ = [
  {kind:'P2',name:'P2_OUTLET_FACT',headers:[
    'YEAR','MONTH','DD','SUB BRAND','BRAND','CUSTOMER NAME','PIC','SALES TYPE',
    'SUBDIST','TEAM','SALESMAN','CATEGORY','SBU','CUSTOMER CODE','VAL','SOURCE ROWS'
  ]},
  {kind:'P34',name:'P34_EVENT_FACT',headers:[
    'YEAR','MONTH','DD','CUSTOMER CODE','CUSTOMER NAME','SUBDIST','PIC','BRAND',
    'SUBBRAND','CATEGORY','SBU','SALES TYPE','SALESMAN','TEAM','VAL','CARTON',
    'SKU','SUB_DIST','SOURCE ROWS'
  ]}
];

function mantulProdBackupSource_() {
  const ss = SpreadsheetApp.openById(MANTUL_PROD_BACKUP_SOURCE_ID_);
  if (ss.getId() !== MANTUL_PROD_BACKUP_SOURCE_ID_) {
    throw new Error('STOP: production spreadsheet ID tidak cocok.');
  }
  return ss;
}

function mantulProdBackupRevision_() {
  const revision = String(getDatabaseRevision_() || '');
  if (!revision || revision.indexOf('revision-unavailable') >= 0) {
    throw new Error('STOP: source revision tidak tersedia.');
  }
  return revision;
}

function mantulProdBackupWriteManifest_(backup, manifest) {
  const sh = backup.getSheetByName(MANTUL_PROD_BACKUP_MANIFEST_SHEET_);
  if (!sh) throw new Error('Manifest backup hilang.');
  manifest.updatedAt = new Date().toISOString();
  sh.getRange(1,1,2,2).setValues([
    ['MANTUL_PRODUCTION_FACT_BACKUP_MANIFEST','JSON'],
    ['MANIFEST',JSON.stringify(manifest)]
  ]);
  SpreadsheetApp.flush();
}

function mantulProdBackupReadManifest_(backup) {
  const sh = backup.getSheetByName(MANTUL_PROD_BACKUP_MANIFEST_SHEET_);
  if (!sh || sh.getLastRow() < 2) throw new Error('Manifest backup tidak ditemukan.');
  return JSON.parse(String(sh.getRange(2,2).getValue()));
}

function mantulProdBackupValidateIdentity_(backup, manifest) {
  if (backup.getId() === MANTUL_PROD_BACKUP_SOURCE_ID_ ||
      backup.getId() !== manifest.backupId ||
      backup.getName() !== manifest.backupName ||
      manifest.sourceId !== MANTUL_PROD_BACKUP_SOURCE_ID_) {
    throw new Error('STOP: identitas source/backup tidak cocok.');
  }
}

function startMantulProductionFactBackup() {
  const source = mantulProdBackupSource_();
  const revisionBefore = mantulProdBackupRevision_();
  const manifest = {
    version:1,kind:'MANTUL_PRODUCTION_FACT_BACKUP',
    phase:'COPY_IN_PROGRESS',createdAt:new Date().toISOString(),
    sourceId:source.getId(),sourceName:source.getName(),
    sourceRevisionBefore:revisionBefore,
    sheets:[],verifySheetIndex:0,verifyNextRow:2
  };

  MANTUL_PROD_BACKUP_SPECS_.forEach(spec => {
    const sh = source.getSheetByName(spec.name);
    if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() !== spec.headers.length) {
      throw new Error('STOP: sheet/dimensi production tidak sesuai: '+spec.name);
    }
    const headers = sh.getRange(1,1,1,spec.headers.length).getDisplayValues()[0].map(String);
    if (JSON.stringify(headers) !== JSON.stringify(spec.headers)) {
      throw new Error('STOP: header production tidak sesuai: '+spec.name);
    }
    manifest.sheets.push({
      kind:spec.kind,name:spec.name,sourceSheetId:sh.getSheetId(),
      lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn(),
      dataRows:sh.getLastRow()-1,headers:spec.headers,verifiedRows:0
    });
  });

  const backup = SpreadsheetApp.create(
    'MANTUL PRODUCTION FACT BACKUP - '+
    Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss')
  );
  manifest.backupId = backup.getId();
  manifest.backupName = backup.getName();

  try {
    const manifestSheet = backup.getSheets()[0];
    manifestSheet.setName(MANTUL_PROD_BACKUP_MANIFEST_SHEET_);
    manifestSheet.getRange(1,1,2,2).setValues([
      ['MANTUL_PRODUCTION_FACT_BACKUP_MANIFEST','JSON'],
      ['MANIFEST',JSON.stringify(manifest)]
    ]);
    MANTUL_PROD_BACKUP_SPECS_.forEach(spec => {
      const copied = source.getSheetByName(spec.name).copyTo(backup);
      copied.setName(spec.name);
    });
    // Hide the manifest only after both FACT tabs exist, so the workbook
    // always retains at least one visible sheet.
    manifestSheet.hideSheet();
    const revisionAfterCopy = mantulProdBackupRevision_();
    if (revisionAfterCopy !== revisionBefore) {
      manifest.phase = 'BLOCKED_SOURCE_REVISION_CHANGED_DURING_COPY';
      manifest.sourceRevisionAfterCopy = revisionAfterCopy;
      mantulProdBackupWriteManifest_(backup,manifest);
      throw new Error('Source revision berubah saat copy. Backup ditahan dan tidak boleh diverifikasi sebagai valid.');
    }
    manifest.sheets.forEach(meta => {
      const copied = backup.getSheetByName(meta.name);
      if (!copied || copied.getLastRow() !== meta.lastRow ||
          copied.getLastColumn() !== meta.lastColumn) {
        throw new Error('Dimensi hasil copy tidak cocok: '+meta.name);
      }
      meta.backupSheetId = copied.getSheetId();
    });
    manifest.sourceRevisionAfterCopy = revisionAfterCopy;
    manifest.phase = 'COPIED_AWAITING_CELL_VERIFY';
    manifest.copiedAt = new Date().toISOString();
    mantulProdBackupWriteManifest_(backup,manifest);
  } catch (err) {
    throw new Error('Backup terpisah mungkin sudah terbentuk; jangan ulangi START. Backup ID: '+
      backup.getId()+'. Periksa workbook dan manifest. Detail: '+err.message);
  }

  const report = {
    ok:true,phase:manifest.phase,sourceId:source.getId(),
    backupId:backup.getId(),backupName:backup.getName(),
    sheets:manifest.sheets.map(s=>({sheet:s.name,rows:s.dataRows,columns:s.lastColumn})),
    message:'Salinan FACT produksi dibuat pada workbook terpisah. Belum dinyatakan valid; jalankan inspectMantulProductionFactBackup() lalu verifikasi cell.'
  };
  Logger.log('MANTUL PRODUCTION FACT BACKUP START\n'+JSON.stringify(report,null,2));
  return report;
}

function inspectMantulProductionFactBackup(backupSpreadsheetId) {
  if (!backupSpreadsheetId) {
    throw new Error('Masukkan ID spreadsheet backup dari hasil START.');
  }
  const backup = SpreadsheetApp.openById(String(backupSpreadsheetId));
  const manifest = mantulProdBackupReadManifest_(backup);
  mantulProdBackupValidateIdentity_(backup,manifest);
  return {
    ok:true,readOnly:true,phase:manifest.phase,
    source:{id:manifest.sourceId,name:manifest.sourceName,revision:manifest.sourceRevisionBefore},
    backup:{id:manifest.backupId,name:manifest.backupName},
    verification:{sheetIndex:manifest.verifySheetIndex,nextRow:manifest.verifyNextRow},
    sheets:manifest.sheets.map(meta=>{
      const sh=backup.getSheetByName(meta.name);
      return {name:meta.name,rows:meta.dataRows,verifiedRows:meta.verifiedRows||0,
        columns:meta.lastColumn,backupRows:sh?Math.max(0,sh.getLastRow()-1):0,
        backupColumns:sh?sh.getLastColumn():0};
    })
  };
}

function verifyMantulProductionFactBackup(backupSpreadsheetId) {
  if (!backupSpreadsheetId) throw new Error('Masukkan ID spreadsheet backup dari hasil START.');
  const started=Date.now();
  const backup=SpreadsheetApp.openById(String(backupSpreadsheetId));
  const manifest=mantulProdBackupReadManifest_(backup);
  mantulProdBackupValidateIdentity_(backup,manifest);
  if (manifest.phase==='PRODUCTION_BACKUP_CELL_VERIFY_PASS') {
    throw new Error('Backup produksi sudah lulus verifikasi.');
  }
  if (!['COPIED_AWAITING_CELL_VERIFY','VERIFYING_CELLS'].includes(manifest.phase)) {
    throw new Error('Phase tidak diizinkan untuk verifikasi: '+manifest.phase);
  }

  const source=mantulProdBackupSource_();
  const revisionStart=mantulProdBackupRevision_();
  if (revisionStart!==manifest.sourceRevisionBefore ||
      revisionStart!==manifest.sourceRevisionAfterCopy) {
    manifest.phase='BLOCKED_SOURCE_REVISION_CHANGED';
    manifest.blockedRevision=revisionStart;
    mantulProdBackupWriteManifest_(backup,manifest);
    throw new Error('STOP: source revision berubah sejak backup dibuat. Backup tidak dapat disahkan.');
  }

  manifest.phase='VERIFYING_CELLS';
  let comparedThisRun=0;
  while(manifest.verifySheetIndex<manifest.sheets.length &&
        Date.now()-started<MANTUL_PROD_BACKUP_SLICE_MS_) {
    const meta=manifest.sheets[manifest.verifySheetIndex];
    const live=source.getSheetByName(meta.name);
    const copy=backup.getSheetByName(meta.name);
    if(!live||!copy||live.getSheetId()!==meta.sourceSheetId||
       copy.getSheetId()!==meta.backupSheetId||
       live.getLastRow()!==meta.lastRow||copy.getLastRow()!==meta.lastRow||
       live.getLastColumn()!==meta.lastColumn||copy.getLastColumn()!==meta.lastColumn) {
      throw new Error('STOP: identitas sheet/dimensi berubah untuk '+meta.name);
    }
    const liveHeaders=live.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    const copyHeaders=copy.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    if(JSON.stringify(liveHeaders)!==JSON.stringify(copyHeaders)||
       JSON.stringify(liveHeaders)!==JSON.stringify(meta.headers)) {
      throw new Error('STOP: header backup berbeda untuk '+meta.name);
    }
    if(manifest.verifyNextRow>meta.lastRow) {
      manifest.verifySheetIndex++;
      manifest.verifyNextRow=2;
      mantulProdBackupWriteManifest_(backup,manifest);
      continue;
    }
    const offset=manifest.verifyNextRow;
    const count=Math.min(MANTUL_PROD_BACKUP_BATCH_ROWS_,meta.lastRow-offset+1);
    const a=live.getRange(offset,1,count,meta.lastColumn).getValues();
    const b=copy.getRange(offset,1,count,meta.lastColumn).getValues();
    for(let r=0;r<count;r++) {
      if(JSON.stringify(a[r])!==JSON.stringify(b[r])) {
        throw new Error('STOP: cell mismatch '+meta.name+' row '+(offset+r));
      }
    }
    manifest.verifyNextRow=offset+count;
    meta.verifiedRows=(meta.verifiedRows||0)+count;
    comparedThisRun+=count;
    mantulProdBackupWriteManifest_(backup,manifest);
  }

  const revisionEnd=mantulProdBackupRevision_();
  if(revisionEnd!==revisionStart) {
    manifest.phase='BLOCKED_SOURCE_REVISION_CHANGED';
    manifest.blockedRevision=revisionEnd;
    mantulProdBackupWriteManifest_(backup,manifest);
    throw new Error('STOP: source revision berubah selama verifikasi.');
  }
  if(manifest.verifySheetIndex>=manifest.sheets.length) {
    manifest.phase='PRODUCTION_BACKUP_CELL_VERIFY_PASS';
    manifest.verifiedAt=new Date().toISOString();
    mantulProdBackupWriteManifest_(backup,manifest);
  }
  const report={
    ok:manifest.phase==='PRODUCTION_BACKUP_CELL_VERIFY_PASS',
    phase:manifest.phase,sourceId:source.getId(),backupId:backup.getId(),
    comparedRowsThisRun:comparedThisRun,progress:manifest.sheets.map(s=>({
      sheet:s.name,rows:s.dataRows,verifiedRows:s.verifiedRows||0,columns:s.lastColumn
    })),elapsedMs:Date.now()-started,
    message:manifest.phase==='PRODUCTION_BACKUP_CELL_VERIFY_PASS'
      ? 'Semua header, dimensi, dan cell backup cocok dengan production pada saat verifikasi. Ini backup terverifikasi, bukan restore atau publish.'
      : 'Verifikasi belum selesai; jalankan fungsi yang sama lagi dengan ID backup untuk melanjutkan checkpoint.'
  };
  Logger.log('MANTUL PRODUCTION FACT BACKUP VERIFY\n'+JSON.stringify(report,null,2));
  return report;
}

/**
 * Editor-friendly wrappers for the currently created production backup.
 * IMPORTANT: These IDs are pinned to backup created on 2026-12-02 19:28.
 * If a NEW backup is created, update both IDs below before using these
 * wrappers. These functions do not create a backup or modify production.
 */
function inspectMantulProductionFactBackupCurrent() {
  return inspectMantulProductionFactBackup('1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc');
}

function verifyMantulProductionFactBackupCurrent() {
  return verifyMantulProductionFactBackup('1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc');
}


/**
 * Read-only, dependency-injected evidence reader for a verified production FACT
 * backup. It does not mutate the backup, production spreadsheet, Script
 * Properties, maintenance gate, audit ledger, cache, or triggers.
 *
 * The returned fingerprint is a consistency/binding checksum, NOT a
 * cryptographic authenticity guarantee. A spreadsheet manifest remains
 * operational evidence and can be edited by an authorized spreadsheet editor.
 */
function mantulProdBackupReadVerifiedEvidenceWithDeps_(deps, backupSpreadsheetId) {
  const backupId = String(backupSpreadsheetId || '').trim();
  if (!backupId) throw new Error('BACKUP_EVIDENCE_ID_REQUIRED');

  const backup = deps.openBackup(backupId);
  if (!backup || String(backup.id) !== backupId) {
    throw new Error('BACKUP_EVIDENCE_IDENTITY_MISMATCH');
  }
  const manifest = deps.readManifest(backup);
  if (!manifest || manifest.version !== 1 ||
      manifest.kind !== 'MANTUL_PRODUCTION_FACT_BACKUP' ||
      manifest.phase !== 'PRODUCTION_BACKUP_CELL_VERIFY_PASS') {
    throw new Error('BACKUP_EVIDENCE_NOT_CELL_VERIFIED');
  }
  if (backupId === deps.sourceId ||
      String(manifest.backupId || '') !== backupId ||
      String(manifest.backupName || '') !== String(backup.name || '') ||
      String(manifest.sourceId || '') !== String(deps.sourceId)) {
    throw new Error('BACKUP_EVIDENCE_IDENTITY_MISMATCH');
  }
  const revisionBefore = String(manifest.sourceRevisionBefore || '');
  const revisionAfterCopy = String(manifest.sourceRevisionAfterCopy || '');
  const revisionNow = String(deps.getSourceRevision() || '');
  if (!revisionBefore || revisionBefore !== revisionAfterCopy ||
      !revisionNow || revisionNow !== revisionBefore) {
    throw new Error('BACKUP_EVIDENCE_SOURCE_REVISION_MISMATCH');
  }
  if (!manifest.verifiedAt ||
      !Array.isArray(manifest.sheets) ||
      manifest.sheets.length !== deps.specs.length ||
      Number(manifest.verifySheetIndex) !== deps.specs.length ||
      Number(manifest.verifyNextRow) !== 2) {
    throw new Error('BACKUP_EVIDENCE_CHECKPOINT_INCOMPLETE');
  }

  const fingerprintSheets = [];
  deps.specs.forEach(spec => {
    const meta = manifest.sheets.find(item => item && item.name === spec.name);
    if (!meta || meta.kind !== spec.kind ||
        Number(meta.lastRow) < 2 ||
        Number(meta.lastColumn) !== spec.headers.length ||
        Number(meta.dataRows) !== Number(meta.lastRow) - 1 ||
        Number(meta.verifiedRows) !== Number(meta.dataRows) ||
        JSON.stringify(meta.headers) !== JSON.stringify(spec.headers) ||
        !Number(meta.sourceSheetId) || !Number(meta.backupSheetId)) {
      throw new Error('BACKUP_EVIDENCE_MANIFEST_SHEET_INVALID:' + spec.name);
    }

    const backupSheet = deps.readBackupSheetMeta(backup, spec.name);
    const sourceSheet = deps.readSourceSheetMeta(spec.name);
    [backupSheet, sourceSheet].forEach((actual, index) => {
      const label = index === 0 ? 'BACKUP' : 'SOURCE';
      if (!actual ||
          Number(actual.sheetId) !== Number(index === 0 ? meta.backupSheetId : meta.sourceSheetId) ||
          Number(actual.lastRow) !== Number(meta.lastRow) ||
          Number(actual.lastColumn) !== Number(meta.lastColumn) ||
          JSON.stringify(actual.headers) !== JSON.stringify(spec.headers)) {
        throw new Error('BACKUP_EVIDENCE_' + label + '_SHEET_MISMATCH:' + spec.name);
      }
    });

    fingerprintSheets.push({
      kind:spec.kind,name:spec.name,
      sourceSheetId:Number(meta.sourceSheetId),
      backupSheetId:Number(meta.backupSheetId),
      lastRow:Number(meta.lastRow),lastColumn:Number(meta.lastColumn),
      dataRows:Number(meta.dataRows),verifiedRows:Number(meta.verifiedRows),
      headers:spec.headers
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
  if (!fingerprint) throw new Error('BACKUP_EVIDENCE_FINGERPRINT_UNAVAILABLE');

  return {
    ok:true,readOnly:true,evidenceType:'MANTUL_PRODUCTION_FACT_BACKUP',
    evidenceStatus:'BACKUP_CELL_VERIFY_PASS_CURRENT_SOURCE_REVISION_MATCH',
    source:{id:String(deps.sourceId),revision:revisionBefore},
    backup:{id:backupId,name:String(backup.name)},
    verifiedAt:String(manifest.verifiedAt),
    // Include manifest-pinned identities and dimensions for a later
    // full-cell comparison. These fields are diagnostic inputs, not client
    // authority; the runtime wrapper obtains them from this fresh read.
    sheets:fingerprintSheets.map(item => ({
      name:item.name,kind:item.kind,rows:item.dataRows,
      verifiedRows:item.verifiedRows,columns:item.lastColumn,
      sourceSheetId:item.sourceSheetId,backupSheetId:item.backupSheetId,
      lastRow:item.lastRow,lastColumn:item.lastColumn,headers:item.headers.slice()
    })),
    manifestFingerprint:fingerprint,
    fingerprintStrength:'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED',
    operationBinding:null,
    gateTransitionAllowed:false,
    message:'Backup evidence valid untuk identitas, manifest, struktur sheet, full-cell verification checkpoint, dan source revision saat pembacaan. Belum terikat ke maintenance operation ID.'
  };
}

/** Runtime read-only wrapper; intentionally not a gate transition or snapshot approval. */
function inspectMantulProductionFactBackupEvidence(backupSpreadsheetId) {
  const source = mantulProdBackupSource_();
  const deps = {
    sourceId:MANTUL_PROD_BACKUP_SOURCE_ID_,
    specs:MANTUL_PROD_BACKUP_SPECS_,
    openBackup:id => {
      const ss = SpreadsheetApp.openById(id);
      return {id:ss.getId(),name:ss.getName(),spreadsheet:ss};
    },
    readManifest:backup => mantulProdBackupReadManifest_(backup.spreadsheet),
    getSourceRevision:() => mantulProdBackupRevision_(),
    readBackupSheetMeta:(backup,name) => {
      const sh = backup.spreadsheet.getSheetByName(name);
      if (!sh) return null;
      return {
        sheetId:sh.getSheetId(),lastRow:sh.getLastRow(),
        lastColumn:sh.getLastColumn(),
        headers:sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(String)
      };
    },
    readSourceSheetMeta:name => {
      const sh = source.getSheetByName(name);
      if (!sh) return null;
      return {
        sheetId:sh.getSheetId(),lastRow:sh.getLastRow(),
        lastColumn:sh.getLastColumn(),
        headers:sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(String)
      };
    },
    digest:payload => Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,payload,Utilities.Charset.UTF_8
    ).map(byte => ('0'+((byte+256)%256).toString(16)).slice(-2)).join('')
  };
  const result = mantulProdBackupReadVerifiedEvidenceWithDeps_(deps,backupSpreadsheetId);
  Logger.log('MANTUL PRODUCTION FACT BACKUP EVIDENCE READ-ONLY\\n'+
    JSON.stringify(result,null,2));
  return result;
}

/** Fake-only contract tests for the read-only backup evidence reader. */
function testMantulProductionFactBackupEvidenceReader() {
  const specs = [
    {kind:'P2',name:'P2_OUTLET_FACT',headers:['YEAR','VAL']},
    {kind:'P34',name:'P34_EVENT_FACT',headers:['YEAR','VAL','CARTON']}
  ];
  const baseManifest = {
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
  function makeDeps(overrides) {
    const manifest = JSON.parse(JSON.stringify(baseManifest));
    const backupMeta = {
      P2_OUTLET_FACT:{sheetId:21,lastRow:4,lastColumn:2,headers:['YEAR','VAL']},
      P34_EVENT_FACT:{sheetId:22,lastRow:5,lastColumn:3,headers:['YEAR','VAL','CARTON']}
    };
    const sourceMeta = {
      P2_OUTLET_FACT:{sheetId:11,lastRow:4,lastColumn:2,headers:['YEAR','VAL']},
      P34_EVENT_FACT:{sheetId:12,lastRow:5,lastColumn:3,headers:['YEAR','VAL','CARTON']}
    };
    const state = Object.assign({
      manifest:manifest,backupMeta:backupMeta,sourceMeta:sourceMeta,
      revision:'REV-7',backupId:'BACKUP-1',backupName:'BACKUP-NAME',
      digestCalls:0
    },overrides||{});
    return {
      state:state,
      deps:{
        sourceId:'SOURCE-1',specs:specs,
        openBackup:id=>({id:state.backupId,name:state.backupName}),
        readManifest:()=>state.manifest,
        getSourceRevision:()=>state.revision,
        readBackupSheetMeta:(backup,name)=>state.backupMeta[name]||null,
        readSourceSheetMeta:name=>state.sourceMeta[name]||null,
        digest:payload=>{state.digestCalls++;return 'FAKE-SHA256-'+payload.length;}
      }
    };
  }
  let tests=0,failures=[];
  function check(name,fn) {
    tests++;
    try {if(fn()!==true) failures.push(name);}
    catch(err) {failures.push(name+':'+String(err&&err.message||err));}
  }
  function rejects(name,setup,expected) {
    check(name,()=>{
      const x=makeDeps();setup(x.state);
      try {mantulProdBackupReadVerifiedEvidenceWithDeps_(x.deps,'BACKUP-1');return false;}
      catch(err) {return String(err.message)===expected;}
    });
  }
  check('VALID_EVIDENCE_READ_ONLY_AND_FINGERPRINTED',()=>{
    const x=makeDeps(),out=mantulProdBackupReadVerifiedEvidenceWithDeps_(x.deps,'BACKUP-1');
    return out.ok===true&&out.readOnly===true&&
      out.gateTransitionAllowed===false&&out.operationBinding===null&&
      out.manifestFingerprint.indexOf('FAKE-SHA256-')===0&&x.state.digestCalls===1;
  });
  rejects('WRONG_BACKUP_ID_REJECTED',s=>{s.backupId='OTHER';},'BACKUP_EVIDENCE_IDENTITY_MISMATCH');
  rejects('NON_PASS_PHASE_REJECTED',s=>{s.manifest.phase='VERIFYING_CELLS';},'BACKUP_EVIDENCE_NOT_CELL_VERIFIED');
  rejects('SOURCE_REVISION_DRIFT_REJECTED',s=>{s.revision='REV-8';},'BACKUP_EVIDENCE_SOURCE_REVISION_MISMATCH');
  rejects('INCOMPLETE_VERIFY_ROWS_REJECTED',s=>{s.manifest.sheets[0].verifiedRows=2;},'BACKUP_EVIDENCE_MANIFEST_SHEET_INVALID:P2_OUTLET_FACT');
  rejects('MISSING_BACKUP_SHEET_REJECTED',s=>{delete s.backupMeta.P34_EVENT_FACT;},'BACKUP_EVIDENCE_BACKUP_SHEET_MISMATCH:P34_EVENT_FACT');
  rejects('SOURCE_SHEET_ID_DRIFT_REJECTED',s=>{s.sourceMeta.P2_OUTLET_FACT.sheetId=999;},'BACKUP_EVIDENCE_SOURCE_SHEET_MISMATCH:P2_OUTLET_FACT');
  rejects('HEADER_DRIFT_REJECTED',s=>{s.backupMeta.P2_OUTLET_FACT.headers=['YEAR','WRONG'];},'BACKUP_EVIDENCE_BACKUP_SHEET_MISMATCH:P2_OUTLET_FACT');
  rejects('VERIFY_CHECKPOINT_INCOMPLETE_REJECTED',s=>{s.manifest.verifySheetIndex=1;},'BACKUP_EVIDENCE_CHECKPOINT_INCOMPLETE');

  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,
    message:'Fake verified-backup evidence reader tests passed. No spreadsheet, gate state, Script Properties, audit ledger, or production resource was accessed.'};
  Logger.log('MANTUL PRODUCTION FACT BACKUP EVIDENCE READER TEST\\n'+
    JSON.stringify(report,null,2));
  return report;
}
