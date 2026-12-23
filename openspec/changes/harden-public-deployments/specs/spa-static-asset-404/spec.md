## MODIFIED Requirements

### Requirement: Non-asset client-side routes still receive the SPA fallback

Requests to paths outside `/api/**`, `/overlay-sandbox/**`, and `/assets/**` (or `/overlay-sandbox/assets/**`) that do not match a static file SHALL continue to receive HTTP 200 with the SPA `index.html`, preserving client-side routing, with one exception: a `GET` whose last path segment has a file extension and whose `Accept` header does not contain `text/html` SHALL receive HTTP 404 instead of `index.html`. A browser navigation always lists `text/html`, so it keeps the fallback even for a route that contains a dot.

#### Scenario: Unknown client-side route still serves index.html

- **WHEN** a client requests `GET /conversations/thread-1`, a route with no matching static file
- **THEN** the response is HTTP 200 with the contents of `index.html`

#### Scenario: Missing file requested without HTML Accept returns 404

- **WHEN** a client requests `GET /crossdomain.xml`, `GET /robots.txt` or `GET /sitemap.xml` with `Accept: */*` and no such file exists
- **THEN** the response is HTTP 404, and the response body is not the contents of `index.html`

#### Scenario: Browser navigation to a route with a dot keeps the fallback

- **WHEN** a browser navigates to `GET /conversations/report.v2` with an `Accept` header that lists `text/html`
- **THEN** the response is HTTP 200 with the contents of `index.html`
