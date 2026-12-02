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
