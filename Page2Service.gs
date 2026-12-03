/**
 * HALAMAN 2 — OUTLETS | SALES FORCE
 * Membaca P2_OUTLET_FACT tervalidasi; fallback ke P2_EVENT_INDEX bila fact belum siap.
 *
 * Definisi:
 * - AO = distinct kombinasi SUBDIST + CUSTOMER_CODE valid pada periode; CUSTOMER_NAME hanya label.
 * - EC = distinct tanggal kalender + SUBDIST + CUSTOMER_CODE valid.
 * - CUSTOMER_CODE kosong, 0, OTHERSB, dan #VALUE! tidak dihitung sebagai identitas AO/EC.
 * - Customer Trend menampilkan Top 25; CTR dan total memakai seluruh outlet yang lolos filter.
 */
const PAGE2_MONTHS_ = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];

const PAGE2_FACT_SHEET_ = 'P2_OUTLET_FACT';
const PAGE2_FACT_STAGE_ = 'P2_OUTLET_FACT_BUILD';
const PAGE2_FACT_HEADERS_ = [
  'YEAR','MONTH','DD','SUB BRAND','BRAND','CUSTOMER NAME','PIC','SALES TYPE',
  'SUBDIST','TEAM','SALESMAN','CATEGORY','SBU','CUSTOMER CODE','VAL','SOURCE ROWS'
];

function page2Source_(trace) {
  const t0 = Date.now();
  const ss = getDatabase_();
  if (trace) trace.databaseOpenMs = Date.now() - t0;
  const t1 = Date.now();
  const props = PropertiesService.getScriptProperties();
  const fact = ss.getSheetByName(PAGE2_FACT_SHEET_);
  if (trace) trace.factLookupMs = Date.now() - t1;
  const indexTrace = trace ? {} : null;
  const t2 = Date.now();
  const raw = mantulGetReadyReadIndex_(indexTrace);
  if (trace) {
    trace.indexResolveMs = Date.now() - t2;
    trace.indexDetails = indexTrace;
  }
  const sourceRows = raw ? raw.getLastRow() - 1 : 0;
  const factReady = fact && fact.getLastRow() > 1 &&
    props.getProperty('PAGE2_FACT_STATUS') === 'COMPLETE' &&
    props.getProperty('PAGE2_FACT_SOURCE_ID') === ss.getId() &&
    Number(props.getProperty('PAGE2_FACT_SOURCE_ROWS')) === sourceRows &&
    Number(props.getProperty('PAGE2_FACT_WRITTEN')) === fact.getLastRow() - 1;
  if (factReady) {
    const actual = fact.getRange(1,1,1,PAGE2_FACT_HEADERS_.length).getDisplayValues()[0].map(page2HeaderKey_);
    const expected = PAGE2_FACT_HEADERS_.map(page2HeaderKey_);
    if (expected.every((value,index)=>actual[index]===value)) return fact;
  }
  if (!raw || raw.getLastRow() < 2) {
    throw new Error('P2_EVENT_INDEX belum siap. Jalankan refreshMantulDashboard() terlebih dahulu.');
  }
  const actual = raw.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0].map(page2HeaderKey_);
  const expected = RAW_SALES_HEADERS.map(page2HeaderKey_);
  if (!expected.every((value,index)=>actual[index]===value)) {
    throw new Error('Header RAW_DATA_SALES tidak sesuai. Terbaca: ' + actual.join(' | '));
  }
  return raw;
}


function page2Month_(value) {
  const s = String(value == null ? '' : value).trim().toUpperCase();
  const aliases = {
    JANUARI:'JAN',FEBRUARI:'FEB',MARET:'MAR',APRIL:'APR',MEI:'MAY',
    JUNI:'JUN',JULI:'JUL',AGUSTUS:'AUG',SEPTEMBER:'SEP',
    OKTOBER:'OCT',NOVEMBER:'NOV',DESEMBER:'DEC',
    JANUARY:'JAN',FEBRUARY:'FEB',MARCH:'MAR',MAY:'MAY',
    JUNE:'JUN',JULY:'JUL',AUGUST:'AUG',OCTOBER:'OCT',
    DECEMBER:'DEC'
  };
  if (aliases[s]) return aliases[s];
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s);
    return n >= 1 && n <= 12 ? PAGE2_MONTHS_[n - 1] : '';
  }
  return s.slice(0,3);
}

function page2Text_(value) {
  return String(value == null ? '' : value).trim();
}

function page2Key_(value) {
  return page2Text_(value).toUpperCase().replace(/\s+/g,' ');
}

function page2HeaderKey_(value) {
  return page2Key_(value).replace(/[_-]+/g,' ');
}

function page2FindHeader_(headers, aliases, fieldName) {
  const normalized = headers.map(page2HeaderKey_);
  for (let i = 0; i < aliases.length; i++) {
    const at = normalized.indexOf(page2HeaderKey_(aliases[i]));
    if (at >= 0) return at;
  }
  throw new Error(
    'Kolom wajib "' + fieldName + '" tidak ditemukan di RAW_DATA_SALES. Header yang terbaca: ' +
    headers.map(page2Text_).filter(Boolean).join(' | ')
  );
}

/**
 * Membaca hanya kolom transaksi yang dibutuhkan. Kolom dikelompokkan menjadi
 * rentang berurutan A:C, F:G, I:K, M:M, O:V; AH:AI helper formula tidak dibaca.
 */
function page2Read_(sheet, startRow, requestedRows) {
  const sh = sheet || page2Source_();
  const lastRow = sh.getLastRow();
  const firstRow = Math.max(2, Number(startRow) || 2);
  if (lastRow < firstRow) return [];
  const rowCount = Math.min(lastRow - firstRow + 1, Number(requestedRows) > 0 ? Number(requestedRows) : lastRow - firstRow + 1);
  if (sh.getName() === PAGE2_FACT_SHEET_) {
    const values = sh.getRange(firstRow,1,rowCount,PAGE2_FACT_HEADERS_.length).getValues();
    return values.map(r => [
      r[0],page2Month_(r[1]),r[2],r[3],r[4],r[5],r[6],r[7],r[8],
      page2Key_(r[9]) || 'SALESMAN',r[10],r[11],r[12],r[13],
      Number(r[14])||0,Number(r[15])||1
    ]);
  }
  if (sh.getName() !== 'P2_EVENT_INDEX') {
    throw new Error('Page 2 wajib membaca P2_EVENT_INDEX atau P2_OUTLET_FACT yang tervalidasi.');
  }
  const headers = sh.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0];
  const fields = {
    year:page2FindHeader_(headers,['TAHUN','YEAR'],'TAHUN'),
    month:page2FindHeader_(headers,['BULAN','MONTH'],'BULAN'),
    day:page2FindHeader_(headers,['DD','TANGGAL','DATE','DAY'],'TANGGAL'),
    subbrand:page2FindHeader_(headers,['SUB BRAND','SUBBRAND'],'SUB BRAND'),
    brand:page2FindHeader_(headers,['BRAND'],'BRAND'),
    customerCode:page2FindHeader_(headers,['CUSTOMER_CODE','KODE CUSTOMER','CUSTOMER CODE','KODE AKUN'],'CUSTOMER CODE'),
    customer:page2FindHeader_(headers,['CUSTOMER_NAME','CUSTOMER NAME','NAMA AKUN','CUSTOMER'],'CUSTOMER NAME'),
    subdist:page2FindHeader_(headers,['SUBDIST','DISTRIBUTORS','DISTRIBUTOR'],'SUBDIST'),
    category:page2FindHeader_(headers,['CATEGORY','KATEGORI'],'CATEGORY'),
    salesType:page2FindHeader_(headers,['SALES_TYPE','JENIS SALES','SALES TYPE'],'SALES TYPE'),
    pic:page2FindHeader_(headers,['PIC'],'PIC'),
    team:page2FindHeader_(headers,['TEAM','TIM'],'TEAM'),
    salesman:page2FindHeader_(headers,['SALESMAN','NAMA SALESMAN','SALES PERSON'],'SALESMAN'),
    sbu:page2FindHeader_(headers,['SBU'],'SBU'),
    value:page2FindHeader_(headers,['VAL','VALUE'],'VAL')
  };
  const blocks=[
    {start:0,end:2,values:sh.getRange(firstRow,1,rowCount,3).getValues()},
    {start:5,end:6,values:sh.getRange(firstRow,6,rowCount,2).getValues()},
    {start:8,end:10,values:sh.getRange(firstRow,9,rowCount,3).getValues()},
    {start:12,end:12,values:sh.getRange(firstRow,13,rowCount,1).getValues()},
    {start:14,end:21,values:sh.getRange(firstRow,15,rowCount,8).getValues()}
  ];
  const readers={};
  blocks.forEach(block=>{for(let col=block.start;col<=block.end;col++)readers[col]={values:block.values,offset:col-block.start};});
  const read=(i,col)=>readers[col]?readers[col].values[i][readers[col].offset]:'';
  const rows=new Array(rowCount);
  for(let i=0;i<rowCount;i++){
    rows[i]=[
      read(i,fields.year),page2Month_(read(i,fields.month)),read(i,fields.day),
      read(i,fields.subbrand),read(i,fields.brand),read(i,fields.customer),
      read(i,fields.pic),read(i,fields.salesType),read(i,fields.subdist),
      page2Key_(read(i,fields.team))||'SALESMAN',read(i,fields.salesman),
      read(i,fields.category),read(i,fields.sbu),read(i,fields.customerCode),
      Number(read(i,fields.value))||0,1
    ];
  }
  return rows;
}

/**
 * Membuat fact Page 2 pada grain tanggal + outlet + seluruh dimensi filter.
 * Baris dengan kombinasi dimensi identik digabung; VAL dijumlahkan dan jumlah
 * baris sumber disimpan agar diagnostik jumlah transaksi tetap benar.
 */
function buildPage2OutletFact() {
  const lock=LockService.getScriptLock();
  lock.waitLock(30000);
  let stage=null;
  try {
    const ss=getDatabase_();
    const source=mantulGetReadyReadIndex_();
    if(!source)throw new Error('P2_EVENT_INDEX belum siap. Jalankan refreshMantulDashboard() terlebih dahulu.');
    const sourceRows=page2Read_(source);
    const grouped=new Map();
    let sourceValue=0,sourceCount=0;
    sourceRows.forEach(r=>{
      const key=JSON.stringify(r.slice(0,14));
      let item=grouped.get(key);
      if(!item){item=r.slice(0,14).concat([0,0]);grouped.set(key,item);}
      item[14]+=Number(r[14])||0;
      item[15]+=Number(r[15])||1;
      sourceValue+=Number(r[14])||0;
      sourceCount+=Number(r[15])||1;
    });
    const rows=Array.from(grouped.values());
    const stageName=PAGE2_FACT_STAGE_;
    const oldStage=ss.getSheetByName(stageName);
    if(oldStage)ss.deleteSheet(oldStage);
    stage=ss.insertSheet(stageName);
    stage.getRange(1,1,1,PAGE2_FACT_HEADERS_.length).setValues([PAGE2_FACT_HEADERS_]);
    const batchSize=3000;
    for(let offset=0;offset<rows.length;offset+=batchSize){
      const part=rows.slice(offset,offset+batchSize);
      stage.getRange(offset+2,1,part.length,PAGE2_FACT_HEADERS_.length).setValues(part);
    }
    SpreadsheetApp.flush();
    if(stage.getLastRow()!==rows.length+1||stage.getLastColumn()!==PAGE2_FACT_HEADERS_.length)
      throw new Error('Validasi ukuran P2_OUTLET_FACT gagal.');
    let factValue=0,factSourceCount=0;
    for(let offset=0;offset<rows.length;offset+=batchSize){
      const count=Math.min(batchSize,rows.length-offset);
      const part=stage.getRange(offset+2,1,count,PAGE2_FACT_HEADERS_.length).getValues();
      part.forEach(r=>{factValue+=Number(r[14])||0;factSourceCount+=Number(r[15])||0;});
    }
    if(factSourceCount!==sourceCount||Math.abs(factValue-sourceValue)>Math.max(0.01,Math.abs(sourceValue)*1e-10))
      throw new Error('Validasi P2_OUTLET_FACT gagal: sourceRows/VAL tidak sama.');
    const stamp=Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd_HHmmss');
    const current=ss.getSheetByName(PAGE2_FACT_SHEET_);
    const backup='P2_OUTLET_FACT_OLD_'+stamp;
    if(current)current.setName(backup);
    try{
      stage.setName(PAGE2_FACT_SHEET_);
      stage.setFrozenRows(1);
      PropertiesService.getScriptProperties().setProperties({
        PAGE2_FACT_STATUS:'COMPLETE',PAGE2_FACT_SOURCE_ID:ss.getId(),
        PAGE2_FACT_SOURCE_ROWS:String(source.getLastRow()-1),
        PAGE2_FACT_WRITTEN:String(rows.length),PAGE2_FACT_SOURCE_COUNT:String(sourceCount),
        PAGE2_FACT_VAL:String(factValue),PAGE2_FACT_BUILT_AT:new Date().toISOString()
      });
      if(current)ss.deleteSheet(ss.getSheetByName(backup));
    }catch(publishError){
      const published=ss.getSheetByName(PAGE2_FACT_SHEET_);
      if(published&&published.getSheetId()===stage.getSheetId())ss.deleteSheet(published);
      const previous=ss.getSheetByName(backup);
      if(previous&&!ss.getSheetByName(PAGE2_FACT_SHEET_))previous.setName(PAGE2_FACT_SHEET_);
      throw publishError;
    }
    const result={ok:true,status:'COMPLETE',sheet:PAGE2_FACT_SHEET_,sourceRows:sourceCount,
      factRows:rows.length,compressedRows:sourceCount-rows.length,sourceValue:sourceValue,
      factValue:factValue,validated:true};
    Logger.log('PAGE2 OUTLET FACT BUILD\\n'+JSON.stringify(result,null,2));
    return result;
  }catch(err){
    if(stage){
      const current=stage.getParent().getSheetByName(PAGE2_FACT_STAGE_);
      if(current&&current.getSheetId()===stage.getSheetId())stage.getParent().deleteSheet(current);
    }
    PropertiesService.getScriptProperties().setProperty('PAGE2_FACT_STATUS','FAILED');
    throw err;
  }finally{lock.releaseLock();}
}


function refreshPage2OutletFactIncremental_(){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 let fact=null,appendStart=0,appendCount=0;const props=PropertiesService.getScriptProperties(),oldStatus=props.getProperty('PAGE2_FACT_STATUS')||'';
 try{
  const ss=getDatabase_(),index=mantulGetReadyReadIndex_();if(!index)throw new Error('P2_EVENT_INDEX belum siap.');
  const sourceRows=index.getLastRow()-1;fact=ss.getSheetByName(PAGE2_FACT_SHEET_);
  const previousRows=Number(props.getProperty('PAGE2_FACT_SOURCE_ROWS')||0),previousWritten=Number(props.getProperty('PAGE2_FACT_WRITTEN')||0);
  const ready=fact&&fact.getLastRow()>1&&oldStatus==='COMPLETE'&&props.getProperty('PAGE2_FACT_SOURCE_ID')===ss.getId()&&previousRows>0&&previousRows<=sourceRows&&fact.getLastRow()-1===previousWritten;
  if(!ready)return {ok:true,status:'NEEDS_FULL_BUILD',sheet:PAGE2_FACT_SHEET_,sourceRows:sourceRows};
  const actual=fact.getRange(1,1,1,PAGE2_FACT_HEADERS_.length).getDisplayValues()[0].map(page2HeaderKey_);
  if(!PAGE2_FACT_HEADERS_.every((v,i)=>actual[i]===page2HeaderKey_(v)))return {ok:true,status:'NEEDS_FULL_BUILD',reason:'HEADER_MISMATCH'};
  if(sourceRows===previousRows)return {ok:true,status:'UNCHANGED',sheet:PAGE2_FACT_SHEET_,sourceRows:sourceRows};
  const incoming=page2Read_(index,previousRows+2,sourceRows-previousRows),grouped=new Map();let sourceValue=0,sourceCount=0;
  incoming.forEach(r=>{const key=JSON.stringify(r.slice(0,14));let item=grouped.get(key);if(!item){item=r.slice(0,14).concat([0,0]);grouped.set(key,item);}item[14]+=Number(r[14])||0;item[15]+=Number(r[15])||1;sourceValue+=Number(r[14])||0;sourceCount+=Number(r[15])||1;});
  const rows=Array.from(grouped.values());if(sourceCount!==sourceRows-previousRows)throw new Error('Jumlah baris baru P2 tidak cocok dengan index.');
  const oldCount=Number(props.getProperty('PAGE2_FACT_SOURCE_COUNT')||previousRows),oldValue=Number(props.getProperty('PAGE2_FACT_VAL')||0);
  appendStart=fact.getLastRow()+1;appendCount=rows.length;props.setProperty('PAGE2_FACT_STATUS','BUILDING');
  const batch=3000;for(let i=0;i<rows.length;i+=batch){const part=rows.slice(i,i+batch);fact.getRange(appendStart+i,1,part.length,PAGE2_FACT_HEADERS_.length).setValues(part);}
  SpreadsheetApp.flush();let checkCount=0,checkValue=0;
  for(let i=0;i<rows.length;i+=batch){const part=fact.getRange(appendStart+i,1,Math.min(batch,rows.length-i),PAGE2_FACT_HEADERS_.length).getValues();part.forEach(x=>{checkCount+=Number(x[15])||0;checkValue+=Number(x[14])||0;});}
  const close=(a,b)=>Math.abs(a-b)<=Math.max(0.01,Math.abs(a)*1e-10);
  if(checkCount!==sourceCount||!close(checkValue,sourceValue)||fact.getLastRow()!==appendStart+appendCount-1)throw new Error('Validasi append P2_OUTLET_FACT gagal.');
  const totalCount=oldCount+checkCount,totalValue=oldValue+checkValue;
  props.setProperties({PAGE2_FACT_STATUS:'COMPLETE',PAGE2_FACT_SOURCE_ID:ss.getId(),PAGE2_FACT_SOURCE_ROWS:String(sourceRows),PAGE2_FACT_WRITTEN:String(fact.getLastRow()-1),PAGE2_FACT_SOURCE_COUNT:String(totalCount),PAGE2_FACT_VAL:String(totalValue),PAGE2_FACT_BUILT_AT:new Date().toISOString()});
  return {ok:true,status:'APPENDED',sheet:PAGE2_FACT_SHEET_,appendedSourceRows:sourceCount,appendedFactRows:appendCount,sourceRows:sourceRows,factRows:fact.getLastRow()-1,sourceValue:totalValue,validated:true};
 }catch(err){
  if(fact&&appendStart>0&&appendCount>0&&fact.getLastRow()>=appendStart)fact.getRange(appendStart,1,Math.min(appendCount,fact.getLastRow()-appendStart+1),PAGE2_FACT_HEADERS_.length).clearContent();
  if(oldStatus)props.setProperty('PAGE2_FACT_STATUS',oldStatus);else props.deleteProperty('PAGE2_FACT_STATUS');throw err;
 }finally{lock.releaseLock();}
}

function page2Day_(day) {
  let d = null;
  if (Object.prototype.toString.call(day) === '[object Date]' && !isNaN(day)) d = day.getDate();
  else if (typeof day === 'number' && Number.isFinite(day)) {
    d = day > 31 ? new Date(Date.UTC(1899, 11, 30) + day * 86400000).getUTCDate() : day;
  } else {
    const raw = page2Text_(day);
    let match = raw.match(/^\d{4}[-/](\d{1,2})[-/](\d{1,2})/);
    if (match) d = Number(match[2]);
    else {
      match = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
      if (match) d = Number(match[1]);
      else if (/^\d{1,2}$/.test(raw)) d = Number(raw);
      else { const parsed = Date.parse(raw); if (!isNaN(parsed)) d = new Date(parsed).getDate(); }
    }
  }
  return d && d >= 1 && d <= 31 ? String(d).padStart(2,'0') : '';
}

function page2Date_(year, month, day) {
  const mi = PAGE2_MONTHS_.indexOf(page2Month_(month));
  let d = null;
  if (Object.prototype.toString.call(day) === '[object Date]' && !isNaN(day)) {
    d = day.getDate();
  } else if (typeof day === 'number' && Number.isFinite(day)) {
    d = day > 31
      ? new Date(Date.UTC(1899, 11, 30) + day * 86400000).getUTCDate()
      : day;
  } else {
    const raw = page2Text_(day);
    let match = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (match) d = Number(match[3]);
    else {
      match = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
      if (match) d = Number(match[1]);
      else if (/^\d{1,2}$/.test(raw)) d = Number(raw);
      else {
        const parsed = Date.parse(raw);
        if (!isNaN(parsed)) d = new Date(parsed).getDate();
      }
    }
  }
  if (!Number(year) || mi < 0 || !d || d < 1 || d > 31) return '';
  return String(Number(year)) + '-' + String(mi + 1).padStart(2,'0') + '-' + String(d).padStart(2,'0');
}

function page2BuildMeta_(sourceRows) {
  const values = sourceRows || page2Read_();
  const years = new Set(), months = new Set(), pics = new Set();
  const salesmen = new Set(), subdists = new Set(), brands = new Set();
  const subbrands = new Set(), categories = new Set();
  const dateSet = new Set(), monthsByYear = {};
  const salesTypeCounts = {};
  let sooRowCount = 0, sourceRowCount = 0;

  values.forEach(r => {
    const type = page2Key_(r[7]), sourceCount = Number(r[15]) || 1;
    sourceRowCount += sourceCount;
    if (type) salesTypeCounts[type] = (salesTypeCounts[type] || 0) + sourceCount;
    if (type !== 'SOO') return;
    sooRowCount += sourceCount;

    const year = page2Text_(r[0]);
    const month = page2Month_(r[1]);
    if (year) years.add(year);
    if (month) months.add(month);
    if (page2Text_(r[6])) pics.add(page2Text_(r[6]));
    if (page2Text_(r[8])) subdists.add(page2Text_(r[8]));
    if (page2Text_(r[4])) brands.add(page2Text_(r[4]));
    if (page2Text_(r[3])) subbrands.add(page2Text_(r[3]));
    if (page2Text_(r[11])) categories.add(page2Text_(r[11]));
    if (page2Key_(r[9]) === 'SALESMAN' && page2Text_(r[10])) salesmen.add(page2Text_(r[10]));

    if (year && month) {
      if (!monthsByYear[year]) monthsByYear[year] = new Set();
      monthsByYear[year].add(month);
    }
    const date = page2Date_(year, month, r[2]);
    if (date) dateSet.add(date);
  });

  const sorted = set => Array.from(set).sort((a,b) => a.localeCompare(b,'id'));
  return {
    years: sorted(years).sort((a,b) => Number(a)-Number(b)),
    months: PAGE2_MONTHS_.filter(m => months.has(m)),
    monthsByYear: Object.fromEntries(Object.keys(monthsByYear).map(y => [
      y, PAGE2_MONTHS_.filter(m => monthsByYear[y].has(m))
    ])),
    dateKeys: Array.from(dateSet).sort(),
    pics: sorted(pics),
    salesmen: sorted(salesmen),
    subdists: sorted(subdists),
    brands: sorted(brands),
    subbrands: sorted(subbrands),
    categories: sorted(categories),
    salesTypes: ['SOO'],
    distributors: ['ALL'],
    sourceRowCount: sourceRowCount,
    sooRowCount: sooRowCount,
    salesTypeCounts: salesTypeCounts,
    updatedAt: PropertiesService.getScriptProperties().getProperty('PAGE2_RAW_UPDATED') || 'Live dari Google Sheets'
  };
}

function page2FilterList_(value) {
  if (value == null || value === '' || value === 'ALL') return [];
  return (Array.isArray(value) ? value : [value]).map(page2Key_).filter(Boolean);
}

function page2Growth_(current, previous) {
  return previous ? (current / previous - 1) * 100 : (current ? null : 0);
}



// Kunci identitas persis: tidak mengubah kapitalisasi atau spasi internal nama.
function page2ExactCompositeKey_(parts) {
  return parts.map(value => {
    const s = value == null ? '' : String(value);
    return s.length + ':' + s;
  }).join('|');
}

function page2BuildDashboardData_(filters, sourceRows) {
  filters = filters || {};
  const all = sourceRows || page2Read_();
  const year = Number(filters.year) || new Date().getFullYear();
  const ly = year - 1;
  const selectedMonths = page2FilterList_(filters.months);
  // Set.has() jauh lebih murah daripada Array.includes() di setiap baris.
  const pics = new Set(page2FilterList_(filters.pics));
  const subdists = new Set(page2FilterList_(filters.subdists));
  const brands = new Set(page2FilterList_(filters.brands));
  const subbrands = new Set(page2FilterList_(filters.subbrands));
  const categories = new Set(page2FilterList_(filters.categories));
  const selectedDates = new Set(page2FilterList_(filters.dates));
  // Bulan kosong bermakna semua bulan, konsisten dengan filter dimensi lain.
  const periodMonths = selectedMonths.length ? selectedMonths : PAGE2_MONTHS_.slice();
  const periodMonthSet = new Set(periodMonths);
  const monthCount = periodMonths.length;
  const hasDateFilter = Array.isArray(filters.dates) && selectedDates.size > 0;
  const matches = r => {
    if (page2Key_(r[7]) !== 'SOO') return false;
    if (pics.size && !pics.has(page2Key_(r[6]))) return false;
    if (subdists.size && !subdists.has(page2Key_(r[8]))) return false;
    if (brands.size && !brands.has(page2Key_(r[4]))) return false;
    if (subbrands.size && !subbrands.has(page2Key_(r[3]))) return false;
    if (categories.size && !categories.has(page2Key_(r[11]))) return false;
    return true;
  };

  const makeBucket = () => ({ao:new Set(),ec:new Set(),groups:{subdist:{},account:{},category:{},subbrand:{},sbu:{},team:{}}});
  const CY = makeBucket(), LY = makeBucket(), CHART_CY = makeBucket(), CHART_LY = makeBucket();
  const monthly = PAGE2_MONTHS_.map(month => ({month:month,ao:0,aoLy:0,ec:0,ecLy:0,value:0,valueLy:0}));
  const monthlySets = PAGE2_MONTHS_.map(() => ({cyAO:new Set(),lyAO:new Set(),cyEC:new Set(),lyEC:new Set()}));
  const dailyMap = {cy:{},ly:{}};
  const orderedSelected = periodMonths.slice().sort((a,b) => PAGE2_MONTHS_.indexOf(a)-PAGE2_MONTHS_.indexOf(b));
  let mtdMonth = selectedMonths.length && orderedSelected.length ? orderedSelected[orderedSelected.length - 1] : null;
  // Jika semua bulan dipilih (checkbox kosong = semua), gunakan bulan terakhir
  // yang benar-benar memiliki data pada tahun dan filter dimensi terpilih.
  if (!mtdMonth) {
    let latestIndex = -1;
    all.forEach(r => {
      if (!matches(r) || Number(r[0]) !== year) return;
      const index = PAGE2_MONTHS_.indexOf(page2Month_(r[1]));
      if (index > latestIndex) latestIndex = index;
    });
    mtdMonth = latestIndex >= 0 ? PAGE2_MONTHS_[latestIndex] : null;
  }
  const mtd = {cyAO:new Set(),lyAO:new Set(),cyEC:new Set(),lyEC:new Set()};
  const mtdIndex = mtdMonth ? PAGE2_MONTHS_.indexOf(mtdMonth) : -1;
  // Trend Sales selalu kumulatif Januari sampai bulan terakhir yang dipilih.
  // Contoh NOV => JAN-NOV; YTD OCT => JAN-OCT (NOV-DES tidak ditampilkan).
  const trendMonths = mtdIndex >= 0 ? PAGE2_MONTHS_.slice(0,mtdIndex+1) : []; 
  const trendMonthSet = new Set(trendMonths);
  const trendCY = {ao:new Set(),ec:new Set(),value:0};
  const trendLY = {ao:new Set(),ec:new Set(),value:0};
  // Identitas outlet mengikuti definisi bisnis terakhir: SUBDIST + CUSTOMER_CODE valid.
  // EC menambahkan tanggal kalender lengkap; baris tanpa tanggal tidak dihitung sebagai EC.
  const validCustomerCode_ = value => { const code=page2Key_(value); return !!code && code!=='OTHERSB' && code!=='#VALUE!' && code!=='0'; };
  // EC = SUBDIST + CUSTOMER_CODE + tanggal kalender lengkap (YYYY-MM-DD).
  // CUSTOMER_NAME bukan bagian dari key. Tahun dan bulan tercakup dalam dateKey.

  const addGroup = (bucket, dimension, label, outletKey, ecKey, value) => {
    if (!label) return;
    if (!bucket.groups[dimension][label]) {
      bucket.groups[dimension][label] = {name:label,ao:new Set(),ec:new Set(),value:0};
    }
    if (outletKey) { bucket.groups[dimension][label].ao.add(outletKey); if(ecKey) bucket.groups[dimension][label].ec.add(ecKey); }
    bucket.groups[dimension][label].value += Number(value) || 0;
  };

  let matchedRowCount = 0;
  all.forEach(r => {
    if (!matches(r)) return;
    matchedRowCount += Number(r[15]) || 1;

    const y = Number(r[0]);
    if (y !== year && y !== ly) return;
    const month = page2Month_(r[1]);
    const isCY = y === year;
    const monthIndex = PAGE2_MONTHS_.indexOf(month);
    const value = Number(r[14]) || 0;

    // Normalisasi identitas dan tanggal cukup sekali per transaksi.
    // Sebelumnya page2Day_, page2Date_, outlet(), dan customer() dipanggil
    // berulang untuk agregasi bulanan, YTD, KPI, dan dailyMap.
    const customerName = String(r[10] == null || r[10] === '' ? (r[5] || '') : r[10]);
    const customerCode = r[13];
    const outletKey = validCustomerCode_(customerCode) && page2Text_(r[8])
      ? page2ExactCompositeKey_([r[8], customerCode]) : '';
    const dayKey = page2Day_(r[2]);
    const dateKey = dayKey && monthIndex >= 0
      ? String(y) + '-' + String(monthIndex + 1).padStart(2,'0') + '-' + dayKey
      : '';
    const ecKey = outletKey && dayKey
      ? page2ExactCompositeKey_([dateKey || dayKey, r[8], customerCode])
      : '';

    // Agregasi bulanan untuk insight YTD/L3M membaca seluruh bulan Jan–Des.
    if (monthIndex >= 0 && customerName && dayKey) {
      monthly[monthIndex][isCY ? 'value' : 'valueLy'] += value;
      const ms = monthlySets[monthIndex];
      if (outletKey) {
        (isCY ? ms.cyAO : ms.lyAO).add(outletKey);
        if (ecKey) (isCY ? ms.cyEC : ms.lyEC).add(ecKey);
      }
    }

    // YTD AO/EC memakai identitas unik sepanjang Jan–bulan aktif.
    if (trendMonthSet.has(month) && customerName && dayKey) {
      const bucket = isCY ? trendCY : trendLY;
      if (outletKey) { bucket.ao.add(outletKey); if (ecKey) bucket.ec.add(ecKey); }
      bucket.value += value;
    }

    if (!customerName || !dayKey) return;

    // KPI utama, SBU, dan byTeam harus mengikuti bulan yang dipilih.
    // Jangan memasukkan Desember LY saat periode CY hanya Jan-Nov,
    // dan jangan menghitung full-year ketika pengguna memilih bulan tertentu.
    if (periodMonthSet.has(month)) {
      const totalBucket = isCY ? CY : LY;
      if (outletKey) { totalBucket.ao.add(outletKey); if (ecKey) totalBucket.ec.add(ecKey); }
      addGroup(totalBucket, 'sbu', page2Key_(r[12]), outletKey, ecKey);
      addGroup(totalBucket, 'team', page2Key_(r[9]) || 'SALESMAN', outletKey, ecKey, Number(r[14]) || 0);

      if (month === mtdMonth) {
        if (outletKey) {
          (isCY ? mtd.cyAO : mtd.lyAO).add(outletKey);
          if (ecKey) (isCY ? mtd.cyEC : mtd.lyEC).add(ecKey);
        }
      }

    }

    // Donut composition hanya untuk bulan terakhir yang dipilih (bulan berjalan pada filter).
    // KPI utama dan tabel tetap mengikuti seluruh bulan yang dipilih.
    if (month === mtdMonth) {
      const chartBucket = isCY ? CHART_CY : CHART_LY;
      addGroup(chartBucket, 'subdist', page2Text_(r[8]), outletKey, ecKey, value);
      addGroup(chartBucket, 'account', page2Text_(r[10]), outletKey, ecKey, value);
      addGroup(chartBucket, 'team', page2Key_(r[9]) || 'SALESMAN', outletKey, ecKey, value);
      addGroup(chartBucket, 'category', page2Text_(r[11]), outletKey, ecKey, value);
      addGroup(chartBucket, 'subbrand', page2Text_(r[3]), outletKey, ecKey, value);
    }

    // Simpan hanya bulan YTD sampai bulan aktif agar insight harian bisa
    // menghitung MTD, LM, L3M, dan YTD tanpa memuat seluruh histori.
    if (trendMonthSet.has(month) && outletKey && dayKey && (!hasDateFilter || selectedDates.has(dayKey))) {
      const dailyKey = month + '|' + dayKey;
      const dailyYear = isCY ? dailyMap.cy : dailyMap.ly;
      if (!dailyYear[dailyKey]) dailyYear[dailyKey] = {ao:new Set(),ec:new Set(),value:0};
      dailyYear[dailyKey].ao.add(outletKey);
      if (ecKey) dailyYear[dailyKey].ec.add(ecKey);
      dailyYear[dailyKey].value += value;
    }
    if (!periodMonthSet.has(month)) return;
  });

  monthlySets.forEach((sets,index) => {
    monthly[index].ao = sets.cyAO.size;
    monthly[index].aoLy = sets.lyAO.size;
    monthly[index].ec = sets.cyEC.size;
    monthly[index].ecLy = sets.lyEC.size;
  });

  const groupResult = (dimension, currentBucket, previousBucket) => {
    const current = currentBucket.groups[dimension];
    const previous = previousBucket.groups[dimension];
    const names = Array.from(new Set(Object.keys(current).concat(Object.keys(previous))));
    return names.map(name => {
      const cy = current[name], lyGroup = previous[name];
      const ao = cy ? cy.ao.size : 0;
      const aoLy = lyGroup ? lyGroup.ao.size : 0;
      const ec = cy ? cy.ec.size : 0;
      const value = cy ? cy.value : 0;
      const valueLy = lyGroup ? lyGroup.value : 0;
      return {name:name,ao:ao,aoLy:aoLy,ec:ec,value:value,valueLy:valueLy,valueGrowth:page2Growth_(value,valueLy),growth:page2Growth_(ao,aoLy)};
    }).sort((a,b) => b.ao-a.ao || a.name.localeCompare(b.name,'id'));
  };

  const groupSbu = sbu => {
    const current = CY.groups.sbu[sbu], previous = LY.groups.sbu[sbu];
    const ao = current ? current.ao.size : 0;
    const aoLy = previous ? previous.ao.size : 0;
    return {
      name:sbu,aoCY:ao,aoLY:aoLy,growth:page2Growth_(ao,aoLy),
      ctr:CY.ao.size ? ao / CY.ao.size * 100 : 0
    };
  };

  const daily = Array.from({length:31},(_,index) => {
    const day = String(index + 1).padStart(2,'0');
    const cyItems = periodMonths.map(month => dailyMap.cy[month + '|' + day]).filter(Boolean);
    const lyItems = periodMonths.map(month => dailyMap.ly[month + '|' + day]).filter(Boolean);
    const divisor = monthCount || 1;
    return {
      day:day,
      ao:cyItems.reduce((total,item)=>total+item.ao.size,0)/divisor,
      aoLy:lyItems.reduce((total,item)=>total+item.ao.size,0)/divisor,
      ec:cyItems.reduce((total,item)=>total+item.ec.size,0)/divisor,
      ecLy:lyItems.reduce((total,item)=>total+item.ec.size,0)/divisor,
      value:cyItems.reduce((total,item)=>total+(Number(item.value)||0),0)/divisor,
      valueLy:lyItems.reduce((total,item)=>total+(Number(item.value)||0),0)/divisor
    };
  });
  // Ringkas dailyMap sekali per sumber (CY/LY). Sebelumnya setiap metrik
  // insight memindai Object.keys(dailyMap) berulang kali hingga puluhan kali.
  // Satu pass per tahun menjaga hasil identik sambil mengurangi kerja agregasi.
  const buildDailyMonthTotals = source => {
    const totals = Object.create(null);
    Object.keys(source).forEach(key => {
      const month = key.slice(0,3);
      const item = source[key];
      let bucket = totals[month];
      if (!bucket) {
        bucket = totals[month] = {ao:0,ec:0,value:0,days:0,bestDay:null,bestValue:0};
      }
      const value = Number(item.value) || 0;
      bucket.ao += item.ao.size;
      bucket.ec += item.ec.size;
      bucket.value += value;
      bucket.days++;
      if (bucket.bestDay === null || value > bucket.bestValue) {
        bucket.bestDay = key.slice(4);
        bucket.bestValue = value;
      }
    });
    return totals;
  };
  const dailyMonthlyCYTotals = buildDailyMonthTotals(dailyMap.cy);
  const dailyMonthlyLYTotals = buildDailyMonthTotals(dailyMap.ly);
  const emptyDailyMonth = () => ({ao:0,ec:0,value:0,days:0,bestDay:null,bestValue:0});
  const dailyMonthStats = (source, month) => {
    const totals = source[month];
    return totals ? {
      ao:totals.ao,ec:totals.ec,value:totals.value,
      days:totals.days,bestDay:totals.bestDay,bestValue:totals.bestValue
    } : emptyDailyMonth();
  };
  const dailyCYMTD = mtdMonth ? dailyMonthStats(dailyMonthlyCYTotals,mtdMonth) : emptyDailyMonth();
  const dailyPeriodStats = (source, months) => (months || []).reduce((total,month) => {
    const item = source[month];
    if (!item) return total;
    total.ao += item.ao;
    total.ec += item.ec;
    total.value += item.value;
    total.days += item.days;
    return total;
  }, {ao:0,ec:0,value:0,days:0});
  const previousDailyMonth = mtdIndex > 0 ? PAGE2_MONTHS_[mtdIndex-1] : null;
  const dailyL3MMonths = mtdIndex > 0 ? PAGE2_MONTHS_.slice(Math.max(0,mtdIndex-3),mtdIndex) : [];
  const dailyInsight = {
    cyMtd:dailyPeriodStats(dailyMonthlyCYTotals,mtdMonth?[mtdMonth]:[]),
    cyLm:dailyPeriodStats(dailyMonthlyCYTotals,previousDailyMonth?[previousDailyMonth]:[]),
    cyL3M:dailyPeriodStats(dailyMonthlyCYTotals,dailyL3MMonths),
    cyYtd:dailyPeriodStats(dailyMonthlyCYTotals,trendMonths),
    lyYtd:dailyPeriodStats(dailyMonthlyLYTotals,trendMonths),
    // Bobot bulanan setara; format ini tetap kompatibel dengan renderer.
    monthlyCY:Object.fromEntries(trendMonths.map(month=>[month,dailyPeriodStats(dailyMonthlyCYTotals,[month])])),
    monthlyLY:Object.fromEntries(trendMonths.map(month=>[month,dailyPeriodStats(dailyMonthlyLYTotals,[month])]))
  };
  const dailyLYMTD = mtdMonth ? dailyMonthStats(dailyMonthlyLYTotals,mtdMonth) : emptyDailyMonth();

  const ao = CY.ao.size, aoLy = LY.ao.size, ec = CY.ec.size, ecLy = LY.ec.size;
  const aoMTD = mtd.cyAO.size, aoMTDLY = mtd.lyAO.size;
  const ecMTD = mtd.cyEC.size, ecMTDLY = mtd.lyEC.size;

  const composition = dimension => groupResult(dimension, CHART_CY, CHART_LY);

  // VALUE trend uses the validated Page 2 fact; CARTON is loaded on demand from P34_EVENT_FACT.
  const selectedCustomers=new Set(page2FilterList_(filters.customers).map(page2Key_));
  const allCustomerNames=new Set();
  const customerMap=new Map();
  // Resolve the current display name globally from all SOO source rows, outside
  // dashboard filters and selected period, so brand/date filters cannot revive
  // an older alias. Identity remains SUBDIST + CUSTOMER CODE.
  const latestCustomerNames=new Map();
  all.forEach(r=>{
    if(page2Key_(r[7])!=='SOO')return;
    const name=page2Text_(r[5]),subdist=page2Text_(r[8]),code=page2Key_(r[13]);
    if(!name||!subdist||!code||code==='0'||code==='OTHERSB'||code==='#VALUE!')return;
    const month=page2Month_(r[1]),day=page2Day_(r[2]),monthIndex=PAGE2_MONTHS_.indexOf(month);
    const date=day&&monthIndex>=0?Number(r[0])*10000+(monthIndex+1)*100+Number(day):-1;
    const key=page2ExactCompositeKey_([subdist,code]),prior=latestCustomerNames.get(key);
    if(!prior||date>prior.date||(date===prior.date&&name.localeCompare(prior.name,'id')<0)){
      latestCustomerNames.set(key,{name:name,date:date});
    }
  });
  all.forEach(r=>{
    if(!matches(r))return;
    const rowYear=Number(r[0]);if(rowYear!==year&&rowYear!==year-1)return;
    const month=page2Month_(r[1]);if(!PAGE2_MONTHS_.includes(month))return;
    const day=page2Day_(r[2]);if(hasDateFilter&&(!day||!selectedDates.has(day)))return;
    const name=page2Text_(r[5]),subdist=page2Text_(r[8]),code=page2Key_(r[13]);
    if(!name||!subdist||!code||code==='0'||code==='OTHERSB'||code==='#VALUE!')return;
    allCustomerNames.add(name);
    if(selectedCustomers.size&&!selectedCustomers.has(page2Key_(name)))return;
    const key=page2ExactCompositeKey_([subdist,code]);let item=customerMap.get(key);
    if(!item){item={name:(latestCustomerNames.get(key)||{}).name||name,subdist:subdist,monthly:{},lyMonthly:{},value:0,lyValue:0};customerMap.set(key,item);}
    const bucket=rowYear===year?item.monthly:item.lyMonthly;
    if(!bucket[month])bucket[month]={value:0};
    bucket[month].value+=Number(r[14])||0;
    if(rowYear===year&&trendMonthSet.has(month))item.value+=Number(r[14])||0;
    if(rowYear===year-1&&trendMonthSet.has(month))item.lyValue+=Number(r[14])||0;
  });
  const trendLast=trendMonths[trendMonths.length-1]||'',trendIndex=PAGE2_MONTHS_.indexOf(trendLast);
  const priorMonth=trendIndex>=0?PAGE2_MONTHS_[(trendIndex+11)%12]:'';
  const prior3=trendIndex>=0?[1,2,3].map(n=>PAGE2_MONTHS_[(trendIndex-n+12)%12]):[];
  const priorBucket=(m)=>PAGE2_MONTHS_.indexOf(m)>trendIndex?'lyMonthly':'monthly';
  const customerRows=Array.from(customerMap.values()).filter(r=>r.value!==0||r.lyValue!==0);
  customerRows.forEach(r=>{
    const current=Number(r.monthly[trendLast]?.value)||0,previous=Number(r[priorBucket(priorMonth)][priorMonth]?.value)||0;
    const prior3Avg=prior3.reduce((a,m)=>a+(Number(r[priorBucket(m)][m]?.value)||0),0)/3;
    r.avgYtd=trendMonths.length?r.value/trendMonths.length:0;r.avgL3m=prior3Avg;
    r.grwLm=previous?(current-previous)/Math.abs(previous)*100:null;
    r.grwL3m=prior3Avg?(current-prior3Avg)/Math.abs(prior3Avg)*100:null;
    r.grwYtd=r.lyValue?(r.value-r.lyValue)/Math.abs(r.lyValue)*100:null;
  });
  const customerTotals={value:customerRows.reduce((a,r)=>a+r.value,0),lyValue:customerRows.reduce((a,r)=>a+r.lyValue,0)};
  const customerMonthlyTotals={},customerLyMonthlyTotals={};trendMonths.forEach(m=>{customerMonthlyTotals[m]={value:0};});PAGE2_MONTHS_.forEach(m=>{customerLyMonthlyTotals[m]={value:0};});
  customerRows.forEach(r=>{trendMonths.forEach(m=>{customerMonthlyTotals[m].value+=Number(r.monthly[m]?.value)||0;});PAGE2_MONTHS_.forEach(m=>{customerLyMonthlyTotals[m].value+=Number(r.lyMonthly[m]?.value)||0;});});
  const topValueRows=customerRows.slice().sort((a,b)=>b.value-a.value || a.name.localeCompare(b.name,'id')).slice(0,400);
  const customerTrend={months:trendMonths,totalRows:customerRows.length,totals:customerTotals,monthlyTotals:customerMonthlyTotals,lyMonthlyTotals:customerLyMonthlyTotals,
    customers:Array.from(allCustomerNames).sort((a,b)=>a.localeCompare(b,'id')),
    topValue:topValueRows.map(r=>({...r,ctr:customerTotals.value?r.value/customerTotals.value*100:0})),cartonReady:false};

  return {
    kpi:{
      year:year,ly:ly,months:periodMonths,trendMonths:trendMonths,monthCount:monthCount,
      ao:ao,aoLy:aoLy,aoGrowth:page2Growth_(ao,aoLy),
      ec:ec,ecLy:ecLy,ecGrowth:page2Growth_(ec,ecLy),
      aoMTD:aoMTD,aoMTDLY:aoMTDLY,ecMTD:ecMTD,ecMTDLY:ecMTDLY,
      mtdMonth:mtdMonth,rows:matchedRowCount,
      trendYtdCY:{ao:trendCY.ao.size,ec:trendCY.ec.size,value:trendCY.value},
      trendYtdLY:{ao:trendLY.ao.size,ec:trendLY.ec.size,value:trendLY.value},
      dailyCYMTD:dailyCYMTD,dailyLYMTD:dailyLYMTD,dailyInsight:dailyInsight
    },
    monthly:monthly,
    daily:daily,
    donut:{
      subdist:composition('subdist'),
      team:composition('team'),
      subbrand:composition('subbrand')
    },
    sbu:{b7:groupSbu('B7'),saka:groupSbu('SAKA')},
    byTeam:groupResult('team',CY,LY),
    customerTrend:customerTrend,
    updatedAt:PropertiesService.getScriptProperties().getProperty('PAGE2_RAW_UPDATED') || 'Live dari Google Sheets'
  };
}

function page2ApplySourceStats_(meta){return meta;}

function page2SourceVersion_(sheet) {
  const sh = sheet || page2Source_();
  const props = PropertiesService.getScriptProperties();
  const spreadsheetId = String(props.getProperty('SPREADSHEET_ID') || DEFAULT_SPREADSHEET_ID || '').trim();
  return [
    'page2-index-v1',
    spreadsheetId, getDatabaseRevision_(), sh.getParent().getId(), sh.getSheetId(), sh.getLastRow(), sh.getLastColumn(),
    props.getProperty('PAGE2_RAW_UPDATED') || 'manual'
  ].join('|');
}

function page2CacheKey_(prefix, payload, sourceVersion) {
  const raw = String(sourceVersion || '') + '|' + String(payload || '');
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, raw, Utilities.Charset.UTF_8);
  return prefix + '_' + Utilities.base64EncodeWebSafe(digest).replace(/=+$/g,'');
}

function page2Cached_(key, builder, ttlSeconds) {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(key) || page2CacheGetChunked_(cache, key);
  if (cached) {
    try { return JSON.parse(cached); }
    catch (err) {
      cache.remove(key);
      cache.remove(key + '_manifest');
    }
  }
  const result = builder();
  const json = JSON.stringify(result);
  try {
    if (json.length <= 90000) cache.put(key, json, ttlSeconds || 300);
    else page2CachePutChunked_(cache, key, json, ttlSeconds || 300);
  } catch (err) { /* Cache hanya optimasi, bukan dependensi. */ }
  return result;
}

function page2GetMetaUngated_() {
  const sh = page2Source_();
  const version = page2SourceVersion_(sh);
  const key = page2CacheKey_('p2meta_schema2', 'soo-header-mapped', version);
  return page2Cached_(key, function() {
    const meta = page2BuildMeta_(page2Read_(sh));
    page2ApplySourceStats_(meta);
    return meta;
  }, 1800);
}



function page2ReadFiltered_(sheet, filters) {
  // Filter diterapkan agregator pada read model P2_OUTLET_FACT/P2_EVENT_INDEX.
  // TODO: gunakan partisi/range index agar tidak memindai seluruh fact pada setiap Apply.
  return page2Read_(sheet || page2Source_());
}

function getPage2DashboardDataUngated_(filters) {
  const started = Date.now();
  const sourceResolveStarted = Date.now();
  const sourceResolveDetails = {};
  const sh = page2Source_(sourceResolveDetails);
  const sourceResolveMs = Date.now() - sourceResolveStarted;
  const safeFilters = filters || {};
  const sourceVersionStarted = Date.now();
  const version = page2SourceVersion_(sh);
  const sourceVersionMs = Date.now() - sourceVersionStarted;
  const cacheKeyStarted = Date.now();
  const key = page2CacheKey_('p2data_schema4', JSON.stringify(safeFilters), version);
  const cacheKeyMs = Date.now() - cacheKeyStarted;
  const cache = CacheService.getScriptCache();
  const cacheLookupStarted = Date.now();
  const cached = cache.get(key) || page2CacheGetChunked_(cache, key);
  const cacheLookupMs = Date.now() - cacheLookupStarted;
  if (cached) {
    try {
      const result = JSON.parse(cached);
      result.diagnostics = {cacheHit:true,sourceResolveMs:sourceResolveMs,sourceResolveDetails:sourceResolveDetails,sourceVersionMs:sourceVersionMs,cacheKeyMs:cacheKeyMs,cacheLookupMs:cacheLookupMs,totalMs:Date.now()-started};
      Logger.log('PAGE2 FILTER DIAGNOSTICS ' + JSON.stringify(result.diagnostics));
      return result;
    } catch (err) { cache.remove(key); cache.remove(key + '_manifest'); }
  }
  const readStarted = Date.now();
  const sourceRows = page2ReadFiltered_(sh, safeFilters);
  const readMs = Date.now() - readStarted;
  const aggregateStarted = Date.now();
  const result = page2BuildDashboardData_(safeFilters, sourceRows);
  const aggregateMs = Date.now() - aggregateStarted;
  const serializeStarted = Date.now();
  const json = JSON.stringify(result);
  const serializeMs = Date.now() - serializeStarted;
  const cacheWriteStarted = Date.now();
  try { if (json.length <= 90000) cache.put(key, json, 900); else page2CachePutChunked_(cache, key, json, 900); }
  catch (err) { /* Cache hanya optimasi, bukan dependensi. */ }
  const cacheWriteMs = Date.now() - cacheWriteStarted;
  result.diagnostics = {cacheHit:false,source:sh.getName(),sourceRows:sourceRows.length,sourceResolveMs:sourceResolveMs,sourceResolveDetails:sourceResolveDetails,sourceVersionMs:sourceVersionMs,cacheKeyMs:cacheKeyMs,cacheLookupMs:cacheLookupMs,readMs:readMs,aggregateMs:aggregateMs,serializeMs:serializeMs,cacheWriteMs:cacheWriteMs,serializeBytes:json.length,totalMs:Date.now()-started};
  Logger.log('PAGE2 FILTER DIAGNOSTICS ' + JSON.stringify(result.diagnostics));
  return result;
}

/**
 * Initial payload membaca sumber satu kali dan membangun metadata + KPI/grafik.
 * Versi cache memuat sheetId, jumlah baris/kolom, serta timestamp import,
 * sehingga append data baru tidak memakai hasil cache dataset sebelumnya.
 */
function page2CachePutChunked_(cache, key, value, ttlSeconds) {
  const chunkSize = 30000;
  const count = Math.ceil(value.length / chunkSize);
  // Batasi jumlah item agar cache tetap ringan; bila terlalu besar, cache dilewati.
  if (!count || count > 20) return false;
  for (let i = 0; i < count; i++) {
    cache.put(key + '_' + i, value.slice(i * chunkSize, (i + 1) * chunkSize), ttlSeconds);
  }
  cache.put(key + '_manifest', String(count), ttlSeconds);
  return true;
}

function page2CacheGetChunked_(cache, key) {
  const manifest = cache.get(key + '_manifest');
  if (!manifest) return null;
  const count = Number(manifest);
  if (!count || count > 20) return null;
  const parts = [];
  for (let i = 0; i < count; i++) {
    const part = cache.get(key + '_' + i);
    if (part == null) return null;
    parts.push(part);
  }
  return parts.join('');
}

function getPage2InitialPayloadUngated_() {
  const totalStarted = Date.now();
  const sourceResolveStarted = Date.now();
  const sourceResolveDetails = {};
  const sh = page2Source_(sourceResolveDetails);
  const sourceResolveMs = Date.now() - sourceResolveStarted;
  const sourceVersionStarted = Date.now();
  const version = page2SourceVersion_(sh);
  const sourceVersionMs = Date.now() - sourceVersionStarted;
  const cacheKeyStarted = Date.now();
  const metaKey = page2CacheKey_('p2meta_schema4', 'initial', version);
  const dataKey = page2CacheKey_('p2initial_schema4', 'initial', version);
  const cacheKeyMs = Date.now() - cacheKeyStarted;
  const cache = CacheService.getScriptCache();
  const cacheLookupStarted = Date.now();
  const cachedMeta = page2CacheGetChunked_(cache, metaKey);
  const cachedData = cache.get(dataKey) || page2CacheGetChunked_(cache, dataKey);
  const cacheLookupMs = Date.now() - cacheLookupStarted;
  if (cachedMeta && cachedData) {
    try {
      const payload = {meta:JSON.parse(cachedMeta),data:JSON.parse(cachedData),diagnostics:{cacheHit:true,source:sh.getName(),sourceResolveMs:sourceResolveMs,sourceResolveDetails:sourceResolveDetails,sourceVersionMs:sourceVersionMs,cacheKeyMs:cacheKeyMs,cacheLookupMs:cacheLookupMs,totalMs:Date.now()-totalStarted}};
      Logger.log('PAGE2 INITIAL DIAGNOSTICS ' + JSON.stringify(payload.diagnostics));
      return payload;
    } catch (err) { cache.remove(metaKey + '_manifest'); cache.remove(dataKey + '_manifest'); cache.remove(dataKey); }
  }
  const readStarted = Date.now();
  const sourceRows = page2Read_(sh);
  const readMs = Date.now() - readStarted;
  const metaStarted = Date.now();
  const meta = page2BuildMeta_(sourceRows);
  page2ApplySourceStats_(meta);
  const metaMs = Date.now() - metaStarted;
  const years = meta.years || [];
  const year = Number(years.indexOf('2026') >= 0 ? '2026' : years[years.length - 1]) || new Date().getFullYear();
  const initialMonths = (meta.monthsByYear || {})[String(year)] || [];
  const aggregateStarted = Date.now();
  const data = page2BuildDashboardData_({year:year,months:initialMonths}, sourceRows);
  const aggregateMs = Date.now() - aggregateStarted;
  const serializeStarted = Date.now();
  const metaJson = JSON.stringify(meta);
  const dataJson = JSON.stringify(data);
  const serializeMs = Date.now() - serializeStarted;
  const cacheWriteStarted = Date.now();
  try {
    page2CachePutChunked_(cache, metaKey, metaJson, 1800);
    if (dataJson.length <= 90000) cache.put(dataKey, dataJson, 1800);
    else page2CachePutChunked_(cache, dataKey, dataJson, 1800);
  } catch (err) { /* Cache hanya optimasi, bukan dependensi. */ }
  const cacheWriteMs = Date.now() - cacheWriteStarted;
  const diagnostics = {cacheHit:false,source:sh.getName(),sourceRows:sourceRows.length,sourceResolveMs:sourceResolveMs,sourceResolveDetails:sourceResolveDetails,sourceVersionMs:sourceVersionMs,cacheKeyMs:cacheKeyMs,cacheLookupMs:cacheLookupMs,readMs:readMs,metaMs:metaMs,aggregateMs:aggregateMs,serializeMs:serializeMs,cacheWriteMs:cacheWriteMs,totalMs:Date.now()-totalStarted,metaBytes:metaJson.length,dataBytes:dataJson.length};
  Logger.log('PAGE2 INITIAL DIAGNOSTICS ' + JSON.stringify(diagnostics));
  return {meta:meta,data:data,diagnostics:diagnostics};
}

/**
 * Diagnostik manual sebelum deployment.
 * Jalankan dari Apps Script editor untuk membandingkan sumber live dengan
 * angka referensi dashboard tanpa mengubah sheet atau cache.
 */
function testPage2SourceSchema() {
  const sh = page2Source_();
  const rows = page2Read_(sh);
  const meta = page2BuildMeta_(rows);
  const year = Number(meta.years.indexOf('2026') >= 0 ? '2026' : meta.years[meta.years.length - 1]);
  const months = (meta.monthsByYear || {})[String(year)] || [];
  const data = page2BuildDashboardData_({year:year,months:months}, rows);
  return {
    ok:true,
    spreadsheetName:sh.getParent().getName(),
    sheetName:sh.getName(),
    lastRow:sh.getLastRow(),
    lastColumn:sh.getLastColumn(),
    sourceRows:meta.sourceRowCount,
    sooRows:meta.sooRowCount,
    salesTypeCounts:meta.salesTypeCounts,
    years:meta.years,
    selectedYear:year,
    availableMonths:months,
    ao:data.kpi.ao,
    ec:data.kpi.ec,
    aoTrend:data.monthly.filter(x => months.indexOf(x.month) >= 0).map(x => ({month:x.month,ao:x.ao})),
    ecTrend:data.monthly.filter(x => months.indexOf(x.month) >= 0).map(x => ({month:x.month,ec:x.ec})),
    salesmanNamaAkunOptions:meta.salesmen.length,
    updatedAt:data.updatedAt
  };
}


/** Diagnostik Page 2 read-only; tanpa nama/kode customer. */
function testPage2FullDiagnostics() {
  const sh=page2Source_(),rows=page2Read_(sh),meta=page2BuildMeta_(rows);
  const year=Number(meta.years.indexOf('2026')>=0?'2026':meta.years[meta.years.length-1])||new Date().getFullYear();
  const months=(meta.monthsByYear||{})[String(year)]||[];
  const counts={sourceRows:rows.length,sooRows:0,rowsWithYearMonth:0,rowsWithValidCustomerCode:0,rowsWithCustomerName:0,rowsWithSubdist:0,rowsWithValidDate:0,rowsWithPositiveValue:0,years:{},months:{},codeTypes:{},valueTypes:{}};
  rows.forEach(r=>{if(page2Key_(r[7])!=='SOO')return;counts.sooRows++;const y=String(r[0]||'').trim(),m=page2Month_(r[1]);if(y&&m)counts.rowsWithYearMonth++;counts.years[y]=(counts.years[y]||0)+1;if(m)counts.months[m]=(counts.months[m]||0)+1;const code=page2Key_(r[13]),valid=!!code&&code!=='OTHERSB'&&code!=='#VALUE!';if(valid)counts.rowsWithValidCustomerCode++;const type=!code?'BLANK':code==='OTHERSB'?'OTHERSB':code==='#VALUE!'?'#VALUE!':'VALID';counts.codeTypes[type]=(counts.codeTypes[type]||0)+1;if(page2Text_(r[10]||r[5]))counts.rowsWithCustomerName++;if(page2Text_(r[8]))counts.rowsWithSubdist++;if(page2Day_(r[2]))counts.rowsWithValidDate++;if(Number(r[14])>0)counts.rowsWithPositiveValue++;const vt=typeof r[14];counts.valueTypes[vt]=(counts.valueTypes[vt]||0)+1;});
  const data=page2BuildDashboardData_({year:year,months:months},rows);
  const donut=data.donut||{};
  const result={ok:true,sourceSheet:sh.getName(),sourceSpreadsheet:sh.getParent().getName(),lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn(),selectedYear:year,availableMonths:months,counts:counts,payload:{kpi:data.kpi||{},donutCounts:{subdist:Array.isArray(donut.subdist)?donut.subdist.length:0,team:Array.isArray(donut.team)?donut.team.length:0,subbrand:Array.isArray(donut.subbrand)?donut.subbrand.length:0},byTeamRows:Array.isArray(data.byTeam)?data.byTeam.length:0,monthlyPositive:(data.monthly||[]).filter(x=>x.ao>0||x.ec>0||x.value>0).length,customerTrendRows:data.customerTrend&&Array.isArray(data.customerTrend.topValue)?data.customerTrend.topValue.length:0},updatedAt:PropertiesService.getScriptProperties().getProperty('PAGE2_RAW_UPDATED')||'not set'};
  Logger.log('PAGE2_FULL_DIAGNOSTICS\n' + JSON.stringify(result, null, 2));
  return result;
}

/** Diagnostik pembanding saja: menghitung alternatif berbasis CUSTOMER_NAME; bukan rumus AO/EC dashboard. */
function testPage2CustomerNameCounts() {
  const sh = page2Source_();
  const rows = page2Read_(sh);
  const year = 2026;
  const months = new Set(PAGE2_MONTHS_.slice(0, 11));
  const byDist = Object.create(null);

  rows.forEach(r => {
    if (Number(r[0]) !== year || page2Key_(r[7]) !== 'SOO') return;
    const month = page2Month_(r[1]);
    if (!months.has(month)) return;
    const name = String(r[10] == null || r[10] === '' ? (r[5] || '') : r[10]);
    const dist = String(r[8] == null ? '' : r[8]);
    const day = page2Day_(r[2]);
    if (name === '' || dist === '' || !day) return;
    if (!byDist[dist]) byDist[dist] = {ao:new Set(),ec:new Set()};
    byDist[dist].ao.add(page2ExactCompositeKey_([year, dist, name]));
    const monthIndex = PAGE2_MONTHS_.indexOf(month);
    const dateKey = String(year) + '-' + String(monthIndex + 1).padStart(2,'0') + '-' + day;
    byDist[dist].ec.add(page2ExactCompositeKey_([dist, year, name, month, dateKey]));
  });

  const result = Object.keys(byDist).sort().map(dist => ({
    distributor:dist, ao:byDist[dist].ao.size, ec:byDist[dist].ec.size
  }));
  const totals = result.reduce((sum, item) => ({
    ao:sum.ao + item.ao, ec:sum.ec + item.ec
  }), {ao:0,ec:0});
  const output = {
    ok:true, sourceSheet:sh.getName(), year:year, months:Array.from(months),
    definition:'AO = unique DISTRIBUTOR + YEAR + CUSTOMER NAME; EC = unique DISTRIBUTOR + YEAR + CUSTOMER NAME + MONTH + DATE',
    byDistributor:result, totals:totals
  };
  Logger.log('PAGE2_CUSTOMER_NAME_COUNTS\\n' + JSON.stringify(output, null, 2));
  return output;
}


/**
 * Page 2 CARTON customer trend is loaded only when requested. P2_OUTLET_FACT
 * intentionally has no CARTON field, so use the validated P34 event fact adapter.
 */
function getPage2CustomerTrendCartonUngated_(filters){
  filters=filters||{};
  const year=Number(filters.year)||new Date().getFullYear();
  const trendMonths=page2FilterList_(filters.trendMonths),months=trendMonths.length?trendMonths:PAGE2_MONTHS_.slice();
  const monthSet=new Set(months),lastMonth=months[months.length-1]||'',lastIndex=PAGE2_MONTHS_.indexOf(lastMonth);
  const pics=new Set(page2FilterList_(filters.pics)),subdists=new Set(page2FilterList_(filters.subdists));
  const brands=new Set(page2FilterList_(filters.brands)),subbrands=new Set(page2FilterList_(filters.subbrands));
  const categories=new Set(page2FilterList_(filters.categories)),dates=new Set(page2FilterList_(filters.dates));
  const customers=new Set(page2FilterList_(filters.customers).map(page2Key_));
  const hasDates=dates.size>0,source=page34ReadEventIndex_(),map=new Map();
  source.rows.forEach(r=>{
    const rowYear=Number(r[0]);if(rowYear!==year&&rowYear!==year-1)return;
    if(page2Key_(r[11])!=='SOO')return;
    const month=page2Month_(r[1]);if(!PAGE2_MONTHS_.includes(month))return;
    const day=page2Day_(r[2]);if(hasDates&&(!day||!dates.has(day)))return;
    if(pics.size&&!pics.has(page2Key_(r[6])))return;if(subdists.size&&!subdists.has(page2Key_(r[5])))return;
    if(brands.size&&!brands.has(page2Key_(r[7])))return;if(subbrands.size&&!subbrands.has(page2Key_(r[8])))return;
    if(categories.size&&!categories.has(page2Key_(r[9])))return;
    const name=page2Text_(r[4]),subdist=page2Text_(r[5]),code=page2Key_(r[3]);
    if(!name||!subdist||!code||code==='0'||code==='OTHERSB'||code==='#VALUE!')return;
    if(customers.size&&!customers.has(page2Key_(name)))return;
    const key=page2ExactCompositeKey_([subdist,code]);let item=map.get(key);
    if(!item){item={name:name,subdist:subdist,monthly:{},lyMonthly:{},carton:0,lyCarton:0};map.set(key,item);}
    const bucket=rowYear===year?item.monthly:item.lyMonthly;if(!bucket[month])bucket[month]={carton:0};
    const carton=Number(r[15])||0;bucket[month].carton+=carton;
    if(rowYear===year&&monthSet.has(month))item.carton+=carton;
    if(rowYear===year-1&&monthSet.has(month))item.lyCarton+=carton;
  });
  const rows=Array.from(map.values()).filter(r=>r.carton!==0||r.lyCarton!==0);
  const prior3=lastIndex>=0?[1,2,3].map(n=>PAGE2_MONTHS_[(lastIndex-n+12)%12]):[],priorBucket=m=>PAGE2_MONTHS_.indexOf(m)>lastIndex?'lyMonthly':'monthly';
  rows.forEach(r=>{
    const current=Number(r.monthly[lastMonth]?.carton)||0,prev=Number(r[priorBucket(lastIndex>=0?PAGE2_MONTHS_[(lastIndex+11)%12]:'')][lastIndex>=0?PAGE2_MONTHS_[(lastIndex+11)%12]:'']?.carton)||0;
    const prior3Avg=prior3.reduce((a,m)=>a+(Number(r[priorBucket(m)][m]?.carton)||0),0)/3;
    r.avgYtd=months.length?r.carton/months.length:0;r.avgL3m=prior3Avg;
    r.grwLm=prev?(current-prev)/Math.abs(prev)*100:null;r.grwL3m=prior3Avg?(current-prior3Avg)/Math.abs(prior3Avg)*100:null;
    r.grwYtd=r.lyCarton?(r.carton-r.lyCarton)/Math.abs(r.lyCarton)*100:null;
  });
  const total=rows.reduce((a,r)=>a+r.carton,0),lyTotal=rows.reduce((a,r)=>a+r.lyCarton,0),monthlyTotals={},lyMonthlyTotals={};
  months.forEach(m=>{monthlyTotals[m]={carton:0};});PAGE2_MONTHS_.forEach(m=>{lyMonthlyTotals[m]={carton:0};});
  rows.forEach(r=>{months.forEach(m=>{monthlyTotals[m].carton+=Number(r.monthly[m]?.carton)||0;});PAGE2_MONTHS_.forEach(m=>{lyMonthlyTotals[m].carton+=Number(r.lyMonthly[m]?.carton)||0;});});
  const topCartonRows=rows.sort((a,b)=>b.carton-a.carton || a.name.localeCompare(b.name,'id')).slice(0,400);
  return {months:months,cartonTotalRows:rows.length,cartonTotals:{carton:total,lyCarton:lyTotal},cartonMonthlyTotals:monthlyTotals,cartonLyMonthlyTotals:lyMonthlyTotals,
    topCarton:topCartonRows.map(r=>({...r,ctr:total?r.carton/total*100:0}))};
}


/* Maintenance Gate wrappers: admission is checked before source resolution or cache access. */
function page2GetMeta() {
  return mantulGateRunRead_('PAGE2_META',function(){ return page2GetMetaUngated_(); });
}

function getPage2DashboardData(arg) {
  return mantulGateRunRead_('PAGE2_DASHBOARD',function(){ return getPage2DashboardDataUngated_(arg); });
}

function getPage2InitialPayload() {
  return mantulGateRunRead_('PAGE2_INITIAL',function(){ return getPage2InitialPayloadUngated_(); });
}

function getPage2CustomerTrendCarton(arg) {
  return mantulGateRunRead_('PAGE2_CUSTOMER_TREND_CARTON',function(){ return getPage2CustomerTrendCartonUngated_(arg); });
}
