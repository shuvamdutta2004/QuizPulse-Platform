'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function HomePage() {
  const [pin, setPin] = useState('');
  const router = useRouter();

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pin.trim();
    if (!cleanPin) {
      alert('Please enter a valid 6-digit PIN code.');
      return;
    }

    const name = prompt('Enter your nickname / display name to join:', 'Player');
    if (name && name.trim()) {
      router.push(`/play?pin=${encodeURIComponent(cleanPin)}&name=${encodeURIComponent(name.trim())}`);
    }
  };

  return (
    <div className="container-responsive" style={{ padding: '36px 16px 48px' }}>
      {/* Hero Section */}
      <div style={{ textAlign: 'center', marginBottom: '40px' }}>
        <h1 className="hero-title">
          Interactive Live Quizzes <br />
          <span style={{ color: '#059669' }}>for Teams and Audiences</span>
        </h1>
        <p style={{
          fontSize: '1.05rem',
          color: '#475569',
          maxWidth: '620px',
          margin: '0 auto 30px',
          lineHeight: 1.6
        }}>
          Host live multiplayer trivia with speed-based scoring, synchronized presenter screens, and real-time leaderboards.
        </p>

        {/* Minimalist Quick Join Box */}
        <form onSubmit={handleJoin} className="quick-join-box" style={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)' }}>
          <span style={{ color: '#f8fafc', fontWeight: 600, fontSize: '0.9rem', whiteSpace: 'nowrap' }}>
            Enter Event PIN
          </span>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            padding: '5px 10px',
            width: '100%',
            border: '1px solid #e2e8f0'
          }}>
            <span style={{ color: '#059669', fontWeight: 800, fontSize: '1.1rem', marginRight: '6px' }}>#</span>
            <input
              type="text"
              placeholder="e.g. 287722"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              maxLength={6}
              style={{
                border: 'none',
                outline: 'none',
                width: '100%',
                fontWeight: 700,
                fontSize: '0.95rem',
                color: '#0f172a'
              }}
            />
            <button
              type="submit"
              className="btn btn-emerald btn-sm"
              style={{
                padding: '6px 14px',
                borderRadius: '6px',
                fontWeight: 700,
                fontSize: '0.85rem'
              }}
            >
              Join
            </button>
          </div>
        </form>
      </div>

      {/* Dual Host & Presenter Actions */}
      <div className="grid-2-col" style={{ marginBottom: '36px' }}>
        <div className="card" style={{ padding: '24px 20px' }}>
          <div style={{
            display: 'inline-block',
            padding: '3px 9px',
            borderRadius: '6px',
            backgroundColor: '#ecfdf5',
            color: '#047857',
            fontSize: '0.75rem',
            fontWeight: 700,
            marginBottom: '12px',
            border: '1px solid #a7f3d0'
          }}>
            PRESENTER VIEW
          </div>
          <h3 style={{ fontSize: '1.2rem', marginBottom: '8px', color: '#0f172a', fontWeight: 700 }}>
            Host Live Presenter Screen
          </h3>
          <p style={{ color: '#64748b', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '20px' }}>
            Run the main screen with countdown timers, live response bar charts, and Top 10 podium rankings.
          </p>
          <Link href="/host" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
            Launch Presenter Screen
          </Link>
        </div>

        <div className="card" style={{ padding: '24px 20px' }}>
          <div style={{
            display: 'inline-block',
            padding: '4px 10px',
            borderRadius: '6px',
            backgroundColor: '#f1f5f9',
            color: '#334155',
            fontSize: '0.75rem',
            fontWeight: 700,
            marginBottom: '12px'
          }}>
            QUIZ MANAGEMENT
          </div>
          <h3 style={{ fontSize: '1.2rem', marginBottom: '8px', color: '#0f172a', fontWeight: 700 }}>
            Create and Edit Quizzes
          </h3>
          <p style={{ color: '#64748b', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '20px' }}>
            Configure questions, customize timers, select correct answers, and manage your quiz catalog.
          </p>
          <Link href="/studio" className="btn btn-outline" style={{ width: '100%', justifyContent: 'center' }}>
            Open Quiz Studio
          </Link>
        </div>
      </div>

      {/* 3 Core Feature Highlights */}
      <div className="grid-3-col">
        <div style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          padding: '20px 18px',
          border: '1px solid #e2e8f0'
        }}>
          <h4 style={{ fontSize: '0.95rem', marginBottom: '6px', color: '#0f172a', fontWeight: 700 }}>
            Instant Participant Access
          </h4>
          <p style={{ color: '#64748b', fontSize: '0.85rem', lineHeight: 1.5 }}>
            Participants join with a PIN and nickname on any mobile or desktop browser without account signup.
          </p>
        </div>

        <div style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          padding: '20px 18px',
          border: '1px solid #e2e8f0'
        }}>
          <h4 style={{ fontSize: '0.95rem', marginBottom: '6px', color: '#0f172a', fontWeight: 700 }}>
            Speed and Accuracy Scoring
          </h4>
          <p style={{ color: '#64748b', fontSize: '0.85rem', lineHeight: 1.5 }}>
            Scores are calculated dynamically based on response speed and correctness for engaging competition.
          </p>
        </div>

        <div style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          padding: '20px 18px',
          border: '1px solid #e2e8f0'
        }}>
          <h4 style={{ fontSize: '0.95rem', marginBottom: '6px', color: '#0f172a', fontWeight: 700 }}>
            Real-time Concurrency
          </h4>
          <p style={{ color: '#64748b', fontSize: '0.85rem', lineHeight: 1.5 }}>
            Built on a persistent WebSocket synchronization engine designed for low-latency group events.
          </p>
        </div>
      </div>
    </div>
  );
}
