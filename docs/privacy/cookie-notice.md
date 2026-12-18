# AuraJournal Cookie Notice

Review draft · 18 December 2026 · CS252 Group 02

AuraJournal uses a sign-in cookie to recognize your account. Your browser also remembers settings and can hold private draft text. **Signing out ends your current session but can leave drafts in the same tab.**

## Sign-in cookie

| Name | Purpose | Duration |
| --- | --- | --- |
| `aurajournal_session` | Sends a random session token with requests to the app's API so it can identify your signed-in account. | Up to seven days from issue. Signing out revokes the current session. Account deletion revokes all sessions. |

The browser sends the cookie on the API path `/api`. The app uses `HttpOnly` to prevent page scripts from reading it and `SameSite=Lax` to limit cross-site use. Production requires the `Secure` flag for HTTPS. The server stores a hash of the token. The cookie contains neither journal text nor your password.

## Other information kept by your browser

| Browser storage | Information and purpose | When it goes away |
| --- | --- | --- |
| Tab storage (`sessionStorage`) | Account-specific drafts can include journal text, transcribed text, title, category, dates, an earlier version of an edited entry and save status. This helps recover unfinished work. | Saving or discarding normally clears the draft. The app removes expired drafts when read after 24 hours without edits. Closing the tab normally ends tab storage, though browser session restoration can affect this. |
| Tab storage | A one-time flag shows confirmation after account deletion. | The app removes the flag when it reads the notice. |
| Device storage (`localStorage`) | Theme, palettes, motion, starting method, microphone selection, proofreading and display preferences. People using the same browser profile may share these settings. | Until changed or cleared in this browser. |
| Device storage | The most recently opened entry ID and time, associated with your account, help you return to your journal. | Replaced on another visit or cleared by the app or browser. |

The current app uses no advertising cookies or third-party analytics trackers. Requests for transcription, text processing and artwork are described in the [Privacy Policy](privacy-policy.md).

## Your controls

- **On a shared device**, save or discard drafts before signing out. Close other AuraJournal tabs and remove downloaded exports if necessary.
- **To remove browser data**, use your browser's site settings for AuraJournal. Clearing cookies can sign you out. Clearing site storage can permanently remove unsaved drafts and reset preferences. Your saved online journals remain in your account.
- **To block cookies**, change your browser settings. Account features require the session cookie. Blocking browser storage can prevent draft recovery or preference saving.
- **To change microphone permission**, use the site's microphone setting in your browser. This permission is managed separately from cookies.

For help, contact CS252 Group 02 through your trial invitation contact. See also the [Terms of Service](terms-of-service.md).
