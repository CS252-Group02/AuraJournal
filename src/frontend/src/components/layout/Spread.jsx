import { useContext } from 'react';
import { useLocation } from 'react-router-dom';
import AccountMenu from './AccountMenu.jsx';
import { pageNumber } from './bookPages.js';
import { BookContext } from './bookContext.js';

function Run({ items, children, after }) {
  const [start, end] = items || [];
  return <header className="book-run">
    {children}
    <span className="book-run-start" aria-hidden="true">{start}</span>
    <span className="book-run-end" aria-hidden="true">{end}</span>
    {after}
  </header>;
}

export default function Spread({ as: Tag = 'main', className = '', left, right, leftRun, rightRun, leftFoot, rightFoot,
  leftLabel, rightLabel, ...props }) {
  const book = useContext(BookContext), location = useLocation();
  const account = <AccountMenu className="book-account" />;
  const spread = Boolean(book?.spread);
  const page = rightRun?.[1] ?? `p. ${pageNumber(location.pathname)}`;
  return <Tag className={`spread ${className}`.trim()} {...props}>
    <section className="book-page book-left" aria-label={leftLabel}>
      <Run items={leftRun} after={spread ? null : account}>{book?.menu}</Run>
      <div className="book-scroll">{left}</div>
      {leftFoot && <footer className="book-foot">{leftFoot}</footer>}
    </section>
    <section className="book-page book-right" aria-label={rightLabel}>
      <Run items={[rightRun?.[0], page]} after={spread ? account : null} />
      <div className="book-scroll">{right}</div>
      {rightFoot && <footer className="book-foot">{rightFoot}</footer>}
    </section>
  </Tag>;
}
