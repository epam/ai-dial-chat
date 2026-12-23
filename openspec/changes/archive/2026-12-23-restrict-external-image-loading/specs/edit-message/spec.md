## MODIFIED Requirements

### Requirement: Managing attachments in edit mode
While in edit mode, the user SHALL be able to remove existing attachments and add new ones, subject to the same restrictions as the conversation input. A refused image SHALL remain removable using the existing labeled remove control, with no preview, retry, download or navigation. Changes to image policy SHALL update kept previews without resetting the edit session.

The attach (+) button's menu in edit mode SHALL offer the same options as the new-message composer: "Attach file" (local device upload) and, when a DIAL file system handler is supplied, "DIAL file system" (select from file manager). Files selected via the file manager are added to the shared attachment tray the same way as locally-uploaded files, without a duplicate upload call.

#### Scenario: Removing an existing attachment
- **WHEN** the user clicks the remove button on an attachment card in the edit area
- **THEN** the attachment is removed from the edit area

#### Scenario: Adding a new attachment via local upload
- **WHEN** the user clicks the attach (+) button in the action row and selects "Attach file"
- **THEN** a native file picker opens (desktop: dropdown menu; mobile: bottom sheet)
- **WHEN** the user selects a file
- **THEN** the new file appears in the shared attachment tray inside the bordered box, alongside any pre-existing attachments

#### Scenario: Adding a new attachment via the DIAL file manager
- **WHEN** the user clicks the attach (+) button in the action row and selects "DIAL file system"
- **THEN** the same `DialFileManagerModal` used by the new-message composer opens
- **WHEN** the user selects one or more files and clicks Attach
- **THEN** the selected files appear in the shared attachment tray inside the bordered box, alongside any pre-existing attachments
- **THEN** the selected files are NOT passed through `onUploadAttachment` again, since they are already-uploaded DIAL storage files

#### Scenario: Clicking an attachment card opens the canvas preview

- **WHEN** the user clicks or keyboard-activates a permitted attachment card in the edit-mode tray
- **THEN** the canvas panel opens with a preview of that attachment
- **AND** this applies to both pre-existing attachments (from the original message) and newly added ones

#### Scenario: Denied existing image
- **WHEN** the user starts editing a message with a denied image
- **THEN** the loading fallback and the editor never request the image
- **AND** removing the item with pointer or keyboard updates the draft and saving excludes it
- **AND** cancelling restores the original attachment under the current policy

#### Scenario: Policy changes during an edit
- **WHEN** the origin list changes after the user edits text, removes one attachment and adds another
- **THEN** all remaining previews reflect the new policy without reintroducing removed items, losing text or restarting uploads
- **AND** keeping an item preserves the original message attachment on save without serializing display-only policy fields
