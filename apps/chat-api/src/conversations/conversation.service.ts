import { Injectable } from '@nestjs/common';
import { ConversationReadStateService } from '../scheduled-task-unread/conversation-read-state.service';
import { ConversationLifecycleService } from './lifecycle/conversation-lifecycle.service';
import { ConversationListingService } from './listing/conversation-listing.service';
import { ConversationTitleStreamService } from './listing/conversation-title-stream.service';
import { ConversationNamingService } from './naming/conversation-naming.service';
import { ConversationPersistenceService } from './persistence/conversation-persistence.service';
import { PublishedFolderAttachmentsService } from './published-folder-attachments.service';
import { ConversationStreamingService } from './streaming/conversation-streaming.service';
import {
  buildConversationUrl,
  qualifySessionConversationPath,
  toConversationRequestPath,
} from './utils/conversation.utils';

/*
 * Thin orchestrator for the conversations controllers. Every method here delegates
 * to exactly one of the four focused conversation services below — see
 * openspec/changes/archive/2026-08-07-split-conversation-service/design.md for the ownership
 * map and why the split follows this boundary. Pure 1:1 delegates are bound
 * property references; only `generateTitle`/`markConversationViewed` carry
 * a line of glue (path qualification / URL building) so they stay as methods.
 */
@Injectable()
export class ConversationService {
  constructor(
    private readonly persistenceService: ConversationPersistenceService,
    private readonly listingService: ConversationListingService,
    private readonly lifecycleService: ConversationLifecycleService,
    private readonly streamingService: ConversationStreamingService,
    private readonly conversationNamingService: ConversationNamingService,
    private readonly conversationReadStateService: ConversationReadStateService,
    private readonly publishedFolderAttachments: PublishedFolderAttachmentsService,
    private readonly titleStreamService: ConversationTitleStreamService,
  ) {}

  // Persistence
  /**
   * Reads a conversation for a caller. A conversation from the public bucket
   * has its folder attachments resolved to the published folder, because DIAL
   * Core leaves those links pointing at the author's private bucket. Internal
   * readers (streaming, naming, saving) use the persistence service directly
   * and always see the stored body.
   */
  async getConversation(
    conversationPath: string,
    token: string,
    sessionBucket: string,
  ) {
    const conversation = await this.persistenceService.getConversation(
      conversationPath,
      token,
      sessionBucket,
    );
    return this.publishedFolderAttachments.resolve(
      conversation,
      conversationPath,
      token,
      sessionBucket,
    );
  }

  // Listing
  listConversations = this.listingService.listConversations.bind(
    this.listingService,
  );
  getConversationTitles = this.listingService.getConversationTitles.bind(
    this.listingService,
  );
  getConversationMetadata = this.listingService.getConversationMetadata.bind(
    this.listingService,
  );
  admitConversationTitleStream = this.titleStreamService.admit.bind(
    this.titleStreamService,
  );
  streamConversationTitles = this.titleStreamService.streamTitles.bind(
    this.titleStreamService,
  );

  // Lifecycle
  createConversation = this.lifecycleService.createConversation.bind(
    this.lifecycleService,
  );
  deleteConversation = this.lifecycleService.deleteConversation.bind(
    this.lifecycleService,
  );
  renameConversation = this.lifecycleService.renameConversation.bind(
    this.lifecycleService,
  );
  duplicateConversation = this.lifecycleService.duplicateConversation.bind(
    this.lifecycleService,
  );
  pinConversation = this.lifecycleService.pinConversation.bind(
    this.lifecycleService,
  );
  deleteConversations = this.lifecycleService.deleteConversations.bind(
    this.lifecycleService,
  );
  deleteAllConversations = this.lifecycleService.deleteAllConversations.bind(
    this.lifecycleService,
  );

  // Streaming
  streamCompletion = this.streamingService.streamCompletion.bind(
    this.streamingService,
  );
  watchConversation = this.streamingService.watchConversation.bind(
    this.streamingService,
  );
  resolveBackgroundAttach = this.streamingService.resolveBackgroundAttach.bind(
    this.streamingService,
  );
  saveClientConversation = this.streamingService.saveClientConversation.bind(
    this.streamingService,
  );
  stopBackgroundGeneration =
    this.streamingService.stopBackgroundGeneration.bind(this.streamingService);
  stopForegroundGeneration =
    this.streamingService.stopForegroundGeneration.bind(this.streamingService);

  /*
   * Thin pass-throughs to already-independent services — each needs one
   * line of glue (path qualification / URL building), so it stays a method
   * rather than a bound property.
   */

  generateTitle(
    conversationPath: string,
    token: string,
    bucket: string,
    budget?: string,
  ): Promise<string> {
    const qualifiedPath = qualifySessionConversationPath(
      conversationPath,
      bucket,
    );
    return this.conversationNamingService.generateTitle(
      qualifiedPath,
      token,
      bucket,
      budget,
    );
  }

  /** Makes a regular chat unseen again because a new generation is starting. Best effort: never rejects. */
  markConversationUnviewed(
    conversationPath: string,
    token: string,
    bucket: string,
  ): Promise<void> {
    return this.conversationReadStateService.markUnviewed(
      buildConversationUrl(bucket, toConversationRequestPath(conversationPath)),
      token,
      bucket,
    );
  }

  markConversationViewed(
    conversationPath: string,
    token: string,
    bucket: string,
  ): Promise<void> {
    return this.conversationReadStateService.markViewed(
      buildConversationUrl(bucket, toConversationRequestPath(conversationPath)),
      token,
      bucket,
    );
  }
}
