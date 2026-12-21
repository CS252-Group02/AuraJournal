import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import { getAuthEpoch, subscribeAuthChanges } from '../lib/api.js';
import { toDateKey } from '../lib/localDate.js';
import { DELETE_WORD, downloadFile, exportMarkdown, forgetAccountOnDevice } from '../features/settings/accountData.js';
import { deleteAccount, fetchExport } from '../features/settings/accountApi.js';
import Spread from '../components/layout/Spread.jsx';
import SlidingPill from '../components/ui/SlidingPill.jsx';
import AppearanceToggle from '../theme/AppearanceToggle.jsx';
import ThemePicker from '../theme/ThemePicker.jsx';
import { clearLastOpened, getLastOpened } from '../features/journal/recentlyOpened.js';
import { usePreferences } from '../features/settings/usePreferences.js';
import PolicyLinks from '../features/privacy/PolicyLinks.jsx';

export function microphoneOptions(devices, saved) {
  const inputs = devices.filter(device => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default');
  const options = inputs.map((device, index) => ({ id: device.deviceId, label: device.label || `Microphone ${index + 1}` }));
  if (saved && !options.some(option => option.id === saved)) options.push({ id: saved, label: 'Saved microphone (not connected)' });
  return options;
}

function useMicrophones(saved) {
  const [devices, setDevices] = useState([]);
  useEffect(() => {
    const media = globalThis.navigator?.mediaDevices;
    if (!media?.enumerateDevices) return undefined;
    let active = true;
    const load = () => media.enumerateDevices().then(list => { if (active) setDevices(list); }).catch(() => {});
    load();
    media.addEventListener?.('devicechange', load);
    return () => { active = false; media.removeEventListener?.('devicechange', load); };
  }, []);
  return microphoneOptions(devices, saved);
}

function Choice({ label, value, options, onChange }) {
  return <div className="appearance-toggle has-pill" role="group" aria-label={label}>
    <SlidingPill active={value} />
    {options.map(([key, text]) => <button key={key} type="button" aria-pressed={value === key}
      onClick={() => onChange(key)}>{text}</button>)}
  </div>;
}

function Switch({ id, checked, onChange }) {
  return <button type="button" role="switch" className="settings-switch" aria-labelledby={id} aria-checked={checked}
    onClick={() => onChange(!checked)}><span aria-hidden="true" /></button>;
}

function Row({ title, titleId, htmlFor, children }) {
  return <div className="settings-row">
    <div className="settings-row-text">
      {htmlFor ? <label htmlFor={htmlFor}>{title}</label> : <span id={titleId}>{title}</span>}
    </div>
    {children}
  </div>;
}

function Section({ id, title, children }) {
  return <section className="settings-section" aria-labelledby={id}>
    <h2 id={id} className="aj-kicker">{title}</h2>
    <div className="settings-card">{children}</div>
  </section>;
}

const AI_SERVICES = [
  ['Groq', 'Journal text and relevant messages from the current chat', 'When you review a draft, request a reflection, discuss your journals, proofread a transcript, or create artwork.'],
  ['Deepgram', 'Your voice', 'During live transcription or when a completed recording is uploaded. Audio stays in this tab for replay until you discard the take or leave the recording flow; only journal text is saved.'],
  ['PixelLab', 'A short scene description', 'When automatic artwork is on and you save or change a journal.'],
];

function AiPrivacy() {
  return <section id="ai-privacy" className="settings-section" aria-labelledby="settings-ai">
    <h2 id="settings-ai" className="aj-kicker">How AI uses your journals</h2>
    <div className="settings-card settings-ai">
      <div className="settings-table-wrap"><table>
        <thead><tr><th scope="col">Service</th><th scope="col">What’s sent</th><th scope="col">When</th></tr></thead>
        <tbody>{AI_SERVICES.map(([service, what, when]) => <tr key={service}><th scope="row">{service}</th><td>{what}</td><td>{when}</td></tr>)}</tbody>
      </table></div>
    </div>
  </section>;
}

function useJournalExport() {
  const [state, setState] = useState({ busy: '', error: '' });
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  async function download(format) {
    if (request.current) return;
    const controller = new AbortController(), epoch = getAuthEpoch();
    const unsubscribe = subscribeAuthChanges(() => controller.abort());
    request.current = controller;
    setState({ busy: format, error: '' });
    try {
      const journals = await fetchExport(controller.signal);
      if (controller.signal.aborted || getAuthEpoch() !== epoch) return;
      if (format === 'md') downloadFile('aurajournal-journals.md', exportMarkdown(journals, toDateKey(new Date())), 'text/markdown');
      else downloadFile('aurajournal-export.json', JSON.stringify(journals, null, 2) + '\n', 'application/json');
      setState({ busy: '', error: '' });
    } catch {
      if (!controller.signal.aborted) setState({ busy: '', error: 'Couldn’t download your journals. Try again.' });
    } finally {
      unsubscribe();
      if (request.current === controller) { request.current = null; setState(current => ({ ...current, busy: '' })); }
    }
  }
  return [state, download];
}

function DeleteAccount({ user }) {
  const dialog = useRef(null), opener = useRef(null);
  const [typed, setTyped] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const confirmed = typed.trim() === DELETE_WORD;
  function open() { setTyped(''); setError(''); dialog.current?.showModal(); }
  function close() { if (busy) return; dialog.current?.close(); opener.current?.focus(); }
  async function submit(event) {
    event.preventDefault();
    if (!confirmed || busy) return;
    setBusy(true); setError('');
    try {
      await deleteAccount();
      forgetAccountOnDevice(user.id);
      dialog.current?.close();
      window.dispatchEvent(new Event('aurajournal:unauthorized'));
    } catch (failure) {
      setBusy(false);
      setError(failure.status === 401 ? 'Your session expired, so nothing was deleted. Log in again and retry.'
        : failure.status ? 'Couldn’t delete your account. Nothing was removed. Try again.'
          : 'Couldn’t reach AuraJournal, so the deletion wasn’t confirmed. Check your connection and try again.');
    }
  }
  return <>
    <button ref={opener} type="button" className="aj-btn aj-btn-danger settings-delete" onClick={open}>Delete account…</button>
    <dialog ref={dialog} className="aj-dialog settings-delete-dialog" aria-labelledby="delete-account-title" aria-describedby="delete-account-description"
      onCancel={event => { event.preventDefault(); close(); }}>
      <form onSubmit={submit} noValidate>
        <h2 id="delete-account-title">Delete your account?</h2>
        <p id="delete-account-description">This permanently removes your account, journals, reflections, chats and artwork. You can’t undo it. Download your journals first if you want a copy.</p>
        <label htmlFor="delete-account-confirm">Type {DELETE_WORD} to confirm</label>
        <input id="delete-account-confirm" className="settings-delete-input" value={typed} autoComplete="off" autoCapitalize="characters"
          spellCheck="false" disabled={busy} onChange={event => setTyped(event.target.value)} aria-invalid={Boolean(error)}
          aria-describedby={error ? 'delete-account-error' : undefined} />
        {error && <p id="delete-account-error" className="aj-error" role="alert">{error}</p>}
        <div className="aj-dialog-actions">
          <button type="button" className="aj-btn aj-btn-quiet" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="aj-btn aj-btn-danger-solid" disabled={!confirmed || busy}>{busy ? 'Deleting…' : 'Delete forever'}</button>
        </div>
      </form>
    </dialog>
  </>;
}

function SettingsContent({ user }) {
  const [preferences, update] = usePreferences();
  const microphones = useMicrophones(preferences.microphone);
  const [remembered, setRemembered] = useState(() => Boolean(getLastOpened(user.id)));
  const [exporting, download] = useJournalExport();
  const { hash } = useLocation();
  useEffect(() => { if (hash === '#ai-privacy') document.getElementById('ai-privacy')?.scrollIntoView(); }, [hash]);

  function forget() {
    clearLastOpened(user.id);
    setRemembered(false);
  }

  return (
    <Spread className="settings-page" leftRun={['Settings', 'Look and feel · Journaling']} rightRun={['Your data and privacy']}
      left={<>
        <h1 className="bk-h settings-title">Settings</h1>
        <Section id="settings-look" title="Look and feel">
          <Row title="Appearance" titleId="settings-appearance"><AppearanceToggle /></Row>
          <Row title="Light theme" titleId="settings-light-theme">
            <ThemePicker mode="light" labelledBy="settings-light-theme" />
          </Row>
          <Row title="Dark theme" titleId="settings-dark-theme">
            <ThemePicker mode="dark" labelledBy="settings-dark-theme" />
          </Row>
          <Row title="Animations" titleId="settings-motion">
            <Choice label="Animations" value={preferences.motion} onChange={motion => update({ motion })}
              options={[['system', 'System'], ['reduced', 'Reduced']]} />
          </Row>
        </Section>

        <Section id="settings-journaling" title="Journaling">
          <Row title="Start journaling with" titleId="settings-start">
            <Choice label="Start journaling with" value={preferences.startWith} onChange={startWith => update({ startWith })}
              options={[['voice', 'Voice'], ['writing', 'Writing']]} />
          </Row>
          <Row title="Microphone" htmlFor="settings-microphone">
            <select id="settings-microphone" className="settings-select" value={preferences.microphone}
              onChange={event => update({ microphone: event.target.value })}>
              <option value="">Default microphone</option>
              {microphones.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </Row>
          <Row title="AI proofreading" titleId="settings-proofread">
            <Switch id="settings-proofread" checked={preferences.proofread} onChange={proofread => update({ proofread })} />
          </Row>
        </Section>

        <Section id="settings-home" title="Home page">
          <Row title="Quote of the day" titleId="settings-quote">
            <Switch id="settings-quote" checked={preferences.showQuote} onChange={showQuote => update({ showQuote })} />
          </Row>
          <Row title="Show streak" titleId="settings-streak">
            <Switch id="settings-streak" checked={preferences.showStreak} onChange={showStreak => update({ showStreak })} />
          </Row>
        </Section>
      </>}
      right={<>
        <Section id="settings-device" title="This device">
          <Row title="Last opened journal" titleId="settings-recent">
            <div className="settings-action">
              <span role="status">{remembered ? 'Remembered' : 'Nothing saved'}</span>
              <button type="button" className="aj-btn aj-btn-outline" disabled={!remembered} onClick={forget}>Forget</button>
            </div>
          </Row>
        </Section>

        <Section id="settings-data" title="Your data">
          <Row title="Download my journals" titleId="settings-export">
            <div className="settings-action">
              <button type="button" className="aj-btn aj-btn-outline" disabled={Boolean(exporting.busy)} onClick={() => download('md')}>
                {exporting.busy === 'md' ? 'Preparing…' : 'Readable (.md)'}</button>
              <button type="button" className="aj-btn aj-btn-outline" disabled={Boolean(exporting.busy)} onClick={() => download('json')}>
                {exporting.busy === 'json' ? 'Preparing…' : 'Data (.json)'}</button>
            </div>
            {exporting.error && <p className="aj-error settings-row-error" role="alert">{exporting.error}</p>}
          </Row>
          <Row title="Delete account and all journals" titleId="settings-delete"><DeleteAccount user={user} /></Row>
        </Section>

        <AiPrivacy />
        <PolicyLinks />
      </>} />
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
  return <SettingsContent key={user.id} user={user} />;
}
