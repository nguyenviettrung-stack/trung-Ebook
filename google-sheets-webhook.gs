function initializeLeads() {
  const properties = PropertiesService.getScriptProperties();
  if (properties.getProperty('LEADS_SHEET_ID')) return;
  const spreadsheet = SpreadsheetApp.create('Khách hàng đăng ký nhận ebook - Nguyễn Việt Trung');
  spreadsheet.setSpreadsheetTimeZone('Asia/Ho_Chi_Minh');
  const sheet = spreadsheet.getSheets()[0];
  sheet.setName('Đăng ký ebook');
  sheet.appendRow(['Thời gian đăng ký', 'Họ và tên', 'Số điện thoại', 'Email', 'Nguồn', 'Mã đăng ký']);
  sheet.setFrozenRows(1);
  sheet.getRange('A1:F1').setBackground('#18372c').setFontColor('#ffffff').setFontWeight('bold');
  sheet.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm:ss');
  sheet.getRange('B:F').setNumberFormat('@');
  sheet.setColumnWidths(1, 6, 190);
  sheet.setColumnWidth(4, 260);
  properties.setProperty('LEADS_SHEET_ID', spreadsheet.getId());
  properties.setProperty('LEADS_WEBHOOK_TOKEN', Utilities.getUuid() + Utilities.getUuid());
}

function doPost(e) {
  const result = (saved) => ContentService.createTextOutput(JSON.stringify({saved})).setMimeType(ContentService.MimeType.JSON);
  try {
    const properties = PropertiesService.getScriptProperties();
    const fields = JSON.parse(e.postData.contents);
    const token = properties.getProperty('LEADS_WEBHOOK_TOKEN');
    if (!token || fields.token !== token || typeof fields.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(fields.id)) return result(false);
    if (typeof fields.name !== 'string' || !fields.name || fields.name.length > 70 || typeof fields.phone !== 'string' || !/^(?:\+?84|0)[0-9]{9,10}$/.test(fields.phone) || typeof fields.email !== 'string' || fields.email.length > 254) return result(false);
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = SpreadsheetApp.openById(properties.getProperty('LEADS_SHEET_ID')).getSheetByName('Đăng ký ebook');
      const lastRow = sheet.getLastRow();
      if (lastRow > 1 && sheet.getRange(2, 6, lastRow - 1, 1).createTextFinder(fields.id).matchEntireCell(true).findNext()) return result(true);
      const text = value => /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
      sheet.appendRow([new Date(), text(fields.name), "'" + fields.phone, text(fields.email), 'ebook.nguyenviettrung.com', fields.id]);
      SpreadsheetApp.flush();
      return result(true);
    } finally { lock.releaseLock(); }
  } catch (_) { return result(false); }
}
