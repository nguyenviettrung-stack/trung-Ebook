function initializeLeads() {
  const properties = PropertiesService.getScriptProperties();
  if (properties.getProperty('LEADS_SHEET_ID')) return;
  const spreadsheet = SpreadsheetApp.create('Khách hàng đăng ký nhận ebook - Nguyễn Việt Trung');
  spreadsheet.setSpreadsheetTimeZone('Asia/Ho_Chi_Minh');
  const sheet = spreadsheet.getSheets()[0];
  sheet.setName('Đăng ký ebook');
  sheet.appendRow(['Thời gian đăng ký', 'Họ và tên', 'Số điện thoại', 'Email', 'Nguồn', 'Mã đăng ký', 'Trạng thái email']);
  sheet.setFrozenRows(1);
  sheet.getRange('A1:G1').setBackground('#18372c').setFontColor('#ffffff').setFontWeight('bold');
  sheet.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm:ss');
  sheet.getRange('B:G').setNumberFormat('@');
  sheet.setColumnWidths(1, 7, 190);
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
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = SpreadsheetApp.openById(properties.getProperty('LEADS_SHEET_ID')).getSheetByName('Đăng ký ebook');
      const statusHeader = sheet.getRange('G1');
      if (statusHeader.isBlank()) {
        statusHeader.setValue('Trạng thái email').setBackground('#18372c').setFontColor('#ffffff').setFontWeight('bold');
        sheet.setColumnWidth(7, 190);
      }
      if (statusHeader.getValue() !== 'Trạng thái email') return result(false);
      const lastRow = sheet.getLastRow();
      const existing = lastRow > 1 ? sheet.getRange(2, 6, lastRow - 1, 1).createTextFinder(fields.id).matchEntireCell(true).findNext() : null;
      if (fields.action === 'emailStatus') {
        if (!existing || !['Đã gửi', 'Gửi thất bại', 'Chưa cấu hình'].includes(fields.status)) return result(false);
        const status = sheet.getRange(existing.getRow(), 7);
        if (status.getValue() !== 'Đã gửi') status.setValue(fields.status);
        SpreadsheetApp.flush();
        return result(true);
      }
      if (typeof fields.name !== 'string' || !fields.name || fields.name.length > 70 || typeof fields.phone !== 'string' || !/^(?:\+?84|0)[0-9]{9,10}$/.test(fields.phone) || typeof fields.email !== 'string' || fields.email.length > 254) return result(false);
      if (existing) return result(true);
      const text = value => /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
      sheet.appendRow([new Date(), text(fields.name), "'" + fields.phone, text(fields.email), 'ebook.nguyenviettrung.com', fields.id, fields.email ? 'Chờ gửi' : 'Không có email']);
      SpreadsheetApp.flush();
      return result(true);
    } finally { lock.releaseLock(); }
  } catch (_) { return result(false); }
}
