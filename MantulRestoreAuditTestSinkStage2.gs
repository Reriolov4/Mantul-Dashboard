/**
 * MANTUL RESTORE STAGE 2 — NON-PRODUCTION AUDIT TEST SINK BOOTSTRAP
 *
 * Run only in the isolated Apps Script test project.
 * Creates or verifies one dedicated, empty audit test spreadsheet.
 * Does not read or write production/backup spreadsheets or audit ledgers.
 * This is infrastructure setup only; it does not append audit events.
 */
const MANTUL_RESTORE_AUDIT_TEST_SINK_TITLE_ =
  'MANTUL RESTORE AUDIT TEST SINK — NON PRODUCTION — 2026-12';
const MANTUL_RESTORE_AUDIT_TEST_SINK_PROPERTY_ =
  'MANTUL_RESTORE_STAGE2_TEST_SINK_SPREADSHEET_ID';
const MANTUL_RESTORE_AUDIT_TEST_SINK_SHEET_ = 'AUDIT_EVENTS';
const MANTUL_RESTORE_AUDIT_TEST_SINK_HEADERS_ = [
  'EVENT_ID',
  'EVENT',
  'ACTOR_EMAIL',
  'ACTION',
  'REASON_JSON',
  'AT_EPOCH_MS',
  'OUTCOME'
];
const MANTUL_RESTORE_AUDIT_TEST_SINK_DENY_IDS_ = [
  '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI',
  '1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc',
  '1gMcbmBN69U7LgDugOU5h8qNtYC1t6gmk54YV3rrAA'
];

function createOrVerifyMantulRestoreAuditTestSinkStage2() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    throw new Error('STAGE2_TEST_SINK_BOOTSTRAP_LOCK_UNAVAILABLE');
  }
  try {
    const props = PropertiesService.getScriptProperties();
    const savedId = props.getProperty(MANTUL_RESTORE_AUDIT_TEST_SINK_PROPERTY_);
    let spreadsheet = null;

    if (savedId) {
      if (MANTUL_RESTORE_AUDIT_TEST_SINK_DENY_IDS_.indexOf(savedId) >= 0) {
        throw new Error('STAGE2_TEST_SINK_DENYLIST_ID_REJECTED');
      }
      spreadsheet = SpreadsheetApp.openById(savedId);
      mantulVerifyRestoreAuditTestSinkSchemaStage2_(spreadsheet);
      return mantulRestoreAuditTestSinkResultStage2_(spreadsheet, 'EXISTING_PROPERTY_VERIFIED');
    }

    // Reconcile an interrupted prior creation by exact Drive title before creating.
    const matches = DriveApp.getFilesByName(MANTUL_RESTORE_AUDIT_TEST_SINK_TITLE_);
    const found = [];
    while (matches.hasNext()) found.push(matches.next());
    if (found.length > 1) {
      throw new Error('STAGE2_TEST_SINK_MULTIPLE_TITLE_MATCHES_MANUAL_REVIEW');
    }
    if (found.length === 1) {
      const foundId = found[0].getId();
      if (MANTUL_RESTORE_AUDIT_TEST_SINK_DENY_IDS_.indexOf(foundId) >= 0) {
        throw new Error('STAGE2_TEST_SINK_DENYLIST_ID_REJECTED');
      }
      spreadsheet = SpreadsheetApp.openById(foundId);
      mantulVerifyRestoreAuditTestSinkSchemaStage2_(spreadsheet);
      props.setProperty(MANTUL_RESTORE_AUDIT_TEST_SINK_PROPERTY_, foundId);
      return mantulRestoreAuditTestSinkResultStage2_(spreadsheet, 'INTERRUPTED_CREATE_RECONCILED');
    }

    spreadsheet = SpreadsheetApp.create(MANTUL_RESTORE_AUDIT_TEST_SINK_TITLE_);
    const sheet = spreadsheet.getSheets()[0];
    sheet.setName(MANTUL_RESTORE_AUDIT_TEST_SINK_SHEET_);
    sheet.getRange(1, 1, 1, MANTUL_RESTORE_AUDIT_TEST_SINK_HEADERS_.length)
      .setValues([MANTUL_RESTORE_AUDIT_TEST_SINK_HEADERS_]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, MANTUL_RESTORE_AUDIT_TEST_SINK_HEADERS_.length)
      .setFontWeight('bold');
    sheet.setColumnWidths(1, MANTUL_RESTORE_AUDIT_TEST_SINK_HEADERS_.length, 180);
    sheet.setColumnWidth(5, 520);
    SpreadsheetApp.flush();

    mantulVerifyRestoreAuditTestSinkSchemaStage2_(spreadsheet);
    props.setProperty(MANTUL_RESTORE_AUDIT_TEST_SINK_PROPERTY_, spreadsheet.getId());
    if (props.getProperty(MANTUL_RESTORE_AUDIT_TEST_SINK_PROPERTY_) !== spreadsheet.getId()) {
      throw new Error('STAGE2_TEST_SINK_PROPERTY_READBACK_MISMATCH');
    }
    return mantulRestoreAuditTestSinkResultStage2_(spreadsheet, 'CREATED_AND_VERIFIED');
  } finally {
    lock.releaseLock();
  }
}

function mantulVerifyRestoreAuditTestSinkSchemaStage2_(spreadsheet) {
  if (!spreadsheet) throw new Error('STAGE2_TEST_SINK_SPREADSHEET_REQUIRED');
  if (MANTUL_RESTORE_AUDIT_TEST_SINK_DENY_IDS_.indexOf(spreadsheet.getId()) >= 0) {
    throw new Error('STAGE2_TEST_SINK_DENYLIST_ID_REJECTED');
  }
  const sheets = spreadsheet.getSheets();
  if (sheets.length !== 1 || sheets[0].getName() !== MANTUL_RESTORE_AUDIT_TEST_SINK_SHEET_) {
    throw new Error('STAGE2_TEST_SINK_UNEXPECTED_SHEET_LAYOUT');
  }
  const sheet = sheets[0];
  const actual = sheet.getRange(1, 1, 1, MANTUL_RESTORE_AUDIT_TEST_SINK_HEADERS_.length)
    .getDisplayValues()[0];
  if (JSON.stringify(actual) !== JSON.stringify(MANTUL_RESTORE_AUDIT_TEST_SINK_HEADERS_)) {
    throw new Error('STAGE2_TEST_SINK_HEADER_MISMATCH');
  }
  if (sheet.getLastRow() !== 1) {
    throw new Error('STAGE2_TEST_SINK_NOT_EMPTY_MANUAL_REVIEW');
  }
}

function mantulRestoreAuditTestSinkResultStage2_(spreadsheet, phase) {
  const result = {
    ok:true,
    testOnly:true,
    phase:phase,
    spreadsheetId:spreadsheet.getId(),
    spreadsheetUrl:spreadsheet.getUrl(),
    sheetName:MANTUL_RESTORE_AUDIT_TEST_SINK_SHEET_,
    headers:MANTUL_RESTORE_AUDIT_TEST_SINK_HEADERS_,
    dataRows:0,
    productionAccess:false,
    backupAccess:false,
    auditAppend:false,
    maintenanceGateAccess:false,
    restoreWriter:false
  };
  Logger.log('MANTUL RESTORE AUDIT TEST SINK STAGE 2: ' + JSON.stringify(result));
  return result;
}
