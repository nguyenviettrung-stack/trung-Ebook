'use strict';

const { base, zaloReady, preview } = document.body.dataset;
const ebookDialog = document.querySelector('#ebook-dialog');
const pageDialog = document.querySelector('#page-dialog');
const form = document.querySelector('#ebook-form');
const formMessage = document.querySelector('#form-message');
const submit = form.querySelector('button[type="submit"]');
const deliveryPanel = document.querySelector('#delivery-panel');
const zaloLink = document.querySelector('#zalo-link');
let registrationId = crypto.randomUUID();
zaloLink.hidden = zaloReady !== 'true';

for (const launcher of document.querySelectorAll('[data-open-ebook]')) {
  launcher.addEventListener('click', event => {
    event.preventDefault();
    ebookDialog.showModal();
    (form.hidden ? formMessage : form.querySelector('#name')).focus();
  });
}

for (const dialog of [ebookDialog, pageDialog]) {
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { top, right, bottom, left } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
}

for (const link of document.querySelectorAll('[data-preview-image]')) {
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const image = pageDialog.querySelector('img');
    image.src = link.href;
    image.alt = link.querySelector('img').alt.replace(/^Mở /, '');
    pageDialog.showModal();
  });
}

function showMessage(message, error) {
  formMessage.dataset.error = String(error);
  formMessage.hidden = false;
  formMessage.textContent = message;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const fields = new FormData(form);
  submit.disabled = true;
  submit.textContent = 'Đang gửi…';
  formMessage.hidden = true;
  try {
    const response = await fetch(`${base}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: registrationId,
        name: fields.get('name'),
        phone: fields.get('phone'),
        email: fields.get('email'),
        website: fields.get('website'),
        consent: fields.has('consent'),
      }),
    });
    const result = await response.json();
    if (!response.ok || (!result.saved && !result.preview)) {
      showMessage(result.message || 'Chưa lưu được đăng ký. Bạn vui lòng thử lại.', true);
      return;
    }
    showMessage(result.preview
      ? 'Đăng ký thành công ở chế độ xem thử.'
      : result.sent ? 'Đăng ký thành công! Hãy kiểm tra email để nhận ebook.' : fields.get('email') ? 'Đăng ký thành công! Email chưa gửi được. Bạn có thể nhận ebook qua nhóm Zalo.' : 'Đăng ký thành công! Bạn có thể nhận ebook qua nhóm Zalo.', false);
    form.reset();
    form.hidden = true;
    deliveryPanel.hidden = zaloReady !== 'true';
    if (ebookDialog.open) formMessage.focus();
  } catch {
    showMessage('Chưa kết nối được với máy chủ. Bạn vui lòng thử lại.', true);
  } finally {
    submit.disabled = false;
    submit.textContent = 'NHẬN EBOOK NGAY →';
  }
});

if (preview === 'true') {
  zaloLink.addEventListener('click', event => {
    event.preventDefault();
    const message = document.querySelector('#zalo-message');
    message.hidden = false;
    message.textContent = 'Đây là bản xem thử. Nút này sẽ mở lời mời vào nhóm Zalo khi có cấu hình thật.';
  });
}
