# AuraJournal Data Retention Policy

Internal review draft · 18 December 2026 · Owner: Security & Data, CS252 Group 02

This policy covers the student trial, application databases, media, browser storage, exports, backups and processing by external providers. The current behavior below was reviewed against commit `63b58ec`. Proposed operating periods require approval and deployment evidence before they can become public commitments.

## Retention schedule

| Record and purpose | Current lifetime and removal | Responsible team |
| --- | --- | --- |
| Account email, password hash and account ID | Retained for the life of the account. Confirmed account deletion removes the user and linked records in the database transaction. | Backend |
| Session token hash and cookie | Valid for seven days unless revoked sooner. Sign-out revokes the current token. Deleting the account revokes all sessions. Expired rows are pruned on session creation. | Backend |
| Failed login email, IP and timestamp | Fifteen-minute throttle window. Later login processing removes expired attempts. A successful login clears matching email/IP attempts. Account deletion clears attempts for the email. | Backend |
| Request budgets | Hashed keys and counters expire by operation, including minute and daily windows. Subsequent budget checks prune expired rows independently of account deletion. | Backend |
| Journals, dates, titles, categories and linked mood records | Until entry or account deletion. Editing replaces the saved fields. Content changes invalidate old entry summaries and artwork. | Backend and Data |
| Weekly reflections, chat messages and citations | Saved weekly snapshots persist until replaced or the account is deleted. Chat messages persist until conversation or account deletion. Deleting a source entry removes citation links. Saved text can still describe that entry. | Backend and AI |
| Uploaded or streamed voice | Backend handlers process audio in memory for transcription. Failure, timeout and disconnect end processing and release request resources. Browser playback and retry can retain the recording until reset or disposal. | Frontend, Backend and AI |
| Drafts and device preferences | The app checks draft expiry on read after 24 hours of inactivity. Logout can preserve drafts. Account deletion attempts to clear that user's drafts in the current tab and the recent entry reference on the device. Other tabs and downloads need separate handling. Preferences have no fixed expiry. | Frontend |
| Generated images, temporary files and jobs | Entry deletion cascades to image and job records. Delete owned files after commit. Reconciliation removes abandoned temporary files under the generation lock and protects recoverable PNGs. Failed cleanup can delay physical deletion. | Backend and Operations |
| Journal downloads | The server closes its temporary export file after streaming or on failure. The downloaded copy remains under the user's control. | Backend and user |
| Operational logs, database backups and private media backups | Actual rotation, encryption, operator access and expiry depend on the deployment. Validate them before accepting real participant data. | Operations and Data |

An expiry check limits eligibility for use. Physical removal may occur on a later request, cleanup job or backup rotation. Record both events when testing.

## Decisions for the trial

These are proposed controls. Record approval, configuration and observed results before publishing any duration.

| Decision | Proposed rule | Evidence needed |
| --- | --- | --- |
| Audio after transcription | Follow Capstone §9 by releasing the browser recording on success. For failed attempts, retain only during active retry and release on cancellation, reset or exit. If playback after success is required, approve a revised review window and update the notice first. | Product and Frontend decision, then browser checks for success, failure and cancellation. |
| Operational logs | Rotate after 14 days. Exclude journal bodies, transcripts, credentials, cookies and provider payloads. | Redacted sample, rotation configuration and expiry check. |
| Recovery copies | Take daily protected database and media backups with a 30-day rolling lifetime. Restrict access, encrypt backups, keep keys separate and document deletion of expired copies. | Schedule, access and encryption evidence, last successful backup, expiry record and isolated restore result. |
| Orphan media | Run reconciliation hourly and after restarts, retry failed removals and investigate recurring failures. | Scheduler configuration and a successful cleanup run. |
| Trial closure | Set a trial end date and an export window. Inform participants before closing access, remove trial data after the agreed window and track remaining backup expiry. | Team Lead approval and dated completion record. |

## Deletion and recovery procedure

1. Use the authenticated account controls. For assisted requests, verify ownership through the approved private contact channel. Never ask for a password, recording or journal body.
2. Confirm the scope with the requester. Explain independent weekly and chat snapshots when deleting an entry. Offer export before irreversible account deletion.
3. Verify that deleted entries and media are inaccessible, affected sessions are revoked on account deletion and other accounts still work. Retry failed file removals with the [cleanup procedure](../data-and-security-overview.md).
4. Keep a restricted record of deletion scope, internal identifier, time and result for as long as a relevant backup can be restored. Avoid recording journal text. Track unresolved media and provider requests separately.
5. Restore database and matching media to an isolated environment. Reapply deletions since the backup cutoff, invalidate restored sessions, reconcile media and verify representative owner-scoped reads before opening traffic. Remove the restricted deletion record when affected backups expire and follow-up is complete.

The [Week 10 drill](../database/week-10-verification.md) verifies a PostgreSQL archive with fictional data. Operations must separately validate media recovery, deployed privileges, backup encryption and scheduled rotation.

## External processing

AI and Security & Data should record each provider, feature, account configuration, retention setting, processing region if applicable, and deletion contact. Verify again when changing provider, plan, model or endpoint.

- [Deepgram](https://developers.deepgram.com/trust-security/your-data) receives streamed and uploaded audio. Confirm model improvement settings for both paths, including whether requests use `mip_opt_out=true`.
- [Groq](https://console.groq.com/docs/your-data) processes transcript proofreading, automatic metadata, journal questions, reflections, chat and scene extraction. Record the organization's Data Controls and any retention exceptions.
- [PixelLab](https://www.pixellab.ai/privacypolicy) receives a derived scene description. Confirm applicable retention for prompts and generated images and the process for deletion requests.

Use the provider's documented request procedure where available. Record the outcome and communicate any unresolved retention to the requester. Application deletion alone cannot establish provider deletion.

## Review and evidence

Review at each release that changes collection, storage, providers or deletion. Security & Data maintains this schedule. Product approves retention decisions, Operations verifies deployed settings, and Frontend checks that notices match actual controls. Keep evidence free of secrets and participant content. See the [publication checklist](../privacy/README.md).
