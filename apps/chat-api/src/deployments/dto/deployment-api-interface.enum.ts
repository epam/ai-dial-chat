/** DIAL Core interface names a deployment can declare, as keys of `interface_configs`. */
export enum DeploymentApiInterface {
  ChatCompletions = 'openaiChatCompletions',
  Embeddings = 'openaiEmbeddings',
  Responses = 'openaiResponses',
  Messages = 'anthropicMessages',
}
