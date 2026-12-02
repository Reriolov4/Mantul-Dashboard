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


/* ========================================================================
 * GRID-SAFE IN-PLACE RESTORE REHEARSAL — ISOLATED WORKBOOKS ONLY
 *
 * These functions create a fresh test target copied from the verified
 * production backup. They never write to the production spreadsheet or the
 * verified backup. A pre-restore snapshot is copied to a separate workbook,
 * cell-verified, and only then used as the rehearsal's recovery source.
 * ====================================================================== */

const MANTUL_INPLACE_TEST_PREFIX_='MANTUL IN-PLACE RESTORE REHEARSAL - TEST ONLY - ';
const MANTUL_INPLACE_SNAPSHOT_PREFIX_='MANTUL IN-PLACE PRE-RESTORE SNAPSHOT - TEST ONLY - ';
const MANTUL_INPLACE_MANIFEST_='__MANTUL_INPLACE_RESTORE_MANIFEST';
const MANTUL_INPLACE_BATCH_ROWS_=500;
const MANTUL_INPLACE_SLICE_MS_=120000;

function mantulInPlaceReadManifest_(ss) {
  const sh=ss.getSheetByName(MANTUL_INPLACE_MANIFEST_);
  if(!sh||sh.getLastRow()<2)throw new Error('Manifest in-place rehearsal tidak ditemukan.');
  const m=JSON.parse(String(sh.getRange(2,2).getValue()));
  if(m.kind!=='MANTUL_INPLACE_RESTORE_REHEARSAL'||m.targetId!==ss.getId()||
     m.backupId!==MANTUL_PROD_RESTORE_BACKUP_ID_||
     m.backupName!==MANTUL_PROD_RESTORE_BACKUP_NAME_)
    throw new Error('STOP: identitas manifest in-place rehearsal tidak cocok.');
  return m;
}
function mantulInPlaceSaveManifest_(ss,m) {
  const sh=ss.getSheetByName(MANTUL_INPLACE_MANIFEST_);
  if(!sh)throw new Error('Manifest in-place rehearsal hilang.');
  m.updatedAt=new Date().toISOString();
  sh.getRange(1,1,2,2).setValues([
    ['MANTUL_INPLACE_RESTORE_REHEARSAL','JSON'],['MANIFEST',JSON.stringify(m)]
  ]);
  SpreadsheetApp.flush();
}
function mantulInPlaceOpenTarget_() {
  const ctx=mantulProdRestoreReadBackup_();
  const id=ctx.manifest.inPlaceRestoreRehearsal&&ctx.manifest.inPlaceRestoreRehearsal.targetId;
  if(!id)throw new Error('In-place rehearsal belum dimulai.');
  if(id===MANTUL_PROD_RESTORE_SOURCE_ID_||id===ctx.backup.getId())
    throw new Error('STOP: target ID menunjuk production/backup.');
  const target=SpreadsheetApp.openById(String(id));
  const m=mantulInPlaceReadManifest_(target);
  return {ctx:ctx,target:target,manifest:m};
}


function mantulInPlaceAssertGridRoom_(target,sourceSheet) {
  const current=target.getSheets().reduce((n,s)=>n+s.getMaxRows()*s.getMaxColumns(),0);
  const projected=current+sourceSheet.getMaxRows()*sourceSheet.getMaxColumns();
  if(projected>10000000)throw new Error('STOP: target rehearsal grid limit guard. Current='+current+
    ', incoming='+sourceSheet.getMaxRows()*sourceSheet.getMaxColumns()+
    ', projected='+projected+', limit=10000000.');
}

/** One-time creation of a fresh isolated target. No production writes. */
function startMantulInPlaceRestoreRehearsal() {
  const ctx=mantulProdRestoreReadBackup_();
  if(ctx.manifest.inPlaceRestoreRehearsal)
    throw new Error('STOP: in-place rehearsal sudah tercatat. Jangan START ulang; inspect target yang ada.');
  const target=SpreadsheetApp.create(MANTUL_INPLACE_TEST_PREFIX_+
    Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss'));
  const m={version:1,kind:'MANTUL_INPLACE_RESTORE_REHEARSAL',
    phase:'CREATING_TARGET',createdAt:new Date().toISOString(),
    sourceId:ctx.manifest.sourceId,backupId:ctx.backup.getId(),
    backupName:ctx.backup.getName(),targetId:target.getId(),targetName:target.getName(),
    sheets: MANTUL_PROD_RESTORE_SHEETS_.map(s=>({kind:s.kind,name:s.name,
      lastRow:ctx.backup.getSheetByName(s.name).getLastRow(),
      lastColumn:s.headers.length,dataRows:ctx.backup.getSheetByName(s.name).getLastRow()-1,
      headers:s.headers,restoreSheetIndex:0,restoreNextRow:1,
      verifyRows:0,snapshotVerifyRows:0})),
    snapshotId:null,restoreSheetIndex:0,restoreNextRow:1,
    verifySheetIndex:0,verifyNextRow:1,
    snapshotVerifySheetIndex:0,snapshotVerifyNextRow:1};
  try {
    const def=target.getSheets()[0];
    def.setName(MANTUL_INPLACE_MANIFEST_);
    def.getRange(1,1,2,2).setValues([
      ['MANTUL_INPLACE_RESTORE_REHEARSAL','JSON'],['MANIFEST',JSON.stringify(m)]
    ]);
    ctx.manifest.inPlaceRestoreRehearsal={phase:'CREATING_TARGET',targetId:target.getId(),
      targetName:target.getName(),createdAt:m.createdAt};
    mantulProdRestoreSaveBackupManifest_(ctx.backup,ctx.manifest);
    MANTUL_PROD_RESTORE_SHEETS_.forEach(spec=>{
      const b=ctx.backup.getSheetByName(spec.name);
      mantulInPlaceAssertGridRoom_(target,b);
      const copy=b.copyTo(target);
      copy.setName(spec.name);
      mantulProdRestoreTrimExtraColumns_(copy,spec.headers.length);
      if(copy.getLastRow()!==b.getLastRow()||copy.getLastColumn()!==spec.headers.length)
        throw new Error('Dimensi initial copy tidak cocok: '+spec.name);
    });
    m.sheets.forEach(meta=>{meta.targetSheetId=target.getSheetByName(meta.name).getSheetId();});
    mantulInPlaceSaveManifest_(target,m);
    target.getSheetByName('P2_OUTLET_FACT').getRange(2,1).setValue('__INPLACE_TEST_CORRUPTED_P2__');
    target.getSheetByName('P2_OUTLET_FACT').getRange(2,15).setValue('__INPLACE_TEST_CORRUPTED_VAL_P2__');
    target.getSheetByName('P34_EVENT_FACT').getRange(2,1).setValue('__INPLACE_TEST_CORRUPTED_P34__');
    target.getSheetByName('P34_EVENT_FACT').getRange(2,15).setValue('__INPLACE_TEST_CORRUPTED_VAL_P34__');
    m.phase='CORRUPTED_AWAITING_SNAPSHOT';
    m.corruptedAt=new Date().toISOString();
    mantulInPlaceSaveManifest_(target,m);
  } catch(e) {
    throw new Error('Target in-place mungkin sudah terbentuk; jangan START ulang. Target ID: '+
      target.getId()+'. Detail: '+e.message);
  }
  const report={ok:true,testOnly:true,phase:m.phase,targetId:target.getId(),
    targetName:target.getName(),backupId:ctx.backup.getId(),
    deliberatelyCorrupted:['P2_OUTLET_FACT!A2','P2_OUTLET_FACT!O2',
      'P34_EVENT_FACT!A2','P34_EVENT_FACT!O2'],
    message:'Hanya workbook target rehearsal baru yang diubah. Production dan backup sumber read-only.'};
  Logger.log('MANTUL IN-PLACE RESTORE REHEARSAL START\n'+JSON.stringify(report,null,2));
  return report;
}

/** Copies the deliberately corrupted target FACTs to a separate workbook. */
function createMantulInPlaceRestorePreSnapshot() {
  const x=mantulInPlaceOpenTarget_(),target=x.target,m=x.manifest;
  if(m.snapshotId)throw new Error('Snapshot sudah tercatat. Jangan buat snapshot kedua; jalankan inspect.');
  if(m.phase!=='CORRUPTED_AWAITING_SNAPSHOT')
    throw new Error('Phase tidak valid untuk snapshot: '+m.phase);
  const snapshot=SpreadsheetApp.create(MANTUL_INPLACE_SNAPSHOT_PREFIX_+
    Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss'));
  try {
    const sh=snapshot.getSheets()[0];sh.setName('__MANTUL_INPLACE_SNAPSHOT_MANIFEST');
    sh.getRange(1,1,2,2).setValues([
      ['MANTUL_INPLACE_PRE_RESTORE_SNAPSHOT','JSON'],
      ['MANIFEST',JSON.stringify({kind:'MANTUL_INPLACE_PRE_RESTORE_SNAPSHOT',
        testOnly:true,targetId:target.getId(),backupId:x.ctx.backup.getId(),
        createdAt:new Date().toISOString()})]
    ]);
    MANTUL_PROD_RESTORE_SHEETS_.forEach(spec=>{
      const live=target.getSheetByName(spec.name);
      const copy=live.copyTo(snapshot);copy.setName(spec.name);
      mantulProdRestoreTrimExtraColumns_(copy,spec.headers.length);
      if(copy.getLastRow()!==live.getLastRow()||copy.getLastColumn()!==live.getLastColumn())
        throw new Error('Dimensi snapshot tidak cocok: '+spec.name);
    });
    m.snapshotId=snapshot.getId();m.snapshotName=snapshot.getName();
    m.snapshotCreatedAt=new Date().toISOString();
    m.phase='SNAPSHOT_AWAITING_VERIFY';
    mantulInPlaceSaveManifest_(target,m);
  } catch(e) {
    throw new Error('Snapshot mungkin sudah terbentuk; jangan ulangi create. Target: '+
      target.getId()+', snapshot: '+snapshot.getId()+'. Detail: '+e.message);
  }
  const report={ok:true,testOnly:true,phase:m.phase,targetId:target.getId(),
    snapshotId:snapshot.getId(),snapshotName:snapshot.getName(),
    message:'Snapshot terpisah dibuat. Verifikasi seluruh cell snapshot terhadap target sebelum restore.'};
  Logger.log('MANTUL IN-PLACE PRE-SNAPSHOT START\n'+JSON.stringify(report,null,2));
  return report;
}

/** Resumable full-cell verification of the pre-restore snapshot vs target. */
function verifyMantulInPlaceRestorePreSnapshot() {
  const started=Date.now(),x=mantulInPlaceOpenTarget_(),target=x.target,m=x.manifest;
  if(!m.snapshotId)throw new Error('Snapshot belum dibuat.');
  if(m.phase==='SNAPSHOT_CELL_VERIFY_PASS')throw new Error('Snapshot sudah PASS.');
  if(!['SNAPSHOT_AWAITING_VERIFY','SNAPSHOT_VERIFYING'].includes(m.phase))
    throw new Error('Phase tidak valid untuk verifikasi snapshot: '+m.phase);
  const snap=SpreadsheetApp.openById(String(m.snapshotId));
  const sm=snap.getSheetByName('__MANTUL_INPLACE_SNAPSHOT_MANIFEST');
  if(!sm||JSON.parse(String(sm.getRange(2,2).getValue())).targetId!==target.getId())
    throw new Error('Identitas snapshot tidak cocok.');
  m.phase='SNAPSHOT_VERIFYING';let compared=0;
  while(m.snapshotVerifySheetIndex<MANTUL_PROD_RESTORE_SHEETS_.length&&
        Date.now()-started<MANTUL_INPLACE_SLICE_MS_) {
    const spec=MANTUL_PROD_RESTORE_SHEETS_[m.snapshotVerifySheetIndex];
    const a=target.getSheetByName(spec.name),b=snap.getSheetByName(spec.name);
    const meta=m.sheets.find(s=>s.name===spec.name);
    if(!a||!b||a.getLastRow()!==meta.lastRow||b.getLastRow()!==meta.lastRow||
       a.getLastColumn()!==spec.headers.length||b.getLastColumn()!==spec.headers.length)
      throw new Error('Dimensi snapshot tidak cocok: '+spec.name);
    if(m.snapshotVerifyNextRow>meta.lastRow) {
      m.snapshotVerifySheetIndex++;m.snapshotVerifyNextRow=1;
      mantulInPlaceSaveManifest_(target,m);continue;
    }
    const row=m.snapshotVerifyNextRow,count=Math.min(MANTUL_INPLACE_BATCH_ROWS_,meta.lastRow-row+1);
    const av=a.getRange(row,1,count,spec.headers.length).getValues();
    const bv=b.getRange(row,1,count,spec.headers.length).getValues();
    for(let i=0;i<count;i++)if(JSON.stringify(av[i])!==JSON.stringify(bv[i]))
      throw new Error('Snapshot mismatch '+spec.name+' row '+(row+i));
    m.snapshotVerifyNextRow=row+count;meta.snapshotVerifyRows+=count;compared+=count;
    mantulInPlaceSaveManifest_(target,m);
  }
  if(m.snapshotVerifySheetIndex>=MANTUL_PROD_RESTORE_SHEETS_.length) {
    m.phase='SNAPSHOT_CELL_VERIFY_PASS';m.snapshotVerifiedAt=new Date().toISOString();
    mantulInPlaceSaveManifest_(target,m);
  }
  const report={ok:m.phase==='SNAPSHOT_CELL_VERIFY_PASS',testOnly:true,phase:m.phase,
    targetId:target.getId(),snapshotId:m.snapshotId,comparedRowsThisRun:compared,
    progress:m.sheets.map(s=>({sheet:s.name,verifiedRows:s.snapshotVerifyRows,
      rows:s.dataRows,columns:s.lastColumn})),elapsedMs:Date.now()-started,
    message:m.phase==='SNAPSHOT_CELL_VERIFY_PASS'
      ? 'Snapshot pra-restore cocok pada seluruh cell target yang rusak disengaja.'
      : 'Verifikasi resumable belum selesai; jalankan fungsi ini lagi.'};
  Logger.log('MANTUL IN-PLACE SNAPSHOT VERIFY\n'+JSON.stringify(report,null,2));
  return report;
}

/** Writes backup values into existing target tabs; no delete/copy/rename. */
function restoreMantulInPlaceRehearsalFromBackup() {
  const started=Date.now(),x=mantulInPlaceOpenTarget_(),target=x.target,m=x.manifest;
  if(m.phase==='INPLACE_RESTORE_CELL_VERIFY_PASS')throw new Error('In-place rehearsal sudah PASS.');
  if(!['SNAPSHOT_CELL_VERIFY_PASS','INPLACE_RESTORE_WRITING'].includes(m.phase))
    throw new Error('STOP: snapshot belum PASS atau phase restore tidak valid: '+m.phase);
  const snap=SpreadsheetApp.openById(String(m.snapshotId));
  if(!snap.getSheetByName('P2_OUTLET_FACT')||!snap.getSheetByName('P34_EVENT_FACT'))
    throw new Error('Snapshot FACT tidak lengkap.');
  m.phase='INPLACE_RESTORE_WRITING';mantulInPlaceSaveManifest_(target,m);
  let written=0;
  while(m.restoreSheetIndex<MANTUL_PROD_RESTORE_SHEETS_.length&&
        Date.now()-started<MANTUL_INPLACE_SLICE_MS_) {
    const spec=MANTUL_PROD_RESTORE_SHEETS_[m.restoreSheetIndex];
    const dest=target.getSheetByName(spec.name),source=x.ctx.backup.getSheetByName(spec.name);
    const meta=m.sheets.find(s=>s.name===spec.name);
    if(!dest||!source||dest.getSheetId()!==meta.targetSheetId&&meta.targetSheetId)
      throw new Error('Identitas tab target berubah: '+spec.name);
    if(dest.getLastRow()!==meta.lastRow||dest.getLastColumn()!==spec.headers.length||
       source.getLastRow()!==meta.lastRow||source.getLastColumn()!==spec.headers.length)
      throw new Error('Dimensi in-place restore tidak cocok: '+spec.name);
    if(m.restoreNextRow>meta.lastRow) {
      m.restoreSheetIndex++;m.restoreNextRow=1;mantulInPlaceSaveManifest_(target,m);continue;
    }
    const row=m.restoreNextRow,count=Math.min(MANTUL_INPLACE_BATCH_ROWS_,meta.lastRow-row+1);
    const values=source.getRange(row,1,count,spec.headers.length).getValues();
    dest.getRange(row,1,count,spec.headers.length).setValues(values);
    SpreadsheetApp.flush();
    m.restoreNextRow=row+count;written+=count;
    mantulInPlaceSaveManifest_(target,m);
  }
  if(m.restoreSheetIndex>=MANTUL_PROD_RESTORE_SHEETS_.length) {
    m.phase='INPLACE_RESTORE_AWAITING_VERIFY';m.restoredAt=new Date().toISOString();
    m.verifySheetIndex=0;m.verifyNextRow=1;m.sheets.forEach(s=>s.verifyRows=0);
    mantulInPlaceSaveManifest_(target,m);
  }
  const report={ok:true,testOnly:true,phase:m.phase,targetId:target.getId(),
    backupId:x.ctx.backup.getId(),snapshotId:m.snapshotId,
    rowsWrittenThisRun:written,nextSheetIndex:m.restoreSheetIndex,
    nextRow:m.restoreNextRow,elapsedMs:Date.now()-started,
    sheetIdsPreserved:m.sheets.map(s=>({sheet:s.name,sheetId:s.targetSheetId})),
    message:m.phase==='INPLACE_RESTORE_AWAITING_VERIFY'
      ? 'Penulisan in-place selesai. Sheet tidak dihapus/dibuat ulang; lanjutkan full-cell verify.'
      : 'Penulisan in-place resumable; jalankan fungsi yang sama lagi untuk melanjutkan checkpoint.'};
  Logger.log('MANTUL IN-PLACE RESTORE WRITE\n'+JSON.stringify(report,null,2));
  return report;
}

/** Resumable full-cell verification after in-place restore. */
function verifyMantulInPlaceRestoreRehearsal() {
  const started=Date.now(),x=mantulInPlaceOpenTarget_(),target=x.target,m=x.manifest;
  if(m.phase==='INPLACE_RESTORE_CELL_VERIFY_PASS')throw new Error('In-place restore sudah PASS.');
  if(!['INPLACE_RESTORE_AWAITING_VERIFY','INPLACE_RESTORE_VERIFYING'].includes(m.phase))
    throw new Error('Restore in-place belum selesai: '+m.phase);
  m.phase='INPLACE_RESTORE_VERIFYING';let compared=0;
  while(m.verifySheetIndex<MANTUL_PROD_RESTORE_SHEETS_.length&&
        Date.now()-started<MANTUL_INPLACE_SLICE_MS_) {
    const spec=MANTUL_PROD_RESTORE_SHEETS_[m.verifySheetIndex];
    const expected=x.ctx.backup.getSheetByName(spec.name),actual=target.getSheetByName(spec.name);
    const meta=m.sheets.find(s=>s.name===spec.name);
    if(!expected||!actual||actual.getSheetId()!==meta.targetSheetId||
       expected.getLastRow()!==meta.lastRow||actual.getLastRow()!==meta.lastRow||
       expected.getLastColumn()!==spec.headers.length||actual.getLastColumn()!==spec.headers.length)
      throw new Error('Dimensi/identitas restore berbeda: '+spec.name);
    if(m.verifyNextRow>meta.lastRow) {
      m.verifySheetIndex++;m.verifyNextRow=1;mantulInPlaceSaveManifest_(target,m);continue;
    }
    const row=m.verifyNextRow,count=Math.min(MANTUL_INPLACE_BATCH_ROWS_,meta.lastRow-row+1);
    const a=expected.getRange(row,1,count,spec.headers.length).getValues();
    const b=actual.getRange(row,1,count,spec.headers.length).getValues();
    for(let i=0;i<count;i++)if(JSON.stringify(a[i])!==JSON.stringify(b[i]))
      throw new Error('In-place restore mismatch '+spec.name+' row '+(row+i));
    m.verifyNextRow=row+count;meta.verifyRows+=count;compared+=count;
    mantulInPlaceSaveManifest_(target,m);
  }
  if(m.verifySheetIndex>=MANTUL_PROD_RESTORE_SHEETS_.length) {
    m.phase='INPLACE_RESTORE_CELL_VERIFY_PASS';m.verifiedAt=new Date().toISOString();
    mantulInPlaceSaveManifest_(target,m);
  }
  const report={ok:m.phase==='INPLACE_RESTORE_CELL_VERIFY_PASS',testOnly:true,
    phase:m.phase,targetId:target.getId(),backupId:x.ctx.backup.getId(),
    snapshotId:m.snapshotId,comparedRowsThisRun:compared,
    progress:m.sheets.map(s=>({sheet:s.name,rows:s.dataRows,
      verifiedRows:s.verifyRows,columns:s.lastColumn})),
    sheetIdsPreserved:m.sheets.map(s=>({sheet:s.name,sheetId:s.targetSheetId})),
    elapsedMs:Date.now()-started,
    message:m.phase==='INPLACE_RESTORE_CELL_VERIFY_PASS'
      ? 'Seluruh cell cocok dengan backup dan sheetId FACT target tetap sama. Test-only.'
      : 'Verifikasi resumable belum selesai; jalankan fungsi ini lagi.'};
  Logger.log('MANTUL IN-PLACE RESTORE VERIFY\n'+JSON.stringify(report,null,2));
  return report;
}

/** Read-only status for the isolated in-place rehearsal. */
function inspectMantulInPlaceRestoreRehearsal() {
  const x=mantulInPlaceOpenTarget_(),target=x.target,m=x.manifest;
  return {ok:true,readOnly:true,testOnly:true,phase:m.phase,
    target:{id:target.getId(),name:target.getName()},
    backup:{id:x.ctx.backup.getId(),name:x.ctx.backup.getName()},
    snapshot:{id:m.snapshotId||null,name:m.snapshotName||null,
      verified:m.phase!=='CORRUPTED_AWAITING_SNAPSHOT'&&
        m.snapshotVerifySheetIndex>=MANTUL_PROD_RESTORE_SHEETS_.length},
    checkpoints:{snapshotSheetIndex:m.snapshotVerifySheetIndex,
      snapshotNextRow:m.snapshotVerifyNextRow,restoreSheetIndex:m.restoreSheetIndex,
      restoreNextRow:m.restoreNextRow,verifySheetIndex:m.verifySheetIndex,
      verifyNextRow:m.verifyNextRow},
    sheets:m.sheets.map(s=>({sheet:s.name,sheetId:s.targetSheetId||null,
      rows:s.dataRows,columns:s.lastColumn,
      actualSheetId:target.getSheetByName(s.name)?.getSheetId()||null,
      actualRows:target.getSheetByName(s.name)?.getLastRow()||0,
      actualColumns:target.getSheetByName(s.name)?.getLastColumn()||0}))};
}


/** Deliberately re-corrupts only the isolated target to test snapshot recovery. */
function startMantulInPlaceSnapshotRecoveryTest() {
  const x=mantulInPlaceOpenTarget_(),target=x.target,m=x.manifest;
  if(m.phase!=='INPLACE_RESTORE_CELL_VERIFY_PASS')
    throw new Error('STOP: backup restore must PASS before snapshot recovery test.');
  if(!m.snapshotId)throw new Error('Snapshot pra-restore tidak tersedia.');
  target.getSheetByName('P2_OUTLET_FACT').getRange(2,1).setValue('__SNAPSHOT_RECOVERY_TEST_DAMAGE_P2__');
  target.getSheetByName('P2_OUTLET_FACT').getRange(2,15).setValue('__SNAPSHOT_RECOVERY_TEST_DAMAGE_VAL_P2__');
  target.getSheetByName('P34_EVENT_FACT').getRange(2,1).setValue('__SNAPSHOT_RECOVERY_TEST_DAMAGE_P34__');
  target.getSheetByName('P34_EVENT_FACT').getRange(2,15).setValue('__SNAPSHOT_RECOVERY_TEST_DAMAGE_VAL_P34__');
  m.phase='SNAPSHOT_RECOVERY_AWAITING_WRITE';
  m.snapshotRecoverySheetIndex=0;m.snapshotRecoveryNextRow=1;
  m.snapshotRecoveryVerifySheetIndex=0;m.snapshotRecoveryVerifyNextRow=1;
  m.sheets.forEach(s=>s.snapshotRecoveryRows=0);
  mantulInPlaceSaveManifest_(target,m);
  const report={ok:true,testOnly:true,phase:m.phase,targetId:target.getId(),
    snapshotId:m.snapshotId,deliberatelyCorrupted:[
      'P2_OUTLET_FACT!A2','P2_OUTLET_FACT!O2',
      'P34_EVENT_FACT!A2','P34_EVENT_FACT!O2'],
    message:'Hanya target rehearsal yang dirusak ulang untuk menguji recovery dari snapshot pra-restore.'};
  Logger.log('MANTUL SNAPSHOT RECOVERY TEST START\n'+JSON.stringify(report,null,2));
  return report;
}

/** Resumable in-place recovery of the isolated target from its pre-restore snapshot. */
function restoreMantulInPlaceRehearsalFromSnapshot() {
  const started=Date.now(),x=mantulInPlaceOpenTarget_(),target=x.target,m=x.manifest;
  if(!['SNAPSHOT_RECOVERY_AWAITING_WRITE','SNAPSHOT_RECOVERY_WRITING'].includes(m.phase))
    throw new Error('Phase tidak valid untuk snapshot recovery: '+m.phase);
  const snap=SpreadsheetApp.openById(String(m.snapshotId));
  let written=0;m.phase='SNAPSHOT_RECOVERY_WRITING';mantulInPlaceSaveManifest_(target,m);
  while(m.snapshotRecoverySheetIndex<MANTUL_PROD_RESTORE_SHEETS_.length&&
        Date.now()-started<MANTUL_INPLACE_SLICE_MS_) {
    const spec=MANTUL_PROD_RESTORE_SHEETS_[m.snapshotRecoverySheetIndex];
    const dest=target.getSheetByName(spec.name),source=snap.getSheetByName(spec.name);
    const meta=m.sheets.find(s=>s.name===spec.name);
    if(!dest||!source||dest.getSheetId()!==meta.targetSheetId||
       dest.getLastRow()!==meta.lastRow||source.getLastRow()!==meta.lastRow||
       dest.getLastColumn()!==spec.headers.length||source.getLastColumn()!==spec.headers.length)
      throw new Error('Identitas/dimensi snapshot recovery tidak cocok: '+spec.name);
    if(m.snapshotRecoveryNextRow>meta.lastRow) {
      m.snapshotRecoverySheetIndex++;m.snapshotRecoveryNextRow=1;
      mantulInPlaceSaveManifest_(target,m);continue;
    }
    const row=m.snapshotRecoveryNextRow,count=Math.min(MANTUL_INPLACE_BATCH_ROWS_,meta.lastRow-row+1);
    const values=source.getRange(row,1,count,spec.headers.length).getValues();
    dest.getRange(row,1,count,spec.headers.length).setValues(values);
    SpreadsheetApp.flush();
    m.snapshotRecoveryNextRow=row+count;written+=count;
    mantulInPlaceSaveManifest_(target,m);
  }
  if(m.snapshotRecoverySheetIndex>=MANTUL_PROD_RESTORE_SHEETS_.length) {
    m.phase='SNAPSHOT_RECOVERY_AWAITING_VERIFY';
    m.snapshotRecoveredAt=new Date().toISOString();
    m.snapshotRecoveryVerifySheetIndex=0;m.snapshotRecoveryVerifyNextRow=1;
    mantulInPlaceSaveManifest_(target,m);
  }
  const report={ok:true,testOnly:true,phase:m.phase,targetId:target.getId(),
    snapshotId:m.snapshotId,rowsWrittenThisRun:written,
    nextSheetIndex:m.snapshotRecoverySheetIndex,nextRow:m.snapshotRecoveryNextRow,
    elapsedMs:Date.now()-started,
    message:'Penulisan recovery snapshot in-place selesai atau tersimpan checkpoint. Lanjutkan sampai SNAPSHOT_RECOVERY_AWAITING_VERIFY.'};
  Logger.log('MANTUL SNAPSHOT RECOVERY WRITE\n'+JSON.stringify(report,null,2));
  return report;
}

/** Full-cell verification that snapshot recovery restored the exact pre-restore state. */
function verifyMantulInPlaceSnapshotRecovery() {
  const started=Date.now(),x=mantulInPlaceOpenTarget_(),target=x.target,m=x.manifest;
  if(!['SNAPSHOT_RECOVERY_AWAITING_VERIFY','SNAPSHOT_RECOVERY_VERIFYING'].includes(m.phase))
    throw new Error('Snapshot recovery belum siap diverifikasi: '+m.phase);
  const snap=SpreadsheetApp.openById(String(m.snapshotId));
  m.phase='SNAPSHOT_RECOVERY_VERIFYING';let compared=0;
  while(m.snapshotRecoveryVerifySheetIndex<MANTUL_PROD_RESTORE_SHEETS_.length&&
        Date.now()-started<MANTUL_INPLACE_SLICE_MS_) {
    const spec=MANTUL_PROD_RESTORE_SHEETS_[m.snapshotRecoveryVerifySheetIndex];
    const a=snap.getSheetByName(spec.name),b=target.getSheetByName(spec.name);
    const meta=m.sheets.find(s=>s.name===spec.name);
    if(!a||!b||b.getSheetId()!==meta.targetSheetId||
       a.getLastRow()!==meta.lastRow||b.getLastRow()!==meta.lastRow||
       a.getLastColumn()!==spec.headers.length||b.getLastColumn()!==spec.headers.length)
      throw new Error('Dimensi/identitas snapshot recovery berbeda: '+spec.name);
    if(m.snapshotRecoveryVerifyNextRow>meta.lastRow) {
      m.snapshotRecoveryVerifySheetIndex++;m.snapshotRecoveryVerifyNextRow=1;
      mantulInPlaceSaveManifest_(target,m);continue;
    }
    const row=m.snapshotRecoveryVerifyNextRow,count=Math.min(MANTUL_INPLACE_BATCH_ROWS_,meta.lastRow-row+1);
    const aRows=a.getRange(row,1,count,spec.headers.length).getValues();
    const bRows=b.getRange(row,1,count,spec.headers.length).getValues();
    for(let i=0;i<count;i++)if(JSON.stringify(aRows[i])!==JSON.stringify(bRows[i]))
      throw new Error('Snapshot recovery mismatch '+spec.name+' row '+(row+i));
    m.snapshotRecoveryVerifyNextRow=row+count;
    meta.snapshotRecoveryRows+=count;compared+=count;
    mantulInPlaceSaveManifest_(target,m);
  }
  if(m.snapshotRecoveryVerifySheetIndex>=MANTUL_PROD_RESTORE_SHEETS_.length) {
    m.phase='SNAPSHOT_RECOVERY_CELL_VERIFY_PASS';
    m.snapshotRecoveryVerifiedAt=new Date().toISOString();
    mantulInPlaceSaveManifest_(target,m);
  }
  const report={ok:m.phase==='SNAPSHOT_RECOVERY_CELL_VERIFY_PASS',testOnly:true,
    phase:m.phase,targetId:target.getId(),snapshotId:m.snapshotId,
    comparedRowsThisRun:compared,
    progress:m.sheets.map(s=>({sheet:s.name,rows:s.dataRows,
      verifiedRows:s.snapshotRecoveryRows||0,columns:s.lastColumn})),
    sheetIdsPreserved:m.sheets.map(s=>({sheet:s.name,sheetId:s.targetSheetId})),
    elapsedMs:Date.now()-started,
    message:m.phase==='SNAPSHOT_RECOVERY_CELL_VERIFY_PASS'
      ? 'Seluruh cell target kembali identik dengan snapshot pra-restore; recovery in-place lulus.'
      : 'Verifikasi snapshot recovery resumable belum selesai; jalankan fungsi ini lagi.'};
  Logger.log('MANTUL SNAPSHOT RECOVERY VERIFY\n'+JSON.stringify(report,null,2));
  return report;
}
