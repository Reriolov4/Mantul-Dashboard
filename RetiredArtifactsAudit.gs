/**
 * Read-only inventory for the retired Page 4 and Drive-import artifacts.
 * Does not delete sheets or Script Properties.
 */
function auditMantulRetiredArtifactsReadOnly() {
  const ss = getDatabase_();
  const all = ss.getSheets().map(sheet => ({
    name: sheet.getName(),
    rows: sheet.getLastRow(),
    columns: sheet.getLastColumn()
  }));
  const page4 = all.filter(x => /^(P4_|PAGE4_|STOCK_SNAP_|STOCK_FAILED_)/i.test(x.name));
  const driveImport = all.filter(x => /^DRIVE_IMPORT_/i.test(x.name));
  const manualReview = all.filter(x => /^(SKU|MAPPING TEAM)$/i.test(x.name));
  const coreNames = ['RAW_DATA_SALES','P1_FACT','P2_EVENT_INDEX','P2_OUTLET_FACT','P34_EVENT_FACT'];
  const core = coreNames.map(name => {
    const sheet = ss.getSheetByName(name);
    return {name:name, exists:!!sheet, rows:sheet ? sheet.getLastRow() : 0, columns:sheet ? sheet.getLastColumn() : 0};
  });
  const keys = PropertiesService.getScriptProperties().getKeys();
  const retiredPropertyNames = keys.filter(key =>
    /^PAGE4_/i.test(key) || /^MANTUL_SOURCE_/i.test(key) || key === 'MANTUL_STOCK_ACTIVE_SNAPSHOT'
  ).sort();
  const report = {
    ok:true,
    readOnly:true,
    generatedAt:new Date().toISOString(),
    coreSheets:core,
    page4CandidateSheets:page4,
    driveImportCandidateSheets:driveImport,
    manualReviewSheets:manualReview,
    retiredScriptPropertyNames:retiredPropertyNames,
    note:'No sheets, properties, data, cache entries, or triggers were changed. P34_EVENT_FACT is a required shared dependency for Pages 2 and 3.'
  };
  Logger.log('MANTUL RETIRED ARTIFACT INVENTORY READ-ONLY: '+JSON.stringify(report));
  return report;
}
