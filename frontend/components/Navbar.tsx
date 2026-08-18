'use client';

import React, { useState } from 'react';
import Link from 'next/link';

export const Navbar = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <nav style={{
      backgroundColor: '#ffffff',
      borderBottom: '1px solid #e2e8f0',
      padding: '12px 20px',
      position: 'sticky',
      top: 0,
      zIndex: 50
    }}>
      <div style={{
        maxWidth: '1150px',
        margin: '0 auto',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        {/* Wordmark Brand Logo */}
        <Link href="/" style={{
          display: 'flex',
          alignItems: 'center',
          textDecoration: 'none'
        }}>
          <span style={{
            fontSize: '1.4rem',
            fontWeight: 800,
            letterSpacing: '-0.5px',
            color: '#0f172a'
          }}>
            Quiz<span style={{ color: '#16a34a' }}>Pulse</span>
          </span>
        </Link>

        {/* Desktop Nav Links */}
        <div style={{
          display: 'none',
          alignItems: 'center',
          gap: '24px'
        }} className="desktop-nav">
          <Link href="/" style={{ textDecoration: 'none', color: '#475569', fontWeight: 600, fontSize: '0.9rem' }}>
            Home
          </Link>
          <Link href="/host" style={{ textDecoration: 'none', color: '#475569', fontWeight: 600, fontSize: '0.9rem' }}>
            Presenter
          </Link>
          <Link href="/studio" style={{ textDecoration: 'none', color: '#475569', fontWeight: 600, fontSize: '0.9rem' }}>
            Studio
          </Link>

          <div style={{ display: 'flex', gap: '8px', marginLeft: '8px' }}>
            <Link href="/play" className="btn btn-outline" style={{ padding: '7px 14px', fontSize: '0.85rem', fontWeight: 700 }}>
              Join Quiz
            </Link>
            <Link href="/host" className="btn btn-primary" style={{ padding: '7px 14px', fontSize: '0.85rem', fontWeight: 700 }}>
              Host Quiz
            </Link>
          </div>
        </div>

        {/* Mobile Hamburger Button */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="mobile-nav-toggle"
          aria-label="Toggle navigation menu"
          style={{
            background: 'none',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            padding: '6px 10px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            {mobileMenuOpen ? (
              <>
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </>
            ) : (
              <>
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </>
            )}
          </svg>
        </button>
      </div>

      {/* Mobile Dropdown Drawer */}
      {mobileMenuOpen && (
        <div style={{
          backgroundColor: '#ffffff',
          borderTop: '1px solid #e2e8f0',
          padding: '16px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          marginTop: '12px'
        }}>
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            style={{ textDecoration: 'none', color: '#0f172a', fontWeight: 600, padding: '6px 0' }}
          >
            Home
          </Link>
          <Link
            href="/host"
            onClick={() => setMobileMenuOpen(false)}
            style={{ textDecoration: 'none', color: '#0f172a', fontWeight: 600, padding: '6px 0' }}
          >
            Presenter Screen
          </Link>
          <Link
            href="/studio"
            onClick={() => setMobileMenuOpen(false)}
            style={{ textDecoration: 'none', color: '#0f172a', fontWeight: 600, padding: '6px 0' }}
          >
            Quiz Studio
          </Link>
          <div style={{ display: 'flex', gap: '8px', paddingTop: '8px', borderTop: '1px solid #f1f5f9' }}>
            <Link
              href="/play"
              onClick={() => setMobileMenuOpen(false)}
              className="btn btn-outline"
              style={{ flex: 1, textAlign: 'center', padding: '10px' }}
            >
              Join Quiz
            </Link>
            <Link
              href="/host"
              onClick={() => setMobileMenuOpen(false)}
              className="btn btn-primary"
              style={{ flex: 1, textAlign: 'center', padding: '10px' }}
            >
              Host Quiz
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
};
