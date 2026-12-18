# AuraJournal policy review and publication

CS252 Group 02 · Review baseline 63b58ec · 18 December 2026

The [Privacy Policy](privacy-policy.md), [Terms of Service](terms-of-service.md)
and [Cookie Notice](cookie-notice.md) are English drafts for trial participants.
The [Data Retention Policy](../security/data-retention-policy.md) is the internal
operating document. This package addresses the three public notices and data
handling requirements in Capstone Blueprint v0.67 §9.

## Before publishing

- **Team Lead:** Confirm who operates the trial, participant eligibility, a monitored private contact address, trial end date and effective date. Replace the interim invitation contact in all three notices. Approve the terms and arrange review for the intended audience and jurisdiction.
- **Security & Data and Operations:** Confirm the actual log and backup periods, access, encryption, media cleanup schedule and deletion replay process. Replace the pending retention language in the Privacy Policy with verified periods or criteria.
- **AI and Backend:** Verify provider account settings against the [provider checklist](../security/data-retention-policy.md#external-processing). Keep evidence of both recording transports and the automatic title, category and artwork requests.
- **Product and Frontend:** Resolve the Capstone audio deletion requirement. Settings currently says voice is sent only while recording and audio is never kept. Uploads can occur after Stop, and review can retain playback. Update the Groq disclosure to include automatic titles and categories. Check the notice before capture, before upload and before saving.
- **Frontend:** Publish at suggested routes `/privacy`, `/terms` and `/cookies`. Convert the relative Markdown links to the corresponding routes. Link all three from sign-in, registration and Settings. Verify direct navigation while signed out, keyboard access and mobile readability. Recheck cookies and third-party requests on the deployed site.
- **QA:** With fictional data, verify draft expiry and logout behavior, download contents, independent snapshots after journal deletion, account deletion and old media links. Record release revision, test date, reviewer and results. Replace the draft labels only after approval.

## Implementation references

| Topic | Source |
| --- | --- |
| Sign-in cookie and expiry | [Session handling](../../src/backend/app/auth.py) and [account routes](../../src/backend/app/routers/auth.py) |
| Account deletion and exports | [Settings](../../src/frontend/src/pages/SettingsPage.jsx), [browser cleanup](../../src/frontend/src/features/settings/accountData.js) and [export fields](../../src/backend/app/services/journal_export.py) |
| Drafts and device storage | [Draft expiry](../../src/frontend/src/features/journal/journalDraftStorage.js), [recent entry](../../src/frontend/src/features/journal/recentlyOpened.js) and [preferences](../../src/frontend/src/features/settings/preferences.js) |
| Voice and AI | [Recorder flow](../../src/frontend/src/features/record/recordFlow.js), [upload handling](../../src/backend/app/routers/transcription_upload.py), [automatic metadata](../../src/frontend/src/features/journal/JournalEditor.jsx) and [chat disclosure](../../src/frontend/src/pages/ReflectionChatPage.jsx) |
| Recovery and cleanup | [Week 10 verification](../database/week-10-verification.md) and [security rules](../security-rules.md) |
