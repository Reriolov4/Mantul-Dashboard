/**
 * Fast-read Drive JSON cache for large fact tables (P34_EVENT_FACT, P2_OUTLET_FACT).
 * Replaces 35-73s Spreadsheet getValues() calls with ~1-2s Drive JSON reads on filter changes.
 */

function mantulFastReadJson_(cacheKey, expectedSignature, builderFn) {
  const props = PropertiesService.getScriptProperties();
  const filePropKey = 'MANTUL_FAST_FILE_' + cacheKey;
  const sigPropKey = 'MANTUL_FAST_SIG_' + cacheKey;
  const existingFileId = props.getProperty(filePropKey);
  const existingSig = props.getProperty(sigPropKey);

  if (existingFileId && existingSig === expectedSignature) {
    try {
      const file = DriveApp.getFileById(existingFileId);
      const text = file.getBlob().getDataAsString('UTF-8');
      if (text) return JSON.parse(text);
    } catch (e) {
      // Fall through to rebuild
    }
  }

  const data = builderFn();
  try {
    const json = JSON.stringify(data);
    const fileName = 'mantul_fast_cache_' + cacheKey + '.json';
    let file = null;
    if (existingFileId) {
      try {
        file = DriveApp.getFileById(existingFileId);
        file.setContent(json);
      } catch (e) {
        file = null;
      }
    }
    if (!file) {
      file = DriveApp.createFile(fileName, json, MimeType.PLAIN_TEXT);
      props.setProperty(filePropKey, file.getId());
    }
    props.setProperty(sigPropKey, expectedSignature);
  } catch (e) {
    // Non-fatal: still return built data
  }
  return data;
}
