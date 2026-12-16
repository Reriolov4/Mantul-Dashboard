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
const moduleFiles = ['DriveSourceImporter.gs','DriveSourceImporterSales.gs','DriveSourceImporterStock.gs','DriveSourceImporterRuntime.gs','DriveSourceImporterLedger.gs'];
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
    'EPM BAC|123456': {name:'CUSTOMER A',code:'123456',subdist:'EPM BAC'},
    'GMP BAC|C1002': {name:'CUSTOMER B',code:'C1002',subdist:'GMP BAC'},
    'DB MBO|BT0001': {name:'CUSTOMER C',code:'BT0001',subdist:'DB MBO'},
    'EPM BAC|2540939': {name:'CUSTOMER SPECIAL',code:'2540939',subdist:'EPM BAC'}
  },
  routes: {
    'EPM BAC|SOO': {subDist:'EPM BAC',pic:'PIC A'},
    'GMP BAC|SOO': {subDist:'0',pic:'PIC B'},
    'DB MBO|SOO': {subDist:'0',pic:'PIC C'}
  },
  routeComposite: {'EPM BACSODB BAC':{subDist:'DB BAC',pic:'PIC SPECIAL'}},
  specialSubdist: {'EPM BAC|2540939':{channelCode:111,customerName:'CUSTOMER SPECIAL',subDist:'DB BAC'}},
  teams: {}
};

const registryKeys = Object.keys(context.MANTUL_DRIVE_SOURCE_REGISTRY_);
assert.strictEqual(registryKeys.length,10);
assert.ok(registryKeys.every(k=>context.MANTUL_DRIVE_SOURCE_REGISTRY_[k].propertyKey));
assert.ok(registryKeys.every(k=>!context.MANTUL_DRIVE_SOURCE_REGISTRY_[k].fileId));
const fakeScriptProperties = {
  values:{},
  getProperty(k){return this.values[k]||null;},
  setProperties(o){Object.assign(this.values,o);}
};
context.PropertiesService={getScriptProperties:()=>fakeScriptProperties};
const privateConfig={folderId:'folder-test'};
registryKeys.forEach((k,i)=>privateConfig[k]='private-file-id-'+i);
const configured=context.configureMantulDriveSourceRegistry_(privateConfig);
assert.strictEqual(configured.ok,true);
assert.strictEqual(configured.configuredSourceCount,10);
assert.strictEqual(configured.folderConfigured,true);
assert.strictEqual(context.mantulDriveSourceFileId_('EPM_DAILY'),'private-file-id-0');
assert.strictEqual(context.mantulDriveSourceFolderId_(),'folder-test');
assert.ok(source.includes('Drive.Files.remove'));
assert.ok(source.includes('function previewMantulStockExceptionReportReadOnly()'));
assert.ok(source.includes('STOCK_EXCEPTION_REPORT'));
assert.ok(source.includes('writesPerformed:false,publishAllowed:false'));
assert.ok(!source.includes('Drive.Files.delete'));

assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulDriveDateParts_('25/11/2026'))),{year:2026,month:11,day:25});
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulDriveDateParts_('2-Nov-26'))),{year:2026,month:11,day:2});
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulDriveDateParts_('11/30/2026'))),{year:2026,month:11,day:30});
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulDriveDateParts_('October 01, 2026'))),{year:2026,month:10,day:1});
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulDriveDateParts_('November 30, 2026'))),{year:2026,month:11,day:30});

const decemberSources=context.mantulImportSourceKeysForPeriod_(2026,'DEC','DAILY');
assert.deepStrictEqual(JSON.parse(JSON.stringify(decemberSources)),['EPM_DAILY','DB_DAILY','GMP_DAILY']);
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportTargetPeriodForSources_(decemberSources,2026,'DEC'))),{year:2026,month:'DEC'});
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportTargetPeriodForSources_(decemberSources))),{year:2026,month:'DEC'});
assert.throws(()=>context.mantulImportAssertSourceSelection_(['EPM_DAILY','EPM_MONTHLY','DB_DAILY','GMP_DAILY']),/SOURCE SELECTION BLOCKED/);
assert.ok(!source.includes("var year=2026,month='NOV'"),'Publisher must use the batch target period, not a November constant.');

const epmDaily=[
 ['TRX_DATE','ITEM','BANYAK','TOTAL_HARGA','KODE_CABANG','SHIP_TO_ADDRESS','KODE_SALUR','LANGGANAN'],
 ['2-Nov-26','ABC01 - PRODUCT ABC',5,50000,'BAC','123456 - ADDRESS','111','CUSTOMER A']
];
const epmD=context.mantulDriveParseSales_('EPM_DAILY',epmDaily,masters);
assert.strictEqual(epmD.rows.length,1);
assert.strictEqual(epmD.rows[0][3],'ABC01');
assert.strictEqual(epmD.rows[0][8],'EPM BAC');
assert.strictEqual(epmD.rows[0][9],'123456');
assert.strictEqual(epmD.rows[0][11],111);
assert.strictEqual(epmD.rows[0][12],50000);
assert.strictEqual(epmD.rows[0][13],5);
assert.strictEqual(epmD.rows[0][7],0.5);
assert.strictEqual(epmD.rows[0][15],'EPM BAC');

const epmMonthly=[
 ['Day of TRX_DATE','BRANCH_CODE','SHIP_TO_ID','ITEM_CODE','GROSS_SALES_AMOUNT','SALES_QTY','TRANS_TYPE_GROUP','CUSTOMER_NAME','Kode Salur','DPP'],
 ['2-Nov-26','BAC','EPM_123456','ABC01',100000,10,'TENDER','CUSTOMER A','EPM_111 - Wholesale',90000],
 ['2-Nov-26','BAC','OTHERSB','NA',0,0,'OTHERSB','OTHERSB','',500000]
];
const epmM=context.mantulDriveParseSales_('EPM_MONTHLY',epmMonthly,masters);
assert.strictEqual(epmM.rows.length,1);
assert.strictEqual(epmM.nonSalesRows,1);
assert.strictEqual(epmM.rows[0][12],100000);
assert.strictEqual(epmM.rows[0][11],111);
assert.strictEqual(epmM.rows[0][8],'EPM BAC');
assert.strictEqual(epmM.rows[0][15],'EPM BAC');

const epmMonthlyDup=[
 epmMonthly[0].slice(),
 epmMonthly[1].slice(),
 epmMonthly[1].slice(),
 epmMonthly[1].slice(),
 epmMonthly[2].slice(),
 epmMonthly[2].slice()
];
// DPP differs in the third TENDER row, but DPP is not mapped into RAW A:Y.
// It must be reported as a normalization collision, not a source duplicate.
epmMonthlyDup[3][9]=80000;
const epmDup=context.mantulDriveParseSales_('EPM_MONTHLY',epmMonthlyDup,masters);
assert.strictEqual(epmDup.duplicateBreakdown.rawExtraTotal,2);
assert.strictEqual(epmDup.duplicateBreakdown.rawExtraTender,1);
assert.strictEqual(epmDup.duplicateBreakdown.rawExtraNonTender,1);
assert.strictEqual(epmDup.duplicateBreakdown.stagedExtra,2);
assert.strictEqual(epmDup.duplicateBreakdown.normalizationCollisions,1);
assert.strictEqual(epmDup.duplicateBreakdown.invariantOk,true);
assert.strictEqual(epmDup.duplicateBreakdown.deletedRows,0);
assert.strictEqual(epmDup.exactDuplicateSourceRows,1);
assert.strictEqual(epmDup.issues.filter(x=>x.code==='EXACT_DUPLICATE_SOURCE_ROW').length,1);
assert.strictEqual(epmDup.issues.filter(x=>x.code==='NON_TENDER_EXACT_DUPLICATE_SOURCE_ROW').length,1);
assert.strictEqual(epmDup.issues.filter(x=>x.code==='NORMALIZED_STAGING_COLLISION').length,1);
assert.strictEqual(epmDup.rows.length,3);


const gmp=[
 ['GMP COMPANY'],['Sales detail'],[],
 ['No. Urut','Ref','Tgl Ref','No. Ref','Kode Cust','Nama Cust','Kode Sales','Nama Sales','Keterangan','Kode','Nama','Nama Jns Brg','Nama Div Pabrik','Nama Grp Brg','Qty','Sat','Harga Unit(Mu)','Total(MU)','Subtot Net Pjk(Mu)','Nama Kota'],
 ['BAC','FJ','2026-11-02','FJ/1','C1002','CUSTOMER B','S1','SALES','','KBOABC01','PRODUCT ABC','','','','-2','PCS',100,-200,-180,'CITY A']
];
const g=context.mantulDriveParseSales_('GMP_DAILY',gmp,masters);
assert.strictEqual(g.rows.length,1);
assert.strictEqual(g.rows[0][3],'ABC01');
assert.strictEqual(g.rows[0][12],-200);
assert.strictEqual(g.rows[0][13],-2);
assert.strictEqual(g.rows[0][11],666);
assert.strictEqual(g.rows[0][15],'0');
assert.strictEqual(g.totals.negative,1);

const db=[
 ['Nama_Distributor','Kode_Outlet','Nama_Outlet','Alamat','Gudang','Kecamatan','Kabupaten','Kampung','Kategori','No_Order','No_Faktur','Tgl_Faktur','Nama_Salesman','Kode_Barang','Nama_Barang','Qty','Satuan','Diskon','Jlh. Diskon','Diskon Faktur','Jumlah','Total'],
 ['MBO','BT0001','CUSTOMER C','ADDRESS','','','','','-','','INV001','25/11/2026','SALESMAN','ABC01','PRODUCT ABC',10,'Pcs',0,0,0,99999,50000]
];
const d=context.mantulDriveParseSales_('DB_DAILY',db,masters);
assert.strictEqual(d.rows.length,1);
assert.strictEqual(d.rows[0][0],2026);
assert.strictEqual(d.rows[0][1],'Nov');
assert.strictEqual(d.rows[0][2],25);
assert.strictEqual(d.rows[0][12],50000);
assert.strictEqual(d.rows[0][11],666);
assert.strictEqual(d.rows[0][15],'0');
assert.strictEqual(d.lineIdentities[0].documentNo,'INV001');
assert.strictEqual(d.lineIdentities[0].identityQuality,'DOCUMENT_COMPOSITE');

const stockEpm=[
 ['TANGGAL','ORGCODE','SUP_NAME','KODEPROD','PRODNAME','UNITBAIK_GOOD','UNITBDP'],
 [new Date(2026,10,30),'LSE','EPM SUPPLIER','ABC01','PRODUCT ABC',12,3]
];
const se=context.mantulDriveParseStock_('STOCK_EPM',[{name:'Sheet1',rows:stockEpm}]);
assert.strictEqual(se.rows.length,1);
assert.strictEqual(se.rows[0].entity,'EPM LSE');
assert.strictEqual(se.rows[0].goodStock,12);
assert.strictEqual(se.rows[0].bdp,3);
assert.strictEqual(se.rows[0].closingStock,null);

const stockGmp=[
 ['GMP COMPANY'],['Stock detail'],['Tgl/Periode: 01-11-2026 s/d 30-11-2026'],[],
 ['No. Urut','Kode Brg','Nama Brg','Sat Std','Sat Trans','Kode Jns Brg','Nama Jns Brg','Kode Grp Brg','Nama Grp Brg','Saldo Awal','PB','LPB','NRB','Total Pembelian','Apotek','Toko Obat','Toko Kelontong','Toko Kosmetik','Grosir','Market','Lain2','NRJ','Total Penjualan','BS','Koreksi Stok','TBL','KBL','MTB','Saldo Akhir'],
 ['1.','KBOABC01','PRODUCT ABC','PCS','BOX','B7','B7','O02','OTC',1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,5]
];
const sg=context.mantulDriveParseStock_('STOCK_GMP_LSE',[{name:'Sheet1',rows:stockGmp}]);
assert.strictEqual(sg.rows.length,1);
assert.strictEqual(sg.rows[0].itemCode,'ABC01');
assert.strictEqual(sg.rows[0].closingStock,5);
assert.strictEqual(sg.rows[0].uomStd,'PCS');
assert.strictEqual(sg.rows[0].uomTrans,'BOX');

const stockDb=[
 ['OTC'],['STOCK REPORT'],['11/30/2026 - 11/30/2026'],['WAREHOUSE'],
 ['Kode Barang','Nama Barang','S. Akhir'],['OTC',null,null],['LBMAV','PRODUCT OTC',1484]
];
const sd=context.mantulDriveParseStock_('STOCK_DB_MBO',[{name:'Sheet1',rows:stockDb}]);
assert.strictEqual(sd.rows.length,1);
assert.deepStrictEqual(JSON.parse(JSON.stringify(sd.rows[0].reportDate)),{year:2026,month:11,day:30});

const stockDbBac=[
 [null,null,null,null,'DISTRIBUTOR BAC'],[null,null,null,'STOCK REPORT'],
 [null,null,null,null,'30-Nov-26 - 30-Nov-26'],[null,null,null,null,null,'MAIN WAREHOUSE'],
 ['Kode Barang','Nama Barang',null,null,null,null,null,'S.Awal',null,'Masuk','Keluar','S. Akhir',null],
 ['EXTRAJOSS'],['1001','PRODUCT 1001',null,null,null,'KLG','32,440',null,null,'158','5,184',33268,null]
];
const sb=context.mantulDriveParseStock_('STOCK_DB_BAC',[{name:'Sheet1',rows:stockDbBac}]);
assert.strictEqual(sb.rows.length,1);
assert.deepStrictEqual(JSON.parse(JSON.stringify(sb.rows[0].reportDate)),{year:2026,month:11,day:30});
assert.strictEqual(sb.rows[0].closingStock,33268);

const sourceRow=epmD.rows[0].slice(),sameCoreDifferentCustomer=sourceRow.slice();
sameCoreDifferentCustomer[9]='999999';
const rec=context.mantulDriveReconcileSalesRows_([sourceRow],[sameCoreDifferentCustomer]);
assert.strictEqual(rec.exactMatches,0);
assert.strictEqual(rec.coreMatchesIgnoringCustomer,1);
assert.strictEqual(rec.customerKeyMismatchCandidates,1);
assert.strictEqual(rec.customerKeyMismatchByCode['123456|999999'].rows,1);
const dupRec=context.mantulDriveReconcileSalesRows_([sourceRow,sourceRow],[sourceRow]);
assert.strictEqual(dupRec.exactMatches,1);
assert.strictEqual(dupRec.sourceOnly,1);

const epmMonthlySO=[
 ['Day of TRX_DATE','BRANCH_CODE','SHIP_TO_ID','ITEM_CODE','GROSS_SALES_AMOUNT','SALES_QTY','TRANS_TYPE_GROUP','CUSTOMER_NAME','Kode Salur'],
 ['2-Nov-26','BAC','EPM_2540939','ABC01',100000,10,'TENDER','CUSTOMER SPECIAL','EPM_111 - Wholesale']
];
const epmSO=context.mantulDriveParseSales_('EPM_MONTHLY',epmMonthlySO,masters);
assert.strictEqual(epmSO.rows[0][14],'SO');
assert.strictEqual(epmSO.rows[0][15],'DB BAC');
assert.strictEqual(epmSO.rows[0][16],'PIC SPECIAL');

const gd=context.mantulDriveParseSales_('GMP_DAILY',gmp.concat([gmp[gmp.length-1].slice()]),masters);
assert.strictEqual(gd.rows.length,2);
assert.strictEqual(gd.exactDuplicateSourceRows,1);
assert.notStrictEqual(gd.lineIdentities[0].sourceLineKey,gd.lineIdentities[1].sourceLineKey);
assert.strictEqual(gd.lineIdentities[0].identityQuality,'DOCUMENT_COMPOSITE');

const skuMasterRows=[
 ['ITEM_CODE','PRODUCT_DESC','SUB_BRAND','BRAND','DOT','CATEGORY','PF Bulanan','PF Triwulan','UOM','HARGA','SBU'],
 ['ABC01','PRODUCT ABC','SUB','BRAND','DOT','CAT','PF 1','PF 2',10,100,'B7']
];
const mapHeader=Array(28).fill('');
[['KODE BUATAN',0],['KODE_BUATAN',6],['SUBDIST',7],['SALES_TYPE_raw',8],['SUB_DIST_raw',9],['PIC_raw',10],
 ['SUBDIST',14],['CUSTOMER_CODE_N',16],['TEAM_idx',18],['SALESMAN_idx',20],
 ['SO DISTRIBUTOR',22],['KODE CUSTOMER',23],['KODE SALUR',24],['CUSTOMER NAME',26],['SUB_DIST',27]]
 .forEach(([v,i])=>mapHeader[i]=v);
const mapRow=Array(28).fill('');
mapRow[6]='GMP LGSSOO0';mapRow[7]='GMP LSE';mapRow[8]='SOO';mapRow[9]='EPM LSE';mapRow[10]='PIC LGS';
const specialRow=Array(28).fill('');
specialRow[6]='EPM BACSODB BAC';specialRow[7]='DB BAC';specialRow[8]='SO';specialRow[9]='EPM BAC';specialRow[10]='PIC SPECIAL';
specialRow[22]='EPM BAC';specialRow[23]=2540939;specialRow[24]=111;specialRow[26]='CUSTOMER SPECIAL';specialRow[27]='DB BAC';
context.getDatabase_=()=>({getSheetByName:(name)=>({getDataRange:()=>({getValues:()=>name==='SKU'?skuMasterRows:[mapHeader,mapRow,specialRow]})})});
const built=context.mantulDriveBuildMasters_();
assert.strictEqual(built.routes['GMP LGS|SOO'].subDist,'0');
assert.strictEqual(built.routeComposite['EPM BACSODB BAC'].pic,'PIC SPECIAL');
assert.strictEqual(built.specialSubdist['EPM BAC|2540939'].subDist,'DB BAC');

const identityA=context.mantulDriveMakeLineIdentity_('EPM_MONTHLY',{
  subdist:'EPM BAC',salesType:'SOO',customerCode:'123456',itemCode:'ABC01',
  sourceEntityRef:'BAC',sourceCustomerRef:'EPM_123456',sourceItemRef:'ABC01'
},'TRX-1',12,{});
const identityB=context.mantulDriveMakeLineIdentity_('EPM_MONTHLY',{
  subdist:'DB BAC',salesType:'SO',customerCode:'ALIAS',itemCode:'ABC01',
  sourceEntityRef:'BAC',sourceCustomerRef:'EPM_123456',sourceItemRef:'ABC01'
},'TRX-1',12,{});
assert.strictEqual(identityA.sourceLineKey,identityB.sourceLineKey);

const wrongSubdist=sourceRow.slice();wrongSubdist[15]='DB BAC';
const correctSubdist=sourceRow.slice();correctSubdist[15]='DB MBO';
assert.notStrictEqual(context.mantulDriveSalesTargetKey_(wrongSubdist),context.mantulDriveSalesTargetKey_(correctSubdist));
const subdistRec=context.mantulDriveReconcileSalesRows_([wrongSubdist],[correctSubdist]);
assert.strictEqual(subdistRec.coreMatchesIgnoringCustomer,0);
assert.strictEqual(subdistRec.coreSourceOnly,1);
assert.strictEqual(subdistRec.coreRawOnly,1);

const cartonDifferent=sourceRow.slice();cartonDifferent[7]=1;
const cartonRec=context.mantulDriveReconcileSalesRows_([sourceRow],[cartonDifferent]);
assert.strictEqual(cartonRec.cartonMismatchRows,1);
assert.strictEqual(cartonRec.cartonMismatchBySku.ABC01.rows,1);
assert.strictEqual(cartonRec.cartonMismatchBySku.ABC01.examples.length,1);
assert.strictEqual(cartonRec.customerKeyMismatchExamples.length,0);

const epmUnknown=[
 ['Day of TRX_DATE','BRANCH_CODE','SHIP_TO_ID','ITEM_CODE','GROSS_SALES_AMOUNT','SALES_QTY','TRANS_TYPE_GROUP','CUSTOMER_NAME','Kode Salur'],
 ['2-Nov-26','BAC','EPM_999999','ABC01',100000,10,'TENDER','CUSTOMER UNKNOWN','EPM_111 - Wholesale']
];
const unknownResult=context.mantulDriveParseSales_('EPM_MONTHLY',epmUnknown,masters);
const unmappedIssue=unknownResult.issues.find(x=>x.code==='UNMAPPED_CUSTOMER');
assert.strictEqual(unmappedIssue.customerCode,'999999');
assert.strictEqual(unmappedIssue.customerName,'CUSTOMER UNKNOWN');


const metadataGood=context.mantulDriveAssessSourceMetadata_([
  {sourceKey:'A',fileId:'id-a',accessible:true,inExpectedFolder:true,nameMatches:true,mimeType:'application/vnd.ms-excel'},
  {sourceKey:'B',fileId:'id-b',accessible:true,inExpectedFolder:true,nameMatches:false,mimeType:'application/vnd.ms-excel'}
],'folder-test');
assert.strictEqual(metadataGood.ok,true);
assert.strictEqual(metadataGood.warnings.filter(x=>x.code==='SOURCE_NAME_MISMATCH').length,1);
const metadataDuplicate=context.mantulDriveAssessSourceMetadata_([
  {sourceKey:'A',fileId:'same-id',accessible:true,inExpectedFolder:true,nameMatches:true},
  {sourceKey:'B',fileId:'same-id',accessible:true,inExpectedFolder:true,nameMatches:true}
],'folder-test');
assert.strictEqual(metadataDuplicate.ok,false);
assert.deepStrictEqual(JSON.parse(JSON.stringify(metadataDuplicate.duplicateFileIds)),['same-id']);
const metadataOutside=context.mantulDriveAssessSourceMetadata_([
  {sourceKey:'A',fileId:'id-a',accessible:true,inExpectedFolder:false,nameMatches:true}
],'folder-test');
assert.strictEqual(metadataOutside.ok,false);


assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportAssertSourceSelection_(['DB_DAILY','EPM_MONTHLY']))),{ok:true,sourceKeys:['DB_DAILY','EPM_MONTHLY']});
assert.throws(()=>context.mantulImportAssertSourceSelection_(['EPM_DAILY','EPM_MONTHLY']),/SOURCE SELECTION BLOCKED/);
assert.throws(()=>context.mantulImportAssertSourceSelection_(['EPM_MONTHLY','EPM_DAILY','DB_DAILY']),/tidak boleh berada dalam satu batch/);
assert.strictEqual(context.mantulImportStableSignature_([1,'NOV',2,'ABC']),context.mantulImportStableSignature_([1,'NOV',2,'ABC']));
assert.notStrictEqual(context.mantulImportStableSignature_([1,'NOV',2,'ABC']),context.mantulImportStableSignature_([1,'NOV',2,'ABD']));
const cleanGate=context.mantulImportBuildGate_({ok:true,previews:[{sourceKey:'DB_DAILY',issueCounts:{},reconciliation:[{partition:'2026|NOV|DB MBO|SOO|0',metrics:{rawOnly:0,customerKeyMismatchCandidates:0,cartonMismatchRows:0}}]}],sourcePrecedenceWarnings:[]});
assert.strictEqual(cleanGate.publishGatePassed,true);
assert.strictEqual(cleanGate.blockers.length,0);
const blockedGate=context.mantulImportBuildGate_({ok:true,previews:[{sourceKey:'GMP_DAILY',issueCounts:{UNKNOWN_SKU:2},reconciliation:[{partition:'2026|NOV|GMP LGS|SOO|0',metrics:{rawOnly:12,customerKeyMismatchCandidates:0,cartonMismatchRows:0}}]}],sourcePrecedenceWarnings:[]});
assert.strictEqual(blockedGate.publishGatePassed,false);
assert.ok(blockedGate.blockers.some(x=>x.code==='SOURCE_ISSUE_UNKNOWN_SKU'));
assert.ok(blockedGate.warnings.some(x=>x.code==='SNAPSHOT_REMOVES_OLD_RAW_ROWS'));
const precedenceGate=context.mantulImportBuildGate_({ok:true,previews:[],sourcePrecedenceWarnings:['EPM MONTHLY replaces EPM DAILY']});
assert.strictEqual(precedenceGate.publishGatePassed,false);
assert.ok(precedenceGate.blockers.some(x=>x.code==='SOURCE_PRECEDENCE_REQUIRES_EXPLICIT_RESOLUTION'));

// Test summary is emitted after all assertions below.


// Partition replacement planner: replace only represented partitions, retain
// every other RAW row and preserve duplicate source rows as distinct sales lines.
const rawPlanA=[2026,'Nov',1,'ABC01','PRODUCT ABC','SUB','BRAND',0.5,'EPM BAC','123456','CUSTOMER A',111,50000,5,'SOO','EPM BAC'];
const rawPlanB=[2026,'Nov',2,'XYZ02','PRODUCT XYZ','SUBX','BRANDX',0.25,'GMP BAC','C1002','CUSTOMER B',666,25000,2,'SOO','0'];
const rawPlanOutside=[2026,'Oct',1,'ABC01','PRODUCT ABC','SUB','BRAND',0.5,'EPM BAC','123456','CUSTOMER A',111,50000,5,'SOO','EPM BAC'];
while(rawPlanA.length<25)rawPlanA.push('');
while(rawPlanB.length<25)rawPlanB.push('');
while(rawPlanOutside.length<25)rawPlanOutside.push('');
const replacementA=rawPlanA.slice();replacementA[12]=75000;
const plan=context.mantulImportBuildPartitionReplacementPlan_([rawPlanA,rawPlanB,rawPlanOutside],[replacementA,replacementA]);
assert.strictEqual(plan.ok,true);
assert.strictEqual(plan.partitionCount,1);
assert.strictEqual(plan.stagedRows,2);
assert.strictEqual(plan.rawRowsRemoved,1);
assert.strictEqual(plan.rawRowsPreserved,2);
assert.strictEqual(plan.plannedRawRows,4);
assert.deepStrictEqual(JSON.parse(JSON.stringify(plan.rows[0])),rawPlanB);
assert.deepStrictEqual(JSON.parse(JSON.stringify(plan.rows[1])),rawPlanOutside);
assert.strictEqual(plan.rows[2][12],75000);
assert.strictEqual(plan.rows[3][12],75000);
assert.throws(()=>context.mantulImportBuildPartitionReplacementPlan_([rawPlanA],[[2026,'Nov']]),/STAGED_ROW_WIDTH_INVALID/);
assert.throws(()=>context.mantulImportBuildPartitionReplacementPlan_([rawPlanA],[]),/EMPTY_STAGED_SALES_SNAPSHOT/);



const p1Base=[2026,'Nov','EPM BAC','SUB','BRAND','CAT','B7','PIC','PF M','PF Q',0,'SOO',123456,654321];
const p1RawA=Array(25).fill(''),p1RawB=Array(25).fill('');
[p1RawA,p1RawB].forEach(r=>{r[0]=2026;r[1]='Nov';r[8]='EPM BAC';r[5]='SUB';r[6]='BRAND';r[19]='CAT';r[21]='B7';r[16]='PIC';r[22]='PF M';r[23]='PF Q';r[14]='SOO';});
p1RawA[12]=100;p1RawB[12]=250;p1RawB[2]=3;p1RawB[3]='XYZ02';
const p1Built=context.mantulImportBuildP1MonthRows_([p1RawA,p1RawB],[p1Base],2026,'Nov');
assert.strictEqual(p1Built.length,1);
assert.strictEqual(p1Built[0][1],'Nov');
assert.strictEqual(p1Built[0][10],350);
assert.strictEqual(p1Built[0][12],123456);
assert.strictEqual(p1Built[0][13],654321);
p1RawB[2]=30;
const periodOct=p1RawA.slice();periodOct[1]='Oct';
const periodSummary=context.mantulImportSummarizePeriodRows_([p1RawA,periodOct,p1RawB],2026,'NOV');
assert.strictEqual(periodSummary.rows,2);
assert.strictEqual(periodSummary.value,350);
assert.strictEqual(periodSummary.latestDay,30);
assert.strictEqual(periodSummary.entities['EPM BAC'],2);
const p1New=p1RawA.slice();p1New[8]='GMP BAC';p1New[12]=75;
const p1WithNew=context.mantulImportBuildP1MonthRows_([p1RawA,p1New],[p1Base],2026,'Nov');
assert.strictEqual(p1WithNew.length,2);
assert.strictEqual(p1WithNew.filter(r=>r[2]==='GMP BAC')[0][12],'');
assert.throws(()=>context.mantulImportBuildP1MonthRows_([p1RawA.slice(0,20)],[],2026,'Nov'),/P1_RAW_ROW_WIDTH_INVALID/);
assert.throws(()=>context.mantulImportBuildP1MonthRows_([p1RawA],[],2026,'Oct'),/P1_RAW_PERIOD_MISMATCH/);
const snapshotGate=context.mantulImportBuildGate_({ok:true,previews:[
 {sourceKey:'EPM_MONTHLY',kind:'sales',issueCounts:{UNMAPPED_CUSTOMER:16},reconciliation:[{partition:'2026|NOV|EPM BAC|SOO|EPM BAC',metrics:{rawOnly:48,customerKeyMismatchCandidates:226,cartonMismatchRows:292}}]},
 {sourceKey:'STOCK_GMP_LSE',kind:'stock',issueCounts:{UNKNOWN_STOCK_SKU:87},reconciliation:[]}
],sourcePrecedenceWarnings:[]});
assert.strictEqual(snapshotGate.publishGatePassed,true);
assert.strictEqual(snapshotGate.blockers.length,0);
assert.ok(snapshotGate.warnings.some(x=>x.code==='SNAPSHOT_REMOVES_OLD_RAW_ROWS'));
assert.ok(snapshotGate.warnings.some(x=>x.code==='SOURCE_CUSTOMER_CODE_REPLACES_OLD_CODE'));
assert.ok(snapshotGate.warnings.some(x=>x.code==='CARTON_RECALCULATED_FROM_CURRENT_SKU_UOM'));
assert.ok(snapshotGate.warnings.some(x=>x.code==='SOURCE_REVIEW_UNMAPPED_CUSTOMER'));
assert.ok(snapshotGate.warnings.some(x=>x.code==='SOURCE_REVIEW_UNKNOWN_STOCK_SKU'));
const hardGate=context.mantulImportBuildGate_({ok:true,previews:[
 {sourceKey:'EPM_MONTHLY',kind:'sales',issueCounts:{UNKNOWN_SKU:1},reconciliation:[]}
],sourcePrecedenceWarnings:[]});
assert.strictEqual(hardGate.publishGatePassed,false);
assert.ok(hardGate.blockers.some(x=>x.code==='SOURCE_ISSUE_UNKNOWN_SKU'));



const monthPlan=context.mantulImportBuildMonthReplacementPlan_(
  [rawPlanA,rawPlanB,rawPlanOutside],[replacementA],2026,'Nov');
assert.strictEqual(monthPlan.mode,'FULL_MONTH_SNAPSHOT_REPLACEMENT');
assert.strictEqual(monthPlan.rawRowsRemoved,2);
assert.strictEqual(monthPlan.rawRowsPreserved,1);
assert.strictEqual(monthPlan.stagedRows,1);
assert.strictEqual(monthPlan.plannedRawRows,2);
assert.deepStrictEqual(JSON.parse(JSON.stringify(monthPlan.rows[0])),rawPlanOutside);
assert.strictEqual(monthPlan.rows[1][12],75000);
assert.throws(()=>context.mantulImportBuildMonthReplacementPlan_([rawPlanA],[rawPlanOutside],2026,'Nov'),/STAGED_ROW_PERIOD_MISMATCH/);
const dbZeroSubdist=rawPlanB.slice();dbZeroSubdist[15]=0;
const dbZeroMonthPlan=context.mantulImportBuildMonthReplacementPlan_([], [dbZeroSubdist], 2026, 'Nov');
assert.strictEqual(dbZeroMonthPlan.stagedRows,1);
assert.strictEqual(dbZeroMonthPlan.partitionCount,1);
assert.strictEqual(context.mantulDriveSalesTargetKey_(dbZeroSubdist),'2026|NOV|GMP BAC|SOO|0');
const dbZeroPartitionPlan=context.mantulImportBuildPartitionReplacementPlan_([], [dbZeroSubdist]);
assert.strictEqual(dbZeroPartitionPlan.stagedRows,1);

const octoberStaged=p1RawA.slice();octoberStaged[0]=2026;octoberStaged[1]='Oct';octoberStaged[2]=31;
const targetSelection=context.mantulImportSelectTargetMonthRows_([p1RawA,octoberStaged,p1RawB],2026,'Nov');
assert.strictEqual(targetSelection.rows.length,2);
assert.strictEqual(targetSelection.excludedRows,1);
assert.strictEqual(targetSelection.periodCounts['2026|NOV'],2);
assert.strictEqual(targetSelection.periodCounts['2026|OCT'],1);
const invalidPeriodStaged=octoberStaged.slice();invalidPeriodStaged[1]='???';
assert.throws(()=>context.mantulImportSelectTargetMonthRows_([invalidPeriodStaged],2026,'Nov'),/STAGED_ROW_PERIOD_INVALID/);


const stockOptionalGate=context.mantulImportBuildGate_({ok:true,previews:[
 {sourceKey:'STOCK_DB_BAC',kind:'stock',accessible:false,parseOk:false,error:'stock unavailable'},
 {sourceKey:'DB_DAILY',kind:'sales',issueCounts:{},reconciliation:[]}
],sourcePrecedenceWarnings:[]});
assert.strictEqual(stockOptionalGate.publishGatePassed,true);
assert.ok(stockOptionalGate.warnings.some(x=>x.code==='STOCK_SOURCE_SKIPPED'));
const salesUnavailableGate=context.mantulImportBuildGate_({ok:false,previews:[
 {sourceKey:'DB_DAILY',kind:'sales',accessible:false,parseOk:false,error:'sales unavailable'}
],sourcePrecedenceWarnings:[]});
assert.strictEqual(salesUnavailableGate.publishGatePassed,false);
assert.ok(salesUnavailableGate.blockers.some(x=>x.code==='SOURCE_NOT_READABLE'));

// Default source set avoids the EPM Daily + Monthly overlap trap.
assert.strictEqual(context.mantulImportSourceRevisionMatches_(
 {md5Checksum:'same-content',modifiedTime:'old-time'},
 {md5Checksum:'same-content',modifiedTime:'new-time'}),true);
assert.strictEqual(context.mantulImportSourceRevisionMatches_(
 {md5Checksum:'old-content',modifiedTime:'same-time'},
 {md5Checksum:'new-content',modifiedTime:'same-time'}),false);
assert.strictEqual(context.mantulImportSourceRevisionMatches_(
 {md5Checksum:'',modifiedTime:'native-time'},
 {md5Checksum:'',modifiedTime:'native-time'}),true);
assert.strictEqual(context.mantulImportSourceRevisionMatches_(
 {md5Checksum:'',modifiedTime:'old-native-time'},
 {md5Checksum:'',modifiedTime:'new-native-time'}),false);
assert.strictEqual(context.mantulImportSourceRevisionMatches_(
 {md5Checksum:'known-md5',modifiedTime:'time'},
 {md5Checksum:'',modifiedTime:'time'}),false);

const defaultSources=context.mantulImportDefaultSourceKeys_();
assert.deepStrictEqual(JSON.parse(JSON.stringify(defaultSources)),['EPM_MONTHLY','DB_DAILY','GMP_DAILY']);
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportSourceKeysForPeriod_(2026,'NOV'))),
  ['EPM_MONTHLY','DB_DAILY','GMP_DAILY']);
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportSourceKeysForPeriod_(2026,'DEC'))),
  ['EPM_DAILY','DB_DAILY','GMP_DAILY']);
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportSourceKeysForPeriod_(2027,'JAN','MONTHLY'))),
  ['EPM_MONTHLY','DB_DAILY','GMP_DAILY']);
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportSourceKeysForPeriod_(2027,'JAN','DAILY'))),
  ['EPM_DAILY','DB_DAILY','GMP_DAILY']);
assert.throws(()=>context.mantulImportSourceKeysForPeriod_(2026,'OCT','WEEKLY'),/IMPORT_MODE_INVALID/);
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportTargetPeriodForSources_(
  ['EPM_MONTHLY','DB_DAILY','GMP_DAILY'],2027,'JAN'))),{year:2027,month:'JAN'});
assert.throws(()=>context.mantulImportTargetPeriodForSources_(
  ['EPM_DAILY','EPM_MONTHLY','DB_DAILY','GMP_DAILY'],2027,'JAN'),/SOURCE_PERIOD_POLICY_MISMATCH/);
const reconciliation=context.mantulImportBuildLineReconciliation_([
 {stableKey:'A',signature:'same'},{stableKey:'B',signature:'new'},{stableKey:'C',signature:'x'},{stableKey:'',signature:'f'}
],[
 {stableKey:'A',signature:'same'},{stableKey:'B',signature:'old'},{stableKey:'D',signature:'gone'}
],true);
assert.strictEqual(reconciliation.newRows,1);
assert.strictEqual(reconciliation.changedRows,1);
assert.strictEqual(reconciliation.unchangedRows,1);
assert.strictEqual(reconciliation.missingRows,null);
assert.strictEqual(reconciliation.unreliableIdentityRows,1);
assert.strictEqual(reconciliation.baselineComparable,false);
const fullyComparable=context.mantulImportBuildLineReconciliation_([
 {stableKey:'A',signature:'same'},{stableKey:'B',signature:'new'},{stableKey:'C',signature:'x'}
],[
 {stableKey:'A',signature:'same'},{stableKey:'B',signature:'old'},{stableKey:'D',signature:'gone'}
],true);
assert.strictEqual(fullyComparable.missingRows,1);
assert.strictEqual(fullyComparable.baselineComparable,true);
const noBaseline=context.mantulImportBuildLineReconciliation_([{stableKey:'A',signature:'x'}],[],false);
assert.strictEqual(noBaseline.newRows,null);
assert.strictEqual(noBaseline.missingRows,null);
assert.ok(!defaultSources.some(k=>context.MANTUL_DRIVE_SOURCE_REGISTRY_[k].kind==='stock'));
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportTargetPeriodForSources_(
  ['EPM_MONTHLY','DB_DAILY','GMP_DAILY']))),{year:2026,month:'NOV'});
assert.deepStrictEqual(JSON.parse(JSON.stringify(context.mantulImportTargetPeriodForSources_(
  ['EPM_DAILY','DB_DAILY','GMP_DAILY']))),{year:2026,month:'DEC'});
assert.strictEqual(context.mantulImportTargetPeriodForSources_(['DB_DAILY','GMP_DAILY']),null);


p1RawB[2]=30;
context.P1_FACT_HEADERS_=Array(14).fill('P1');
context.MONTHLY_RAW_HEADERS_=Array(25).fill('RAW');
context.analyticsAssertHeaders_=()=>{};
context.monthlyImportAssertHeaders_=()=>{};
context.monthlyImportReadPeriodRows_=()=>({rows:[p1Base]});
context.getDatabase_=()=>({getSheetByName:(name)=>name==='P1_FACT'?{}:(name==='RAW_DATA_SALES'?{}:null)});
const sourceMeta={
 'file-epm':{md5Checksum:'md5-epm',modifiedTime:'mtime-epm-after-metadata-change'},
 'file-db':{md5Checksum:'md5-db',modifiedTime:'mtime-db'},
 'file-gmp':{md5Checksum:'md5-gmp',modifiedTime:'mtime-gmp'}
};
context.Drive={Files:{get:(id)=>sourceMeta[id]}};
const fakeBatch={batchId:'MNT-FAKE-PUBLISH',status:'APPROVED',blockers:[],
 targetPeriod:{year:2026,month:'NOV'},
 sourceKeys:['EPM_MONTHLY','DB_DAILY','GMP_DAILY','STOCK_EPM'],stagedSalesRows:4,stagedStockRows:0,
 sourceSummary:[
  {sourceKey:'EPM_MONTHLY',kind:'sales',targetPeriodRows:1,fileId:'file-epm',md5Checksum:'md5-epm',modifiedTime:'mtime-epm'},
  {sourceKey:'DB_DAILY',kind:'sales',targetPeriodRows:1,fileId:'file-db',md5Checksum:'md5-db',modifiedTime:'mtime-db'},
  {sourceKey:'GMP_DAILY',kind:'sales',targetPeriodRows:1,fileId:'file-gmp',md5Checksum:'md5-gmp',modifiedTime:'mtime-gmp'},
  {sourceKey:'STOCK_EPM',kind:'stock',fileId:'file-stock',md5Checksum:'stock-changed',modifiedTime:'stock-changed',skipped:false}
 ],warnings:[{code:'SNAPSHOT_REMOVES_OLD_RAW_ROWS',count:1}]};
const savedInspectBatch=context.inspectMantulDriveImportBatch;
const savedTransitionBatchStatus=context.mantulImportTransitionBatchStatus_;
const savedSetBatchStatus=context.mantulImportSetBatchStatus_;
context.inspectMantulDriveImportBatch=()=>fakeBatch;
const p1RawC=p1RawA.slice();p1RawC[2]=15;p1RawC[12]=100;
context.mantulImportReadBatchSalesRows_=()=>[p1RawA,octoberStaged,p1RawB,p1RawC];
const publisherCalls={transitions:[],statuses:[],begin:null,chunks:[],finished:null};
context.mantulImportTransitionBatchStatus_=(id,from,to)=>{publisherCalls.transitions.push([from,to]);};
context.mantulImportSetBatchStatus_=(id,status)=>{publisherCalls.statuses.push(status);};
context.beginMonthlyDataImport=(meta)=>{publisherCalls.begin=meta;return {token:'fake-token'};};
context.appendMonthlyDataImportChunk=(payload)=>{publisherCalls.chunks.push(payload);return {ok:true};};
context.finishMonthlyDataImport=(payload)=>{publisherCalls.finished=payload;return {ok:true,committed:true};};
context.refreshMantulDashboard=()=>({ok:true,status:'COMPLETE'});
const publishedFake=context.publishMantulDriveImportBatch('MNT-FAKE-PUBLISH');
assert.strictEqual(publishedFake.ok,true);
assert.strictEqual(publishedFake.status,'PUBLISHED');
assert.strictEqual(publishedFake.latestTransactionDay,30);
assert.strictEqual(publishedFake.rawRows,3);
assert.strictEqual(publishedFake.excludedOutOfPeriodRows,1);
assert.strictEqual(publishedFake.excludedPeriodCounts['2026|OCT'],1);
assert.strictEqual(publishedFake.p1Rows,1);
assert.strictEqual(publishedFake.p1TargetsPreserved,1);
assert.strictEqual(publishedFake.p1NewAggregateKeys,0);
assert.strictEqual(publishedFake.warnings.length,2);
assert.ok(publishedFake.warnings.some(x=>x.code==='OUT_OF_TARGET_PERIOD_ROWS_EXCLUDED'));
assert.strictEqual(publisherCalls.begin.year,2026);
assert.strictEqual(publisherCalls.begin.month,'NOV');
assert.strictEqual(publisherCalls.begin.rawTotal,3);
assert.strictEqual(publisherCalls.begin.p1Total,1);
assert.strictEqual(publisherCalls.chunks.length,1);
assert.strictEqual(publisherCalls.chunks[0].rawChunk.length,3);
assert.strictEqual(publisherCalls.chunks[0].p1Chunk[0][10],450);
assert.strictEqual(publisherCalls.chunks[0].p1Chunk[0][12],123456);
assert.strictEqual(publisherCalls.chunks[0].p1Chunk[0][13],654321);
assert.deepStrictEqual(JSON.parse(JSON.stringify(publisherCalls.finished)),{token:'fake-token'});
assert.deepStrictEqual(JSON.parse(JSON.stringify(publisherCalls.transitions)),[['APPROVED','PUBLISHING']]);
assert.ok(publisherCalls.statuses.includes('PUBLISHED'));
const transitionCountAfterPublish=publisherCalls.transitions.length;
context.inspectMantulDriveImportBatch=()=>Object.assign({},fakeBatch,{sourceSummary:fakeBatch.sourceSummary.map(s=>
  s.sourceKey==='EPM_MONTHLY'?Object.assign({},s,{targetPeriodRows:0}):s)});
assert.throws(()=>context.publishMantulDriveImportBatch('MNT-FAKE-PUBLISH'),/tidak memiliki baris pada target period 2026-NOV/);
assert.strictEqual(publisherCalls.transitions.length,transitionCountAfterPublish);
context.inspectMantulDriveImportBatch=()=>fakeBatch;
sourceMeta['file-epm']={md5Checksum:'changed-content',modifiedTime:'mtime-epm-after-content-change'};
assert.throws(()=>context.publishMantulDriveImportBatch('MNT-FAKE-PUBLISH'),/file sumber berubah setelah staging/);
assert.strictEqual(publisherCalls.transitions.length,transitionCountAfterPublish);
context.inspectMantulDriveImportBatch=savedInspectBatch;
context.mantulImportTransitionBatchStatus_=savedTransitionBatchStatus;
context.mantulImportSetBatchStatus_=savedSetBatchStatus;



const previewTestParsed={rows:[p1RawA],lineIdentities:[{sourceLineKey:'DB|LINE-1',identityQuality:'DOCUMENT_COMPOSITE',sourceRowNumber:2}],
 totals:{rows:1,value:100,qty:1,negative:0},issues:[],assumptions:[],
 duplicateBreakdown:{rawExtraTotal:0,rawExtraTender:0,rawExtraNonTender:0,stagedExtra:0,normalizationCollisions:0,invariantOk:true,deletedRows:0}};
context.mantulDriveBuildMasters_=()=>({});
context.mantulDriveSourceFileId_=(key)=>{if(key==='STOCK_DB_BAC')throw new Error('missing stock property');return 'file-db';};
context.mantulDriveReadMatrix_=()=>({meta:{name:'DB source',modifiedTime:'db-time',md5Checksum:'db-md5'},sheets:[{name:'DB',rows:[]}]});
context.mantulDriveParseSales_=()=>previewTestParsed;
context.mantulDriveReadRawTargets_=()=>({});
const internalPreview=context.previewMantulDriveSourceImport(['DB_DAILY','STOCK_DB_BAC'],true);
assert.strictEqual(internalPreview.ok,true);
assert.strictEqual(internalPreview.partial,true);
assert.strictEqual(internalPreview.sourceErrors.length,1);
assert.strictEqual(internalPreview.previews[0]._parsedRows.length,1);
assert.strictEqual(internalPreview.previews[0]._lineIdentities.length,1);
assert.strictEqual(internalPreview.previews[0].duplicateBreakdown.invariantOk,true);
assert.strictEqual(internalPreview.previews[1].kind,'stock');
assert.strictEqual(internalPreview.previews[1].accessible,false);
const externalPreview=context.previewMantulDriveSourceImport(['DB_DAILY']);
assert.strictEqual(externalPreview.ok,true);
assert.strictEqual(externalPreview.previews[0]._parsedRows,undefined);

const driveStore={};
function fakeDriveFile(name,body){
 return {getName:()=>name,getId:()=>name,getBlob:()=>({getDataAsString:()=>body}),
  setContent(v){body=v;},setTrashed(){delete driveStore[name];}};
}
context.DriveApp={getFolderById(id){
 assert.strictEqual(id,'folder-test');
 return {getFilesByName(name){
  const snapshot=driveStore[name]?[driveStore[name]]:[];
  let idx=0;
  return {hasNext(){return idx<snapshot.length;},next(){return snapshot[idx++];}};
 },createFile(name,body,mime){
  assert.strictEqual(mime,'text/plain');driveStore[name]=fakeDriveFile(name,body);return driveStore[name];
 },getFiles(){
  const names=Object.keys(driveStore);let i=0;return {hasNext(){return i<names.length;},next(){return driveStore[names[i++]];}};
 }};
}};
context.MimeType={PLAIN_TEXT:'text/plain'};
context.LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})};
context.getDatabase_=()=>({});
let fakeUuid=0;
context.Utilities={getUuid:()=>('fake-stage-id-'+(++fakeUuid))};
context.previewMantulDriveSourceImport=(keys,includeRows)=>{
 assert.deepStrictEqual(JSON.parse(JSON.stringify(keys)),['DB_DAILY']);
 assert.strictEqual(includeRows,true);
 return {ok:true,previews:[{sourceKey:'DB_DAILY',kind:'sales',fileId:'file-db',md5Checksum:'db-md5',
  modifiedTime:'db-time',issueCounts:{},assumptions:[],_parsedRows:[p1RawA],
  _lineIdentities:[{sourceLineKey:'DB|LINE-1',identityQuality:'DOCUMENT_COMPOSITE',sourceRowNumber:2}],
  reconciliation:[]}],sourcePrecedenceWarnings:[]};
};
context.mantulDriveSourceFileId_=()=> 'file-db';
context.Drive={Files:{get:()=>({md5Checksum:'db-md5',modifiedTime:'db-time'})}};
const previewBeforeFailure=context.previewMantulDriveSourceImport;
context.previewMantulDriveSourceImport=()=>({ok:false,sourceErrors:[{sourceKey:'EPM_MONTHLY',error:'Header wajib tidak ditemukan: ITEM_CODE'}]});
assert.throws(()=>context.stageMantulDriveSourceImport(['EPM_MONTHLY']),/EPM_MONTHLY.*ITEM_CODE/);
context.previewMantulDriveSourceImport=previewBeforeFailure;
const stagedFake=context.stageMantulDriveSourceImport(['DB_DAILY']);
assert.strictEqual(stagedFake.ok,true);
assert.strictEqual(stagedFake.status,'STAGED_AWAITING_OWNER_APPROVAL');
assert.strictEqual(stagedFake.stagedSalesRows,1);
assert.strictEqual(stagedFake.storage,'GOOGLE_DRIVE_JSON_SHARDS');
assert.strictEqual(stagedFake.controlSheetsWritten.length,0);
const batch=context.inspectMantulDriveImportBatch(stagedFake.batchId);
assert.strictEqual(batch.status,'STAGED_AWAITING_OWNER_APPROVAL');
assert.strictEqual(batch.sourceSummary[0].fileId,'file-db');
const approved=context.approveMantulDriveImportBatch(stagedFake.batchId,'unit test approval');
assert.strictEqual(approved.status,'APPROVED');
assert.strictEqual(context.inspectMantulDriveImportBatch(stagedFake.batchId).status,'APPROVED');
assert.ok(Object.keys(driveStore).some(n=>n.indexOf('MANTUL_DRIVE_IMPORT_V2_ROWS_')===0));
assert.ok(Object.keys(driveStore).some(n=>n.indexOf('MANTUL_DRIVE_IMPORT_V2_BATCH_')===0));

const savedCoveragePreview=context.previewMantulDriveSourceImport;
context.previewMantulDriveSourceImport=()=>({ok:true,previews:[{sourceKey:'EPM_MONTHLY',kind:'sales',
 fileId:'file-db',md5Checksum:'db-md5',modifiedTime:'db-time',issueCounts:{},assumptions:[],
 _parsedRows:[octoberStaged],_lineIdentities:[{sourceLineKey:'EPM|OCT-ONLY',identityQuality:'DOCUMENT_COMPOSITE',sourceRowNumber:2}],
 reconciliation:[]}],sourcePrecedenceWarnings:[]});
const octoberOnlyStage=context.stageMantulDriveSourceImport(['EPM_MONTHLY']);
assert.strictEqual(octoberOnlyStage.status,'STAGED_BLOCKED');
assert.strictEqual(octoberOnlyStage.sourceSummaries[0].targetPeriodRows,0);
assert.ok(octoberOnlyStage.gate.blockers.some(x=>x.code==='SOURCE_MISSING_TARGET_PERIOD_ROWS'&&x.sourceKey==='EPM_MONTHLY'));
context.previewMantulDriveSourceImport=savedCoveragePreview;

assert.strictEqual(typeof context.publishExistingNovember2026Batch,'undefined'); // legacy batch publisher must remain absent

assert.ok(source.includes('function publishMantulLatestStockSnapshot()'));
assert.ok(source.includes("MANTUL_STOCK_ACTIVE_SNAPSHOT"));
assert.ok(source.includes("STOCK_SNAPSHOT_READBACK_MISMATCH"));
assert.ok(!source.includes('rowsIndex_'),'Stock snapshot publisher must not reference an undefined rowsIndex_ variable.');
assert.ok(source.includes('sourceRowIndex:rowIndex+1'),'Stock source row index must be local to each parsed source.');
assert.ok(source.includes("value===null||value===undefined||value===''"),'Stock snapshot signature must normalize spreadsheet blank-cell representations.');
assert.ok(source.includes("value instanceof Date"),'Stock snapshot signature must canonicalize Date read-back values.');
const stockKeys=Object.keys(context.MANTUL_DRIVE_SOURCE_REGISTRY_).filter(k=>context.MANTUL_DRIVE_SOURCE_REGISTRY_[k].kind==='stock').sort();
const completeStock=stockKeys.map(k=>({sourceKey:k,revisionStable:true,rows:[{
 entity:context.MANTUL_DRIVE_SOURCE_REGISTRY_[k].entity||k,itemCode:'ABC01',itemName:'PRODUCT ABC',
 goodStock:1,bdp:0,closingStock:1,skuMapped:true,uomStd:'BOX',uomTrans:'BOX'
}]}));
const stockValidation=context.mantulStockSnapshotValidate_(completeStock);
assert.strictEqual(stockValidation.ok,true);
assert.strictEqual(stockValidation.sourceCount,6);
assert.strictEqual(stockValidation.rowCount,6);
const incompleteStock=context.mantulStockSnapshotValidate_(completeStock.slice(1));
assert.strictEqual(incompleteStock.ok,false);
assert.ok(incompleteStock.blockers.some(x=>x.code==='STOCK_SOURCE_SET_INCOMPLETE'));
const unstableStock=completeStock.map((s,i)=>Object.assign({},s,{revisionStable:i!==0}));
assert.strictEqual(context.mantulStockSnapshotValidate_(unstableStock).ok,false);
const missingUomStock=completeStock.map((s,i)=>i===0?Object.assign({},s,{rows:[Object.assign({},s.rows[0],{uomStd:'',uomTrans:''})]}):s);
assert.strictEqual(context.mantulStockSnapshotValidate_(missingUomStock).ok,true);
assert.strictEqual(context.mantulStockSnapshotValidate_(missingUomStock).missingUomRows,1);
const duplicateStock=completeStock.map((s,i)=>i===0?Object.assign({},s,{rows:[s.rows[0],s.rows[0]]}):s);
assert.strictEqual(context.mantulStockSnapshotValidate_(duplicateStock).ok,false);
assert.ok(context.mantulStockSnapshotValidate_(duplicateStock).blockers.some(x=>x.code==='STOCK_DUPLICATE_ENTITY_SKU'));
const unknownStock=completeStock.map((s,i)=>i===0?Object.assign({},s,{rows:[Object.assign({},s.rows[0],{skuMapped:false})]}):s);
assert.strictEqual(context.mantulStockSnapshotValidate_(unknownStock).ok,true);
assert.strictEqual(context.mantulStockSnapshotValidate_(unknownStock).unknownSkuRows,1);

console.log(JSON.stringify({ok:true,tests:assertionCount,failures:[],registeredSources:registryKeys.length,defaultSources:defaultSources}));

assert.ok(source.includes("firstMismatch=mismatch")||source.includes("firstMismatch:mismatch"),'Stock snapshot read-back mismatch must identify the first differing cell.');
assert.ok(source.includes("expectedSignature:expectedSig")&&source.includes("actualSignature:actualSig"),'Stock snapshot read-back mismatch must report both signatures.');

assert.ok(source.includes("setNumberFormat('@')")&&source.includes("'ITEM_CODE'"),'Stock snapshot publisher must format item identifiers as text before writing.');

assert.ok(!source.includes("'UOM_STD','UOM_TRANS','SKU_MAPPED'"),'Stock SKU_MAPPED must remain boolean, not be formatted as text.');
