/**
 * MANTUL PRODUCTION FACT RESTORE — PREFLIGHT + ISOLATED REHEARSAL ONLY
 *
 * This first stage deliberately contains NO function that writes to the
 * production spreadsheet. It validates the verified production backup,
 * reports live workbook grid headroom, and rehearses restore using a new,
 * isolated workbook copied from that production backup.
 *
 * Production restore/promotion is intentionally NOT implemented here.
 */
const MANTUL_PROD_RESTORE_SOURCE_ID_ = '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI';
const MANTUL_PROD_RESTORE_BACKUP_ID_ = '1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc';
const MANTUL_PROD_RESTORE_BACKUP_NAME_ = 'MANTUL PRODUCTION FACT BACKUP - 20261202-192755';
const MANTUL_PROD_RESTORE_BACKUP_MANIFEST_ = '__MANTUL_PROD_BACKUP_MANIFEST';
const MANTUL_PROD_RESTORE_TEST_MANIFEST_ = '__MANTUL_PROD_RESTORE_TEST_MANIFEST';
const MANTUL_PROD_RESTORE_TEST_PREFIX_ = 'MANTUL PROD BACKUP RESTORE REHEARSAL - TEST ONLY - ';
const MANTUL_PROD_RESTORE_TEST_PRE_PREFIX_ = '__MANTUL_PROD_PRE_RESTORE_';
const MANTUL_PROD_RESTORE_TEST_NEW_PREFIX_ = '__MANTUL_PROD_RESTORE_NEW_';
const MANTUL_PROD_RESTORE_BATCH_ROWS_ = 1000;
const MANTUL_PROD_RESTORE_SLICE_MS_ = 150000;
const MANTUL_PROD_RESTORE_SHEETS_ = [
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

function mantulProdRestoreReadBackup_() {
  const backup = SpreadsheetApp.openById(MANTUL_PROD_RESTORE_BACKUP_ID_);
  if (backup.getId() === MANTUL_PROD_RESTORE_SOURCE_ID_ ||
      backup.getName() !== MANTUL_PROD_RESTORE_BACKUP_NAME_) {
    throw new Error('STOP: identitas backup produksi tidak cocok.');
  }
  const manifestSheet = backup.getSheetByName(MANTUL_PROD_RESTORE_BACKUP_MANIFEST_);
  if (!manifestSheet || manifestSheet.getLastRow() < 2) {
    throw new Error('STOP: manifest backup produksi tidak ditemukan.');
  }
  const manifest = JSON.parse(String(manifestSheet.getRange(2,2).getValue()));
  if (manifest.kind !== 'MANTUL_PRODUCTION_FACT_BACKUP' ||
      manifest.phase !== 'PRODUCTION_BACKUP_CELL_VERIFY_PASS' ||
      manifest.sourceId !== MANTUL_PROD_RESTORE_SOURCE_ID_ ||
      manifest.backupId !== backup.getId() ||
      manifest.backupName !== backup.getName() ||
      !manifest.verifiedAt ||
      !Array.isArray(manifest.sheets) || manifest.sheets.length !== 2) {
    throw new Error('STOP: backup belum PASS atau manifest tidak cocok.');
  }
  MANTUL_PROD_RESTORE_SHEETS_.forEach(spec => {
    const meta = manifest.sheets.find(s => s.name === spec.name && s.kind === spec.kind);
    const sh = backup.getSheetByName(spec.name);
    if (!meta || !sh || sh.getSheetId() !== meta.backupSheetId ||
        sh.getLastRow() !== meta.lastRow || sh.getLastColumn() !== meta.lastColumn ||
        meta.lastColumn !== spec.headers.length ||
        JSON.stringify(meta.headers) !== JSON.stringify(spec.headers)) {
      throw new Error('STOP: metadata/dimensi backup tidak cocok: '+spec.name);
    }
    const headers = sh.getRange(1,1,1,spec.headers.length).getDisplayValues()[0].map(String);
    if (JSON.stringify(headers) !== JSON.stringify(spec.headers)) {
      throw new Error('STOP: header backup tidak cocok: '+spec.name);
    }
  });
  return {backup:backup,manifest:manifest};
}

function mantulProdRestoreSaveBackupManifest_(backup, manifest) {
  const sh=backup.getSheetByName(MANTUL_PROD_RESTORE_BACKUP_MANIFEST_);
  if(!sh)throw new Error('Manifest backup produksi hilang.');
  manifest.updatedAt=new Date().toISOString();
  sh.getRange(1,1,2,2).setValues([
    ['MANTUL_PRODUCTION_FACT_BACKUP_MANIFEST','JSON'],
    ['MANIFEST',JSON.stringify(manifest)]
  ]);
  SpreadsheetApp.flush();
}

function mantulProdRestoreCurrentTestTargetId_() {
  const ctx=mantulProdRestoreReadBackup_();
  const rehearsal=ctx.manifest.restoreRehearsal;
  if(!rehearsal||!rehearsal.targetId)throw new Error('Rehearsal belum dimulai. Jalankan startMantulProductionBackupRestoreRehearsalOnCopy() satu kali.');
  return String(rehearsal.targetId);
}

function mantulProdRestoreSaveTestManifest_(target, manifest) {
  const sh = target.getSheetByName(MANTUL_PROD_RESTORE_TEST_MANIFEST_);
  if (!sh) throw new Error('Manifest rehearsal hilang.');
  manifest.updatedAt = new Date().toISOString();
  sh.getRange(1,1,2,2).setValues([
    ['MANTUL_PRODUCTION_BACKUP_RESTORE_REHEARSAL','JSON'],
    ['MANIFEST',JSON.stringify(manifest)]
  ]);
  SpreadsheetApp.flush();
}

function mantulProdRestoreReadTestManifest_(target) {
  const sh = target.getSheetByName(MANTUL_PROD_RESTORE_TEST_MANIFEST_);
  if (!sh || sh.getLastRow() < 2) throw new Error('Manifest rehearsal tidak ditemukan.');
  return JSON.parse(String(sh.getRange(2,2).getValue()));
}

/**
 * Rehearsal-only grid compaction. FACT schemas use 16/19 columns while copied
 * backup tabs retain 26 allocated columns. Trimming unused columns keeps the
 * isolated target below the 10M-cell workbook limit during two-sheet staging.
 */
function mantulProdRestoreTrimExtraColumns_(sheet, keepColumns) {
  const maxColumns=sheet.getMaxColumns();
  if(maxColumns>keepColumns)sheet.deleteColumns(keepColumns+1,maxColumns-keepColumns);
  if(sheet.getMaxColumns()!==keepColumns) {
    throw new Error('Gagal memangkas kolom target rehearsal: '+sheet.getName());
  }
}

/**
 * Read-only production preflight. No sheet, property, cache, or trigger writes.
 * Reports whether the current live FACT still matches the verified backup and
 * estimates the extra grid cells required for a safe staged replacement.
 */
function inspectMantulProductionRestoreReadiness() {
  const started = Date.now();
  const ctx = mantulProdRestoreReadBackup_();
  const source = SpreadsheetApp.openById(MANTUL_PROD_RESTORE_SOURCE_ID_);
  const configured = getDatabase_();
  if (source.getId() !== configured.getId() ||
      source.getName() !== ctx.manifest.sourceName) {
    throw new Error('STOP: database production aktif tidak sama dengan source backup.');
  }
  const revision = String(getDatabaseRevision_() || '');
  const revisionStable = revision === String(ctx.manifest.sourceRevisionBefore) &&
    revision === String(ctx.manifest.sourceRevisionAfterCopy);
  const props = PropertiesService.getScriptProperties();
  const sheetResults = [];
  let replacementCells = 0;
  MANTUL_PROD_RESTORE_SHEETS_.forEach(spec => {
    const meta = ctx.manifest.sheets.find(s => s.name === spec.name);
    const live = source.getSheetByName(spec.name);
    const backup = ctx.backup.getSheetByName(spec.name);
    if (!live || !backup || live.getSheetId() !== meta.sourceSheetId ||
        live.getLastRow() !== meta.lastRow || live.getLastColumn() !== meta.lastColumn) {
      throw new Error('STOP: FACT live sudah berubah sejak backup: '+spec.name);
    }
    const liveHeaders = live.getRange(1,1,1,spec.headers.length).getDisplayValues()[0].map(String);
    if (JSON.stringify(liveHeaders) !== JSON.stringify(spec.headers)) {
      throw new Error('STOP: header FACT live berubah: '+spec.name);
    }
    replacementCells += backup.getMaxRows() * backup.getMaxColumns();
    sheetResults.push({
      sheet:spec.name, sheetId:live.getSheetId(), rows:meta.dataRows,
      columns:meta.lastColumn, maxRows:live.getMaxRows(),
      maxColumns:live.getMaxColumns(), backupSheetId:backup.getSheetId(),
      dimensionsMatch:true, headersMatch:true
    });
  });
  const currentGridCells = source.getSheets().reduce(
    (sum,sh)=>sum+sh.getMaxRows()*sh.getMaxColumns(),0);
  const projectedGridCells = currentGridCells + replacementCells;
  const gridHeadroom = projectedGridCells <= 10000000;
  const selectors = {
    p2:props.getProperty('PAGE2_FACT_STATUS') === 'COMPLETE' &&
      props.getProperty('PAGE2_FACT_SOURCE_ID') === source.getId() &&
      Number(props.getProperty('PAGE2_FACT_WRITTEN')||0) ===
        source.getSheetByName('P2_OUTLET_FACT').getLastRow()-1,
    p34:props.getProperty('PAGE34_FACT_STATUS') === 'COMPLETE' &&
      props.getProperty('PAGE34_FACT_SOURCE_ID') === source.getId() &&
      Number(props.getProperty('PAGE34_FACT_WRITTEN')||0) ===
        source.getSheetByName('P34_EVENT_FACT').getLastRow()-1
  };
  const report = {
    ok:revisionStable && selectors.p2 && selectors.p34,
    readOnly:true,
    phase:revisionStable && selectors.p2 && selectors.p34
      ? 'PRODUCTION_RESTORE_PREFLIGHT_READY_FOR_ISOLATED_REHEARSAL'
      : 'PRODUCTION_RESTORE_PREFLIGHT_BLOCKED',
    source:{id:source.getId(),name:source.getName(),revision:revision},
    backup:{id:ctx.backup.getId(),name:ctx.backup.getName(),
      phase:ctx.manifest.phase,verifiedAt:ctx.manifest.verifiedAt},
    revisionStable:revisionStable,selectors:selectors,sheets:sheetResults,
    productionStagingCapacityReady:gridHeadroom,
    workbookGrid:{currentCells:currentGridCells,
      replacementCellsIfCopiedIntoProduction:replacementCells,
      projectedCellsIfBothReplacementsStaged:projectedGridCells,
      googleSheetsCellLimit:10000000,
      enoughHeadroomForTwoStagedReplacements:gridHeadroom},
    elapsedMs:Date.now()-started,
    message:'Read-only preflight saja. Belum membuat pra-restore backup, belum menyalin tab ke production, dan belum melakukan restore.'
  };
  Logger.log('MANTUL PRODUCTION RESTORE READINESS (READ ONLY)\n'+JSON.stringify(report,null,2));
  return report;
}

/**
 * Creates an isolated rehearsal target from the verified PRODUCTION backup,
 * then corrupts four cells in that target only. Never opens the live source
 * for writing. One-time START: if a target already exists, inspect it instead.
 */
function startMantulProductionBackupRestoreRehearsalOnCopy() {
  const ctx = mantulProdRestoreReadBackup_();
  if (ctx.manifest.restoreRehearsal) {
    throw new Error('STOP: rehearsal target sudah tercatat. Jangan START ulang; jalankan inspectMantulProductionBackupRestoreRehearsalOnCopy().');
  }
  const target = SpreadsheetApp.create(
    MANTUL_PROD_RESTORE_TEST_PREFIX_+
    Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss')
  );
  const manifest = {
    version:1,kind:'MANTUL_PRODUCTION_BACKUP_RESTORE_REHEARSAL',
    phase:'CREATING_TARGET',createdAt:new Date().toISOString(),
    sourceId:ctx.manifest.sourceId,backupId:ctx.backup.getId(),
    backupName:ctx.backup.getName(),targetId:target.getId(),
    targetName:target.getName(),sheets:[],verifySheetIndex:0,verifyNextRow:2
  };
  try {
    const defaultSheet = target.getSheets()[0];
    defaultSheet.setName(MANTUL_PROD_RESTORE_TEST_MANIFEST_);
    defaultSheet.getRange(1,1,2,2).setValues([
      ['MANTUL_PRODUCTION_BACKUP_RESTORE_REHEARSAL','JSON'],
      ['MANIFEST',JSON.stringify(manifest)]
    ]);
    ctx.manifest.restoreRehearsal = {phase:'CREATING_TARGET',targetId:target.getId(),
      targetName:target.getName(),createdAt:manifest.createdAt};
    mantulProdRestoreSaveBackupManifest_(ctx.backup,ctx.manifest);
    MANTUL_PROD_RESTORE_SHEETS_.forEach(spec => {
      const backupSheet = ctx.backup.getSheetByName(spec.name);
      const copied = backupSheet.copyTo(target);
      copied.setName(spec.name);
      mantulProdRestoreTrimExtraColumns_(copied,spec.headers.length);
      manifest.sheets.push({
        kind:spec.kind,name:spec.name,lastRow:backupSheet.getLastRow(),
        lastColumn:backupSheet.getLastColumn(),dataRows:backupSheet.getLastRow()-1,
        headers:spec.headers,verifiedRows:0
      });
    });
    const p2 = target.getSheetByName('P2_OUTLET_FACT');
    const p34 = target.getSheetByName('P34_EVENT_FACT');
    p2.getRange(2,1).setValue('__PRODUCTION_BACKUP_RESTORE_TEST_CORRUPTION_P2__');
    p2.getRange(2,15).setValue('__PRODUCTION_BACKUP_RESTORE_TEST_CORRUPTED_VAL_P2__');
    p34.getRange(2,1).setValue('__PRODUCTION_BACKUP_RESTORE_TEST_CORRUPTION_P34__');
    p34.getRange(2,15).setValue('__PRODUCTION_BACKUP_RESTORE_TEST_CORRUPTED_VAL_P34__');
    manifest.phase = 'CORRUPTED_AWAITING_RESTORE';
    manifest.corruptedAt = new Date().toISOString();
    mantulProdRestoreSaveTestManifest_(target,manifest);
  } catch(err) {
    throw new Error('Rehearsal target mungkin sudah terbentuk; jangan ulangi START. Target ID: '+
      target.getId()+'. Detail: '+err.message);
  }
  const report = {
    ok:true,testOnly:true,phase:manifest.phase,targetId:target.getId(),
    targetName:target.getName(),backupId:ctx.backup.getId(),
    deliberatelyCorrupted:['P2_OUTLET_FACT!A2','P2_OUTLET_FACT!O2',
      'P34_EVENT_FACT!A2','P34_EVENT_FACT!O2'],
    message:'Hanya target rehearsal baru yang diubah. Production dan backup sumber hanya dibaca.'
  };
  Logger.log('MANTUL PRODUCTION BACKUP RESTORE REHEARSAL START\n'+JSON.stringify(report,null,2));
  return report;
}

function inspectMantulProductionBackupRestoreRehearsalOnCopy() {
  const targetId=mantulProdRestoreCurrentTestTargetId_();
  return inspectMantulProductionBackupRestoreRehearsalTarget(targetId);
}

function inspectMantulProductionBackupRestoreRehearsalTarget(targetSpreadsheetId) {
  if (!targetSpreadsheetId || targetSpreadsheetId === MANTUL_PROD_RESTORE_SOURCE_ID_ ||
      targetSpreadsheetId === MANTUL_PROD_RESTORE_BACKUP_ID_) {
    throw new Error('STOP: target rehearsal ID kosong atau menunjuk source/backup.');
  }
  const ctx = mantulProdRestoreReadBackup_();
  const target = SpreadsheetApp.openById(String(targetSpreadsheetId));
  const manifest = mantulProdRestoreReadTestManifest_(target);
  if (manifest.targetId !== target.getId() || manifest.targetName !== target.getName() ||
      manifest.backupId !== ctx.backup.getId()) {
    throw new Error('STOP: identitas target rehearsal tidak cocok.');
  }
  return {
    ok:true,readOnly:true,testOnly:true,phase:manifest.phase,
    target:{id:target.getId(),name:target.getName()},
    backup:{id:ctx.backup.getId(),name:ctx.backup.getName()},
    verification:{sheetIndex:manifest.verifySheetIndex,nextRow:manifest.verifyNextRow},
    preRestoreSnapshot:{id:manifest.preRestoreSnapshotId||null,name:manifest.preRestoreSnapshotName||null},
    sheets:manifest.sheets.map(meta=>{
      const sh=target.getSheetByName(meta.name);
      return {name:meta.name,rows:meta.dataRows,verifiedRows:meta.verifiedRows||0,
        columns:meta.lastColumn,targetRows:sh?Math.max(0,sh.getLastRow()-1):0,
        targetColumns:sh?sh.getLastColumn():0,
        preRestorePreserved:!!target.getSheetByName(MANTUL_PROD_RESTORE_TEST_PRE_PREFIX_+meta.name)};
    })
  };
}

function restoreMantulProductionBackupRehearsalOnCopy() {
  const targetSpreadsheetId=mantulProdRestoreCurrentTestTargetId_();
  if (targetSpreadsheetId === MANTUL_PROD_RESTORE_SOURCE_ID_ ||
      targetSpreadsheetId === MANTUL_PROD_RESTORE_BACKUP_ID_) {
    throw new Error('STOP: target rehearsal ID menunjuk source/backup.');
  }
  const ctx=mantulProdRestoreReadBackup_();
  const target=SpreadsheetApp.openById(String(targetSpreadsheetId));
  const manifest=mantulProdRestoreReadTestManifest_(target);
  if(manifest.targetId!==target.getId()||manifest.targetName!==target.getName()||
     manifest.backupId!==ctx.backup.getId()) {
    throw new Error('STOP: identitas target rehearsal tidak cocok.');
  }
  if(manifest.phase==='RESTORE_CELL_VERIFY_PASS')
    throw new Error('Rehearsal sudah PASS; tidak perlu restore ulang.');
  if(manifest.phase==='RESTORE_COMPLETE_AWAITING_VERIFY')
    return inspectMantulProductionBackupRestoreRehearsalTarget(target.getId());
  if(!['CORRUPTED_AWAITING_RESTORE','RESTORE_IN_PROGRESS',
       'PRE_RESTORE_SNAPSHOT_READY'].includes(manifest.phase))
    throw new Error('Phase tidak valid untuk restore rehearsal: '+manifest.phase);

  // Keep the corrupted pre-restore FACTs in a SEPARATE workbook. This avoids
  // doubling the ~5.64M-cell FACT footprint inside the rehearsal target.
  if(!manifest.preRestoreSnapshotId) {
    const snapshot=SpreadsheetApp.create(
      'MANTUL PROD RESTORE PRE-RESTORE SNAPSHOT - TEST ONLY - '+
      Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss')
    );
    try {
      const defaultSheet=snapshot.getSheets()[0];
      defaultSheet.setName('__MANTUL_PRE_RESTORE_MANIFEST');
      defaultSheet.getRange(1,1,2,2).setValues([
        ['MANTUL_PRODUCTION_RESTORE_PRE_SNAPSHOT','JSON'],
        ['MANIFEST',JSON.stringify({
          kind:'MANTUL_PRODUCTION_RESTORE_PRE_SNAPSHOT',
          testOnly:true,targetId:target.getId(),backupId:ctx.backup.getId(),
          createdAt:new Date().toISOString()
        })]
      ]);
      MANTUL_PROD_RESTORE_SHEETS_.forEach(spec=>{
        const current=target.getSheetByName(spec.name);
        if(!current)throw new Error('FACT target hilang sebelum snapshot: '+spec.name);
        const copied=current.copyTo(snapshot);
        copied.setName(spec.name);
        if(copied.getLastRow()!==current.getLastRow()||
           copied.getLastColumn()!==current.getLastColumn())
          throw new Error('Dimensi snapshot pra-restore berbeda: '+spec.name);
      });
      manifest.preRestoreSnapshotId=snapshot.getId();
      manifest.preRestoreSnapshotName=snapshot.getName();
      manifest.preRestoreSnapshotAt=new Date().toISOString();
      manifest.phase='PRE_RESTORE_SNAPSHOT_READY';
      mantulProdRestoreSaveTestManifest_(target,manifest);
    } catch(err) {
      throw new Error('Snapshot pra-restore mungkin sudah terbentuk; jangan hapus/ulang START. Target: '+
        target.getId()+', snapshot: '+snapshot.getId()+'. Detail: '+err.message);
    }
  }

  // Replace one canonical FACT at a time: delete the corrupted tab first,
  // then copy its verified backup tab into the freed grid capacity.
  manifest.phase='RESTORE_IN_PROGRESS';
  mantulProdRestoreSaveTestManifest_(target,manifest);
  MANTUL_PROD_RESTORE_SHEETS_.forEach(spec=>{
    const canonical=target.getSheetByName(spec.name);
    if(canonical)target.deleteSheet(canonical);
    const tempName=MANTUL_PROD_RESTORE_TEST_NEW_PREFIX_+spec.kind;
    const stale=target.getSheetByName(tempName);
    if(stale)target.deleteSheet(stale);
    const replacement=ctx.backup.getSheetByName(spec.name).copyTo(target);
    replacement.setName(spec.name);
    const meta=manifest.sheets.find(s=>s.name===spec.name);
    if(!meta||replacement.getLastRow()!==meta.lastRow||
       replacement.getLastColumn()!==spec.headers.length)
      throw new Error('Replacement rehearsal tidak cocok: '+spec.name);
    manifest.restoredSheets=manifest.restoredSheets||[];
    if(!manifest.restoredSheets.includes(spec.name))
      manifest.restoredSheets.push(spec.name);
    mantulProdRestoreSaveTestManifest_(target,manifest);
  });

  manifest.phase='RESTORE_COMPLETE_AWAITING_VERIFY';
  manifest.restoredAt=new Date().toISOString();
  manifest.verifySheetIndex=0;manifest.verifyNextRow=2;
  manifest.sheets.forEach(s=>s.verifiedRows=0);
  mantulProdRestoreSaveTestManifest_(target,manifest);
  const report={ok:true,testOnly:true,phase:manifest.phase,
    targetId:target.getId(),backupId:ctx.backup.getId(),
    preRestoreSnapshotId:manifest.preRestoreSnapshotId,
    preRestoreCopiesPreserved:true,
    sheets:manifest.sheets.map(s=>({sheet:s.name,rows:s.dataRows,columns:s.lastColumn})),
    message:'Restore hanya pada target rehearsal. Salinan pra-restore disimpan di workbook terpisah untuk menghindari batas 10 juta cell. Jalankan verifyMantulProductionBackupRestoreRehearsalOnCopy() untuk verifikasi resumable.'};
  Logger.log('MANTUL PRODUCTION BACKUP RESTORE REHEARSAL RESTORE\n'+JSON.stringify(report,null,2));
  return report;
}

function verifyMantulProductionBackupRestoreRehearsalOnCopy() {
  const targetSpreadsheetId=mantulProdRestoreCurrentTestTargetId_();
  if (targetSpreadsheetId === MANTUL_PROD_RESTORE_SOURCE_ID_ ||
      targetSpreadsheetId === MANTUL_PROD_RESTORE_BACKUP_ID_) {
    throw new Error('STOP: target rehearsal ID menunjuk source/backup.');
  }
  const started=Date.now(),ctx=mantulProdRestoreReadBackup_();
  const target=SpreadsheetApp.openById(String(targetSpreadsheetId));
  const manifest=mantulProdRestoreReadTestManifest_(target);
  if(manifest.targetId!==target.getId()||manifest.targetName!==target.getName()||
     manifest.backupId!==ctx.backup.getId())throw new Error('STOP: identitas target/backup tidak cocok.');
  if(manifest.phase==='RESTORE_CELL_VERIFY_PASS')throw new Error('Rehearsal sudah PASS.');
  if(!['RESTORE_COMPLETE_AWAITING_VERIFY','RESTORE_VERIFYING'].includes(manifest.phase))
    throw new Error('STOP: restore rehearsal belum selesai.');
  manifest.phase='RESTORE_VERIFYING';
  let comparedThisRun=0;
  while(manifest.verifySheetIndex<manifest.sheets.length&&
        Date.now()-started<MANTUL_PROD_RESTORE_SLICE_MS_) {
    const meta=manifest.sheets[manifest.verifySheetIndex];
    const expected=ctx.backup.getSheetByName(meta.name),actual=target.getSheetByName(meta.name);
    if(!expected||!actual||expected.getLastRow()!==meta.lastRow||
       actual.getLastRow()!==meta.lastRow||expected.getLastColumn()!==meta.lastColumn||
       actual.getLastColumn()!==meta.lastColumn)throw new Error('STOP: dimensi restore rehearsal berbeda: '+meta.name);
    const eh=expected.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    const ah=actual.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    if(JSON.stringify(eh)!==JSON.stringify(ah)||JSON.stringify(eh)!==JSON.stringify(meta.headers))
      throw new Error('STOP: header restore rehearsal berbeda: '+meta.name);
    if(manifest.verifyNextRow>meta.lastRow) {
      manifest.verifySheetIndex++;manifest.verifyNextRow=2;
      mantulProdRestoreSaveTestManifest_(target,manifest);continue;
    }
    const offset=manifest.verifyNextRow;
    const count=Math.min(MANTUL_PROD_RESTORE_BATCH_ROWS_,meta.lastRow-offset+1);
    const a=expected.getRange(offset,1,count,meta.lastColumn).getValues();
    const b=actual.getRange(offset,1,count,meta.lastColumn).getValues();
    for(let r=0;r<count;r++)if(JSON.stringify(a[r])!==JSON.stringify(b[r]))
      throw new Error('STOP: cell mismatch '+meta.name+' row '+(offset+r));
    manifest.verifyNextRow=offset+count;
    meta.verifiedRows=(meta.verifiedRows||0)+count;
    comparedThisRun+=count;
    mantulProdRestoreSaveTestManifest_(target,manifest);
  }
  if(manifest.verifySheetIndex>=manifest.sheets.length) {
    manifest.phase='RESTORE_CELL_VERIFY_PASS';
    manifest.verifiedAt=new Date().toISOString();
    mantulProdRestoreSaveTestManifest_(target,manifest);
  }
  const report={ok:manifest.phase==='RESTORE_CELL_VERIFY_PASS',testOnly:true,
    phase:manifest.phase,targetId:target.getId(),backupId:ctx.backup.getId(),
    comparedRowsThisRun:comparedThisRun,
    progress:manifest.sheets.map(s=>({sheet:s.name,rows:s.dataRows,
      verifiedRows:s.verifiedRows||0,columns:s.lastColumn})),
    elapsedMs:Date.now()-started,preRestoreCopiesPreserved:true,
    message:manifest.phase==='RESTORE_CELL_VERIFY_PASS'
      ? 'Seluruh header, dimensi, dan cell hasil restore cocok dengan backup produksi. Ini hanya rehearsal terisolasi.'
      : 'Verifikasi belum selesai; jalankan fungsi yang sama lagi untuk melanjutkan checkpoint.'};
  Logger.log('MANTUL PRODUCTION BACKUP RESTORE REHEARSAL VERIFY\n'+JSON.stringify(report,null,2));
  return report;
}

/*
 * PRODUCTION RESTORE IS NOT IMPLEMENTED IN THIS FILE.
 * Do not add a live promotion function until:
 * 1) this production-backup-based rehearsal passes;
 * 2) pre-restore backup creation + full-cell verification is implemented;
 * 3) production grid/copy strategy and selector/cache consequences are reviewed;
 * 4) the user separately approves a specific production restore operation.
 */
