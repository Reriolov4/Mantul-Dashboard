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
  const reviewOnlySheets = [
    {name:'DATA_SALES',reason:'Legacy Page 1 fallback in DataService; preserve unless P1_FACT-only operation is explicitly confirmed.'},
    {name:'SKU',reason:'Former Page 4 SKU master; no active Page 1-3 runtime dependency remains.'},
    {name:'MAPPING TEAM',reason:'Former Drive importer mapping; no active runtime dependency remains.'},
    {name:'IMPORT_LOG',reason:'Legacy log name; the current monthly upload writes MONTHLY_IMPORT_LOG.'}
  ].map(item => {
    const sheet=ss.getSheetByName(item.name);
    return sheet ? {name:item.name,rows:sheet.getLastRow(),columns:sheet.getLastColumn(),reason:item.reason} : null;
  }).filter(Boolean);
  const coreNames = ['RAW_DATA_SALES','P1_FACT','P2_EVENT_INDEX','P2_OUTLET_FACT','P34_EVENT_FACT'];
  const core = coreNames.map(name => {
    const sheet = ss.getSheetByName(name);
    return {name:name, exists:!!sheet, rows:sheet ? sheet.getLastRow() : 0, columns:sheet ? sheet.getLastColumn() : 0};
  });
  const gate = mantulGateEvidenceSnapshotWithDeps_(mantulGateRuntimeDeps_());
  const cleanupEligible = gate.phase === 'MAINTENANCE_READY' && gate.activeLeases === 0 &&
    gate.activeSessions === 0 && !gate.beginFailure && !gate.legacyImportActive;
  const keys = PropertiesService.getScriptProperties().getKeys();
  const retiredPropertyNames = keys.filter(key =>
    /^PAGE4_/i.test(key) || /^MANTUL_SOURCE_/i.test(key) || key === 'MANTUL_STOCK_ACTIVE_SNAPSHOT'
  ).sort();
  const report = {
    ok:true,
    readOnly:true,
    generatedAt:new Date().toISOString(),
    coreSheets:core,
    gate:gate,
    cleanupEligible:cleanupEligible,
    page4CandidateSheets:page4,
    driveImportCandidateSheets:driveImport,
    reviewOnlySheets:reviewOnlySheets,
    retiredScriptPropertyNames:retiredPropertyNames,
    note:'No sheets, properties, data, cache entries, or triggers were changed. P34_EVENT_FACT is a required shared dependency for Pages 2 and 3.'
  };
  Logger.log('MANTUL RETIRED ARTIFACT INVENTORY READ-ONLY: '+JSON.stringify(report));
  return report;
}


/**
 * Deletes only the explicitly retired Page 4 and Drive-import artifacts.
 * Preconditions: gate is MAINTENANCE_READY, with zero leases/sessions and
 * no begin-failure or legacy import token. SKU and MAPPING TEAM are preserved.
 */
function cleanupMantulRetiredArtifacts() {
  const evidence = mantulGateEvidenceSnapshotWithDeps_(mantulGateRuntimeDeps_());
  if (evidence.phase !== 'MAINTENANCE_READY' ||
      evidence.activeLeases !== 0 || evidence.activeSessions !== 0 ||
      evidence.beginFailure || evidence.legacyImportActive) {
    throw new Error('RETIRED_ARTIFACT_CLEANUP_BLOCKED_BY_MAINTENANCE_STATE: ' + JSON.stringify({
      phase:evidence.phase,activeLeases:evidence.activeLeases,
      activeSessions:evidence.activeSessions,beginFailure:evidence.beginFailure,
      legacyImportActive:evidence.legacyImportActive
    }));
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = getDatabase_();
    const protectedNames = new Set(['RAW_DATA_SALES','P1_FACT','P2_EVENT_INDEX','P2_OUTLET_FACT','P34_EVENT_FACT']);
    const candidates = ss.getSheets().filter(sheet =>
      /^(P4_|PAGE4_|STOCK_SNAP_|STOCK_FAILED_|DRIVE_IMPORT_)/i.test(sheet.getName())
    );
    const protectedMatches = candidates.map(s=>s.getName()).filter(name=>protectedNames.has(name));
    if (protectedMatches.length) throw new Error('RETIRED_ARTIFACT_PROTECTED_SHEET_MATCH: '+protectedMatches.join(','));

    const deletedSheets = [];
    candidates.forEach(sheet => {
      const name = sheet.getName();
      ss.deleteSheet(sheet);
      deletedSheets.push(name);
    });

    const props = PropertiesService.getScriptProperties();
    const retiredKeys = props.getKeys().filter(key =>
      /^PAGE4_/i.test(key) || /^MANTUL_SOURCE_/i.test(key) || key === 'MANTUL_STOCK_ACTIVE_SNAPSHOT'
    ).sort();
    retiredKeys.forEach(key => props.deleteProperty(key));

    const result = {
      ok:true,
      readOnly:false,
      deletedSheets:deletedSheets,
      deletedScriptPropertyNames:retiredKeys,
      protectedSheets:Array.from(protectedNames),
      note:'Only retired Page 4 and Drive-import artifacts were removed. RAW, P1, P2, and shared P34 facts were not touched; SKU and MAPPING TEAM were preserved.'
    };
    Logger.log('MANTUL RETIRED ARTIFACT CLEANUP: '+JSON.stringify(result));
    return result;
  } finally {
    lock.releaseLock();
  }
}

/** Read-only diagnostic: exposes maintenance gate status in Apps Script Run menu. */
function runMantulGateStatusDiagnostic() {
  const result = mantulGateStatus_();
  Logger.log('MANTUL GATE STATUS DIAGNOSTIC: ' + JSON.stringify(result, null, 2));
  return result;
}
