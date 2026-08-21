'use client';

import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import confetti from 'canvas-confetti';
import QRCode from 'qrcode';
import { getBackendUrl } from '@/lib/config';
import { Quiz, Question, LeaderboardEntry, RoomState } from '@/types/quiz';

const cleanText = (str: string) => {
  if (!str) return '';
  return str.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/g, '').trim();
};

const DEFAULT_QUIZZES: Quiz[] = [
  {
    id: 'quiz_tech',
    title: 'Web Technologies and Protocols',
    description: 'Modern web architecture, protocols, and distributed systems.',
    questions: [
      {
        question: 'What is the primary protocol used by Socket.io for bidirectional real-time communication?',
        timeLimit: 20,
        points: 100,
        options: ['HTTP Long Polling', 'WebSockets', 'Server-Sent Events (SSE)', 'gRPC Stream'],
        correctIndices: [1]
      },
      {
        question: 'Which of the following HTTP status codes indicate a client-side error? (Select all that apply)',
        timeLimit: 20,
        points: 100,
        options: ['401 Unauthorized', '429 Too Many Requests', '503 Service Unavailable', '404 Not Found'],
        correctIndices: [0, 1, 3]
      },
      {
        question: 'In database systems, what does a TTL index automatically perform?',
        timeLimit: 20,
        points: 100,
        options: ['Deletes expired documents', 'Encrypts storage', 'Reindexes primary keys', 'Balances shards'],
        correctIndices: [0]
      },
      {
        question: 'Which of the following is a non-blocking, event-driven JavaScript runtime?',
        timeLimit: 15,
        points: 100,
        options: ['Apache Tomcat', 'Node.js', 'Nginx Core', 'Django WSGI'],
        correctIndices: [1]
      }
    ]
  },
  {
    id: 'quiz_general',
    title: 'General Knowledge and Science',
    description: 'Engaging general trivia for team icebreakers.',
    questions: [
      {
        question: 'What is the fastest animal on land?',
        timeLimit: 15,
        points: 100,
        options: ['Cheetah', 'Pronghorn', 'Lion', 'Peregrine Falcon'],
        correctIndices: [0]
      },
      {
        question: 'Which planet in our solar system is known as the "Red Planet"?',
        timeLimit: 15,
        points: 100,
        options: ['Jupiter', 'Venus', 'Mars', 'Mercury'],
        correctIndices: [2]
      },
      {
        question: 'How many milliseconds are in one second?',
        timeLimit: 15,
        points: 100,
        options: ['100 ms', '500 ms', '1,000 ms', '10,000 ms'],
        correctIndices: [2]
      }
    ]
  },
  {
    id: 'quiz_team',
    title: 'Team Meeting Icebreaker',
    description: 'Quick questions before all-hands meetings.',
    questions: [
      {
        question: 'Which country invented the concept of coffee breaks ("Fika")?',
        timeLimit: 15,
        points: 100,
        options: ['Italy', 'Sweden', 'Brazil', 'Ethiopia'],
        correctIndices: [1]
      },
      {
        question: 'What percentage of human communication is estimated to be non-verbal?',
        timeLimit: 15,
        points: 100,
        options: ['20-30%', '40-50%', '70-93%', '99%'],
        correctIndices: [2]
      }
    ]
  }
];

export default function HostPage() {
  // Quiz Management State
  const [quizzes, setQuizzes] = useState<Quiz[]>(DEFAULT_QUIZZES);
  const [activeQuizId, setActiveQuizId] = useState<string>(DEFAULT_QUIZZES[0].id);
  const [editingQuiz, setEditingQuiz] = useState<Quiz>(DEFAULT_QUIZZES[0]);
  const [activeQuestionIdx, setActiveQuestionIdx] = useState<number>(0);
  const [editorViewMode, setEditorViewMode] = useState<'focused' | 'list'>('focused');

  // Live Room Presenter State
  const [isLive, setIsLive] = useState<boolean>(false);
  const [roomPin, setRoomPin] = useState<string>('');
  const [hostSecret, setHostSecret] = useState<string>('');
  const [hasActiveHostSession, setHasActiveHostSession] = useState<{ pin: string; hostSecret: string } | null>(null);
  const [roomState, setRoomState] = useState<RoomState>('LOBBY');
  const [players, setPlayers] = useState<Array<{ name: string; score: number; avgTimeMs?: number }>>([]);
  const [currentQIndex, setCurrentQIndex] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(20);
  const [voteCounts, setVoteCounts] = useState<number[]>([0, 0, 0, 0]);
  const [totalVotes, setTotalVotes] = useState<number>(0);
  const [isAnswerRevealed, setIsAnswerRevealed] = useState<boolean>(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const socketRef = useRef<Socket | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const questionInputRef = useRef<HTMLInputElement | null>(null);

  const handleCopyInviteLink = () => {
    if (typeof window === 'undefined' || !roomPin) return;
    const inviteUrl = `${window.location.origin}/play?pin=${roomPin}`;
    navigator.clipboard.writeText(inviteUrl);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2500);
  };

  const handleOpenQrModal = async () => {
    if (!roomPin) return;
    const joinUrl = typeof window !== 'undefined'
      ? `${window.location.origin}/play?pin=${roomPin}`
      : `http://localhost:3001/play?pin=${roomPin}`;
    try {
      const url = await QRCode.toDataURL(joinUrl, {
        width: 320,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      setQrDataUrl(url);
      setShowQrModal(true);
    } catch (err) {
      console.error('Failed to generate QR code', err);
    }
  };

  // Generate or retrieve unique host identity
  const getHostIdentity = (): string => {
    if (typeof window === 'undefined') return 'default';
    let hostId = localStorage.getItem('QUIZPULSE_HOST_ID');
    if (!hostId) {
      hostId = 'host_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
      localStorage.setItem('QUIZPULSE_HOST_ID', hostId);
    }
    return hostId;
  };

  const getQuizzesStorageKey = (hostId: string) => `QUIZPULSE_HOST_QUIZZES_${hostId}`;
  const getSessionStorageKey = (hostId: string) => `QUIZPULSE_HOST_SESSION_${hostId}`;

  // Normalize questions helper (ensures correctIndices array exists)
  const normalizeQuiz = (quiz: Quiz): Quiz => {
    return {
      ...quiz,
      title: cleanText(quiz.title),
      questions: quiz.questions.map((q) => {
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

  // Load saved quizzes and check for active host session on mount
  useEffect(() => {
    try {
      const hostId = getHostIdentity();
      
      const saved = localStorage.getItem(getQuizzesStorageKey(hostId));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map(normalizeQuiz);
          setQuizzes(normalized);
          setActiveQuizId(normalized[0].id);
          setEditingQuiz(normalized[0]);
          setActiveQuestionIdx(0);
        }
      } else {
        // First time for this host - initialize with default quizzes
        const normalizedDefaults = DEFAULT_QUIZZES.map(normalizeQuiz);
        setQuizzes(normalizedDefaults);
        setActiveQuizId(normalizedDefaults[0].id);
        setEditingQuiz(normalizedDefaults[0]);
        setActiveQuestionIdx(0);
        localStorage.setItem(getQuizzesStorageKey(hostId), JSON.stringify(normalizedDefaults));
      }

      // Check for active host session
      const hostSession = localStorage.getItem(getSessionStorageKey(hostId));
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
  }, []);

  const saveQuizzes = (updated: Quiz[]) => {
    const hostId = getHostIdentity();
    const normalized = updated.map(normalizeQuiz);
    setQuizzes(normalized);
    localStorage.setItem(getQuizzesStorageKey(hostId), JSON.stringify(normalized));
  };

  const handleSelectQuiz = (quiz: Quiz) => {
    const normalized = normalizeQuiz(quiz);
    setActiveQuizId(normalized.id);
    setEditingQuiz(JSON.parse(JSON.stringify(normalized)));
    setActiveQuestionIdx(0);
  };

  const handleCreateNewQuiz = () => {
    const newQ: Quiz = {
      id: 'quiz_' + Date.now(),
      title: 'Untitled Quiz',
      description: 'Add questions below',
      questions: [
        {
          question: 'Type question text here...',
          timeLimit: 20,
          points: 100,
          options: ['Option 1', 'Option 2', 'Option 3', 'Option 4'],
          correctIndices: [0]
        }
      ]
    };
    const updated = [newQ, ...quizzes];
    saveQuizzes(updated);
    handleSelectQuiz(newQ);
  };

  // SMART ADD QUESTION
  const handleSmartAddQuestion = (insertAfterIdx?: number) => {
    const updated = { ...editingQuiz };
    const newQuestionObj: Question = {
      question: '',
      timeLimit: 20,
      points: 100,
      options: ['Option 1', 'Option 2', 'Option 3', 'Option 4'],
      correctIndices: [0]
    };

    let targetIdx = updated.questions.length;
    if (typeof insertAfterIdx === 'number' && insertAfterIdx >= 0) {
      updated.questions.splice(insertAfterIdx + 1, 0, newQuestionObj);
      targetIdx = insertAfterIdx + 1;
    } else {
      updated.questions.push(newQuestionObj);
    }

    setEditingQuiz(updated);
    setActiveQuestionIdx(targetIdx);

    setTimeout(() => {
      if (questionInputRef.current) {
        questionInputRef.current.focus();
      }
    }, 80);
  };

  // Toggle Correct Answer Checkbox (Multi-Correct Support)
  const handleToggleCorrectOption = (qIdx: number, optIdx: number) => {
    const updated = { ...editingQuiz };
    const currentQ = updated.questions[qIdx];
    let indices = currentQ.correctIndices ? [...currentQ.correctIndices] : [0];

    if (indices.includes(optIdx)) {
      if (indices.length > 1) {
        indices = indices.filter((i) => i !== optIdx);
      } else {
        alert('Each question must have at least one correct answer.');
        return;
      }
    } else {
      indices.push(optIdx);
      indices.sort((a, b) => a - b);
    }

    currentQ.correctIndices = indices;
    setEditingQuiz(updated);
  };

  // Add Alternative / Choice to active question (Dynamic Alternatives)
  const handleAddOption = (qIdx: number) => {
    const updated = { ...editingQuiz };
    const currentQ = updated.questions[qIdx];
    if (currentQ.options.length >= 6) {
      alert('Maximum of 6 choices allowed per question.');
      return;
    }
    currentQ.options.push(`Option ${currentQ.options.length + 1}`);
    setEditingQuiz(updated);
  };

  // Remove Alternative from active question
  const handleRemoveOption = (qIdx: number, optIdx: number) => {
    const updated = { ...editingQuiz };
    const currentQ = updated.questions[qIdx];
    if (currentQ.options.length <= 2) {
      alert('Each question must have at least 2 choices.');
      return;
    }

    currentQ.options.splice(optIdx, 1);
    currentQ.correctIndices = currentQ.correctIndices
      .filter((i) => i !== optIdx)
      .map((i) => (i > optIdx ? i - 1 : i));

    if (currentQ.correctIndices.length === 0) {
      currentQ.correctIndices = [0];
    }

    setEditingQuiz(updated);
  };

  const handleDuplicateQuestion = (index: number) => {
    const target = editingQuiz.questions[index];
    if (!target) return;

    const copy: Question = JSON.parse(JSON.stringify(target));
    copy.question = `${copy.question} (Copy)`;

    const updated = { ...editingQuiz };
    updated.questions.splice(index + 1, 0, copy);
    setEditingQuiz(updated);
    setActiveQuestionIdx(index + 1);
  };

  const handleDeleteQuestion = (index: number) => {
    if (editingQuiz.questions.length <= 1) {
      alert('A quiz must contain at least one question.');
      return;
    }
    const updated = { ...editingQuiz };
    updated.questions.splice(index, 1);
    const nextActive = Math.min(activeQuestionIdx, updated.questions.length - 1);
    setEditingQuiz(updated);
    setActiveQuestionIdx(nextActive);
  };

  const handleMoveQuestion = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= editingQuiz.questions.length) return;
    const updated = { ...editingQuiz };
    const [moved] = updated.questions.splice(fromIdx, 1);
    updated.questions.splice(toIdx, 0, moved);
    setEditingQuiz(updated);
    setActiveQuestionIdx(toIdx);
  };

  const handleSaveQuiz = () => {
    const updated = quizzes.map((q) => (q.id === editingQuiz.id ? editingQuiz : q));
    saveQuizzes(updated);
    alert('Quiz saved successfully.');
  };

  // Attach common socket event listeners for Host
  const setupSocketListeners = (socket: Socket) => {
    socket.on('player_joined', (data: { players: Array<{ name: string; score: number; avgTimeMs?: number }> }) => {
      setPlayers(data.players);
    });

    socket.on('player_left', (data: { players: Array<{ name: string; score: number; avgTimeMs?: number }> }) => {
      setPlayers(data.players);
    });

    socket.on('player_rejoined', (data: { players: Array<{ name: string; score: number; avgTimeMs?: number }> }) => {
      setPlayers(data.players);
    });

    socket.on('live_vote_update', (data: { voteCounts: number[]; totalVotes: number }) => {
      setVoteCounts(data.voteCounts);
      setTotalVotes(data.totalVotes);
    });

    socket.on('leaderboard_update', (data: { leaderboard: LeaderboardEntry[] }) => {
      setLeaderboard(data.leaderboard);
      setRoomState('LEADERBOARD');
    });

    socket.on('quiz_finished', (data: { leaderboard: LeaderboardEntry[] }) => {
      setLeaderboard(data.leaderboard);
      setRoomState('FINISHED');
      localStorage.removeItem(getSessionStorageKey(getHostIdentity()));
      setHasActiveHostSession(null);
      confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 } });
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });
  };

  // Launch Live Room
  const handleLaunchRoom = () => {
    if (editingQuiz.questions.length === 0) {
      alert('Please add at least one question before launching.');
      return;
    }

    if (socketRef.current) {
      socketRef.current.disconnect();
    }

    const backendUrl = getBackendUrl();
    const socket = io(backendUrl, { transports: ['polling', 'websocket'], reconnection: true, reconnectionAttempts: 5, timeout: 10000 });
    socketRef.current = socket;

    socket.on('connect', () => {
      setIsConnected(true);
      console.log('Connected to backend:', socket.id);
      socket.emit('host_create_room', { quiz: editingQuiz });
    });

    socket.on('room_created', (data: { pin: string; hostSecret?: string }) => {
      setRoomPin(data.pin);
      if (data.hostSecret) {
        setHostSecret(data.hostSecret);
        localStorage.setItem(getSessionStorageKey(getHostIdentity()), JSON.stringify({ pin: data.pin, hostSecret: data.hostSecret }));
        setHasActiveHostSession({ pin: data.pin, hostSecret: data.hostSecret });
      }
      setIsLive(true);
      setRoomState('LOBBY');
      setCurrentQIndex(0);
      setPlayers([]);
    });

    setupSocketListeners(socket);
  };

  // Reconnect / Restore Active Live Room
  const handleReconnectRoom = (pin: string, secret: string) => {
    if (socketRef.current) {
      socketRef.current.disconnect();
    }

    const backendUrl = getBackendUrl();
    const socket = io(backendUrl, { transports: ['polling', 'websocket'], reconnection: true, reconnectionAttempts: 5, timeout: 10000 });
    socketRef.current = socket;

    socket.on('connect', () => {
      setIsConnected(true);
      console.log('[Host] Attempting to reclaim Room #', pin);
      socket.emit('host_reconnect_room', { pin, hostSecret: secret });
    });

    socket.on('host_reconnect_success', (data: {
      pin: string;
      hostSecret: string;
      quiz: Quiz;
      state: RoomState;
      currentQuestionIndex: number;
      currentPoints: number;
      correctIndices: number[];
      timeLimit: number;
      remainingTime: number;
      voteCounts: number[];
      totalVotes: number;
      players: Array<{ name: string; score: number; avgTimeMs?: number }>;
      leaderboard: LeaderboardEntry[];
    }) => {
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
      localStorage.setItem(getSessionStorageKey(getHostIdentity()), JSON.stringify({ pin: data.pin, hostSecret: data.hostSecret }));
      setHasActiveHostSession({ pin: data.pin, hostSecret: data.hostSecret });
    });

    socket.on('host_reconnect_error', () => {
      localStorage.removeItem(getSessionStorageKey(getHostIdentity()));
      setHasActiveHostSession(null);
      setIsLive(false);
    });

    setupSocketListeners(socket);
  };

  // Start Question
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
      points: q.points || 100,
      correctIndices: q.correctIndices || [0],
      timeLimit: q.timeLimit || 20
    });

    if (timerRef.current) clearInterval(timerRef.current);
    let remaining = q.timeLimit || 20;

    timerRef.current = setInterval(() => {
      remaining -= 1;
      setTimeLeft(remaining);
      if (remaining <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        handleLockAnswers();
      }
    }, 1000);
  };

  const handleLockAnswers = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!socketRef.current) return;
    setRoomState('ANSWERS_LOCKED');
    socketRef.current.emit('host_lock_answers', { pin: roomPin });
  };

  const handleRevealAnswer = () => {
    if (!socketRef.current) return;
    const q = editingQuiz.questions[currentQIndex];
    setIsAnswerRevealed(true);
    setRoomState('ANSWER_REVEALED');
    socketRef.current.emit('host_reveal_correct_answer', {
      pin: roomPin,
      correctIndices: q.correctIndices || [0]
    });
  };

  const handleShowLeaderboard = () => {
    if (!socketRef.current) return;
    socketRef.current.emit('host_request_leaderboard', { pin: roomPin });
  };

  const handleNextQuestion = () => {
    if (currentQIndex + 1 < editingQuiz.questions.length) {
      handleStartQuestion(currentQIndex + 1);
    } else {
      handleFinishQuiz();
    }
  };

  const handleFinishQuiz = () => {
    if (!socketRef.current) return;
    socketRef.current.emit('host_finish_quiz', { pin: roomPin });
  };

  const handleEndRoom = () => {
    if (socketRef.current) {
      socketRef.current.emit('host_end_room', { pin: roomPin, hostSecret });
      socketRef.current.disconnect();
    }
    if (timerRef.current) clearInterval(timerRef.current);
    localStorage.removeItem(getSessionStorageKey(getHostIdentity()));
    setHasActiveHostSession(null);
    setIsLive(false);
  };

  // ----------------------------------------------------
  // RENDER: LIVE PRESENTER VIEW
  // ----------------------------------------------------
  if (isLive) {
    const currentQ = editingQuiz.questions[currentQIndex];
    const correctIndices = currentQ?.correctIndices || [0];

    return (
      <div className="container-responsive" style={{ maxWidth: '980px', margin: '20px auto', padding: '0 16px' }}>
        {/* Presenter Top Bar */}
        <div className="card" style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          padding: '14px 20px',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{ color: '#64748b', fontWeight: 600, fontSize: '0.9rem' }}>Join with PIN:</span>
            <span style={{
              fontSize: '1.5rem',
              fontWeight: 800,
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              color: '#1d4ed8',
              padding: '3px 12px',
              borderRadius: '6px',
              letterSpacing: '1px'
            }}>
              #{roomPin}
            </span>

            <button
              onClick={handleCopyInviteLink}
              className="btn btn-outline btn-sm"
              style={{
                borderColor: isCopied ? '#059669' : '#e2e8f0',
                backgroundColor: isCopied ? '#ecfdf5' : '#ffffff',
                color: isCopied ? '#047857' : '#0f172a',
                padding: '5px 12px',
                fontSize: '0.82rem',
                fontWeight: 600
              }}
              title="Copy direct invite link to clipboard"
            >
              {isCopied ? '✓ Link Copied' : 'Copy Link'}
            </button>

            <button
              onClick={handleOpenQrModal}
              className="btn btn-outline btn-sm"
              style={{
                padding: '5px 12px',
                fontSize: '0.82rem',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
              title="Show QR code for participants to scan and join"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7"></rect>
                <rect x="14" y="3" width="7" height="7"></rect>
                <rect x="14" y="14" width="7" height="7"></rect>
                <rect x="3" y="14" width="7" height="7"></rect>
              </svg>
              QR Code
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span className="badge badge-green">
              {players.length} Player{players.length !== 1 ? 's' : ''}
            </span>
            <button onClick={handleEndRoom} className="btn btn-danger btn-sm">
              End Room
            </button>
          </div>
        </div>

        {/* 1. LOBBY VIEW */}
        {roomState === 'LOBBY' && (
          <div className="card" style={{ textAlign: 'center', padding: '44px 24px' }}>
            <h2 style={{ fontSize: '1.8rem', marginBottom: '8px', fontWeight: 800, color: '#0f172a' }}>{editingQuiz.title}</h2>
            <p style={{ color: '#64748b', fontSize: '1rem', marginBottom: '18px' }}>
              Waiting for participants to join with PIN <b>#{roomPin}</b>...
            </p>

            {/* Direct Shareable Invite Box */}
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '8px 16px',
              marginBottom: '28px',
              maxWidth: '100%',
              flexWrap: 'wrap'
            }}>
              <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Direct Link:</span>
              <code style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f172a' }}>
                {typeof window !== 'undefined' ? `${window.location.origin}/play?pin=${roomPin}` : `/play?pin=${roomPin}`}
              </code>
              <button
                onClick={handleCopyInviteLink}
                className="btn btn-primary btn-sm"
                style={{
                  backgroundColor: isCopied ? '#059669' : '#0f172a',
                  borderColor: isCopied ? '#059669' : '#0f172a',
                  fontSize: '0.8rem',
                  padding: '5px 12px'
                }}
              >
                {isCopied ? '✓ Copied!' : 'Copy Link'}
              </button>
              <button
                onClick={handleOpenQrModal}
                className="btn btn-outline btn-sm"
                style={{
                  fontSize: '0.8rem',
                  padding: '5px 12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7"></rect>
                  <rect x="14" y="3" width="7" height="7"></rect>
                  <rect x="14" y="14" width="7" height="7"></rect>
                  <rect x="3" y="14" width="7" height="7"></rect>
                </svg>
                Show QR Code
              </button>
            </div>

            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '8px',
              justifyContent: 'center',
              maxWidth: '560px',
              margin: '0 auto 36px'
            }}>
              {players.length === 0 ? (
                <div style={{ color: '#94a3b8', fontSize: '0.9rem' }}>No participants connected yet</div>
              ) : (
                players.map((p, idx) => (
                  <span key={idx} className="badge badge-blue" style={{ fontSize: '0.85rem', padding: '6px 12px' }}>
                    {p.name}
                  </span>
                ))
              )}
            </div>

            <button onClick={() => handleStartQuestion(0)} className="btn btn-primary btn-lg">
              Start Quiz (Question 1 of {editingQuiz.questions.length}) &rarr;
            </button>
          </div>
        )}

        {/* 2. ACTIVE / LOCKED / REVEALED QUESTION VIEW */}
        {(roomState === 'QUESTION_ACTIVE' || roomState === 'ANSWERS_LOCKED' || roomState === 'ANSWER_REVEALED') && currentQ && (
          <div className="card" style={{ padding: '32px 28px' }}>
            {/* Header / Timer / Points */}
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
                    Multi-Choice Correct
                  </span>
                )}
              </div>

              <div style={{
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                border: '3px solid #16a34a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.25rem',
                fontWeight: 800,
                color: '#15803d'
              }}>
                {timeLeft}s
              </div>

              <span className="badge badge-green">
                {totalVotes} / {players.length} Voted
              </span>
            </div>

            {/* Question Text */}
            <h2 style={{ fontSize: '1.6rem', textAlign: 'center', marginBottom: '28px', color: '#0f172a', fontWeight: 700 }}>
              {currentQ.question}
            </h2>

            {/* Option Vote Bar Cards (Auto-fitting grid based on options count) */}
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
                      border: isCorrect ? '2px solid #16a34a' : '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '14px 16px',
                      backgroundColor: isCorrect ? '#f0fdf4' : '#ffffff',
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
                      backgroundColor: isCorrect ? 'rgba(22, 163, 74, 0.15)' : 'rgba(226, 232, 240, 0.6)',
                      transition: 'width 0.35s ease'
                    }} />

                    <div style={{ position: 'relative', zIndex: 2 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                        <span style={{
                          backgroundColor: bgColors[idx % bgColors.length],
                          color: 'white',
                          width: '24px',
                          height: '24px',
                          borderRadius: '4px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.8rem',
                          fontWeight: 800
                        }}>
                          {labels[idx]}
                        </span>
                        <span>{opt}</span>
                        {isCorrect && <span style={{ color: '#16a34a', marginLeft: 'auto', fontSize: '0.85rem' }}>Correct</span>}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', color: '#64748b', fontSize: '0.85rem', fontWeight: 600 }}>
                        <span>{votes} response{votes !== 1 ? 's' : ''}</span>
                        <span>{pct}%</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Presenter Controls */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: '12px' }}>
              {roomState === 'QUESTION_ACTIVE' && (
                <button onClick={handleLockAnswers} className="btn btn-outline btn-lg">
                  Lock Answers
                </button>
              )}

              {roomState === 'ANSWERS_LOCKED' && !isAnswerRevealed && (
                <button onClick={handleRevealAnswer} className="btn btn-primary btn-lg">
                  Reveal Correct Answer{correctIndices.length > 1 ? 's' : ''}
                </button>
              )}

              {isAnswerRevealed && (
                <button onClick={handleShowLeaderboard} className="btn btn-dark btn-lg">
                  Show Leaderboard &rarr;
                </button>
              )}
            </div>
          </div>
        )}

        {/* 3. LEADERBOARD VIEW WITH AVERAGE SPEED */}
        {roomState === 'LEADERBOARD' && (
          <div className="card" style={{ padding: '36px 28px', textAlign: 'center' }}>
            <h2 style={{ fontSize: '1.8rem', marginBottom: '6px', fontWeight: 800, color: '#0f172a' }}>Leaderboard</h2>
            <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: '24px' }}>Ranked by total score and average answer speed</p>

            <div style={{ maxWidth: '540px', margin: '0 auto 30px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {leaderboard.slice(0, 10).map((entry, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 18px',
                    backgroundColor: idx === 0 ? '#f0fdf4' : '#ffffff',
                    border: idx === 0 ? '1px solid #86efac' : '1px solid #e2e8f0',
                    borderRadius: '8px',
                    fontSize: '0.95rem'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ color: '#64748b', fontSize: '0.85rem', fontWeight: 700 }}>#{idx + 1}</span>
                    <span style={{ color: '#0f172a', fontWeight: 700 }}>{entry.name}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {entry.avgTimeMs ? (
                      <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        {(entry.avgTimeMs / 1000).toFixed(1)}s avg
                      </span>
                    ) : null}
                    <span style={{ color: '#16a34a', fontWeight: 800 }}>{entry.score.toLocaleString()} pts</span>
                  </div>
                </div>
              ))}
            </div>

            <button onClick={handleNextQuestion} className="btn btn-primary btn-lg">
              {currentQIndex + 1 < editingQuiz.questions.length
                ? `Next Question (${currentQIndex + 2} of ${editingQuiz.questions.length}) →`
                : 'Final Results →'}
            </button>
          </div>
        )}

        {/* 4. FINAL RESULTS PODIUM */}
        {roomState === 'FINISHED' && (
          <div className="card" style={{ padding: '44px 20px', textAlign: 'center' }}>
            <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '8px', color: '#0f172a' }}>Quiz Completed</h1>
            <p style={{ color: '#64748b', fontSize: '0.95rem', marginBottom: '28px' }}>
              Top podium finishers:
            </p>

            <div style={{ maxWidth: '480px', margin: '0 auto 32px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {leaderboard.slice(0, 3).map((entry, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '16px',
                    borderRadius: '8px',
                    backgroundColor: idx === 0 ? '#f0fdf4' : '#ffffff',
                    border: idx === 0 ? '2px solid #16a34a' : '1px solid #e2e8f0',
                    fontSize: '1.05rem',
                    fontWeight: 700,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span>{idx === 0 ? '1st Place' : idx === 1 ? '2nd Place' : '3rd Place'}: {entry.name}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    {entry.avgTimeMs ? (
                      <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        {(entry.avgTimeMs / 1000).toFixed(1)}s avg
                      </span>
                    ) : null}
                    <span style={{ color: '#16a34a', fontWeight: 800 }}>{entry.score.toLocaleString()} pts</span>
                  </div>
                </div>
              ))}
            </div>

            <button onClick={handleEndRoom} className="btn btn-primary btn-lg">
              Back to Dashboard
            </button>
          </div>
        )}

        {/* ================= QR CODE JOIN MODAL ================= */}
        {showQrModal && (
          <div
            className="modal-backdrop"
            onClick={() => setShowQrModal(false)}
          >
            <div
              className="modal-card"
              onClick={(e) => e.stopPropagation()}
              style={{ textAlign: 'center' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="badge badge-green">SCAN TO JOIN</span>
                  <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>Room #{roomPin}</span>
                </div>
                <button
                  onClick={() => setShowQrModal(false)}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '1.3rem',
                    cursor: 'pointer',
                    color: '#64748b',
                    padding: '2px 8px',
                    borderRadius: '4px'
                  }}
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              {qrDataUrl ? (
                <div style={{
                  backgroundColor: '#ffffff',
                  padding: '18px',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  display: 'inline-block',
                  marginBottom: '16px',
                  boxShadow: '0 4px 14px rgba(15,23,42,0.06)'
                }}>
                  <img
                    src={qrDataUrl}
                    alt={`QR Code to join Room #${roomPin}`}
                    style={{ width: '240px', height: '240px', display: 'block', margin: '0 auto' }}
                  />
                </div>
              ) : (
                <div style={{ padding: '40px', color: '#94a3b8' }}>Generating QR Code...</div>
              )}

              <p style={{ color: '#475569', fontSize: '0.92rem', marginBottom: '20px', fontWeight: 500 }}>
                Scan with any smartphone camera to open and join immediately.
              </p>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                <button
                  onClick={handleCopyInviteLink}
                  className="btn btn-outline"
                  style={{ flex: 1, justifyContent: 'center' }}
                >
                  {isCopied ? '✓ Link Copied!' : 'Copy Direct Link'}
                </button>
                <button
                  onClick={() => setShowQrModal(false)}
                  className="btn btn-primary"
                  style={{ flex: 1, justifyContent: 'center' }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ----------------------------------------------------
  // RENDER: QUIZ BUILDER & MANAGEMENT MODE
  // ----------------------------------------------------
  const activeQuestion = editingQuiz.questions[activeQuestionIdx] || editingQuiz.questions[0];
  const activeCorrectIndices = activeQuestion?.correctIndices || [0];

  return (
    <div className="container-responsive" style={{ maxWidth: '1100px', margin: '24px auto', padding: '0 16px' }}>
      {/* Active Room Resume Banner */}
      {hasActiveHostSession && !isLive && (
        <div style={{
          backgroundColor: '#eff6ff',
          border: '1px solid #bfdbfe',
          borderRadius: '8px',
          padding: '14px 18px',
          marginBottom: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div>
            <div style={{ fontWeight: 800, color: '#1d4ed8', fontSize: '1rem', marginBottom: '2px' }}>
              Active Room #{hasActiveHostSession.pin} is Running
            </div>
            <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
              You have an active presenter room with participants. Click Resume to take control.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => handleReconnectRoom(hasActiveHostSession.pin, hasActiveHostSession.hostSecret)}
              className="btn btn-primary btn-sm"
              style={{ fontWeight: 700 }}
            >
              Resume Room #{hasActiveHostSession.pin} &rarr;
            </button>
            <button
              onClick={() => {
                localStorage.removeItem(getSessionStorageKey(getHostIdentity()));
                setHasActiveHostSession(null);
              }}
              className="btn btn-outline btn-sm"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="host-builder-grid">
        {/* Left Sidebar: Quiz Library */}
        <div className="card" style={{ padding: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <h3 style={{ fontSize: '0.95rem', color: '#0f172a', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              My Quizzes
            </h3>
            <button onClick={handleCreateNewQuiz} className="btn btn-primary btn-sm" style={{ padding: '4px 10px' }}>
              + New
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {quizzes.map((q) => (
              <div
                key={q.id}
                onClick={() => handleSelectQuiz(q)}
                style={{
                  padding: '10px 12px',
                  borderRadius: '6px',
                  border: activeQuizId === q.id ? '1px solid #16a34a' : '1px solid #e2e8f0',
                  backgroundColor: activeQuizId === q.id ? '#f0fdf4' : '#ffffff',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.85rem', color: activeQuizId === q.id ? '#15803d' : '#0f172a', marginBottom: '2px' }}>
                  {cleanText(q.title)}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  {q.questions.length} Question{q.questions.length !== 1 ? 's' : ''}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Area: Interactive Focused Quiz Editor */}
        <div className="card" style={{ padding: '24px', minWidth: 0, overflow: 'hidden' }}>
          {/* Header Actions */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '20px',
            borderBottom: '1px solid #e2e8f0',
            paddingBottom: '16px',
            gap: '12px'
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <input
                type="text"
                value={cleanText(editingQuiz.title)}
                onChange={(e) => setEditingQuiz({ ...editingQuiz, title: e.target.value })}
                style={{
                  fontSize: '1.3rem',
                  fontWeight: 700,
                  color: '#0f172a',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '6px 10px',
                  width: '100%',
                  backgroundColor: '#ffffff'
                }}
                placeholder="Quiz Title"
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
              <button onClick={handleSaveQuiz} className="btn btn-outline btn-sm">
                Save
              </button>
              <button onClick={handleLaunchRoom} className="btn btn-primary btn-sm">
                Launch Room
              </button>
            </div>
          </div>

          {/* ================= SMART QUESTION SLIDE STRIP ================= */}
          <div style={{ marginBottom: '18px', maxWidth: '100%', minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Questions ({editingQuiz.questions.length})
              </span>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  onClick={() => setEditorViewMode('focused')}
                  style={{
                    padding: '3px 8px',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    backgroundColor: editorViewMode === 'focused' ? '#0f172a' : '#ffffff',
                    color: editorViewMode === 'focused' ? '#ffffff' : '#475569',
                    cursor: 'pointer'
                  }}
                >
                  Slide View
                </button>
                <button
                  onClick={() => setEditorViewMode('list')}
                  style={{
                    padding: '3px 8px',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    backgroundColor: editorViewMode === 'list' ? '#0f172a' : '#ffffff',
                    color: editorViewMode === 'list' ? '#ffffff' : '#475569',
                    cursor: 'pointer'
                  }}
                >
                  List View
                </button>
              </div>
            </div>

            {/* Compact Horizontal Scrollable Numbered Strip */}
            <div style={{
              display: 'flex',
              gap: '6px',
              overflowX: 'auto',
              maxWidth: '100%',
              width: '100%',
              padding: '2px 0 8px',
              alignItems: 'center',
              boxSizing: 'border-box'
            }}>
              {editingQuiz.questions.map((_, idx) => {
                const isActive = activeQuestionIdx === idx;
                return (
                  <button
                    key={idx}
                    onClick={() => setActiveQuestionIdx(idx)}
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '6px',
                      border: isActive ? '2px solid #16a34a' : '1px solid #cbd5e1',
                      backgroundColor: isActive ? '#16a34a' : '#ffffff',
                      color: isActive ? '#ffffff' : '#0f172a',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                      transition: 'all 0.15s ease'
                    }}
                    title={`Question ${idx + 1}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}

              <button
                onClick={() => handleSmartAddQuestion()}
                className="btn btn-outline btn-sm"
                style={{
                  height: '32px',
                  padding: '0 10px',
                  borderRadius: '6px',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  flexShrink: 0
                }}
                title="Add new question"
              >
                + Add
              </button>
            </div>
          </div>

          {/* ================= MODE A: FOCUSED SINGLE QUESTION EDITOR ================= */}
          {editorViewMode === 'focused' && activeQuestion && (
            <div style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '18px',
              minWidth: 0
            }}>
              {/* Question Top Controls: Timer & Custom Points */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '14px',
                flexWrap: 'wrap',
                gap: '8px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="badge badge-blue" style={{ fontSize: '0.8rem', padding: '4px 8px' }}>
                    Question {activeQuestionIdx + 1} of {editingQuiz.questions.length}
                  </span>

                  {/* Custom Points Picker */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Points:</label>
                    <select
                      value={activeQuestion.points || 100}
                      onChange={(e) => {
                        const updated = { ...editingQuiz };
                        updated.questions[activeQuestionIdx].points = parseInt(e.target.value);
                        setEditingQuiz(updated);
                      }}
                      style={{ padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.8rem', fontWeight: 600, color: '#15803d' }}
                    >
                      <option value="50">50 pts</option>
                      <option value="100">100 pts (Standard)</option>
                      <option value="150">150 pts</option>
                      <option value="200">200 pts (Double)</option>
                      <option value="300">300 pts (Bonus)</option>
                    </select>
                  </div>

                  {/* Timer Picker */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Timer:</label>
                    <select
                      value={activeQuestion.timeLimit || 20}
                      onChange={(e) => {
                        const updated = { ...editingQuiz };
                        updated.questions[activeQuestionIdx].timeLimit = parseInt(e.target.value);
                        setEditingQuiz(updated);
                      }}
                      style={{ padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                    >
                      <option value="10">10s</option>
                      <option value="15">15s</option>
                      <option value="20">20s</option>
                      <option value="30">30s</option>
                      <option value="60">60s</option>
                    </select>
                  </div>
                </div>

                {/* Quick Actions */}
                <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                  <button
                    onClick={() => handleMoveQuestion(activeQuestionIdx, activeQuestionIdx - 1)}
                    disabled={activeQuestionIdx === 0}
                    className="btn btn-outline btn-sm"
                    style={{ padding: '3px 8px', fontSize: '0.75rem' }}
                  >
                    Prev
                  </button>
                  <button
                    onClick={() => handleMoveQuestion(activeQuestionIdx, activeQuestionIdx + 1)}
                    disabled={activeQuestionIdx === editingQuiz.questions.length - 1}
                    className="btn btn-outline btn-sm"
                    style={{ padding: '3px 8px', fontSize: '0.75rem' }}
                  >
                    Next
                  </button>
                  <button
                    onClick={() => handleDuplicateQuestion(activeQuestionIdx)}
                    className="btn btn-outline btn-sm"
                    style={{ padding: '3px 8px', fontSize: '0.75rem' }}
                  >
                    Duplicate
                  </button>
                  <button
                    onClick={() => handleDeleteQuestion(activeQuestionIdx)}
                    className="btn btn-danger btn-sm"
                    style={{ padding: '3px 8px', fontSize: '0.75rem' }}
                  >
                    Delete
                  </button>
                </div>
              </div>

              {/* Question Input */}
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label" style={{ fontSize: '0.85rem' }}>Question</label>
                <input
                  ref={questionInputRef}
                  type="text"
                  className="form-control"
                  style={{
                    fontSize: '0.95rem',
                    fontWeight: 600,
                    padding: '8px 12px'
                  }}
                  value={activeQuestion.question}
                  onChange={(e) => {
                    const updated = { ...editingQuiz };
                    updated.questions[activeQuestionIdx].question = e.target.value;
                    setEditingQuiz(updated);
                  }}
                  placeholder="Enter question text..."
                  autoFocus
                />
              </div>

              {/* Dynamic Answer Choices Grid with Multi-Correct Checkboxes */}
              <div style={{ marginBottom: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem', margin: 0 }}>
                    Choices ({activeQuestion.options.length}) — Checkbox toggles correct answer(s)
                  </label>

                  {activeQuestion.options.length < 6 && (
                    <button
                      onClick={() => handleAddOption(activeQuestionIdx)}
                      className="btn btn-outline btn-sm"
                      style={{ padding: '2px 8px', fontSize: '0.75rem' }}
                    >
                      + Add Choice
                    </button>
                  )}
                </div>

                <div className="presenter-options-grid" style={{ gap: '10px', marginBottom: '10px' }}>
                  {activeQuestion.options.map((opt, optIdx) => {
                    const isCorrect = activeCorrectIndices.includes(optIdx);
                    const bgColors = ['#e11d48', '#2563eb', '#d97706', '#059669', '#7c3aed', '#0891b2'];
                    const labels = ['A', 'B', 'C', 'D', 'E', 'F'];

                    return (
                      <div
                        key={optIdx}
                        onClick={() => handleToggleCorrectOption(activeQuestionIdx, optIdx)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          backgroundColor: isCorrect ? '#f0fdf4' : '#ffffff',
                          padding: '6px 10px',
                          border: isCorrect ? '2px solid #16a34a' : '1px solid #cbd5e1',
                          borderRadius: '6px',
                          cursor: 'pointer'
                        }}
                      >
                        <span style={{
                          backgroundColor: bgColors[optIdx % bgColors.length],
                          color: 'white',
                          width: '20px',
                          height: '20px',
                          borderRadius: '3px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.75rem',
                          fontWeight: 800,
                          flexShrink: 0
                        }}>
                          {labels[optIdx]}
                        </span>

                        <input
                          type="checkbox"
                          checked={isCorrect}
                          onChange={() => handleToggleCorrectOption(activeQuestionIdx, optIdx)}
                          onClick={(e) => e.stopPropagation()}
                          style={{ width: '15px', height: '15px', cursor: 'pointer', accentColor: '#16a34a' }}
                          title="Toggle correct answer"
                        />

                        <input
                          type="text"
                          style={{
                            border: 'none',
                            outline: 'none',
                            width: '100%',
                            fontSize: '0.85rem',
                            fontWeight: isCorrect ? 600 : 400,
                            backgroundColor: 'transparent'
                          }}
                          value={opt}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const updated = { ...editingQuiz };
                            updated.questions[activeQuestionIdx].options[optIdx] = e.target.value;
                            setEditingQuiz(updated);
                          }}
                          placeholder={`Choice ${optIdx + 1}`}
                        />

                        {activeQuestion.options.length > 2 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveOption(activeQuestionIdx, optIdx);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#94a3b8',
                              cursor: 'pointer',
                              fontSize: '0.8rem',
                              padding: '0 2px'
                            }}
                            title="Remove choice"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Bar */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px', borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
                <button
                  onClick={() => handleSmartAddQuestion(activeQuestionIdx)}
                  className="btn btn-primary btn-sm"
                >
                  + Add Next Question &rarr;
                </button>
              </div>
            </div>
          )}

          {/* ================= MODE B: FULL LIST VIEW ================= */}
          {editorViewMode === 'list' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
              {editingQuiz.questions.map((q, qIdx) => {
                const qCorrectIndices = q.correctIndices || [0];
                return (
                  <div key={qIdx} style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '14px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <span className="badge badge-blue">Question {qIdx + 1}</span>
                        <span className="badge badge-green">{q.points || 1000} pts</span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <label style={{ fontSize: '0.75rem', color: '#64748b' }}>Time:</label>
                        <select
                          value={q.timeLimit || 20}
                          onChange={(e) => {
                            const updated = { ...editingQuiz };
                            updated.questions[qIdx].timeLimit = parseInt(e.target.value);
                            setEditingQuiz(updated);
                          }}
                          style={{ padding: '2px 4px', borderRadius: '3px', border: '1px solid #cbd5e1', fontSize: '0.75rem' }}
                        >
                          <option value="10">10s</option>
                          <option value="15">15s</option>
                          <option value="20">20s</option>
                          <option value="30">30s</option>
                          <option value="60">60s</option>
                        </select>

                        <button
                          onClick={() => handleDeleteQuestion(qIdx)}
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontWeight: 600, fontSize: '0.8rem' }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      className="form-control"
                      style={{ marginBottom: '10px', fontSize: '0.9rem' }}
                      value={q.question}
                      onChange={(e) => {
                        const updated = { ...editingQuiz };
                        updated.questions[qIdx].question = e.target.value;
                        setEditingQuiz(updated);
                      }}
                      placeholder="Enter question text..."
                    />

                    {/* Choices in List View */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      {q.options.map((opt, optIdx) => (
                        <div
                          key={optIdx}
                          onClick={() => handleToggleCorrectOption(qIdx, optIdx)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            backgroundColor: 'white',
                            padding: '4px 8px',
                            border: qCorrectIndices.includes(optIdx) ? '2px solid #16a34a' : '1px solid #cbd5e1',
                            borderRadius: '4px',
                            cursor: 'pointer'
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={qCorrectIndices.includes(optIdx)}
                            onChange={() => handleToggleCorrectOption(qIdx, optIdx)}
                            onClick={(e) => e.stopPropagation()}
                          />
                          <input
                            type="text"
                            style={{ border: 'none', outline: 'none', width: '100%', fontSize: '0.8rem' }}
                            value={opt}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const updated = { ...editingQuiz };
                              updated.questions[qIdx].options[optIdx] = e.target.value;
                              setEditingQuiz(updated);
                            }}
                            placeholder={`Option ${optIdx + 1}`}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              <button onClick={() => handleSmartAddQuestion()} className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>
                + Add Another Question
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
