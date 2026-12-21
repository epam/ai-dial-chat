/*
 * chat-api's HTTP seam. Domain code imports request and response types and
 * operations from here and never from `express`, `multer` or `http/express/`;
 * the Express implementation lives under `http/express/` and is the one place
 * (with `bootstrap.ts` and the `app/` serving modules) that knows the adapter.
 */
export type { HttpRequest } from './http-request';
export type {
  CookieOptions,
  HttpHeaderValue,
  HttpResponse,
} from './http-response';
export type { UploadedDiskFile, UploadedPartMeta } from './uploaded-file';
export {
  interceptDiskFileUpload,
  type DiskFileUploadOptions,
} from './express/upload/disk-file-upload.engine';
export {
  parseProjectContextUploadFromContext,
  type ProjectContextUploadErrors,
  type ProjectContextUploadOptions,
} from './express/upload/project-context-upload.engine';
export {
  destroyResponse,
  endResponse,
  expireResponseCookie,
  flushResponseHeaders,
  getResponseHeader,
  getResponseStatus,
  isResponseEnded,
  isResponseHeadersSent,
  onResponseClose,
  pipeResponseBody,
  redirectResponse,
  removeResponseHeader,
  sendResponseBody,
  sendResponseJson,
  setResponseCookie,
  setResponseHeader,
  setResponseHeaders,
  setResponseStatus,
} from './express/express-response';
export { createSseSink } from './express/express-sse-sink';
export {
  getRequestBody,
  getNodeRequest,
  getRequestBodyStream,
  getRequestPath,
  getRequestQuery,
  getRouteParams,
  isJsonRequest,
} from './express/express-request';
export {
  closeConnectionAfterResponse,
  watchIncompleteRequestBody,
  watchRequestClose,
  watchResponseDisconnect,
  type DisconnectWatch,
} from './express/express-connection';
export {
  resolveRouteTemplate,
  UNMATCHED_ROUTE,
} from './express/route-template';
export {
  MemoryFilesUploadInterceptor,
  MemoryFileUploadInterceptor,
  MemoryUploadModule,
  UploadedMemoryFile,
  UploadedMemoryFiles,
  type MemoryUploadLimits,
  type MemoryUploadModuleAsyncOptions,
} from './express/upload/memory-upload';
