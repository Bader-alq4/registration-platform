// src/components/NavBar.jsx
import React, { useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import AuthContext from '../context/AuthContext';
import '../css_files/NavBar.css';

export default function NavBar() {
  const { user, logout } = useContext(AuthContext);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const closeMobileMenu = () => setMobileMenuOpen(false);

  const navLinks = user
    ? [
        { label: 'Dashboard', to: '/dashboard' },
        ...(user.is_admin ? [{ label: 'Admin', to: '/admin' }] : []),
      ]
    : [
        { label: 'Register', to: '/register' },
        { label: 'Login', to: '/login' },
      ];

  return (
    <nav className="nav-bar">
      <div className="nav-container">
        <div className="logo">
          <Link to="/">Registration Platform</Link>
        </div>

        <ul className="nav-links">
          {navLinks.map((link) => (
            <li key={link.to} className="nav-item">
              <Link className="nav-link" to={link.to}>
                {link.label}
              </Link>
            </li>
          ))}
          {user && (
            <li className="nav-item">
              <button onClick={logout} className="nav-link button-link">
                Logout
              </button>
            </li>
          )}
        </ul>

        {!mobileMenuOpen && (
          <button
            className="hamburger"
            aria-label="Open menu"
            onClick={() => setMobileMenuOpen(true)}
          >
            <span />
            <span />
            <span />
          </button>
        )}

        {mobileMenuOpen && (
          <div className="mobile-fullscreen-menu">
            <div className="mobile-menu-header">
              <div className="logo">
                <Link to="/" onClick={closeMobileMenu}>Registration Platform</Link>
              </div>
              <button
                className="hamburger open"
                aria-label="Close menu"
                onClick={closeMobileMenu}
              >
                <span />
                <span />
                <span />
              </button>
            </div>
            <div className="mobile-menu-content">
              <ul className="mobile-nav-list">
                {navLinks.map((link) => (
                  <li key={link.to} className="mobile-nav-item">
                    <Link
                      className="mobile-nav-button"
                      to={link.to}
                      onClick={closeMobileMenu}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
                {user && (
                  <li className="mobile-nav-item">
                    <button
                      className="mobile-nav-button"
                      onClick={() => {
                        logout();
                        closeMobileMenu();
                      }}
                    >
                      Logout
                    </button>
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
