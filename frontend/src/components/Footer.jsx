import React from 'react';
import { Link } from 'react-router-dom';
import '../css_files/Footer.css';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">

        <div className="footer-column">
          <h4 className="footer-heading">REGISTRATION PLATFORM</h4>
          <p className="footer-link">
            A tryout registration &amp; payment system for a youth basketball club.
          </p>
        </div>

        <div className="footer-column">
          <h4 className="footer-heading">GET STARTED</h4>
          <ul>
            <li>
              <Link to="/register" className="footer-link">
                Register
              </Link>
            </li>
            <li>
              <Link to="/login" className="footer-link">
                Login
              </Link>
            </li>
          </ul>
        </div>

      </div>
    </footer>
  );
}
