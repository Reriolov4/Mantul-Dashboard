function doGet(e) {
  if (e && e.parameter && String(e.parameter.api || '') === 'summary') {
    return mantulReadOnlyApiResponse_(e);
  }
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('Sales Performance Dashboard 2026')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}


// ============================================================
// ANALYTICS ROUTING + SAFE REFRESH — fungsi inti dipertahankan di Code.gs
// ============================================================
const ANALYTICS_BUILD_PREFIX_ = 'MANTUL_ANALYTICS_BUILD_';
const P1_FACT_HEADERS_ = ['YEAR','MONTH','SUBDIST','SUBBRAND','BRAND','CATEGORY','SBU','PIC','PF_MONTHLY','PF_QUARTERLY','VAL','SALES_TYPE','TARGET','BE'];

function analyticsAssertHeaders_(sheet, expected) {
  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < expected.length) {
    throw new Error('Sheet ' + (sheet ? sheet.getName() : '(tidak ada)') + ' tidak memiliki header yang diperlukan.');
  }
  const normalize = value => String(value == null ? '' : value).trim().toUpperCase().replace(/[ _-]+/g, ' ');
  const actual = sheet.getRange(1, 1, 1, expected.length).getDisplayValues()[0].map(normalize);
  const wanted = expected.map(normalize);
  if (!actual.every((value, index) => value === wanted[index])) {
    throw new Error('Header ' + sheet.getName() + ' tidak sesuai. Diharapkan: ' + expected.join(' | ') + '. Terbaca: ' + actual.join(' | '));
  }
}

function analyticsGetReadySheet_(analyticsSheetName, sourceSheetName, phase) {
  const props = PropertiesService.getScriptProperties();
  const prefix = ANALYTICS_BUILD_PREFIX_;
  if (props.getProperty(prefix + 'STATUS') !== 'COMPLETE') return null;
  const ss = getDatabase_();
  if (ss.getId() !== String(props.getProperty(prefix + 'SOURCE_ID') || '')) return null;
  if (analyticsSheetName !== sourceSheetName) return null;
  const sheet = ss.getSheetByName(analyticsSheetName);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const expected = Number(props.getProperty(prefix + phase + '_WRITTEN') || 0);
  return sheet.getLastRow() - 1 === expected ? sheet : null;
}

function mantulRawLastDataRow_(sheet, trace) {
  if (!sheet) return 1;

  // YEAR (column A) defines the transaction boundary. Do not delegate to
  // monthlyImportLastDataRow_ or getNextDataCell(): both can report row 1
  // when the YEAR column is one continuous data block.
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 1;

  const readStarted = Date.now();
  const years = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  if (trace) {
    trace.yearColumnReadMs = Date.now() - readStarted;
    trace.yearCellsRead = years.length;
  }
  const scanStarted = Date.now();
  for (let i = years.length - 1; i >= 0; i--) {
    const value = years[i][0];
    if (value !== null && String(value).trim() !== '') {
      if (trace) trace.reverseScanMs = Date.now() - scanStarted;
      return i + 2;
    }
  }
  if (trace) trace.reverseScanMs = Date.now() - scanStarted;
  return 1;
}

function mantulV2ValidateLiveDatabase_() {
  const ss = getDatabase_();
  const p1 = ss.getSheetByName('P1_FACT');
  const raw = ss.getSheetByName(RAW_DATA_SHEET_NAME);
  if (!p1 || p1.getLastRow() < 2) throw new Error('P1_FACT belum tersedia atau belum berisi data.');
  const rawLastRow = raw ? mantulRawLastDataRow_(raw) : 1;
  if (!raw || rawLastRow < 2) throw new Error('RAW_DATA_SALES belum tersedia atau belum berisi data.');
  analyticsAssertHeaders_(p1, P1_FACT_HEADERS_);
  validateRawDatabaseHeaders_(raw.getRange(1, 1, 1, RAW_SALES_COLUMN_COUNT).getDisplayValues()[0]);
  return {ok:true, version:'RAW_DIRECT', spreadsheetId:ss.getId(), sheets:{
    P1_FACT:{rows:p1.getLastRow()-1,columns:p1.getLastColumn()},
    RAW_DATA_SALES:{rows:rawLastRow-1,columns:raw.getLastColumn()}
  }};
}

function refreshMantulDashboard() {
  return mantulGateRunWithLease_('REFRESH_DASHBOARD',function(lease){
    return refreshMantulDashboardCore_(lease);
  });
}

function refreshMantulDashboardCore_(admittedLease) {
  const props=PropertiesService.getScriptProperties();
  const oldSales=props.getProperty('SALES_LAST_UPDATED')||'';
  const oldP2=props.getProperty('PAGE2_RAW_UPDATED')||'';
  const started=Date.now();
  try {
    const validation=mantulV2ValidateLiveDatabase_();
    // First-time or explicitly interrupted bootstrap remains on the established
    // resumable bootstrap path. Existing complete derived sheets use rolling RAW.
    if(mantulBootstrapLoad_()||!mantulHasMonthlyRefreshBase_()){
      mantulStartOrResumeBootstrap_(false,admittedLease);
      return Object.assign({validation:validation},mantulRefreshContinueBootstrap_());
    }
    const rolling=mantulRollingRefreshCore_(admittedLease);
    const stamp=Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'dd MMM yyyy HH:mm');
    props.setProperties({SALES_LAST_UPDATED:stamp,PAGE2_RAW_UPDATED:stamp});
    props.deleteProperty('MANTUL_V2_DATA_STALE');
    const result=Object.assign({validation:validation,updatedAt:stamp,elapsedMs:Date.now()-started},rolling);
    Logger.log('MANTUL ROLLING REFRESH COMPLETE: '+JSON.stringify(result));
    return result;
  } catch(err) {
    if(oldSales)props.setProperty('SALES_LAST_UPDATED',oldSales);else props.deleteProperty('SALES_LAST_UPDATED');
    if(oldP2)props.setProperty('PAGE2_RAW_UPDATED',oldP2);else props.deleteProperty('PAGE2_RAW_UPDATED');
    Logger.log('MANTUL ROLLING REFRESH FAILED: '+(err&&err.stack||err));
    throw err;
  }
}

function mantulHasMonthlyRefreshBase_(){
 const ss=getDatabase_(),p=PropertiesService.getScriptProperties();
 const ix=ss.getSheetByName(MANTUL_READ_INDEX_SHEET_),p2=ss.getSheetByName(PAGE2_FACT_SHEET_),p34=ss.getSheetByName(PAGE34_FACT_SHEET_);
 if(!ix||!p2||!p34||ix.getLastRow()<2||ix.getLastColumn()!==RAW_SALES_COLUMN_COUNT)return false;
 const sourceRows=ix.getLastRow()-1;
 if(p.getProperty('MANTUL_READ_INDEX_STATUS')!=='COMPLETE'||p.getProperty('MANTUL_READ_INDEX_SOURCE_ID')!==ss.getId()||
    Number(p.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW'))!==ix.getLastRow())return false;
 const h2=p2.getLastRow()>1&&p2.getLastColumn()>=PAGE2_FACT_HEADERS_.length?p2.getRange(1,1,1,PAGE2_FACT_HEADERS_.length).getDisplayValues()[0].map(page2HeaderKey_):[];
 const h34=p34.getLastRow()>1&&p34.getLastColumn()>=PAGE34_FACT_HEADERS_.length?p34.getRange(1,1,1,PAGE34_FACT_HEADERS_.length).getDisplayValues()[0].map(page2HeaderKey_):[];
 return p.getProperty('PAGE2_FACT_STATUS')==='COMPLETE'&&p.getProperty('PAGE2_FACT_SOURCE_ID')===ss.getId()&&
  Number(p.getProperty('PAGE2_FACT_SOURCE_ROWS'))===sourceRows&&Number(p.getProperty('PAGE2_FACT_WRITTEN'))===p2.getLastRow()-1&&
  PAGE2_FACT_HEADERS_.every((v,i)=>h2[i]===page2HeaderKey_(v))&&
  p.getProperty('PAGE34_FACT_STATUS')==='COMPLETE'&&p.getProperty('PAGE34_FACT_SOURCE_ID')===ss.getId()&&
  Number(p.getProperty('PAGE34_FACT_SOURCE_ROWS'))===sourceRows&&Number(p.getProperty('PAGE34_FACT_WRITTEN'))===p34.getLastRow()-1&&
  PAGE34_FACT_HEADERS_.every((v,i)=>h34[i]===page2HeaderKey_(v));
}
function mantulFactPeriod_(year,month){
 const y=String(Number(year)||year||'').trim(),m=page2Month_(month);
 return y&&m?y+'-'+String(PAGE2_MONTHS_.indexOf(m)+1).padStart(2,'0'):'';
}
function mantulDiscoverFactTail_(sheet,period,sourceCol,valueCol,cartonCol){
 const last=sheet.getLastRow();if(last<2)throw new Error(sheet.getName()+' belum memiliki baris fact.');
 const pairs=sheet.getRange(2,1,last-1,2).getValues();let first=-1;
 for(let i=pairs.length-1;i>=0;i--){const p=mantulFactPeriod_(pairs[i][0],pairs[i][1]);if(p===period)first=i;else if(first>=0)break;}
 if(first<0)throw new Error('Partisi bulan aktif '+period+' tidak ditemukan di '+sheet.getName()+'.');
 for(let i=0;i<first;i++)if(mantulFactPeriod_(pairs[i][0],pairs[i][1])===period)throw new Error('Partisi '+period+' tidak kontigu di '+sheet.getName()+'.');
 const startRow=first+2,count=last-startRow+1,values=sheet.getRange(startRow,1,count,sheet.getLastColumn()).getValues();
 let sourceCount=0,value=0,carton=0;
 values.forEach(r=>{sourceCount+=Number(r[sourceCol])||0;value+=Number(r[valueCol])||0;if(cartonCol!=null)carton+=Number(r[cartonCol])||0;});
 return {period:period,startRow:startRow,rows:count,sourceCount:sourceCount,value:value,carton:carton};
}
function mantulWriteRows_(sheet,startRow,rows,columns){
 const batch=2000;for(let i=0;i<rows.length;i+=batch){const part=rows.slice(i,i+batch);sheet.getRange(startRow+i,1,part.length,columns).setValues(part);}
}
function mantulPublishMonthlyFact_(kind,tail,rows,newMetrics,indexRows){
 const isP2=kind==='P2',ss=getDatabase_(),props=PropertiesService.getScriptProperties();
 const target=isP2?PAGE2_FACT_SHEET_:PAGE34_FACT_SHEET_,stageName=isP2?'P2_OUTLET_FACT_MONTH_BUILD':'P34_EVENT_FACT_MONTH_BUILD';
 const headers=isP2?PAGE2_FACT_HEADERS_:PAGE34_FACT_HEADERS_,prefix=isP2?'PAGE2_FACT_':'PAGE34_FACT_',fact=ss.getSheetByName(target);
 if(!fact||fact.getLastRow()<2)return {ok:true,status:'NEEDS_FULL_BUILD',reason:'FACT_MISSING'};
 const oldStart=Number(props.getProperty(prefix+'TAIL_START')||0),oldPeriod=props.getProperty(prefix+'TAIL_PERIOD')||'';
 if(oldStart<2||!oldPeriod)return {ok:true,status:'NEEDS_FULL_BUILD',reason:'TAIL_METADATA_MISSING'};
 const newPeriod=tail.year+'-'+String(PAGE2_MONTHS_.indexOf(tail.month)+1).padStart(2,'0');
 if(newPeriod<oldPeriod)return {ok:true,status:'NEEDS_FULL_BUILD',reason:'HISTORICAL_MONTH_REQUIRES_REBUILD'};
 const replaceTail=newPeriod===oldPeriod;
 if(oldStart>fact.getLastRow())return {ok:true,status:'NEEDS_FULL_BUILD',reason:'TAIL_BOUNDARY_INVALID'};
 const oldTailSource=Number(props.getProperty(prefix+'TAIL_SOURCE_COUNT')||0),oldTailValue=Number(props.getProperty(prefix+'TAIL_VAL')||0),oldTailCarton=Number(props.getProperty(prefix+'TAIL_CARTON')||0);
 const prefixLast=replaceTail?oldStart-1:fact.getLastRow(),oldStage=ss.getSheetByName(stageName);
 if(oldStage)ss.deleteSheet(oldStage);
 const stage=ss.insertSheet(stageName);
 try{
  stage.getRange(1,1,1,headers.length).setValues([headers]);
  if(prefixLast>=1){
   const needed=prefixLast+rows.length;if(stage.getMaxRows()<needed)stage.insertRowsAfter(stage.getMaxRows(),needed-stage.getMaxRows());
   fact.getRange(1,1,prefixLast,headers.length).copyTo(stage.getRange(1,1,prefixLast,headers.length),{contentsOnly:true});
  }
  if(rows.length)mantulWriteRows_(stage,prefixLast+1,rows,headers.length);
  SpreadsheetApp.flush();
  if(stage.getLastRow()!==prefixLast+rows.length)throw new Error('Jumlah baris staging '+target+' tidak sesuai.');
  let checkCount=0,checkValue=0,checkCarton=0;
  if(rows.length)stage.getRange(prefixLast+1,1,rows.length,headers.length).getValues().forEach(r=>{
   checkCount+=Number(r[isP2?15:18])||0;checkValue+=Number(r[14])||0;if(!isP2)checkCarton+=Number(r[15])||0;
  });
  const close=(a,b)=>Math.abs(a-b)<=Math.max(.01,Math.abs(a)*1e-10);
  if(checkCount!==newMetrics.sourceCount||!close(checkValue,newMetrics.value)||(!isP2&&!close(checkCarton,newMetrics.carton)))
   throw new Error('Validasi partisi bulan '+newPeriod+' pada '+target+' gagal.');
  const totalSource=Number(props.getProperty(prefix+'SOURCE_COUNT')||0)+(replaceTail?-oldTailSource:0)+checkCount;
  const totalValue=Number(props.getProperty(prefix+'VAL')||0)+(replaceTail?-oldTailValue:0)+checkValue;
  const totalCarton=isP2?0:Number(props.getProperty(prefix+'CARTON')||0)+(replaceTail?-oldTailCarton:0)+checkCarton;
  const newStart=prefixLast+1,stamp=Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd_HHmmss'),backup=target+'_OLD_'+stamp;
  props.setProperty(prefix+'STATUS','BUILDING');fact.setName(backup);
  try{
   stage.setName(target);stage.setFrozenRows(1);
   const values={
    [prefix+'STATUS']:'COMPLETE',[prefix+'SOURCE_ID']:ss.getId(),[prefix+'SOURCE_ROWS']:String(indexRows),
    [prefix+'WRITTEN']:String(stage.getLastRow()-1),[prefix+'SOURCE_COUNT']:String(totalSource),[prefix+'VAL']:String(totalValue),
    [prefix+'TAIL_START']:String(newStart),[prefix+'TAIL_PERIOD']:newPeriod,[prefix+'TAIL_SOURCE_COUNT']:String(checkCount),
    [prefix+'TAIL_VAL']:String(checkValue),[prefix+'BUILT_AT']:new Date().toISOString()
   };
   if(!isP2){values[prefix+'CARTON']=String(totalCarton);values[prefix+'TAIL_CARTON']=String(checkCarton);}
   props.setProperties(values);const old=ss.getSheetByName(backup);if(old)ss.deleteSheet(old);
  }catch(e){
   const live=ss.getSheetByName(target);if(live&&live.getSheetId()===stage.getSheetId())ss.deleteSheet(live);
   const back=ss.getSheetByName(backup);if(back&&!ss.getSheetByName(target))back.setName(target);
   props.setProperty(prefix+'STATUS','STALE');throw e;
  }
  return {ok:true,status:'UPDATED',sheet:target,period:newPeriod,sourceRows:checkCount,factRows:rows.length,sourceValue:checkValue,sourceCarton:isP2?undefined:checkCarton,validated:true};
 }catch(err){
  const leftover=ss.getSheetByName(stageName);if(leftover)ss.deleteSheet(leftover);
  if(props.getProperty(prefix+'STATUS')==='BUILDING')props.setProperty(prefix+'STATUS','STALE');
  throw err;
 }
}
function refreshPage2OutletFactMonthly_(indexRefresh){
 const index=mantulGetReadyReadIndex_(),tail=mantulTailPartition_(index),incoming=page2Read_(index,tail.startRow,tail.rows),grouped=new Map();
 let sourceCount=0,value=0;
 incoming.forEach(r=>{const key=JSON.stringify(r.slice(0,14));let item=grouped.get(key);if(!item){item=r.slice(0,14).concat([0,0]);grouped.set(key,item);}
  item[14]+=Number(r[14])||0;item[15]+=Number(r[15])||1;sourceCount+=Number(r[15])||1;value+=Number(r[14])||0;});
 return mantulPublishMonthlyFact_('P2',tail,Array.from(grouped.values()),{sourceCount:sourceCount,value:value},index.getLastRow()-1);
}
function refreshPage34EventFactMonthly_(indexRefresh){
 const index=mantulGetReadyReadIndex_(),tail=mantulTailPartition_(index),incoming=page34ReadRawIndex_(tail.startRow,tail.rows),grouped=new Map();
 let sourceCount=0,value=0,carton=0;
 incoming.rows.forEach(r=>{const key=JSON.stringify(r.slice(0,14).concat(r.slice(16,18)));let item=grouped.get(key);if(!item){item=r.slice();item[14]=0;item[15]=0;item[18]=0;grouped.set(key,item);}
  item[18]+=Number(r[18])||1;item[14]+=Number(r[14])||0;item[15]+=Number(r[15])||0;sourceCount+=Number(r[18])||1;value+=Number(r[14])||0;carton+=Number(r[15])||0;});
 return mantulPublishMonthlyFact_('P34',tail,Array.from(grouped.values()),{sourceCount:sourceCount,value:value,carton:carton},index.getLastRow()-1);
}

function validateMantulDashboardSources() {
  try {
    const report = Object.assign({readOnly:true}, mantulV2ValidateLiveDatabase_());
    Logger.log('MANTUL DASHBOARD SOURCE VALIDATION\\n' + JSON.stringify(report, null, 2));
    return report;
  } catch (err) {
    Logger.log('MANTUL DASHBOARD SOURCE VALIDATION FAILED\\n' + (err && err.stack || String(err)));
    throw err;
  }
}


// ============================================================
// MANTUL READ INDEX — snapshot terverifikasi RAW_DATA_SALES A:Y.
// Page 1/P1_FACT tidak disentuh. Index dibangun secara staging,
// diverifikasi row count + total VAL, lalu dipublikasikan atomik.
// ============================================================
const MANTUL_READ_INDEX_SHEET_ = 'P2_EVENT_INDEX';

/**
 * Monthly-tail synchronizer for RAW_DATA_SALES A:Y.
 * Only reads the contiguous tail month to fingerprint changes.
 */
function mantulTailPartition_(sheet) {
  const last=sheet.getName()===RAW_DATA_SHEET_NAME?mantulRawLastDataRow_(sheet):sheet.getLastRow();
  if(last<2)throw new Error(sheet.getName()+' tidak memiliki data.');
  const tail=sheet.getRange(last,1,1,2).getValues()[0];
  const year=String(tail[0] instanceof Date?tail[0].getFullYear():tail[0]).trim();
  const month=page2Month_(tail[1]);
  if(!year||!month)throw new Error('YEAR/MONTH baris terakhir tidak valid pada '+sheet.getName()+'.');
  let start=last;
  const block=4000;
  while(start>2){
    const from=Math.max(2,start-block),n=start-from;
    const pairs=sheet.getRange(from,1,n,2).getValues();
    let found=-1;
    for(let i=pairs.length-1;i>=0;i--){
      const y=String(pairs[i][0] instanceof Date?pairs[i][0].getFullYear():pairs[i][0]).trim();
      const m=page2Month_(pairs[i][1]);
      if(y===year&&m===month)found=i;
      else if(found>=0)break;
      else break;
    }
    if(found<0)break;
    start=from+found;
    if(found>0)break;
  }
  const n=last-start+1,values=sheet.getRange(start,1,n,RAW_SALES_COLUMN_COUNT).getValues();
  for(let i=0;i<values.length;i++){
    const y=String(values[i][0] instanceof Date?values[i][0].getFullYear():values[i][0]).trim();
    if(y!==year||page2Month_(values[i][1])!==month)throw new Error('Blok bulan terakhir tidak kontigu pada '+sheet.getName()+'.');
  }
  const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(values));
  return {year:year,month:month,startRow:start,lastRow:last,rows:n,values:values,
    hash:Utilities.base64Encode(digest),value:values.reduce((s,r)=>s+(Number(r[RAW_SALES_COL.VALUE])||0),0)};
}

function refreshMantulReadIndexMonthly_() {
  const lock=LockService.getScriptLock();lock.waitLock(30000);let lockHeld=true;
  try{
    const ss=getDatabase_(),raw=ss.getSheetByName(RAW_DATA_SHEET_NAME),index=ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
    const rawLastRow=raw?mantulRawLastDataRow_(raw):1;
    if(!raw||rawLastRow<2)throw new Error('RAW_DATA_SALES kosong atau tidak ditemukan.');
    validateRawDatabaseHeaders_(raw.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0]);
    if(raw.getLastColumn()<RAW_SALES_COLUMN_COUNT)throw new Error('RAW_DATA_SALES harus memiliki kolom A:Y.');
    const tail=mantulTailPartition_(raw),props=PropertiesService.getScriptProperties();
    const ready=index&&props.getProperty('MANTUL_READ_INDEX_STATUS')==='COMPLETE'&&
      props.getProperty('MANTUL_READ_INDEX_SOURCE_ID')===ss.getId()&&
      Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW'))===index.getLastRow()&&
      Number(props.getProperty('MANTUL_READ_INDEX_TAIL_START'))>=2&&
      props.getProperty('MANTUL_READ_INDEX_TAIL_PERIOD');
    if(!ready){
      // Never fall back to a full 130k-row rebuild from the foreground refresh.
      // If the existing index is structurally current, seed missing tail metadata
      // only after its final-month fingerprint matches RAW_DATA_SALES.
      const indexUsable=index&&index.getLastRow()===rawLastRow&&
        index.getLastColumn()===RAW_SALES_COLUMN_COUNT&&
        props.getProperty('MANTUL_READ_INDEX_STATUS')==='COMPLETE'&&
        props.getProperty('MANTUL_READ_INDEX_SOURCE_ID')===ss.getId()&&
        Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW'))===rawLastRow;
      if(indexUsable){
        const indexTail=mantulTailPartition_(index);
        if(indexTail.hash!==tail.hash||indexTail.rows!==tail.rows)
          throw new Error('INDEX dan RAW berbeda pada partisi bulan terakhir. Jalankan bootstrap bertahap; full rebuild otomatis dinonaktifkan.');
        props.setProperties({MANTUL_READ_INDEX_TAIL_START:String(indexTail.startRow),
          MANTUL_READ_INDEX_TAIL_PERIOD:indexTail.year+'-'+indexTail.month,
          MANTUL_READ_INDEX_TAIL_HASH:indexTail.hash,MANTUL_READ_INDEX_TAIL_VAL:String(indexTail.value)});
        return {ok:true,status:'UNCHANGED',sheet:MANTUL_READ_INDEX_SHEET_,
          rows:rawLastRow-1,tailPeriod:indexTail.year+'-'+indexTail.month,
          tailRows:indexTail.rows,indexValue:Number(props.getProperty('MANTUL_READ_INDEX_VAL')||0),
          metadataSeeded:true};
      }
      throw new Error('Read index belum siap. Bootstrap bertahap harus dijalankan; full rebuild satu eksekusi tidak diizinkan.');
    }
    const oldStart=Number(props.getProperty('MANTUL_READ_INDEX_TAIL_START'));
    const oldPeriod=props.getProperty('MANTUL_READ_INDEX_TAIL_PERIOD');
    const oldTailValue=Number(props.getProperty('MANTUL_READ_INDEX_TAIL_VAL')||0);
    const oldHash=props.getProperty('MANTUL_READ_INDEX_TAIL_HASH')||'';
    const indexTail=mantulTailPartition_(index);
    if(indexTail.startRow!==oldStart||indexTail.year+'-'+indexTail.month!==oldPeriod)
      throw new Error('Batas partisi INDEX tidak sesuai metadata; jalankan rebuild index terkontrol.');
    if(tail.year+'-'+tail.month===oldPeriod&&tail.hash===oldHash&&rawLastRow===index.getLastRow()){
      return {ok:true,status:'UNCHANGED',sheet:MANTUL_READ_INDEX_SHEET_,rows:rawLastRow-1,
        tailPeriod:oldPeriod,tailRows:tail.rows,indexValue:Number(props.getProperty('MANTUL_READ_INDEX_VAL')||0)};
    }
    const samePeriod=tail.year+'-'+tail.month===oldPeriod;
    if(!samePeriod&&tail.startRow!==index.getLastRow()+1)
      throw new Error('Bulan baru tidak dimulai tepat setelah partisi INDEX terakhir; rebuild diperlukan.');
    const writeStart=samePeriod?oldStart:tail.startRow;
    if(samePeriod&&tail.startRow!==oldStart)
      throw new Error('Awal partisi bulan berjalan berubah; rebuild diperlukan demi keamanan.');
    const oldLast=index.getLastRow();
    props.setProperty('MANTUL_READ_INDEX_STATUS','BUILDING');
    if(samePeriod&&oldLast>=writeStart)index.getRange(writeStart,1,oldLast-writeStart+1,RAW_SALES_COLUMN_COUNT).clearContent();
    if(tail.rows>0)index.getRange(writeStart,1,tail.rows,RAW_SALES_COLUMN_COUNT).setValues(tail.values);
    SpreadsheetApp.flush();
    if(index.getLastRow()!==rawLastRow)throw new Error('Validasi jumlah baris INDEX setelah refresh gagal.');
    const check=mantulTailPartition_(index);
    if(check.rows!==tail.rows||check.hash!==tail.hash||Math.abs(check.value-tail.value)>Math.max(.01,Math.abs(tail.value)*1e-10))
      throw new Error('Validasi fingerprint/VAL partisi INDEX gagal.');
    let totalValue=Number(props.getProperty('MANTUL_READ_INDEX_VAL')||0);
    totalValue=samePeriod?totalValue-oldTailValue+tail.value:totalValue+tail.value;
    props.setProperties({
      MANTUL_READ_INDEX_STATUS:'COMPLETE',MANTUL_READ_INDEX_SOURCE_ID:ss.getId(),
      MANTUL_READ_INDEX_SOURCE_ROWS:String(rawLastRow-1),MANTUL_READ_INDEX_SOURCE_LASTROW:String(rawLastRow),
       MANTUL_READ_INDEX_SOURCE_REVISION:mantulGetRawRevision_() || '1',
       MANTUL_RAW_REVISION:mantulGetRawRevision_() || '1',
      MANTUL_READ_INDEX_VAL:String(totalValue),MANTUL_READ_INDEX_BUILT_AT:new Date().toISOString(),
      MANTUL_READ_INDEX_TAIL_START:String(tail.startRow),MANTUL_READ_INDEX_TAIL_PERIOD:tail.year+'-'+tail.month,
      MANTUL_READ_INDEX_TAIL_HASH:tail.hash,MANTUL_READ_INDEX_TAIL_VAL:String(tail.value)
    });
    return {ok:true,status:'UPDATED',sheet:MANTUL_READ_INDEX_SHEET_,tailPeriod:tail.year+'-'+tail.month,
      tailRows:tail.rows,tailStartRow:tail.startRow,previousTailRows:oldLast-oldStart+1,sourceRows:rawLastRow-1,indexValue:totalValue,validated:true};
  }finally{if(lockHeld)lock.releaseLock();}
}

/** RAW revision advances only after a controlled RAW publish succeeds. */
function mantulGetRawRevision_() {
  const value = PropertiesService.getScriptProperties().getProperty('MANTUL_RAW_REVISION');
  return /^\d+$/.test(String(value || '')) && Number(value) > 0 ? String(Number(value)) : '';
}
function mantulAdvanceRawRevision_() {
  const props = PropertiesService.getScriptProperties();
  const current = Number(props.getProperty('MANTUL_RAW_REVISION') || 0);
  const next = (Number.isSafeInteger(current) && current >= 0 ? current : 0) + 1;
  props.setProperty('MANTUL_RAW_REVISION', String(next));
  return String(next);
}
function mantulGetReadyReadIndex_(trace,database) {
  const t0 = Date.now();
  const ss = database||getDatabase_();
  if (trace) trace.databaseOpenMs = Date.now() - t0;
  const t1 = Date.now();
  const props = PropertiesService.getScriptProperties();
  const status = props.getProperty('MANTUL_READ_INDEX_STATUS');
  const sourceId = props.getProperty('MANTUL_READ_INDEX_SOURCE_ID');
  if (trace) trace.propertiesMs = Date.now() - t1;
  if (status !== 'COMPLETE' || sourceId !== ss.getId()) return null;
  const t2 = Date.now();
  const raw = ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const index = ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  if (trace) trace.sheetLookupMs = Date.now() - t2;
  if (!raw || !index) return null;
  const rawRevision = mantulGetRawRevision_();
  const indexRevision = props.getProperty('MANTUL_READ_INDEX_SOURCE_REVISION') || '';
  // A known revision mismatch means the index is stale; never bless it via row-count checks.
  if (rawRevision && indexRevision && rawRevision !== indexRevision) return null;
  const tMeta = Date.now();
  const expectedLastRow = Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW'));
  const indexLastRow = index.getLastRow();
  const indexLastColumn = index.getLastColumn();
  if (trace) trace.indexMetadataMs = Date.now() - tMeta;
  if (indexLastRow !== expectedLastRow || indexLastColumn !== RAW_SALES_COLUMN_COUNT) return null;
  if (rawRevision && indexRevision && rawRevision === indexRevision) {
    if (trace) { trace.revisionFastPath = true; trace.rawBoundaryMs = 0; }
    return index;
  }
  const rawTrace = trace ? {} : null;
  const t3 = Date.now();
  const rawLastRow = mantulRawLastDataRow_(raw, rawTrace);
  if (trace) { trace.rawBoundaryMs = Date.now() - t3; trace.rawBoundaryDetails = rawTrace; trace.revisionFastPath = false; }
  if (rawLastRow !== expectedLastRow || indexLastRow !== rawLastRow) return null;
  const seededRevision = rawRevision || '1';
  props.setProperties({MANTUL_RAW_REVISION:seededRevision,MANTUL_READ_INDEX_SOURCE_REVISION:seededRevision});
  return index;
}


/**
 * AUDIT READ-ONLY: membandingkan RAW, read index, dan materialized facts
 * per bulan. Tidak menulis sheet, Script Properties, cache, atau trigger.
 * Jalankan saat angka sumber dan dashboard tidak cocok.
 */
function auditMantulDashboardSync() {
  const started = Date.now();
  const ss = getDatabase_();
  const props = PropertiesService.getScriptProperties();
  const raw = ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const index = ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  const p2 = ss.getSheetByName('P2_OUTLET_FACT');
  const p34 = ss.getSheetByName('P34_EVENT_FACT');
  if (!raw) throw new Error('RAW_DATA_SALES tidak ditemukan.');

  function summarize(sheet, valueCol, sourceCountCol, lastRowOverride) {
    const last = sheet ? (Number(lastRowOverride)||sheet.getLastRow()) : 0;
    if (!sheet || last < 2) return {exists:!!sheet, physicalRows:0, sourceRows:0, totalValue:0, latestDate:'', byMonth:{}};
    const batch = 5000;
    const out = {exists:true, physicalRows:last-1, sourceRows:0, totalValue:0, latestDate:'', byMonth:{}};
    for (let start=2; start<=last; start+=batch) {
      const n=Math.min(batch,last-start+1);
      const dims=sheet.getRange(start,1,n,3).getValues();
      const vals=sheet.getRange(start,valueCol,n,1).getValues();
      const counts=sourceCountCol?sheet.getRange(start,sourceCountCol,n,1).getValues():null;
      for(let i=0;i<n;i++){
        const y=String(Number(dims[i][0])||dims[i][0]||'').trim();
        const m=page2Month_(dims[i][1]);
        const d=page2Day_(dims[i][2]);
        const v=Number(vals[i][0])||0;
        const c=counts?(Number(counts[i][0])||0):1;
        out.totalValue+=v;
        out.sourceRows+=c;
        if(y&&m){
          const key=y+'-'+String(PAGE2_MONTHS_.indexOf(m)+1).padStart(2,'0');
          if(!out.byMonth[key])out.byMonth[key]={rows:0,value:0};
          out.byMonth[key].rows+=c;
          out.byMonth[key].value+=v;
          const date=page2Date_(y,m,d);
          if(date&&date>out.latestDate)out.latestDate=date;
        }
      }
    }
    return out;
  }

  let revision='unavailable';
  try { revision=getDatabaseRevision_(); } catch(e) { revision='ERROR: '+String(e.message||e); }
  let triggers=[];
  try {
    triggers=ScriptApp.getProjectTriggers().map(t=>({
      handler:t.getHandlerFunction(),
      eventType:String(t.getEventType()),
      source:String(t.getTriggerSource())
    }));
  } catch(e) { triggers=[{error:String(e.message||e)}]; }

  const report={
    ok:true,readOnly:true,spreadsheetId:ss.getId(),elapsedMs:0,
    sourceRevision:revision,
    scriptProperties:{
      indexStatus:props.getProperty('MANTUL_READ_INDEX_STATUS')||'',
      indexSourceLastRow:Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW')||0),
      indexSourceRows:Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_ROWS')||0),
      indexBuiltAt:props.getProperty('MANTUL_READ_INDEX_BUILT_AT')||'',
      page2FactStatus:props.getProperty('PAGE2_FACT_STATUS')||'',
      page2FactSourceRows:Number(props.getProperty('PAGE2_FACT_SOURCE_ROWS')||0),
      page2FactWritten:Number(props.getProperty('PAGE2_FACT_WRITTEN')||0),
      page2FactBuiltAt:props.getProperty('PAGE2_FACT_BUILT_AT')||'',
      page34FactStatus:props.getProperty('PAGE34_FACT_STATUS')||'',
      page34FactSourceRows:Number(props.getProperty('PAGE34_FACT_SOURCE_ROWS')||0),
      page34FactWritten:Number(props.getProperty('PAGE34_FACT_WRITTEN')||0),
      page34FactBuiltAt:props.getProperty('PAGE34_FACT_BUILT_AT')||''
    },
    sheets:{
      RAW_DATA_SALES:summarize(raw,13,null,mantulRawLastDataRow_(raw)),
      P2_EVENT_INDEX:summarize(index,13,null),
      P2_OUTLET_FACT:summarize(p2,15,16),
      P34_EVENT_FACT:summarize(p34,15,19)
    },
    triggers:triggers
  };
  const rawNov=report.sheets.RAW_DATA_SALES.byMonth['2026-11']||{rows:0,value:0};
  report.november2026={
    raw:rawNov,
    index:report.sheets.P2_EVENT_INDEX.byMonth['2026-11']||{rows:0,value:0},
    page2:report.sheets.P2_OUTLET_FACT.byMonth['2026-11']||{rows:0,value:0},
    page34:report.sheets.P34_EVENT_FACT.byMonth['2026-11']||{rows:0,value:0},
    expectedRawValue:1988904755
  };
  report.elapsedMs=Date.now()-started;
  Logger.log('MANTUL READ-ONLY SYNC AUDIT\\n'+JSON.stringify(report,null,2));
  return report;
}



/**
 * Read-only, row-by-row reconciliation of RAW_DATA_SALES A:Y against
 * P2_EVENT_INDEX A:Y. Does not write sheets, properties, caches or triggers.
 * Run only after clearing any sheet filters for human visual inspection;
 * Apps Script getValues() itself reads filtered/hidden rows too.
 */
function auditMantulRawIndexParity() {
  const started = Date.now();
  const ss = getDatabase_();
  const raw = ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const index = ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  if (!raw || !index) throw new Error('RAW_DATA_SALES atau P2_EVENT_INDEX tidak ditemukan.');
  const columns = RAW_SALES_COLUMN_COUNT;
  const rawLast = mantulRawLastDataRow_(raw), indexLast = index.getLastRow();
  const rawHeaders = raw.getRange(1, 1, 1, columns).getValues()[0];
  const indexHeaders = index.getRange(1, 1, 1, columns).getValues()[0];
  const headerDiffs = [];
  for (let c = 0; c < columns; c++) {
    if (JSON.stringify(rawHeaders[c]) !== JSON.stringify(indexHeaders[c])) {
      headerDiffs.push({column:c + 1, raw:String(rawHeaders[c]), index:String(indexHeaders[c])});
    }
  }

  function monthKey(row) {
    const y = String(row[0] instanceof Date ? row[0].getFullYear() : row[0]).trim();
    const m = page2Month_(row[1]);
    return y && m ? y + '-' + String(PAGE2_MONTHS_.indexOf(m) + 1).padStart(2, '0') : 'INVALID_YEAR_MONTH';
  }
  function norm(value) {
    if (value instanceof Date) return 'DATE:' + value.toISOString();
    if (value === null || value === undefined) return '';
    if (typeof value === 'number' && !isFinite(value)) return String(value);
    return value;
  }
  function summarizeMonth(map, row) {
    const key = monthKey(row);
    if (!map[key]) map[key] = {rows:0, value:0};
    map[key].rows++;
    map[key].value += Number(row[RAW_SALES_COL.VALUE]) || 0;
  }

  const rawMonths = {}, indexMonths = {};
  const firstDifferences = [];
  const columnDifferenceCounts = {};
  let comparedRows = 0, differentRows = 0, comparedCells = 0, differentCells = 0;
  const commonLast = Math.min(rawLast, indexLast);
  const batchSize = 2500;
  for (let start = 2; start <= commonLast; start += batchSize) {
    const count = Math.min(batchSize, commonLast - start + 1);
    const rawRows = raw.getRange(start, 1, count, columns).getValues();
    const indexRows = index.getRange(start, 1, count, columns).getValues();
    for (let i = 0; i < count; i++) {
      const rr = rawRows[i], ir = indexRows[i];
      summarizeMonth(rawMonths, rr);
      summarizeMonth(indexMonths, ir);
      comparedRows++;
      let rowDifferent = false;
      for (let c = 0; c < columns; c++) {
        comparedCells++;
        if (JSON.stringify(norm(rr[c])) !== JSON.stringify(norm(ir[c]))) {
          differentCells++;
          rowDifferent = true;
          const colName = String(rawHeaders[c] || ('COL_' + (c + 1)));
          columnDifferenceCounts[colName] = (columnDifferenceCounts[colName] || 0) + 1;
          if (firstDifferences.length < 30) {
            firstDifferences.push({
              row:start + i, column:c + 1, header:colName,
              raw:rr[c] instanceof Date ? rr[c].toISOString() : rr[c],
              index:ir[c] instanceof Date ? ir[c].toISOString() : ir[c]
            });
          }
        }
      }
      if (rowDifferent) differentRows++;
    }
  }

  const monthKeys = Array.from(new Set(Object.keys(rawMonths).concat(Object.keys(indexMonths)))).sort();
  const monthComparison = {};
  monthKeys.forEach(key => {
    const r = rawMonths[key] || {rows:0,value:0};
    const x = indexMonths[key] || {rows:0,value:0};
    monthComparison[key] = {
      rawRows:r.rows, indexRows:x.rows, rowDelta:r.rows - x.rows,
      rawValue:r.value, indexValue:x.value, valueDelta:r.value - x.value
    };
  });
  const report = {
    ok:true, readOnly:true, comparison:'RAW_DATA_SALES A:Y vs P2_EVENT_INDEX A:Y',
    spreadsheetId:ss.getId(), elapsedMs:0,
    rawLastRow:rawLast, indexLastRow:indexLast,
    rawDataRows:Math.max(0, rawLast - 1), indexDataRows:Math.max(0, indexLast - 1),
    rowCountEqual:rawLast === indexLast,
    headerDifferences:headerDiffs,
    comparedRows:comparedRows, comparedCells:comparedCells,
    differentRows:differentRows, differentCells:differentCells,
    firstDifferences:firstDifferences,
    columnDifferenceCounts:columnDifferenceCounts,
    byMonth:monthComparison,
    unpairedRows:Math.abs(rawLast - indexLast),
    note:'Read-only. Filters and hidden rows do not exclude getValues() results.'
  };
  report.elapsedMs = Date.now() - started;
  Logger.log('MANTUL RAW-INDEX PARITY AUDIT READ-ONLY\\n' + JSON.stringify(report, null, 2));
  return report;
}

// ============================================================
// RESUMABLE FIRST-TIME BOOTSTRAP — INDEX -> PAGE 2 FACT -> PAGE 3/4 FACT
// Builds into staging sheets in deterministic chunks. Existing published sheets
// remain untouched until the corresponding staging output has passed validation.
// A one-minute time trigger resumes work after each bounded execution.
// ============================================================
const MANTUL_BOOTSTRAP_STATE_KEY_ = 'MANTUL_BOOTSTRAP_STATE_V1';
const MANTUL_BOOTSTRAP_BATCH_ = 2500;
const MANTUL_BOOTSTRAP_VERIFY_BATCH_ = 5000;
const MANTUL_BOOTSTRAP_RUNTIME_MS_ = 210000;
const MANTUL_BOOTSTRAP_INDEX_STAGE_ = 'P2_EVENT_INDEX_BUILD';
const MANTUL_BOOTSTRAP_P2_STAGE_ = 'P2_OUTLET_FACT_BUILD';
const MANTUL_BOOTSTRAP_P2_PACK_ = 'P2_OUTLET_FACT_PACK';
const MANTUL_BOOTSTRAP_P34_STAGE_ = 'P34_EVENT_FACT_BUILD';
const MANTUL_BOOTSTRAP_P34_PACK_ = 'P34_EVENT_FACT_PACK';
const MANTUL_BOOTSTRAP_TRIGGER_ = 'mantulContinueDashboardBuild_';

function mantulBootstrapSave_(state) {
  PropertiesService.getScriptProperties().setProperty(MANTUL_BOOTSTRAP_STATE_KEY_, JSON.stringify(state));
}

function mantulBootstrapLoad_() {
  const raw = PropertiesService.getScriptProperties().getProperty(MANTUL_BOOTSTRAP_STATE_KEY_);
  return raw ? JSON.parse(raw) : null;
}

function mantulBootstrapEnsureTrigger_() {
  const triggers = ScriptApp.getProjectTriggers();
  const exists = triggers.some(t => t.getHandlerFunction() === MANTUL_BOOTSTRAP_TRIGGER_);
  if (!exists) ScriptApp.newTrigger(MANTUL_BOOTSTRAP_TRIGGER_).timeBased().everyMinutes(1).create();
}

function mantulBootstrapRemoveTrigger_() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === MANTUL_BOOTSTRAP_TRIGGER_) ScriptApp.deleteTrigger(t);
  });
}

function mantulBootstrapEnsureRows_(sheet, requiredLastRow, requiredColumns) {
  const maxRows=sheet.getMaxRows(),maxCols=sheet.getMaxColumns();
  if(maxRows<requiredLastRow)sheet.insertRowsAfter(maxRows,requiredLastRow-maxRows);
  if(requiredColumns&&maxCols<requiredColumns)sheet.insertColumnsAfter(maxCols,requiredColumns-maxCols);
}

function mantulBootstrapNewSheet_(ss, name, headers, lightInit) {
  // Idempotent staging initialization. lightInit is used only in *_INIT phases:
  // those phases have not written data rows yet, so avoid getLastRow(),
  // getLastColumn(), clearContents(), and flush() against a busy large workbook.
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);

  if (!lightInit && (sheet.getLastRow() > 0 || sheet.getLastColumn() > 0)) {
    sheet.clearContents();
    SpreadsheetApp.flush();
  }
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (!lightInit) SpreadsheetApp.flush();
  return sheet;
}

function mantulBootstrapPublish_(ss, stage, targetName, prefix, properties) {
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
  const current = ss.getSheetByName(targetName);
  const backupName = targetName + '_OLD_' + stamp;
  if (current) current.setName(backupName);
  try {
    stage.setName(targetName);
    stage.setFrozenRows(1);
    PropertiesService.getScriptProperties().setProperties(properties);
    if (current) {
      const backup = ss.getSheetByName(backupName);
      if (backup) ss.deleteSheet(backup);
    }
  } catch (err) {
    const published = ss.getSheetByName(targetName);
    if (published && published.getSheetId() === stage.getSheetId()) ss.deleteSheet(published);
    const backup = ss.getSheetByName(backupName);
    if (backup && !ss.getSheetByName(targetName)) backup.setName(targetName);
    throw err;
  }
}

function mantulBootstrapCheckpointExists_() {
  return !!PropertiesService.getScriptProperties().getProperty(MANTUL_BOOTSTRAP_STATE_KEY_);
}

function mantulBootstrapAssertBuildSession_() {
  const raw=PropertiesService.getScriptProperties().getProperty(mantulGateBuildSessionKey_());
  if(!raw)throw new Error('MANTUL_BOOTSTRAP_BUILD_SESSION_MISSING');
  let session;
  try{session=JSON.parse(raw);}catch(err){throw new Error('MANTUL_BOOTSTRAP_BUILD_SESSION_CORRUPT');}
  if(!session||session.type!=='BUILD'||session.status!=='ACTIVE'||
     session.kind!=='BOOTSTRAP'||!session.token)
    throw new Error('MANTUL_BOOTSTRAP_BUILD_SESSION_INVALID');
  return session;
}

function mantulBootstrapRequireRegisteredCheckpointWithDeps_(loadCheckpoint,assertSession) {
  if(typeof loadCheckpoint!=='function'||typeof assertSession!=='function')
    throw new Error('MANTUL_BOOTSTRAP_VALIDATION_DEPENDENCY_REQUIRED');
  const state=loadCheckpoint();
  if(!state)throw new Error('MANTUL_BOOTSTRAP_CHECKPOINT_MISSING');
  assertSession();
  return state;
}
function mantulBootstrapRequireRegisteredCheckpoint_() {
  return mantulBootstrapRequireRegisteredCheckpointWithDeps_(mantulBootstrapLoad_,mantulBootstrapAssertBuildSession_);
}

function mantulStartOrResumeBootstrap_(forceIndex,admittedLease) {
  const props=PropertiesService.getScriptProperties();
  let state=mantulBootstrapLoad_();
  if(state&&forceIndex)throw new Error('Bootstrap sedang berjalan. Selesaikan atau audit proses aktif sebelum memulai rebuild paksa.');
  if(state){
    // A checkpoint predating BUILD-session registration is an orphan. Do not
    // recreate its trigger or resume writes automatically; reconcile explicitly.
    mantulBootstrapAssertBuildSession_();
    if(state.sourceId!==getDatabase_().getId())
      throw new Error('Bootstrap aktif berasal dari spreadsheet berbeda. Hentikan dan audit sebelum melanjutkan.');
    // Trigger recreation is deferred to an admitted continuation entrypoint.
    return {ok:true,status:'RESUMING',phase:state.phase,offset:state.offset||0};
  }

  // Read-only preflight happens before session registration. No checkpoint,
  // status property, stage, or trigger is changed until admission is proven.
  const ss=getDatabase_(),raw=ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const rawLastRow=raw?mantulRawLastDataRow_(raw):1;
  if(!raw||rawLastRow<2||raw.getLastColumn()<RAW_SALES_COLUMN_COUNT)
    throw new Error('RAW_DATA_SALES A:Y belum siap.');
  validateRawDatabaseHeaders_(raw.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0]);
  const readyIndex=forceIndex?null:mantulGetReadyReadIndex_();
  const nextState={
    version:1,sourceId:ss.getId(),sourceLastRow:rawLastRow,
    sourceRows:rawLastRow-1,sourceTailHash:mantulTailPartition_(raw).hash,
    phase:readyIndex?'P2_INIT':'INDEX_INIT',
    offset:0,sourceValue:0,verifiedValue:0,chunkRows:[],
    sourceCount:0,sourceCarton:0,packedRows:0,packIndex:0
  };
  const createCheckpointAndTrigger=function(){
    props.deleteProperty('MANTUL_BOOTSTRAP_ERROR');
    props.setProperties({PAGE2_FACT_STATUS:'BUILDING',PAGE34_FACT_STATUS:'BUILDING'});
    if(!readyIndex)props.setProperty('MANTUL_READ_INDEX_STATUS','BUILDING');
    mantulBootstrapSave_(nextState);
    mantulBootstrapEnsureTrigger_();
    return {ok:true,status:'STARTED',phase:nextState.phase,
      sourceRows:nextState.sourceRows,batchSize:MANTUL_BOOTSTRAP_BATCH_};
  };

  if(admittedLease){
    // The outer refresh lease already proves admission. Register atomically
    // under that lease; never take a nested BUILD_BEGIN lease.
    mantulGateRegisterBuildSessionUnderLease_(admittedLease,'BOOTSTRAP');
    return createCheckpointAndTrigger();
  }
  // Standalone manual bootstrap: adapter registers the persistent session
  // before this callback creates any checkpoint or trigger.
  return mantulGateBeginBuildSession_('BOOTSTRAP',createCheckpointAndTrigger);
}

function mantulBootstrapCheckSource_(state) {
  const ss = getDatabase_(), raw = ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const rawLastRow=raw?mantulRawLastDataRow_(raw):1;
  if (!raw || ss.getId() !== state.sourceId || rawLastRow !== state.sourceLastRow) {
    throw new Error('RAW_DATA_SALES berubah selama bootstrap. Proses dihentikan; audit sumber sebelum melanjutkan.');
  }
  if(state.sourceTailHash && mantulTailPartition_(raw).hash!==state.sourceTailHash){
    throw new Error('Isi partisi bulan terakhir RAW_DATA_SALES berubah selama bootstrap. Proses dihentikan agar INDEX/FACT tidak mencampur dua versi sumber.');
  }
  return {ss:ss,raw:raw};
}

function mantulBootstrapIndexStep_(state, ss, raw) {
  const props = PropertiesService.getScriptProperties();
  if (state.phase === 'INDEX_INIT') {
    const stage = mantulBootstrapNewSheet_(ss, MANTUL_BOOTSTRAP_INDEX_STAGE_, RAW_SALES_HEADERS);
    state.phase = 'INDEX_COPY'; state.offset = 0; state.sourceValue = 0;
    mantulBootstrapSave_(state);
    return;
  }
  const stage = ss.getSheetByName(MANTUL_BOOTSTRAP_INDEX_STAGE_);
  if (!stage) throw new Error('Sheet staging INDEX hilang; bootstrap tidak dapat dilanjutkan dengan aman.');
  if (state.phase === 'INDEX_COPY') {
    if (state.offset < state.sourceRows) {
      const n = Math.min(MANTUL_BOOTSTRAP_BATCH_, state.sourceRows - state.offset);
      const values = raw.getRange(state.offset + 2,1,n,RAW_SALES_COLUMN_COUNT).getValues();
      let partValue = 0;
      values.forEach(r => partValue += Number(r[RAW_SALES_COL.VALUE]) || 0);
      mantulBootstrapEnsureRows_(stage,state.offset+1+n,RAW_SALES_COLUMN_COUNT);
      stage.getRange(state.offset + 2,1,n,RAW_SALES_COLUMN_COUNT).setValues(values);
      SpreadsheetApp.flush();
      state.sourceValue += partValue;
      state.offset += n;
      mantulBootstrapSave_(state);
      return;
    }
    if (stage.getLastRow() !== state.sourceRows + 1) throw new Error('Jumlah baris staging INDEX tidak cocok setelah penyalinan.');
    state.phase = 'INDEX_VERIFY'; state.offset = 0; state.verifiedValue = 0;
    mantulBootstrapSave_(state);
    return;
  }
  if (state.phase === 'INDEX_VERIFY') {
    if (state.offset < state.sourceRows) {
      const n = Math.min(MANTUL_BOOTSTRAP_VERIFY_BATCH_, state.sourceRows - state.offset);
      const sourceBatch=raw.getRange(state.offset+2,1,n,RAW_SALES_COLUMN_COUNT).getValues();
      const stagedBatch=stage.getRange(state.offset+2,1,n,RAW_SALES_COLUMN_COUNT).getValues();
      for(let i=0;i<n;i++){
        for(let c=0;c<RAW_SALES_COLUMN_COUNT;c++){
          const a=sourceBatch[i][c],b=stagedBatch[i][c];
          const equal=(a instanceof Date||b instanceof Date)?(a instanceof Date&&b instanceof Date&&a.getTime()===b.getTime()):a===b;
          if(!equal)throw new Error('Validasi INDEX gagal: konten A:Y berbeda pada baris '+(state.offset+i+2)+', kolom '+(c+1)+'.');
        }
        state.verifiedValue+=Number(stagedBatch[i][RAW_SALES_COL.VALUE])||0;
      }
      state.offset += n;
      mantulBootstrapSave_(state);
      return;
    }
    const close = (a,b) => Math.abs(a-b) <= Math.max(0.01,Math.abs(a)*1e-10);
    if (!close(state.sourceValue,state.verifiedValue)) throw new Error('Validasi INDEX gagal: total VAL sumber dan staging berbeda.');
    mantulBootstrapPublish_(ss,stage,MANTUL_READ_INDEX_SHEET_,'INDEX',{
      MANTUL_READ_INDEX_STATUS:'COMPLETE',
      MANTUL_READ_INDEX_SOURCE_ID:ss.getId(),
      MANTUL_READ_INDEX_SOURCE_ROWS:String(state.sourceRows),
      MANTUL_READ_INDEX_SOURCE_LASTROW:String(state.sourceLastRow),
      MANTUL_READ_INDEX_SOURCE_REVISION:mantulGetRawRevision_() || '1',
      MANTUL_RAW_REVISION:mantulGetRawRevision_() || '1',
      MANTUL_READ_INDEX_VAL:String(state.verifiedValue),
      MANTUL_READ_INDEX_BUILT_AT:new Date().toISOString()
    });
    const index = ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
    const tail = mantulTailPartition_(index);
    props.setProperties({
      MANTUL_READ_INDEX_TAIL_START:String(tail.startRow),
      MANTUL_READ_INDEX_TAIL_PERIOD:tail.year+'-'+tail.month,
      MANTUL_READ_INDEX_TAIL_HASH:tail.hash,
      MANTUL_READ_INDEX_TAIL_VAL:String(tail.value)
    });
    state.phase = 'P2_INIT'; state.offset = 0;
    mantulBootstrapSave_(state);
  }
}

function mantulBootstrapFactInit_(state, ss, kind) {
  const isP2 = kind === 'P2';
  const stageName = isP2 ? MANTUL_BOOTSTRAP_P2_STAGE_ : MANTUL_BOOTSTRAP_P34_STAGE_;
  const headers = isP2 ? PAGE2_FACT_HEADERS_ : PAGE34_FACT_HEADERS_;
  mantulBootstrapNewSheet_(ss,stageName,headers,true);
  state.phase = isP2 ? 'P2_BUILD' : 'P34_BUILD';
  state.offset = 0; state.chunkRows = [];
  state.sourceCount = 0; state.sourceValue = 0; state.sourceCarton = 0;
  state.packedRows = 0; state.packIndex = 0;
  mantulBootstrapSave_(state);
}

function mantulBootstrapP2Step_(state, ss) {
  if (state.phase === 'P2_INIT') { mantulBootstrapFactInit_(state,ss,'P2'); return; }
  const stage = ss.getSheetByName(MANTUL_BOOTSTRAP_P2_STAGE_);
  if (!stage) throw new Error('Staging P2_OUTLET_FACT hilang.');
  if (state.phase === 'P2_BUILD') {
    if (state.offset < state.sourceRows) {
      const n = Math.min(MANTUL_BOOTSTRAP_BATCH_,state.sourceRows-state.offset);
      const incoming = page2Read_(ss.getSheetByName(MANTUL_READ_INDEX_SHEET_),state.offset+2,n);
      const grouped = new Map(); let partValue=0,partCount=0;
      incoming.forEach(r=>{
        const key=JSON.stringify(r.slice(0,14));let item=grouped.get(key);
        if(!item){item=r.slice(0,14).concat([0,0]);grouped.set(key,item);}
        item[14]+=Number(r[14])||0;item[15]+=Number(r[15])||1;
        partValue+=Number(r[14])||0;partCount+=Number(r[15])||1;
      });
      const rows=Array.from(grouped.values());
      if(rows.length){mantulBootstrapEnsureRows_(stage,state.offset+1+rows.length,PAGE2_FACT_HEADERS_.length);stage.getRange(state.offset+2,1,rows.length,PAGE2_FACT_HEADERS_.length).setValues(rows);}
      state.chunkRows.push(rows.length);
      state.sourceValue+=partValue;state.sourceCount+=partCount;state.offset+=n;
      SpreadsheetApp.flush();mantulBootstrapSave_(state);return;
    }
    if(state.sourceCount!==state.sourceRows)throw new Error('Jumlah source rows P2 tidak cocok dengan INDEX.');
    state.phase='P2_PACK_INIT';state.offset=0;state.packIndex=0;state.packedRows=0;
    mantulBootstrapSave_(state);return;
  }
  if (state.phase === 'P2_PACK_INIT') {
    mantulBootstrapNewSheet_(ss,MANTUL_BOOTSTRAP_P2_PACK_,PAGE2_FACT_HEADERS_);
    state.phase='P2_PACK';mantulBootstrapSave_(state);return;
  }
  if (state.phase === 'P2_PACK') {
    if(state.packIndex<state.chunkRows.length){
      const count=state.chunkRows[state.packIndex],sourceStart=2+state.packIndex*MANTUL_BOOTSTRAP_BATCH_;
      if(count){
        const rows=stage.getRange(sourceStart,1,count,PAGE2_FACT_HEADERS_.length).getValues();
        const pack=ss.getSheetByName(MANTUL_BOOTSTRAP_P2_PACK_);mantulBootstrapEnsureRows_(pack,state.packedRows+1+count,PAGE2_FACT_HEADERS_.length);pack.getRange(state.packedRows+2,1,count,PAGE2_FACT_HEADERS_.length).setValues(rows);
      }
      state.packedRows+=count;state.packIndex++;SpreadsheetApp.flush();mantulBootstrapSave_(state);return;
    }
    state.phase='P2_VERIFY';state.offset=0;state.verifiedValue=0;state.verifiedCount=0;
    mantulBootstrapSave_(state);return;
  }
  if(state.phase==='P2_VERIFY'){
    const pack=ss.getSheetByName(MANTUL_BOOTSTRAP_P2_PACK_);
    if(state.offset<state.packedRows){
      const n=Math.min(MANTUL_BOOTSTRAP_VERIFY_BATCH_,state.packedRows-state.offset);
      pack.getRange(state.offset+2,1,n,PAGE2_FACT_HEADERS_.length).getValues().forEach(r=>{
        state.verifiedValue+=Number(r[14])||0;state.verifiedCount+=Number(r[15])||0;
      });
      state.offset+=n;mantulBootstrapSave_(state);return;
    }
    const close=(a,b)=>Math.abs(a-b)<=Math.max(.01,Math.abs(a)*1e-10);
    if(state.verifiedCount!==state.sourceCount||!close(state.verifiedValue,state.sourceValue))throw new Error('Validasi P2_OUTLET_FACT gagal (SOURCE ROWS/VAL).');
    const packRows=state.packedRows;
    if(pack.getLastRow()!==packRows+1)throw new Error('Jumlah baris packed P2 tidak cocok.');
    mantulBootstrapPublish_(ss,pack,PAGE2_FACT_SHEET_,'P2',{
      PAGE2_FACT_STATUS:'COMPLETE',PAGE2_FACT_SOURCE_ID:ss.getId(),
      PAGE2_FACT_SOURCE_ROWS:String(state.sourceRows),PAGE2_FACT_WRITTEN:String(packRows),
      PAGE2_FACT_SOURCE_COUNT:String(state.verifiedCount),PAGE2_FACT_VAL:String(state.verifiedValue),
      PAGE2_FACT_BUILT_AT:new Date().toISOString()
    });
    const oldStage=ss.getSheetByName(MANTUL_BOOTSTRAP_P2_STAGE_);if(oldStage)ss.deleteSheet(oldStage);
    state.phase='P34_INIT';state.offset=0;state.chunkRows=[];
    mantulBootstrapSave_(state);
  }
}

function mantulBootstrapP34Step_(state, ss) {
  if(state.phase==='P34_INIT'){mantulBootstrapFactInit_(state,ss,'P34');return;}
  const stage=ss.getSheetByName(MANTUL_BOOTSTRAP_P34_STAGE_);
  if(!stage)throw new Error('Staging P34_EVENT_FACT hilang.');
  if(state.phase==='P34_BUILD'){
    if(state.offset<state.sourceRows){
      const n=Math.min(MANTUL_BOOTSTRAP_BATCH_,state.sourceRows-state.offset);
      const incoming=page34ReadRawIndex_(state.offset+2,n),grouped=new Map();
      let partCount=0,partValue=0,partCarton=0;
      incoming.rows.forEach(r=>{
        const key=JSON.stringify(r.slice(0,14).concat(r.slice(16,18)));let item=grouped.get(key);
        if(!item){item=r.slice();item[14]=0;item[15]=0;item[18]=0;grouped.set(key,item);}
        item[18]+=Number(r[18])||1;item[14]+=Number(r[14])||0;item[15]+=Number(r[15])||0;
        partCount+=Number(r[18])||1;partValue+=Number(r[14])||0;partCarton+=Number(r[15])||0;
      });
      const rows=Array.from(grouped.values());
      if(rows.length){mantulBootstrapEnsureRows_(stage,state.offset+1+rows.length,PAGE34_FACT_HEADERS_.length);stage.getRange(state.offset+2,1,rows.length,PAGE34_FACT_HEADERS_.length).setValues(rows);}
      state.chunkRows.push(rows.length);state.sourceCount+=partCount;
      state.sourceValue+=partValue;state.sourceCarton+=partCarton;state.offset+=n;
      SpreadsheetApp.flush();mantulBootstrapSave_(state);return;
    }
    if(state.sourceCount!==state.sourceRows)throw new Error('Jumlah source rows P34 tidak cocok dengan INDEX.');
    state.phase='P34_PACK_INIT';state.offset=0;state.packIndex=0;state.packedRows=0;
    mantulBootstrapSave_(state);return;
  }
  if(state.phase==='P34_PACK_INIT'){
    mantulBootstrapNewSheet_(ss,MANTUL_BOOTSTRAP_P34_PACK_,PAGE34_FACT_HEADERS_);
    state.phase='P34_PACK';mantulBootstrapSave_(state);return;
  }
  if(state.phase==='P34_PACK'){
    if(state.packIndex<state.chunkRows.length){
      const count=state.chunkRows[state.packIndex],sourceStart=2+state.packIndex*MANTUL_BOOTSTRAP_BATCH_;
      if(count){
        const rows=stage.getRange(sourceStart,1,count,PAGE34_FACT_HEADERS_.length).getValues();
        const pack=ss.getSheetByName(MANTUL_BOOTSTRAP_P34_PACK_);mantulBootstrapEnsureRows_(pack,state.packedRows+1+count,PAGE34_FACT_HEADERS_.length);pack.getRange(state.packedRows+2,1,count,PAGE34_FACT_HEADERS_.length).setValues(rows);
      }
      state.packedRows+=count;state.packIndex++;SpreadsheetApp.flush();mantulBootstrapSave_(state);return;
    }
    state.phase='P34_VERIFY';state.offset=0;state.verifiedValue=0;state.verifiedCarton=0;state.verifiedCount=0;
    mantulBootstrapSave_(state);return;
  }
  if(state.phase==='P34_VERIFY'){
    const pack=ss.getSheetByName(MANTUL_BOOTSTRAP_P34_PACK_);
    if(state.offset<state.packedRows){
      const n=Math.min(MANTUL_BOOTSTRAP_VERIFY_BATCH_,state.packedRows-state.offset);
      pack.getRange(state.offset+2,1,n,PAGE34_FACT_HEADERS_.length).getValues().forEach(r=>{
        state.verifiedCount+=Number(r[18])||0;state.verifiedValue+=Number(r[14])||0;state.verifiedCarton+=Number(r[15])||0;
      });
      state.offset+=n;mantulBootstrapSave_(state);return;
    }
    const close=(a,b)=>Math.abs(a-b)<=Math.max(.01,Math.abs(a)*1e-10);
    if(state.verifiedCount!==state.sourceCount||!close(state.verifiedValue,state.sourceValue)||!close(state.verifiedCarton,state.sourceCarton))throw new Error('Validasi P34_EVENT_FACT gagal (SOURCE ROWS/VAL/CARTON).');
    const packRows=state.packedRows;if(pack.getLastRow()!==packRows+1)throw new Error('Jumlah baris packed P34 tidak cocok.');
    mantulBootstrapPublish_(ss,pack,PAGE34_FACT_SHEET_,'P34',{
      PAGE34_FACT_STATUS:'COMPLETE',PAGE34_FACT_SOURCE_ID:ss.getId(),
      PAGE34_FACT_SOURCE_ROWS:String(state.sourceRows),PAGE34_FACT_WRITTEN:String(packRows),
      PAGE34_FACT_SOURCE_COUNT:String(state.verifiedCount),PAGE34_FACT_VAL:String(state.verifiedValue),
      PAGE34_FACT_CARTON:String(state.verifiedCarton),PAGE34_FACT_BUILT_AT:new Date().toISOString()
    });
    const oldStage=ss.getSheetByName(MANTUL_BOOTSTRAP_P34_STAGE_);if(oldStage)ss.deleteSheet(oldStage);
    state.phase='FINALIZE';mantulBootstrapSave_(state);
  }
}

function mantulRefreshContinueBootstrap_() {
  mantulBootstrapRequireRegisteredCheckpoint_();
  // refreshMantulDashboardCore_ already holds the outer REFRESH_DASHBOARD lease.
  // Trigger maintenance is therefore covered by the admitted refresh lease.
  mantulBootstrapEnsureTrigger_();
  return mantulGateRunRefreshBuildContinuation_(mantulBootstrapCheckpointExists_,function(){
    return mantulContinueDashboardBuildCore_();
  });
}

function mantulContinueDashboardBuild_() {
  return mantulGateRunBuildContinuation_('TRIGGER',mantulBootstrapCheckpointExists_,function(){
    mantulBootstrapRequireRegisteredCheckpoint_();
    return mantulContinueDashboardBuildCore_();
  });
}

function mantulContinueDashboardBuildCore_() {
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return {ok:true,status:'BUSY',message:'Bootstrap lain sedang berjalan.'};
  const started=Date.now();
  try{
    let state=mantulBootstrapLoad_();
    if(!state)return {ok:true,status:'IDLE'};
    const context=mantulBootstrapCheckSource_(state);
    while(Date.now()-started<MANTUL_BOOTSTRAP_RUNTIME_MS_){
      state=mantulBootstrapLoad_();
      if(!state)break;
      if(state.phase==='INDEX_INIT'||state.phase==='INDEX_COPY'||state.phase==='INDEX_VERIFY'){
        mantulBootstrapIndexStep_(state,context.ss,context.raw);
      }else if(state.phase.indexOf('P2_')===0){
        mantulBootstrapP2Step_(state,context.ss);
      }else if(state.phase.indexOf('P34_')===0){
        mantulBootstrapP34Step_(state,context.ss);
      }else if(state.phase==='FINALIZE'){
        const props=PropertiesService.getScriptProperties();
        const activeTail=mantulTailPartition_(context.ss.getSheetByName(MANTUL_READ_INDEX_SHEET_));
        const activePeriod=activeTail.year+'-'+String(PAGE2_MONTHS_.indexOf(activeTail.month)+1).padStart(2,'0');
        const p2Tail=mantulDiscoverFactTail_(context.ss.getSheetByName(PAGE2_FACT_SHEET_),activePeriod,15,14,null);
        const p34Tail=mantulDiscoverFactTail_(context.ss.getSheetByName(PAGE34_FACT_SHEET_),activePeriod,18,14,15);
        props.setProperties({
          MANTUL_READ_INDEX_TAIL_START:String(activeTail.startRow),
          MANTUL_READ_INDEX_TAIL_PERIOD:activePeriod,
          MANTUL_READ_INDEX_TAIL_HASH:activeTail.hash,
          MANTUL_READ_INDEX_TAIL_VAL:String(activeTail.value),
          PAGE2_FACT_TAIL_START:String(p2Tail.startRow),PAGE2_FACT_TAIL_PERIOD:p2Tail.period,
          PAGE2_FACT_TAIL_SOURCE_COUNT:String(p2Tail.sourceCount),PAGE2_FACT_TAIL_VAL:String(p2Tail.value),
          PAGE34_FACT_TAIL_START:String(p34Tail.startRow),PAGE34_FACT_TAIL_PERIOD:p34Tail.period,
          PAGE34_FACT_TAIL_SOURCE_COUNT:String(p34Tail.sourceCount),PAGE34_FACT_TAIL_VAL:String(p34Tail.value),
          PAGE34_FACT_TAIL_CARTON:String(p34Tail.carton)
        });
        const stamp=Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'dd MMM yyyy HH:mm');
        props.setProperties({SALES_LAST_UPDATED:stamp,PAGE2_RAW_UPDATED:stamp});
        props.deleteProperty('MANTUL_V2_DATA_STALE');
        // Run fallible cache/trigger cleanup while the checkpoint still exists.
        // If either operation fails, the registered BUILD session remains resumable.
        cacheDashboardData_();
        mantulBootstrapRemoveTrigger_();
        // Delete the checkpoint last: the adapter may clear BUILD only after this
        // worker returns COMPLETE and independently verifies that it is absent.
        props.deleteProperty(MANTUL_BOOTSTRAP_STATE_KEY_);
        return {ok:true,status:'COMPLETE',message:'Bootstrap INDEX, Page 2 FACT, dan Page 3/4 FACT selesai dan tervalidasi.',sourceRows:state.sourceRows,elapsedMs:Date.now()-started};
      }else{
        throw new Error('Fase bootstrap tidak dikenal: '+state.phase);
      }
    }
    state=mantulBootstrapLoad_();
    return {ok:true,status:'IN_PROGRESS',phase:state?state.phase:'FINALIZE',offset:state?state.offset:0,
      sourceRows:state?state.sourceRows:0,elapsedMs:Date.now()-started,
      message:'Batch selesai untuk sesi ini. Trigger akan melanjutkan otomatis; fungsi ini juga aman dijalankan ulang untuk resume.'};
  }catch(err){
    const props=PropertiesService.getScriptProperties();
    props.setProperty('MANTUL_BOOTSTRAP_ERROR',String(err&&err.stack||err));
    Logger.log('MANTUL BOOTSTRAP FAILED: '+(err&&err.stack||err));
    // Keep state and staging sheets for diagnosis/resume; do not delete published data.
    mantulBootstrapRemoveTrigger_();
    throw err;
  }finally{
    lock.releaseLock();
  }
}

// Trigger continuation and manual resume entry point.
/** Controlled full recovery from RAW A:Y. Rebuilds INDEX, P2 FACT and P34 FACT in resumable staging. */
function rebuildMantulAllIndexesVerified(){
 if(mantulBootstrapLoad_())throw new Error('Bootstrap sedang aktif. Periksa getMantulDashboardBuildStatus() sebelum memulai rebuild.');
 const started=mantulStartOrResumeBootstrap_(true);
 return Object.assign(started,mantulContinueDashboardBuild());
}

function mantulContinueDashboardBuild() {
  const result=mantulGateRunBuildContinuation_('MANUAL',mantulBootstrapCheckpointExists_,function(){
    mantulBootstrapRequireRegisteredCheckpoint_();
    // Trigger recreation is permitted only after the registered continuation
    // has been admitted. Gate denial leaves trigger/checkpoint untouched.
    mantulBootstrapEnsureTrigger_();
    return mantulContinueDashboardBuildCore_();
  });
  Logger.log('MANTUL BOOTSTRAP RESUME RESULT: ' + JSON.stringify(result));
  return result;
}

/**
 * Read-only audit of installable triggers visible to the executing account.
 * Does not create, update, or delete any trigger.
 * Note: Apps Script only returns triggers owned by the current account.
 */
function auditMantulProjectTriggersReadOnly() {
  const started = Date.now();
  const triggers = ScriptApp.getProjectTriggers();
  const items = triggers.map(trigger => ({
    handlerFunction: trigger.getHandlerFunction(),
    eventType: String(trigger.getEventType()),
    triggerSource: String(trigger.getTriggerSource()),
    triggerSourceId: String(trigger.getTriggerSourceId() || '')
  })).sort((a, b) =>
    (a.handlerFunction + '|' + a.eventType).localeCompare(b.handlerFunction + '|' + b.eventType)
  );
  const result = {
    ok: true,
    readOnly: true,
    visibleTriggerCount: items.length,
    note: 'Hanya trigger installable milik akun yang menjalankan fungsi ini yang terlihat.',
    triggers: items,
    elapsedMs: Date.now() - started
  };
  Logger.log('MANTUL PROJECT TRIGGER AUDIT READ-ONLY: ' + JSON.stringify(result));
  return result;
}

function getMantulDashboardBuildStatus() {
  const state=mantulBootstrapLoad_();
  const triggers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===MANTUL_BOOTSTRAP_TRIGGER_).length;
  const result=!state
    ? {ok:true,status:'IDLE',triggerCount:triggers}
    : {ok:true,status:'IN_PROGRESS',phase:state.phase,offset:state.offset||0,
       sourceRows:state.sourceRows,completedSourcePercent:state.sourceRows?Math.round((state.offset||0)/state.sourceRows*1000)/10:0,
       chunkCount:(state.chunkRows||[]).length,packedRows:state.packedRows||0,triggerCount:triggers,
       lastError:PropertiesService.getScriptProperties().getProperty('MANTUL_BOOTSTRAP_ERROR')||''};
  Logger.log('MANTUL BOOTSTRAP STATUS: ' + JSON.stringify(result));
  return result;
}

/**
 * Best-effort, non-atomic BUILD recovery snapshot.
 * Read-only: inspects Script Properties, gate records, visible triggers and sheet metadata.
 * It never creates/deletes triggers, writes properties, or modifies sheets.
 */
function auditMantulBuildRecoverySnapshotReadOnly() {
  const result={
    readOnly:true,bestEffort:true,nonAtomic:true,
    capturedAt:new Date().toISOString(),
    classification:'NEEDS_MANUAL_REVIEW',
    decision:{safeToResume:false,safeToReconcile:false},
    checkpoint:null,buildSession:null,gate:null,triggers:null,
    stagingInventory:[],diagnosticErrors:[]
  };
  let ss=null,state=null,checkpointValid=false,sourceMatches=false,phaseKnown=false,stagingConsistent=false;
  try {
    state=mantulBootstrapLoad_();
    checkpointValid=!state||!!(state&&typeof state==='object'&&!Array.isArray(state));
    result.checkpoint=state?{
      exists:true,valid:checkpointValid,phase:String(state.phase||''),
      sourceIdMatchesActiveSpreadsheet:false,sourceRows:Number(state.sourceRows)||0,
      sourceLastRow:Number(state.sourceLastRow)||0,offset:Number(state.offset)||0,
      lastError:(PropertiesService.getScriptProperties().getProperty('MANTUL_BOOTSTRAP_ERROR')||'').slice(0,1800)
    }:{exists:false};
  } catch(err) {
    result.diagnosticErrors.push('CHECKPOINT_READ: '+String(err&&err.message||err));
    result.checkpoint={exists:'UNKNOWN',valid:false};
  }
  try {
    ss=getDatabase_();
    if(state){
      sourceMatches=state.sourceId===ss.getId();
      const phases=['INDEX_INIT','INDEX_COPY','INDEX_VERIFY','P2_INIT','P2_BUILD','P2_PACK_INIT','P2_PACK','P2_VERIFY',
        'P34_INIT','P34_BUILD','P34_PACK_INIT','P34_PACK','P34_VERIFY','FINALIZE'];
      phaseKnown=phases.indexOf(String(state.phase||''))>=0;
      result.checkpoint.sourceIdMatchesActiveSpreadsheet=sourceMatches;
      result.checkpoint.phaseKnown=phaseKnown;
    } else {
      sourceMatches=true;phaseKnown=true;
    }
    const inventoryNames=[MANTUL_BOOTSTRAP_INDEX_STAGE_,MANTUL_BOOTSTRAP_P2_STAGE_,MANTUL_BOOTSTRAP_P2_PACK_,
      MANTUL_BOOTSTRAP_P34_STAGE_,MANTUL_BOOTSTRAP_P34_PACK_];
    const inventory={};
    inventoryNames.forEach(name=>{
      const sh=ss.getSheetByName(name);
      const item=sh?{name:name,exists:true,sheetId:sh.getSheetId(),lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn()}:
        {name:name,exists:false};
      result.stagingInventory.push(item);inventory[name]=!!sh;
    });
    if(!state) {
      // IDLE is valid only when no orphan staging/pack sheet remains.
      stagingConsistent=inventoryNames.every(name=>!inventory[name]);
    } else {
      const phase=String(state.phase||'');
      const needsIndex=phase==='INDEX_COPY'||phase==='INDEX_VERIFY';
      const needsP2=phase==='P2_BUILD'||phase==='P2_PACK_INIT'||phase==='P2_PACK'||phase==='P2_VERIFY';
      const needsP2Pack=phase==='P2_PACK'||phase==='P2_VERIFY';
      const needsP34=phase==='P34_BUILD'||phase==='P34_PACK_INIT'||phase==='P34_PACK'||phase==='P34_VERIFY';
      const needsP34Pack=phase==='P34_PACK'||phase==='P34_VERIFY';
      stagingConsistent=phaseKnown&&(!needsIndex||inventory[MANTUL_BOOTSTRAP_INDEX_STAGE_])&&
        (!needsP2||inventory[MANTUL_BOOTSTRAP_P2_STAGE_])&&(!needsP2Pack||inventory[MANTUL_BOOTSTRAP_P2_PACK_])&&
        (!needsP34||inventory[MANTUL_BOOTSTRAP_P34_STAGE_])&&(!needsP34Pack||inventory[MANTUL_BOOTSTRAP_P34_PACK_]);
    }
  } catch(err) {
    result.diagnosticErrors.push('SPREADSHEET_OR_STAGING_READ: '+String(err&&err.message||err));
  }
  try {
    const gate=mantulGateStatus_();
    result.gate={
      phase:gate.phase,activeLeases:gate.activeLeases,activeImportSessions:gate.activeImportSessions,
      leases:(gate.leases||[]).map(x=>({id:x.id,kind:x.kind,startedAt:x.startedAt,importType:x.importType||''})),
      sessions:(gate.sessions||[]).map(x=>({type:x.type,status:x.status,kind:x.kind||'',startedAt:x.startedAt}))
    };
    const build=(gate.sessions||[]).filter(x=>x.type==='BUILD');
    if(build.length===1)result.buildSession={status:build[0].status,kind:build[0].kind||'',startedAt:build[0].startedAt};
    else if(build.length===0)result.buildSession={status:'MISSING'};
    else {result.buildSession={status:'INVALID',count:build.length};result.diagnosticErrors.push('MULTIPLE_BUILD_SESSION_RECORDS');}
  } catch(err) {
    result.diagnosticErrors.push('GATE_STATUS_READ: '+String(err&&err.message||err));
    result.buildSession={status:'UNKNOWN'};
  }
  try {
    const visible=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===MANTUL_BOOTSTRAP_TRIGGER_);
    result.triggers={visibleBootstrapCount:visible.length,scope:'current executing account only'};
  } catch(err) {
    result.diagnosticErrors.push('TRIGGER_READ: '+String(err&&err.message||err));
  }
  result.stagingConsistent=stagingConsistent;
  const classification=mantulClassifyBuildRecovery_({
    checkpointExists:!!(result.checkpoint&&result.checkpoint.exists===true),
    checkpointValid:checkpointValid,sourceMatches:sourceMatches,phaseKnown:phaseKnown,
    stagingConsistent:stagingConsistent,
    buildSessionStatus:result.buildSession&&result.buildSession.status||'UNKNOWN',
    activeLeases:result.gate&&result.gate.activeLeases,
    triggerCount:result.triggers&&result.triggers.visibleBootstrapCount,
    diagnosticErrors:result.diagnosticErrors
  });
  result.classification=classification.classification;
  result.decision={safeToResume:classification.safeToResume,safeToReconcile:classification.safeToReconcile,
    note:'Classification is diagnostic only; it does not authorize resume, cleanup, reconciliation, or gate opening.'};
  Logger.log('MANTUL BUILD RECOVERY SNAPSHOT READ-ONLY: '+JSON.stringify(result));
  return result;
}

/**
 * Read-only diagnostic for an interrupted Mantul bootstrap.
 * Does not clear, create, rename, delete, or write any sheet/property/trigger.
 * Run manually from Apps Script and inspect the execution log.
 */
function auditMantulBootstrapCheckpointReadOnly() {
  const props = PropertiesService.getScriptProperties();
  const state = mantulBootstrapLoad_();
  const ss = getDatabase_();
  const names = [
    RAW_DATA_SHEET_NAME,
    MANTUL_READ_INDEX_SHEET_,
    PAGE2_FACT_SHEET_,
    PAGE34_FACT_SHEET_,
    MANTUL_BOOTSTRAP_INDEX_STAGE_,
    MANTUL_BOOTSTRAP_P2_STAGE_,
    MANTUL_BOOTSTRAP_P2_PACK_,
    MANTUL_BOOTSTRAP_P34_STAGE_,
    MANTUL_BOOTSTRAP_P34_PACK_
  ];
  const sheets = names.map(name => {
    try {
      const sh = ss.getSheetByName(name);
      if (!sh) return {name:name, exists:false};
      return {
        name:name,
        exists:true,
        sheetId:sh.getSheetId(),
        lastRow:sh.getLastRow(),
        lastColumn:sh.getLastColumn(),
        maxRows:sh.getMaxRows(),
        maxColumns:sh.getMaxColumns(),
        hidden:sh.isSheetHidden()
      };
    } catch (err) {
      return {name:name, inspectionError:String(err && err.message || err)};
    }
  });
  const triggers = ScriptApp.getProjectTriggers().map(t => ({
    handler:t.getHandlerFunction(),
    eventType:String(t.getEventType())
  }));
  const result = {
    readOnly:true,
    spreadsheetName:ss.getName(),
    checkpoint:state ? {
      version:state.version,
      phase:state.phase,
      offset:state.offset || 0,
      sourceRows:state.sourceRows || 0,
      chunkCount:(state.chunkRows || []).length,
      packedRows:state.packedRows || 0,
      packIndex:state.packIndex || 0,
      sourceCount:state.sourceCount || 0,
      sourceValue:state.sourceValue || 0,
      sourceIdMatchesActiveSpreadsheet:state.sourceId === ss.getId()
    } : null,
    properties:{
      readIndexStatus:props.getProperty('MANTUL_READ_INDEX_STATUS') || '',
      page2FactStatus:props.getProperty('PAGE2_FACT_STATUS') || '',
      page34FactStatus:props.getProperty('PAGE34_FACT_STATUS') || '',
      lastError:(props.getProperty('MANTUL_BOOTSTRAP_ERROR') || '').slice(0,1800)
    },
    triggers:triggers,
    sheets:sheets
  };
  Logger.log('MANTUL BOOTSTRAP READ-ONLY AUDIT: ' + JSON.stringify(result));
  return result;
}


/**
 * AUDIT READ-ONLY COMPACT: monthly parity for RAW, INDEX, P2 and P34.
 * Reads each sheet in contiguous batches and logs only compact monthly deltas.
 * Does not write sheets, Script Properties, cache, or triggers.
 */
function auditMantulDashboardSyncCompact() {
  const started = Date.now();
  const ss = getDatabase_();
  const specs = [
    {name: RAW_DATA_SHEET_NAME, valueCol: 13, countCol: 0},
    {name: MANTUL_READ_INDEX_SHEET_, valueCol: 13, countCol: 0},
    {name: 'P2_OUTLET_FACT', valueCol: 15, countCol: 16},
    {name: 'P34_EVENT_FACT', valueCol: 15, countCol: 19}
  ];

  function summarize(spec) {
    const sh = ss.getSheetByName(spec.name);
    if (!sh) return {exists:false, physicalRows:0, sourceRows:0, totalValue:0, byMonth:{}};
    const last = spec.name === RAW_DATA_SHEET_NAME ? mantulRawLastDataRow_(sh) : sh.getLastRow();
    const out = {exists:true, physicalRows:Math.max(0,last-1), sourceRows:0, totalValue:0, byMonth:{}};
    const width = Math.max(3,spec.valueCol,spec.countCol);
    const batch = 10000;
    for (let start=2; start<=last; start+=batch) {
      const n = Math.min(batch,last-start+1);
      const rows = sh.getRange(start,1,n,width).getValues();
      for (let i=0; i<n; i++) {
        const y = String(Number(rows[i][0]) || rows[i][0] || '').trim();
        const m = page2Month_(rows[i][1]);
        const d = page2Day_(rows[i][2]);
        const v = Number(rows[i][spec.valueCol-1]) || 0;
        const c = spec.countCol ? (Number(rows[i][spec.countCol-1]) || 0) : 1;
        out.totalValue += v;
        out.sourceRows += c;
        if (!y || !m) continue;
        const key = y + '-' + String(PAGE2_MONTHS_.indexOf(m)+1).padStart(2,'0');
        if (!out.byMonth[key]) out.byMonth[key] = {rows:0,value:0,latestDate:''};
        out.byMonth[key].rows += c;
        out.byMonth[key].value += v;
        const date = page2Date_(y,m,d);
        if (date && date > out.byMonth[key].latestDate) out.byMonth[key].latestDate = date;
      }
    }
    return out;
  }

  const data = {};
  specs.forEach(spec => { data[spec.name] = summarize(spec); });
  const rawName = RAW_DATA_SHEET_NAME;
  const indexName = MANTUL_READ_INDEX_SHEET_;
  const p2Name = 'P2_OUTLET_FACT';
  const p34Name = 'P34_EVENT_FACT';
  const keys = Object.keys(data[rawName].byMonth).sort();
  const monthly = keys.map(key => {
    const base = data[rawName].byMonth[key];
    const row = {month:key, rawRows:base.rows, rawValue:base.value};
    [indexName,p2Name,p34Name].forEach(name => {
      const x = data[name].byMonth[key] || {rows:0,value:0};
      row[name] = {
        rows:x.rows,
        rowDelta:x.rows-base.rows,
        valueDelta:Math.round((x.value-base.value)*100)/100
      };
    });
    row.status = [indexName,p2Name,p34Name].every(name =>
      row[name].rowDelta === 0 && Math.abs(row[name].valueDelta) <= 0.01
    ) ? 'MATCH' : 'MISMATCH';
    return row;
  });
  const report = {
    ok:true,
    readOnly:true,
    elapsedMs:Date.now()-started,
    sourceRows:data[rawName].sourceRows,
    totalValue:Math.round(data[rawName].totalValue*100)/100,
    latestDate:Object.keys(data[rawName].byMonth).sort().map(k=>data[rawName].byMonth[k].latestDate).filter(Boolean).sort().pop() || '',
    sheets:Object.fromEntries(specs.map(s=>[s.name,{
      exists:data[s.name].exists,
      physicalRows:data[s.name].physicalRows,
      sourceRows:data[s.name].sourceRows,
      totalValue:Math.round(data[s.name].totalValue*100)/100
    }])),
    monthly:monthly,
    allMonthsMatch:monthly.length>0 && monthly.every(x=>x.status==='MATCH')
  };
  Logger.log('MANTUL COMPACT SYNC AUDIT ' + JSON.stringify(report));
  return report;
}


/**
 * Read-only audit of aggregate FACT grain uniqueness.
 * Uses exactly the grouping keys used by the bootstrap builders:
 * P2: A:N; P34: A:N + Q:R.
 * Does not write sheets, properties, cache, or triggers.
 */
function auditMantulFactGrainReadOnly() {
  const started = Date.now();
  const ss = getDatabase_();
  const specs = [
    {name:PAGE2_FACT_SHEET_,width:PAGE2_FACT_HEADERS_.length,headers:PAGE2_FACT_HEADERS_,
      keyIndexes:Array.from({length:14},(_,i)=>i),valueIndex:14,countIndex:15},
    {name:PAGE34_FACT_SHEET_,width:PAGE34_FACT_HEADERS_.length,headers:PAGE34_FACT_HEADERS_,
      keyIndexes:Array.from({length:14},(_,i)=>i).concat([16,17]),valueIndex:14,countIndex:18,cartonIndex:15}
  ];

  function hashKey_(value) {
    let hash=2166136261;
    for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}
    return ('00000000'+(hash>>>0).toString(16)).slice(-8);
  }

  function auditSheet_(spec) {
    const sheet=ss.getSheetByName(spec.name);
    if(!sheet)return {exists:false,sheet:spec.name};
    const lastRow=sheet.getLastRow();
    const headerValues=sheet.getRange(1,1,1,spec.width).getDisplayValues()[0];
    const expectedHeaders=spec.headers.map(page2HeaderKey_);
    const actualHeaders=headerValues.map(page2HeaderKey_);
    const headerDifferences=[];
    for(let i=0;i<spec.width;i++){
      if(actualHeaders[i]!==expectedHeaders[i])headerDifferences.push({column:i+1,expected:String(spec.headers[i]),actual:String(headerValues[i])});
    }

    const seen=new Map(),samples=[];
    let uniqueKeys=0,duplicateKeyGroups=0,duplicateExtraRows=0;
    let sourceRows=0,totalValue=0,totalCarton=0,invalidSourceCountRows=0,cumulativeSourceRows=0;
    const batchSize=2000;
    for(let start=2;start<=lastRow;start+=batchSize){
      const count=Math.min(batchSize,lastRow-start+1);
      const rows=sheet.getRange(start,1,count,spec.width).getValues();
      for(let i=0;i<rows.length;i++){
        const row=rows[i],key=JSON.stringify(spec.keyIndexes.map(index=>row[index]));
        const countValue=Number(row[spec.countIndex]);
        const representedRows=isFinite(countValue)&&countValue>0?countValue:0;
        const value=Number(row[spec.valueIndex])||0;
        const carton=spec.cartonIndex===undefined?0:(Number(row[spec.cartonIndex])||0);
        const factRow=start+i;
        const inferredBatch=Math.floor(cumulativeSourceRows/MANTUL_BOOTSTRAP_BATCH_);
        if(!representedRows)invalidSourceCountRows++;
        sourceRows+=representedRows;totalValue+=value;totalCarton+=carton;
        const previous=seen.get(key);
        if(previous){
          previous.occurrences++;duplicateExtraRows++;
          if(previous.occurrences===2)duplicateKeyGroups++;
          if(samples.length<20)samples.push({
            keyHash:hashKey_(key),firstFactRow:previous.firstFactRow,repeatedFactRow:factRow,
            firstInferredBatch:previous.inferredBatch,repeatedInferredBatch:inferredBatch,
            likelyAcrossBootstrapBatches:previous.inferredBatch!==inferredBatch,
            firstSourceRows:previous.representedRows,repeatedSourceRows:representedRows,
            firstValue:previous.value,repeatedValue:value
          });
        }else{
          seen.set(key,{firstFactRow:factRow,inferredBatch:inferredBatch,representedRows:representedRows,value:value,occurrences:1});
          uniqueKeys++;
        }
        cumulativeSourceRows+=representedRows;
      }
    }
    return {
      exists:true,sheet:spec.name,physicalRows:Math.max(0,lastRow-1),uniqueKeys,
      duplicateKeyGroups,duplicateExtraRows,sourceRows,
      totalValue:Math.round(totalValue*100)/100,
      totalCarton:spec.cartonIndex===undefined?null:Math.round(totalCarton*100)/100,
      invalidSourceCountRows,headerOk:headerDifferences.length===0,headerDifferences,sampleDuplicates:samples
    };
  }

  const reports=specs.map(auditSheet_);
  const allExist=reports.every(x=>x.exists);
  const headersOk=allExist&&reports.every(x=>x.headerOk);
  const report={
    ok:allExist&&headersOk,readOnly:true,audit:'FACT_GRAIN_UNIQUENESS',
    bootstrapBatchSize:MANTUL_BOOTSTRAP_BATCH_,elapsedMs:Date.now()-started,
    noDuplicateKeys:allExist&&reports.every(x=>x.duplicateKeyGroups===0&&x.duplicateExtraRows===0),
    headersOk,facts:reports,
    note:'Batch ID diinferensikan dari akumulasi SOURCE ROWS dalam urutan FACT hasil packing. Duplikasi dihitung memakai key penuh, bukan hash.'
  };
  Logger.log('MANTUL FACT GRAIN AUDIT READ-ONLY: '+JSON.stringify(report));
  return report;
}


/**
 * Read-only detail audit for duplicate FACT keys and duplicate SKU master keys.
 * Does not write sheets, properties, cache, or triggers.
 * Returns bounded samples with actual key values so duplicate groups can be classified.
 */
function auditMantulDuplicateDetailReadOnly() {
  const started=Date.now(),ss=getDatabase_(),sampleLimit=30,batchSize=2000;
  const norm=v=>page2Key_(v);
  function auditFact_(sheetName,keyIndexes,valueIndex,countIndex,cartonIndex) {
    const sh=ss.getSheetByName(sheetName);
    if(!sh||sh.getLastRow()<2)return {sheet:sheetName,exists:!!sh,duplicateGroups:0,duplicateExtraRows:0,samples:[]};
    const width=sh.getLastColumn(),headers=sh.getRange(1,1,1,width).getDisplayValues()[0];
    const seen=new Map();let duplicateGroups=0,duplicateExtraRows=0;
    for(let start=2;start<=sh.getLastRow();start+=batchSize){
      const n=Math.min(batchSize,sh.getLastRow()-start+1),rows=sh.getRange(start,1,n,width).getValues();
      rows.forEach((r,i)=>{
        const keyValues=keyIndexes.map(ix=>r[ix]),key=JSON.stringify(keyValues);
        const rec=seen.get(key),value=Number(r[valueIndex])||0,count=Number(r[countIndex])||0,carton=cartonIndex==null?0:(Number(r[cartonIndex])||0);
        if(!rec)seen.set(key,{keyValues,firstRow:start+i,occurrences:1,sourceRows:count,value:value,carton:carton,firstHeaders:headers});
        else {
          rec.occurrences++;rec.sourceRows+=count;rec.value+=value;rec.carton+=carton;
          duplicateExtraRows++;
          if(rec.occurrences===2)duplicateGroups++;
          if(!rec.samples)rec.samples=[];
          if(rec.samples.length<sampleLimit)rec.samples.push({row:start+i,sourceRows:count,value:value,carton:carton});
        }
      });
    }
    const samples=[];
    seen.forEach(rec=>{
      if(rec.occurrences>1&&samples.length<sampleLimit){
        const key={};keyIndexes.forEach((ix,j)=>key[headers[ix]||('COL_'+(ix+1))]=rec.keyValues[j]);
        samples.push({key:key,firstRow:rec.firstRow,occurrences:rec.occurrences,totalSourceRows:rec.sourceRows,totalValue:Math.round(rec.value*100)/100,totalCarton:cartonIndex==null?null:Math.round(rec.carton*100)/100,repeatedRows:rec.samples||[]});
      }
    });
    return {sheet:sheetName,exists:true,physicalRows:sh.getLastRow()-1,duplicateGroups,duplicateExtraRows,samples:samples};
  }
  const p2=auditFact_('P2_OUTLET_FACT',Array.from({length:14},(_,i)=>i),14,15,null);
  const p34=auditFact_('P34_EVENT_FACT',Array.from({length:14},(_,i)=>i).concat([16,17]),14,18,15);

  const sku=ss.getSheetByName(SKU_SHEET_NAME);
  let skuReport={exists:!!sku,duplicateGroups:0,samples:[]};
  if(sku&&sku.getLastRow()>1){
    const width=sku.getLastColumn(),headers=sku.getRange(1,1,1,width).getDisplayValues()[0].map(v=>String(v||'').trim());
    const find=aliases=>{for(let i=0;i<aliases.length;i++){const at=headers.findIndex(h=>norm(h)===norm(aliases[i]));if(at>=0)return at;}return -1;};
    const keyIndex=find(['SKU','PRODUCT_DESC']);
    if(keyIndex>=0){
      const groups=new Map();
      for(let start=2;start<=sku.getLastRow();start+=batchSize){
        const n=Math.min(batchSize,sku.getLastRow()-start+1),rows=sku.getRange(start,1,n,width).getDisplayValues();
        rows.forEach((r,i)=>{
          const key=norm(r[keyIndex]);if(!key)return;
          let g=groups.get(key);if(!g){g={key:r[keyIndex],rows:[]};groups.set(key,g);}
          if(g.rows.length<sampleLimit)g.rows.push({row:start+i+0,values:Object.fromEntries(headers.map((h,j)=>[h||('COL_'+(j+1)),r[j]]))});
          else g.count=(g.count||sampleLimit)+1;
        });
      }
      const samples=[];
      groups.forEach(g=>{if((g.rows.length+(g.count?g.count-sampleLimit:0))>1){skuReport.duplicateGroups++;if(samples.length<sampleLimit)samples.push({sku:g.key,rows:g.rows,additionalRows:g.count?g.count-sampleLimit:0});}});
      skuReport={exists:true,rows:sku.getLastRow()-1,keyHeader:headers[keyIndex],duplicateGroups:skuReport.duplicateGroups,samples:samples};
    }else skuReport={exists:true,rows:sku.getLastRow()-1,error:'SKU/PRODUCT_DESC header not found',headers:headers};
  }
  const report={ok:true,readOnly:true,elapsedMs:Date.now()-started,facts:[p2,p34],skuMaster:skuReport,note:'No data was changed. Samples expose actual FACT key fields and SKU master rows for classification.'};
  Logger.log('MANTUL DUPLICATE DETAIL AUDIT READ-ONLY: '+JSON.stringify(report));
  return report;
}


/**
 * Read-only Page 4 SKU identity audit.
 * Compares RAW NAMA ITEM (E) with canonical SKU (Y) in P2_EVENT_INDEX
 * and summarizes full-key duplicates in P34_EVENT_FACT. No writes.
 */
function auditMantulPage4SkuIdentityReadOnly() {
  const started=Date.now(),ss=getDatabase_();
  const index=ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  const fact=ss.getSheetByName(PAGE34_FACT_SHEET_);
  if(!index||index.getLastRow()<2)throw new Error('P2_EVENT_INDEX belum tersedia.');
  if(!fact||fact.getLastRow()<2)throw new Error('P34_EVENT_FACT belum tersedia.');
  const headers=index.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0].map(page2HeaderKey_);
  const itemIndex=headers.indexOf(page2HeaderKey_('NAMA ITEM'));
  const skuIndex=headers.indexOf(page2HeaderKey_('SKU'));
  if(itemIndex<0||skuIndex<0)throw new Error('Header NAMA ITEM/SKU tidak ditemukan di P2_EVENT_INDEX.');
  let rows=0,itemBlank=0,skuBlank=0,bothBlank=0,exactMatch=0,different=0;
  const pairSamples=[],pairCounts=new Map(),batch=5000;
  for(let start=2;start<=index.getLastRow();start+=batch){
    const n=Math.min(batch,index.getLastRow()-start+1);
    const items=index.getRange(start,itemIndex+1,n,1).getDisplayValues();
    const skus=index.getRange(start,skuIndex+1,n,1).getDisplayValues();
    for(let i=0;i<n;i++){
      const item=String(items[i][0]||'').trim(),sku=String(skus[i][0]||'').trim();
      const ik=page2Key_(item),sk=page2Key_(sku);
      rows++;
      if(!ik)itemBlank++;if(!sk)skuBlank++;if(!ik&&!sk)bothBlank++;
      if(ik&&sk&&ik===sk)exactMatch++;
      else if(ik&&sk){different++;const pair=JSON.stringify([item,sku]);pairCounts.set(pair,(pairCounts.get(pair)||0)+1);if(pairSamples.length<12)pairSamples.push({sourceRow:start+i,namaItem:item,sku:sku});}
    }
  }
  const duplicateMap=new Map(),factSamples=[];
  let duplicateGroups=0,duplicateExtraRows=0,factRows=0;
  for(let start=2;start<=fact.getLastRow();start+=2000){
    const n=Math.min(2000,fact.getLastRow()-start+1),values=fact.getRange(start,1,n,PAGE34_FACT_HEADERS_.length).getValues();
    for(let i=0;i<values.length;i++){
      const r=values[i],key=JSON.stringify(r.slice(0,14).concat([r[16],r[17]])),rowNo=start+i;
      factRows++;
      const prev=duplicateMap.get(key);
      if(prev){prev.count++;prev.rows.push(rowNo);prev.sourceRows+=Number(r[18])||0;prev.value+=Number(r[14])||0;prev.carton+=Number(r[15])||0;duplicateExtraRows++;
        if(prev.count===2)duplicateGroups++;
      }else duplicateMap.set(key,{count:1,rows:[rowNo],sourceRows:Number(r[18])||0,value:Number(r[14])||0,carton:Number(r[15])||0,key:r.slice(0,14).concat([r[16],r[17]])});
    }
  }
  duplicateMap.forEach(v=>{if(v.count>1&&factSamples.length<8)factSamples.push({key:v.key,occurrences:v.count,rows:v.rows.slice(0,5),sourceRows:v.sourceRows,value:v.value,carton:v.carton});});
  const report={ok:true,readOnly:true,elapsedMs:Date.now()-started,
    skuIdentity:{source:'P2_EVENT_INDEX',namaItemColumn:'E',skuColumn:'Y',rows,itemBlank,skuBlank,bothBlank,exactMatch,different,pairSamples},
    p34:{physicalRows:factRows,duplicateGroups,duplicateExtraRows,samples:factSamples},
    rule:'Page 4 FACT grain currently uses canonical SKU from RAW column Y; KODE ITEM column D is not part of the key. This audit does not modify data.'};
  Logger.log('MANTUL PAGE4 SKU IDENTITY AUDIT READ-ONLY: '+JSON.stringify(report));
  return report;
}


/**
 * Compact read-only audit for Page 4 canonical SKU and SKU master conflicts.
 * No writes to spreadsheet, properties, cache, or triggers.
 */
function auditMantulPage4SkuMasterCompactReadOnly() {
  const started=Date.now(),ss=getDatabase_();
  const index=ss.getSheetByName(MANTUL_READ_INDEX_SHEET_),master=ss.getSheetByName(SKU_SHEET_NAME);
  if(!index||index.getLastRow()<2)throw new Error('P2_EVENT_INDEX belum tersedia.');
  if(!master||master.getLastRow()<2)throw new Error('SKU master belum tersedia.');
  const ih=index.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0].map(page2HeaderKey_);
  const itemCol=ih.indexOf(page2HeaderKey_('NAMA ITEM'))+1,skuCol=ih.indexOf(page2HeaderKey_('SKU'))+1;
  if(!itemCol||!skuCol)throw new Error('Kolom NAMA ITEM/SKU tidak ditemukan.');
  const pairCounts=new Map(),batch=5000;
  for(let start=2;start<=index.getLastRow();start+=batch){
    const n=Math.min(batch,index.getLastRow()-start+1),items=index.getRange(start,itemCol,n,1).getDisplayValues(),skus=index.getRange(start,skuCol,n,1).getDisplayValues();
    for(let i=0;i<n;i++){
      const item=String(items[i][0]||'').trim(),sku=String(skus[i][0]||'').trim();
      if(!item||!sku||page2Key_(item)===page2Key_(sku))continue;
      const k=JSON.stringify([item,sku]),v=pairCounts.get(k)||{namaItem:item,sku:sku,count:0};
      v.count++;pairCounts.set(k,v);
    }
  }
  const topPairs=Array.from(pairCounts.values()).sort((a,b)=>b.count-a.count).slice(0,15);
  const headers=master.getRange(1,1,1,master.getLastColumn()).getDisplayValues()[0].map(v=>String(v||'').trim());
  const norm=h=>page2Key_(h),find=aliases=>{for(const a of aliases){const x=headers.findIndex(h=>norm(h)===norm(a));if(x>=0)return x;}return -1;};
  const keyCol=find(['SKU','PRODUCT_DESC']),brandCol=find(['BRAND']),subbrandCol=find(['SUB_BRAND','SUB BRAND','SUBBRAND']),categoryCol=find(['CATEGORY']);
  if(keyCol<0)throw new Error('Kolom SKU/PRODUCT_DESC tidak ditemukan di master.');
  const groups=new Map();
  for(let start=2;start<=master.getLastRow();start+=1000){
    const n=Math.min(1000,master.getLastRow()-start+1),rows=master.getRange(start,1,n,master.getLastColumn()).getDisplayValues();
    rows.forEach((r,i)=>{
      const key=page2Key_(r[keyCol]);if(!key)return;
      let g=groups.get(key);if(!g){g={sku:r[keyCol],rows:[],brand:new Set(),subbrand:new Set(),category:new Set()};groups.set(key,g);}
      g.rows.push(start+i);
      if(brandCol>=0&&r[brandCol])g.brand.add(r[brandCol].trim());
      if(subbrandCol>=0&&r[subbrandCol])g.subbrand.add(r[subbrandCol].trim());
      if(categoryCol>=0&&r[categoryCol])g.category.add(r[categoryCol].trim());
    });
  }
  const duplicate=Array.from(groups.values()).filter(g=>g.rows.length>1);
  const conflict=duplicate.filter(g=>g.brand.size>1||g.subbrand.size>1||g.category.size>1);
  const report={ok:true,readOnly:true,elapsedMs:Date.now()-started,
    skuMapping:{distinctDifferentPairs:pairCounts.size,topDifferentPairs:topPairs},
    skuMaster:{rows:master.getLastRow()-1,distinctKeys:groups.size,duplicateKeys:duplicate.length,
      duplicateExtraRows:duplicate.reduce((s,g)=>s+g.rows.length-1,0),conflictingAttributeKeys:conflict.length,
      conflictSamples:conflict.slice(0,12).map(g=>({sku:g.sku,rows:g.rows.slice(0,8),brand:Array.from(g.brand),subbrand:Array.from(g.subbrand),category:Array.from(g.category)})),
      duplicateSamples:duplicate.slice(0,8).map(g=>({sku:g.sku,rows:g.rows.slice(0,8)}))}};
  Logger.log('MANTUL PAGE4 SKU MASTER COMPACT AUDIT READ-ONLY: '+JSON.stringify(report));
  return report;
}


/**
 * Read-only resolution audit for the two SKU master keys with conflicting
 * SUB_BRAND values. Compares source FACT attributes with every matching
 * master row; does not modify sheets, properties, cache, or triggers.
 */
function auditMantulPage4SkuAttributeResolutionReadOnly() {
  const started=Date.now(),ss=getDatabase_();
  const targets=['BEJO ANAK JAHE MERAH 12S','BEJO JAHE MERAH HERBAL 12 SC'];
  const wanted=new Set(targets.map(page2Key_));
  const source=page34ReadEventIndex_(),sourceMap=new Map();
  source.rows.forEach((r,i)=>{
    const sku=page2Text_(r[16]),key=page2Key_(sku);
    if(!wanted.has(key))return;
    let g=sourceMap.get(key);
    if(!g){g={sku:sku,rows:0,sourceRows:0,value:0,carton:0,brand:new Set(),subbrand:new Set(),category:new Set()};sourceMap.set(key,g);}
    g.rows++;g.sourceRows+=Number(r[18])||1;g.value+=Number(r[14])||0;g.carton+=Number(r[15])||0;
    [['brand',r[7]],['subbrand',r[8]],['category',r[9]]].forEach(([k,v])=>{const x=page2Text_(v);if(x)g[k].add(x);});
  });
  const master=ss.getSheetByName(SKU_SHEET_NAME);
  if(!master||master.getLastRow()<2)throw new Error('SKU master belum tersedia.');
  const headers=master.getRange(1,1,1,master.getLastColumn()).getDisplayValues()[0].map(v=>String(v||'').trim());
  const find=aliases=>{for(const a of aliases){const i=headers.findIndex(h=>page2Key_(h)===page2Key_(a));if(i>=0)return i;}return -1;};
  const keyCol=find(['SKU','PRODUCT_DESC']);
  if(keyCol<0)throw new Error('Kolom SKU/PRODUCT_DESC tidak ditemukan di master.');
  const masterRows=[];
  for(let start=2;start<=master.getLastRow();start+=500){
    const n=Math.min(500,master.getLastRow()-start+1),values=master.getRange(start,1,n,master.getLastColumn()).getDisplayValues();
    values.forEach((row,i)=>{if(wanted.has(page2Key_(row[keyCol])))masterRows.push({row:start+i,values:row});});
  }
  const report={ok:true,readOnly:true,elapsedMs:Date.now()-started,source:source.source,
    sourceAttributes:targets.map(name=>{
      const g=sourceMap.get(page2Key_(name));
      return g?{sku:g.sku,physicalRows:g.rows,sourceRows:g.sourceRows,value:g.value,carton:g.carton,
        brand:Array.from(g.brand),subbrand:Array.from(g.subbrand),category:Array.from(g.category)}:
        {sku:name,physicalRows:0,sourceRows:0,brand:[],subbrand:[],category:[]};
    }),
    masterHeaders:headers,masterRows:masterRows};
  Logger.log('MANTUL PAGE4 SKU ATTRIBUTE RESOLUTION AUDIT READ-ONLY: '+JSON.stringify(report));
  return report;
}


/**
 * Read-only trace for conflicting Page 4 SKU subbrands.
 * Traces canonical SKU (Y) to transaction ITEM_CODE (D), source SUB BRAND (F),
 * and SKU master ITEM_CODE -> SUB_BRAND. No sheet/property/cache/trigger writes.
 */
function auditMantulPage4SkuItemCodeSubbrandReadOnly() {
  const started=Date.now(),ss=getDatabase_();
  const index=ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  const master=ss.getSheetByName(SKU_SHEET_NAME);
  if(!index||index.getLastRow()<2)throw new Error('P2_EVENT_INDEX belum tersedia.');
  if(!master||master.getLastRow()<2)throw new Error('SKU master belum tersedia.');

  const targets=['BEJO ANAK JAHE MERAH 12S','BEJO JAHE MERAH HERBAL 12 SC'];
  const wanted=new Set(targets.map(page2Key_));
  const headers=index.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0].map(page2HeaderKey_);
  const col=name=>headers.indexOf(page2HeaderKey_(name));
  const skuCol=col('SKU'),codeCol=col('KODE ITEM'),itemCol=col('NAMA ITEM');
  const subbrandCol=col('SUB BRAND'),brandCol=col('BRAND'),categoryCol=col('CATEGORY');
  const valueCol=col('VAL'),cartonCol=col('CARTON'),qtyCol=col('QTY');
  if([skuCol,codeCol,itemCol,subbrandCol,brandCol,categoryCol,valueCol,cartonCol,qtyCol].some(x=>x<0))
    throw new Error('Header sumber untuk audit SKU/ITEM_CODE/SUB BRAND tidak lengkap.');

  const masterHeaders=master.getRange(1,1,1,master.getLastColumn()).getDisplayValues()[0].map(page2HeaderKey_);
  const mCode=masterHeaders.indexOf(page2HeaderKey_('ITEM_CODE'));
  const mSku=masterHeaders.indexOf(page2HeaderKey_('PRODUCT_DESC'));
  const mSub=masterHeaders.indexOf(page2HeaderKey_('SUB_BRAND'));
  const mBrand=masterHeaders.indexOf(page2HeaderKey_('BRAND'));
  const mCategory=masterHeaders.indexOf(page2HeaderKey_('CATEGORY'));
  if([mCode,mSku,mSub].some(x=>x<0))throw new Error('Header ITEM_CODE/PRODUCT_DESC/SUB_BRAND tidak lengkap pada SKU master.');

  const masterByCode=new Map(),masterMatches=[];
  for(let start=2;start<=master.getLastRow();start+=1000){
    const n=Math.min(1000,master.getLastRow()-start+1);
    const rows=master.getRange(start,1,n,master.getLastColumn()).getDisplayValues();
    rows.forEach((r,i)=>{
      const code=page2Text_(r[mCode]),sku=page2Text_(r[mSku]);
      if(!code||!wanted.has(page2Key_(sku)))return;
      const entry={row:start+i,itemCode:code,sku:sku,subbrand:page2Text_(r[mSub]),
        brand:mBrand>=0?page2Text_(r[mBrand]):'',category:mCategory>=0?page2Text_(r[mCategory]):''};
      masterMatches.push(entry);
      const k=page2Key_(code),list=masterByCode.get(k)||[];
      list.push(entry);masterByCode.set(k,list);
    });
  }

  const groups=new Map(),batch=5000;
  for(let start=2;start<=index.getLastRow();start+=batch){
    const n=Math.min(batch,index.getLastRow()-start+1);
    const rows=index.getRange(start,1,n,RAW_SALES_COLUMN_COUNT).getValues();
    rows.forEach((r,i)=>{
      const sku=page2Text_(r[skuCol]),skuKey=page2Key_(sku);
      if(!wanted.has(skuKey))return;
      const code=page2Text_(r[codeCol]),item=page2Text_(r[itemCol]);
      const key=JSON.stringify([skuKey,page2Key_(code)]);
      let g=groups.get(key);
      if(!g){g={sku:sku,itemCode:code,physicalRows:0,sourceRows:0,value:0,carton:0,qty:0,
        itemNames:new Set(),sourceSubbrands:new Set(),sourceBrands:new Set(),sourceCategories:new Set()};groups.set(key,g);}
      g.physicalRows++;g.sourceRows++;
      g.value+=Number(r[valueCol])||0;g.carton+=Number(r[cartonCol])||0;g.qty+=Number(r[qtyCol])||0;
      if(item)g.itemNames.add(item);
      [ [g.sourceSubbrands,r[subbrandCol]],[g.sourceBrands,r[brandCol]],[g.sourceCategories,r[categoryCol]] ]
        .forEach(([set,v])=>{const x=page2Text_(v);if(x)set.add(x);});
    });
  }

  const transactionGroups=Array.from(groups.values()).map(g=>{
    const mapped=masterByCode.get(page2Key_(g.itemCode))||[];
    return {sku:g.sku,itemCode:g.itemCode,physicalRows:g.physicalRows,sourceRows:g.sourceRows,
      value:g.value,carton:g.carton,qty:g.qty,itemNames:Array.from(g.itemNames),
      sourceSubbrands:Array.from(g.sourceSubbrands),sourceBrands:Array.from(g.sourceBrands),
      sourceCategories:Array.from(g.sourceCategories),
      masterMatches:mapped.map(x=>({row:x.row,subbrand:x.subbrand,brand:x.brand,category:x.category})),
      masterSubbrands:Array.from(new Set(mapped.map(x=>x.subbrand).filter(Boolean)))};
  }).sort((a,b)=>a.sku.localeCompare(b.sku)||a.itemCode.localeCompare(b.itemCode));

  const report={ok:true,readOnly:true,elapsedMs:Date.now()-started,source:'P2_EVENT_INDEX',
    rule:'KODE ITEM is used only to trace SKU master attributes; canonical SKU remains column Y.',
    targets:targets,transactionGroups:transactionGroups,masterMatches:masterMatches};
  Logger.log('MANTUL PAGE4 SKU ITEM CODE SUBBRAND TRACE READ-ONLY: '+JSON.stringify(report));
  return report;
}


/** Read-only Page 4 CARTON/QTY/UOM source audit. No writes. */
function auditMantulPage4CartonQtyUomReadOnly(){
 const started=Date.now(),ss=getDatabase_(),ixs=ss.getSheetByName(MANTUL_READ_INDEX_SHEET_),sku=ss.getSheetByName(SKU_SHEET_NAME);
 if(!ixs||ixs.getLastRow()<2||ixs.getLastColumn()<RAW_SALES_COLUMN_COUNT)throw new Error('P2_EVENT_INDEX belum lengkap A:Y.');
 if(!sku||sku.getLastRow()<2)throw new Error('SKU master belum tersedia.');
 const h=ixs.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0].map(page2HeaderKey_);
 const ci=n=>{const x=h.indexOf(page2HeaderKey_(n));if(x<0)throw new Error('Header '+n+' tidak ditemukan.');return x;};
 const c={y:ci('YEAR'),m:ci('MONTH'),d:ci('DD'),code:ci('KODE ITEM'),item:ci('NAMA ITEM'),carton:ci('CARTON'),value:ci('VAL'),qty:ci('QTY'),type:ci('SALES_TYPE'),subdist:ci('SUBDIST'),sku:ci('SKU')};
 const sh=sku.getRange(1,1,1,sku.getLastColumn()).getDisplayValues()[0].map(page2HeaderKey_),ic=sh.indexOf(page2HeaderKey_('ITEM_CODE')),uc=sh.indexOf(page2HeaderKey_('UOM')),uom=new Map();
 if(ic>=0&&uc>=0)sku.getRange(2,1,sku.getLastRow()-1,sku.getLastColumn()).getDisplayValues().forEach(r=>{const k=page2Key_(r[ic]),v=String(r[uc]||'').trim();if(k&&v){if(!uom.has(k))uom.set(k,new Set());uom.get(k).add(v);}});
 const groups=new Map(),outliers=[],batch=5000,limit=1000;let rows=0,blank=0,nonNumeric=0,negative=0,zero=0,positive=0,over=0,totalC=0,totalQ=0,totalV=0,minC=Infinity,maxC=-Infinity,minQ=Infinity,maxQ=-Infinity;
 for(let start=2;start<=ixs.getLastRow();start+=batch){const n=Math.min(batch,ixs.getLastRow()-start+1),data=ixs.getRange(start,1,n,RAW_SALES_COLUMN_COUNT).getValues();data.forEach((r,i)=>{
  rows++;const raw=r[c.carton],nc=Number(raw),nq=Number(r[c.qty]),v=Number(r[c.value])||0,cv=Number.isFinite(nc)?nc:0,qv=Number.isFinite(nq)?nq:0;
  if(raw===''||raw==null)blank++;if(raw!==''&&raw!=null&&!Number.isFinite(nc))nonNumeric++;totalC+=cv;totalQ+=qv;totalV+=v;minC=Math.min(minC,cv);maxC=Math.max(maxC,cv);minQ=Math.min(minQ,qv);maxQ=Math.max(maxQ,qv);
  if(cv<0)negative++;else if(cv===0)zero++;else positive++;if(Math.abs(cv)>limit){over++;if(outliers.length<40)outliers.push({sourceRow:start+i,date:[r[c.y],r[c.m],r[c.d]].join('-'),itemCode:r[c.code],itemName:r[c.item],sku:r[c.sku],qty:qv,carton:cv,value:v,salesType:r[c.type],subdist:r[c.subdist]});}
  const name=page2Text_(r[c.sku]),code=page2Text_(r[c.code]),key=JSON.stringify([page2Key_(name),page2Key_(code)]);let g=groups.get(key);if(!g)groups.set(key,g={sku:name,itemCode:code,rows:0,carton:0,qty:0,value:0,min:Infinity,max:-Infinity,negative:0,zero:0,positive:0,outliers:0,items:new Set(),types:new Set()});
  g.rows++;g.carton+=cv;g.qty+=qv;g.value+=v;g.min=Math.min(g.min,cv);g.max=Math.max(g.max,cv);if(cv<0)g.negative++;else if(cv===0)g.zero++;else g.positive++;if(Math.abs(cv)>limit)g.outliers++;if(r[c.item])g.items.add(String(r[c.item]).trim());if(r[c.type])g.types.add(String(r[c.type]).trim());
 });}
 const top=Array.from(groups.values()).map(g=>({sku:g.sku,itemCode:g.itemCode,rows:g.rows,carton:g.carton,qty:g.qty,value:g.value,minCarton:g.min,maxCarton:g.max,negativeRows:g.negative,zeroRows:g.zero,positiveRows:g.positive,outlierRows:g.outliers,itemNames:Array.from(g.items).slice(0,4),salesTypes:Array.from(g.types),masterUOM:Array.from(uom.get(page2Key_(g.itemCode))||[])})).sort((a,b)=>Math.max(Math.abs(b.minCarton),Math.abs(b.maxCarton))-Math.max(Math.abs(a.minCarton),Math.abs(a.maxCarton))).slice(0,30);
 const report={ok:true,readOnly:true,elapsedMs:Date.now()-started,source:'P2_EVENT_INDEX A:Y',rows,thresholdAbsCarton:limit,carton:{total:totalC,min:minC,max:maxC,blank,nonNumeric,negativeRows:negative,zeroRows:zero,positiveRows:positive,absOverThresholdRows:over},qty:{total:totalQ,min:minQ,max:maxQ},valueTotal:totalV,outlierSamples:outliers,topSkuItemCodeGroups:top,note:'CARTON dan QTY dibaca apa adanya; tidak ada konversi atau perubahan data.'};
 Logger.log('MANTUL PAGE4 CARTON QTY UOM AUDIT READ-ONLY: '+JSON.stringify(report));return report;
}


/**
 * Read-only recovery preflight for Page 2/3/4 availability.
 * Reports gate evidence, read-model statuses, and sheet row counts.
 * Does not open the gate, modify data/properties/cache, create triggers, or deploy.
 */
function auditMantulRecoveryPreflightReadOnly() {
  const started=Date.now();
  const ss=getDatabase_();
  const props=PropertiesService.getScriptProperties();
  const gateEvidence=mantulGateEvidenceSnapshotWithDeps_(mantulGateRuntimeDeps_());
  const gateStatus=mantulGateStatus_();
  let auditLedger=null,auditLedgerError='';
  try { auditLedger=inspectMantulGateOperationalAuditLedger(); }
  catch(err) { auditLedgerError=String(err&&err.message||err); }
  const raw=ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const index=ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  const p2=ss.getSheetByName('P2_OUTLET_FACT');
  const p34=ss.getSheetByName('P34_EVENT_FACT');
  const rowCount=sh=>sh?Math.max(0,sh.getLastRow()-1):null;
  const rawLast=raw?mantulRawLastDataRow_(raw):1;
  const indexLast=index?index.getLastRow():0;
  const properties=props.getProperties();
  const report={
    ok:!!(gateEvidence&&gateEvidence.readOnly&&raw&&index&&p2&&p34),
    readOnly:true,
    elapsedMs:Date.now()-started,
    gate:{status:gateStatus,evidence:gateEvidence},
    auditLedger:auditLedger,
    auditLedgerError:auditLedgerError||null,
    readModels:{
      databaseName:ss.getName(),
      raw:{exists:!!raw,rows:rowCount(raw),lastDataRow:rawLast},
      index:{exists:!!index,rows:rowCount(index),lastRow:indexLast,lastColumn:index?index.getLastColumn():null,
        status:properties.MANTUL_READ_INDEX_STATUS||'',
        sourceLastRow:Number(properties.MANTUL_READ_INDEX_SOURCE_LASTROW||0),
        sourceIdMatches:properties.MANTUL_READ_INDEX_SOURCE_ID===ss.getId()},
      page2Fact:{exists:!!p2,rows:rowCount(p2),status:properties.PAGE2_FACT_STATUS||'',
        sourceRows:Number(properties.PAGE2_FACT_SOURCE_ROWS||0),written:Number(properties.PAGE2_FACT_WRITTEN||0)},
      page34Fact:{exists:!!p34,rows:rowCount(p34),status:properties.PAGE34_FACT_STATUS||''}
    },
    operationEvidencePropertyPresent:Object.keys(properties).some(k=>/OPERATION_EVIDENCE/.test(k)),
    note:'Read-only diagnostic. It does not authorize or perform gate opening, restoration, data repair, or deployment.'
  };
  Logger.log('MANTUL RECOVERY PREFLIGHT READ-ONLY: '+JSON.stringify(report));
  return report;
}


/**
 * Read-only inspection of the stored maintenance backup/currentness evidence.
 * This validates the evidence record against the active database identity and
 * its SHA-256 binding; it does not authorize or perform any gate transition/write.
 */
function auditMantulOperationEvidenceReadOnly() {
  const ss = getDatabase_();
  const deps = {
    props: PropertiesService.getScriptProperties(),
    lockFactory: () => LockService.getScriptLock(),
    expectedSourceId: ss.getId(),
    digest: payload => mantulGateSha256Hex_(payload)
  };
  const evidence = mantulGateReadOperationEvidenceWithDeps_(deps);
  const gate = mantulGateStatus_();
  const record = evidence && evidence.record;
  const report = {
    ok: !!(evidence && evidence.ok),
    readOnly: true,
    databaseName: ss.getName(),
    gate: {
      phase: gate.phase,
      activeLeases: gate.activeLeases,
      activeImportSessions: gate.activeImportSessions,
      beginFailure: gate.beginFailure
    },
    operationEvidence: {
      exists: !!(evidence && evidence.exists),
      valid: !!record,
      status: record ? record.status : null,
      operationId: record ? record.operationId : null,
      sourceIdMatches: !!record && record.sourceId === ss.getId(),
      backupId: record ? record.backupId : null,
      backupName: record ? record.backupName : null,
      sourceRevision: record ? record.sourceRevision : null,
      backupVerifiedAt: record ? record.backupVerifiedAt : null,
      sheets: record ? record.sheets : [],
      currentness: record ? record.currentness : null,
      fingerprintStrength: record ? record.fingerprintStrength : null
    },
    gateTransitionAllowed: false,
    productionMutationAllowed: false,
    note: 'Read-only validation only. A valid backup evidence record does not itself complete SNAPSHOT_VERIFIED/RESTORE/VERIFY/OPEN lifecycle.'
  };
  Logger.log('MANTUL OPERATION EVIDENCE READ-ONLY: ' + JSON.stringify(report));
  return report;
}


/**
 * READ-ONLY preflight for the rolling two-month refresh.
 * Inspects month ordering, source/fact partition coverage, metadata,
 * grid allocation, triggers and maintenance-gate blockers. No writes.
 */
function auditMantulRollingTwoMonthPreflightReadOnly() {
  const started=Date.now(),ss=getDatabase_(),props=PropertiesService.getScriptProperties();
  const close=(a,b)=>Math.abs(a-b)<=Math.max(.01,Math.abs(a)*1e-10);
  function inspect(name,valueCol,sourceCountCol,cartonCol) {
    const sh=ss.getSheetByName(name);
    if(!sh)return {exists:false,name:name};
    const last=sh.getLastRow(),out={exists:true,name:name,lastRow:last,dataRows:Math.max(0,last-1),
      lastColumn:sh.getLastColumn(),periodOrder:[],byPeriod:{},invalidPeriodRows:0,nonContiguousPeriods:[]};
    if(last<2)return out;
    const batch=5000;let previous='';const seenPeriods={};
    for(let start=2;start<=last;start+=batch){
      const n=Math.min(batch,last-start+1);
      const dims=sh.getRange(start,1,n,2).getValues();
      const vals=valueCol?sh.getRange(start,valueCol,n,1).getValues():null;
      const counts=sourceCountCol?sh.getRange(start,sourceCountCol,n,1).getValues():null;
      const cartons=cartonCol?sh.getRange(start,cartonCol,n,1).getValues():null;
      for(let i=0;i<n;i++){
        const period=mantulFactPeriod_(dims[i][0],dims[i][1]);
        if(!period){out.invalidPeriodRows++;continue;}
        if(!out.byPeriod[period]){
          out.byPeriod[period]={physicalRows:0,sourceRows:0,value:0,carton:0};
          out.periodOrder.push(period);
        }
        if(period!==previous&&seenPeriods[period])out.nonContiguousPeriods.push(period);
        seenPeriods[period]=true;
        out.byPeriod[period].physicalRows++;
        out.byPeriod[period].sourceRows+=counts?(Number(counts[i][0])||0):1;
        out.byPeriod[period].value+=vals?(Number(vals[i][0])||0):0;
        out.byPeriod[period].carton+=cartons?(Number(cartons[i][0])||0):0;
        previous=period;
      }
    }
    out.nonContiguousPeriods=Array.from(new Set(out.nonContiguousPeriods));
    out.lastTwoPeriods=out.periodOrder.slice(-2);
    return out;
  }
  const raw=inspect(RAW_DATA_SHEET_NAME,13,null,8);
  const index=inspect(MANTUL_READ_INDEX_SHEET_,13,null,8);
  const p2=inspect('P2_OUTLET_FACT',15,16,null);
  const p34=inspect('P34_EVENT_FACT',15,19,16);
  const targetPeriods=raw.lastTwoPeriods||[];
  const parity={periods:targetPeriods,rawVsIndex:true,details:[]};
  targetPeriods.forEach(period=>{
    const a=raw.byPeriod&&raw.byPeriod[period],b=index.byPeriod&&index.byPeriod[period];
    const ok=!!a&&!!b&&a.physicalRows===b.physicalRows&&close(a.value,b.value)&&close(a.carton,b.carton);
    parity.rawVsIndex=parity.rawVsIndex&&ok;
    parity.details.push({period:period,ok:ok,raw:a||null,index:b||null});
  });
  const sheets=ss.getSheets().map(sh=>({name:sh.getName(),rows:sh.getMaxRows(),columns:sh.getMaxColumns(),
    allocatedCells:sh.getMaxRows()*sh.getMaxColumns()}));
  const allocatedCells=sheets.reduce((sum,x)=>sum+x.allocatedCells,0);
  let gate=null,gateError='';
  try{gate=typeof mantulGateStatus_==='function'?mantulGateStatus_():null;}catch(e){gateError=String(e&&e.message||e);}
  let checkpoint=null;
  try{const state=mantulBootstrapLoad_();checkpoint=state?{exists:true,phase:state.phase,sourceRows:state.sourceRows,offset:state.offset,sourceIdMatches:state.sourceId===ss.getId()}:{exists:false};}
  catch(e){checkpoint={exists:'UNKNOWN',error:String(e&&e.message||e)};}
  const triggers=ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction());
  const result={ok:true,readOnly:true,elapsedMs:Date.now()-started,spreadsheetId:ss.getId(),
    targetPeriods:targetPeriods,raw:raw,index:index,p2:p2,p34:p34,rawIndexParityByPeriod:parity,
    allocatedCells:allocatedCells,googleSheetsCellLimit:20000000,cellCapacityWithinLimit:allocatedCells<=20000000,
    properties:{indexStatus:props.getProperty('MANTUL_READ_INDEX_STATUS'),
      p2Status:props.getProperty('PAGE2_FACT_STATUS'),p34Status:props.getProperty('PAGE34_FACT_STATUS'),
      indexTailPeriod:props.getProperty('MANTUL_READ_INDEX_TAIL_PERIOD'),
      p2TailPeriod:props.getProperty('PAGE2_FACT_TAIL_PERIOD'),
      p34TailPeriod:props.getProperty('PAGE34_FACT_TAIL_PERIOD')},
    gate:gate,gateError:gateError,checkpoint:checkpoint,triggers:triggers,
    note:'Read-only metrics comparison only; this audit does not authorize or perform a partition replacement.'};
  Logger.log('MANTUL ROLLING TWO-MONTH PREFLIGHT READ-ONLY: '+JSON.stringify(result));
  return result;
}

/**
 * Read-only per-sheet grid capacity detail for safe spreadsheet-capacity planning.
 * Reports used bounds and removable grid slack; never trims rows/columns or changes data.
 */
function auditMantulGridCapacityDetailReadOnly() {
  const ss = getDatabase_();
  const sheets = ss.getSheets().map(sh => {
    const maxRows = sh.getMaxRows();
    const maxColumns = sh.getMaxColumns();
    const lastRow = Math.max(1, sh.getLastRow());
    const lastColumn = Math.max(1, sh.getLastColumn());
    const keepRows = Math.min(maxRows, lastRow);
    const keepColumns = Math.min(maxColumns, lastColumn);
    const allocatedCells = maxRows * maxColumns;
    const minimumUsedGridCells = keepRows * keepColumns;
    return {
      name: sh.getName(),
      sheetId: sh.getSheetId(),
      hidden: sh.isSheetHidden(),
      maxRows: maxRows,
      maxColumns: maxColumns,
      lastRow: lastRow,
      lastColumn: lastColumn,
      allocatedCells: allocatedCells,
      rowSlack: Math.max(0, maxRows - keepRows),
      columnSlack: Math.max(0, maxColumns - keepColumns),
      minimumUsedGridCells: minimumUsedGridCells,
      theoreticalSlackCells: Math.max(0, allocatedCells - minimumUsedGridCells),
      trimCandidateOnly: maxRows > keepRows || maxColumns > keepColumns
    };
  });
  sheets.sort((a, b) => b.allocatedCells - a.allocatedCells);
  const allocatedCells = sheets.reduce((sum, x) => sum + x.allocatedCells, 0);
  const theoreticalUsedCells = sheets.reduce((sum, x) => sum + x.minimumUsedGridCells, 0);
  const report = {
    ok: true,
    readOnly: true,
    spreadsheetId: ss.getId(),
    sheetCount: sheets.length,
    allocatedCells: allocatedCells,
    googleSheetsCellLimit: 20000000,
    cellsOverLimit: Math.max(0, allocatedCells - 20000000),
    theoreticalUsedCells: theoreticalUsedCells,
    theoreticalSlackCells: Math.max(0, allocatedCells - theoreticalUsedCells),
    sheets: sheets,
    warning: 'TRIM_CANDIDATE_ONLY is diagnostic. No rows/columns are removed; review formatting, formulas, named ranges, and dependencies before any trim.'
  };
  Logger.log('MANTUL GRID CAPACITY DETAIL READ-ONLY: ' + JSON.stringify(report));
  return report;
}
