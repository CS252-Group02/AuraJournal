import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import AppearanceToggle from '../../theme/AppearanceToggle.jsx';
import PolicyLinks from './PolicyLinks.jsx';

export default function PolicyLayout({ title, children }) {
  const heading = useRef(null);
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · AuraJournal`;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
    return () => { document.title = previous; };
  }, [title]);

  return <main className="policy-page">
    <div className="policy-inner">
      <header className="policy-header">
        <Link className="policy-brand" to="/">✦ AuraJournal</Link>
        <AppearanceToggle />
      </header>
      <PolicyLinks />
      <article aria-labelledby="policy-title">
        <h1 id="policy-title" tabIndex={-1} ref={heading}>{title}</h1>
        <p className="policy-meta">Review draft · 18 December 2026 · CS252 Group 02</p>
        <aside className="policy-draft" aria-label="Draft status">
          <strong>Draft for Capstone review — pending approval.</strong>
          <p>These notices have no approved effective date yet. Proposed retention schedules are identified below;
            they are not verified operational commitments.</p>
        </aside>
        <div className="policy-content">{children}</div>
      </article>
      <footer className="policy-footer"><Link to="/">Return to AuraJournal</Link></footer>
    </div>
  </main>;
}

export function PolicyTable({ caption, headings, rows }) {
  return <div className="policy-table-wrap" role="region" aria-label={caption} tabIndex={0}>
    <table>
      <caption>{caption}</caption>
      <thead><tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{rows.map(([first, ...cells], index) => <tr key={index}>
        <th scope="row">{first}</th>{cells.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}
