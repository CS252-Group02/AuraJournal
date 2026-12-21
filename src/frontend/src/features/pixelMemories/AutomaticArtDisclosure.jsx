import { Link } from 'react-router-dom';

export default function AutomaticArtDisclosure({ id }) {
  return <p id={id} className="automatic-art-disclosure">
    AI artwork · <Link to="/privacy">Privacy</Link>
  </p>;
}
