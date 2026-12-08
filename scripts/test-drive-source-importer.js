const fs = require('fs');
const vm = require('vm');
const baseAssert = require('assert');
let assertionCount = 0;
const assert = new Proxy(baseAssert, {
  get(target, prop) {
    const value = target[prop];
    if (typeof value !== 'function') return value;
    return (...args) => { assertionCount++; return value.apply(target, args); };
  }
});
const root = process.argv[2] || require('path').join(__dirname,'..');
const moduleFiles = ['DriveSourceImporter.gs','DriveSourceImporterSales.gs','DriveSourceImporterStock.gs','DriveSourceImporterRuntime.gs'];
const source = moduleFiles.map(name => fs.readFileSync(require('path').join(root,name),'utf8')).join('\n');
const context = {console, Date, Math, Number, String, Object, Array, isFinite, Error};
vm.createContext(context);
vm.runInContext(source, context);

const masters = {
  sku: {
    ABC01: {itemName:'PRODUCT ABC',subBrand:'SUB',brand:'BRAND',dot:'DOT',category:'CAT',
      pfMonthly:'PF 1',pfQuarterly:'PF 2',uom:10,sbu:'B7'},
    XYZ02: {itemName:'PRODUCT XYZ',subBrand:'SUBX',brand:'BRANDX',dot:'NON DOT',category:'CATX',
      pfMonthly:'PF 2',pfQuarterly:'PF 3',uom:20,sbu:'B7'}
  },
  customers: {
    'EPM BAC|123456': {name:'APOTEK ABC',code:'123456',subdist:'EPM BAC'},
    'GMP BAC|C1002': {name:'TOKO GMP',code:'C1002',subdist:'GMP BAC'},
    'DB MBO|BT0001': {name:'TOKO DB',code:'BT0001',subdist:'DB MBO'},
    'EPM BAC|2540939': {name:'CV. DISTRIBUSINDO BINTANG',code:'2540939',subdist:'EPM BAC'}
  },
  routes: {
    'EPM BAC|SOO': {subDist:'EPM BAC',pic:'RIFQI'},
    'GMP BAC|SOO': {subDist:'0',pic:'DEDDY'},
    'DB MBO|SOO': {subDist:'0',pic:'TEGUH'}
  },
  routeComposite: {
    'EPM BACSODB BAC': {subDist:'DB BAC',pic:'MAKRUF'}
  },
  specialSubdist: {
    'EPM BAC|2540939': {channelCode:111,customerName:'CV. DISTRIBUSINDO BINTANG',subDist:'DB BAC'}
  },
  teams: {}
};

const registryKeys = Object.keys(context.MANTUL_DRIVE_SOURCE_REGISTRY_);
assert.strictEqual(registryKeys.length, 10, 'must register all ten fixed Drive files');
assert.ok(source.includes('Drive.Files.remove'), 'temporary conversion cleanup must use Advanced Drive v3 remove');
assert.ok(!source.includes('Drive.Files.delete'), 'Advanced Drive v3 delete alias must not be used');

assert.deepStrictEqual(
  JSON.parse(JSON.stringify(context.mantulDriveDateParts_('25/11/2026'))),
  {year:2026,month:11,day:25}
);
assert.deepStrictEqual(
  JSON.parse(JSON.stringify(context.mantulDriveDateParts_('2-Nov-26'))),
  {year:2026,month:11,day:2}
);
assert.deepStrictEqual(
  JSON.parse(JSON.stringify(context.mantulDriveDateParts_('11/30/2026'))),
  {year:2026,month:11,day:30}
);

// EPM Daily: source item token, BANYAK, TOTAL_HARGA, customer prefix, direct channel code.
const epmDaily = [
 ['TRX_DATE','ITEM','BANYAK','TOTAL_HARGA','KODE_CABANG','SHIP_TO_ADDRESS','KODE_SALUR','LANGGANAN'],
 ['2-Nov-26','ABC01 - PRODUCT ABC',5,50000,'BAC','123456 - ALAMAT','111','APOTEK ABC']
];
const epmD = context.mantulDriveParseSales_('EPM_DAILY',epmDaily,masters);
assert.strictEqual(epmD.rows.length,1);
assert.strictEqual(epmD.rows[0][3],'ABC01');
assert.strictEqual(epmD.rows[0][8],'EPM BAC');
assert.strictEqual(epmD.rows[0][9],'123456');
assert.strictEqual(epmD.rows[0][11],111);
assert.strictEqual(epmD.rows[0][12],50000);
assert.strictEqual(epmD.rows[0][13],5);
assert.strictEqual(epmD.rows[0][7],0.5);
assert.strictEqual(epmD.rows[0][15],'EPM BAC');

// EPM Monthly: TENDER is sales; OTHERSB excluded; use GROSS_SALES_AMOUNT, not DPP.
const epmMonthly = [
 ['Day of TRX_DATE','BRANCH_CODE','SHIP_TO_ID','ITEM_CODE','GROSS_SALES_AMOUNT','SALES_QTY','TRANS_TYPE_GROUP','CUSTOMER_NAME','Kode Salur','DPP'],
 ['2-Nov-26','BAC','EPM_123456','ABC01',100000,10,'TENDER','APOTEK ABC','EPM_111 - Grosir',90000],
 ['2-Nov-26','BAC','OTHERSB','NA',0,0,'OTHERSB','OTHERSB','',500000]
];
const epmM = context.mantulDriveParseSales_('EPM_MONTHLY',epmMonthly,masters);
assert.strictEqual(epmM.rows.length,1);
assert.strictEqual(epmM.nonSalesRows,1);
assert.strictEqual(epmM.rows[0][12],100000);
assert.strictEqual(epmM.rows[0][11],111);
assert.strictEqual(epmM.rows[0][8],'EPM BAC');
assert.strictEqual(epmM.rows[0][15],'EPM BAC');

// GMP Daily: strip KBO, Total(MU) not Subtot Net Pjk(Mu), preserve negative returns.
const gmp = [
 ['PT. GLOBAL MITRA PRIMA'],
 ['Penjualan - Detail'],
 [],
 ['No. Urut','Ref','Tgl Ref','No. Ref','Kode Cust','Nama Cust','Kode Sales','Nama Sales','Keterangan','Kode','Nama','Nama Jns Brg','Nama Div Pabrik','Nama Grp Brg','Qty','Sat','Harga Unit(Mu)','Total(MU)','Subtot Net Pjk(Mu)','Nama Kota'],
 ['BAC','FJ','2026-11-02','FJ/1','C1002','TOKO GMP','S1','SALES','','KBOABC01','PRODUCT ABC','','','','-2','PCS',100, -200, -180,'BANDA ACEH']
];
const g = context.mantulDriveParseSales_('GMP_DAILY',gmp,masters);
assert.strictEqual(g.rows.length,1);
assert.strictEqual(g.rows[0][3],'ABC01');
assert.strictEqual(g.rows[0][12],-200);
assert.strictEqual(g.rows[0][13],-2);
assert.strictEqual(g.rows[0][11],666);
assert.strictEqual(g.rows[0][15],'0');
assert.strictEqual(g.totals.negative,1);

// DB Daily: Total, not Jumlah; mixed day-first dates.
const db = [
 ['Nama_Distributor','Kode_Outlet','Nama_Outlet','Alamat','Gudang','Kecamatan','Kabupaten','Kampung','Kategori','No_Order','No_Faktur','Tgl_Faktur','Nama_Salesman','Kode_Barang','Nama_Barang','Qty','Satuan','Diskon','Jlh. Diskon','Diskon Faktur','Jumlah','Total'],
 ['MBO','BT0001','TOKO DB','ALAMAT','','','','','-','','INV001','25/11/2026','SALESMAN','ABC01','PRODUCT ABC',10,'Pcs',0,0,0,99999,50000]
];
const d = context.mantulDriveParseSales_('DB_DAILY',db,masters);
assert.strictEqual(d.rows.length,1);
assert.strictEqual(d.rows[0][0],2026);
assert.strictEqual(d.rows[0][1],'Nov');
assert.strictEqual(d.rows[0][2],25);
assert.strictEqual(d.rows[0][12],50000);
assert.strictEqual(d.rows[0][11],666);
assert.strictEqual(d.rows[0][15],'0');
assert.strictEqual(d.lineIdentities[0].documentNo,'INV001');
assert.strictEqual(d.lineIdentities[0].identityQuality,'DOCUMENT_COMPOSITE');

// Stock EPM keeps GOOD and BDP as separate measures.
const stockEpm = [
 ['TANGGAL','ORGCODE','SUP_NAME','KODEPROD','PRODNAME','UNITBAIK_GOOD','UNITBDP'],
 [new Date(2026,10,30),'LSE','PT. BINTANG TOEDJOE','ABC01','PRODUCT ABC',12,3]
];
const se = context.mantulDriveParseStock_('STOCK_EPM',[{name:'Sheet1',rows:stockEpm}]);
assert.strictEqual(se.rows.length,1);
assert.strictEqual(se.rows[0].entity,'EPM LSE');
assert.strictEqual(se.rows[0].goodStock,12);
assert.strictEqual(se.rows[0].bdp,3);
assert.strictEqual(se.rows[0].closingStock,null);

// Stock GMP full report strips KBO and preserves Sat Std / Sat Trans / Saldo Akhir.
const stockGmp = [
 ['PT. GLOBAL MITRA PRIMA'],['Quantity Stok Barang'],['Tgl/Periode: 01-11-2026 s/d 30-11-2026'],[],
 ['No. Urut','Kode Brg','Nama Brg','Sat Std','Sat Trans','Kode Jns Brg','Nama Jns Brg','Kode Grp Brg','Nama Grp Brg','Saldo Awal','PB','LPB','NRB','Total Pembelian','Apotek','Toko Obat','Toko Kelontong','Toko Kosmetik','Grosir','Market','Lain2','NRJ','Total Penjualan','BS','Koreksi Stok','TBL','KBL','MTB','Saldo Akhir'],
 ['1.','KBOABC01','PRODUCT ABC','PCS','KOTAK','B7','B7','O02','OTC',1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5]
];
const sg = context.mantulDriveParseStock_('STOCK_GMP_LSE',[{name:'Sheet1',rows:stockGmp}]);
assert.strictEqual(sg.rows.length,1);
assert.strictEqual(sg.rows[0].itemCode,'ABC01');
assert.strictEqual(sg.rows[0].closingStock,5);
assert.strictEqual(sg.rows[0].uomStd,'PCS');
assert.strictEqual(sg.rows[0].uomTrans,'KOTAK');


// DB MBO stock uses US-style 11/30/2026 date; category row is skipped.
const stockDb = [
 ['OTC'],['LAPORAN SALDO STOCK GUDANG'],['11/30/2026 - 11/30/2026'],['GUDANG'],
 ['Kode Barang','Nama Barang','S. Akhir'],['OTC',null,null],['LBMAV','BEJO JAHE',1484]
];
const sd = context.mantulDriveParseStock_('STOCK_DB_MBO',[{name:'Sheet1',rows:stockDb}]);
assert.strictEqual(sd.rows.length,1);
assert.deepStrictEqual(JSON.parse(JSON.stringify(sd.rows[0].reportDate)),{year:2026,month:11,day:30});

// DB BAC stock uses a textual month date and its 13-column layout.
const stockDbBac = [
 [null,null,null,null,'CV. DISTRIBUSINDO BINTANG'],
 [null,null,null,'LAPORAN SALDO STOCK GUDANG'],
 [null,null,null,null,'30-Nov-26 - 30-Nov-26'],
 [null,null,null,null,null,'GUDANG UTAMA'],
 ['Kode Barang','Nama Barang',null,null,null,null,null,'S.Awal',null,'Masuk','Keluar','S. Akhir',null],
 ['EXTRAJOSS'],
 ['1001','EXTRA JOSS ULTIMATE',null,null,null,'KLG','32,440',null,null,'158','5,184',33268,null]
];
const sb = context.mantulDriveParseStock_('STOCK_DB_BAC',[{name:'Sheet1',rows:stockDbBac}]);
assert.strictEqual(sb.rows.length,1);
assert.deepStrictEqual(JSON.parse(JSON.stringify(sb.rows[0].reportDate)),{year:2026,month:11,day:30});
assert.strictEqual(sb.rows[0].closingStock,33268);


// Reconciliation is multiplicity-aware and never deduplicates source rows.
const sourceRow = epmD.rows[0].slice();
const sameCoreDifferentCustomer = sourceRow.slice();
sameCoreDifferentCustomer[9] = '999999';
const rec = context.mantulDriveReconcileSalesRows_([sourceRow],[sameCoreDifferentCustomer]);
assert.strictEqual(rec.exactMatches,0);
assert.strictEqual(rec.coreMatchesIgnoringCustomer,1);
assert.strictEqual(rec.customerKeyMismatchCandidates,1);
assert.strictEqual(rec.customerKeyMismatchByCode['123456|999999'].rows,1);
const dupRec = context.mantulDriveReconcileSalesRows_([sourceRow,sourceRow],[sourceRow]);
assert.strictEqual(dupRec.exactMatches,1);
assert.strictEqual(dupRec.sourceOnly,1);

// EPM Monthly special subdistributor customer is SO, not default SOO.
const epmMonthlySO = [
 ['Day of TRX_DATE','BRANCH_CODE','SHIP_TO_ID','ITEM_CODE','GROSS_SALES_AMOUNT','SALES_QTY','TRANS_TYPE_GROUP','CUSTOMER_NAME','Kode Salur'],
 ['2-Nov-26','BAC','EPM_2540939','ABC01',100000,10,'TENDER','CV. DISTRIBUSINDO BINTANG','EPM_111 - Grosir']
];
const epmSO = context.mantulDriveParseSales_('EPM_MONTHLY',epmMonthlySO,masters);
assert.strictEqual(epmSO.rows[0][14],'SO');
assert.strictEqual(epmSO.rows[0][15],'DB BAC');
assert.strictEqual(epmSO.rows[0][16],'MAKRUF');

// Exact duplicate source lines are reported but both rows are retained.
const gmpDuplicate = gmp.concat([gmp[gmp.length-1].slice()]);
const gd = context.mantulDriveParseSales_('GMP_DAILY',gmpDuplicate,masters);
assert.strictEqual(gd.rows.length,2);
assert.strictEqual(gd.exactDuplicateSourceRows,1);
assert.notStrictEqual(gd.lineIdentities[0].sourceLineKey,gd.lineIdentities[1].sourceLineKey);
assert.strictEqual(gd.lineIdentities[0].identityQuality,'DOCUMENT_COMPOSITE');

// The master KODE_BUATAN prefix resolves GMP LGS even where displayed SUBDIST is mistyped.
const skuMasterRows = [
 ['ITEM_CODE','PRODUCT_DESC','SUB_BRAND','BRAND','DOT','CATEGORY','PF Bulanan','PF Triwulan','UOM','HARGA','SBU'],
 ['ABC01','PRODUCT ABC','SUB','BRAND','DOT','CAT','PF 1','PF 2',10,100,'B7']
];
const mapHeader = Array(28).fill('');
[['KODE BUATAN',0],['KODE_BUATAN',6],['SUBDIST',7],['SALES_TYPE_raw',8],['SUB_DIST_raw',9],['PIC_raw',10],
 ['SUBDIST',14],['CUSTOMER_CODE_N',16],['TEAM_idx',18],['SALESMAN_idx',20],
 ['SO DISTRIBUTOR',22],['KODE CUSTOMER',23],['KODE SALUR',24],['CUSTOMER NAME',26],['SUB_DIST',27]]
 .forEach(([v,i])=>mapHeader[i]=v);
const mapRow = Array(28).fill('');
mapRow[6]='GMP LGSSOO0';mapRow[7]='GMP LSE';mapRow[8]='SOO';mapRow[9]='EPM LSE';mapRow[10]='ASEP';
const specialRow = Array(28).fill('');
specialRow[6]='EPM BACSODB BAC';specialRow[7]='DB BAC';specialRow[8]='SO';specialRow[9]='EPM BAC';specialRow[10]='MAKRUF';
specialRow[22]='EPM BAC';specialRow[23]=2540939;specialRow[24]=111;specialRow[26]='CV. DISTRIBUSINDO BINTANG';specialRow[27]='DB BAC';
context.getDatabase_ = () => ({getSheetByName:(name)=>({getDataRange:()=>({getValues:()=>name==='SKU'?skuMasterRows:[mapHeader,mapRow,specialRow]})})});
const built = context.mantulDriveBuildMasters_();
assert.strictEqual(built.routes['GMP LGS|SOO'].subDist,'0');
assert.strictEqual(built.routeComposite['EPM BACSODB BAC'].pic,'MAKRUF');
assert.strictEqual(built.specialSubdist['EPM BAC|2540939'].subDist,'DB BAC');

// Source identity remains stable when business mappings (customer code / SALES_TYPE) change.
const identityA = context.mantulDriveMakeLineIdentity_('EPM_MONTHLY',{
  subdist:'EPM BAC',salesType:'SOO',customerCode:'123456',itemCode:'ABC01',
  sourceEntityRef:'BAC',sourceCustomerRef:'EPM_123456',sourceItemRef:'ABC01'
},'TRX-1',12,{});
const identityB = context.mantulDriveMakeLineIdentity_('EPM_MONTHLY',{
  subdist:'DB BAC',salesType:'SO',customerCode:'DBBAC-ALIAS',itemCode:'ABC01',
  sourceEntityRef:'BAC',sourceCustomerRef:'EPM_123456',sourceItemRef:'ABC01'
},'TRX-1',12,{});
assert.strictEqual(identityA.sourceLineKey,identityB.sourceLineKey);

// SUB_DIST is part of the partition/reconciliation key; SO entities cannot cross-match.
const wrongSubdist = sourceRow.slice();
wrongSubdist[15] = 'DB BAC';
const correctSubdist = sourceRow.slice();
correctSubdist[15] = 'DB MBO';
assert.notStrictEqual(context.mantulDriveSalesTargetKey_(wrongSubdist),context.mantulDriveSalesTargetKey_(correctSubdist));
const subdistRec = context.mantulDriveReconcileSalesRows_([wrongSubdist],[correctSubdist]);
assert.strictEqual(subdistRec.coreMatchesIgnoringCustomer,0);
assert.strictEqual(subdistRec.coreSourceOnly,1);
assert.strictEqual(subdistRec.coreRawOnly,1);

const cartonDifferent = sourceRow.slice();
cartonDifferent[7] = 1;
const cartonRec = context.mantulDriveReconcileSalesRows_([sourceRow],[cartonDifferent]);
assert.strictEqual(cartonRec.cartonMismatchRows,1);
assert.strictEqual(cartonRec.cartonMismatchBySku.ABC01.rows,1);
assert.strictEqual(cartonRec.cartonMismatchBySku.ABC01.examples.length,1);
assert.strictEqual(cartonRec.customerKeyMismatchExamples.length,0);

const epmUnknown = [
 ['Day of TRX_DATE','BRANCH_CODE','SHIP_TO_ID','ITEM_CODE','GROSS_SALES_AMOUNT','SALES_QTY','TRANS_TYPE_GROUP','CUSTOMER_NAME','Kode Salur'],
 ['2-Nov-26','BAC','EPM_999999','ABC01',100000,10,'TENDER','APOTEK UNKNOWN','EPM_111 - Grosir']
];
const unknownResult = context.mantulDriveParseSales_('EPM_MONTHLY',epmUnknown,masters);
const unmappedIssue = unknownResult.issues.find(x=>x.code==='UNMAPPED_CUSTOMER');
assert.strictEqual(unmappedIssue.customerCode,'999999');
assert.strictEqual(unmappedIssue.customerName,'APOTEK UNKNOWN');

console.log(JSON.stringify({ok:true,tests:assertionCount,failures:[],registeredSources:registryKeys.length}));
