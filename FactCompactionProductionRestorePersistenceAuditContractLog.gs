/**
 * TEST-ONLY LOGGING WRAPPER
 * Prints the returned fake-contract test result to the Apps Script execution log.
 * Does not access Apps Script services or production resources beyond Logger.
 */
function logMantulProductionRestorePersistenceAuditContract() {
  const result = testMantulProductionRestorePersistenceAuditContract();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}
