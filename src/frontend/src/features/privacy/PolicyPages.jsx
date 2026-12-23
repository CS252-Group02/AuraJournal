import { Link } from 'react-router-dom';
import PolicyLayout, { PolicyTable } from './PolicyLayout.jsx';

// Adapted from PR #103, merged at 67ac710. Keep the teammate's Markdown drafts intact.
// Sources: docs/privacy/{privacy-policy,terms-of-service,cookie-notice}.md and
// docs/security/data-retention-policy.md. Reconcile these copies when policies change.
function Contact({ privacy = false }) {
  return <p>{privacy ? 'Privacy contact email' : 'Project contact email'}: <strong>pending Team Lead confirmation.</strong>{' '}
    Until a private contact address is confirmed, contact CS252 Group 02 through the person who invited you to the trial.
    Describe your request without including passwords, journal text or recordings.
    We may need to verify account ownership before helping with access or deletion.</p>;
}

export function PrivacyPolicyPage() {
  return <PolicyLayout title="Privacy Policy">
    <p>AuraJournal lets you write or dictate private journal entries and revisit them through a calendar,
      reflections, chat and illustrations. This policy explains what happens to your information when you use the student project.</p>
    <p><strong>Before you write or record,</strong> keep in mind that transcription and proofreading can send information to AI services
      before you save an entry. Preparing journal review can also send text for automatic titles and categories;
      saving can trigger artwork. Discarding a draft cannot recall a request already sent.</p>

    <h2>Information we use</h2>
    <PolicyTable caption="Information and purposes" headings={['Information', 'Why we use it']} rows={[
      ['Email, password hash and session records', 'Create your account, verify sign-in and keep your journals private.'],
      ['Journal text, selected date, title, category, identifiers and timestamps', 'Save, edit, search and display entries, show calendar activity and calculate your streak.'],
      ['Voice recordings, transcripts and edits', 'Turn speech into editable text and let you review a recording or retry transcription.'],
      ['Reflection questions and answers, chat messages, journal references, images and generation status', 'Provide AI features, show saved results and recover interrupted image jobs.'],
      ['IP address, failed sign-in details, request times and usage counters', 'Limit repeated requests, manage service capacity and investigate failures.'],
      ['Device preferences, recent entry references and draft text', <>Restore your work and remember how you use the app. See the <Link to="/cookies">Cookie Notice</Link>.</>],
    ]} />
    <p>Journal text may reveal sensitive things about you or others. Include only details you are comfortable having processed for the features you use.</p>

    <h2>Voice and AI services</h2>
    <p>Your browser asks for microphone permission. You can type instead. Depending on the recording mode,
      your voice may be sent during recording or after you press <strong>Stop</strong>.</p>
    <p><strong>Current application behavior:</strong> your browser can keep the recording for playback or retry during review,
      including after successful transcription. Resetting the recorder or leaving the recording flow releases the app’s local playback copy.
      Backend handlers process audio in memory. Saved journals contain text.</p>
    <PolicyTable caption="AI services and information sent" headings={['Service', 'When it receives information', 'What it receives']} rows={[
      [<a href="https://developers.deepgram.com/trust-security/your-data">Deepgram</a>, 'During live transcription or when a completed recording is uploaded or retried', 'Audio needed to create the transcript.'],
      [<a href="https://console.groq.com/docs/your-data">Groq</a>, 'Proofreading, preparing automatic title or category suggestions (including automatic recorded review), reflection, journal questions, chat and preparation of artwork', 'Depending on the feature, transcript or journal text, dates, source identifiers, questions and relevant conversation context.'],
      [<a href="https://www.pixellab.ai/privacypolicy">PixelLab</a>, 'When you choose Generate pixel art on a saved journal', 'A scene description derived from the entry. It can reflect personal details in your writing.'],
    ]} />
    <p>You can turn off AI proofreading in Settings. For typed entries, enter a title and select a category before choosing <strong>Review journal</strong>
      to avoid those two suggestions. Recorded entries can prepare suggestions automatically when a valid transcript enters review,
      before you edit the fields or save the entry. You can review and change suggested metadata before saving.
      Turning off proofreading does not turn off other AI features. Generate pixel art sends journal text for processing.
      Opening the yearbook naming screen can send a few dated excerpts to Groq to suggest a title.
      Personal photos are kept with your journal and are not sent to the artwork service.</p>
    <p>Reflection Chat sends relevant messages and selected journal excerpts to Groq. Sending the first message starts a conversation
      with journal access acknowledged. Existing conversations without access offer <strong>Continue with journals</strong>.
      The current interface has no control to turn that access off. You can delete an individual conversation.</p>
    <p><strong>AI provider data retention settings: pending AI Team confirmation.</strong> Each provider has its own retention and
      service improvement rules. The team must verify the settings that apply to the project’s accounts for Deepgram, Groq and PixelLab.
      No provider retention duration, training opt-out or zero-retention setting is confirmed here.
      Deleting content from AuraJournal does not guarantee deletion from a provider’s systems.</p>

    <h2>Access and protection</h2>
    <p>Other users cannot browse your private entries through their accounts. The backend checks ownership before serving journals and images.
      We store password hashes and use revocable sessions. People who administer the service or its infrastructure may need access
      to stored information for support, maintenance or recovery. AI providers receive information as described above.</p>

    <h2>Your choices and how long information lasts</h2>
    <ul>
      <li><strong>Review or correct an entry</strong> in your journal history. Entries stay associated with your account until you delete them or the account.</li>
      <li><strong>Discard unwanted drafts</strong> on the device where you wrote them. Drafts can survive sign-out in the same tab.
        The app checks for 24 hours of inactivity when it next reads a draft; this is not a scheduled deletion at 24 hours.</li>
      <li><strong>Download your journals</strong> in Settings as JSON or Markdown. The export contains dates, text and headings derived from the text.
        Custom titles can differ from these headings. Categories, artwork, chat history and saved reflections are outside this export. Keep the downloaded file private.</li>
      <li><strong>Delete an entry</strong> to remove its saved text, attached image reference and journal citation links.
        Saved weekly summaries and chat replies may still describe it. Deleting an entry alone leaves those independent summaries and conversations in place.</li>
      <li><strong>Delete your account</strong> in Settings and confirm by typing <code>DELETE</code>. This permanently removes the account, saved journals,
        reflections and conversations from the active database and revokes sessions. Image files are removed after the database change succeeds.
        Failed file removals may take longer. Copies you downloaded or drafts in other tabs may remain on your device.</li>
    </ul>
    <p>Security records and backups can outlast an account. Backup copies may remain until their rotation period ends.
      Deletion from the active database does not establish deletion from backups or providers.</p>

    <h2 id="data-retention">Proposed Data Retention Policy</h2>
    <p><strong>Proposed for Capstone review; pending approval and operational verification.</strong> The following schedule describes
      intended data handling. It does not claim these periods or cleanup jobs are already enforced.</p>
    <PolicyTable caption="Proposed retention and cleanup schedule" headings={['Data or process', 'Proposed rule', 'Current status']} rows={[
      ['Database and media backups', 'Daily backups; retain recovery copies for 30 days.', 'Schedule, protection, rotation and restore evidence require Data and DevOps confirmation.'],
      ['Operational logs', 'Retain for 14 days. Exclude journal bodies, transcripts, credentials, cookies and provider payloads.', 'Deployment log collection and rotation require DevOps verification.'],
      ['Orphan images', 'Run cleanup hourly and after restarts; retry failed file removals.', 'Cleanup tooling exists; the hourly deployment schedule is unverified.'],
      ['Audio after successful transcription', 'Release the browser recording on success, according to the proposed Capstone requirement. Keep failed attempts only during active retry and release on cancellation, reset or exit.', 'Pending a Frontend and Team Lead decision. Current review retains audio for playback after success and can retain it after cancelling an upload.'],
    ]} />
    <p>The team must also confirm a trial end date and export window, and verify how deletion requests are reapplied after a backup restore.
      Expiry eligibility and physical removal can happen at different times.</p>

    <h2>Questions and changes</h2>
    <Contact privacy />
    <p>We will update the date and explain material changes when we revise this policy. Approval and an effective date are still pending.
      See also the <Link to="/terms">Terms of Service</Link>.</p>
  </PolicyLayout>;
}

export function TermsOfServicePage() {
  return <PolicyLayout title="Terms of Service">
    <p>These draft terms cover the AuraJournal student project and its trial. They are pending approval before taking effect.
      The <Link to="/privacy">Privacy Policy</Link> explains how the project processes your information.
      The <Link to="/cookies">Cookie Notice</Link> explains what your browser remembers.</p>
    <h2>Your account</h2>
    <p>Use an email address you control. Choose a unique password, keep it private and sign out on shared devices.
      Drafts may remain in an open tab after sign-out. Discard sensitive drafts and remove downloaded copies from shared devices.
      If you think someone else has used your account, contact the project team promptly.</p>
    <h2>Your writing and recordings</h2>
    <p>You keep your rights in the material you create. Under these proposed terms, you give the project team permission to process,
      store, display and transmit your material as needed to provide and maintain the features you use,
      including processing by the providers described in the Privacy Policy. Backup and deletion limits are explained there.</p>
    <p>Only submit material you have permission to use. Check who can be heard before recording and get permission from others whose speech you capture.
      Avoid including private details about other people without their permission.</p>
    <h2>Acceptable use</h2>
    <p>Use AuraJournal for personal journaling and reflection. Respect other participants and the availability of the service.</p>
    <ul>
      <li>Use only your own account and information you are entitled to access.</li>
      <li>Do not impersonate others, collect their private entries, bypass access controls or evade service limits.</li>
      <li>Do not upload malicious files, interfere with the service or use it for unlawful activity.</li>
    </ul>
    <p>The team may restrict access to address misuse, protect participants or respond to a service incident.
      You may contact the team to ask about a restriction.</p>
    <h2>Review AI results</h2>
    <p>Transcripts, suggested edits, automatic titles, categories, reflections and illustrations can omit details or introduce mistakes.
      Review text before saving it. You decide which suggestions to keep and can edit saved entries.
      An AI response may persist in a saved conversation or weekly reflection after you edit or delete its source.</p>
    <p>AuraJournal supports personal reflection. It cannot diagnose a condition, provide treatment or monitor your journal for emergencies.
      If you need urgent help, contact local emergency services or someone you trust directly.</p>
    <h2>Availability and closing your account</h2>
    <p>Features may change, be temporarily unavailable or reach provider usage limits during the trial.
      Keep a separate copy of writing you want to retain. The journal download in Settings covers text and dates with generated headings.
      Save any other information you want to keep separately.</p>
    <p>You can stop using the service at any time. To remove the account, use <strong>Delete account</strong> in Settings
      and type <code>DELETE</code> when prompted. This action cannot be undone. Signing out alone keeps your account and saved work.</p>
    <h2>Changes and contact</h2>
    <p>The team will date revisions and explain material changes before they apply. These terms have no approved effective date yet.</p>
    <Contact />
  </PolicyLayout>;
}

export function CookieNoticePage() {
  return <PolicyLayout title="Cookie Notice">
    <p>AuraJournal uses a sign-in cookie to recognize your account. Your browser also remembers settings and can hold private draft text.
      <strong> Signing out ends your current session but can leave drafts in the same tab.</strong></p>
    <h2>Sign-in cookie</h2>
    <PolicyTable caption="Session cookie" headings={['Name', 'Purpose', 'Duration']} rows={[
      [<code>aurajournal_session</code>, 'Sends a random session token with requests to the app’s API so it can identify your signed-in account.',
        'Up to seven days from issue. Signing out revokes the current session. Account deletion revokes all sessions.'],
    ]} />
    <p>The browser sends the cookie on the API path <code>/api</code>. The app uses <code>HttpOnly</code> to prevent page scripts
      from reading it and <code>SameSite=Lax</code> to limit cross-site use. Production requires the <code>Secure</code> flag for HTTPS.
      The server stores a hash of the token. The cookie contains neither journal text nor your password.</p>
    <h2>Other information kept by your browser</h2>
    <PolicyTable caption="Browser storage and lifetimes" headings={['Browser storage', 'Information and purpose', 'When it goes away']} rows={[
      ['Tab storage (sessionStorage)', 'Account-specific drafts can include journal text, transcribed text, title, category, dates, an earlier version of an edited entry, review stage and save status. This helps recover unfinished work.',
        'Saving or discarding normally clears the draft. The app removes expired drafts when read after 24 hours without edits. Closing the tab normally ends tab storage, though browser session restoration can affect this.'],
      ['Tab storage', 'A one-time flag shows confirmation after account deletion.', 'The app removes the flag when it reads the notice.'],
      ['Device storage (localStorage)', 'Theme, palettes, motion, starting method, microphone selection, proofreading and display preferences. People using the same browser profile may share these settings.', 'Until changed or cleared in this browser.'],
      ['Device storage', 'The most recently opened entry ID and time, associated with your account, help you return to your journal.', 'Replaced on another visit or cleared by the app or browser.'],
      ['Tab storage', 'Sign-in continuity stores a temporary destination/context and an account identifier to return you to the same account’s interrupted work. It does not copy journal bodies.', 'The destination is read and cleared on sign-in, with stale or invalid continuation rejected. The account marker remains until intentional sign-out or tab storage is cleared.'],
    ]} />
    <p>The current app uses no advertising cookies or third-party analytics trackers. Requests for transcription, text processing and artwork
      are described in the <Link to="/privacy">Privacy Policy</Link>.</p>
    <h2>Your controls</h2>
    <ul>
      <li><strong>On a shared device,</strong> save or discard drafts before signing out. Close other AuraJournal tabs and remove downloaded exports if necessary.</li>
      <li><strong>To remove browser data,</strong> use your browser’s site settings for AuraJournal. Clearing cookies can sign you out.
        Clearing site storage can permanently remove unsaved drafts and reset preferences. Your saved online journals remain in your account.</li>
      <li><strong>To block cookies,</strong> change your browser settings. Account features require the session cookie.
        Blocking browser storage can prevent draft recovery or preference saving.</li>
      <li><strong>To change microphone permission,</strong> use the site’s microphone setting in your browser. This permission is managed separately from cookies.</li>
    </ul>
    <Contact />
    <p>See also the <Link to="/terms">Terms of Service</Link>.</p>
  </PolicyLayout>;
}
