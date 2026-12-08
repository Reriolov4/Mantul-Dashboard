function mantulDriveParseStock_(sourceKey, sheets) {
  var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[sourceKey];
  if (!cfg || cfg.kind!=='stock') throw new Error('Source stock tidak dikenal: '+sourceKey);
  var matrix=(sheets||[]).reduce(function(best,s){return s.rows.length>(best?best.rows.length:0)?s:best;},null);
  if (!matrix) throw new Error('Sheet stock kosong.');
  var rows=matrix.rows, parser=cfg.parser, result=[], headerInfo, h;
  if (parser==='STOCK_EPM') {
    headerInfo=mantulDriveFindHeader_(rows,[['TANGGAL'],['ORGCODE'],['KODEPROD'],['UNITBAIK_GOOD'],['UNITBDP']],5);
    h=headerInfo.headers;
    var cDate=mantulDriveCol_(h,['TANGGAL'],true),cEntity=mantulDriveCol_(h,['ORGCODE'],true),
      cSupplier=mantulDriveCol_(h,['SUP_NAME'],false),cCode=mantulDriveCol_(h,['KODEPROD'],true),
      cName=mantulDriveCol_(h,['PRODNAME'],false),cGood=mantulDriveCol_(h,['UNITBAIK_GOOD'],true),
      cBdp=mantulDriveCol_(h,['UNITBDP'],true);
    rows.slice(headerInfo.row+1).forEach(function(r){
      if (!r || !r[cCode]) return;
      var d=mantulDriveDateParts_(r[cDate]);
      result.push({reportDate:d,entity:'EPM '+mantulDriveCode_(r[cEntity]),supplier:cSupplier>=0?r[cSupplier]:'',
        itemCode:mantulDriveCode_(r[cCode]),itemName:cName>=0?r[cName]:'',
        goodStock:mantulDriveNum_(r[cGood]),bdp:mantulDriveNum_(r[cBdp]),closingStock:null,
        uomStd:'',uomTrans:'',sourceKey:sourceKey});
    });
  } else {
    var aliases=parser==='STOCK_DB'?[['Kode Barang'],['Nama Barang'],['S. Akhir']]:
      [['Kode Brg'],['Nama Brg'],['Saldo Akhir']];
    headerInfo=mantulDriveFindHeader_(rows,aliases,12);h=headerInfo.headers;
    var cCode2=mantulDriveCol_(h,parser==='STOCK_DB'?['Kode Barang']:['Kode Brg'],true),
      cName2=mantulDriveCol_(h,parser==='STOCK_DB'?['Nama Barang']:['Nama Brg'],true),
      cClose=mantulDriveCol_(h,['S. Akhir','S.Akhir','Saldo Akhir'],true),
      cStd=mantulDriveCol_(h,['Sat Std'],false),cTrans=mantulDriveCol_(h,['Sat Trans'],false);
    var periodText='';
    for(var q=0;q<Math.min(headerInfo.row,5);q++) periodText+=' '+(rows[q]||[]).join(' ');
    var dateMatches=periodText.match(/(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3,}[-\s]\d{2,4})/g);
    var periodEnd=dateMatches&&dateMatches.length?mantulDriveDateParts_(dateMatches[dateMatches.length-1]):null;
    rows.slice(headerInfo.row+1).forEach(function(r){
      var code=mantulDriveCode_(r[cCode2]);
      if (!code || code==='OTC' || !r[cName2]) return;
      result.push({reportDate:periodEnd,entity:cfg.entity,supplier:'',
        itemCode:code.replace(/^KBO/,''),itemName:r[cName2],
        goodStock:null,bdp:null,closingStock:mantulDriveNum_(r[cClose]),
        uomStd:cStd>=0?r[cStd]:'',uomTrans:cTrans>=0?r[cTrans]:'',
        sourceKey:sourceKey});
    });
  }
  return {sourceKey:sourceKey,rows:result,totals:{rows:result.length},
    assumptions:['Stock adalah snapshot terpisah; jangan dicampur ke RAW_DATA_SALES.',
      'DOI/Saran PO belum dihitung sebelum UOM, tanggal snapshot, dan semantik BDP tervalidasi.']};
}
