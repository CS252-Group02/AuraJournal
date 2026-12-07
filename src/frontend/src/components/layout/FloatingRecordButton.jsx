import NewJournalButton from '../../features/journal/NewJournalButton.jsx';
import NavigationIcon from './NavigationIcon.jsx';

export default function FloatingRecordButton() {
  return <NewJournalButton className="floating-record" title="New Journal">
    <NavigationIcon name="new" />
  </NewJournalButton>;
}
