'use strict';

const { base, emailReady, zaloReady, preview } = document.body.dataset;
const ebookDialog = document.querySelector('#ebook-dialog');
const pageDialog = document.querySelector('#page-dialog');
const emailOption = document.querySelector('#email-option');
const zaloOption = document.querySelector('#zalo-option');
const emailPanel = document.querySelector('#email-panel');
const zaloPanel = document.querySelector('#zalo-panel');
const form = document.querySelector('#ebook-form');
const formMessage = document.querySelector('#form-message');
const submit = form.querySelector('button[type="submit"]');
const zaloLink = document.querySelector('#zalo-link');

form.hidden = emailReady !== 'true';
document.querySelector('#email-unavailable').hidden = emailReady === 'true';
zaloLink.hidden = zaloReady !== 'true';
if (zaloReady !== 'true') document.querySelector('#zalo-copy').textContent = 'Nhóm Zalo đang được chuẩn bị.';

function chooseChannel(email) {
  emailOption.setAttribute('aria-pressed', String(email));
  zaloOption.setAttribute('aria-pressed', String(!email));
  emailPanel.hidden = !email;
  zaloPanel.hidden = email;
}

emailOption.addEventListener('click', () => chooseChannel(true));
zaloOption.addEventListener('click', () => chooseChannel(false));

for (const launcher of document.querySelectorAll('[data-open-ebook]')) {
  launcher.addEventListener('click', event => {
    event.preventDefault();
    const useEmail = emailReady === 'true' || zaloReady !== 'true';
    chooseChannel(useEmail);
    ebookDialog.showModal();
    (useEmail ? emailOption : zaloOption).focus();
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
    const response = await fetch(`${base}/api/ebook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: fields.get('name'),
        email: fields.get('email'),
        website: fields.get('website'),
        consent: fields.has('consent'),
      }),
    });
    const result = await response.json();
    if (!response.ok || (!result.sent && !result.preview)) {
      showMessage(result.message || 'Chưa gửi được email. Bạn vui lòng thử lại.', true);
      return;
    }
    showMessage(result.preview
      ? 'Biểu mẫu đã hoạt động trong chế độ xem thử. Chưa có email nào được gửi.'
      : 'Đã gửi đường dẫn tải ebook. Hãy kiểm tra hộp thư đến và mục Thư rác.', false);
    form.reset();
    if (ebookDialog.open && !emailPanel.hidden) formMessage.focus();
  } catch {
    showMessage('Chưa kết nối được với máy chủ. Bạn vui lòng thử lại.', true);
  } finally {
    submit.disabled = false;
    submit.textContent = 'Gửi ebook cho tôi ↗';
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
