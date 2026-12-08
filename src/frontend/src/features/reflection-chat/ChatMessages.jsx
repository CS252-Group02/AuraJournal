import { useLayoutEffect, useRef, useState } from 'react';
import NavigationIcon from '../../components/layout/NavigationIcon.jsx';

const replyLabels = {
  urgent_support: 'Urgent support', professional_support: 'Professional support',
  mood_boundary: 'Mood boundary', out_of_scope: 'Outside reflection',
};

export default function ChatMessages({ state, onOlder, renderSupport, renderSources }) {
  const scroller = useRef(null), nearBottom = useRef(true), previous = useRef(null);
  const [showJump, setShowJump] = useState(false);
  const turns = state.detail.turns;
  function updatePosition(element) {
    nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
    setShowJump(!nearBottom.current);
  }
  useLayoutEffect(() => {
    const element = scroller.current;
    if (previous.current && state.loadingOlder) return;
    if (previous.current) {
      const { height, top } = previous.current;
      element.scrollTop = top + element.scrollHeight - height;
      previous.current = null;
    } else if (nearBottom.current) element.scrollTop = element.scrollHeight;
    updatePosition(element);
  }, [turns, state.pending, state.loadingOlder]);
  useLayoutEffect(() => {
    const element = scroller.current;
    const observer = new ResizeObserver(() => {
      if (nearBottom.current) element.scrollTop = element.scrollHeight;
      updatePosition(element);
    });
    observer.observe(element);
    observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);
  function older() {
    const element = scroller.current;
    previous.current = { height: element.scrollHeight, top: element.scrollTop };
    onOlder();
  }
  function jumpToLatest() {
    const element = scroller.current;
    element.focus({ preventScroll: true });
    element.scrollTop = element.scrollHeight;
    updatePosition(element);
  }
  return <div className="chat-transcript">
    <div ref={scroller} className="chat-messages" role="region" aria-label="Messages" tabIndex={0}
      onScroll={event => updatePosition(event.currentTarget)}>
      <div className="chat-message-stack">
        {state.detail.next_before_revision && <button className="aj-btn aj-btn-quiet chat-older" disabled={state.loadingOlder} onClick={older}>{state.loadingOlder ? 'Loading messages…' : 'Load older messages'}</button>}
        {turns.map(turn => <article className="chat-turn" key={turn.turn_id}>
          <div className="chat-message chat-message-user"><strong className="visually-hidden">You</strong><p>{turn.message}</p></div>
          <div className="chat-message chat-message-reply">
            <span className="chat-avatar"><NavigationIcon name="reflection" /></span>
            <div className="chat-reply-body"><strong>{replyLabels[turn.outcome] ?? 'AuraJournal'}</strong><p>{turn.reply}</p>{renderSupport?.(turn)}{renderSources?.(turn)}</div>
          </div>
        </article>)}
        {state.sending && <div className="chat-turn">
          <div className="chat-message chat-message-user"><strong className="visually-hidden">You</strong><p>{state.pending.message}</p></div>
          <div className="chat-message chat-message-reply chat-pending">
            <span className="chat-avatar"><NavigationIcon name="reflection" /></span>
            <p role="status">Preparing your reflection…</p>
          </div>
        </div>}
      </div>
    </div>
    {showJump && <button type="button" className="aj-btn aj-btn-outline chat-jump" onClick={jumpToLatest}>Jump to latest <span aria-hidden="true">↓</span></button>}
  </div>;
}
