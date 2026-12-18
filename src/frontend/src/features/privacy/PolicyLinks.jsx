import { NavLink } from 'react-router-dom';

export default function PolicyLinks() {
  return <nav className="policy-links" aria-label="Policies">
    <NavLink to="/privacy">Privacy Policy</NavLink>
    <NavLink to="/terms">Terms of Service</NavLink>
    <NavLink to="/cookies">Cookie Notice</NavLink>
  </nav>;
}
