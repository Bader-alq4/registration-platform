import React from 'react';
import '../css_files/HeroSection.css';

export default function HeroSection() {
  return (
    <div className="hero-container">
      <div className="noise-overlay"></div>
      <div className="vignette"></div>

      <div className="hero-content">
        <span className="top-marker">Tryout Registration</span>

        <div className="hero-middle">
          <div className="hero-headline-block">
            <h1 className="hero-title">
              Your Next <br /> Season Starts Here.
            </h1>
            <p className="hero-subtitle">Youth Basketball Club &mdash; Tryout Registration</p>
          </div>
        </div>
      </div>
    </div>
  );
}
