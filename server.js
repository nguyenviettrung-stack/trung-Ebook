'use strict';

const http = require('node:http');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');

const env = process.env;
const production = env.NODE_ENV === 'production';
const productionOrigin = 'https://ebook.nguyenviettrung.com';
const basePath = env.BASE_PATH ?? (production ? '' : '/tangebook');
const preview = !production && env.SITE_PREVIEW === '1';
const publicOrigin = env.PUBLIC_ORIGIN || (production ? productionOrigin : '');
const title = 'ChatGPT – Trợ Lý Đầu Tư Chứng Khoán 24/7';
const mailAddress = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

if (!/^(?:\/[a-z0-9-]+)*$/.test(basePath) || (publicOrigin && new URL(publicOrigin).origin !== publicOrigin)) {
  throw new Error('BASE_PATH hoặc PUBLIC_ORIGIN không hợp lệ');
}

function destination(value, host, path) {
  if (!value) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.host !== host || url.username || url.password || !path.test(url.pathname)) {
    throw new Error(`Đường dẫn ${host} không hợp lệ`);
  }
  return url.href;
}

const driveUrl = destination(env.EBOOK_DRIVE_URL, 'drive.google.com', /^\/(file\/d\/[^/]+(?:\/view)?\/?|drive\/folders\/[^/]+\/?|(?:uc|open)\/?)$/);
const zaloUrl = destination(env.ZALO_GROUP_URL, 'zalo.me', /^\/g\/[^/]+\/?$/);
const mailFrom = env.MAIL_FROM || env.SMTP_USER;
const smtpPort = Number(env.SMTP_PORT || 465);
const mail = driveUrl && env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && mailAddress.test(mailFrom || '')
  ? require('nodemailer').createTransport({
      host: env.SMTP_HOST,
      port: smtpPort,
      secure: smtpPort === 465,
      requireTLS: smtpPort !== 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: 12_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    })
  : null;

const sheetsUrl = destination(env.LEADS_WEBHOOK_URL, 'script.google.com', /^\/macros\/s\/[^/]+\/exec$/);
const sheetsToken = env.LEADS_WEBHOOK_TOKEN;

const publicPath = join(__dirname, 'public');
const canonicalOrigin = publicOrigin || productionOrigin;
const canonicalUrl = `${canonicalOrigin}${publicOrigin ? basePath : ''}/`;
const downloadUrl = `${canonicalUrl}tai-ebook`;
const homePage = readFileSync(join(publicPath, 'index.html'), 'utf8')
  .replaceAll('{{base}}', basePath)
  .replaceAll('{{origin}}', canonicalOrigin)
  .replaceAll('{{canonical}}', canonicalUrl)
  .replace('{{emailReady}}', String(Boolean(mail || preview)))
  .replace('{{zaloReady}}', String(Boolean(zaloUrl || preview)))
  .replace('{{preview}}', String(preview));

const assetTypes = {
  'site.css': 'text/css; charset=utf-8',
  'fonts.css': 'text/css; charset=utf-8',
  'site.js': 'text/javascript; charset=utf-8',
  'cover.jpg': 'image/jpeg',
  'author.jpg': 'image/jpeg',
  'preview-1.jpg': 'image/jpeg',
  'preview-2.jpg': 'image/jpeg',
  'preview-3.jpg': 'image/jpeg',
  'share.jpg': 'image/jpeg',
  'favicon.svg': 'image/svg+xml',
};
for (const font of readdirSync(join(publicPath, 'fonts'))) {
  if (font.endsWith('.woff2')) assetTypes[`fonts/${font}`] = 'font/woff2';
}
const assets = new Map(Object.entries(assetTypes).map(([file, type]) => [
  `/${file}`, { data: readFileSync(join(publicPath, file)), type },
]));

const timeWindow = 15 * 60_000;
const attempts = new Map();
const deliveries = new Map();
const cleanup = setInterval(() => {
  for (const records of [attempts, deliveries]) {
    for (const [key, entry] of records) if (entry.expires <= Date.now()) records.delete(key);
  }
}, 60_000);
cleanup.unref();

function limitReached(key, max) {
  const now = Date.now();
  let current = attempts.get(key);
  if (!current || now >= current.expires) {
    if (attempts.size >= 10_000 && !current) return true;
    current = { count: 0, expires: now + timeWindow };
    attempts.set(key, current);
  }
  return ++current.count > max;
}

function reply(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

function json(res, status, data, headers) {
  reply(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', ...headers });
}

async function readJson(req) {
  let body = '';
  let bytes = 0;
  req.setEncoding('utf8');
  for await (const chunk of req) {
    bytes += Buffer.byteLength(chunk);
    if (bytes <= 2048) body += chunk;
  }
  if (bytes > 2048) throw new Error('Body too large');
  const fields = JSON.parse(body);
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error('Invalid fields');
  return fields;
}

async function sendEbook(req, res) {
  if (!mail && !preview) return json(res, 503, { message: 'Kênh email chưa mở. Bạn có thể chọn nhận qua Zalo nếu nhóm đã mở.' });

  const { origin, host } = req.headers;
  const expectedOrigin = publicOrigin || `http://${host}`;
  if (req.headers['sec-fetch-site'] === 'cross-site' || (origin && origin !== expectedOrigin)) {
    return json(res, 403, { message: 'Vui lòng gửi yêu cầu từ trang nhận ebook.' });
  }
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    return json(res, 415, { message: 'Dữ liệu gửi lên chưa đúng định dạng.' });
  }

  const ip = (env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()) || req.socket.remoteAddress;
  if (limitReached(`ip:${ip}`, 12)) {
    return json(res, 429, { message: 'Bạn đã gửi nhiều yêu cầu. Vui lòng thử lại sau 15 phút.' }, { 'Retry-After': '900' });
  }

  let fields;
  try {
    fields = await readJson(req);
  } catch {
    return json(res, 400, { message: 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng thử lại.' });
  }

  const email = typeof fields.email === 'string' ? fields.email.trim() : '';
  const name = typeof fields.name === 'string' ? fields.name.trim().replace(/\s+/g, ' ') : '';
  if (fields.website || fields.consent !== true || name.length > 70 || email.length > 254 || !mailAddress.test(email)) {
    return json(res, 422, { message: 'Vui lòng kiểm tra email và xác nhận đồng ý nhận ebook.' });
  }
  if (preview) return json(res, 200, { preview: true });

  return deliveryReply(res, await deliverEmail(name, email));
}

async function deliverEmail(name, email) {
  const key = createHash('sha256').update(email.toLowerCase()).digest('hex');
  const existing = deliveries.get(key);
  if (existing?.expires > Date.now()) {
    const delivered = await existing.result;
    return delivered;
  }
  if (limitReached(`mail:${key}`, 3)) {
    return false;
  }

  const result = mail.sendMail({
    from: { name: 'Nguyễn Việt Trung · VINQGROUP', address: mailFrom },
    to: { address: email },
    subject: `Ebook của bạn | ${title}`,
    text: `${name ? `Chào ${name},` : 'Chào bạn,'}\n\nCảm ơn bạn đã đăng ký nhận ebook ${title}.\n\nTải ebook miễn phí tại: ${downloadUrl}\n\nChúc bạn đọc vui,\nNguyễn Việt Trung · VINQGROUP`,
  }).then(info => info.accepted.length > 0).catch(error => {
    console.error('Ebook delivery failed:', error.code || error.name);
    return false;
  });

  const entry = { result, expires: Date.now() + timeWindow };
  deliveries.set(key, entry);
  const delivered = await result;
  if (!delivered && deliveries.get(key) === entry) deliveries.delete(key);
  return delivered;
}

async function updateLeadEmailStatus(id, status) {
  try {
    const response = await fetch(sheetsUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: sheetsToken, id, action: 'emailStatus', status }),
      signal: AbortSignal.timeout(8000),
    });
    const result = await response.json();
    if (!response.ok || result.saved !== true) throw new Error('Google Sheets rejected email status');
  } catch (error) {
    console.error('Email status update failed:', error.name);
  }
}

async function register(req, res) {
  const { origin, host } = req.headers;
  const expectedOrigin = publicOrigin || `http://${host}`;
  if (req.headers['sec-fetch-site'] === 'cross-site' || (origin && origin !== expectedOrigin)) {
    return json(res, 403, { message: 'Vui lòng đăng ký từ trang nhận ebook.' });
  }
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    return json(res, 415, { message: 'Dữ liệu gửi lên chưa đúng định dạng.' });
  }
  const ip = (env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()) || req.socket.remoteAddress;
  if (limitReached(`registration:${ip}`, 12)) {
    return json(res, 429, { message: 'Bạn đã gửi nhiều yêu cầu. Vui lòng thử lại sau 15 phút.' }, { 'Retry-After': '900' });
  }
  let fields;
  try { fields = await readJson(req); } catch {
    return json(res, 400, { message: 'Dữ liệu gửi lên chưa hợp lệ.' });
  }
  const name = typeof fields.name === 'string' ? fields.name.trim().replace(/\s+/g, ' ') : '';
  const phone = typeof fields.phone === 'string' ? fields.phone.trim().replace(/[\s().-]/g, '') : '';
  const email = typeof fields.email === 'string' ? fields.email.trim() : '';
  const id = fields.id;
  if (fields.website || fields.consent !== true || !name || name.length > 70 || !/^(?:\+?84|0)[0-9]{9,10}$/.test(phone) || (email && !mailAddress.test(email)) || email.length > 254 || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
    return json(res, 422, { message: 'Vui lòng kiểm tra họ tên, số điện thoại, email và đồng ý nhận ebook.' });
  }
  if (preview) return json(res, 200, { preview: true });
  if (!sheetsUrl || !sheetsToken) return json(res, 503, { message: 'Biểu mẫu đang được chuẩn bị. Vui lòng quay lại sau.' });
  try {
    const response = await fetch(sheetsUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: sheetsToken, id, name, phone, email }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok || result.saved !== true) throw new Error('Google Sheets rejected registration');
  } catch (error) {
    console.error('Registration storage failed:', error.name);
    return json(res, 502, { message: 'Chưa lưu được thông tin. Bạn vui lòng thử lại.' });
  }
  const sent = Boolean(email && mail && await deliverEmail(name, email));
  if (email) {
    const status = sent ? 'Đã gửi' : mail ? 'Gửi thất bại' : 'Chưa cấu hình';
    await updateLeadEmailStatus(id, status);
  }
  return json(res, 200, { saved: true, sent });
}

function deliveryReply(res, delivered) {
  return delivered
    ? json(res, 200, { sent: true })
    : json(res, 502, { message: 'Chưa gửi được email. Bạn thử lại sau ít phút hoặc chọn nhận qua Zalo.' });
}

const server = http.createServer({ requestTimeout: 30_000, headersTimeout: 12_000, maxHeaderSize: 12_000 }, async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");

  if (publicOrigin === productionOrigin && /^www\.ebook\.nguyenviettrung\.com(?::(?:80|443))?$/i.test(req.headers.host || '')) {
    const target = req.url?.startsWith('/') ? req.url : '/';
    return reply(res, 308, undefined, { Location: `${productionOrigin}${target}` });
  }

  const pathname = (req.url || '/').split('?')[0];
  const route = basePath && (pathname === basePath || pathname.startsWith(`${basePath}/`))
    ? pathname.slice(basePath.length) || '/'
    : pathname;
  try {
    if (req.method === 'POST' && route === '/api/register') return await register(req, res);
    if (req.method === 'POST' && route === '/api/ebook') return await sendEbook(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405, 'Method Not Allowed');
    const head = req.method === 'HEAD';
    if (route === '/') return reply(res, 200, head ? undefined : homePage, { 'Content-Type': 'text/html; charset=utf-8' });
    if (route === '/healthz') return json(res, 200, { ok: true });
    if (route === '/tai-ebook' && driveUrl && !preview) return reply(res, 302, undefined, { Location: driveUrl });
    if (route === '/nhom-zalo' && zaloUrl && !preview) return reply(res, 302, undefined, { Location: zaloUrl });
    const asset = assets.get(route);
    if (asset) return reply(res, 200, head ? undefined : asset.data, { 'Content-Type': asset.type, 'Cache-Control': 'public, max-age=3600' });
    return reply(res, 404, head ? undefined : 'Không tìm thấy trang.', { 'Content-Type': 'text/plain; charset=utf-8' });
  } catch (error) {
    console.error('Request failed:', error.code || error.name);
    if (!res.headersSent) return json(res, 500, { message: 'Trang đang gặp lỗi. Bạn vui lòng thử lại sau.' });
    res.end();
  }
});

server.listen(Number(env.PORT || 3000), env.HOST || '127.0.0.1', () => {
  console.log(`Ebook landing page: ${basePath || '/'} | email: ${Boolean(mail)} | Zalo: ${Boolean(zaloUrl)} | preview: ${preview}`);
});
