/**
 * MANTUL FACT RESTORE REHEARSAL — ISOLATED TEST ONLY
 *
 * Uses the already verified backup to create a separate restore target,
 * deliberately damages a few cells in that target, restores both FACT tabs,
 * then verifies every cell against the verified backup.
 *
 * Never opens or writes to the production spreadsheet. It does not publish,
 * change selectors, cache, Script Properties, triggers, or deployments.
 */
const MANTUL_RESTORE_TEST_TARGET_PREFIX_ = 'MANTUL FACT RESTORE REHEARSAL - TEST ONLY - ';
const MANTUL_RESTORE_PRE_PREFIX_ = '__MANTUL_PRE_RESTORE_';
const MANTUL_RESTORE_NEW_PREFIX_ = '__MANTUL_RESTORE_NEW_';
const MANTUL_RESTORE_VERIFY_BATCH_ = 1000;
const MANTUL_RESTORE_VERIFY_SLICE_MS_ = 150000;

function mantulRestoreReadContext_() {
  const source = mantulBackupOpenTestSource_();
  const state = source.getSheetByName(MANTUL_BACKUP_TEST_STATE_);
  const manifest = mantulBackupReadManifest_(state);
  if (manifest.phase !== 'BACKUP_CELL_VERIFY_PASS') {
    throw new Error('STOP: backup belum berstatus BACKUP_CELL_VERIFY_PASS.');
  }
  if (!manifest.backupId || !manifest.backupName) {
    throw new Error('STOP: identitas backup tidak lengkap.');
  }
  const backup = SpreadsheetApp.openById(manifest.backupId);
  if (backup.getId() === MANTUL_BACKUP_TEST_PRODUCTION_ID_ ||
      backup.getName() !== manifest.backupName) {
    throw new Error('STOP: identitas backup tidak cocok atau mengarah ke produksi.');
  }
  return {source:source,state:state,manifest:manifest,backup:backup};
}

function startMantulFactRestoreRehearsalOnCopy() {
  const ctx = mantulRestoreReadContext_();
  if (ctx.manifest.restoreRehearsal) {
    throw new Error('STOP: restore rehearsal sudah pernah dibuat. Jalankan inspectMantulFactRestoreRehearsalOnCopy(); jangan membuat target duplikat.');
  }

  const target = SpreadsheetApp.create(
    MANTUL_RESTORE_TEST_TARGET_PREFIX_ +
    Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss')
  );
  const restore = {
    version:1,
    phase:'CREATING_TARGET',
    targetId:target.getId(),
    targetName:target.getName(),
    backupId:ctx.backup.getId(),
    backupName:ctx.backup.getName(),
    sheets:[],
    verifySheetIndex:0,
    verifyNextRow:2,
    createdAt:new Date().toISOString()
  };

  try {
    MANTUL_BACKUP_FACT_SPECS_.forEach(spec => {
      const backupSheet = ctx.backup.getSheetByName(spec.name);
      if (!backupSheet || backupSheet.getLastRow() < 2 ||
          backupSheet.getLastColumn() !== spec.headers.length) {
        throw new Error('Backup sheet/dimensi tidak valid: '+spec.name);
      }
      const headers = backupSheet.getRange(1,1,1,spec.headers.length).getDisplayValues()[0].map(String);
      if (JSON.stringify(headers) !== JSON.stringify(spec.headers)) {
        throw new Error('Header backup tidak cocok: '+spec.name);
      }
      const copied = backupSheet.copyTo(target);
      copied.setName(spec.name);
      restore.sheets.push({
        name:spec.name,
        lastRow:backupSheet.getLastRow(),
        lastColumn:backupSheet.getLastColumn(),
        dataRows:backupSheet.getLastRow()-1,
        headers:spec.headers,
        verifiedRows:0
      });
    });

    target.getSheets()
      .filter(sh => !MANTUL_BACKUP_FACT_SPECS_.some(spec => spec.name === sh.getName()))
      .forEach(sh => target.deleteSheet(sh));

    // Deliberately corrupt one key/header-adjacent data cell and one measure
    // cell per FACT. These edits are confined to the newly created target.
    const p2 = target.getSheetByName('P2_OUTLET_FACT');
    const p34 = target.getSheetByName('P34_EVENT_FACT');
    p2.getRange(2,1).setValue('__RESTORE_TEST_CORRUPTION_P2__');
    p2.getRange(2,15).setValue('__RESTORE_TEST_CORRUPTED_VAL_P2__');
    p34.getRange(2,1).setValue('__RESTORE_TEST_CORRUPTION_P34__');
    p34.getRange(2,15).setValue('__RESTORE_TEST_CORRUPTED_VAL_P34__');
    SpreadsheetApp.flush();

    restore.phase = 'CORRUPTED_AWAITING_RESTORE';
    restore.corruptedAt = new Date().toISOString();
    ctx.manifest.restoreRehearsal = restore;
    mantulBackupSaveManifest_(ctx.state,ctx.manifest);
  } catch (err) {
    throw new Error('Restore target gagal disiapkan. Target test (jika terbentuk): '+
      target.getId()+'. Detail: '+err.message);
  }

  Logger.log('MANTUL FACT RESTORE REHEARSAL START\n'+JSON.stringify({
    ok:true,testOnly:true,phase:restore.phase,
    targetId:restore.targetId,targetName:restore.targetName,
    backupId:restore.backupId,backupName:restore.backupName,
    deliberateCorruption:['P2_OUTLET_FACT!A2','P2_OUTLET_FACT!O2',
      'P34_EVENT_FACT!A2','P34_EVENT_FACT!O2'],
    message:'Target terisolasi dibuat dan beberapa cell sengaja diubah. Belum ada restore.'
  },null,2));
  return inspectMantulFactRestoreRehearsalOnCopy();
}

function inspectMantulFactRestoreRehearsalOnCopy() {
  const ctx = mantulRestoreReadContext_();
  const restore = ctx.manifest.restoreRehearsal;
  if (!restore) return {ok:false,readOnly:true,phase:'NOT_STARTED'};
  const target = SpreadsheetApp.openById(restore.targetId);
  if (target.getName() !== restore.targetName) {
    throw new Error('STOP: nama restore target berubah.');
  }
  return {
    ok:true,readOnly:true,testOnly:true,phase:restore.phase,
    target:{id:target.getId(),name:target.getName()},
    backup:{id:ctx.backup.getId(),name:ctx.backup.getName()},
    sheets:restore.sheets.map(meta => {
      const sh = target.getSheetByName(meta.name);
      return {
        name:meta.name,
        expectedRows:meta.dataRows,
        targetRows:sh ? Math.max(0,sh.getLastRow()-1) : 0,
        expectedColumns:meta.lastColumn,
        targetColumns:sh ? sh.getLastColumn() : 0,
        preRestorePreserved:!!target.getSheetByName(MANTUL_RESTORE_PRE_PREFIX_+meta.name)
      };
    })
  };
}

function restoreMantulFactBackupRehearsalOnCopy() {
  const ctx = mantulRestoreReadContext_();
  const restore = ctx.manifest.restoreRehearsal;
  if (!restore) throw new Error('Restore rehearsal belum dimulai.');
  if (restore.phase === 'RESTORE_CELL_VERIFY_PASS') {
    throw new Error('Restore rehearsal sudah lulus; tidak perlu diulang.');
  }
  if (restore.phase === 'RESTORE_COMPLETE_AWAITING_VERIFY') {
    return inspectMantulFactRestoreRehearsalOnCopy();
  }
  if (!['CORRUPTED_AWAITING_RESTORE','RESTORE_IN_PROGRESS'].includes(restore.phase)) {
    throw new Error('Phase tidak valid untuk restore: '+restore.phase);
  }

  const target = SpreadsheetApp.openById(restore.targetId);
  if (target.getId() === MANTUL_BACKUP_TEST_PRODUCTION_ID_ ||
      target.getName() !== restore.targetName ||
      target.getId() === ctx.backup.getId() ||
      target.getId() === ctx.source.getId()) {
    throw new Error('STOP: target restore tidak cocok atau bukan workbook uji terpisah.');
  }
  restore.phase = 'RESTORE_IN_PROGRESS';
  mantulBackupSaveManifest_(ctx.state,ctx.manifest);

  // Copy verified backup tabs to temporary names first. The damaged originals
  // remain intact until both replacement copies exist.
  MANTUL_BACKUP_FACT_SPECS_.forEach(spec => {
    const tempName = MANTUL_RESTORE_NEW_PREFIX_+spec.kind;
    const tempExisting = target.getSheetByName(tempName);
    if (tempExisting) target.deleteSheet(tempExisting);
    const backupSheet = ctx.backup.getSheetByName(spec.name);
    if (!backupSheet) throw new Error('Backup sheet hilang: '+spec.name);
    const replacement = backupSheet.copyTo(target);
    replacement.setName(tempName);
    if (replacement.getLastRow() !== backupSheet.getLastRow() ||
        replacement.getLastColumn() !== backupSheet.getLastColumn()) {
      throw new Error('Dimensi replacement tidak cocok: '+spec.name);
    }
  });

  // Promote each replacement while retaining the corrupted original under a
  // clearly marked name until full-cell verification passes.
  MANTUL_BACKUP_FACT_SPECS_.forEach(spec => {
    const tempName = MANTUL_RESTORE_NEW_PREFIX_+spec.kind;
    const preName = MANTUL_RESTORE_PRE_PREFIX_+spec.name;
    const temp = target.getSheetByName(tempName);
    let canonical = target.getSheetByName(spec.name);
    const pre = target.getSheetByName(preName);

    if (temp) {
      if (canonical && !pre) {
        canonical.setName(preName);
      } else if (canonical && pre) {
        // A prior interrupted run already promoted a replacement.
        target.deleteSheet(canonical);
      }
      temp.setName(spec.name);
    } else if (!canonical) {
      throw new Error('Replacement dan sheet canonical tidak ditemukan: '+spec.name);
    }
  });

  restore.phase = 'RESTORE_COMPLETE_AWAITING_VERIFY';
  restore.restoredAt = new Date().toISOString();
  restore.verifySheetIndex = 0;
  restore.verifyNextRow = 2;
  restore.sheets.forEach(s => s.verifiedRows = 0);
  mantulBackupSaveManifest_(ctx.state,ctx.manifest);

  const report = {
    ok:true,testOnly:true,phase:restore.phase,
    targetId:target.getId(),backupId:ctx.backup.getId(),
    sheets:restore.sheets.map(s => ({sheet:s.name,rows:s.dataRows,columns:s.lastColumn})),
    preRestoreCopiesPreserved:true,
    message:'Kedua FACT telah diganti dari backup pada workbook uji. Jalankan verifyMantulFactRestoreRehearsalOnCopy() untuk membandingkan seluruh cell.'
  };
  Logger.log('MANTUL FACT RESTORE REHEARSAL RESTORE\n'+JSON.stringify(report,null,2));
  return report;
}

function verifyMantulFactRestoreRehearsalOnCopy() {
  const started = Date.now();
  const ctx = mantulRestoreReadContext_();
  const restore = ctx.manifest.restoreRehearsal;
  if (!restore || !['RESTORE_COMPLETE_AWAITING_VERIFY','RESTORE_VERIFYING','RESTORE_CELL_VERIFY_PASS'].includes(restore.phase)) {
    throw new Error('STOP: restore belum selesai disiapkan untuk verifikasi.');
  }
  if (restore.phase === 'RESTORE_CELL_VERIFY_PASS') {
    throw new Error('Restore rehearsal sudah lulus verifikasi.');
  }
  const target = SpreadsheetApp.openById(restore.targetId);
  if (target.getName() !== restore.targetName ||
      target.getId() === ctx.source.getId() ||
      target.getId() === ctx.backup.getId() ||
      target.getId() === MANTUL_BACKUP_TEST_PRODUCTION_ID_) {
    throw new Error('STOP: identitas target restore tidak valid.');
  }

  restore.phase = 'RESTORE_VERIFYING';
  let comparedThisRun = 0;
  while (restore.verifySheetIndex < restore.sheets.length &&
         Date.now()-started < MANTUL_RESTORE_VERIFY_SLICE_MS_) {
    const meta = restore.sheets[restore.verifySheetIndex];
    const expected = ctx.backup.getSheetByName(meta.name);
    const actual = target.getSheetByName(meta.name);
    if (!expected || !actual ||
        expected.getLastRow() !== meta.lastRow ||
        actual.getLastRow() !== meta.lastRow ||
        expected.getLastColumn() !== meta.lastColumn ||
        actual.getLastColumn() !== meta.lastColumn) {
      throw new Error('STOP: dimensi restore berbeda untuk '+meta.name);
    }
    const eh = expected.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    const ah = actual.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    if (JSON.stringify(eh) !== JSON.stringify(ah) ||
        JSON.stringify(eh) !== JSON.stringify(meta.headers)) {
      throw new Error('STOP: header restore berbeda untuk '+meta.name);
    }

    if (restore.verifyNextRow > meta.lastRow) {
      restore.verifySheetIndex++;
      restore.verifyNextRow = 2;
      mantulBackupSaveManifest_(ctx.state,ctx.manifest);
      continue;
    }

    const offset = restore.verifyNextRow;
    const count = Math.min(MANTUL_RESTORE_VERIFY_BATCH_,meta.lastRow-offset+1);
    const ev = expected.getRange(offset,1,count,meta.lastColumn).getValues();
    const av = actual.getRange(offset,1,count,meta.lastColumn).getValues();
    for (let r=0;r<count;r++) {
      if (JSON.stringify(ev[r]) !== JSON.stringify(av[r])) {
        throw new Error('STOP: restore cell mismatch '+meta.name+' row '+(offset+r));
      }
    }
    restore.verifyNextRow = offset+count;
    meta.verifiedRows = (meta.verifiedRows || 0)+count;
    comparedThisRun += count;
    mantulBackupSaveManifest_(ctx.state,ctx.manifest);
  }

  if (restore.verifySheetIndex >= restore.sheets.length) {
    restore.phase = 'RESTORE_CELL_VERIFY_PASS';
    restore.verifiedAt = new Date().toISOString();
    mantulBackupSaveManifest_(ctx.state,ctx.manifest);
  }

  const report = {
    ok:restore.phase === 'RESTORE_CELL_VERIFY_PASS',
    testOnly:true,phase:restore.phase,
    targetId:target.getId(),backupId:ctx.backup.getId(),
    comparedRowsThisRun:comparedThisRun,
    progress:restore.sheets.map(s => ({
      sheet:s.name,rows:s.dataRows,verifiedRows:s.verifiedRows || 0,
      columns:s.lastColumn
    })),
    elapsedMs:Date.now()-started,
    preRestoreCopiesPreserved:true,
    message:restore.phase === 'RESTORE_CELL_VERIFY_PASS'
      ? 'Seluruh header, dimensi, dan cell hasil restore cocok dengan backup. Ini hanya rehearsal test-only; belum ada restore/publish produksi.'
      : 'Verifikasi restore belum selesai. Jalankan verifyMantulFactRestoreRehearsalOnCopy() lagi untuk melanjutkan dari checkpoint.'
  };
  Logger.log('MANTUL FACT RESTORE REHEARSAL VERIFY\n'+JSON.stringify(report,null,2));
  return report;
}
