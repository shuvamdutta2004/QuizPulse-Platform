import React from 'react';
import Link from 'next/link';

export const Footer = () => {
  return (
    <footer style={{
      borderTop: '1px solid #e2e8f0',
      backgroundColor: '#ffffff',
      padding: '20px 20px',
      marginTop: 'auto'
    }}>
      <div style={{
        maxWidth: '1150px',
        margin: '0 auto',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
            Quiz<span style={{ color: '#16a34a' }}>Pulse</span>
          </span>
          <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>|</span>
          <span style={{ color: '#64748b', fontSize: '0.85rem' }}>Real-time Quiz Engine</span>
        </div>

        <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap' }}>
          <Link href="/" style={{ textDecoration: 'none', color: '#475569', fontSize: '0.85rem', fontWeight: 500 }}>Home</Link>
          <Link href="/host" style={{ textDecoration: 'none', color: '#475569', fontSize: '0.85rem', fontWeight: 500 }}>Presenter</Link>
          <Link href="/studio" style={{ textDecoration: 'none', color: '#475569', fontSize: '0.85rem', fontWeight: 500 }}>Studio</Link>
          <Link href="/play" style={{ textDecoration: 'none', color: '#475569', fontSize: '0.85rem', fontWeight: 500 }}>Join Room</Link>
        </div>

        <div style={{ color: '#94a3b8', fontSize: '0.8rem' }}>
          &copy; {new Date().getFullYear()} QuizPulse. All rights reserved.
        </div>
      </div>
    </footer>
  );
};
