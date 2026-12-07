'use strict';

// Fake-only V21 caller-boundary contract. Does not load or invoke the
// EVENT_ID runtime adapter and does not instantiate any Apps Script service.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const sandbox = { console, JSON, Math, Number, String, Object, Array, RegExp, Error };
vm.createContext(sandbox);
[
  'MantulRestoreAuditReconciliationContractStage2.gs',
  'FactCompactionProductionRestorePersistenceAuditContract.gs',
  'FactCompactionProductionRestoreEventDescriptorContract.gs'
].forEach(file => {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  vm.runInContext(source, sandbox, { timeout: 5000, filename: file });
});
const result = vm.runInContext(
  'testMantulRestorePersistedStage2AuditDescriptorContract()',
  sandbox,
  { timeout: 5000 }
);
if (!result || result.ok !== true || result.tests !== 18 ||
    !Array.isArray(result.failures) || result.failures.length !== 0 ||
    result.runtimeIntegrated !== false || result.adapterInvoked !== false ||
    result.spreadsheetAccessed !== false || result.scriptPropertiesAccessed !== false ||
    result.lockServiceAccessed !== false || result.sinkCreated !== false ||
    result.productionAccessed !== false || result.backupAccessed !== false ||
    result.gateAccessed !== false || result.rangeIOPerformed !== false ||
    result.productionMutationAllowed !== false || result.phase5Allowed !== false ||
    result.phase6Allowed !== false || result.exactlyOnceClaimed !== false) {
  console.error('MANTUL RESTORE PERSISTED STAGE2 AUDIT DESCRIPTOR CONTRACT FAILED:',
    JSON.stringify(result));
  process.exit(1);
}
console.log('MANTUL RESTORE PERSISTED STAGE2 AUDIT DESCRIPTOR CONTRACT PASS:',
  JSON.stringify(result));
module.exports = result;
