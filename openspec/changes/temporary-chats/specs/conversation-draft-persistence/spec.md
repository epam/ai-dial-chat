# Spec Delta

## ADDED Requirements

### Requirement: Temporary chats store no composer draft

The composer SHALL NOT read or write a draft in `sessionStorage` for a temporary chat, either on the home route while temporary mode is on or on `/temporary`. Turning temporary mode on SHALL NOT clear or overwrite the regular new-chat draft, and turning it off SHALL show that draft again.

#### Scenario: No draft written
- **WHEN** the user types "draft text" in a temporary chat and leaves it
- **THEN** no `sessionStorage` entry holds "draft text"

#### Scenario: Regular draft preserved
- **WHEN** the user has a regular new-chat draft, turns temporary mode on, then off
- **THEN** the regular draft is shown again
