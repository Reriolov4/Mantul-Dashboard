'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourcePath = path.join(__dirname, '..', 'MantulAuditEventIdIndexDesignContract.gs');
const source = fs.readFileSync(sourcePath, 'utf8');
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: sourcePath, timeout: 5000 });

const result = vm.runInContext(
  'testMantulAuditEventIdIndexDesignContractStage1()',
  sandbox,
  { timeout: 5000 }
);

if (!result || result.ok !== true || result.tests !== 79 ||
    !Array.isArray(result.failures) || result.failures.length !== 0 ||
    result.spreadsheetAccess !== false ||
    result.advancedSheetsAccess !== false ||
    result.scriptPropertiesAccess !== false ||
    result.realLockAccess !== false ||
    result.sinkCreated !== false ||
    result.productionAccess !== false ||
    result.backupAccess !== false ||
    result.gateAccess !== false ||
    result.factAccess !== false ||
    result.restoreWriterAccess !== false ||
    result.triggerAccess !== false ||
    result.deployment !== false ||
    result.productionMutation !== false ||
    result.exactlyOnceClaimed !== false) {
  console.error('MANTUL AUDIT EVENT_ID INDEX CONTRACT FAILED:', JSON.stringify(result));
  process.exit(1);
}

console.log('MANTUL AUDIT EVENT_ID INDEX CONTRACT PASS:', JSON.stringify({
  ok: result.ok,
  tests: result.tests,
  failures: result.failures.length,
  testOnly: result.testOnly,
  runtimeServicesAccessed: false,
  spreadsheetAccess: result.spreadsheetAccess,
  realLockAccess: result.realLockAccess,
  sinkCreated: result.sinkCreated,
  productionMutation: result.productionMutation,
  exactlyOnceClaimed: result.exactlyOnceClaimed
}));
