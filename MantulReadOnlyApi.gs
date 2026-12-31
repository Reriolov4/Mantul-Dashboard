/**
 * MANTUL — PROTECTED READ-ONLY SUMMARY API
 *
 * GET ?api=summary&key=<API_KEY>
 * Returns aggregate-only metrics for strategy analysis. Never returns raw
 * customer-level or transaction-level records and never triggers a refresh.
 *
 * Run setupMantulReadOnlyApiKey() once from Apps Script Editor, then keep the
 * returned key private. Rotate it by running the setup function again.
 */
var MANTUL_READONLY_API_KEY_PROPERTY_ = 'MANTUL_READONLY_API_KEY';

function setupMantulReadOnlyApiKey() {
  var key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty(MANTUL_READONLY_API_KEY_PROPERTY_, key);
  return { ok: true, apiKey: key, note: 'Simpan key ini secara privat. Jangan membagikannya di chat atau repository.' };
}

function mantulReadOnlyApiResponse_(e) {
  var expected = PropertiesService.getScriptProperties().getProperty(MANTUL_READONLY_API_KEY_PROPERTY_) || '';
  var supplied = String((e && e.parameter && e.parameter.key) || '');
  if (!expected || !supplied || supplied !== expected) {
    return ContentService.createTextOutput(JSON.stringify({
      ok: false, error: 'UNAUTHORIZED', message: 'API key tidak valid atau belum dikonfigurasi.'
    })).setMimeType(ContentService.MimeType.JSON);
  }
  try {
    var apiMode = String((e && e.parameter && e.parameter.api) || '').toLowerCase();
    var payload = apiMode === 'analysis' ? buildMantulReadOnlyAnalysis_()
      : apiMode === 'detail' ? buildMantulReadOnlyDetail_(e)
      : buildMantulReadOnlySummary_();
    return ContentService.createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      ok: false, error: 'SUMMARY_READ_FAILED',
      message: String(err && err.message || err)
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function buildMantulReadOnlySummary_() {
  var ss = getDatabase_();
  var p = PropertiesService.getScriptProperties();
  var result = {
    ok: true,
    readOnly: true,
    generatedAt: new Date().toISOString(),
    spreadsheetId: ss.getId(),
    note: 'Aggregate-only snapshot. No refresh or source mutation is performed.',
    pages: {}
  };

  // PAGE 1 — exact existing P1_FACT schema.
  var p1 = ss.getSheetByName('P1_FACT');
  if (p1 && p1.getLastRow() > 1) {
    analyticsAssertHeaders_(p1, P1_FACT_HEADERS_);
    var v1 = p1.getRange(2, 1, p1.getLastRow() - 1, P1_FACT_HEADERS_.length).getValues();
    var ix1 = {year:0,month:1,subdist:2,subbrand:3,brand:4,category:5,sbu:6,pic:7,
      pfMonthly:8,pfQuarterly:9,value:10,salesType:11,target:12,be:13};
    var total = {rows:v1.length,value:0,target:0,be:0};
    var byMonth={}, byBrand={}, bySubdist={}, bySbu={}, bySalesType={}, bySalesTypeSubdist={};
    function addP1(map,key,row) {
      key = String(key || 'UNKNOWN').trim() || 'UNKNOWN';
      if (!map[key]) map[key] = {rows:0,value:0,target:0,be:0};
      map[key].rows++;
      map[key].value += Number(row[ix1.value]) || 0;
      map[key].target += Number(row[ix1.target]) || 0;
      map[key].be += Number(row[ix1.be]) || 0;
    }
    v1.forEach(function(r) {
      total.value += Number(r[ix1.value]) || 0;
      total.target += Number(r[ix1.target]) || 0;
      total.be += Number(r[ix1.be]) || 0;
      addP1(byMonth, String(r[ix1.year]) + '-' + String(r[ix1.month]), r);
      addP1(byBrand, r[ix1.brand], r);
      addP1(bySubdist, r[ix1.subdist], r);
      addP1(bySbu, r[ix1.sbu], r);
      addP1(bySalesType, r[ix1.salesType], r);
      addP1(bySalesTypeSubdist, String(r[ix1.salesType] || 'UNKNOWN').trim() + ' :: ' + String(r[ix1.subdist] || 'UNKNOWN').trim(), r);
    });
    result.pages.page1 = {source:'P1_FACT',rows:v1.length,total:total,
      byMonth:byMonth,byBrand:byBrand,bySubdist:bySubdist,bySbu:bySbu,bySalesType:bySalesType,
      bySalesTypeSubdist:bySalesTypeSubdist};
  } else {
    result.pages.page1 = {available:false,reason:'P1_FACT_EMPTY_OR_MISSING'};
  }

  // PAGE 2 — AO and EC calculated from valid SUBDIST + CUSTOMER_CODE keys.
  var p2 = ss.getSheetByName('P2_OUTLET_FACT');
  if (p2 && p2.getLastRow() > 1) {
    var h2 = p2.getRange(1,1,1,p2.getLastColumn()).getDisplayValues()[0].map(page2HeaderKey_);
    var c2 = {year:h2.indexOf('YEAR'),month:h2.indexOf('MONTH'),day:h2.indexOf('DD'),
      subdist:h2.indexOf('SUBDIST'),customer:h2.indexOf('CUSTOMER CODE'),brand:h2.indexOf('BRAND'),
      sbu:h2.indexOf('SBU'),salesType:h2.indexOf('SALES TYPE'),value:h2.indexOf('VAL')};
    Object.keys(c2).forEach(function(k){if(c2[k]<0)throw new Error('P2_OUTLET_FACT missing column '+k);});
    var v2 = p2.getRange(2,1,p2.getLastRow()-1,p2.getLastColumn()).getValues();
    var ao=new Set(),ec=new Set(),bySubdist2={},byBrand2={},validRows=0,value2=0;
    v2.forEach(function(r){
      var code=String(r[c2.customer]||'').trim().toUpperCase();
      if(!code||code==='0'||code==='OTHERSB'||code==='#VALUE!')return;
      validRows++;
      var sub=String(r[c2.subdist]||'').trim().toUpperCase();
      ao.add(sub+'|'+code);
      ec.add(sub+'|'+code+'|'+String(r[c2.year])+'|'+String(r[c2.month])+'|'+String(r[c2.day]));
      var val=Number(r[c2.value])||0;value2+=val;
      function add2(map,key){key=String(key||'UNKNOWN');if(!map[key])map[key]={rows:0,value:0};map[key].rows++;map[key].value+=val;}
      add2(bySubdist2,r[c2.subdist]);add2(byBrand2,r[c2.brand]);
    });
    result.pages.page2={source:'P2_OUTLET_FACT',rows:v2.length,validIdentityRows:validRows,
      ao:ao.size,ec:ec.size,value:value2,bySubdist:bySubdist2,byBrand:byBrand2};
  } else result.pages.page2={available:false,reason:'P2_OUTLET_FACT_EMPTY_OR_MISSING'};

  // PAGE 3 — aggregate by sales type, subdist, brand and team.
  var p3 = ss.getSheetByName('P34_EVENT_FACT');
  if (p3 && p3.getLastRow() > 1) {
    var h3=p3.getRange(1,1,1,p3.getLastColumn()).getDisplayValues()[0].map(page2HeaderKey_);
    var c3={year:h3.indexOf('YEAR'),month:h3.indexOf('MONTH'),day:h3.indexOf('DD'),
      customer:h3.indexOf('CUSTOMER CODE'),subdist:h3.indexOf('SUBDIST'),brand:h3.indexOf('BRAND'),
      subbrand:h3.indexOf('SUBBRAND'),category:h3.indexOf('CATEGORY'),salesType:h3.indexOf('SALES TYPE'),
      team:h3.indexOf('TEAM'),salesman:h3.indexOf('SALESMAN'),value:h3.indexOf('VAL'),
      carton:h3.indexOf('CARTON'),rows:h3.indexOf('SOURCE ROWS')};
    Object.keys(c3).forEach(function(k){if(c3[k]<0)throw new Error('P34_EVENT_FACT missing column '+k);});
    var v3=p3.getRange(2,1,p3.getLastRow()-1,p3.getLastColumn()).getValues();
    var byType3={},bySubdist3={},byBrand3={},byTeam3={},byCategory3={},bySubbrand3={},
      byCategorySubbrand3={},monthlyCategory3={},monthlySubbrand3={},subbrandSubdist3={},
      subbrandTeam3={},total3={rows:v3.length,value:0,carton:0,sourceRows:0};
    function add3(map,key,r){
      key=String(key||'UNKNOWN').trim()||'UNKNOWN';
      if(!map[key])map[key]={rows:0,value:0,carton:0,sourceRows:0};
      map[key].rows++;map[key].value+=Number(r[c3.value])||0;
      map[key].carton+=Number(r[c3.carton])||0;map[key].sourceRows+=Number(r[c3.rows])||0;
    }
    function addDim3(map,key,r){
      key=String(key||'UNKNOWN').trim()||'UNKNOWN';
      if(!map[key])map[key]={rows:0,value:0,carton:0,sourceRows:0,aoKeys:{},ecKeys:{}};
      var x=map[key],val=Number(r[c3.value])||0,cart=Number(r[c3.carton])||0;
      x.rows++;x.value+=val;x.carton+=cart;x.sourceRows+=Number(r[c3.rows])||0;
      var code=String(r[c3.customer]||'').trim().toUpperCase();
      var sub=String(r[c3.subdist]||'').trim().toUpperCase();
      var yr=String(r[c3.year]||''),mo=String(r[c3.month]||''),day=String(r[c3.day]||'');
      if(code&&code!=='0'&&code!=='OTHERSB'&&code!=='#VALUE!'){
        x.aoKeys[sub+'|'+code+'|'+yr]=true;
        x.ecKeys[sub+'|'+code+'|'+yr+'|'+mo+'|'+day]=true;
      }
    }
    v3.forEach(function(r){
      total3.value+=Number(r[c3.value])||0;total3.carton+=Number(r[c3.carton])||0;
      total3.sourceRows+=Number(r[c3.rows])||0;
      add3(byType3,r[c3.salesType],r);add3(bySubdist3,r[c3.subdist],r);
      add3(byBrand3,r[c3.brand],r);add3(byTeam3,r[c3.team],r);
      var cat=String(r[c3.category]||'UNKNOWN').trim()||'UNKNOWN';
      var sb=String(r[c3.subbrand]||'UNKNOWN').trim()||'UNKNOWN';
      var period=String(r[c3.year])+'-'+('0'+String(r[c3.month])).slice(-2);
      addDim3(byCategory3,cat,r);addDim3(bySubbrand3,sb,r);
      addDim3(byCategorySubbrand3,cat+' :: '+sb,r);
      addDim3(monthlyCategory3,period+' :: '+cat,r);
      addDim3(monthlySubbrand3,period+' :: '+sb,r);
      add3(subbrandSubdist3,sb+' :: '+String(r[c3.subdist]||'UNKNOWN'),r);
      add3(subbrandTeam3,sb+' :: '+String(r[c3.team]||'UNKNOWN'),r);
    });
    function finalizeDim3(map){
      Object.keys(map).forEach(function(k){
        map[k].ao=Object.keys(map[k].aoKeys).length;
        map[k].ec=Object.keys(map[k].ecKeys).length;
        delete map[k].aoKeys;delete map[k].ecKeys;
      });
      return map;
    }
    result.pages.page3={source:'P34_EVENT_FACT',rows:v3.length,total:total3,
      bySalesType:byType3,bySubdist:bySubdist3,byBrand:byBrand3,byTeam:byTeam3,
      byCategory:finalizeDim3(byCategory3),bySubbrand:finalizeDim3(bySubbrand3),
      byCategorySubbrand:finalizeDim3(byCategorySubbrand3),
      monthlyByCategory:finalizeDim3(monthlyCategory3),monthlyBySubbrand:finalizeDim3(monthlySubbrand3),
      bySubbrandSubdist:subbrandSubdist3,bySubbrandTeam:subbrandTeam3};
  } else result.pages.page3={available:false,reason:'P34_EVENT_FACT_EMPTY_OR_MISSING'};

  result.refresh={salesLastUpdated:p.getProperty('SALES_LAST_UPDATED')||'',
    page2RawUpdated:p.getProperty('PAGE2_RAW_UPDATED')||'',
    readIndexStatus:p.getProperty('MANTUL_READ_INDEX_STATUS')||'',
    page2FactStatus:p.getProperty('PAGE2_FACT_STATUS')||'',
    page34FactStatus:p.getProperty('PAGE34_FACT_STATUS')||''};
  return result;
}


/**
 * Display the already-saved API key in the Apps Script execution log.
 * This function does NOT create, rotate, or modify the key.
 * Run only when you need to retrieve the existing key; keep the log private.
 */
function showMantulReadOnlyApiKeyOnce() {
  var key = PropertiesService.getScriptProperties().getProperty(MANTUL_READONLY_API_KEY_PROPERTY_) || '';
  if (!key) {
    throw new Error('API key belum tersimpan. Jalankan setupMantulReadOnlyApiKey() satu kali terlebih dahulu.');
  }
  Logger.log('MANTUL READ-ONLY API KEY: ' + key);
  return { ok: true, configured: true, message: 'API key ditampilkan di Execution log.' };
}


/**
 * EXTENDED READ-ONLY ANALYSIS API.
 * ?api=analysis&key=<API_KEY>
 * Aggregates all three active pages by time and dashboard dimensions.
 * Never returns raw rows, customer names, customer codes, or transaction records.
 */
function buildMantulReadOnlyAnalysis_() {
  var base = buildMantulReadOnlySummary_();
  var ss = getDatabase_();
  var props = PropertiesService.getScriptProperties();

  function monthKey_(value) {
    var m = typeof page2Month_ === 'function' ? page2Month_(value) : String(value || '').trim().toUpperCase().slice(0,3);
    var ix = PAGE2_MONTHS_.indexOf(m);
    return ix >= 0 ? ('0' + (ix + 1)).slice(-2) : '';
  }
  function dateKey_(year, month, day) {
    var mm = monthKey_(month), dd = Number(day);
    if (!Number(year) || !mm || !Number.isFinite(dd) || dd < 1 || dd > 31) return '';
    return String(Number(year)) + '-' + mm + '-' + ('0' + dd).slice(-2);
  }
  function blank_() { return {rows:0,sourceRows:0,value:0,carton:0}; }
  function add_(map, key, row, valueIx, cartonIx, sourceIx) {
    key = String(key || 'UNKNOWN').trim() || 'UNKNOWN';
    if (!map[key]) map[key] = blank_();
    map[key].rows++;
    map[key].value += Number(row[valueIx]) || 0;
    if (cartonIx >= 0) map[key].carton += Number(row[cartonIx]) || 0;
    map[key].sourceRows += sourceIx >= 0 ? (Number(row[sourceIx]) || 0) : 1;
  }
  function finish_(map) {
    Object.keys(map).forEach(function(k) {
      map[k].value = Math.round(map[k].value * 100) / 100;
      map[k].carton = Math.round(map[k].carton * 1000) / 1000;
    });
    return map;
  }
  function readFact_(sheetName, dimensions, valueHeader, cartonHeader, sourceHeader) {
    var sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() < 2) return {available:false, reason:'FACT_EMPTY_OR_MISSING'};
    var headers = sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(page2HeaderKey_);
    function ix(name, required) {
      var n = headers.indexOf(page2HeaderKey_(name));
      if (n < 0 && required) throw new Error(sheetName + ' missing column ' + name);
      return n;
    }
    var c = {year:ix('YEAR',true),month:ix('MONTH',true),day:ix('DD',true),
      value:ix(valueHeader,true),carton:cartonHeader ? ix(cartonHeader,true) : -1,
      source:sourceHeader ? ix(sourceHeader,true) : -1};
    dimensions.forEach(function(d){c[d]=ix(d,false);});
    var maps = {byDate:{},byMonth:{},dimensions:{},bySalesTypeSubdist:{}};
    dimensions.forEach(function(d){maps.dimensions[d]={};});
    var latestDate = '', physicalRows = sh.getLastRow() - 1, sourceRows = 0, totalValue = 0, totalCarton = 0;
    var batch = 2500;
    for (var start=2; start<=sh.getLastRow(); start+=batch) {
      var count = Math.min(batch,sh.getLastRow()-start+1);
      var rows = sh.getRange(start,1,count,sh.getLastColumn()).getValues();
      rows.forEach(function(r) {
        var date = dateKey_(r[c.year],r[c.month],r[c.day]);
        if (date) {
          if (date > latestDate) latestDate = date;
          add_(maps.byDate,date,r,c.value,c.carton,c.source);
          add_(maps.byMonth,date.slice(0,7),r,c.value,c.carton,c.source);
        }
        totalValue += Number(r[c.value]) || 0;
        if (c.carton >= 0) totalCarton += Number(r[c.carton]) || 0;
        sourceRows += c.source >= 0 ? (Number(r[c.source]) || 0) : 1;
        dimensions.forEach(function(d) {
          if (c[d] >= 0) add_(maps.dimensions[d],r[c[d]],r,c.value,c.carton,c.source);
        });
        if (c['SALES TYPE'] >= 0 && c['SUBDIST'] >= 0) {
          var crossKey = String(r[c['SALES TYPE']] || 'UNKNOWN').trim() + ' :: ' + String(r[c['SUBDIST']] || 'UNKNOWN').trim();
          add_(maps.bySalesTypeSubdist,crossKey,r,c.value,c.carton,c.source);
        }
      });
    }
    finish_(maps.byDate); finish_(maps.byMonth); finish_(maps.bySalesTypeSubdist);
    dimensions.forEach(function(d){finish_(maps.dimensions[d]);});
    return {available:true,source:sheetName,physicalRows:physicalRows,sourceRows:sourceRows,
      latestTransactionDate:latestDate,totalValue:Math.round(totalValue*100)/100,
      totalCarton:Math.round(totalCarton*1000)/1000,byDate:maps.byDate,byMonth:maps.byMonth,
      dimensions:maps.dimensions,bySalesTypeSubdist:maps.bySalesTypeSubdist};
  }

  var page2 = readFact_('P2_OUTLET_FACT',
    ['SALES TYPE','SUBDIST','TEAM','SALESMAN','BRAND','SUB BRAND','CATEGORY','SBU'],
    'VAL',null,'SOURCE ROWS');
  var page3 = readFact_('P34_EVENT_FACT',
    ['SALES TYPE','SUBDIST','TEAM','SALESMAN','BRAND','SUBBRAND','CATEGORY','SBU'],
    'VAL','CARTON','SOURCE ROWS');

  var raw = ss.getSheetByName('RAW_DATA_SALES');
  var index = ss.getSheetByName('P2_EVENT_INDEX');
  var p2 = ss.getSheetByName('P2_OUTLET_FACT');
  var p34 = ss.getSheetByName('P34_EVENT_FACT');
  var latestDates = [page2.latestTransactionDate || '',page3.latestTransactionDate || ''].filter(Boolean).sort();
  var latestDate = latestDates.length ? latestDates[latestDates.length-1] : '';
  var latestPeriod = latestDate ? latestDate.slice(0,7) : '';
  var coverage = {
    latestTransactionDate:latestDate,
    latestPeriod:latestPeriod,
    rawDataSalesRows:raw ? Math.max(0,raw.getLastRow()-1) : null,
    p2EventIndexRows:index ? Math.max(0,index.getLastRow()-1) : null,
    p2OutletFactPhysicalRows:p2 ? Math.max(0,p2.getLastRow()-1) : null,
    p2OutletFactSourceRows:page2.sourceRows || 0,
    p34EventFactPhysicalRows:p34 ? Math.max(0,p34.getLastRow()-1) : null,
    p34EventFactSourceRows:page3.sourceRows || 0,
    readIndexStatus:props.getProperty('MANTUL_READ_INDEX_STATUS') || '',
    page2FactStatus:props.getProperty('PAGE2_FACT_STATUS') || '',
    page34FactStatus:props.getProperty('PAGE34_FACT_STATUS') || '',
    salesLastUpdated:props.getProperty('SALES_LAST_UPDATED') || '',
    page2RawUpdated:props.getProperty('PAGE2_RAW_UPDATED') || ''
  };
  return {
    ok:true,readOnly:true,generatedAt:new Date().toISOString(),
    note:'Aggregate-only analysis snapshot. No refresh, source mutation, or customer-level data is returned.',
    coverage:coverage,
    pages:{
      page1:base.pages.page1,
      page2:page2,
      page3:page3
    },
    consistency:{
      page2VsPage3ValueDelta:Math.round(((page2.totalValue||0)-(page3.totalValue||0))*100)/100,
      page2VsPage3LatestDateMatch:(page2.latestTransactionDate||'')===(page3.latestTransactionDate||''),
      note:'Page 1 remains sourced from P1_FACT. Page 2 and Page 3 are independently sourced from their active FACT sheets; differences are exposed, not silently reconciled.'
    }
  };
}


/**
 * DETAIL READ-ONLY API.
 * ?api=detail&key=...&target=geubrina|restu|all&year=2026&salesType=SOO
 * Reads RAW_DATA_SALES A:Y only. Returns filtered transaction rows plus
 * positive/negative/net aggregates. No sheet, cache, property or trigger writes.
 */
function buildMantulReadOnlyDetail_(e) {
  var ss = getDatabase_();
  var sh = ss.getSheetByName('RAW_DATA_SALES');
  if (!sh || sh.getLastRow() < 2) throw new Error('RAW_DATA_SALES kosong atau tidak ditemukan.');
  var params = (e && e.parameter) || {};
  var target = String(params.target || 'all').trim().toLowerCase();
  if (['all','geubrina','restu'].indexOf(target) < 0) throw new Error('target harus all, geubrina, atau restu.');
  var yearFilter = String(params.year || '2026').trim();
  var salesFilter = String(params.salesType || '').trim().toUpperCase();
  if (salesFilter && ['SO','SOO'].indexOf(salesFilter) < 0) throw new Error('salesType harus SO atau SOO.');
  var limit = Math.max(1, Math.min(500, Number(params.limit) || 200));
  var offset = Math.max(0, Number(params.offset) || 0);
  var last = sh.getLastRow();
  var width = Math.max(25, sh.getLastColumn());
  var headers = sh.getRange(1,1,1,25).getDisplayValues()[0].map(function(x){return String(x).trim().toUpperCase();});
  var required = ['YEAR','MONTH','DD','KODE ITEM','NAMA ITEM','SUBDIST','CUSTOMER_CODE','CUSTOMER_NAME','VAL','QTY','SALES_TYPE','SUB_DIST','PIC','TEAM','SALESMAN'];
  required.forEach(function(h){if(headers.indexOf(h)<0)throw new Error('RAW_DATA_SALES missing column '+h);});
  var ix = {};
  headers.forEach(function(h,i){ix[h]=i;});
  function norm(v){return String(v == null ? '' : v).trim().toUpperCase().replace(/\\s+/g,' ');}
  function isTarget(r) {
    var pic=norm(r[ix.PIC]), customer=norm(r[ix.CUSTOMER_NAME]);
    var g=pic.indexOf('GEUBRINA RIZKI')>=0 || customer.indexOf('GEUBRINA RIZKI')>=0;
    var rest=customer.indexOf('RESTU INDO MEDICA')>=0 || pic.indexOf('RESTU INDO MEDICA')>=0;
    return target==='geubrina' ? g : target==='restu' ? rest : (g||rest);
  }
  function num(v){var n=Number(v);return Number.isFinite(n)?n:0;}
  function key(v){return String(v == null ? '' : v).trim() || '(Kosong)';}
  var summary={matchedRows:0,totalValue:0,positiveRows:0,positiveValue:0,negativeRows:0,negativeValue:0,zeroRows:0,bySalesType:{},bySubdist:{},byMonth:{}};
  var page=[], matchedBefore=0;
  var batch=4000;
  for(var start=2;start<=last;start+=batch){
    var count=Math.min(batch,last-start+1);
    var values=sh.getRange(start,1,count,25).getValues();
    values.forEach(function(r,j){
      if(!isTarget(r))return;
      var y=String(r[ix.YEAR] == null ? '' : r[ix.YEAR]).trim();
      if(yearFilter && y!==yearFilter)return;
      var st=key(r[ix.SALES_TYPE]).toUpperCase();
      if(salesFilter && st!==salesFilter)return;
      var val=num(r[ix.VAL]), sub=key(r[ix.SUB_DIST] || r[ix.SUBDIST]);
      var month=String(r[ix.MONTH] == null ? '' : r[ix.MONTH]).trim();
      var monthNum=Number(month);
      if(monthNum>=1&&monthNum<=12)month=('0'+monthNum).slice(-2);
      var period=y+'-'+month;
      summary.matchedRows++;
      summary.totalValue+=val;
      if(val>0){summary.positiveRows++;summary.positiveValue+=val;}
      else if(val<0){summary.negativeRows++;summary.negativeValue+=val;}
      else summary.zeroRows++;
      function add(map,k){if(!map[k])map[k]={rows:0,value:0,positiveRows:0,positiveValue:0,negativeRows:0,negativeValue:0};var x=map[k];x.rows++;x.value+=val;if(val>0){x.positiveRows++;x.positiveValue+=val;}else if(val<0){x.negativeRows++;x.negativeValue+=val;}}
      add(summary.bySalesType,st);add(summary.bySubdist,sub);add(summary.byMonth,period);
      if(matchedBefore>=offset && page.length<limit){
        var date=y+'-'+month+'-'+('0'+String(r[ix.DD]||'').trim()).slice(-2);
        page.push({sourceRow:start+j,date:date,year:y,month:month,day:String(r[ix.DD]||''),
          salesType:st,subdist:sub,pic:key(r[ix.PIC]),team:key(r[ix.TEAM]),salesman:key(r[ix.SALESMAN]),
          customerCode:key(r[ix.CUSTOMER_CODE]),customerName:key(r[ix.CUSTOMER_NAME]),
          itemCode:key(r[ix['KODE ITEM']]),itemName:key(r[ix['NAMA ITEM']]),
          value:val,qty:num(r[ix.QTY])});
      }
      matchedBefore++;
    });
  }
  function roundMap(map){Object.keys(map).forEach(function(k){map[k].value=Math.round(map[k].value*100)/100;map[k].positiveValue=Math.round(map[k].positiveValue*100)/100;map[k].negativeValue=Math.round(map[k].negativeValue*100)/100;});}
  roundMap(summary.bySalesType);roundMap(summary.bySubdist);roundMap(summary.byMonth);
  summary.totalValue=Math.round(summary.totalValue*100)/100;
  summary.positiveValue=Math.round(summary.positiveValue*100)/100;
  summary.negativeValue=Math.round(summary.negativeValue*100)/100;
  return {ok:true,readOnly:true,source:'RAW_DATA_SALES',target:target,year:yearFilter||'ALL',
    salesType:salesFilter||'ALL',generatedAt:new Date().toISOString(),summary:summary,
    pagination:{offset:offset,limit:limit,returned:page.length,totalMatched:summary.matchedRows,
      hasMore:offset+page.length<summary.matchedRows},
    transactions:page,
    note:'Filtered read-only transaction detail. No source sheets or dashboard data were changed.'};
}
