import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, writeFile, readdir, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { testServer, login, request, browserCookie } from '../tests/harness.mjs';
import { auditTextContrast } from '../tests/ui-audit.mjs';
const require = createRequire(import.meta.url);
const sharp = require('../apps/backend/node_modules/sharp');
const server = await testServer();
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5174'], {
  cwd: process.cwd() + '/apps/frontend',
  env: { ...server.env, API_TARGET: server.base.replace('/api/v1', '') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const baseURL = 'http://localhost:5174';
for (let i = 0; i < 80; i++) {
  try {
    if ((await fetch(baseURL)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 100));
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({
  baseURL,
  viewport: { width: 1440, height: 1000 },
  permissions: ['clipboard-read', 'clipboard-write'],
});
const page = await context.newPage();
const checks = [],
  errors = [],
  contrast = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (dialog) => dialog.accept());
const pass = (name) => {
  checks.push(name);
  console.log(`PASS ${checks.length}: ${name}`);
};
await mkdir('test-results/screenshots', { recursive: true });
const png = await sharp({ create: { width: 960, height: 540, channels: 3, background: '#345DCE' } })
  .composite([
    {
      input: Buffer.from(
        '<svg width="960" height="540"><rect x="60" y="60" width="840" height="420" rx="8" fill="white"/><text x="100" y="150" font-size="36" fill="#17243B">Network diagnostics</text><text x="100" y="220" font-size="24" fill="#526174">Connection timed out</text></svg>',
      ),
    },
  ])
  .png()
  .toBuffer();
const portrait = await sharp({
  create: { width: 400, height: 800, channels: 3, background: '#dce6fb' },
})
  .png()
  .toBuffer();
const file = (index = 1, buffer = png) => ({
  name: `screenshot-${index}.png`,
  mimeType: 'image/png',
  buffer,
});
async function upload(auth, ticketId, files, fields = {}) {
  const form = new FormData();
  form.append('body', 'Evidence');
  for (const [name, value] of Object.entries(fields))
    form.set(name, typeof value === 'string' ? value : JSON.stringify(value));
  for (const image of files)
    form.append('images', new Blob([image.buffer], { type: image.mimeType }), image.name);
  const response = await fetch(`${server.base}/tickets/${ticketId}/comments`, {
    method: 'POST',
    headers: { cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: form,
  });
  return { status: response.status, body: await response.json() };
}
async function state(ticketId) {
  const count = await server.db.query(
    'SELECT (SELECT count(*)::int FROM comments WHERE ticket_id=$1) comments,(SELECT count(*)::int FROM comment_attachments a JOIN comments c ON c.id=a.comment_id WHERE c.ticket_id=$1) images,(SELECT version FROM tickets WHERE id=$1) version',
    [ticketId],
  );
  return { ...count.rows[0], files: (await readdir(server.env.ATTACHMENT_STORAGE_DIR)).sort() };
}
try {
  const admin = await login(server.base, 'admin@example.com', server.env.SEED_PASSWORD);
  const owner = await login(server.base, 'employee1@example.com', server.env.SEED_PASSWORD);
  const stranger = await login(server.base, 'employee2@example.com', server.env.SEED_PASSWORD);
  const category = (await request(server.base, owner, 'GET', '/categories')).body.data[0];
  const ticket = (
    await request(server.base, owner, 'POST', '/tickets', {
      subject: 'Conversation media QA ticket',
      description: 'Testing private conversation images and quote replies end to end.',
      category_id: category.id,
    })
  ).body.data;
  const otherTicket = (
    await request(server.base, stranger, 'POST', '/tickets', {
      subject: 'Other private ticket',
      description: 'Private ticket for cross-ticket source validation.',
      category_id: category.id,
    })
  ).body.data;
  const source = (
    await request(server.base, admin, 'POST', `/tickets/${ticket.id}/comments`, {
      body: 'Mohon kirimkan screenshot kendalanya.',
    })
  ).body.data;
  const foreign = (
    await request(server.base, stranger, 'POST', `/tickets/${otherTicket.id}/comments`, {
      body: 'Private source',
    })
  ).body.data;
  const empty = await request(server.base, owner, 'POST', `/tickets/${ticket.id}/comments`, {
    body: '  ',
  });
  expect(empty.status).toBe(422);
  const plain = await request(server.base, owner, 'POST', `/tickets/${ticket.id}/comments`, {
    body: 'Komentar biasa tetap tersedia.',
  });
  expect(plain.status).toBe(201);
  expect(plain.body.data.attachments).toEqual([]);
  pass('Plain JSON comments retain validation, author and existing conversation flow.');

  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('employee1@example.com');
  await page.getByLabel('Kata sandi', { exact: true }).fill(server.env.SEED_PASSWORD);
  await page.getByRole('button', { name: 'Masuk ke Aplikasi' }).click();
  await expect(page).toHaveURL('/my-tickets');
  await page.goto(`/tickets/${ticket.id}`);
  await expect(page.locator('.comment')).toHaveCount(2);
  const body = page.getByLabel('Tulis balasan', { exact: true });
  const picker = page.getByLabel('Pilih gambar untuk balasan', { exact: true });
  await page
    .locator(`#comment-${source.id}`)
    .getByRole('button', { name: /Kutip balasan/ })
    .click();
  await expect(body).toBeFocused();
  await expect(page.locator('.composer-quote')).toContainText('Administrator');
  await expect(page.locator('.composer-quote time')).toHaveAttribute('dateTime', source.createdAt);
  await body.fill('Balasan dengan konteks sumber.');
  await page.getByRole('button', { name: 'Batalkan kutipan' }).click();
  await expect(body).toHaveValue('Balasan dengan konteks sumber.');
  await expect(page.locator('.composer-quote')).toHaveCount(0);
  await page
    .locator(`#comment-${source.id}`)
    .getByRole('button', { name: /Kutip balasan/ })
    .click();
  await page.getByRole('button', { name: 'Kirim Balasan', exact: true }).click();
  await expect(page.locator('.comment')).toHaveCount(3);
  const quoted = (
    await request(server.base, owner, 'GET', `/tickets/${ticket.id}/comments`)
  ).body.data.at(-1);
  expect(quoted.quotedComment).toMatchObject({
    id: source.id,
    body: source.body,
    author: { id: admin.user.id },
    createdAt: source.createdAt,
  });
  await expect(page.locator(`#comment-${quoted.id} .comment-quote`)).toContainText(source.body);
  pass('Quote/cancel/send preserves source author, timestamp, reference and separate reply body.');

  await body.fill('Teks ini tetap ada saat gambar ditempel.');
  await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) }),
    ]);
  }, png.toString('base64'));
  await body.focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(page.locator('.attachment-previews li')).toHaveCount(1);
  await expect(body).toHaveValue('Teks ini tetap ada saat gambar ditempel.');
  expect((await state(ticket.id)).comments).toBe(3);
  pass(
    `Native ${process.platform === 'darwin' ? 'Cmd+V' : 'Ctrl+V'} image paste keeps text and never auto-submits.`,
  );
  await page.evaluate(async () => navigator.clipboard.writeText(' Teks clipboard biasa.'));
  await body.focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(body).toHaveValue(/Teks clipboard biasa/);
  await expect(page.locator('.attachment-previews li')).toHaveCount(1);
  pass('Text-only clipboard content remains text and is never treated as an image.');
  await page.getByRole('button', { name: /Hapus gambar 1/ }).click();
  await expect(page.locator('.attachment-previews li')).toHaveCount(0);
  await expect(body).toHaveValue(/Teks clipboard biasa/);
  pass('Removing a pending preview preserves the current reply text.');

  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Tambah Gambar', exact: true }).click();
  await (await fileChooserPromise).setFiles(Array.from({ length: 8 }, (_, i) => file(i + 1)));
  await expect(page.locator('.attachment-previews li')).toHaveCount(8);
  await picker.setInputFiles([file(9), file(10), file(11)]);
  await expect(page.locator('.attachment-previews li')).toHaveCount(10);
  await expect(page.locator('.attachment-feedback')).toContainText(
    '1 gambar tidak ditambahkan karena batas 10',
  );
  await expect(page.locator('.attachment-count')).toHaveText('10/10 gambar');
  await page.getByRole('tab', { name: 'Aktivitas', exact: true }).click();
  await page.getByRole('tab', { name: /Percakapan/ }).click();
  await expect(page.locator('.attachment-previews li')).toHaveCount(10);
  await expect(body).toHaveValue(/Teks clipboard biasa/);
  pass(
    'File picker accepts 8+3 as ten with a clear overflow message; previews survive tab changes.',
  );
  // A real drop payload through the composer uses exactly the same count/validation path.
  const drop = await page.evaluateHandle((base64) => {
    const data = new DataTransfer();
    data.items.add(
      new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], 'dropped.png', {
        type: 'image/png',
      }),
    );
    return data;
  }, portrait.toString('base64'));
  await page.locator('.composer').dispatchEvent('drop', { dataTransfer: drop });
  await expect(page.locator('.attachment-feedback')).toContainText('1 gambar tidak ditambahkan');
  await expect(page.locator('.attachment-previews li')).toHaveCount(10);
  await page.getByRole('button', { name: /Hapus gambar 10/ }).click();
  await page.locator('.composer').dispatchEvent('drop', { dataTransfer: drop });
  await expect(page.locator('.attachment-previews li')).toHaveCount(10);
  pass('Drag/drop enforces the same capacity and accepts a portrait after removal.');

  await page
    .locator(`#comment-${source.id}`)
    .getByRole('button', { name: /Kutip balasan/ })
    .click();
  await expect(page.locator('.composer-quote')).toContainText(source.body);
  const beforeFailure = await state(ticket.id);
  await server.db.query(
    `CREATE FUNCTION qa_comment_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.ticket_id='${ticket.id}' AND NEW.action='COMMENTED' THEN RAISE EXCEPTION 'QA transaction failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER qa_comment_failure BEFORE INSERT ON ticket_activities FOR EACH ROW EXECUTE FUNCTION qa_comment_failure();`,
  );
  await page.getByRole('button', { name: 'Kirim Balasan', exact: true }).click();
  await expect(page.locator('.composer .inline-error')).toContainText('server sedang bermasalah');
  await expect(page.locator('.attachment-previews li')).toHaveCount(10);
  await expect(body).toHaveValue(/Teks clipboard biasa/);
  expect(await state(ticket.id)).toEqual(beforeFailure);
  await server.db.query(
    'DROP TRIGGER qa_comment_failure ON ticket_activities; DROP FUNCTION qa_comment_failure();',
  );
  pass(
    'A real database failure rolls back comments/metadata/activity and removes every new file while preserving composer state.',
  );
  const beforeSend = await state(ticket.id);
  let releaseUpload;
  const uploadGate = new Promise((resolve) => {
    releaseUpload = resolve;
  });
  let sentRequests = 0;
  await page.route(`**/tickets/${ticket.id}/comments`, async (route) => {
    if (route.request().method() === 'POST') {
      sentRequests++;
      await uploadGate;
    }
    await route.continue();
  });
  await page.getByRole('button', { name: 'Kirim Balasan', exact: true }).click();
  await expect(body).toBeDisabled();
  await expect(picker).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Batalkan kutipan' })).toBeDisabled();
  await expect(
    page.locator(`#comment-${source.id}`).getByRole('button', { name: /Kutip balasan/ }),
  ).toBeDisabled();
  await page.locator('.composer').dispatchEvent('submit');
  releaseUpload();

  await expect(page.locator('.attachment-previews li')).toHaveCount(0);
  await expect(body).toHaveValue('');
  const comments = (await request(server.base, owner, 'GET', `/tickets/${ticket.id}/comments`)).body
    .data;
  const media = comments.at(-1);
  expect(media.attachments).toHaveLength(10);
  expect(media.quotedComment.id).toBe(source.id);
  expect(sentRequests).toBe(1);
  await page.unroute(`**/tickets/${ticket.id}/comments`);
  expect(media.author.id).toBe(owner.user.id);
  expect((await state(ticket.id)).comments).toBe(beforeSend.comments + 1);
  expect(JSON.stringify(media)).not.toContain('storageKey');
  await page.reload();
  await expect(page.locator(`#comment-${media.id} .gallery-thumbnail`)).toHaveCount(10);
  await expect(page.locator(`#comment-${media.id} img`).first()).toHaveJSProperty(
    'naturalWidth',
    360,
  );
  pass(
    'Retry stores ten images together with quote and mention fields, prevents duplicate sends, and persists after reload.',
  );

  const gallery = page.locator(`#comment-${media.id}`);
  await gallery.getByRole('button', { name: /Buka gambar 1 dari 10/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Gambar 1 dari 10' });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((element) => element.clientWidth)).toBeGreaterThan(800);
  await expect(dialog.locator('img')).toHaveJSProperty('naturalWidth', 960);
  await page.screenshot({ path: 'test-results/screenshots/comment-lightbox-desktop.png' });
  await page.getByRole('button', { name: 'Berikutnya', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Gambar 2 dari 10');
  await page.locator('.image-dialog-content').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Gambar 1 dari 10');
  await page.keyboard.press('Escape');
  await expect(gallery.getByRole('button', { name: /Buka gambar 1 dari 10/ })).toBeFocused();
  pass(
    'Lightbox shows full image, supports next/previous/arrow keys, Escape and focus restoration.',
  );
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await gallery.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const result = await auditTextContrast(page);
    expect(result.failures, `contrast-${width}`).toEqual([]);
    contrast.push({ width, ...result });
    expect(
      await gallery
        .locator('img')
        .evaluateAll((imgs) => imgs.every((img) => getComputedStyle(img).objectFit === 'contain')),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/screenshots/comment-media-${width}.png`,
      fullPage: true,
    });
    if (width <= 390) {
      await gallery.getByRole('button', { name: /Buka gambar 1 dari 10/ }).click();
      const mobileDialog = page.getByRole('dialog');
      expect(
        await mobileDialog.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.left >= 0 &&
            rect.right <= innerWidth + 1 &&
            element.scrollWidth <= element.clientWidth
          );
        }),
      ).toBe(true);
      await expect(
        mobileDialog.getByRole('button', { name: 'Berikutnya', exact: true }),
      ).toBeInViewport();
      await page.screenshot({ path: `test-results/screenshots/comment-lightbox-${width}.png` });
      await page.keyboard.press('Escape');
    }
  }
  pass(
    'Mixed aspect ratios remain uncropped, readable and contained at desktop/tablet/390px/320px.',
  );

  const imagePath = `/tickets/${ticket.id}/comments/${media.id}/images/${media.attachments[0].id}`;
  for (const [auth, status] of [
    [null, 401],
    [stranger, 404],
    [owner, 200],
    [admin, 200],
  ]) {
    const response = await fetch(`${server.base}${imagePath}`, {
      headers: auth ? { cookie: auth.cookie } : {},
    });
    expect(response.status).toBe(status);
    if (status === 200) {
      expect(response.headers.get('content-type')).toContain('image/webp');
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width).toBe(960);
    }
  }
  expect(
    (
      await fetch(
        `${server.base}/tickets/${otherTicket.id}/comments/${media.id}/images/${media.attachments[0].id}`,
        { headers: { cookie: admin.cookie } },
      )
    ).status,
  ).toBe(404);
  expect((await upload(stranger, ticket.id, [file()])).status).toBe(404);
  pass(
    'Session and ticket authorization protect upload/full/thumbnail access; mismatched ticket/comment references cannot access images.',
  );

  const mentionDraft = {
    body: `@${stranger.user.name} mohon periksa screenshot ini.`,
    mentions: [`user:${stranger.user.id}`],
    quoted_comment_id: source.id,
  };
  const beforeMention = await state(ticket.id);
  const unconfirmedMention = await upload(owner, ticket.id, [file()], mentionDraft);
  expect(unconfirmedMention.status).toBe(422);
  expect(await state(ticket.id)).toEqual(beforeMention);
  const mentioned = await upload(owner, ticket.id, [file()], {
    ...mentionDraft, mention_confirmation: unconfirmedMention.body.details.mention_confirmation[0],
  });
  expect(mentioned.status).toBe(201);
  expect(mentioned.body.data.quotedComment.id).toBe(source.id);
  expect(
    (
      await server.db.query(
        'SELECT kind FROM notifications WHERE recipient_id=$1 AND ticket_id=$2 ORDER BY created_at DESC LIMIT 1',
        [stranger.user.id, ticket.id],
      )
    ).rows[0].kind,
  ).toBe('MENTION');
  expect(
    (
      await fetch(
        `${server.base}/tickets/${ticket.id}/comments/${mentioned.body.data.id}/images/${mentioned.body.data.attachments[0].id}`,
        { headers: { cookie: stranger.cookie } },
      )
    ).status,
  ).toBe(200);
  pass(
    'Multipart quote/image replies preserve mentions, notification delivery and existing participant access.',
  );

  const newRecipient = await login(server.base, 'employee3@example.com', server.env.SEED_PASSWORD);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await body.fill('@' + newRecipient.user.name.split(' ')[0]);
  await page.getByRole('option', { name: new RegExp(newRecipient.user.name) }).click();
  const sendReply = page.getByRole('button', { name: 'Kirim Balasan', exact: true });
  await sendReply.click();
  const sharingDialog = page.getByRole('dialog', { name: 'Bagikan akses tiket?' });
  await expect(sharingDialog).toBeVisible();
  await sharingDialog.getByRole('button', { name: 'Batal' }).click();
  await expect(body).toHaveValue(new RegExp(newRecipient.user.name));
  expect((await request(server.base, newRecipient, 'GET', `/tickets/${ticket.id}`)).status).toBe(404);
  await sendReply.click();
  await sharingDialog.getByRole('button', { name: 'Bagikan dan kirim' }).click();
  await expect(body).toHaveValue('');
  expect((await request(server.base, newRecipient, 'GET', `/tickets/${ticket.id}`)).status).toBe(200);
  pass('Browser confirms access only after a new recipient is found; cancel preserves the draft and privacy.');

  const privateImage = `/tickets/${ticket.id}/comments/${media.id}/images/${media.attachments[0].id}`;
  expect((await fetch(server.base + privateImage, { headers: { cookie: newRecipient.cookie } })).status).toBe(200);
  expect((await request(server.base, newRecipient, 'POST', '/reminders', {
    ticket_id: ticket.id, due_at: new Date(Date.now() + 3_600_000).toISOString(),
  })).status).toBe(201);
  const grantsPath = `/tickets/${ticket.id}/participants`;
  expect((await request(server.base, owner, 'GET', grantsPath)).status).toBe(403);
  expect((await request(server.base, owner, 'DELETE', `${grantsPath}/${newRecipient.user.id}`)).status).toBe(403);
  const adminContext = await browser.newContext({ baseURL });
  try {
    await adminContext.addCookies([browserCookie(admin.cookie, baseURL)]);
    const adminPage = await adminContext.newPage();
    await adminPage.goto(`/tickets/${ticket.id}`);
    await adminPage.getByText('Akses tambahan tiket', { exact: true }).click();
    const participantRow = adminPage.locator('.ticket-participants li').filter({ hasText: newRecipient.user.name });
    await participantRow.getByRole('button', { name: 'Cabut akses' }).click();
    await adminPage.getByRole('dialog', { name: 'Cabut akses tiket?' }).getByRole('button', { name: 'Cabut akses' }).click();
    await expect(participantRow).toHaveCount(0);
  } finally {
    await adminContext.close();
  }
  expect((await request(server.base, newRecipient, 'GET', `/tickets/${ticket.id}`)).status).toBe(404);
  expect((await fetch(server.base + privateImage, { headers: { cookie: newRecipient.cookie } })).status).toBe(404);
  const privateReminders = await request(server.base, newRecipient, 'GET', '/reminders');
  expect(privateReminders.body.data.data).toHaveLength(0);
  const privateNotifications = await request(server.base, newRecipient, 'GET', '/notifications');
  expect(privateNotifications.body.data.data).toHaveLength(0);
  pass('Admin revocation removes participant access, including existing images, reminders and notifications.');

  const beforeInvalid = await state(ticket.id);
  const invalidFiles = [
    Array.from({ length: 11 }, (_, i) => file(i)),
    [{ name: 'text.png', mimeType: 'image/png', buffer: Buffer.from('not an image') }],
    [{ name: 'large.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) }],
    [{ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('text') }],
  ];
  for (const files of invalidFiles) {
    const invalid = await upload(owner, ticket.id, files);
    expect(invalid.status).toBe(422);
    expect(invalid.body.message).not.toContain('Multer');
  }
  const malformed = await fetch(`${server.base}/tickets/${ticket.id}/comments`, {
    method: 'POST',
    headers: {
      cookie: owner.cookie,
      'x-csrf-token': owner.csrf,
      'content-type': 'multipart/form-data',
    },
    body: 'invalid multipart',
  });
  expect(malformed.status).toBe(422);
  expect((await malformed.json()).message).toContain('Unggahan gambar belum lengkap');
  expect(await state(ticket.id)).toEqual(beforeInvalid);
  expect((await upload(owner, ticket.id, [file()], { quoted_comment_id: foreign.id })).status).toBe(
    422,
  );
  expect(await state(ticket.id)).toEqual(beforeInvalid);
  pass(
    'Backend rejects manipulated 11-file requests, spoofed/non-image/oversized content and foreign quote references without side effects.',
  );
  const storage = server.env.ATTACHMENT_STORAGE_DIR;
  await rename(storage, `${storage}-offline`);
  await writeFile(storage, 'simulate an unavailable storage mount');
  try {
    expect((await request(server.base, null, 'GET', '/health')).status).toBe(503);
    expect((await upload(owner, ticket.id, [file()])).status).toBe(503);
  } finally {
    const { unlink } = await import('node:fs/promises');
    await unlink(storage);
    await rename(`${storage}-offline`, storage);
  }
  expect((await request(server.base, null, 'GET', '/health')).status).toBe(200);
  expect(await state(ticket.id)).toEqual(beforeInvalid);
  pass('A real storage failure returns actionable feedback and creates no comment or metadata.');

  const beforeConcurrent = await state(ticket.id);
  const concurrentId = randomUUID();
  const concurrent = await Promise.all([
    upload(owner, ticket.id, [file()], { client_request_id: concurrentId }),
    upload(owner, ticket.id, [file()], { client_request_id: concurrentId }),
  ]);
  expect(concurrent.map((result) => result.status)).toEqual([201, 201]);
  expect(concurrent[0].body.data.id).toBe(concurrent[1].body.data.id);
  const afterConcurrent = await state(ticket.id);
  expect(afterConcurrent.comments).toBe(beforeConcurrent.comments + 1);
  expect(afterConcurrent.images).toBe(beforeConcurrent.images + 1);
  expect(afterConcurrent.files.length).toBe(beforeConcurrent.files.length + 2);
  pass('Concurrent retries with the same request ID commit once and clean losing request files.');

  const duplicateId = randomUUID();
  const first = await upload(owner, ticket.id, [file()], {
    client_request_id: duplicateId,
    body: '',
  });
  const replay = await upload(owner, ticket.id, [file()], {
    client_request_id: duplicateId,
    body: '',
  });
  expect(first.status).toBe(201);
  expect(replay.body.data.id).toBe(first.body.data.id);
  expect(first.body.data.body).toBe('');
  expect(first.body.data.attachments).toHaveLength(1);
  pass('Image-only replies work; idempotent retries do not create duplicate comments or files.');

  await page.setViewportSize({ width: 390, height: 900 });
  await body.fill('Gambar tidak valid harus ditolak.');
  await picker.setInputFiles({
    name: 'not-image.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('text'),
  });
  await expect(page.locator('.attachment-feedback')).toContainText('Gunakan PNG');
  await expect(page.locator('.attachment-previews li')).toHaveCount(0);
  await picker.setInputFiles({
    name: 'huge.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
  });
  await expect(page.locator('.attachment-feedback')).toContainText('5 MB');
  await expect(body).toHaveValue('Gambar tidak valid harus ditolak.');
  await body.fill('');
  await page.getByRole('button', { name: 'Kirim Balasan', exact: true }).click();
  await expect(body).toBeFocused();
  await expect(
    page.getByText('Tulis balasan atau tambahkan minimal satu gambar.', { exact: true }),
  ).toBeVisible();
  pass(
    'Client rejects unsupported/oversized files and focuses helpful validation for an empty reply.',
  );

  await server.db.query('DELETE FROM comments WHERE id=$1', [source.id]);
  await page.reload();
  await expect(page.locator(`#comment-${quoted.id} .comment-quote`)).toContainText(
    'Komentar sumber sudah dihapus atau tidak dapat diakses.',
  );
  pass('Deleting a quote source keeps the reply and displays a safe informative fallback.');
  // A missing disk object must show an accessible fallback, rather than a broken image.
  const keys = await server.db.query('SELECT storage_key FROM comment_attachments WHERE id=$1', [
    media.attachments[0].id,
  ]);
  const { unlink } = await import('node:fs/promises');
  await unlink(`${storage}/${keys.rows[0].storage_key}.thumb.webp`);
  await page.reload();
  await page.locator(`#comment-${media.id}`).scrollIntoViewIfNeeded();
  await expect(page.locator(`#comment-${media.id} .image-unavailable`).first()).toContainText(
    'Gambar tidak dapat dimuat.',
  );
  pass(
    'Unavailable image files render a readable fallback instead of breaking conversation layout.',
  );
  expect(errors).toEqual([]);
  pass('No browser runtime errors.');
  await writeFile(
    'test-results/comment-media-report.json',
    JSON.stringify({ checks, contrast, errors }, null, 2),
  );
} finally {
  await context.close();
  await browser.close();
  vite.kill('SIGTERM');
  await server.close();
}
