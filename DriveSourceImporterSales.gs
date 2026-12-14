function mantulDriveBuildMasters_() {
  var ss=getDatabase_(),skuSheet=ss.getSheetByName('SKU'),mapSheet=ss.getSheetByName('MAPPING TEAM');
  if(!skuSheet||!mapSheet)throw new Error('Master SKU dan MAPPING TEAM wajib tersedia.');
  var skuValues=skuSheet.getDataRange().getValues(),skuHead=(skuValues.shift()||[]).map(mantulDriveNorm_),skuMap={};
  skuValues.forEach(function(r){
    var code=mantulDriveCode_(mantulDriveValue_(r,skuHead,['ITEM_CODE','KODE ITEM'],false));
    if(!code)return;
    skuMap[code]={
      itemName:mantulDriveValue_(r,skuHead,['PRODUCT_DESC'],false)||'',
      subBrand:mantulDriveValue_(r,skuHead,['SUB_BRAND'],false)||'',
      brand:mantulDriveValue_(r,skuHead,['BRAND'],false)||'',
      dot:mantulDriveValue_(r,skuHead,['DOT'],false)||'',
      category:mantulDriveValue_(r,skuHead,['CATEGORY'],false)||'',
      pfMonthly:mantulDriveValue_(r,skuHead,['PF Bulanan'],false)||'',
      pfQuarterly:mantulDriveValue_(r,skuHead,['PF Triwulan'],false)||'',
      uom:mantulDriveNum_(mantulDriveValue_(r,skuHead,['UOM'],false)),
      sbu:mantulDriveValue_(r,skuHead,['SBU'],false)||''
    };
  });
  var mapValues=mapSheet.getDataRange().getValues(),customers={},routes={},routeComposite={},teams={},specialSubdist={};
  mapValues.slice(1).forEach(function(r){
    var sub=mantulDriveCode_(r[1]),cust=mantulDriveCode_(r[2]);
    if(sub&&cust)customers[sub+'|'+cust]={name:r[3]||'',code:cust,subdist:sub};
    // KODE_BUATAN prefix is source SUBDIST; its suffix is target SUB_DIST.
    // Display columns can be inconsistent, notably for GMP LGS.
    var routeKey=mantulDriveCode_(r[6]),type=mantulDriveCode_(r[8]);
    var marker=type==='SOO'?'SOO':(type==='SO'?'SO':''),markerAt=marker?routeKey.indexOf(marker):-1;
    var routeSub=markerAt>0?routeKey.slice(0,markerAt):'';
    if(routeSub&&type){
      var suffix=routeKey.slice(markerAt+marker.length);
      var route={subDist:suffix||'0',pic:mantulDriveCode_(r[10]),mappingKey:routeKey,displaySubdist:mantulDriveCode_(r[7])};
      routeComposite[routeKey]=route;
      if(type==='SOO'&&!routes[routeSub+'|'+type])routes[routeSub+'|'+type]=route;
    }
    var teamSub=mantulDriveCode_(r[14]),teamCust=mantulDriveCode_(r[16]);
    if(teamSub&&teamCust)teams[teamSub+'|'+teamCust]={team:r[18]||'',salesman:r[20]||''};
    var specialSub=mantulDriveCode_(r[22]),specialCode=mantulDriveCode_(r[23]);
    if(specialSub&&specialCode)specialSubdist[specialSub+'|'+specialCode]={
      channelCode:mantulDriveNum_(r[24]),customerName:r[26]||r[25]||'',subDist:mantulDriveCode_(r[27])
    };
  });
  return {sku:skuMap,customers:customers,routes:routes,routeComposite:routeComposite,teams:teams,specialSubdist:specialSubdist};
}

function mantulDriveBuildRawRow_(x,masters,issues) {
  var code=mantulDriveCode_(x.itemCode),sku=masters.sku[code];
  if(!sku)issues.push({code:'UNKNOWN_SKU',itemCode:code});
  if(!x.date)issues.push({code:'INVALID_DATE'});
  if(!x.customerCode)issues.push({code:'MISSING_CUSTOMER_CODE'});
  var customerKey=x.subdist+'|'+mantulDriveCode_(x.customerCode),cust=masters.customers[customerKey];
  if(x.requireCustomerMap&&!cust)issues.push({code:'UNMAPPED_CUSTOMER',subdist:x.subdist,customerCode:x.customerCode,customerName:x.customerName||''});
  var route=x.routeOverride||(x.routeKey&&masters.routeComposite?masters.routeComposite[x.routeKey]:null)||masters.routes[x.subdist+'|'+x.salesType];
  if(!route)issues.push({code:'MISSING_ROUTE_MAPPING',subdist:x.subdist,salesType:x.salesType,routeKey:x.routeKey||''});
  var team=masters.teams[customerKey]||{team:'SALESMAN',salesman:'SALESMAN '+x.subdist};
  var qty=mantulDriveNum_(x.qty),val=mantulDriveNum_(x.value);
  if(qty===null||val===null)issues.push({code:'INVALID_QTY_OR_VALUE'});
  var uom=sku&&sku.uom;
  if(!uom||uom<=0)issues.push({code:'MISSING_UOM',itemCode:code});
  var carton=qty!==null&&uom>0?Math.round((qty/uom)*1000)/1000:null,d=x.date||{};
  return [
    d.year||'',MANTUL_DRIVE_MONTHS_[Math.max(0,(d.month||1)-1)]||'',d.day||'',code,
    sku?sku.itemName:(x.itemName||''),sku?sku.subBrand:'',sku?sku.brand:'',carton,
    x.subdist||'',mantulDriveCode_(x.customerCode),x.customerName||(cust&&cust.name)||'',
    x.channelCode==null?'':x.channelCode,val,qty,x.salesType||'SOO',route?route.subDist:'',
    route?route.pic:'',team.team||'SALESMAN',team.salesman||('SALESMAN '+x.subdist),
    sku?sku.category:'',sku?sku.dot:'',sku?sku.sbu:'',sku?sku.pfMonthly:'',
    sku?sku.pfQuarterly:'',sku?sku.itemName:''
  ];
}

function mantulDriveDuplicateExtraCount_(rows) {
  var seen=Object.create(null),duplicates=0;
  (rows||[]).forEach(function(row){
    var key=JSON.stringify(row);
    if(Object.prototype.hasOwnProperty.call(seen,key))duplicates++;
    else seen[key]=1;
  });
  return duplicates;
}

/**
 * Compare duplicate counts over the same staged population.
 * For EPM Monthly, raw TENDER duplicates are separated from non-TENDER
 * duplicates, while collisions introduced by RAW normalization are reported
 * independently. Nothing is removed or deduplicated.
 */
function mantulDriveDuplicateBreakdown_(matrix,startRow,typeColumn,stagedRows) {
  var rawRows=[],tenderRows=[],nonTenderRows=[],tenderGroup=typeColumn>=0?'TENDER':'';
  (matrix||[]).slice(startRow||0).forEach(function(row){
    if(!row||!row.some(function(v){return v!==''&&v!==null&&v!==undefined;}))return;
    rawRows.push(row);
    if(typeColumn<0||mantulDriveCode_(row[typeColumn])===tenderGroup)tenderRows.push(row);
    else nonTenderRows.push(row);
  });
  var rawExtra=mantulDriveDuplicateExtraCount_(rawRows);
  var tenderExtra=mantulDriveDuplicateExtraCount_(tenderRows);
  var nonTenderExtra=mantulDriveDuplicateExtraCount_(nonTenderRows);
  var stagedExtra=mantulDriveDuplicateExtraCount_(stagedRows||[]);
  var normalizationCollisions=stagedExtra-tenderExtra;
  return {
    rawRows:rawRows.length,
    tenderRows:tenderRows.length,
    nonTenderRows:nonTenderRows.length,
    rawExtraTotal:rawExtra,
    rawExtraTender:tenderExtra,
    rawExtraNonTender:nonTenderExtra,
    stagedExtra:stagedExtra,
    normalizationCollisions:normalizationCollisions,
    invariantOk:normalizationCollisions>=0,
    deletedRows:0
  };
}

function mantulDriveMakeLineIdentity_(sourceKey,x,documentNo,sourceRowNumber,occurrences) {
  var hasDocument=documentNo!==null&&documentNo!==undefined&&String(documentNo).trim()!=='';
  var doc=hasDocument?String(documentNo).trim():('ROW'+sourceRowNumber);
  // Raw source references keep identity stable across customer-code/route remapping.
  var base=[sourceKey,mantulDriveCode_(x.sourceEntityRef||x.subdist),mantulDriveCode_(doc),
    mantulDriveCode_(x.sourceCustomerRef||x.customerCode),mantulDriveCode_(x.sourceItemRef||x.itemCode)].join('|');
  occurrences[base]=(occurrences[base]||0)+1;
  return {sourceLineKey:base+'|'+occurrences[base],documentNo:hasDocument?String(documentNo).trim():'',
    sourceEntityRef:String(x.sourceEntityRef||x.subdist||''),sourceCustomerRef:String(x.sourceCustomerRef||x.customerCode||''),
    sourceItemRef:String(x.sourceItemRef||x.itemCode||''),sourceRowNumber:sourceRowNumber,
    identityQuality:hasDocument?'DOCUMENT_COMPOSITE':'ROW_FALLBACK'};
}

function mantulDriveParseSales_(sourceKey,matrix,masters) {
  var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[sourceKey];
  if(!cfg||cfg.kind!=='sales')throw new Error('Source sales tidak dikenal: '+sourceKey);
  var parser=cfg.parser,aliases,headerInfo,out=[],lineIdentities=[],identityOccurrences={},issues=[],nonSales=0,assumptions=[];
  if(parser==='EPM_DAILY'){
    aliases=[['TRX_DATE'],['ITEM'],['BANYAK'],['TOTAL_HARGA'],['KODE_CABANG'],['SHIP_TO_ADDRESS']];
    headerInfo=mantulDriveFindHeader_(matrix,aliases,10);
    var h=headerInfo.headers,cDate=mantulDriveCol_(h,['TRX_DATE'],true),cItem=mantulDriveCol_(h,['ITEM'],true),
      cQty=mantulDriveCol_(h,['BANYAK'],true),cVal=mantulDriveCol_(h,['TOTAL_HARGA'],true),
      cBranch=mantulDriveCol_(h,['KODE_CABANG'],true),cShip=mantulDriveCol_(h,['SHIP_TO_ADDRESS'],true),
      cChannel=mantulDriveCol_(h,['KODE_SALUR'],false),cName=mantulDriveCol_(h,['LANGGANAN','NAMA LANGGANAN'],false),
      cDoc=mantulDriveCol_(h,['TRX_NUMBER','TRX NO','NO TRX','NO FAKTUR','NO INVOICE'],false);
    matrix.slice(headerInfo.row+1).forEach(function(r,i){
      if(!r||!r.some(function(v){return v!==''&&v!==null;}))return;
      var item=String(r[cItem]||'').split(' - ')[0].trim(),ship=String(r[cShip]||'').match(/^\s*(\d+)/);
      var branch=mantulDriveCode_(r[cBranch]),entity='EPM '+branch,customerCode=ship?ship[1]:'';
      var special=masters.specialSubdist[entity+'|'+mantulDriveCode_(customerCode)],salesType=special?'SO':'SOO';
      var routeKey=special?(entity+'SO'+(special.subDist||'')):null;
      var route=special?(masters.routeComposite[routeKey]||masters.routeComposite[entity+'SO'+String(special.customerName||'')]):masters.routes[entity+'|SOO'];
      if(special&&!route)issues.push({code:'MISSING_COMPOSITE_PIC_MAPPING',subdist:entity,customerCode:customerCode});
      var x={date:mantulDriveDateParts_(r[cDate]),itemCode:item,qty:r[cQty],value:r[cVal],subdist:entity,
        customerCode:customerCode,customerName:cName>=0?r[cName]:'',sourceEntityRef:r[cBranch],
        sourceCustomerRef:r[cShip],sourceItemRef:item,
        channelCode:cChannel>=0?mantulDriveNum_(r[cChannel]):(special?special.channelCode:null),
        salesType:salesType,routeOverride:special?{subDist:special.subDist,pic:route?route.pic:''}:null,
        routeKey:routeKey,requireCustomerMap:true};
      out.push(mantulDriveBuildRawRow_(x,masters,issues));
      lineIdentities.push(mantulDriveMakeLineIdentity_(sourceKey,x,cDoc>=0?r[cDoc]:'',headerInfo.row+2+i,identityOccurrences));
    });
  }else if(parser==='EPM_MONTHLY'){
    aliases=[['Day of TRX_DATE'],['BRANCH_CODE'],['SHIP_TO_ID'],['ITEM_CODE'],['GROSS_SALES_AMOUNT'],['SALES_QTY'],['TRANS_TYPE_GROUP']];
    headerInfo=mantulDriveFindHeader_(matrix,aliases,5);
    var hm=headerInfo.headers,cmDate=mantulDriveCol_(hm,['Day of TRX_DATE'],true),
      cmBranch=mantulDriveCol_(hm,['BRANCH_CODE'],true),cmShip=mantulDriveCol_(hm,['SHIP_TO_ID'],true),
      cmItem=mantulDriveCol_(hm,['ITEM_CODE'],true),cmVal=mantulDriveCol_(hm,['GROSS_SALES_AMOUNT'],true),
      cmQty=mantulDriveCol_(hm,['SALES_QTY'],true),cmType=mantulDriveCol_(hm,['TRANS_TYPE_GROUP'],true),
      cmName=mantulDriveCol_(hm,['CUSTOMER_NAME'],false),cmChannel=mantulDriveCol_(hm,['Kode Salur'],false),
      cmDoc=mantulDriveCol_(hm,['TRX_NUMBER','TRX NO','NO TRX','TRX_ID','NO INVOICE'],false);
    matrix.slice(headerInfo.row+1).forEach(function(r,sourceIdx){
      if(!r||!r.some(function(v){return v!==''&&v!==null;}))return;
      if(mantulDriveCode_(r[cmType])!=='TENDER'){nonSales++;return;}
      var ship=String(r[cmShip]||'').match(/(?:EPM_)?(\d+)/i),branch=mantulDriveCode_(r[cmBranch]),channel=null;
      if(cmChannel>=0){var ch=String(r[cmChannel]||'').match(/(?:EPM[_\s-]*)?(\d+)/i);channel=ch?Number(ch[1]):null;}
      var entity='EPM '+branch,customerCode=ship?ship[1]:'';
      var special=masters.specialSubdist[entity+'|'+mantulDriveCode_(customerCode)],salesType=special?'SO':'SOO';
      var routeKey=special?(entity+'SO'+(special.subDist||'')):null;
      var route=special?(masters.routeComposite[routeKey]||masters.routeComposite[entity+'SO'+String(special.customerName||'')]):masters.routes[entity+'|SOO'];
      if(special&&!route)issues.push({code:'MISSING_COMPOSITE_PIC_MAPPING',subdist:entity,customerCode:customerCode});
      var x={date:mantulDriveDateParts_(r[cmDate]),itemCode:r[cmItem],qty:r[cmQty],value:r[cmVal],
        subdist:entity,customerCode:customerCode,customerName:cmName>=0?r[cmName]:'',
        sourceEntityRef:r[cmBranch],sourceCustomerRef:r[cmShip],sourceItemRef:r[cmItem],
        channelCode:channel==null&&special?special.channelCode:channel,
        salesType:salesType,routeOverride:special?{subDist:special.subDist,pic:route?route.pic:''}:null,
        routeKey:routeKey,requireCustomerMap:true};
      out.push(mantulDriveBuildRawRow_(x,masters,issues));
      lineIdentities.push(mantulDriveMakeLineIdentity_(sourceKey,x,cmDoc>=0?r[cmDoc]:'',headerInfo.row+2+sourceIdx,identityOccurrences));
    });
    assumptions.push('EPM Monthly TENDER menggantikan EPM Daily untuk periode/subdist yang sama; jangan dijumlahkan.');
    assumptions.push('OTHERSB/non-TENDER tidak masuk RAW transaksi; perlu domain budget terpisah jika akan dipakai.');
  }else if(parser==='GMP_DAILY'){
    aliases=[['Tgl Ref'],['Kode Cust'],['Kode'],['Qty'],['Total(MU)'],['No. Urut']];
    headerInfo=mantulDriveFindHeader_(matrix,aliases,10);
    var hg=headerInfo.headers,gDate=mantulDriveCol_(hg,['Tgl Ref'],true),gEntity=mantulDriveCol_(hg,['No. Urut'],true),
      gCust=mantulDriveCol_(hg,['Kode Cust'],true),gName=mantulDriveCol_(hg,['Nama Cust'],false),
      gItem=mantulDriveCol_(hg,['Kode'],true),gQty=mantulDriveCol_(hg,['Qty'],true),
      gVal=mantulDriveCol_(hg,['Total(MU)'],true),
      gDoc=mantulDriveCol_(hg,['No. Ref','No Ref','No. Faktur','No Faktur','No Invoice'],false);
    matrix.slice(headerInfo.row+1).forEach(function(r,sourceIdx){
      if(!r||!r.some(function(v){return v!==''&&v!==null;}))return;
      var entity=mantulDriveCode_(r[gEntity]).replace(/^GMP\s*/,''),code=mantulDriveCode_(r[gItem]).replace(/^KBO/,'');
      var x={date:mantulDriveDateParts_(r[gDate]),itemCode:code,qty:r[gQty],value:r[gVal],
        subdist:'GMP '+entity,customerCode:r[gCust],customerName:gName>=0?r[gName]:'',
        sourceEntityRef:r[gEntity],sourceCustomerRef:r[gCust],sourceItemRef:r[gItem],
        channelCode:666,salesType:'SOO'};
      out.push(mantulDriveBuildRawRow_(x,masters,issues));
      lineIdentities.push(mantulDriveMakeLineIdentity_(sourceKey,x,gDoc>=0?r[gDoc]:'',headerInfo.row+2+sourceIdx,identityOccurrences));
    });
    assumptions.push('KODE SALUR 666 dipakai sebagai default historis GMP; perlu persetujuan pemilik sebelum publish.');
  }else if(parser==='DB_DAILY'){
    aliases=[['Nama_Distributor'],['Kode_Outlet'],['Tgl_Faktur'],['Kode_Barang'],['Qty'],['Total']];
    headerInfo=mantulDriveFindHeader_(matrix,aliases,5);
    var hd=headerInfo.headers,dDate=mantulDriveCol_(hd,['Tgl_Faktur'],true),dEntity=mantulDriveCol_(hd,['Nama_Distributor'],true),
      dCust=mantulDriveCol_(hd,['Kode_Outlet'],true),dName=mantulDriveCol_(hd,['Nama_Outlet'],false),
      dItem=mantulDriveCol_(hd,['Kode_Barang'],true),dQty=mantulDriveCol_(hd,['Qty'],true),
      dVal=mantulDriveCol_(hd,['Total'],true),dDoc=mantulDriveCol_(hd,['No_Faktur','No Faktur','No Invoice'],false);
    matrix.slice(headerInfo.row+1).forEach(function(r,sourceIdx){
      if(!r||!r.some(function(v){return v!==''&&v!==null;}))return;
      var entity=mantulDriveCode_(r[dEntity]).replace(/^DB\s*/,'');
      var x={date:mantulDriveDateParts_(r[dDate]),itemCode:r[dItem],qty:r[dQty],value:r[dVal],
        subdist:'DB '+entity,customerCode:r[dCust],customerName:dName>=0?r[dName]:'',
        sourceEntityRef:r[dEntity],sourceCustomerRef:r[dCust],sourceItemRef:r[dItem],
        channelCode:666,salesType:'SOO'};
      out.push(mantulDriveBuildRawRow_(x,masters,issues));
      lineIdentities.push(mantulDriveMakeLineIdentity_(sourceKey,x,dDoc>=0?r[dDoc]:'',headerInfo.row+2+sourceIdx,identityOccurrences));
    });
    assumptions.push('VAL memakai Total, bukan Jumlah; KODE SALUR 666 dipakai sebagai default historis DB dan perlu persetujuan sebelum publish.');
  }
  assumptions.push('CARTON sementara dihitung dari SKU.UOM; wajib dibandingkan dengan CARTON historis per SUBDIST+SKU sebelum publish.');
  var duplicateBreakdown=mantulDriveDuplicateBreakdown_(matrix,headerInfo.row+1,
    parser==='EPM_MONTHLY'?cmType:-1,out);
  // The publish-facing duplicate count must describe the rows actually staged.
  var exactDuplicateSourceRows=duplicateBreakdown.rawExtraTender;
  var identityFallbackRows=lineIdentities.filter(function(x){return x.identityQuality==='ROW_FALLBACK';}).length;
  var identitySet={};lineIdentities.forEach(function(x){identitySet[x.sourceLineKey]=true;});
  var uniqueLineIdentityCount=Object.keys(identitySet).length;
  if(identityFallbackRows)issues.push({code:'SOURCE_LINE_ID_FALLBACK',count:identityFallbackRows});
  for(var dup=0;dup<exactDuplicateSourceRows;dup++)issues.push({code:'EXACT_DUPLICATE_SOURCE_ROW'});
  for(var nonTenderDup=0;nonTenderDup<duplicateBreakdown.rawExtraNonTender;nonTenderDup++)
    issues.push({code:'NON_TENDER_EXACT_DUPLICATE_SOURCE_ROW'});
  for(var collision=0;collision<Math.max(0,duplicateBreakdown.normalizationCollisions);collision++)
    issues.push({code:'NORMALIZED_STAGING_COLLISION'});
  if(!duplicateBreakdown.invariantOk)issues.push({code:'DUPLICATE_METRIC_INVARIANT_FAILED',
    rawTenderExtra:duplicateBreakdown.rawExtraTender,stagedExtra:duplicateBreakdown.stagedExtra});
  if(duplicateBreakdown.rawExtraTotal)assumptions.push(
    'Baris identik: TENDER sumber '+duplicateBreakdown.rawExtraTender+
    ', non-TENDER '+duplicateBreakdown.rawExtraNonTender+
    ', kolisi normalisasi staging '+duplicateBreakdown.normalizationCollisions+
    '. Seluruh baris dipertahankan; tidak ada deduplikasi otomatis.');
  var totals=out.reduce(function(a,r){a.rows++;a.value+=Number(r[12])||0;a.qty+=Number(r[13])||0;a.negative+=(Number(r[12])||0)<0?1:0;return a;},
    {rows:0,value:0,qty:0,negative:0});
  return {sourceKey:sourceKey,rows:out,lineIdentities:lineIdentities,identityFallbackRows:identityFallbackRows,
    uniqueLineIdentityCount:uniqueLineIdentityCount,issues:issues,nonSalesRows:nonSales,
    exactDuplicateSourceRows:exactDuplicateSourceRows,duplicateBreakdown:duplicateBreakdown,
    totals:totals,assumptions:assumptions};
}
