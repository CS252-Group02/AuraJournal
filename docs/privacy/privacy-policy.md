# AuraJournal Privacy Policy

Review draft · 18 December 2026 · CS252 Group 02

AuraJournal lets you write or dictate private journal entries and revisit them through a calendar, reflections, chat and illustrations. This policy explains what happens to your information when you use the student project.

**Before you write or record**, keep in mind that transcription and proofreading can send information to AI services before you save an entry. Saving can also trigger automatic titles, categories and artwork. Discarding a draft cannot recall a request already sent.

## Information we use

| Information | Why we use it |
| --- | --- |
| Email, password hash and session records | Create your account, verify sign-in and keep your journals private. |
| Journal text, selected date, title, category, identifiers and timestamps | Save, edit, search and display entries, show calendar activity and calculate your streak. |
| Voice recordings, transcripts and edits | Turn speech into editable text and let you review a recording or retry transcription. |
| Reflection questions and answers, chat messages, journal references, images and generation status | Provide AI features, show saved results and recover interrupted image jobs. |
| IP address, failed sign-in details, request times and usage counters | Limit repeated requests, manage service capacity and investigate failures. |
| Device preferences, recent entry references and draft text | Restore your work and remember how you use the app. See the [Cookie Notice](cookie-notice.md). |

Journal text may reveal sensitive things about you or others. Include only details you are comfortable having processed for the features you use.

## Voice and AI services

Your browser asks for microphone permission. You can type instead. Depending on the available recording mode, your voice may be sent during recording or after you press **Stop**. Your browser can keep the recording for playback or retry during review. Resetting the recorder or leaving the recording flow releases the app's local playback copy. The backend processes audio in memory. Saved journals contain text.

| Service | When it receives information | What it receives |
| --- | --- | --- |
| [Deepgram](https://developers.deepgram.com/trust-security/your-data) | During live transcription or when a completed recording is uploaded or retried | Audio needed to create the transcript. |
| [Groq](https://console.groq.com/docs/your-data) | Proofreading, automatic title or category suggestions, reflection, journal questions, chat and preparation of artwork | Depending on the feature, transcript or journal text, dates, source identifiers, questions and relevant conversation context. |
| [PixelLab](https://www.pixellab.ai/privacypolicy) | When automatic artwork is enabled and an entry is saved or its text changes | A scene description derived from the entry. It can reflect personal details in your writing. |

You can turn off AI proofreading in Settings. Where the editor offers automatic choices, enter a title and select a category yourself to avoid those two suggestions. Review the artwork disclosure separately. Reflection Chat uses journal sources when you allow access for that conversation. Turning access off leaves previous messages in your history.

Each provider has its own rules for retention and service improvement. Deepgram describes participation in model improvement by default unless an opt-out applies. Groq describes limited retention exceptions for inference requests. PixelLab may keep generated images for purposes including debugging and improvement. Deleting content from AuraJournal does not guarantee deletion from a provider's systems.

## Access and protection

Other users cannot browse your private entries through their accounts. The backend checks ownership before serving journals and images. We store password hashes and use revocable sessions. People who administer the service or its infrastructure may need access to stored information for support, maintenance or recovery. AI providers receive information as described above.

## Your choices and how long information lasts

- **Review or correct an entry** in your journal history. Entries stay associated with your account until you delete them or the account.
- **Discard unwanted drafts** on the device where you wrote them. Drafts can survive sign-out in the same tab. The app checks for 24 hours of inactivity when it next reads a draft.
- **Download your journals** in Settings as JSON or Markdown. The export contains dates, text and headings derived from the text. Custom titles can differ from these headings. Categories, artwork, chat history and saved reflections are outside this export. Keep the downloaded file private.
- **Delete an entry** to remove its saved text, attached image reference and journal citation links. Saved weekly summaries and chat replies may still describe it. You can delete an individual conversation. Deleting an entry alone leaves those independent summaries and conversations in place.
- **Delete your account** in Settings and confirm by typing `DELETE`. This permanently removes the account, saved journals, reflections and conversations from the active database and revokes sessions. Image files are removed after the database change succeeds. Failed file removals may take longer. Copies you downloaded or drafts in other tabs may remain on your device.

Security records and backups can outlast an account. Backup copies may remain until their rotation period ends. The project team is still confirming the applicable backup and operational log retention periods.

## Questions and changes

For a privacy question, a correction or help with deletion if you cannot sign in, contact CS252 Group 02 through the project contact who invited you to the trial. Identify the feature and the request. Keep passwords, journal text and recordings out of your message. We may need to verify account ownership before acting.

We will update the date and explain material changes when we revise this policy. See also the [Terms of Service](terms-of-service.md).
