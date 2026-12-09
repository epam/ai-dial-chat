/**
 * The `body` of a DIAL SDK file upload. The upload must be sent as
 * `FormData` so fetch emits `multipart/form-data` with a boundary — a plain
 * Buffer makes openapi-fetch send a boundary-less header, which DIAL Core
 * rejects — but the SDK types the body as `string`, an SDK gap. This is the
 * one place that cast lives (`chat-api-code-conventions`); the form data is
 * passed through unchanged.
 */
export const toUploadBody = (formData: FormData): string =>
  formData as unknown as string;
