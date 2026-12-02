/**
 * MANTUL FACT COMPACTION — READ-ONLY PUBLISH PREFLIGHT
 * Repeats dashboard parity and checks merge checkpoints/source revision.
 * NO writes to production, candidates, properties, caches, or triggers.
 */
const MANTUL_PUBLISH_PREFLIGHT_PRODUCTION_ID_ = '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI';
const MANTUL_PUBLISH_PREFLIGHT_TEST_ID_ = '1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA';
const MANTUL_PUBLISH_PREFLIGHT_TEST_NAME_ = 'SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK';

function mantulReadMergeCheckpointForPreflight_(ss, stateName, kind) {
  const sh = ss.getSheetByName(stateName);
  if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() < 2) {
    throw new Error('STOP: checkpoint ' + stateName + ' tidak ditemukan.');
  }
  const raw = sh.getRange(2,2).getValue();
  if (!raw) throw new Error('STOP: checkpoint ' + stateName + ' kosong.');
  const state = mantulMergeDecodeDates_(JSON.parse(String(raw)));
  if (state.kind !== kind || state.version !== 1 ||
      state.mergePhase !== 'MERGE_READY_FOR_REVIEW' ||
      !state.mergeVerification || state.mergeVerification.ok !== true) {
    throw new Error('STOP: checkpoint ' + kind + ' belum MERGE_READY_FOR_REVIEW terverifikasi.');
  }
  return {
    kind:kind, phase:state.mergePhase,
    outputRows:Number(state.mergeOutputRows)||0,
    uniqueKeys:Number(state.mergeVerifyUniqueKeys)||0,
    candidateSpreadsheetId:state.mergeOutputSpreadsheetId||ss.getId(),
    candidateSheet:state.outputSheet||mantulMergeOutputName_(kind),
    verification:state.mergeVerification
  };
}

/** Run from Apps Script editor. Read-only; repeats the full parity audit. */
function prepareMantulFactPublishPreflight() {
  const started = Date.now();
  const db = getDatabase_();
  if (db.getId() !== MANTUL_PUBLISH_PREFLIGHT_PRODUCTION_ID_) {
    throw new Error('STOP: database aktif bukan spreadsheet produksi yang dikunci.');
  }
  const revisionBefore = getDatabaseRevision_();
  if (!revisionBefore || String(revisionBefore).includes('revision-unavailable')) {
    throw new Error('STOP: source revision tidak tersedia; baseline tidak dapat dikunci.');
  }
  const p2 = db.getSheetByName('P2_OUTLET_FACT');
  const p34 = db.getSheetByName('P34_EVENT_FACT');
  if (!p2 || !p34 || page2Source_().getName() !== 'P2_OUTLET_FACT' ||
      page34ReadEventIndex_().source !== 'P34_EVENT_FACT') {
    throw new Error('STOP: FACT aktif/selector tidak sesuai. Tidak ada perubahan dilakukan.');
  }
  const production = {
    spreadsheetId:db.getId(), sourceRevision:revisionBefore,
    p2:{sheetId:p2.getSheetId(),lastRow:p2.getLastRow(),lastColumn:p2.getLastColumn()},
    p34:{sheetId:p34.getSheetId(),lastRow:p34.getLastRow(),lastColumn:p34.getLastColumn()}
  };

  const test = SpreadsheetApp.openById(MANTUL_PUBLISH_PREFLIGHT_TEST_ID_);
  if (test.getName() !== MANTUL_PUBLISH_PREFLIGHT_TEST_NAME_) {
    throw new Error('STOP: nama workbook test copy tidak cocok.');
  }
  const p2State = mantulReadMergeCheckpointForPreflight_(test,'__MANTUL_P2_FULL_STATE','P2');
  const p34State = mantulReadMergeCheckpointForPreflight_(test,'__MANTUL_P34_FULL_STATE','P34');

  const parity = auditMantulCompactionCandidateParity();
  const revisionAfter = getDatabaseRevision_();
  const revisionStable = String(revisionBefore) === String(revisionAfter);
  const totals = parity.sourceRowTotals || {};
  const sourceRowsMatch = totals.p2Live === totals.p2Candidate &&
    totals.p34Live === totals.p34Candidate && totals.p2Live === totals.p34Live;
  const checkNames = Object.keys(parity.checks || {});
  const checksPass = parity.ok === true && checkNames.length === 8 &&
    checkNames.every(k => parity.checks[k].ok === true);
  const candidateRowsMatch = p2State.outputRows === p2State.uniqueKeys &&
    p34State.outputRows === p34State.uniqueKeys &&
    p2State.outputRows === parity.candidates.p2.rows &&
    p34State.outputRows === parity.candidates.p34.rows;
  const ready = revisionStable && sourceRowsMatch && checksPass && candidateRowsMatch;
  const report = {
    ok:ready, readOnly:true,
    phase:ready?'PUBLISH_PREFLIGHT_READY_FOR_BACKUP_DESIGN':'PUBLISH_PREFLIGHT_BLOCKED',
    production:production, sourceRevisionAfter:revisionAfter,
    sourceRevisionStable:revisionStable,
    checkpoints:{p2:p2State,p34:p34State},
    parity:{phase:parity.phase,checksPassed:checkNames.filter(k=>parity.checks[k].ok).length,
      checksTotal:checkNames.length,checks:parity.checks,candidates:parity.candidates,
      sourceRowTotals:totals},
    sourceRowsMatch:sourceRowsMatch,candidateRowsMatch:candidateRowsMatch,
    elapsedMs:Date.now()-started,
    message:ready
      ? 'Preflight read-only lulus. Belum backup dan belum publish; berikutnya hanya desain/uji backup dan rollback.'
      : 'Preflight tertahan. Jangan backup/publish; tidak ada data yang diubah.'
  };
  Logger.log('MANTUL FACT PUBLISH PREFLIGHT (READ ONLY)\\n'+JSON.stringify(report,null,2));
  return report;
}
