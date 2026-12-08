/** How a model's custom route is called: an HTTP method, or a WebSocket connection. */
export enum ModelCustomRouteMethod {
  Get = 'GET',
  Post = 'POST',
  Put = 'PUT',
  Patch = 'PATCH',
  Delete = 'DELETE',
  WebSocket = 'WEBSOCKET',
}
