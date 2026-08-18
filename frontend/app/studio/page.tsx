'use client';

import React from 'react';
import Link from 'next/link';

export default function StudioPage() {
  return (
    <div className="container-responsive" style={{ padding: '28px 16px 40px' }}>
      {/* Welcome Banner */}
      <div className="card" style={{
        padding: '28px 22px',
        marginBottom: '28px'
      }}>
        <div style={{ maxWidth: '650px' }}>
          <div style={{
            display: 'inline-block',
            padding: '4px 10px',
            borderRadius: '6px',
            backgroundColor: '#f0fdf4',
            color: '#16a34a',
            fontSize: '0.75rem',
            fontWeight: 700,
            marginBottom: '12px'
          }}>
            WORKSPACE DASHBOARD
          </div>
          <h1 style={{ fontSize: 'clamp(1.6rem, 4vw, 2rem)', color: '#0f172a', marginBottom: '10px', fontWeight: 800, letterSpacing: '-0.3px' }}>
            QuizPulse Studio
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.95rem', lineHeight: 1.6, marginBottom: '20px' }}>
            Design interactive multi-question quizzes, configure per-question countdown timers, and run synchronized live trivia rooms with instant leaderboards.
          </p>

          <Link href="/host" className="btn btn-primary btn-lg" style={{ display: 'inline-flex' }}>
            Open Quiz Builder & Presenter &rarr;
          </Link>
        </div>
      </div>

      {/* Quick Launch Cards */}
      <h2 style={{ fontSize: '1.15rem', color: '#0f172a', marginBottom: '14px', fontWeight: 700 }}>
        Studio Tools
      </h2>

      <div className="grid-2-col" style={{ marginBottom: '32px' }}>
        <Link href="/host" style={{ textDecoration: 'none' }}>
          <div className="card" style={{
            padding: '22px 18px',
            height: '100%',
            transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
            border: '1px solid #e2e8f0'
          }}>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '0.9rem',
              marginBottom: '14px'
            }}>
              P
            </div>
            <h3 style={{ fontSize: '1.1rem', color: '#0f172a', marginBottom: '6px', fontWeight: 700 }}>Presenter & Builder</h3>
            <p style={{ color: '#64748b', fontSize: '0.85rem', lineHeight: 1.5 }}>
              Build questions, set countdown limits, and project live response charts.
            </p>
          </div>
        </Link>

        <Link href="/play" style={{ textDecoration: 'none' }}>
          <div className="card" style={{
            padding: '22px 18px',
            height: '100%',
            transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
            border: '1px solid #e2e8f0'
          }}>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              backgroundColor: '#f0fdf4',
              color: '#16a34a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '0.9rem',
              marginBottom: '14px'
            }}>
              J
            </div>
            <h3 style={{ fontSize: '1.1rem', color: '#0f172a', marginBottom: '6px', fontWeight: 700 }}>Participant Screen</h3>
            <p style={{ color: '#64748b', fontSize: '0.85rem', lineHeight: 1.5 }}>
              Enter room PIN and nickname to submit answers and view live score standings.
            </p>
          </div>
        </Link>
      </div>
    </div>
  );
}
