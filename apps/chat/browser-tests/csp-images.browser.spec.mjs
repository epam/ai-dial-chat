import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import https from 'node:https';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  createFrontendMiddleware,
  applyHtmlPreviewCsp,
  createHtmlPreviewCspHeader,
  CspMode,
  CSP_NONCE_PLACEHOLDER,
  mergeImageOrigins,
  launchBrowser,
  buildFixture,
  fixtureHead,
  HTML_PREVIEW_FRAME_DOCUMENT,
  HTML_PREVIEW_FRAME_RENDER_MESSAGE,
} from './csp-fixture.mjs';

/*
 * Real-browser proof of the image policy. Three HTTPS origins (allowed content
 * host, UI-only host, denied host) count every request they receive, so a
 * restored blanket `https:` in the shell policy, or an external stylesheet,
 * font or media request from a preview, fails here. Each origin is first shown
 * reachable from a page with no policy (the positive control).
 */
const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/* A 1x1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const startHttps = async (credentials, handler) => {
  const requests = [];
  const server = https.createServer(credentials, (req, res) => {
    requests.push(req.url);
    handler(req, res);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return {
    origin: `https://127.0.0.1:${server.address().port}`,
    requests,
    server,
  };
};

const serveAssets = (req, res) => {
  const path = req.url.split('?')[0];
  if (path.endsWith('.woff2')) {
    res.setHeader('content-type', 'font/woff2');
    res.end('x');
  } else if (path.endsWith('.mp3')) {
    res.statusCode = 404;
    res.end();
  } else if (path.endsWith('.png')) {
    res.setHeader('content-type', 'image/png');
    res.end(PNG);
  } else if (path.endsWith('.css')) {
    res.setHeader('content-type', 'text/css');
    res.end('body{background:rgb(1,2,3)}');
  } else {
    res.statusCode = 200;
    res.end('x');
  }
};

const closeServer = (server) => {
  server.closeAllConnections?.();
  return new Promise((done) => server.close(done));
};

test(
  'browser fetches images only from permitted origins in the shell and in previews',
  { timeout: 120_000 },
  async () => {
    await mkdir(join(workspace, 'tmp'), { recursive: true });
    const fixture = await mkdtemp(join(workspace, 'tmp', 'csp-images-'));
    const servers = [];
    let browser;
    let shell;
    try {
      execFileSync(
        'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-days',
          '1',
          '-subj',
          '/CN=127.0.0.1',
          '-addext',
          'subjectAltName=IP:127.0.0.1',
          '-keyout',
          join(fixture, 'key.pem'),
          '-out',
          join(fixture, 'cert.pem'),
        ],
        { stdio: 'ignore' },
      );
      const credentials = {
        key: await readFile(join(fixture, 'key.pem')),
        cert: await readFile(join(fixture, 'cert.pem')),
      };

      let redirectTarget = '';
      const allowed = await startHttps(credentials, (req, res) => {
        if (req.url.startsWith('/r-')) {
          res.statusCode = 302;
          res.setHeader(
            'location',
            `${redirectTarget}/redir-${req.url.slice(3)}`,
          );
          res.end();
          return;
        }
        serveAssets(req, res);
      });
      const ui = await startHttps(credentials, serveAssets);
      const denied = await startHttps(credentials, serveAssets);
      redirectTarget = denied.origin;
      const reports = [];
      const collector = await startHttps(credentials, (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        let data = '';
        req.on('data', (chunk) => {
          data += chunk;
        });
        req.on('end', () => {
          if (req.method === 'POST') {
            const batch = JSON.parse(data);
            const legacy = batch['csp-report'];
            if (legacy?.['effective-directive'] === 'img-src') {
              reports.push({ path: req.url, disposition: legacy.disposition });
            }
            for (const report of Array.isArray(batch) ? batch : []) {
              if (
                report.type === 'csp-violation' &&
                report.body.effectiveDirective === 'img-src'
              ) {
                reports.push({
                  path: req.url,
                  disposition: report.body.disposition,
                });
              }
            }
          }
          res.statusCode = 204;
          res.end();
        });
      });
      servers.push(allowed, ui, denied, collector);
      const counts = (target) => target.requests.length;
      const reset = () => servers.forEach((s) => (s.requests.length = 0));

      const imagesPage = (suffix) => `<!doctype html><html><body>
        <img alt="" src="${allowed.origin}/a-${suffix}.png">
        <img alt="Avatar" src="${ui.origin}/avatar-${suffix}.png">
        <img alt="" src="${denied.origin}/d-${suffix}.png">
        <img alt="" srcset="${denied.origin}/ds-${suffix}.png 1x" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
        <img alt="" src="${allowed.origin}/r-${suffix}.png">
        <div style="background-image:url(${denied.origin}/bg-${suffix}.png);width:20px;height:20px"></div>
        <picture><source srcset="${denied.origin}/pic-${suffix}.png"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></picture>
        <audio preload="auto" src="${allowed.origin}/m-${suffix}.mp3"></audio>
        <style>@font-face{font-family:f;src:url(${allowed.origin}/f-${suffix}.woff2)}body{font-family:f}</style>
        <link rel="stylesheet" href="${allowed.origin}/s-${suffix}.css">
        <div style="height:3000px"></div>
        <img alt="" loading="lazy" src="${allowed.origin}/lz-${suffix}.png">
        <img alt="" loading="lazy" src="${denied.origin}/dlz-${suffix}.png">
        <script>
          const img = new Image();
          img.src = '${denied.origin}/dyn-${suffix}.png';
          document.body.append(img);
        </script>
      </body></html>`;

      const app = express();
      app.get('/control', (_req, res) => res.send(imagesPage('control')));
      const modes = [CspMode.Enforce, CspMode.ReportOnly];
      for (const mode of modes) {
        for (const empty of [false, true]) {
          const id = empty ? mode + '-empty' : mode;
          const root = join(fixture, id);
          await mkdir(root);
          await writeFile(
            join(root, 'index.html'),
            imagesPage(id).replace(
              '<body>',
              `<head><meta name="csp-nonce" content="${CSP_NONCE_PLACEHOLDER}"></head><body>`,
            ),
          );
          app.use(
            '/' + id,
            await createFrontendMiddleware({
              frontendRootPath: root,
              secureTransport: true,
              cspMode: mode,
              allowedImageOrigins: empty
                ? []
                : mergeImageOrigins([allowed.origin], [ui.origin]),
              reportUri: empty ? undefined : collector.origin + '/' + id,
            }),
          );
        }
      }
      const quietPreviewPolicy = createHtmlPreviewCspHeader([], {
        contentImageOrigins: [allowed.origin],
      });
      assert.ok(!/report-uri|report-to/.test(quietPreviewPolicy));
      app.get('/preview-quiet', (_req, res) => {
        res.setHeader('Content-Security-Policy', quietPreviewPolicy);
        res.send(imagesPage('quiet'));
      });
      const previewPolicy = createHtmlPreviewCspHeader([], {
        contentImageOrigins: [allowed.origin],
        reportUri: `${collector.origin}/report`,
      });
      assert.match(previewPolicy, /report-uri .*\/report$/);
      app.get('/preview', (_req, res) => {
        applyHtmlPreviewCsp(res, [], {
          contentImageOrigins: [allowed.origin],
          reportUri: collector.origin + '/report',
        });
        res.send(imagesPage('preview'));
      });
      app.get('/widget', (_req, res) => {
        applyHtmlPreviewCsp(res, [], { contentImageOrigins: [allowed.origin] });
        res.send(HTML_PREVIEW_FRAME_DOCUMENT);
      });
      for (const path of ['/preview', '/widget']) {
        app.get('/host' + path, (_req, res) =>
          res.send(`<iframe sandbox="allow-scripts" src="${path}"></iframe>`),
        );
      }
      const output = join(fixture, 'dist');
      await writeFile(
        join(fixture, 'index.html'),
        `<!doctype html><html><head>${fixtureHead}</head><body><div id="root"></div><script type="module" src="/main.jsx"></script></body></html>`,
      );
      await writeFile(
        join(fixture, 'main.jsx'),
        "import '../../apps/chat/browser-tests/image-messages.jsx';",
      );
      await buildFixture(fixture, output, [
        {
          name: 'test-message-contexts',
          /*
           * Expose the private contexts to the fixture only. No mocks of the
           * message, policy, resolvers or component tree.
           */
          transform(code, id) {
            const context =
              /\/context\/(AppConfigContext|UiFeaturesContext|ThemeContext)\.tsx$/.exec(
                id,
              );
            if (context) return code + '\nexport { ' + context[1] + ' };';
          },
        },
      ]);
      const localImages = [];
      app.get(
        [
          '/api/v1/files/download',
          '/api/v1/projects/:id/artifacts/:path',
          '/api/v1/themes/assets/:asset',
        ],
        (req, res) => {
          localImages.push(req.url);
          res.type('png').send(PNG);
        },
      );
      app.use(express.static(output));
      shell = https.createServer(credentials, app);
      await new Promise((done) => shell.listen(0, '127.0.0.1', done));
      const origin = `https://127.0.0.1:${shell.address().port}`;
      browser = await launchBrowser([
        '--ignore-certificate-errors',
        '--short-reporting-delay',
      ]);
      const open = async (path, reportPath, disposition = 'enforce') => {
        const context = await browser.newContext({ ignoreHTTPSErrors: true });
        const page = await context.newPage();
        const frame = path === '/preview' || path === '/widget';
        const promise = frame ? page.waitForResponse(origin + path) : undefined;
        const main = await page.goto(origin + (frame ? '/host' : '') + path);
        const response = await (promise ?? main);
        const documentFrame = frame ? page.frames()[1] : page;
        if (path === '/widget') {
          await page.evaluate(
            (message) =>
              document
                .querySelector('iframe')
                .contentWindow.postMessage(message, '*'),
            {
              type: HTML_PREVIEW_FRAME_RENDER_MESSAGE,
              html: imagesPage('widget'),
              reportSize: true,
            },
          );
          await documentFrame.waitForSelector('img[src*="a-widget"]', {
            state: 'attached',
          });
        }
        const headers = response.headers();
        await documentFrame.evaluate(() =>
          window.scrollTo(0, document.body.scrollHeight),
        );
        await documentFrame.evaluate(() =>
          Promise.all(
            Array.from(document.images, (img) =>
              img.decode().catch(() => undefined),
            ),
          ),
        );
        if (reportPath) {
          assert.equal(
            headers['reporting-endpoints'],
            frame ? undefined : `csp="${collector.origin}${reportPath}"`,
          );
          const received = () =>
            reports.some(
              (r) => r.path === reportPath && r.disposition === disposition,
            );
          for (let i = 0; i < 100 && !received(); i++)
            await page.waitForTimeout(100);
          assert.ok(
            received(),
            path +
              ': missing img-src report at ' +
              reportPath +
              ' requests ' +
              collector.requests,
          );
        } else {
          assert.equal(headers['reporting-endpoints'], undefined);
        }
        console.log(
          path,
          'content / ui / denied',
          counts(allowed),
          counts(ui),
          counts(denied),
        );
        await context.close();
        return headers;
      };

      console.log('Chromium', browser.version());
      /* Positive control: every destination is reachable with no policy. */
      await open('/control');
      assert.ok(counts(allowed) > 0, 'allowed origin reachable');
      assert.ok(counts(ui) > 0, 'ui origin reachable');
      assert.ok(counts(denied) > 0, 'denied origin reachable');

      for (const mode of modes) {
        for (const empty of [false, true]) {
          reset();
          const id = empty ? mode + '-empty' : mode;
          const monitoring = mode === CspMode.ReportOnly;
          const headers = await open(
            '/' + id + '/chat/test',
            empty ? undefined : '/' + id,
            monitoring ? 'report' : 'enforce',
          );
          assert.match(headers['content-security-policy'], /img-src /);
          assert.equal(
            Boolean(headers['content-security-policy-report-only']),
            monitoring,
          );
          assert.deepEqual(
            denied.requests,
            [],
            id + ': denied origin untouched',
          );
          if (empty) {
            assert.deepEqual(allowed.requests, []);
            assert.deepEqual(ui.requests, []);
            assert.deepEqual(collector.requests, []);
          } else {
            assert.deepEqual(
              [...allowed.requests].sort(),
              ['a', 'lz', 'r'].map((prefix) => `/${prefix}-${id}.png`),
            );
            assert.deepEqual(ui.requests, [`/avatar-${id}.png`]);
          }
        }
      }

      reset();
      await open('/preview', '/report');
      assert.ok(allowed.requests.some((u) => u.startsWith('/a-preview')));
      assert.ok(
        !allowed.requests.some((u) => u.startsWith('/s-preview')),
        'preview: no network stylesheet even from an allowed image host',
      );
      assert.deepEqual(ui.requests, [], 'preview: UI-only origin untouched');
      assert.deepEqual(denied.requests, [], 'preview: denied origin untouched');
      assert.ok(
        !allowed.requests.some((u) => /^\/(f|m)-preview/.test(u)),
        'preview: no font or media request from an allowed host',
      );
      assert.ok(
        allowed.requests.some((u) => u.startsWith('/r-preview')),
        'preview: the redirecting allowed URL was requested',
      );
      /* Reporting disabled: the enforced preview blocks and sends nothing. */
      reset();
      await open('/preview-quiet');
      assert.deepEqual(denied.requests, [], 'quiet preview: denied untouched');
      assert.deepEqual(collector.requests, [], 'quiet preview: no report sent');

      reset();
      await open('/widget');
      assert.deepEqual([...allowed.requests].sort(), [
        '/a-widget.png',
        '/lz-widget.png',
        '/r-widget.png',
      ]);
      assert.deepEqual(ui.requests, []);
      assert.deepEqual(denied.requests, []);
      assert.deepEqual(collector.requests, []);

      /*
       * Exercise the app without a policy header. A browser block must not
       * hide a regression in the message components.
       */
      reset();
      const page = await browser.newPage({ ignoreHTTPSErrors: true });
      page.on('pageerror', (err) => console.error(err.message));
      const response = await page.goto(origin);
      assert.equal(response.headers()['content-security-policy'], undefined);
      await page.waitForFunction(
        () => typeof window.renderMessage === 'function',
        undefined,
        { timeout: 5000 },
      );
      const hosts = {
        allowed: allowed.origin,
        denied: denied.origin,
        ui: ui.origin,
        inline: PNG.toString('base64'),
      };
      for (const id of ['stream', 'history', 'read-only']) {
        reset();
        const input = {
          ...hosts,
          id,
          streaming: id === 'stream',
          readOnly: id === 'read-only',
        };
        await page.evaluate((props) => window.renderMessage(props), input);
        await page.waitForFunction(
          (id) =>
            document.querySelector('img[src*="attachment-' + id + '"]')
              ?.naturalWidth > 0,
          id,
          { timeout: 5000 },
        );
        await page.evaluate(() =>
          Promise.all(
            Array.from(document.images, (img) =>
              img.decode().catch(() => undefined),
            ),
          ),
        );
        console.log(
          id,
          'content / ui / denied',
          counts(allowed),
          counts(ui),
          counts(denied),
        );
        assert.ok(allowed.requests.includes('/chart-' + id + '.png'));
        assert.equal(
          await page.getByText('Bild blockiert', { exact: true }).count(),
          4,
        );
        assert.deepEqual(denied.requests, []);
        assert.deepEqual(ui.requests, []);
      }
      assert.ok(localImages.some((url) => url.includes('path=local.png')));
      assert.ok(
        localImages.some((url) => url.includes('themes/assets/logo.png')),
      );
      assert.ok(await page.locator('img[src^="data:image/png"]').count());
      assert.ok(localImages.some((url) => url.includes('/artifacts/plot.png')));
      const canvasButton = page.getByRole('button', {
        name: 'Open canvas image',
      });
      await canvasButton.click({ timeout: 5000 });
      await page.waitForFunction(
        () =>
          document.querySelector('img[src*="/canvas.png"]')?.naturalWidth > 0,
        undefined,
        { timeout: 5000 },
      );
      assert.ok(allowed.requests.includes('/canvas.png'));
      await page.evaluate((props) => window.renderMessage(props), {
        ...hosts,
        id: 'read-only',
        readOnly: true,
        revoke: true,
      });
      await page.waitForFunction(
        (host) =>
          Array.from(document.images).every((img) => !img.src.startsWith(host)),
        allowed.origin,
        { timeout: 5000 },
      );
      assert.deepEqual(denied.requests, []);
      await page
        .locator('[data-canvas-open="false"]')
        .waitFor({ timeout: 5000 });
      const [pdf] = await Promise.all([
        page.waitForEvent('download', { timeout: 5000 }),
        page
          .getByRole('listitem')
          .filter({ hasText: 'report' })
          .getByRole('button', { name: 'attachments.downloadFile' })
          .click({ timeout: 5000 }),
      ]);
      assert.equal(new URL(pdf.url()).searchParams.get('path'), 'report.pdf');
      assert.deepEqual(denied.requests, []);
      const file = page
        .getByRole('listitem')
        .filter({ has: page.locator('img[src*="/files/download"]') });
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 5000 }),
        file
          .getByRole('button', { name: 'attachments.downloadFile' })
          .first()
          .click({ timeout: 5000 }),
      ]);
      assert.equal(new URL(download.url()).pathname, '/api/v1/files/download');
      await page.evaluate((props) => window.renderMessage(props), {
        ...hosts,
        id: 'edit',
      });
      await page.getByLabel('Edit message').first().waitFor({ timeout: 5000 });
      assert.equal(
        await page.getByText('Bild blockiert', { exact: true }).count(),
        4,
      );
      assert.ok(!localImages.some((url) => url.includes('missing-bucket.png')));
      assert.deepEqual(denied.requests, []);
      assert.deepEqual(ui.requests, []);
      await page.close();
    } finally {
      await browser?.close();
      if (shell) await closeServer(shell);
      await Promise.all(servers.map((s) => closeServer(s.server)));
      await rm(fixture, { recursive: true, force: true });
    }
  },
);
