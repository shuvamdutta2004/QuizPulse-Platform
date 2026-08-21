'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import confetti from 'canvas-confetti';
import { getBackendUrl } from '@/lib/config';
import { LeaderboardEntry } from '@/types/quiz';

function PlayGameContent() {
  const searchParams = useSearchParams();
  const initialPin = searchParams.get('pin') || '';
  const initialName = searchParams.get('name') || '';

  const [pin, setPin] = useState(initialPin);
  const [name, setName] = useState(initialName);
  const [isJoined, setIsJoined] = useState(false);
  const [score, setScore] = useState(0);
  const [rank, setRank] = useState<number | null>(null);
  const [myAvgSpeedMs, setMyAvgSpeedMs] = useState<number | null>(null);
  const [isHostDisconnected, setIsHostDisconnected] = useState(false);

  // Play Screens: 'JOIN' | 'LOBBY' | 'QUESTION' | 'FEEDBACK' | 'FINISHED'
  const [playState, setPlayState] = useState<'JOIN' | 'LOBBY' | 'QUESTION' | 'TIMEOUT' | 'FEEDBACK' | 'FINISHED'>('JOIN');

  // Active Question State
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [totalQuestions, setTotalQuestions] = useState(1);
  const [questionText, setQuestionText] = useState('');
  const [questionPoints, setQuestionPoints] = useState(100);
  const [options, setOptions] = useState<string[]>([]);
  const [isMultiCorrect, setIsMultiCorrect] = useState(false);
  const [selectedOptions, setSelectedOptions] = useState<number[]>([]);
  const [isAnswerSubmitted, setIsAnswerSubmitted] = useState(false);
  const [timeLeft, setTimeLeft] = useState(20);
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    noAnswer?: boolean;
    points: number;
    hasWrongAnswer?: boolean;
    correctSelectedCount?: number;
    totalCorrectInQuestion?: number;
    timeMs: number;
  } | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const questionStartTimeRef = useRef<number>(Date.now());
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const selectedOptionsRef = useRef<number[]>([]);

  // Keep selectedOptionsRef in sync for auto-submit on timeout
  useEffect(() => {
    selectedOptionsRef.current = selectedOptions;
  }, [selectedOptions]);

  useEffect(() => {
    if (initialPin && initialName) {
      connectAndJoin(initialPin, initialName);
    }
    return () => {
      if (socketRef.current) socketRef.current.disconnect();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const connectAndJoin = (pinToJoin: string, nameToJoin: string) => {
    const backendUrl = getBackendUrl();
    const socket = io(backendUrl, { transports: ['polling', 'websocket'], reconnection: true, reconnectionAttempts: 5, timeout: 10000 });
    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('Player connected:', socket.id);
      socket.emit('player_join_room', {
        pin: pinToJoin.trim(),
        name: nameToJoin.trim()
      });
    });

    socket.on('join_success', (data: { pin: string; name: string; quizTitle?: string; state?: string; score?: number; isRejoin?: boolean }) => {
      setIsJoined(true);
      setPin(pinToJoin);
      setName(nameToJoin);
      if (data.score) setScore(data.score);
      // _sendCurrentStateToPlayer on backend fires the correct follow-up event;
      // default to LOBBY — it will be overridden by the incoming state event.
      setPlayState('LOBBY');
    });

    socket.on('join_error', (data: { message: string }) => {
      alert(data.message || 'Could not join room.');
      setPlayState('JOIN');
    });

    socket.on('question_started', (data: {
      questionIndex: number;
      totalQuestions: number;
      question: string;
      options: string[];
      timeLimit: number;
      points?: number;
      correctCount?: number;
    }) => {
      setCurrentQIndex(data.questionIndex);
      setTotalQuestions(data.totalQuestions);
      setQuestionText(data.question);
      setQuestionPoints(data.points || 100);
      setOptions(data.options || []);
      setIsMultiCorrect((data.correctCount || 1) > 1);
      setSelectedOptions([]);
      setIsAnswerSubmitted(false);
      setFeedback(null);
      setTimeLeft(data.timeLimit || 20);
      setPlayState('QUESTION');
      questionStartTimeRef.current = Date.now();

      // Countdown
      if (timerRef.current) clearInterval(timerRef.current);
      let rem = data.timeLimit || 20;
      timerRef.current = setInterval(() => {
        rem -= 1;
        setTimeLeft(rem);
        if (rem <= 0 && timerRef.current) {
          clearInterval(timerRef.current);
          // Auto-submit whatever was selected (can be empty) and show time's up screen
          if (socketRef.current) {
            const responseTimeMs = Date.now() - questionStartTimeRef.current;
            socketRef.current.emit('player_submit_answer', {
              pin: pinToJoin,
              optionIndices: selectedOptionsRef.current,
              responseTimeMs
            });
          }
          setIsAnswerSubmitted(true);
          setPlayState('TIMEOUT');
        }
      }, 1000);
    });

    socket.on('answers_locked', () => {
      setIsAnswerSubmitted(true);
      if (timerRef.current) clearInterval(timerRef.current);
    });

    socket.on('correct_answer_revealed', (data: {
      correctIndices?: number[];
      playerResults?: Record<string, {
        isCorrect: boolean;
        noAnswer?: boolean;
        pointsEarned: number;
        maxPossiblePoints: number;
        correctSelectedCount: number;
        hasWrongAnswer?: boolean;
        totalCorrectInQuestion: number;
        timeMs: number;
      }>;
      leaderboard?: LeaderboardEntry[];
    }) => {
      if (timerRef.current) clearInterval(timerRef.current);

      const myResult = (data.playerResults && socket.id) ? data.playerResults[socket.id] : null;

      if (myResult) {
        setFeedback({
          isCorrect: myResult.isCorrect,
          noAnswer: myResult.noAnswer !== undefined ? myResult.noAnswer : selectedOptionsRef.current.length === 0,
          points: myResult.pointsEarned,
          hasWrongAnswer: myResult.hasWrongAnswer || false,
          correctSelectedCount: myResult.correctSelectedCount,
          totalCorrectInQuestion: myResult.totalCorrectInQuestion,
          timeMs: myResult.timeMs
        });
      } else {
        // Fallback calculation if needed
        const validIndices = (data.correctIndices || []).map(Number);
        const currentSelected = selectedOptionsRef.current;
        const noAnswer = currentSelected.length === 0;
        const hasWrong = currentSelected.some((idx) => !validIndices.includes(idx));
        const correctCount = currentSelected.filter((idx) => validIndices.includes(idx)).length;
        const isCorrect = correctCount > 0 && !hasWrong;

        setFeedback({
          isCorrect,
          noAnswer,
          points: isCorrect ? 100 : 0,
          hasWrongAnswer: hasWrong,
          correctSelectedCount: correctCount,
          totalCorrectInQuestion: validIndices.length,
          timeMs: Date.now() - questionStartTimeRef.current
        });
      }

      if (data.leaderboard && Array.isArray(data.leaderboard)) {
        setLeaderboard(data.leaderboard);
        const myIdx = data.leaderboard.findIndex((e) => e.name === nameToJoin.trim());
        if (myIdx !== -1) {
          setRank(myIdx + 1);
          setScore(data.leaderboard[myIdx].score);
          if (data.leaderboard[myIdx].avgTimeMs) {
            setMyAvgSpeedMs(data.leaderboard[myIdx].avgTimeMs || null);
          }
        }
      }

      setPlayState('FEEDBACK');
    });

    socket.on('leaderboard_update', (data: { leaderboard: LeaderboardEntry[] }) => {
      setLeaderboard(data.leaderboard);
      const myIdx = data.leaderboard.findIndex((e) => e.name === nameToJoin.trim());
      if (myIdx !== -1) {
        setRank(myIdx + 1);
        setScore(data.leaderboard[myIdx].score);
        if (data.leaderboard[myIdx].avgTimeMs) {
          setMyAvgSpeedMs(data.leaderboard[myIdx].avgTimeMs || null);
        }
      }
    });

    socket.on('quiz_finished', (data: { leaderboard: LeaderboardEntry[] }) => {
      setLeaderboard(data.leaderboard);
      const myIdx = data.leaderboard.findIndex((e) => e.name === nameToJoin.trim());
      if (myIdx !== -1) {
        setRank(myIdx + 1);
        setScore(data.leaderboard[myIdx].score);
        if (data.leaderboard[myIdx].avgTimeMs) {
          setMyAvgSpeedMs(data.leaderboard[myIdx].avgTimeMs || null);
        }
      }
      setPlayState('FINISHED');
      setIsHostDisconnected(false);
      confetti({ particleCount: 120, spread: 70, origin: { y: 0.6 } });
    });

    socket.on('host_temporarily_disconnected', () => {
      setIsHostDisconnected(true);
    });

    socket.on('host_reconnected', () => {
      setIsHostDisconnected(false);
    });

    socket.on('room_ended', () => {
      setIsHostDisconnected(false);
      alert('The host has ended this live quiz session.');
      setPlayState('JOIN');
      setIsJoined(false);
    });
  };

  // Toggle Choice Selection
  // Single-correct: radio behavior (only 1 at a time)
  // Multi-correct: checkbox behavior (multiple allowed)
  const handleToggleOption = (idx: number) => {
    if (isAnswerSubmitted) return;

    if (!isMultiCorrect) {
      // Radio: selecting a new option replaces the previous one
      setSelectedOptions((prev) => prev.includes(idx) ? [] : [idx]);
    } else {
      // Checkbox: toggle on/off freely
      setSelectedOptions((prev) =>
        prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
      );
    }
  };

  // Explicit Manual Submission
  const handleSubmitAnswer = () => {
    if (isAnswerSubmitted || selectedOptions.length === 0 || !socketRef.current) return;

    setIsAnswerSubmitted(true);
    const responseTimeMs = Date.now() - questionStartTimeRef.current;

    socketRef.current.emit('player_submit_answer', {
      pin,
      optionIndices: selectedOptions,
      responseTimeMs
    });
  };

  // Auto-submit whatever was selected when timer expires
  const handleAutoSubmitOnTimeout = () => {
    if (!isAnswerSubmitted && socketRef.current) {
      setIsAnswerSubmitted(true);
      const responseTimeMs = Date.now() - questionStartTimeRef.current;
      socketRef.current.emit('player_submit_answer', {
        pin,
        optionIndices: selectedOptionsRef.current,
        responseTimeMs
      });
    }
  };

  const handleManualJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || !name.trim()) {
      alert('Please enter both PIN and your nickname.');
      return;
    }
    connectAndJoin(pin, name);
  };

  const top5 = leaderboard.slice(0, 5);
  const isPlayerInTop5 = rank !== null && rank <= 5;

  return (
    <div style={{
      maxWidth: '480px',
      width: '100%',
      margin: '16px auto',
      padding: '0 12px',
      minHeight: '80vh',
      display: 'flex',
      flexDirection: 'column'
    }}>
      {/* Top Participant Status Header */}
      {isJoined && (
        <div style={{
          backgroundColor: '#0f172a',
          color: 'white',
          padding: '12px 18px',
          borderRadius: '10px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '18px'
        }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '1rem' }}>{name}</div>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
              PIN: #{pin} {myAvgSpeedMs ? `• ${(myAvgSpeedMs / 1000).toFixed(1)}s avg` : ''}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#22c55e' }}>
              {score.toLocaleString()} pts
            </div>
            {rank && <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Rank #{rank} of {leaderboard.length || 1}</div>}
          </div>
        </div>
      )}

      {/* Host Temporarily Disconnected Notice */}
      {isHostDisconnected && isJoined && (
        <div style={{
          backgroundColor: '#fffbeb',
          border: '1px solid #fde68a',
          color: '#92400e',
          padding: '10px 14px',
          borderRadius: '8px',
          fontSize: '0.85rem',
          fontWeight: 600,
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <span style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: '#f59e0b',
            display: 'inline-block',
            flexShrink: 0,
            animation: 'pulse 1.2s ease-in-out infinite'
          }} />
          <span>Host disconnected. Waiting for host to reconnect (scores & state saved)...</span>
        </div>
      )}

      {/* 1. DIRECT JOIN SCREEN */}
      {playState === 'JOIN' && (
        <div className="card" style={{ padding: '35px 25px', textAlign: 'center', margin: 'auto 0' }}>
          <h2 style={{ fontSize: '1.6rem', marginBottom: '6px', fontWeight: 800, color: '#0f172a' }}>Join Live Quiz</h2>
          <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: '24px' }}>
            Enter the 6-digit room PIN and your nickname to participate.
          </p>

          <form onSubmit={handleManualJoin}>
            <div className="form-group" style={{ textAlign: 'left' }}>
              <label className="form-label">Event PIN Code</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. 287722"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                maxLength={6}
                required
              />
            </div>

            <div className="form-group" style={{ textAlign: 'left' }}>
              <label className="form-label">Your Nickname</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. Alex"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={25}
                required
              />
            </div>

            <button type="submit" className="btn btn-emerald btn-lg" style={{ width: '100%', marginTop: '10px', justifyContent: 'center' }}>
              Join Quiz
            </button>
          </form>
        </div>
      )}

      {/* 2. LOBBY SCREEN */}
      {playState === 'LOBBY' && (
        <div className="card" style={{ padding: '45px 20px', textAlign: 'center', margin: 'auto 0' }}>
          <h2 style={{ fontSize: '1.6rem', marginBottom: '8px', fontWeight: 800, color: '#0f172a' }}>Connected to Room</h2>
          <p style={{ color: '#64748b', fontSize: '0.95rem', marginBottom: '28px' }}>
            Look at the presenter screen. The host will start the quiz shortly.
          </p>

          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: '#f0fdf4',
            color: '#16a34a',
            padding: '8px 16px',
            borderRadius: '6px',
            fontWeight: 600,
            fontSize: '0.9rem'
          }}>
            <span style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: '#16a34a',
              display: 'inline-block'
            }} />
            Waiting for host...
          </div>
        </div>
      )}

      {/* 3. TIME'S UP SCREEN — shown when timer expires before host reveals */}
      {playState === 'TIMEOUT' && (
        <div className="card" style={{ padding: '48px 24px', textAlign: 'center', margin: 'auto 0' }}>
          <div style={{
            width: '60px',
            height: '60px',
            borderRadius: '50%',
            backgroundColor: '#fef2f2',
            border: '2px solid #fca5a5',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 18px',
            fontSize: '1.6rem'
          }}>
            ⏱
          </div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginBottom: '8px' }}>
            Time's Up
          </h2>
          <p style={{ color: '#64748b', fontSize: '0.95rem', marginBottom: '24px' }}>
            {selectedOptionsRef.current.length > 0
              ? 'Your answer was submitted.'
              : 'No answer was submitted in time.'}
          </p>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            padding: '8px 18px',
            borderRadius: '6px',
            fontWeight: 600,
            fontSize: '0.88rem',
            color: '#64748b'
          }}>
            <span style={{
              width: '8px', height: '8px', borderRadius: '50%',
              backgroundColor: '#f59e0b', display: 'inline-block',
              animation: 'pulse 1.2s ease-in-out infinite'
            }} />
            Waiting for results...
          </div>
        </div>
      )}

      {/* 4. ACTIVE QUESTION SCREEN WITH MULTI-SELECTION & SUBMIT BUTTON */}
      {playState === 'QUESTION' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <span className="badge badge-blue">Question {currentQIndex + 1} of {totalQuestions}</span>
              <span className="badge badge-green">{questionPoints} pts</span>
            </div>
            <span style={{ fontWeight: 800, fontSize: '1.15rem', color: timeLeft <= 5 ? '#ef4444' : '#0f172a' }}>
              {timeLeft}s
            </span>
          </div>

          <div className="card" style={{ padding: '18px', textAlign: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
              {questionText}
            </h3>
            <p style={{ color: '#64748b', fontSize: '0.8rem', marginTop: '6px', marginBottom: 0 }}>
              {isMultiCorrect
                ? <>Select <b>one or more</b> correct answers, then tap <b>Submit</b>.</>
                : <>Select <b>one</b> answer and tap <b>Submit</b>.</>}
            </p>
          </div>

          {/* Touch Choices Grid */}
          <div className="player-choices-grid">
            {options.map((opt, idx) => {
              const bgColors = ['#e11d48', '#2563eb', '#d97706', '#059669', '#7c3aed', '#0891b2'];
              const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
              const isSelected = selectedOptions.includes(idx);

              return (
                <button
                  key={idx}
                  onClick={() => handleToggleOption(idx)}
                  disabled={isAnswerSubmitted}
                  style={{
                    backgroundColor: bgColors[idx % bgColors.length],
                    color: 'white',
                    border: isSelected ? '3px solid #0f172a' : '3px solid transparent',
                    borderRadius: '12px',
                    padding: '16px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    cursor: isAnswerSubmitted ? 'not-allowed' : 'pointer',
                    opacity: isAnswerSubmitted && !isSelected ? 0.4 : 1,
                    transform: isSelected ? 'scale(1.02)' : 'scale(1)',
                    boxShadow: isSelected ? '0 6px 16px rgba(15,23,42,0.25)' : '0 2px 4px rgba(0,0,0,0.06)',
                    minHeight: '85px',
                    transition: 'all 0.15s ease',
                    position: 'relative'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.25)',
                      borderRadius: '4px',
                      padding: '2px 7px',
                      fontSize: '0.75rem',
                      fontWeight: 800
                    }}>
                      {labels[idx]}
                    </span>
                    {isSelected && (
                      <span style={{
                        backgroundColor: '#ffffff',
                        color: '#0f172a',
                        borderRadius: '50%',
                        width: '18px',
                        height: '18px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.75rem',
                        fontWeight: 900
                      }}>
                        ✓
                      </span>
                    )}
                  </div>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>

          {/* Submit Action Bar */}
          {!isAnswerSubmitted ? (
            <button
              onClick={handleSubmitAnswer}
              disabled={selectedOptions.length === 0}
              className="btn btn-emerald btn-lg"
              style={{
                width: '100%',
                justifyContent: 'center',
                padding: '14px',
                fontSize: '1.02rem',
                fontWeight: 700,
                opacity: selectedOptions.length === 0 ? 0.5 : 1,
                cursor: selectedOptions.length === 0 ? 'not-allowed' : 'pointer'
              }}
            >
              {selectedOptions.length === 0
                ? 'Select an option to submit'
                : `Submit Answer (${selectedOptions.length} selected) ✓`}
            </button>
          ) : (
            <div style={{
              textAlign: 'center',
              backgroundColor: '#f0fdf4',
              border: '1px solid #86efac',
              borderRadius: '8px',
              padding: '14px',
              color: '#15803d',
              fontWeight: 700,
              fontSize: '0.95rem'
            }}>
              ✓ Answer submitted ({selectedOptions.length} choice{selectedOptions.length !== 1 ? 's' : ''}). Waiting for host to reveal results...
            </div>
          )}
        </div>
      )}

      {/* 4. POST-QUESTION FEEDBACK & LIVE TOP 5 LEADERBOARD */}
      {playState === 'FEEDBACK' && feedback && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', margin: 'auto 0' }}>
          {/* Question Result Card */}
          <div className="card" style={{
            padding: '22px 18px',
            textAlign: 'center',
            backgroundColor: feedback.isCorrect
              ? '#f0fdf4'
              : feedback.noAnswer
              ? '#f8fafc'
              : '#fef2f2',
            border: feedback.isCorrect
              ? '2px solid #16a34a'
              : feedback.noAnswer
              ? '2px solid #cbd5e1'
              : '2px solid #ef4444'
          }}>
            <h2 style={{
              fontSize: '1.45rem',
              fontWeight: 800,
              color: feedback.isCorrect
                ? '#16a34a'
                : feedback.noAnswer
                ? '#475569'
                : '#dc2626',
              marginBottom: '4px'
            }}>
              {feedback.isCorrect
                ? 'Correct Answer'
                : feedback.noAnswer
                ? 'No Answer Submitted'
                : 'Incorrect Answer'}
            </h2>

            <div style={{
              fontSize: '1.4rem',
              fontWeight: 800,
              color: feedback.isCorrect
                ? '#16a34a'
                : '#64748b'
            }}>
              {feedback.isCorrect ? `+${feedback.points} pts` : '+0 pts'}
            </div>

            {feedback.noAnswer && (
              <p style={{ color: '#64748b', fontSize: '0.82rem', fontWeight: 600, marginTop: '4px' }}>
                Time ran out before an answer was chosen
              </p>
            )}

            {/* Multi-correct detail (only when no wrong picks and not empty) */}
            {!feedback.noAnswer && !feedback.hasWrongAnswer && feedback.totalCorrectInQuestion && feedback.totalCorrectInQuestion > 1 && (
              <p style={{ color: feedback.isCorrect ? '#15803d' : '#64748b', fontSize: '0.82rem', fontWeight: 600, marginTop: '4px' }}>
                {feedback.correctSelectedCount} of {feedback.totalCorrectInQuestion} correct choices selected
              </p>
            )}

            {feedback.timeMs > 0 && !feedback.noAnswer && (
              <p style={{ color: '#64748b', fontSize: '0.8rem', marginTop: '4px' }}>
                Answer speed: {(feedback.timeMs / 1000).toFixed(1)}s
              </p>
            )}
          </div>

          {/* Personal Standings Card with Average Speed */}
          <div style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '12px 16px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                Your Standing
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                Rank #{rank || '--'} of {leaderboard.length || 1}
              </div>
              {myAvgSpeedMs && (
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Avg Speed: {(myAvgSpeedMs / 1000).toFixed(1)}s
                </div>
              )}
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                Total Score
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#16a34a' }}>
                {score.toLocaleString()} pts
              </div>
            </div>
          </div>

          {/* Top 5 Leaderboard Card with Medal UI & Clear Personal Highlighting */}
          <div className="card" style={{ padding: '18px 16px' }}>
            <div style={{
              fontSize: '0.85rem',
              fontWeight: 800,
              color: '#0f172a',
              textTransform: 'uppercase',
              letterSpacing: '0.4px',
              marginBottom: '12px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <span>Top 5 Leaderboard</span>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>
                {leaderboard.length} {leaderboard.length === 1 ? 'Player' : 'Players'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {top5.map((entry, idx) => {
                const isMe = entry.name === name.trim();
                const isGold = idx === 0;
                const isSilver = idx === 1;
                const isBronze = idx === 2;

                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      backgroundColor: isMe
                        ? '#ecfdf5'
                        : isGold
                        ? '#fffbeb'
                        : isSilver
                        ? '#f8fafc'
                        : isBronze
                        ? '#fff7ed'
                        : '#ffffff',
                      border: isMe
                        ? '2px solid #059669'
                        : isGold
                        ? '1.5px solid #fcd34d'
                        : isSilver
                        ? '1.5px solid #cbd5e1'
                        : isBronze
                        ? '1.5px solid #fdba74'
                        : '1px solid #e2e8f0',
                      boxShadow: isMe
                        ? '0 0 0 2px rgba(5, 150, 105, 0.2)'
                        : isGold
                        ? '0 2px 4px rgba(245, 158, 11, 0.1)'
                        : 'none',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '50%',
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
                          ? '1.5px solid #eab308'
                          : isSilver
                          ? '1.5px solid #94a3b8'
                          : isBronze
                          ? '1.5px solid #f97316'
                          : '1px solid #cbd5e1',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.82rem',
                        fontWeight: 900,
                        flexShrink: 0
                      }}>
                        {idx + 1}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: isMe ? 800 : 600, color: isMe ? '#047857' : '#0f172a' }}>
                          {entry.name}
                        </span>
                        {isMe && (
                          <span style={{
                            backgroundColor: '#059669',
                            color: '#ffffff',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            letterSpacing: '0.3px'
                          }}>
                            YOU
                          </span>
                        )}
                        {isGold && !isMe && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#b45309', backgroundColor: '#fef3c7', padding: '1px 5px', borderRadius: '4px' }}>
                            1st Place
                          </span>
                        )}
                        {isSilver && !isMe && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#475569', backgroundColor: '#e2e8f0', padding: '1px 5px', borderRadius: '4px' }}>
                            2nd Place
                          </span>
                        )}
                        {isBronze && !isMe && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#c2410c', backgroundColor: '#ffedd5', padding: '1px 5px', borderRadius: '4px' }}>
                            3rd Place
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      {entry.avgTimeMs ? (
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          {(entry.avgTimeMs / 1000).toFixed(1)}s
                        </span>
                      ) : null}
                      <span style={{ fontWeight: 800, color: '#16a34a' }}>
                        {entry.score.toLocaleString()} pts
                      </span>
                    </div>
                  </div>
                );
              })}

              {!isPlayerInTop5 && rank && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  backgroundColor: '#ecfdf5',
                  border: '2px solid #059669',
                  boxShadow: '0 4px 12px rgba(5, 150, 105, 0.15)',
                  borderRadius: '8px',
                  fontSize: '0.9rem',
                  marginTop: '6px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      backgroundColor: '#059669',
                      color: '#ffffff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.8rem',
                      fontWeight: 900,
                      flexShrink: 0
                    }}>
                      {rank}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontWeight: 800, color: '#047857' }}>
                        {name}
                      </span>
                      <span style={{
                        backgroundColor: '#059669',
                        color: '#ffffff',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: '4px',
                        letterSpacing: '0.3px'
                      }}>
                        YOUR CURRENT RANK
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    {myAvgSpeedMs && (
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {(myAvgSpeedMs / 1000).toFixed(1)}s
                      </span>
                    )}
                    <span style={{ fontWeight: 800, color: '#16a34a', fontSize: '1rem' }}>
                      {score.toLocaleString()} pts
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.75rem', marginTop: '14px' }}>
              Waiting for host to launch next question...
            </div>
          </div>
        </div>
      )}

      {/* 5. FINAL CELEBRATION */}
      {playState === 'FINISHED' && (
        <div className="card" style={{ padding: '40px 20px', textAlign: 'center', margin: 'auto 0' }}>
          <h1 style={{ fontSize: '1.8rem', marginBottom: '6px', fontWeight: 800, color: '#0f172a' }}>Quiz Completed</h1>
          <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: '24px' }}>Final score and rank:</p>

          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '20px', marginBottom: '24px' }}>
            <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#0f172a' }}>Rank #{rank || '1'} of {leaderboard.length || 1}</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#16a34a', marginTop: '4px' }}>
              Total: {score.toLocaleString()} pts
            </div>
            {myAvgSpeedMs && (
              <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '4px' }}>
                Average Speed: {(myAvgSpeedMs / 1000).toFixed(1)} seconds per question
              </div>
            )}
          </div>

          <button onClick={() => window.location.href = '/'} className="btn btn-primary btn-lg" style={{ width: '100%', justifyContent: 'center' }}>
            Back to Home
          </button>
        </div>
      )}
    </div>
  );
}

export default function PlayPage() {
  return (
    <Suspense fallback={<div style={{ textAlign: 'center', padding: '50px' }}>Loading live game...</div>}>
      <PlayGameContent />
    </Suspense>
  );
}
