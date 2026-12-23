import { createHash, randomBytes } from 'crypto';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join, posix, relative, sep } from 'path';
import { Logger } from '@nestjs/common';
import express, { type RequestHandler, Router } from 'express';
import helmet from 'helmet';
import {
  createHelmetOptions,
  CspMode,
  CSP_NONCE_PLACEHOLDER,
} from '../config/csp';
import {
  collectPrecompressedFiles,
  createPrecompressedAssetMiddleware,
  setPrecompressedHeaders,
} from './precompressed-assets';

export const OVERLAY_SANDBOX_ROUTE = '/overlay-sandbox';
const SPA_RENDER_PATH = '/{*frontendRoute}';
/*
 * Vite emits this same-origin PDF worker as an asset. The policy on the
 * worker script controls its execution; the policy on a PDF download does not.
 */
const PDF_WORKER_PATH = /^\/assets\/pdf\.worker\.min-[\w-]+\.mjs$/;

/*
 * Vite names every file under `assets/` after a hash of its content, so a
 * changed file always gets a new URL and an existing one never changes. A warm
 * reload can then reuse them without revalidating each one.
 */
export const HASHED_ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable';

type PathExists = (path: string) => boolean;

const INLINE_SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;

/**
 * Returns a CSP hash source (`sha256-<base64>`) for every inline script in
 * `html`, so the app-shell policy allows exactly those scripts and no other
 * inline code. The build inlines the theme-paint script into the head
 * (`tools/vite/inline-public-script.mjs`) to spare first paint a blocking
 * request. The browser hashes the text between the tags as is, so the nonce
 * placeholder in the tag's attributes does not change the hash.
 */
export const collectInlineScriptHashes = (html: string): string[] =>
  [...html.matchAll(INLINE_SCRIPT)]
    .filter(([, attributes, body]) => !/\bsrc\s*=/i.test(attributes) && body)
    .map(
      ([, , body]) =>
        `sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}`,
    );

interface FrontendMiddlewareOptions {
  frontendRootPath?: string;
  overlaySandboxRootPath?: string;
  overlaySandboxEnabled?: boolean;
  allowedIframeOrigins?: string[];
  allowedConnectOrigins?: string[];
  allowedImageOrigins?: string[];
  allowAnyHttpsImages?: boolean;
  secureTransport?: boolean;
  cspMode?: CspMode;
  allowStyleAttributes?: boolean;
  reportUri?: string;
  apiPrefix?: string;
}

const getAppRootPathCandidates = (
  baseDir: string,
  appDirectoryName: string,
): string[] => [
  join(baseDir, '..', '..', '..', appDirectoryName, 'dist'),
  join(baseDir, '..', '..', appDirectoryName, 'dist'),
];

export const resolveFrontendRootPath = (
  baseDir = import.meta.dirname,
  pathExists: PathExists = existsSync,
): string => {
  const candidates = getAppRootPathCandidates(baseDir, 'chat');

  return candidates.find(pathExists) ?? candidates[0];
};

export const resolveOverlaySandboxRootPath = (
  baseDir = import.meta.dirname,
  pathExists: PathExists = existsSync,
): string => {
  const candidates = getAppRootPathCandidates(baseDir, 'chat-overlay-sandbox');

  return candidates.find(pathExists) ?? candidates[0];
};

const isWithinPath = (path: string, prefix: string): boolean => {
  try {
    const normalizedPath = posix
      .normalize(decodeURIComponent(path))
      .toLowerCase();
    const normalizedPrefix = prefix.toLowerCase().replace(/\/+$/, '');
    return (
      normalizedPath === normalizedPrefix ||
      normalizedPath.startsWith(`${normalizedPrefix}/`)
    );
  } catch {
    return false;
  }
};

/*
 * A request for a file (the last path segment has an extension) that does not
 * ask for HTML. A browser navigation always lists `text/html` in `Accept`, so
 * client-side routes keep the SPA fallback; a crawler or scanner asking for
 * `/robots.txt` or `/crossdomain.xml` with `Accept: *\/*` gets a 404 instead
 * of the HTML page under a file name.
 */
const isNonHtmlFileRequest = (path: string, accept: string | undefined) =>
  posix.extname(posix.basename(path)) !== '' &&
  !/\btext\/html\b/i.test(accept ?? '');

/** Caches only the immutable template. Nonces are generated when HTML is sent. */
export const createFrontendMiddleware = async ({
  frontendRootPath = resolveFrontendRootPath(),
  overlaySandboxRootPath = resolveOverlaySandboxRootPath(),
  overlaySandboxEnabled = false,
  allowedIframeOrigins = [],
  allowedConnectOrigins = [],
  allowedImageOrigins = [],
  allowAnyHttpsImages = true,
  secureTransport = true,
  cspMode = CspMode.Enforce,
  allowStyleAttributes = false,
  reportUri,
  apiPrefix = 'api',
}: FrontendMiddlewareOptions = {}): Promise<RequestHandler> => {
  const logger = new Logger('FrontendMiddleware');
  const router = Router();
  const reportingUrl = reportUri ? new URL(reportUri).href : undefined;
  const policy = (options: Parameters<typeof createHelmetOptions>[2]) => {
    const { contentSecurityPolicy } = createHelmetOptions(
      allowedIframeOrigins,
      secureTransport,
      {
        ...options,
        allowedConnectOrigins,
        allowedImageOrigins,
        allowAnyHttpsImages,
      },
    );
    return helmet.contentSecurityPolicy(
      typeof contentSecurityPolicy === 'object' ? contentSecurityPolicy : {},
    );
  };

  const createStaticRouter = async (
    rootPath: string,
    allowWasm: boolean,
  ): Promise<Router> => {
    const staticRouter = Router();
    const indexPath = join(rootPath, 'index.html');
    /*
     * API-only development is supported without a frontend build. Legacy builds
     * remain usable during report-only rollout, but cannot enable enforcement
     * until their templates and runtime styles support the nonce.
     */
    const template = existsSync(indexPath)
      ? await readFile(indexPath, 'utf8')
      : null;
    if (template != null && !template.includes(CSP_NONCE_PLACEHOLDER)) {
      if (cspMode !== CspMode.ReportOnly) {
        throw new Error(
          `Rebuild the frontend: CSP nonce marker missing in ${indexPath}`,
        );
      }
      logger.warn(
        `CSP nonce marker missing in ${indexPath}. Serving the legacy frontend in report-only mode with the existing enforced policy. Rebuild the frontend before enabling CSP_MODE=enforce; approved inline styles may produce violation reports until then.`,
      );
    }

    const scriptHashes =
      template == null ? [] : collectInlineScriptHashes(template);

    const serveHtml: RequestHandler = (req, res, next) => {
      if (template == null) {
        next();
        return;
      }
      const nonce = randomBytes(32).toString('base64');
      const monitoring = cspMode === CspMode.ReportOnly;
      if (monitoring) {
        policy({ allowWasm, allowInlineStyles: true, scriptHashes })(
          req,
          res,
          () => undefined,
        );
      }
      policy({
        nonce,
        scriptHashes,
        allowWasm,
        allowStyleAttributes,
        reportOnly: monitoring,
        reportUri: reportingUrl,
      })(req, res, () => undefined);
      if (reportingUrl) {
        res.setHeader('Reporting-Endpoints', `csp="${reportingUrl}"`);
      }
      const html = template.replaceAll(CSP_NONCE_PLACEHOLDER, nonce);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Length', Buffer.byteLength(html));
      /*
       * res.send() can apply Express's ETag/conditional-GET handling. A nonce
       * document must always deliver the full matching body and policy.
       */
      res.end(req.method === 'HEAD' ? undefined : html);
    };

    staticRouter.use((req, res, next) => {
      let path: string;
      try {
        path = posix.normalize(decodeURIComponent(req.path));
      } catch {
        res.sendStatus(400);
        return;
      }
      if (
        (req.method === 'GET' || req.method === 'HEAD') &&
        (path === '/' || path.toLowerCase() === '/index.html')
      ) {
        serveHtml(req, res, next);
      } else {
        next();
      }
    });
    const workerPolicy = policy({ allowWasm: true });
    staticRouter.use((req, res, next) => {
      if (allowWasm && PDF_WORKER_PATH.test(req.path)) {
        workerPolicy(req, res, next);
      } else {
        next();
      }
    });
    /* After the worker policy, which matches the request's original path. */
    staticRouter.use(
      createPrecompressedAssetMiddleware(collectPrecompressedFiles(rootPath)),
    );
    staticRouter.use(
      express.static(rootPath, {
        index: false,
        setHeaders: (res, filePath) => {
          setPrecompressedHeaders(res, filePath);
          if (relative(rootPath, filePath).startsWith(`assets${sep}`)) {
            res.setHeader('Cache-Control', HASHED_ASSET_CACHE_CONTROL);
          }
        },
      }),
    );
    staticRouter.get(SPA_RENDER_PATH, (req, res, next) => {
      if (
        isWithinPath(req.path, '/assets') ||
        isNonHtmlFileRequest(req.path, req.headers.accept)
      ) {
        next();
      } else {
        serveHtml(req, res, next);
      }
    });
    return staticRouter;
  };

  router.use((req, _res, next) => {
    if (
      isWithinPath(req.path, '/api') ||
      isWithinPath(req.path, `/${apiPrefix}`)
    ) {
      next('router');
    } else {
      next();
    }
  });
  if (overlaySandboxEnabled) {
    router.use(
      OVERLAY_SANDBOX_ROUTE,
      await createStaticRouter(overlaySandboxRootPath, false),
    );
  }
  router.use((req, _res, next) => {
    if (isWithinPath(req.path, OVERLAY_SANDBOX_ROUTE)) {
      next('router');
    } else {
      next();
    }
  });
  router.use(await createStaticRouter(frontendRootPath, true));
  return router;
};
