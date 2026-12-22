## Context

The input remounts when the conversation changes. Its parent owns the skill overlay, so a chip can survive after the textarea has cleared.

## Goals / Non-Goals

Keep text and active mentions together across navigation. Leave the existing store format, edit composer and New Chat behavior unchanged.

## Decisions

Reset the overlay when the draft key changes. Apply its empty message before restoring the destination and ignore the reset when recording selection changes. Synchronize plain text with the overlay so the next skill insertion uses the restored text.

Record menu insertions through the existing draft text handler. The overlay supplies a caret position for menu edits and clears it on restore and after a successful send.

## Risks / Trade-offs

The distinction between edits and restores depends on the overlay's caret behavior. Exercise the real slash menu and chip renderer in the navigation tests so changes to that behavior are observable.
