'use strict';
const fs = require('fs');
const assert = require('assert');
const read = (name) => fs.readFileSync(name, 'utf8');
const index = read('Index.html');
const page2 = read('Page2Service.gs');
const page3 = read('Page3Service.gs');
const rolling = read('RollingTwoMonthRefresh.gs');
const page2Scripts = read('Page2Scripts.html');
const gate = read('MaintenanceGateAdapter.gs');
assert(index.includes("include('Page2')"), 'Page 2 template must remain included');
assert(index.includes("include('Page3')"), 'Page 3 template must remain included');
assert(index.includes("include('Page2Scripts')"), 'Page 2 scripts must remain included');
assert(index.includes("include('Page3Scripts')"), 'Page 3 scripts must remain included');
assert(!/p4-nav|p4View|include\(['"]Page4/.test(index), 'Page 4 navigation/templates must be retired');
assert(!/p4View|p4-nav|page4-active/.test(page2Scripts), 'Shared navigation must contain only Pages 1-3');
assert(!/PAGE4_|READ_PAGE4_/.test(gate), 'Maintenance gate must not expose Page 4 read actions');
assert(page2.includes('P34_EVENT_FACT'), 'Page 2 carton trend still depends on P34_EVENT_FACT');
assert(page3.includes('P34_EVENT_FACT'), 'Page 3 must retain its shared event fact');
assert(rolling.includes('function refreshMantulRollingTwoMonth()'), 'Rolling two-month refresh must remain');
assert(rolling.includes('P34_EVENT_FACT'), 'Rolling refresh must continue updating the shared Page 3 fact');
for (const file of ['Page4.html','Page4Scripts.html','Page4Service.gs','Page4StockService.gs','Page4EpmPriceService.gs','scripts/test-page4-stock-value.js','DriveSourceImporter.gs','DriveSourceImporterLedger.gs','DriveSourceImporterRuntime.gs','DriveSourceImporterSales.gs','DriveSourceImporterStock.gs','scripts/test-drive-source-importer.js']) {
  assert(!fs.existsSync(file), file + ' must be deleted');
}
console.log('PASS three-page architecture contract');
