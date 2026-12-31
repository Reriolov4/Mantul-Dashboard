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
    var payload = buildMantulReadOnlySummary_();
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
    var byMonth={}, byBrand={}, bySubdist={}, bySbu={}, bySalesType={};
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
    });
    result.pages.page1 = {source:'P1_FACT',rows:v1.length,total:total,
      byMonth:byMonth,byBrand:byBrand,bySubdist:bySubdist,bySbu:bySbu,bySalesType:bySalesType};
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
      addDim3(subbrandSubdist3,sb+' :: '+String(r[c3.subdist]||'UNKNOWN'),r);
      addDim3(subbrandTeam3,sb+' :: '+String(r[c3.team]||'UNKNOWN'),r);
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
      bySubbrandSubdist:finalizeDim3(subbrandSubdist3),bySubbrandTeam:finalizeDim3(subbrandTeam3)};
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
