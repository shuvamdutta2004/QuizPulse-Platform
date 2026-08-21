// Realtime Quiz Engine for QuizPulse (1,000+ Concurrent Players Supported)
// Features: Multi-Selection Submission, Divided Multi-Correct Scoring, Speed Tracking, Neon DB History

const { prisma } = require('./prisma/client');

class QuizEngine {
  constructor(io) {
    this.io = io;
    this.rooms = new Map(); // pin -> RoomState
    this.socketToRoom = new Map(); // socketId -> { pin, role, name }

    this.setupSocketEvents();
  }

  generatePin() {
    let pin;
    do {
      pin = Math.floor(100000 + Math.random() * 900000).toString();
    } while (this.rooms.has(pin));
    return pin;
  }

  async saveSessionToDatabase(room) {
    if (!process.env.DATABASE_URL || !room) return;
    try {
      const finalPlayers = Array.from(room.players.values());
      await prisma.gameSession.create({
        data: {
          pin: room.pin,
          hostId: room.hostId || null,
          hostSecret: room.hostSecret || null,
          quizId: room.quiz?.id || null,
          quizTitle: room.quiz?.title || 'Live Quiz',
          state: 'FINISHED',
          endedAt: new Date(),
          participants: {
            create: finalPlayers.map((p) => ({
              name: p.name,
              score: p.score,
              avgTimeMs: p.avgTimeMs || (p.answersSubmittedCount > 0 ? Math.round(p.totalResponseTimeMs / p.answersSubmittedCount) : 0)
            }))
          }
        }
      });
      console.log(`[DB] Saved Game Session #${room.pin} to Neon DB for Host: ${room.hostId || 'Guest'}`);
    } catch (err) {
      console.error('[DB Session Save Warning]:', err.message);
    }
  }

  setupSocketEvents() {
    this.io.on('connection', (socket) => {
      console.log(`[Socket] Connected: ${socket.id}`);

      // ================= 1. HOST: CREATE / LAUNCH ROOM =================
      socket.on('host_create_room', (data) => {
        if (!data || !data.hostId) {
          socket.emit('host_create_error', { message: 'Authentication required. You must create or log in to a Host account with an ID and password to host quizzes.' });
          return;
        }
        const pin = this.generatePin();
        const hostSecret = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
        const roomObj = {
          pin,
          hostSecret,
          hostId: data.hostId || null,
          hostSocketId: socket.id,
          hostConnected: true,
          hostDisconnectTimer: null,
          quiz: data.quiz,
          currentQuestionIndex: 0,
          currentPoints: 100,
          correctIndices: [0],
          state: 'LOBBY',
          players: new Map(), // socketId -> { id, name, score, totalResponseTimeMs, answersSubmittedCount, avgTimeMs, currentAnswer, disconnected }
          voteCounts: [0, 0, 0, 0],
          questionStartTime: null,
          timeLimit: 20
        };

        this.rooms.set(pin, roomObj);
        this.socketToRoom.set(socket.id, { pin, role: 'host' });
        socket.join(pin);

        console.log(`[Host] Created Room #${pin} (Host: ${data.hostId || 'Guest'}) for Quiz: "${data.quiz?.title}"`);
        socket.emit('room_created', { pin, hostSecret, quiz: data.quiz });
      });

      // ================= 1B. HOST: RECONNECT / RECLAIM ROOM =================
      socket.on('host_reconnect_room', (data) => {
        const { pin, hostSecret } = data;
        const room = this.rooms.get(pin);
        if (!room) {
          socket.emit('host_reconnect_error', { message: 'Room not found or host session has expired.' });
          return;
        }

        if (room.hostSecret !== hostSecret) {
          socket.emit('host_reconnect_error', { message: 'Invalid host credentials for this room.' });
          return;
        }

        // Cancel disconnect timer if running
        if (room.hostDisconnectTimer) {
          clearTimeout(room.hostDisconnectTimer);
          room.hostDisconnectTimer = null;
        }

        // Clean up old host socket mapping
        if (room.hostSocketId && room.hostSocketId !== socket.id) {
          this.socketToRoom.delete(room.hostSocketId);
        }

        room.hostSocketId = socket.id;
        room.hostConnected = true;
        this.socketToRoom.set(socket.id, { pin, role: 'host' });
        socket.join(pin);

        console.log(`[Host] Reconnected and reclaimed Room #${pin} (Socket: ${socket.id})`);

        // Compute leaderboard
        const leaderboard = Array.from(room.players.values())
          .map(p => ({
            name: p.name,
            score: p.score,
            avgTimeMs: p.avgTimeMs || (p.answersSubmittedCount > 0 ? Math.round(p.totalResponseTimeMs / p.answersSubmittedCount) : 0),
            answersCount: p.answersSubmittedCount
          }))
          .sort((a, b) => b.score - a.score);

        const totalVotes = Array.from(room.players.values()).filter(p => p.currentAnswer !== null).length;

        // Calculate remaining question time if question is active
        let remainingTime = room.timeLimit;
        if (room.state === 'QUESTION_ACTIVE' && room.questionStartTime) {
          const elapsedSec = Math.floor((Date.now() - room.questionStartTime) / 1000);
          remainingTime = Math.max(0, room.timeLimit - elapsedSec);
        }

        socket.emit('host_reconnect_success', {
          pin,
          hostSecret: room.hostSecret,
          quiz: room.quiz,
          state: room.state,
          currentQuestionIndex: room.currentQuestionIndex,
          currentPoints: room.currentPoints,
          correctIndices: room.correctIndices,
          timeLimit: room.timeLimit,
          remainingTime,
          voteCounts: room.voteCounts,
          totalVotes,
          players: Array.from(room.players.values()).map(p => ({
            name: p.name,
            score: p.score,
            avgTimeMs: p.avgTimeMs || 0
          })),
          leaderboard
        });

        // Notify room that host is back online
        this.io.to(pin).emit('host_status_update', { online: true });
      });

      // ================= 2. PLAYER: JOIN ROOM (Zero Login / Frictionless) =================
      socket.on('player_join_room', (data) => {
        const pin = data.pin;
        const name = (data.name || '').trim();

        if (!pin || !name) {
          socket.emit('join_error', { message: 'PIN and Name are required.' });
          return;
        }

        const room = this.rooms.get(pin);
        if (!room) {
          socket.emit('join_error', { message: `Room #${pin} does not exist or has ended.` });
          return;
        }

        // Check for reconnecting player
        let existingPlayerKey = null;
        for (const [sId, p] of room.players.entries()) {
          if (p.name.toLowerCase() === name.toLowerCase()) {
            existingPlayerKey = sId;
            break;
          }
        }

        let playerObj;
        if (existingPlayerKey) {
          const oldPlayer = room.players.get(existingPlayerKey);
          room.players.delete(existingPlayerKey);
          this.socketToRoom.delete(existingPlayerKey);

          playerObj = {
            ...oldPlayer,
            id: socket.id,
            disconnected: false
          };
          console.log(`[Player Rejoin] "${name}" rejoined Room #${pin}`);
        } else {
          playerObj = {
            id: socket.id,
            name,
            score: 0,
            totalResponseTimeMs: 0,
            answersSubmittedCount: 0,
            avgTimeMs: 0,
            currentAnswer: null,
            disconnected: false
          };
          console.log(`[Player Join] "${name}" joined Room #${pin}`);
        }

        room.players.set(socket.id, playerObj);
        this.socketToRoom.set(socket.id, { pin, role: 'player', name });
        socket.join(pin);

        socket.emit('join_success', {
          pin,
          name,
          quizTitle: room.quiz?.title,
          state: room.state,
          score: playerObj.score,
          isRejoin: !!existingPlayerKey
        });

        // Broadcast updated player list to Host
        const playerList = Array.from(room.players.values()).map(p => ({
          name: p.name,
          score: p.score,
          avgTimeMs: p.avgTimeMs || 0
        }));
        this.io.to(room.hostSocketId).emit('player_list_update', { players: playerList });

        // Send current question state if active
        this._sendCurrentStateToPlayer(socket, room, playerObj);
      });

      // ================= 3. HOST: START QUESTION =================
      socket.on('host_start_question', (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room || room.hostSocketId !== socket.id) return;

        const optionsCount = (data.options && data.options.length) || 4;
        room.state = 'QUESTION_ACTIVE';
        room.currentQuestionIndex = data.questionIndex;
        room.currentPoints = parseInt(data.points) || 1000;
        room.questionStartTime = Date.now();
        room.timeLimit = data.timeLimit || 20;
        room.voteCounts = new Array(optionsCount).fill(0);

        if (Array.isArray(data.correctIndices)) {
          room.correctIndices = data.correctIndices.map(Number);
        } else if (typeof data.correctIndex === 'number') {
          room.correctIndices = [data.correctIndex];
        } else {
          room.correctIndices = [0];
        }

        room.players.forEach(player => {
          player.currentAnswer = null;
        });

        console.log(`[Room #${pin}] Question ${data.questionIndex + 1} started.`);

        this.io.to(pin).emit('question_started', {
          questionIndex: data.questionIndex,
          totalQuestions: data.totalQuestions,
          question: data.question,
          options: data.options,
          timeLimit: room.timeLimit,
          points: room.currentPoints,
          correctCount: room.correctIndices.length
        });
      });

      // ================= 4. PLAYER: SUBMIT ANSWER =================
      socket.on('player_submit_answer', (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room || room.state !== 'QUESTION_ACTIVE') return;

        const player = room.players.get(socket.id);
        if (!player || player.currentAnswer !== null) return;

        let optionIndices = [];
        if (Array.isArray(data.optionIndices)) {
          optionIndices = data.optionIndices.map(Number);
        } else if (data.optionIndex !== undefined && data.optionIndex !== null) {
          optionIndices = [parseInt(data.optionIndex)];
        }

        const responseTimeMs = data.responseTimeMs || (Date.now() - room.questionStartTime);

        player.currentAnswer = {
          optionIndices,
          responseTimeMs
        };

        player.totalResponseTimeMs += responseTimeMs;
        player.answersSubmittedCount += 1;
        player.avgTimeMs = Math.round(player.totalResponseTimeMs / player.answersSubmittedCount);

        optionIndices.forEach(idx => {
          if (idx >= 0 && idx < room.voteCounts.length) {
            room.voteCounts[idx]++;
          }
        });

        const totalVotes = Array.from(room.players.values()).filter(p => p.currentAnswer !== null).length;

        this.io.to(room.hostSocketId).emit('live_vote_update', {
          voteCounts: room.voteCounts,
          totalVotes,
          totalPlayers: room.players.size
        });

        socket.emit('answer_received', {
          optionIndices,
          responseTimeMs
        });
      });

      // ================= 5. HOST: LOCK ANSWERS =================
      socket.on('host_lock_answers', (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room || room.hostSocketId !== socket.id) return;

        room.state = 'ANSWERS_LOCKED';
        this.io.to(pin).emit('answers_locked');
      });

      // ================= 6. HOST: REVEAL ANSWER & CALCULATE SCORES =================
      socket.on('host_reveal_answer', (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room || room.hostSocketId !== socket.id) return;

        let correctIndices = [];
        if (Array.isArray(data.correctIndices)) {
          correctIndices = data.correctIndices.map(Number);
        } else if (typeof data.correctIndex === 'number') {
          correctIndices = [data.correctIndex];
        } else {
          correctIndices = room.correctIndices || [0];
        }

        room.correctIndices = correctIndices;
        room.state = 'ANSWER_REVEALED';
        const totalPoints = room.currentPoints || 1000;
        const numCorrect = Math.max(1, correctIndices.length);

        const playerResults = {};

        room.players.forEach(player => {
          const selected = (player.currentAnswer && Array.isArray(player.currentAnswer.optionIndices))
            ? player.currentAnswer.optionIndices.map(Number)
            : [];

          const correctSelectedCount = selected.filter(idx => correctIndices.includes(idx)).length;
          const hasWrongAnswer = selected.some(idx => !correctIndices.includes(idx));
          const isMultiCorrect = correctIndices.length > 1;

          let isCorrect = false;
          let pointsEarned = 0;

          if (selected.length === 0 || hasWrongAnswer) {
            isCorrect = false;
            pointsEarned = 0;
          } else if (!isMultiCorrect) {
            isCorrect = correctIndices.includes(selected[0]);
            if (isCorrect) {
              const timeLimitMs = room.timeLimit * 1000;
              const elapsedMs = Math.min(timeLimitMs, Math.max(0, player.currentAnswer.responseTimeMs));
              const remainingRatio = Math.max(0.2, (timeLimitMs - elapsedMs) / timeLimitMs);
              pointsEarned = Math.round(totalPoints * remainingRatio);
              player.score += pointsEarned;
            }
          } else {
            isCorrect = correctSelectedCount > 0;
            if (isCorrect) {
              const timeLimitMs = room.timeLimit * 1000;
              const elapsedMs = Math.min(timeLimitMs, Math.max(0, player.currentAnswer.responseTimeMs));
              const remainingRatio = Math.max(0.2, (timeLimitMs - elapsedMs) / timeLimitMs);
              const pointsPerCorrectOption = Math.round(totalPoints / numCorrect);
              pointsEarned = Math.round(correctSelectedCount * pointsPerCorrectOption * remainingRatio);
              player.score += pointsEarned;
            }
          }

          const noAnswer = selected.length === 0;

          playerResults[player.id] = {
            isCorrect,
            noAnswer,
            pointsEarned,
            maxPossiblePoints: totalPoints,
            correctSelectedCount,
            hasWrongAnswer,
            totalCorrectInQuestion: correctIndices.length,
            timeMs: player.currentAnswer ? player.currentAnswer.responseTimeMs : 0
          };
        });

        const leaderboard = Array.from(room.players.values())
          .map(p => ({
            name: p.name,
            score: p.score,
            avgTimeMs: p.avgTimeMs || (p.answersSubmittedCount > 0 ? Math.round(p.totalResponseTimeMs / p.answersSubmittedCount) : 0),
            answersCount: p.answersSubmittedCount
          }))
          .sort((a, b) => b.score - a.score);

        this.io.to(pin).emit('correct_answer_revealed', {
          correctIndices,
          playerResults,
          leaderboard
        });

        this.io.to(pin).emit('leaderboard_update', { leaderboard });
      });

      // ================= 7. HOST: REQUEST LEADERBOARD =================
      socket.on('host_request_leaderboard', (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room) return;

        room.state = 'LEADERBOARD';
        const leaderboard = Array.from(room.players.values())
          .map(p => ({
            name: p.name,
            score: p.score,
            avgTimeMs: p.avgTimeMs || (p.answersSubmittedCount > 0 ? Math.round(p.totalResponseTimeMs / p.answersSubmittedCount) : 0),
            answersCount: p.answersSubmittedCount
          }))
          .sort((a, b) => b.score - a.score);

        this.io.to(pin).emit('leaderboard_update', { leaderboard });
      });

      // ================= 8. HOST: FINISH QUIZ =================
      socket.on('host_finish_quiz', async (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room || room.hostSocketId !== socket.id) return;

        room.state = 'FINISHED';
        const leaderboard = Array.from(room.players.values())
          .map(p => ({
            name: p.name,
            score: p.score,
            avgTimeMs: p.avgTimeMs || (p.answersSubmittedCount > 0 ? Math.round(p.totalResponseTimeMs / p.answersSubmittedCount) : 0),
            answersCount: p.answersSubmittedCount
          }))
          .sort((a, b) => b.score - a.score);

        this.io.to(pin).emit('quiz_finished', { leaderboard });

        // Save session to database
        await this.saveSessionToDatabase(room);
      });

      // ================= 9. HOST: END ROOM =================
      socket.on('host_end_room', async (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room) return;
        if (room.hostSocketId !== socket.id && room.hostSecret !== data.hostSecret) return;

        if (room.hostDisconnectTimer) {
          clearTimeout(room.hostDisconnectTimer);
        }

        await this.saveSessionToDatabase(room);

        this.io.to(pin).emit('room_closed', { message: 'The host has ended this live room.' });

        for (const [playerId] of room.players.entries()) {
          this.socketToRoom.delete(playerId);
        }
        this.socketToRoom.delete(room.hostSocketId);
        this.rooms.delete(pin);

        console.log(`[Host] Room #${pin} explicitly closed.`);
      });

      // ================= 10. DISCONNECT HANDLING =================
      socket.on('disconnect', () => {
        const session = this.socketToRoom.get(socket.id);
        if (!session) return;

        const { pin, role, name } = session;
        const room = this.rooms.get(pin);
        if (!room) return;

        if (role === 'host') {
          room.hostConnected = false;
          console.log(`[Host Disconnected] Room #${pin}. Starting 60s grace period.`);
          this.io.to(pin).emit('host_status_update', { online: false, message: 'Host disconnected. Waiting for reconnection...' });

          room.hostDisconnectTimer = setTimeout(async () => {
            if (!room.hostConnected) {
              console.log(`[Host Timeout] Room #${pin} closed after 60s without host reconnection.`);
              await this.saveSessionToDatabase(room);
              this.io.to(pin).emit('room_closed', { message: 'Host did not reconnect in time. Room closed.' });
              for (const [playerId] of room.players.entries()) {
                this.socketToRoom.delete(playerId);
              }
              this.socketToRoom.delete(room.hostSocketId);
              this.rooms.delete(pin);
            }
          }, 60000);
        } else if (role === 'player') {
          const player = room.players.get(socket.id);
          if (player) {
            player.disconnected = true;
            console.log(`[Player Disconnected] "${name}" in Room #${pin}`);
            const playerList = Array.from(room.players.values()).map(p => ({
              name: p.name,
              score: p.score,
              avgTimeMs: p.avgTimeMs || 0
            }));
            this.io.to(room.hostSocketId).emit('player_list_update', { players: playerList });
          }
        }

        this.socketToRoom.delete(socket.id);
      });
    });
  }

  _sendCurrentStateToPlayer(socket, room, player) {
    if (room.state === 'QUESTION_ACTIVE' || room.state === 'ANSWERS_LOCKED') {
      const q = room.quiz?.questions?.[room.currentQuestionIndex];
      if (q) {
        const elapsedSec = Math.floor((Date.now() - room.questionStartTime) / 1000);
        const remainingTime = Math.max(1, room.timeLimit - elapsedSec);

        socket.emit('question_started', {
          questionIndex: room.currentQuestionIndex,
          totalQuestions: room.quiz.questions.length,
          question: q.question,
          options: q.options,
          timeLimit: remainingTime,
          points: room.currentPoints,
          correctCount: room.correctIndices.length
        });
      }
    } else if (room.state === 'ANSWER_REVEALED') {
      socket.emit('correct_answer_revealed', {
        correctIndices: room.correctIndices,
        playerResults: {},
        leaderboard: []
      });
    } else if (room.state === 'FINISHED') {
      socket.emit('quiz_finished', {
        leaderboard: Array.from(room.players.values()).map(p => ({
          name: p.name,
          score: p.score
        }))
      });
    }
  }
}

module.exports = { QuizEngine };