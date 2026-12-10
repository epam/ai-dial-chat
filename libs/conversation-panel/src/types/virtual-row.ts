/** Discriminates between the virtual row types in the conversation list. */
export enum VirtualRowKind {
  Header = 'header',
  Item = 'item',
  /** A pinned project row in the Pinned section. */
  Project = 'project',
  /** A conversation nested under a pinned project row. */
  ProjectConversation = 'project-conversation',
  /** The placeholder rows that hold the pinned projects' place while their trees first load. */
  ProjectPlaceholder = 'project-placeholder',
  /** The See all row that closes a pinned project's nested rows. */
  ProjectSeeAll = 'project-see-all',
  /** The host-rendered row that closes a group whose chats are limited. */
  GroupFooter = 'group-footer',
}
