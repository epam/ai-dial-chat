## MODIFIED Requirements

### Requirement: Progress advances through fixed, kind-specific phase weights

Progress SHALL be computed from three phases — **prepare**, **transfer**, and **finalize** — whose
weights are fixed per transfer kind and sum to `100` (`TRANSFER_PHASE_WEIGHTS` in
`libs/chat-hooks/src/conversation/conversation-transfer/progress.ts`). The transfer phase's weight
SHALL be subdivided evenly across the units discovered for that job: attachments to download for
an export with attachments, conversations to fetch for export-all and for an export of picked conversations, and the archive's `res/`
attachment entries for an import. The prepare weight SHALL NOT be subdivided. The finalize weight
is subdivided only for import, across the conversations saved; for the export kinds it is
credited when the job settles.

The weights SHALL be:

| Transfer                          | Prepare | Transfer | Finalize |
| --------------------------------- | ------- | -------- | -------- |
| Export single, without attachments| 20      | 0        | 80       |
| Export single, with attachments   | 15      | 70       | 15       |
| Export all                        | 20      | 70       | 10       |
| Export selected                   | 20      | 70       | 10       |
| Import                            | 10      | 70       | 20       |

Because the transfer phase's unit count is discovered only after the prepare phase completes,
learning that count SHALL NOT change `percent`; it SHALL only determine how the already-reserved
transfer weight is subdivided.

#### Scenario: Discovering the attachment count does not move the ring backwards

- **GIVEN** an export-with-attachments job that has completed its prepare phase at `15`
- **WHEN** the conversation is found to reference 10 attachments
- **THEN** `progress.percent` is still `15`, and each subsequent downloaded attachment adds `7`

#### Scenario: A phase with zero units is credited in full

- **GIVEN** an export-with-attachments job whose conversation references no attachments
- **WHEN** the prepare phase completes
- **THEN** `progress.percent` advances directly from `15` to `85` without stalling

#### Scenario: Import progress spans parse, upload, and save

- **GIVEN** an import of an archive holding 2 conversations and 4 attachments
- **WHEN** the file has been parsed, all 4 attachments uploaded, and 1 conversation saved
- **THEN** `progress.percent` is `90` (10 prepare + 70 transfer + 10 of the 20 finalize weight)

#### Scenario: Export selected advances one slice per settled conversation

- **GIVEN** an export of 5 picked conversations that has completed its prepare phase at `20`
- **WHEN** each conversation is fetched or skipped
- **THEN** each one adds `14`, so the job reaches `90` before it is delivered and settles at `100`
