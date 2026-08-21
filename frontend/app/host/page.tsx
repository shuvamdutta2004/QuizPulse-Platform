'use client';

import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import confetti from 'canvas-confetti';
import QRCode from 'qrcode';
import { getBackendUrl } from '@/lib/config';
import { Quiz, Question, LeaderboardEntry, RoomState } from '@/types/quiz';

interface HostProfile {
  id: string;
  email: string;
  name: string;
}

interface GameHistoryItem {
  id: string;
  pin: string;
  quizTitle: string;
  createdAt: string;
  endedAt?: string;
  totalPlayers: number;
  topRankings: Array<{
    rank: number;
    name: string;
    score: number;
    avgTimeMs: number;
  }>;
}

const cleanText = (str: string) => {
  if (!str) return '';
  return str.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/g, '').trim();
};

const DEFAULT_QUIZZES: Quiz[] = [
  {
    id: 'quiz_demo',
    title: 'Demo Quiz',
    description: 'Sample interactive demo quiz to test live hosting and participant joining.',
    questions: [
      {
        question: 'What is the primary protocol used by Socket.io for bidirectional real-time communication?',
        timeLimit: 20,
        points: 1000,
        options: ['HTTP Long Polling', 'WebSockets', 'Server-Sent Events (SSE)', 'gRPC Stream'],
        correctIndices: [1]
      },
      {
        question: 'Which of the following HTTP status codes indicate a client-side error? (Select all that apply)',
        timeLimit: 20,
        points: 1000,
        options: ['401 Unauthorized', '429 Too Many Requests', '503 Service Unavailable', '404 Not Found'],
        correctIndices: [0, 1, 3]
      },
      {
        question: 'What is the fastest animal on land?',
        timeLimit: 15,
        points: 1000,
        options: ['Cheetah', 'Pronghorn', 'Lion', 'Peregrine Falcon'],
        correctIndices: [0]
      }
    ]
  }
];

export default function HostPage() {
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [hostUser, setHostUser] = useState<HostProfile | null>(null);
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authPassword, setAuthPassword] = useState<string>('');
  const [authName, setAuthName] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<'builder' | 'library' | 'history'>('builder');
  const [gameHistory, setGameHistory] = useState<GameHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);

  const [quizzes, setQuizzes] = useState<Quiz[]>(DEFAULT_QUIZZES);
  const [activeQuizId, setActiveQuizId] = useState<string>(DEFAULT_QUIZZES[0].id);
  const [editingQuiz, setEditingQuiz] = useState<Quiz>(DEFAULT_QUIZZES[0]);
  const [activeQuestionIdx, setActiveQuestionIdx] = useState<number>(0);

  const [isLive, setIsLive] = useState<boolean>(false);
  const [roomPin, setRoomPin] = useState<string>('');
  const [hostSecret, setHostSecret] = useState<string>('');
  const [roomState, setRoomState] = useState<RoomState>('LOBBY');
  const [currentQIndex, setCurrentQIndex] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(20);
  const [isAnswerRevealed, setIsAnswerRevealed] = useState<boolean>(false);
  const [voteCounts, setVoteCounts] = useState<number[]>([0, 0, 0, 0]);
  const [totalVotes, setTotalVotes] = useState<number>(0);
  const [players, setPlayers] = useState<Array<{ name: string; score: number; avgTimeMs?: number }>>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [hasActiveHostSession, setHasActiveHostSession] = useState<{ pin: string; hostSecret: string } | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
﻿  const normalizeQuiz = (quiz: Quiz): Quiz => {
    return {
      ...quiz,
      title: cleanText(quiz.title),
      questions: (quiz.questions || []).map((q) => {
        let indices = q.correctIndices;
        if (!Array.isArray(indices)) {
          indices = typeof q.correctIndex === 'number' ? [q.correctIndex] : [0];
        }
        return {
          ...q,
          points: q.points || 1000,
          options: q.options || ['Option 1', 'Option 2', 'Option 3', 'Option 4'],
          correctIndices: indices
        };
      })
    };
  };

  useEffect(() => {
    try {
      const storedAuth = localStorage.getItem('QUIZPULSE_HOST_AUTH');
      if (storedAuth) {
        const parsed = JSON.parse(storedAuth);
        if (parsed.token && parsed.host) {
          setHostToken(parsed.token);
          setHostUser(parsed.host);
          fetchCloudQuizzes(parsed.token);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setAuthChecked(true);
    }

    try {
      const saved = localStorage.getItem('QUIZPULSE_LOCAL_QUIZZES_V2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map(normalizeQuiz);
          setQuizzes(normalized);
          setActiveQuizId(normalized[0].id);
          setEditingQuiz(normalized[0]);
        }
      }
    } catch (e) {
      console.error(e);
    }

    try {
      const hostSession = localStorage.getItem('QUIZPULSE_HOST_SESSION');
      if (hostSession) {
        const parsedSession = JSON.parse(hostSession);
        if (parsedSession && parsedSession.pin && parsedSession.hostSecret) {
          setHasActiveHostSession(parsedSession);
          handleReconnectRoom(parsedSession.pin, parsedSession.hostSecret);
        }
      }
    } catch (e) {
      console.error(e);
    }

    return () => {
      if (socketRef.current) socketRef.current.disconnect();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const fetchCloudQuizzes = async (token: string) => {
    try {
      const backendUrl = getBackendUrl();
      const res = await fetch(`${backendUrl}/host/quizzes`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.quizzes && Array.isArray(data.quizzes) && data.quizzes.length > 0) {
        const normalized = data.quizzes.map(normalizeQuiz);
        setQuizzes(normalized);
        setActiveQuizId(normalized[0].id);
        setEditingQuiz(normalized[0]);
      }
    } catch (err) {
      console.error('Failed to fetch cloud quizzes:', err);
    }
  };

  const fetchCloudHistory = async () => {
    if (!hostToken) return;
    setHistoryLoading(true);
    try {
      const backendUrl = getBackendUrl();
      const res = await fetch(`${backendUrl}/host/history`, {
        headers: { Authorization: `Bearer ${hostToken}` }
      });
      const data = await res.json();
      if (data.history && Array.isArray(data.history)) {
        setGameHistory(data.history);
      }
    } catch (err) {
      console.error('Failed to fetch history:', err);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleHostAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);

    try {
      const backendUrl = getBackendUrl();
      const endpoint = authMode === 'register' ? '/auth/register' : '/auth/login';
      const payload = authMode === 'register'
        ? { email: authEmail, password: authPassword, name: authName }
        : { email: authEmail, password: authPassword };

      const res = await fetch(`${backendUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed. Please check credentials.');
        return;
      }

      setHostToken(data.token);
      setHostUser(data.host);
      localStorage.setItem('QUIZPULSE_HOST_AUTH', JSON.stringify({ token: data.token, host: data.host }));
      setAuthPassword('');
      fetchCloudQuizzes(data.token);
    } catch (err: any) {
      setAuthError('Connection error: ' + err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleHostLogout = () => {
    setHostToken(null);
    setHostUser(null);
    localStorage.removeItem('QUIZPULSE_HOST_AUTH');
    setQuizzes(DEFAULT_QUIZZES);
    setEditingQuiz(DEFAULT_QUIZZES[0]);
    setActiveQuizId(DEFAULT_QUIZZES[0].id);
  };

  const handleSaveQuiz = async () => {
    if (!hostUser || !hostToken) {
      alert('You must sign in as a host to save quizzes.');
      return;
    }

    const normalized = normalizeQuiz(editingQuiz);
    const updated = quizzes.map((q) => (q.id === normalized.id ? normalized : q));
    setQuizzes(updated);
    localStorage.setItem('QUIZPULSE_LOCAL_QUIZZES_V2', JSON.stringify(updated));

    try {
      const backendUrl = getBackendUrl();
      const res = await fetch(`${backendUrl}/host/quizzes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${hostToken}`
        },
        body: JSON.stringify(normalized)
      });
      if (res.ok) {
        alert('Quiz saved to your cloud account.');
      } else {
        alert('Quiz saved locally.');
      }
    } catch (e) {
      alert('Quiz saved locally.');
    }
  };

  const handleCreateNewQuiz = () => {
    if (!hostUser) {
      alert('Please sign in to create a new quiz.');
      return;
    }

    const newQuiz: Quiz = {
      id: 'quiz_' + Date.now().toString(36),
      title: 'New Custom Quiz',
      description: 'Created by ' + hostUser.name,
      questions: [
        {
          question: 'Sample Question 1',
          timeLimit: 20,
          points: 1000,
          options: ['Option 1', 'Option 2', 'Option 3', 'Option 4'],
          correctIndices: [0]
        }
      ]
    };
    const updated = [newQuiz, ...quizzes];
    setQuizzes(updated);
    setActiveQuizId(newQuiz.id);
    setEditingQuiz(newQuiz);
    setActiveQuestionIdx(0);
    setActiveTab('builder');
  };

  const handleDeleteQuiz = async (quizId: string) => {
    if (quizzes.length <= 1) {
      alert('You must keep at least one quiz.');
      return;
    }
    if (!confirm('Are you sure you want to delete this quiz?')) return;

    const remaining = quizzes.filter((q) => q.id !== quizId);
    setQuizzes(remaining);
    setActiveQuizId(remaining[0].id);
    setEditingQuiz(remaining[0]);
    setActiveQuestionIdx(0);
    localStorage.setItem('QUIZPULSE_LOCAL_QUIZZES_V2', JSON.stringify(remaining));

    if (hostToken) {
      try {
        const backendUrl = getBackendUrl();
        await fetch(`${backendUrl}/host/quizzes/${quizId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${hostToken}` }
        });
      } catch (e) {
        console.error(e);
      }
    }
  };

  const handleAddQuestion = () => {
    const newQuestion: Question = {
      question: `Question ${editingQuiz.questions.length + 1}`,
      timeLimit: 20,
      points: 1000,
      options: ['Option 1', 'Option 2', 'Option 3', 'Option 4'],
      correctIndices: [0]
    };
    const updatedQuestions = [...editingQuiz.questions, newQuestion];
    const updatedQuiz = { ...editingQuiz, questions: updatedQuestions };
    setEditingQuiz(updatedQuiz);
    setActiveQuestionIdx(updatedQuestions.length - 1);
  };

  const handleDeleteQuestion = (qIdx: number) => {
    if (editingQuiz.questions.length <= 1) {
      alert('A quiz must have at least one question.');
      return;
    }
    const updatedQuestions = editingQuiz.questions.filter((_, idx) => idx !== qIdx);
    const updatedQuiz = { ...editingQuiz, questions: updatedQuestions };
    setEditingQuiz(updatedQuiz);
    setActiveQuestionIdx(Math.max(0, qIdx - 1));
  };

  const handleToggleCorrectOption = (qIdx: number, optIdx: number) => {
    const q = editingQuiz.questions[qIdx];
    if (!q) return;

    let current = [...(q.correctIndices || [])];
    if (current.includes(optIdx)) {
      if (current.length > 1) {
        current = current.filter((i) => i !== optIdx);
      } else {
        return;
      }
    } else {
      current.push(optIdx);
    }

    const updatedQuestions = [...editingQuiz.questions];
    updatedQuestions[qIdx] = { ...q, correctIndices: current };
    setEditingQuiz({ ...editingQuiz, questions: updatedQuestions });
  };
﻿  const setupSocketListeners = (socket: Socket) => {
    socket.on('player_list_update', (data: { players: Array<{ name: string; score: number; avgTimeMs?: number }> }) => {
      setPlayers(data.players || []);
    });

    socket.on('live_vote_update', (data: { voteCounts: number[]; totalVotes: number }) => {
      setVoteCounts(data.voteCounts || [0, 0, 0, 0]);
      setTotalVotes(data.totalVotes || 0);
    });

    socket.on('leaderboard_update', (data: { leaderboard: LeaderboardEntry[] }) => {
      setLeaderboard(data.leaderboard || []);
    });

    socket.on('quiz_finished', (data: { leaderboard: LeaderboardEntry[] }) => {
      setLeaderboard(data.leaderboard || []);
      setRoomState('FINISHED');
      localStorage.removeItem('QUIZPULSE_HOST_SESSION');
      setHasActiveHostSession(null);
      confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 } });
    });

    socket.on('host_create_error', (data: { message: string }) => {
      alert(data.message || 'Could not launch room.');
      setIsLive(false);
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });
  };

  const handleLaunchRoom = () => {
    if (!hostUser) {
      alert('Host authentication required. Please sign in or register a host account to launch a live room.');
      return;
    }

    if (editingQuiz.questions.length === 0) {
      alert('Please add at least one question before launching.');
      return;
    }

    if (socketRef.current) {
      socketRef.current.disconnect();
    }

    const backendUrl = getBackendUrl();
    const socket = io(backendUrl, {
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: 5,
      timeout: 10000
    });
    socketRef.current = socket;

    setupSocketListeners(socket);

    const emitCreateRoom = () => {
      setIsConnected(true);
      socket.emit('host_create_room', {
        quiz: editingQuiz,
        hostId: hostUser.id
      });
    };

    if (socket.connected) {
      emitCreateRoom();
    } else {
      socket.once('connect', emitCreateRoom);
    }

    socket.on('room_created', (data: { pin: string; hostSecret?: string }) => {
      setRoomPin(data.pin);
      if (data.hostSecret) {
        setHostSecret(data.hostSecret);
        localStorage.setItem('QUIZPULSE_HOST_SESSION', JSON.stringify({ pin: data.pin, hostSecret: data.hostSecret }));
        setHasActiveHostSession({ pin: data.pin, hostSecret: data.hostSecret });
      }
      setIsLive(true);
      setRoomState('LOBBY');
      setCurrentQIndex(0);
      setPlayers([]);
    });
  };

  const handleReconnectRoom = (pin: string, secret: string) => {
    if (socketRef.current) {
      socketRef.current.disconnect();
    }

    const backendUrl = getBackendUrl();
    const socket = io(backendUrl, {
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: 5,
      timeout: 10000
    });
    socketRef.current = socket;

    setupSocketListeners(socket);

    const emitReconnect = () => {
      setIsConnected(true);
      socket.emit('host_reconnect_room', { pin, hostSecret: secret });
    };

    if (socket.connected) {
      emitReconnect();
    } else {
      socket.once('connect', emitReconnect);
    }

    socket.on('host_reconnect_success', (data: any) => {
      setRoomPin(data.pin);
      setHostSecret(data.hostSecret);
      setEditingQuiz(data.quiz);
      setRoomState(data.state);
      setCurrentQIndex(data.currentQuestionIndex);
      setPlayers(data.players || []);
      setLeaderboard(data.leaderboard || []);
      setVoteCounts(data.voteCounts || [0, 0, 0, 0]);
      setTotalVotes(data.totalVotes || 0);
      setTimeLeft(data.remainingTime || data.timeLimit || 20);
      if (data.state === 'ANSWER_REVEALED') {
        setIsAnswerRevealed(true);
      }
      setIsLive(true);
      localStorage.setItem('QUIZPULSE_HOST_SESSION', JSON.stringify({ pin: data.pin, hostSecret: data.hostSecret }));
      setHasActiveHostSession({ pin: data.pin, hostSecret: data.hostSecret });
    });

    socket.on('host_reconnect_error', () => {
      localStorage.removeItem('QUIZPULSE_HOST_SESSION');
      setHasActiveHostSession(null);
      setIsLive(false);
    });
  };

  const handleStartQuestion = (index: number) => {
    if (!socketRef.current) return;
    const q = editingQuiz.questions[index];
    if (!q) return;

    setCurrentQIndex(index);
    setVoteCounts(new Array(q.options.length).fill(0));
    setTotalVotes(0);
    setIsAnswerRevealed(false);
    setRoomState('QUESTION_ACTIVE');
    setTimeLeft(q.timeLimit || 20);

    socketRef.current.emit('host_start_question', {
      pin: roomPin,
      questionIndex: index,
      totalQuestions: editingQuiz.questions.length,
      question: q.question,
      options: q.options,
      timeLimit: q.timeLimit || 20,
      points: q.points || 1000,
      correctIndices: q.correctIndices
    });

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          if (socketRef.current) {
            socketRef.current.emit('host_lock_answers', { pin: roomPin });
          }
          setRoomState('ANSWERS_LOCKED');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleRevealAnswer = () => {
    if (!socketRef.current) return;
    if (timerRef.current) clearInterval(timerRef.current);

    const q = editingQuiz.questions[currentQIndex];
    if (!q) return;

    setIsAnswerRevealed(true);
    setRoomState('ANSWER_REVEALED');

    socketRef.current.emit('host_reveal_answer', {
      pin: roomPin,
      correctIndices: q.correctIndices
    });
  };

  const handleShowLeaderboard = () => {
    if (!socketRef.current) return;
    setRoomState('LEADERBOARD');
    socketRef.current.emit('host_request_leaderboard', { pin: roomPin });
  };

  const handleFinishQuiz = () => {
    if (!socketRef.current) return;
    socketRef.current.emit('host_finish_quiz', { pin: roomPin });
  };

  const handleEndRoom = () => {
    if (!confirm('Are you sure you want to end this room for all participants?')) return;
    if (socketRef.current) {
      socketRef.current.emit('host_end_room', { pin: roomPin, hostSecret });
      socketRef.current.disconnect();
    }
    if (timerRef.current) clearInterval(timerRef.current);
    localStorage.removeItem('QUIZPULSE_HOST_SESSION');
    setHasActiveHostSession(null);
    setIsLive(false);
  };

  const handleCopyInviteLink = () => {
    const joinUrl = `${window.location.origin}/play?pin=${roomPin}`;
    navigator.clipboard.writeText(joinUrl);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleOpenQrModal = async () => {
    const joinUrl = `${window.location.origin}/play?pin=${roomPin}`;
    try {
      const url = await QRCode.toDataURL(joinUrl, {
        width: 320,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      });
      setQrDataUrl(url);
      setShowQrModal(true);
    } catch (err) {
      console.error(err);
    }
  };
﻿  // ----------------------------------------------------
  // 1. AUTHENTICATION GATE (Mandatory Host Account)
  // ----------------------------------------------------
  if (!authChecked) {
    return (
      <div className="container-responsive" style={{ maxWidth: '600px', margin: '80px auto', textAlign: 'center', padding: '0 16px' }}>
        <p style={{ color: '#64748b', fontSize: '0.95rem' }}>Loading Host Studio...</p>
      </div>
    );
  }

  if (!hostUser) {
    return (
      <div className="container-responsive" style={{ maxWidth: '460px', margin: '48px auto', padding: '0 16px' }}>
        <div className="card" style={{ padding: '32px 28px', border: '1px solid #e2e8f0', boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)' }}>
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <span style={{
              display: 'inline-block',
              padding: '4px 12px',
              borderRadius: '20px',
              backgroundColor: '#ecfdf5',
              color: '#047857',
              fontSize: '0.75rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              marginBottom: '10px'
            }}>
              Host Authentication Required
            </span>
            <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', marginBottom: '6px' }}>
              {authMode === 'login' ? 'Host Account Login' : 'Create Host Account'}
            </h1>
            <p style={{ color: '#64748b', fontSize: '0.88rem', lineHeight: 1.5 }}>
              You must sign in or register with an ID and password to create quizzes and host live rooms.
            </p>
          </div>

          <div style={{ display: 'flex', backgroundColor: '#f1f5f9', borderRadius: '8px', padding: '3px', marginBottom: '20px' }}>
            <button
              type="button"
              onClick={() => { setAuthMode('login'); setAuthError(null); }}
              style={{
                flex: 1,
                padding: '9px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: authMode === 'login' ? '#ffffff' : 'transparent',
                fontWeight: 700,
                fontSize: '0.88rem',
                color: authMode === 'login' ? '#0f172a' : '#64748b',
                cursor: 'pointer',
                boxShadow: authMode === 'login' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setAuthMode('register'); setAuthError(null); }}
              style={{
                flex: 1,
                padding: '9px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: authMode === 'register' ? '#ffffff' : 'transparent',
                fontWeight: 700,
                fontSize: '0.88rem',
                color: authMode === 'register' ? '#0f172a' : '#64748b',
                cursor: 'pointer',
                boxShadow: authMode === 'register' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              Register New Host
            </button>
          </div>

          {authError && (
            <div style={{
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: 600,
              marginBottom: '16px'
            }}>
              {authError}
            </div>
          )}

          <form onSubmit={handleHostAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {authMode === 'register' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#475569', marginBottom: '5px' }}>
                  Host Display Name
                </label>
                <input
                  type="text"
                  required
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  placeholder="e.g. Alex Smith"
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.95rem',
                    outline: 'none'
                  }}
                />
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#475569', marginBottom: '5px' }}>
                Email / Host ID
              </label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="host@quizpulse.com"
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.95rem',
                  outline: 'none'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#475569', marginBottom: '5px' }}>
                Password
              </label>
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.95rem',
                  outline: 'none'
                }}
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="btn btn-emerald btn-lg"
              style={{ width: '100%', padding: '12px', justifyContent: 'center', marginTop: '6px', fontSize: '0.98rem' }}
            >
              {authLoading ? 'Processing...' : authMode === 'login' ? 'Sign In to Host Studio →' : 'Create Account & Open Studio →'}
            </button>
          </form>

          <div style={{ marginTop: '24px', paddingTop: '18px', borderTop: '1px solid #f1f5f9', textAlign: 'center' }}>
            <p style={{ color: '#64748b', fontSize: '0.85rem', marginBottom: '8px' }}>
              Are you an audience participant joining a quiz?
            </p>
            <a
              href="/play"
              style={{
                color: '#059669',
                fontWeight: 700,
                fontSize: '0.88rem',
                textDecoration: 'none'
              }}
            >
              Join Live Quiz with PIN (No Login Required) →
            </a>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // 2. PRESENTER VIEW (ACTIVE LIVE ROOM)
  // ----------------------------------------------------
  if (isLive) {
    const currentQ = editingQuiz.questions[currentQIndex] || editingQuiz.questions[0];
    const correctIndices = currentQ?.correctIndices || [0];

    return (
      <div className="container-responsive" style={{ maxWidth: '1000px', margin: '20px auto', padding: '0 16px' }}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: '#0f172a',
          color: '#ffffff',
          padding: '12px 20px',
          borderRadius: '12px',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94a3b8' }}>
              ROOM PIN:
            </span>
            <span style={{ fontSize: '1.5rem', fontWeight: 800, color: '#10b981', letterSpacing: '0.08em' }}>
              #{roomPin}
            </span>
            <button onClick={handleOpenQrModal} className="btn btn-dark-pill btn-sm">
              QR Code
            </button>
            <button onClick={handleCopyInviteLink} className="btn btn-dark-pill btn-sm">
              {isCopied ? 'Link Copied' : 'Copy Link'}
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <span style={{ fontSize: '0.9rem', color: '#cbd5e1', fontWeight: 600 }}>
              {players.length} {players.length === 1 ? 'Player' : 'Players'}
            </span>
            <button onClick={handleEndRoom} className="btn btn-dark-danger btn-sm">
              End Room
            </button>
          </div>
        </div>

        {roomState === 'LOBBY' && (
          <div className="card" style={{ textAlign: 'center', padding: '40px 24px' }}>
            <h2 style={{ fontSize: '1.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '8px' }}>
              {editingQuiz.title}
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.95rem', marginBottom: '24px' }}>
              Waiting for participants to join...
            </p>

            <div style={{
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'center',
              backgroundColor: '#f8fafc',
              padding: '24px 36px',
              borderRadius: '16px',
              border: '2px dashed #cbd5e1',
              marginBottom: '28px'
            }}>
              <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Join PIN</span>
              <span style={{ fontSize: '2.8rem', fontWeight: 900, color: '#0f172a', letterSpacing: '0.12em', margin: '4px 0' }}>
                {roomPin}
              </span>
              <button onClick={handleOpenQrModal} className="btn btn-emerald btn-sm" style={{ marginTop: '8px' }}>
                Display QR Code
              </button>
            </div>

            <div style={{ maxWidth: '600px', margin: '0 auto 32px auto' }}>
              <h4 style={{ fontSize: '0.85rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
                Connected Players ({players.length})
              </h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center' }}>
                {players.length === 0 ? (
                  <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '0.9rem' }}>
                    No players joined yet. Have participants scan the QR code to join.
                  </span>
                ) : (
                  players.map((p, idx) => (
                    <span key={idx} className="badge badge-blue" style={{ fontSize: '0.88rem', padding: '6px 14px', borderRadius: '20px' }}>
                      {p.name}
                    </span>
                  ))
                )}
              </div>
            </div>

            <button
              onClick={() => handleStartQuestion(0)}
              className="btn btn-emerald btn-lg"
              style={{ padding: '14px 44px', fontSize: '1.08rem' }}
            >
              Start Live Quiz (Question 1) →
            </button>
          </div>
        )}

        {(roomState === 'QUESTION_ACTIVE' || roomState === 'ANSWERS_LOCKED' || roomState === 'ANSWER_REVEALED') && (
          <div className="card" style={{ padding: '32px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span className="badge badge-blue">
                  Question {currentQIndex + 1} of {editingQuiz.questions.length}
                </span>
                <span className="badge badge-green" style={{ fontWeight: 700 }}>
                  {currentQ.points || 1000} pts
                </span>
                {correctIndices.length > 1 && (
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#2563eb', backgroundColor: '#eff6ff', padding: '3px 8px', borderRadius: '4px' }}>
                    Multiple Correct Answers
                  </span>
                )}
              </div>

              <div style={{
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                border: '3px solid #059669',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.25rem',
                fontWeight: 800,
                color: '#059669'
              }}>
                {timeLeft}s
              </div>

              <span className="badge badge-green">
                {totalVotes} / {players.length} Voted
              </span>
            </div>

            <h2 style={{ fontSize: '1.6rem', textAlign: 'center', marginBottom: '28px', color: '#0f172a', fontWeight: 700 }}>
              {currentQ.question}
            </h2>

            <div className="presenter-options-grid">
              {currentQ.options.map((opt, idx) => {
                const votes = voteCounts[idx] || 0;
                const pct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
                const isCorrect = isAnswerRevealed && correctIndices.includes(idx);
                const bgColors = ['#e11d48', '#2563eb', '#d97706', '#059669', '#7c3aed', '#0891b2'];
                const labels = ['A', 'B', 'C', 'D', 'E', 'F'];

                return (
                  <div
                    key={idx}
                    style={{
                      border: isCorrect ? '2px solid #059669' : '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '14px 16px',
                      backgroundColor: isCorrect ? '#ecfdf5' : '#ffffff',
                      position: 'relative',
                      overflow: 'hidden'
                    }}
                  >
                    <div style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      bottom: 0,
                      width: `${pct}%`,
                      backgroundColor: isCorrect ? 'rgba(5, 150, 105, 0.15)' : 'rgba(226, 232, 240, 0.6)',
                      transition: 'width 0.35s ease'
                    }} />

                    <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                        <span style={{
                          backgroundColor: bgColors[idx % bgColors.length],
                          color: '#ffffff',
                          borderRadius: '6px',
                          padding: '3px 8px',
                          fontSize: '0.8rem',
                          fontWeight: 800
                        }}>
                          {labels[idx]}
                        </span>
                        <span>{opt}</span>
                        {isCorrect && <span style={{ color: '#059669', fontWeight: 800, fontSize: '0.85rem' }}>Correct</span>}
                      </div>
                      <span style={{ fontWeight: 800, color: '#475569', fontSize: '0.9rem' }}>
                        {votes} ({pct}%)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', marginTop: '32px' }}>
              {!isAnswerRevealed ? (
                <button onClick={handleRevealAnswer} className="btn btn-emerald btn-lg">
                  Reveal Correct Answer
                </button>
              ) : (
                <>
                  <button onClick={handleShowLeaderboard} className="btn btn-outline btn-lg">
                    Show Leaderboard
                  </button>
                  {currentQIndex < editingQuiz.questions.length - 1 ? (
                    <button onClick={() => handleStartQuestion(currentQIndex + 1)} className="btn btn-primary btn-lg">
                      Next Question →
                    </button>
                  ) : (
                    <button onClick={handleFinishQuiz} className="btn btn-emerald btn-lg">
                      Finish Quiz & Final Podium
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {roomState === 'LEADERBOARD' && (
          <div className="card" style={{ padding: '32px', textAlign: 'center' }}>
            <h2 style={{ fontSize: '1.8rem', fontWeight: 800, color: '#0f172a', marginBottom: '6px' }}>
              Live Speed Leaderboard
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.95rem', marginBottom: '24px' }}>
              Question {currentQIndex + 1} of {editingQuiz.questions.length} • All {leaderboard.length} {leaderboard.length === 1 ? 'Participant' : 'Participants'}
            </p>

            <div style={{
              maxWidth: '680px',
              margin: '0 auto 28px auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              maxHeight: '480px',
              overflowY: 'auto',
              paddingRight: '6px'
            }}>
              {leaderboard.map((entry, idx) => {
                const isGold = idx === 0;
                const isSilver = idx === 1;
                const isBronze = idx === 2;

                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 18px',
                      borderRadius: '10px',
                      backgroundColor: isGold
                        ? '#fffbeb'
                        : isSilver
                        ? '#f8fafc'
                        : isBronze
                        ? '#fff7ed'
                        : '#ffffff',
                      border: isGold
                        ? '1.5px solid #fcd34d'
                        : isSilver
                        ? '1.5px solid #cbd5e1'
                        : isBronze
                        ? '1.5px solid #fdba74'
                        : '1px solid #e2e8f0',
                      fontWeight: 700,
                      boxShadow: isGold
                        ? '0 2px 6px rgba(245, 158, 11, 0.12)'
                        : 'none'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      <div style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.85rem',
                        fontWeight: 900,
                        backgroundColor: isGold
                          ? '#fef08a'
                          : isSilver
                          ? '#e2e8f0'
                          : isBronze
                          ? '#fed7aa'
                          : '#f1f5f9',
                        color: isGold
                          ? '#854d0e'
                          : isSilver
                          ? '#334155'
                          : isBronze
                          ? '#9a3412'
                          : '#64748b',
                        border: isGold
                          ? '1px solid #eab308'
                          : isSilver
                          ? '1px solid #94a3b8'
                          : isBronze
                          ? '1px solid #f97316'
                          : '1px solid #cbd5e1',
                        flexShrink: 0
                      }}>
                        {idx + 1}
                      </div>
                      <div style={{ textAlign: 'left' }}>
                        <span style={{ color: '#0f172a', fontSize: '1rem', fontWeight: 700 }}>
                          {entry.name}
                        </span>
                        {isGold && (
                          <span style={{ marginLeft: '8px', fontSize: '0.72rem', fontWeight: 800, color: '#b45309', backgroundColor: '#fef3c7', padding: '2px 6px', borderRadius: '4px' }}>
                            1st Place
                          </span>
                        )}
                        {isSilver && (
                          <span style={{ marginLeft: '8px', fontSize: '0.72rem', fontWeight: 800, color: '#475569', backgroundColor: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>
                            2nd Place
                          </span>
                        )}
                        {isBronze && (
                          <span style={{ marginLeft: '8px', fontSize: '0.72rem', fontWeight: 800, color: '#c2410c', backgroundColor: '#ffedd5', padding: '2px 6px', borderRadius: '4px' }}>
                            3rd Place
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                      {entry.avgTimeMs ? (
                        <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>
                          {(entry.avgTimeMs / 1000).toFixed(2)}s avg
                        </span>
                      ) : null}
                      <span style={{ color: '#059669', fontSize: '1.1rem', fontWeight: 800 }}>
                        {entry.score.toLocaleString()} pts
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '12px' }}>
              {currentQIndex < editingQuiz.questions.length - 1 ? (
                <button onClick={() => handleStartQuestion(currentQIndex + 1)} className="btn btn-primary btn-lg">
                  Next Question →
                </button>
              ) : (
                <button onClick={handleFinishQuiz} className="btn btn-emerald btn-lg">
                  Final Winner Podium
                </button>
              )}
            </div>
          </div>
        )}

        {roomState === 'FINISHED' && (
          <div className="card" style={{ padding: '40px 24px', textAlign: 'center' }}>
            <h1 style={{ fontSize: '2.4rem', fontWeight: 900, color: '#0f172a', marginBottom: '8px' }}>
              Quiz Completed
            </h1>
            <p style={{ color: '#64748b', fontSize: '1rem', marginBottom: '32px' }}>
              Results and player standings have been saved to your session history.
            </p>

            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: '16px', maxWidth: '600px', margin: '0 auto 40px auto' }}>
              {leaderboard[1] && (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.95rem' }}>{leaderboard[1].name}</span>
                  <span style={{ color: '#059669', fontWeight: 700, fontSize: '0.85rem' }}>{leaderboard[1].score} pts</span>
                  <div style={{ width: '100%', height: '90px', backgroundColor: '#e2e8f0', borderRadius: '8px 8px 0 0', marginTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, color: '#475569' }}>
                    2nd Place
                  </div>
                </div>
              )}

              {leaderboard[0] && (
                <div style={{ flex: 1.2, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <span style={{ fontWeight: 900, color: '#0f172a', fontSize: '1.15rem' }}>{leaderboard[0].name}</span>
                  <span style={{ color: '#059669', fontWeight: 800, fontSize: '1rem' }}>{leaderboard[0].score} pts</span>
                  <div style={{ width: '100%', height: '130px', backgroundColor: '#fef08a', borderRadius: '8px 8px 0 0', marginTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, color: '#854d0e', fontSize: '1.3rem' }}>
                    Winner (1st)
                  </div>
                </div>
              )}

              {leaderboard[2] && (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.95rem' }}>{leaderboard[2].name}</span>
                  <span style={{ color: '#059669', fontWeight: 700, fontSize: '0.85rem' }}>{leaderboard[2].score} pts</span>
                  <div style={{ width: '100%', height: '65px', backgroundColor: '#fed7aa', borderRadius: '8px 8px 0 0', marginTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, color: '#9a3412' }}>
                    3rd Place
                  </div>
                </div>
              )}
            </div>

            <button onClick={handleEndRoom} className="btn btn-primary btn-lg">
              Return to Host Dashboard
            </button>
          </div>
        )}

        {showQrModal && (
          <div className="modal-backdrop" onClick={() => setShowQrModal(false)}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
                  Scan to Join Room #{roomPin}
                </h3>
                <button
                  onClick={() => setShowQrModal(false)}
                  style={{ background: 'none', border: 'none', fontSize: '1.4rem', cursor: 'pointer', color: '#64748b' }}
                >
                  ✕
                </button>
              </div>

              {qrDataUrl ? (
                <div style={{
                  backgroundColor: '#ffffff',
                  padding: '16px',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  display: 'inline-block',
                  marginBottom: '14px'
                }}>
                  <img
                    src={qrDataUrl}
                    alt={`QR Code for Room #${roomPin}`}
                    style={{ width: '220px', height: '220px', display: 'block', margin: '0 auto' }}
                  />
                </div>
              ) : (
                <div style={{ padding: '40px', color: '#94a3b8' }}>Generating QR Code...</div>
              )}

              <p style={{ color: '#475569', fontSize: '0.9rem', marginBottom: '18px', fontWeight: 500 }}>
                Scan with any smartphone camera to open and join immediately. No login required.
              </p>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                <button onClick={handleCopyInviteLink} className="btn btn-outline" style={{ flex: 1, justifyContent: 'center' }}>
                  {isCopied ? 'Link Copied' : 'Copy Direct Link'}
                </button>
                <button onClick={() => setShowQrModal(false)} className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
﻿  // ----------------------------------------------------
  // 3. HOST STUDIO & BUILDER VIEW (Authenticated Only)
  // ----------------------------------------------------
  const activeQuestion = editingQuiz.questions[activeQuestionIdx] || editingQuiz.questions[0];
  const activeCorrectIndices = activeQuestion?.correctIndices || [0];

  return (
    <div className="container-responsive" style={{ maxWidth: '1100px', margin: '24px auto', padding: '0 16px' }}>
      {/* Top Host Account Header with High-Contrast Dark Controls */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#0f172a',
        color: '#ffffff',
        padding: '14px 22px',
        borderRadius: '12px',
        marginBottom: '20px',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '1.15rem', fontWeight: 800, color: '#10b981', letterSpacing: '-0.3px' }}>
            QuizPulse Host Studio
          </span>
          <span style={{
            fontSize: '0.85rem',
            color: '#e2e8f0',
            backgroundColor: '#1e293b',
            border: '1px solid #334155',
            padding: '4px 10px',
            borderRadius: '6px',
            fontWeight: 500
          }}>
            Host: <strong>{hostUser.name}</strong> ({hostUser.email})
          </span>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button onClick={handleHostLogout} className="btn btn-dark-pill btn-sm">
            Sign Out
          </button>
        </div>
      </div>

      {/* Active Room Resume Banner */}
      {hasActiveHostSession && !isLive && (
        <div style={{
          backgroundColor: '#eff6ff',
          border: '1px solid #bfdbfe',
          borderRadius: '10px',
          padding: '12px 18px',
          marginBottom: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px'
        }}>
          <div>
            <span style={{ fontWeight: 800, color: '#1e40af' }}>Active Room #{hasActiveHostSession.pin} in Progress</span>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#3b82f6' }}>
              You have an active presenter session running on the server.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => handleReconnectRoom(hasActiveHostSession.pin, hasActiveHostSession.hostSecret)}
              className="btn btn-primary btn-sm"
            >
              Reclaim & Resume Session →
            </button>
            <button
              onClick={() => {
                localStorage.removeItem('QUIZPULSE_HOST_SESSION');
                setHasActiveHostSession(null);
              }}
              className="btn btn-outline btn-sm"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Sleek SaaS Segmented Tabs */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div className="saas-tabs">
          <button
            onClick={() => setActiveTab('builder')}
            className={`saas-tab-btn ${activeTab === 'builder' ? 'active' : ''}`}
          >
            Quiz Builder
          </button>
          <button
            onClick={() => setActiveTab('library')}
            className={`saas-tab-btn ${activeTab === 'library' ? 'active' : ''}`}
          >
            My Quizzes ({quizzes.length})
          </button>
          <button
            onClick={() => { setActiveTab('history'); fetchCloudHistory(); }}
            className={`saas-tab-btn ${activeTab === 'history' ? 'active' : ''}`}
          >
            Session History
          </button>
        </div>
      </div>

      {/* TAB 1: QUIZ BUILDER */}
      {activeTab === 'builder' && (
        <div className="host-builder-grid" style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '20px', alignItems: 'start' }}>
          <div className="card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>
                Quizzes ({quizzes.length})
              </span>
              <button onClick={handleCreateNewQuiz} className="btn btn-emerald btn-sm" style={{ padding: '3px 8px', fontSize: '0.75rem' }}>
                + New Quiz
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {quizzes.map((quiz) => (
                <div
                  key={quiz.id}
                  onClick={() => {
                    setActiveQuizId(quiz.id);
                    setEditingQuiz(JSON.parse(JSON.stringify(quiz)));
                    setActiveQuestionIdx(0);
                  }}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: activeQuizId === quiz.id ? '2px solid #0f172a' : '1px solid #e2e8f0',
                    backgroundColor: activeQuizId === quiz.id ? '#f8fafc' : '#ffffff',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#0f172a', marginBottom: '2px' }}>
                    {quiz.title}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    {quiz.questions?.length || 0} Questions
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '220px' }}>
                <input
                  type="text"
                  value={editingQuiz.title}
                  onChange={(e) => setEditingQuiz({ ...editingQuiz, title: e.target.value })}
                  style={{
                    fontSize: '1.3rem',
                    fontWeight: 700,
                    color: '#0f172a',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    width: '100%',
                    backgroundColor: '#ffffff'
                  }}
                  placeholder="Quiz Title"
                />
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button onClick={handleSaveQuiz} className="btn btn-outline btn-sm">
                  Save Quiz
                </button>
                <button onClick={handleLaunchRoom} className="btn btn-emerald btn-sm">
                  Launch Live Room →
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Questions ({editingQuiz.questions.length})
              </span>
              <button onClick={handleAddQuestion} className="btn btn-outline btn-sm" style={{ padding: '3px 8px', fontSize: '0.75rem' }}>
                + Add Question
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '10px', marginBottom: '20px' }}>
              {editingQuiz.questions.map((q, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveQuestionIdx(idx)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: activeQuestionIdx === idx ? '2px solid #0f172a' : '1px solid #cbd5e1',
                    backgroundColor: activeQuestionIdx === idx ? '#0f172a' : '#ffffff',
                    color: activeQuestionIdx === idx ? '#ffffff' : '#0f172a',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  Q{idx + 1}
                </button>
              ))}
            </div>

            {activeQuestion && (
              <div style={{ backgroundColor: '#f8fafc', padding: '20px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
                    Editing Question #{activeQuestionIdx + 1}
                  </span>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <select
                      value={activeQuestion.timeLimit || 20}
                      onChange={(e) => {
                        const updated = [...editingQuiz.questions];
                        updated[activeQuestionIdx].timeLimit = Number(e.target.value);
                        setEditingQuiz({ ...editingQuiz, questions: updated });
                      }}
                      style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600 }}
                    >
                      <option value={10}>10 Seconds</option>
                      <option value={15}>15 Seconds</option>
                      <option value={20}>20 Seconds</option>
                      <option value={30}>30 Seconds</option>
                      <option value={45}>45 Seconds</option>
                      <option value={60}>60 Seconds</option>
                    </select>

                    <button
                      onClick={() => handleDeleteQuestion(activeQuestionIdx)}
                      className="btn btn-danger btn-sm"
                      style={{ padding: '3px 8px', fontSize: '0.75rem' }}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={activeQuestion.question}
                  onChange={(e) => {
                    const updated = [...editingQuiz.questions];
                    updated[activeQuestionIdx].question = e.target.value;
                    setEditingQuiz({ ...editingQuiz, questions: updated });
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '1rem',
                    fontWeight: 600,
                    marginBottom: '16px',
                    backgroundColor: '#ffffff'
                  }}
                  placeholder="Enter question text..."
                />

                <div style={{ marginBottom: '8px', fontSize: '0.82rem', fontWeight: 700, color: '#64748b' }}>
                  OPTIONS:
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {activeQuestion.options.map((optText, optIdx) => {
                    const isCorrect = activeCorrectIndices.includes(optIdx);
                    const bgColors = ['#e11d48', '#2563eb', '#d97706', '#059669', '#7c3aed', '#0891b2'];
                    const labels = ['A', 'B', 'C', 'D', 'E', 'F'];

                    return (
                      <div
                        key={optIdx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          backgroundColor: isCorrect ? '#ecfdf5' : '#ffffff',
                          border: isCorrect ? '2px solid #059669' : '1px solid #cbd5e1',
                          borderRadius: '8px',
                          padding: '6px 10px'
                        }}
                      >
                        <span style={{
                          backgroundColor: bgColors[optIdx % bgColors.length],
                          color: '#ffffff',
                          borderRadius: '6px',
                          padding: '3px 8px',
                          fontSize: '0.8rem',
                          fontWeight: 800
                        }}>
                          {labels[optIdx]}
                        </span>

                        <input
                          type="text"
                          value={optText}
                          onChange={(e) => {
                            const updated = [...editingQuiz.questions];
                            updated[activeQuestionIdx].options[optIdx] = e.target.value;
                            setEditingQuiz({ ...editingQuiz, questions: updated });
                          }}
                          style={{
                            flex: 1,
                            border: 'none',
                            outline: 'none',
                            backgroundColor: 'transparent',
                            fontSize: '0.95rem',
                            fontWeight: 600,
                            color: '#0f172a'
                          }}
                        />

                        <button
                          type="button"
                          onClick={() => handleToggleCorrectOption(activeQuestionIdx, optIdx)}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: 'none',
                            backgroundColor: isCorrect ? '#059669' : '#e2e8f0',
                            color: isCorrect ? '#ffffff' : '#64748b',
                            fontWeight: 800,
                            fontSize: '0.8rem',
                            cursor: 'pointer'
                          }}
                        >
                          {isCorrect ? 'Correct' : 'Mark Correct'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MY QUIZ LIBRARY */}
      {activeTab === 'library' && (
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a' }}>
                My Saved Quizzes
              </h2>
              <p style={{ color: '#64748b', fontSize: '0.88rem' }}>
                Cloud-synchronized with your database account.
              </p>
            </div>
            <button onClick={handleCreateNewQuiz} className="btn btn-emerald btn-sm">
              + Create New Quiz
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
            {quizzes.map((quiz) => (
              <div
                key={quiz.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '16px',
                  backgroundColor: '#ffffff',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '12px'
                }}
              >
                <div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>
                    {quiz.title}
                  </h3>
                  <p style={{ color: '#64748b', fontSize: '0.82rem', margin: 0 }}>
                    {quiz.questions?.length || 0} Questions
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => {
                      setActiveQuizId(quiz.id);
                      setEditingQuiz(JSON.parse(JSON.stringify(quiz)));
                      setActiveQuestionIdx(0);
                      setActiveTab('builder');
                    }}
                    className="btn btn-outline btn-sm"
                    style={{ flex: 1, justifyContent: 'center' }}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => {
                      setActiveQuizId(quiz.id);
                      setEditingQuiz(JSON.parse(JSON.stringify(quiz)));
                      setActiveQuestionIdx(0);
                      handleLaunchRoom();
                    }}
                    className="btn btn-emerald btn-sm"
                    style={{ flex: 1, justifyContent: 'center' }}
                  >
                    Launch Live
                  </button>
                  <button
                    onClick={() => handleDeleteQuiz(quiz.id)}
                    className="btn btn-danger btn-sm"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: HOST HISTORY & REPORTS */}
      {activeTab === 'history' && (
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a' }}>
                Hosted Quiz History
              </h2>
              <p style={{ color: '#64748b', fontSize: '0.88rem' }}>
                Review previous live rooms, participant turnouts, and podium winners.
              </p>
            </div>
            <button onClick={fetchCloudHistory} className="btn btn-outline btn-sm">
              Refresh History
            </button>
          </div>

          {historyLoading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
              Loading game history...
            </div>
          ) : gameHistory.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
              No completed games recorded yet. Launch a quiz to see reports here!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {gameHistory.map((item) => (
                <div
                  key={item.id}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: '10px',
                    padding: '16px 20px',
                    backgroundColor: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <span style={{ fontWeight: 800, fontSize: '1.1rem', color: '#0f172a', marginRight: '10px' }}>
                        {item.quizTitle}
                      </span>
                      <span className="badge badge-blue">PIN #{item.pin}</span>
                    </div>
                    <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                      {new Date(item.createdAt).toLocaleDateString()} at {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {item.totalPlayers} Players
                    </span>
                  </div>

                  {item.topRankings && item.topRankings.length > 0 && (
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
                      {item.topRankings.map((winner) => (
                        <div
                          key={winner.rank}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            backgroundColor: winner.rank === 1 ? '#fef9c3' : winner.rank === 2 ? '#f1f5f9' : '#ffedd5',
                            padding: '4px 10px',
                            borderRadius: '6px',
                            fontSize: '0.82rem',
                            fontWeight: 700
                          }}
                        >
                          <span style={{ color: '#475569' }}>#{winner.rank}</span>
                          <span style={{ color: '#0f172a' }}>{winner.name}</span>
                          <span style={{ color: '#059669' }}>({winner.score} pts)</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
