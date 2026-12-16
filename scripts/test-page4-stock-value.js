const fs = require('fs');
const vm = require('vm');
const stockSource = fs.readFileSync('Page4StockService.gs', 'utf8');
const page4Source = fs.readFileSync('Page4Service.gs', 'utf8');
const page4Html = fs.readFileSync('Page4.html', 'utf8');
const page4Scripts = fs.readFileSync('Page4Scripts.html', 'utf8');
const context = {};
vm.createContext(context);
vm.runInContext(stockSource, context);
vm.runInContext(page4Source, context);
let passed = 0;
function check(name, actual, expected) {
  if (actual !== expected) throw new Error(name + ': expected ' + expected + ', got ' + actual);
  passed++;
  console.log('PASS', name);
}
check('Value Stock multiplies stock QTY by SKU unit price', context.page4StockValue_(360, 12, 1000), 360000);
check('Good Stock value multiplies Good Stock QTY by SKU unit price', context.page4StockValue_(240, 12, 1000), 240000);
check('Zero quantity remains zero value', context.page4StockValue_(0, 12, 1000), 0);
check('Blank quantity remains null', context.page4StockValue_(null, 12, 1000), null);
check('Unit-price Value Stock remains calculable when carton UOM is invalid', context.page4StockValue_(360, 0, 1000), 360000);
check('PO uses 45-day value target divided by carton price', context.page4SuggestedPoCarton_(180000, 12000, 5, 45), 18);
check('PO is zero when available cartons cover target', context.page4SuggestedPoCarton_(180000, 12000, 30, 45), 0);
check('PO rounds upward to whole cartons', context.page4SuggestedPoCarton_(180001, 12000, 5, 45), 18);
check('PO is zero when valid average sales is zero', context.page4SuggestedPoCarton_(0, 12000, 0, 45), 0);
check('PO suppressed when price is inactive', context.page4SuggestedPoCarton_(180000, 0, 250, 45), null);
if (!stockSource.includes('Value Stock = Stock QTY × SKU HARGA per unit')) throw new Error('Stock note does not describe unit-price valuation');
if (!page4Source.includes('goodStockValue/x.avg6*30')) throw new Error('DOI must use Good Stock value');
if (!page4Source.includes('availableValue/x.avg6*30')) throw new Error('DOI Akhir should be based on total stock value');
if (!page4Source.includes('Number(stock.price)*Number(stock.uom)') || !page4Source.includes('page4SuggestedPoCarton_(x.avg6,cartonPrice,stock.stockCarton,45)')) throw new Error('Matrix PO must use UOM × unit price as carton price');
check('Good Stock sums GOOD_STOCK and CLOSING_STOCK with blank cells contributing zero',
  stockSource.includes('var good=(goodPart===null?0:goodPart)+(closingPart===null?0:closingPart);'), true);
check('Matrix renders valid QTY measures even when a sibling SKU has incomplete value data',
  page4Scripts.includes("const good=complete('goodStockQty')?qty(sum('goodStockQty')):blank;") &&
  page4Scripts.includes("const valueReady=complete('valueStock')&&complete('goodStockValue');") &&
  !page4Scripts.includes("if(!items.length||!items.every(r=>r.stockReady))return blank.repeat(8);"), true);
check('Matrix stock measures are gated independently rather than hidden as one block',
  page4Scripts.includes("const po=complete('saranPO')?qty(sum('saranPO')):blank;"), true);
check('Stock Monitoring follows the requested seven-entity order',
  page4Scripts.includes("['EPM BAC','EPM LSE','GMP BAC','GMP LSE','GMP LGS','DB MBO','DB BAC']"), true);
check('Both SO and SOO matrices render through the shared stock-cell renderer',
  page4Scripts.includes("p4RenderOne(p4DataSO,'p4SkuTableSO','SO')") &&
  page4Scripts.includes("p4RenderOne(p4Data,'p4SkuTableSOO','SOO')") &&
  page4Scripts.includes('p4StockCells(items)'), true);
check('Brand accordion does not move SKU rows away from their Brand',
  !page4Scripts.slice(page4Scripts.indexOf('function p4ToggleBrand('), page4Scripts.indexOf('function p4Render()', page4Scripts.indexOf('function p4ToggleBrand('))).includes('insertBefore'), true);
check('Expanded matrices grow naturally without a fixed height cap',
  page4Html.includes('#p4View .p4-scroll.p4-expanded{') &&
  page4Html.includes('height:auto!important;') &&
  page4Html.includes('max-height:none!important;'), true);
check('Both matrices expose the same eight stock measures in their shared renderer',
  ['GOOD STOCK (QTY)','BDP (QTY)','STOCK (QTY)','STOCK IN CARTON','VALUE STOCK','DOI','DOI AKHIR','SARAN PO (KARTON)'].every(label => page4Scripts.includes(label)), true);
check('SO and SOO matrix containers are both present',
  page4Html.includes('id="p4SkuTableSO"') && page4Html.includes('id="p4SkuTableSOO"'), true);
console.log('PASS static UI contract checks');
console.log('Page 4 stock math: ' + passed + '/19 assertions passed; static contracts passed.');
