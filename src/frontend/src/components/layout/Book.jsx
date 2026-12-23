import { Component, createRef } from 'react';
import { Link } from 'react-router-dom';
import { BOOK_TABS, RECAP_TAB, bookSection, bookThickness, turnDirection } from './bookPages.js';
import { createBookWheelController } from './bookWheel.js';
import { capturePages, turnPage } from './pageTurn.js';
import { playPageTurn } from '../../lib/pageTurnSound.js';
import { sectionPath } from './navigation.js';
import { BookContext } from './bookContext.js';

export default class Book extends Component {
  book = createRef();
  host = createRef();
  stop = null;
  wheel = createBookWheelController({
    getPath: () => this.props.path,
    onNavigate: destination => this.props.onNavigate?.(destination),
    confirmNavigation: () => (this.props.confirmNavigation ? this.props.confirmNavigation() : true),
  });
  handleWheel = event => {
    if (!this.props.onNavigate) return;
    this.wheel.handleWheel(event, this.book.current);
  };

  componentDidMount() {
    this.book.current?.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  getSnapshotBeforeUpdate(previous) {
    if (previous.turnKey === this.props.turnKey) return null;
    return capturePages(this.book.current, turnDirection(previous.path, this.props.path));
  }

  componentDidUpdate(previous, _state, snapshot) {
    // A committed navigation is independent of the optional, deferred 3D flip.
    if (previous.turnKey !== this.props.turnKey) playPageTurn();
    if (!snapshot) return;
    queueMicrotask(() => {
      this.stop?.();
      this.stop = this.book.current && this.host.current ? turnPage(this.book.current, this.host.current, snapshot) : null;
    });
  }

  componentWillUnmount() {
    this.book.current?.removeEventListener('wheel', this.handleWheel);
    this.stop?.();
  }

  render() {
    const { path, active, menu, action, companion, spread, children } = this.props, section = bookSection(path);
    return <div className="book" ref={this.book} style={bookThickness(section.order)}>
      <div className="book-cover" aria-hidden="true" />
      <BookContext.Provider value={{ menu, spread }}>
        <div className="book-spread">{children}</div>
      </BookContext.Provider>
      <div className="book-turn-host" ref={this.host} />
      {companion}
      {action}
      {spread && <nav className="book-tabs" aria-label="Book sections" data-tour="book-tabs">{BOOK_TABS.map(tab => {
        const current = active === (tab.name || tab.label);
        return <Link key={tab.to} to={sectionPath(tab.to, this.props.location)} aria-label={tab.name || tab.label} aria-current={current ? 'page' : undefined}
          className={`tone-${tab.tone}${current ? ' is-current' : ''}`}>{tab.label}</Link>;
      })}
        <Link to={RECAP_TAB.to} aria-label={RECAP_TAB.name || RECAP_TAB.label} className={`book-tab-recap tone-${RECAP_TAB.tone}`}>
          {RECAP_TAB.label}
        </Link>
      </nav>}
    </div>;
  }
}
