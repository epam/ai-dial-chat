# F-01 verification

The local test uses synthetic messages and loopback HTTPS servers with separate ports for content, UI, denied resources and reports. Chrome 159.0.8154.113 ran the Playwright suite on Windows on 2026-12-23. The counts below come from the destination servers. No real conversations or deployment credentials are required.

| Document | Content requests | UI requests | Denied requests |
| --- | ---: | ---: | ---: |
| Positive control without CSP | 6 | 1 | 7 |
| Shell, enforce | 3 | 1 | 0 |
| Shell, report-only with enforced baseline | 3 | 1 | 0 |
| Shell, both lists empty, each mode | 0 | 0 | 0 |
| Sandboxed HTML preview, with and without reporting | 3 | 0 | 0 |
| Inline widget via the production bootstrap document and postMessage | 3 | 0 | 0 |
| Message without CSP, each of streaming, history and read-only | 2 | 0 | 0 |

## Browser checks

Run `npm exec -- nx run @epam/chat:test-csp-browser` with OpenSSL on PATH. The run used `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` pointing to the local Chrome executable.

- The shell uses the production `createFrontendMiddleware` on deep links with a nonce-bearing index. The content and UI lists each contain their own HTTPS origin unless explicitly empty. The enforced header stays present in report-only mode.
- The HTML iframe uses the BFF preview header with only the content origin allowed. It retains `sandbox allow-scripts`. A redirect from an approved image URL reaches no denied endpoint. The fixture also exercises CSS images, srcset, picture, lazy images, dynamic creation, fonts, media and stylesheets.
- With reporting configured the HTTPS collector validates the directive and disposition. It receives `img-src` from the shell in both modes and the isolated preview. The shell uses the Reporting API. The sandbox uses direct `report-uri` because the same preview with `report-to` delivered no reports in Chrome. Without configuration the collector receives nothing.
- The Vite fixture renders the actual `ConversationMessageItem`, policy host and edit input without CSP. It supplies controlled context values. The shared and published read-only presentations use the same component and props. Only the approved Markdown and attachment URLs reach the content server. The UI-only origin receives no message requests. The tests also exercise DIAL and project paths, a theme asset, inline data, a translated placeholder, live revocation and an actual DIAL download after revocation. A separate enforced fixture renders PDF, DOCX and XLSX.
- Component tests check delayed frame readiness, unmount and withdrawal after delivery, filtering mixed groups, stage references, image citations, download actions and pending bulk downloads. The editor preserves the ability to remove a refused image. The inline HTML widget remains opt-in.

## Integration with development

The merge of `7252eb76b` into `97218558c` reproduced every request count above in Chrome 159 with the Nx browser cache disabled. Both browser tests passed. The focused run passed 420 BFF tests across five suites and 254 chat tests across eleven suites.

- Configuration tests covered the retired `CSP_IMG_SRC_ALLOW_HTTPS` setting and a migration error for an explicit opt-out; after review the BFF ignores the setting instead (see [design.md](design.md) "Revised in review"). Static serving tests check the exact image directive with both lists empty and with configured hosts on the root, a deep link and the overlay in both CSP modes.
- The same BFF run covers CORS for public deployments, 404 responses for missing files and the SPA fallback for browser navigation. Regenerating the OpenAPI client produced no additional tracked changes.

## Repository checks before integration

- The full type check passed. The first `verify:full` invocation stopped at the browser fixture lint step. The imports and callback were corrected, then lint passed across the workspace. The remaining checks were run separately.
- The full Nx test run passed 88 of 90 targets on its first attempt. The two failed targets passed after corrections. The chat suite passed 6,457 tests, chat-hooks passed 4,900 with 15 skipped, Canvas passed 614 and the BFF passed 14,722. The final Canvas entry measured 69,333 bytes raw and 20,982 bytes gzipped within the existing limits. The browser suite passed again after moving frame replacement to the message slot.
- The Windows BFF runner uses separate processes to avoid a worker-thread crash. The pagination test keeps 50 full pages without 5,000 unrelated detail requests. Its timeout is unchanged. The managed menu fixture controls its environment. The shell quoting test uses a POSIX shell on PATH on Windows and passes the script on stdin.
- OpenSpec strict validation, docs, i18n, OpenAPI and 84 boundary checks passed. Reference validation reported 210 warnings and zero errors. The review applied the spec impact matcher to working-tree paths as well as running the commit-based command. The new reference chip behavior has its own delta.
- Prettier passed on all changed application, library and documentation files. The workspace formatting command flagged 18 unchanged Git symlinks under `.github/instructions` checked out as regular text on Windows. The review left these links untouched.

## Pre-merge regression checks

- The stage and Sources tests cover opening and downloading an approved file with a separate article or PDF reference. A queued download drops a revoked image reference even when its URL has no extension.
- Chrome 159 downloaded the approved DIAL image with an HTML source after the external image allowlist was cleared. The local BFF fixture received no request for the image with an empty bucket. Both browser tests passed with the Nx cache disabled.
- The app passed 6,472 tests on a sequential rerun after an unrelated celebration test timed out during concurrent checks. The timeout stayed unchanged. The shared library passed 1,055 tests, stages passed 124 and the source panel passed 41.

## Deployment checks

The fixture does not exercise a live DIAL Core, sharing permissions, publication APIs, a real identity provider, an ingress or an operational collector. Before rollout, inventory UI image origins including OIDC pictures and theme icons, exercise seeded shared and published conversations through the deployed routes, check both CSP headers through the proxy, and confirm the trusted collector accepts both reporting formats. Audit approved content hosts and keep the list empty when possible. QuickApps tool restrictions and Core interceptors are separate controls.
