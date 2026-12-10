import { createGenerationCredentialsService } from '../../auth/credentials/tests/generation-credentials.fixtures';
import { ConversationGenerationController } from '../conversation-generation.controller';
import { ConversationWatchController } from '../conversation-watch.controller';
import type { ConversationService } from '../conversation.service';
import type { ConversationGenerationService } from '../generation/conversation-generation.service';
import { ConversationCompletionsResponder } from '../streaming/conversation-completions.responder';

/**
 * Builds a `ConversationGenerationController` outside Nest, wiring the
 * completions responder to the same service and generation doubles the test
 * passes.
 */
export const createConversationGenerationController = (
  conversationService: unknown,
  generationService: unknown,
): ConversationGenerationController =>
  new ConversationGenerationController(
    new ConversationCompletionsResponder(
      conversationService as ConversationService,
      generationService as ConversationGenerationService,
      createGenerationCredentialsService(),
    ),
  );

/** Builds a `ConversationWatchController` outside Nest over a service double. */
export const createConversationWatchController = (
  conversationService: unknown,
): ConversationWatchController =>
  new ConversationWatchController(conversationService as ConversationService);
