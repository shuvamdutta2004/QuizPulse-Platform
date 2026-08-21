'use client';

import React from 'react';

interface MedalProps {
  rank: number;
  size?: number;
}

export const MedalIcon: React.FC<MedalProps> = ({ rank, size = 34 }) => {
  if (rank === 1) {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0 }}>
        <defs>
          <linearGradient id="goldRibbonLeft" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#1d4ed8" />
          </linearGradient>
          <linearGradient id="goldRibbonRight" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#b91c1c" />
          </linearGradient>
          <linearGradient id="goldDisk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="40%" stopColor="#eab308" />
            <stop offset="100%" stopColor="#ca8a04" />
          </linearGradient>
          <linearGradient id="goldInner" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        {/* Ribbons */}
        <path d="M12 2 L6 16 L12 18 L15 6 Z" fill="url(#goldRibbonLeft)" />
        <path d="M24 2 L30 16 L24 18 L21 6 Z" fill="url(#goldRibbonRight)" />
        {/* Outer Coin */}
        <circle cx="18" cy="22" r="12" fill="url(#goldDisk)" stroke="#b45309" strokeWidth="1.2" />
        {/* Inner Coin Ring */}
        <circle cx="18" cy="22" r="9.5" fill="url(#goldInner)" stroke="#fef08a" strokeWidth="0.8" strokeDasharray="1.5 1.5" />
        {/* Embossed Number 1 */}
        <text x="18" y="26" textAnchor="middle" fill="#78350f" fontSize="11" fontWeight="900" fontFamily="sans-serif">1</text>
      </svg>
    );
  }

  if (rank === 2) {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0 }}>
        <defs>
          <linearGradient id="silverRibbonLeft" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#64748b" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <linearGradient id="silverRibbonRight" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#1d4ed8" />
          </linearGradient>
          <linearGradient id="silverDisk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="45%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>
          <linearGradient id="silverInner" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>
        </defs>
        {/* Ribbons */}
        <path d="M12 2 L6 16 L12 18 L15 6 Z" fill="url(#silverRibbonLeft)" />
        <path d="M24 2 L30 16 L24 18 L21 6 Z" fill="url(#silverRibbonRight)" />
        {/* Outer Coin */}
        <circle cx="18" cy="22" r="12" fill="url(#silverDisk)" stroke="#64748b" strokeWidth="1.2" />
        {/* Inner Coin Ring */}
        <circle cx="18" cy="22" r="9.5" fill="url(#silverInner)" stroke="#ffffff" strokeWidth="0.8" strokeDasharray="1.5 1.5" />
        {/* Embossed Number 2 */}
        <text x="18" y="26" textAnchor="middle" fill="#334155" fontSize="11" fontWeight="900" fontFamily="sans-serif">2</text>
      </svg>
    );
  }

  if (rank === 3) {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0 }}>
        <defs>
          <linearGradient id="bronzeRibbonLeft" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#059669" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
          <linearGradient id="bronzeRibbonRight" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#c2410c" />
          </linearGradient>
          <linearGradient id="bronzeDisk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffedd5" />
            <stop offset="45%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#c2410c" />
          </linearGradient>
          <linearGradient id="bronzeInner" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff7ed" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
        </defs>
        {/* Ribbons */}
        <path d="M12 2 L6 16 L12 18 L15 6 Z" fill="url(#bronzeRibbonLeft)" />
        <path d="M24 2 L30 16 L24 18 L21 6 Z" fill="url(#bronzeRibbonRight)" />
        {/* Outer Coin */}
        <circle cx="18" cy="22" r="12" fill="url(#bronzeDisk)" stroke="#9a3412" strokeWidth="1.2" />
        {/* Inner Coin Ring */}
        <circle cx="18" cy="22" r="9.5" fill="url(#bronzeInner)" stroke="#ffedd5" strokeWidth="0.8" strokeDasharray="1.5 1.5" />
        {/* Embossed Number 3 */}
        <text x="18" y="26" textAnchor="middle" fill="#7c2d12" fontSize="11" fontWeight="900" fontFamily="sans-serif">3</text>
      </svg>
    );
  }

  return (
    <div style={{
      width: size,
      height: size,
      borderRadius: '50%',
      backgroundColor: '#f8fafc',
      color: '#475569',
      border: '1px solid #cbd5e1',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: size > 30 ? '0.85rem' : '0.78rem',
      fontWeight: 800,
      flexShrink: 0
    }}>
      {rank}
    </div>
  );
};
