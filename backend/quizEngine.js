// Realtime Quiz Engine for QuizPulse (1,000+ Concurrent Players Supported)
// Features: Multi-Selection Submission, Divided Multi-Correct Scoring, Speed Tracking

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

  setupSocketEvents() {
    this.io.on('connection', (socket) => {
      console.log(`[Socket] Connected: ${socket.id}`);

      // ================= 1. HOST: CREATE / LAUNCH ROOM =================
      socket.on('host_create_room', (data) => {
        const pin = this.generatePin();
        const hostSecret = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
        const roomObj = {
          pin,
          hostSecret,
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

        console.log(`[Host] Created Room #${pin} for Quiz: "${data.quiz.title}"`);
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

        // Clean up old socket entry if any
        if (room.hostSocketId && room.hostSocketId !== socket.id) {
          this.socketToRoom.delete(room.hostSocketId);
        }

        room.hostSocketId = socket.id;
        room.hostConnected = true;
        this.socketToRoom.set(socket.id, { pin, role: 'host' });
        socket.join(pin);

        console.log(`[Host] RECONNECTED to Room #${pin}`);

        const playerList = Array.from(room.players.values())
          .filter(p => !p.disconnected)
          .map(p => ({
            name: p.name,
            score: p.score,
            avgTimeMs: p.avgTimeMs
          }));

        const leaderboard = Array.from(room.players.values())
          .map(p => ({
            name: p.name,
            score: p.score,
            avgTimeMs: p.avgTimeMs || 0,
            answersCount: p.answersSubmittedCount
          }))
          .sort((a, b) => b.score - a.score);

        let remainingTime = room.timeLimit || 20;
        if (room.state === 'QUESTION_ACTIVE' && room.questionStartTime) {
          const elapsed = Date.now() - room.questionStartTime;
          remainingTime = Math.max(0, room.timeLimit - Math.floor(elapsed / 1000));
        }

        const totalVotes = Array.from(room.players.values()).filter(p => p.currentAnswer !== null).length;

        socket.emit('host_reconnect_success', {
          pin,
          hostSecret,
          quiz: room.quiz,
          state: room.state,
          currentQuestionIndex: room.currentQuestionIndex,
          currentPoints: room.currentPoints,
          correctIndices: room.correctIndices,
          timeLimit: room.timeLimit,
          remainingTime,
          voteCounts: room.voteCounts,
          totalVotes,
          players: playerList,
          leaderboard
        });

        // Notify participants that host is back
        this.io.to(pin).emit('host_reconnected');
      });

      // ================= 2. PLAYER: JOIN / REJOIN ROOM =================
      socket.on('player_join_room', (data) => {
        const { pin, name } = data;
        if (!pin || !name) {
          socket.emit('join_error', { message: 'PIN and nickname are required.' });
          return;
        }

        const room = this.rooms.get(pin);
        if (!room) {
          socket.emit('join_error', { message: `Room #${pin} was not found. Please verify the 6-digit PIN.` });
          return;
        }

        if (room.state === 'FINISHED') {
          socket.emit('join_error', { message: `This quiz has already ended.` });
          return;
        }

        // ---- Check for existing disconnected player with same name (REJOIN) ----
        let existingPlayer = null;
        let existingOldSocketId = null;
        for (const [sid, p] of room.players.entries()) {
          if (p.name.trim().toLowerCase() === name.trim().toLowerCase()) {
            existingPlayer = p;
            existingOldSocketId = sid;
            break;
          }
        }

        if (existingPlayer) {
          if (!existingPlayer.disconnected && existingOldSocketId !== socket.id) {
            socket.emit('join_error', {
              message: `The nickname "${name.trim()}" is already in use by an active player in this room. Please pick a different name.`
            });
            return;
          }

          // REJOIN: move entry to new socket id
          room.players.delete(existingOldSocketId);
          this.socketToRoom.delete(existingOldSocketId);

          existingPlayer.id = socket.id;
          existingPlayer.disconnected = false;
          room.players.set(socket.id, existingPlayer);
          this.socketToRoom.set(socket.id, { pin, role: 'player', name: existingPlayer.name });
          socket.join(pin);

          console.log(`[Player] "${existingPlayer.name}" REJOINED Room #${pin} (score: ${existingPlayer.score})`);

          // Confirm rejoin and send current quiz state
          socket.emit('join_success', {
            pin,
            name: existingPlayer.name,
            quizTitle: room.quiz.title,
            state: room.state,
            score: existingPlayer.score,
            isRejoin: true
          });

          // Restore current state for the rejoined player
          this._sendCurrentStateToPlayer(socket, room);

          // Notify everyone
          const playerList = Array.from(room.players.values())
            .filter(p => !p.disconnected)
            .map(p => ({ name: p.name, score: p.score, avgTimeMs: p.avgTimeMs }));
          this.io.to(pin).emit('player_rejoined', { players: playerList, totalPlayers: playerList.length, name: existingPlayer.name });

        } else {
          // FRESH JOIN
          if (room.state !== 'LOBBY') {
            socket.emit('join_error', { message: `This quiz is already in progress. You can only rejoin if you were previously connected.` });
            return;
          }

          const playerObj = {
            id: socket.id,
            name: name.trim(),
            score: 0,
            totalResponseTimeMs: 0,
            answersSubmittedCount: 0,
            avgTimeMs: 0,
            currentAnswer: null,
            disconnected: false
          };

          room.players.set(socket.id, playerObj);
          this.socketToRoom.set(socket.id, { pin, role: 'player', name: playerObj.name });
          socket.join(pin);

          console.log(`[Player] "${playerObj.name}" joined Room #${pin} (Total: ${room.players.size})`);

          socket.emit('join_success', {
            pin,
            name: playerObj.name,
            quizTitle: room.quiz.title,
            state: room.state,
            score: 0,
            isRejoin: false
          });

          const playerList = Array.from(room.players.values())
            .filter(p => !p.disconnected)
            .map(p => ({ name: p.name, score: p.score, avgTimeMs: p.avgTimeMs }));

          this.io.to(room.pin).emit('player_joined', {
            players: playerList,
            totalPlayers: playerList.length
          });
        }
      });

      // ================= 3. HOST: START QUESTION =================
      socket.on('host_start_question', (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room || room.hostSocketId !== socket.id) return;

        const optionsCount = Array.isArray(data.options) ? data.options.length : 4;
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

        console.log(`[Room #${pin}] Started Question ${data.questionIndex + 1} (${room.currentPoints} pts, Correct: [${room.correctIndices.join(', ')}]): "${data.question}"`);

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

      // ================= 4. PLAYER: SUBMIT ANSWER (Supports Multiple Selections) =================
      socket.on('player_submit_answer', (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room || room.state !== 'QUESTION_ACTIVE') return;

        const player = room.players.get(socket.id);
        if (!player || player.currentAnswer !== null) return; // Ignore duplicate answer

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

        // Update vote distribution counts
        optionIndices.forEach(idx => {
          if (idx >= 0 && idx < room.voteCounts.length) {
            room.voteCounts[idx]++;
          }
        });

        const totalVotes = Array.from(room.players.values()).filter(p => p.currentAnswer !== null).length;

        // Broadcast live vote distribution to Host
        this.io.to(room.hostSocketId).emit('live_vote_update', {
          voteCounts: room.voteCounts,
          totalVotes,
          totalPlayers: room.players.size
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

      // ================= 6. HOST: REVEAL CORRECT ANSWER & BROADCAST RESULTS =================
      socket.on('host_reveal_correct_answer', (data) => {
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

        room.state = 'ANSWER_REVEALED';
        const totalPoints = room.currentPoints || 1000;
        const numCorrect = Math.max(1, correctIndices.length);
        const maxOptionPoints = Math.round(totalPoints / numCorrect);

        // Map of results per socket for guaranteed sync
        const playerResults = {};

        room.players.forEach(player => {
          const selected = (player.currentAnswer && Array.isArray(player.currentAnswer.optionIndices))
            ? player.currentAnswer.optionIndices.map(Number)
            : [];

        const correctSelectedCount = selected.filter(idx => correctIndices.includes(idx)).length;
          // Any wrong answer in selection disqualifies the entire answer (Slido-style strict mode)
          const hasWrongAnswer = selected.some(idx => !correctIndices.includes(idx));
          const isMultiCorrect = correctIndices.length > 1;

          let isCorrect = false;
          let pointsEarned = 0;

          if (selected.length === 0 || hasWrongAnswer) {
            // Submitted nothing OR chose a wrong option → 0
            isCorrect = false;
            pointsEarned = 0;
          } else if (!isMultiCorrect) {
            // Single-correct question: standard check
            isCorrect = correctIndices.includes(selected[0]);
            if (isCorrect) {
              const timeLimitMs = room.timeLimit * 1000;
              const elapsedMs = Math.min(timeLimitMs, Math.max(0, player.currentAnswer.responseTimeMs));
              const remainingRatio = Math.max(0.2, (timeLimitMs - elapsedMs) / timeLimitMs);
              pointsEarned = Math.round(totalPoints * remainingRatio);
              player.score += pointsEarned;
            }
          } else {
            // Multi-correct question: no wrong picks allowed; partial credit per correct pick
            isCorrect = correctSelectedCount > 0; // got at least one right (and no wrong)
            if (isCorrect) {
              const timeLimitMs = room.timeLimit * 1000;
              const elapsedMs = Math.min(timeLimitMs, Math.max(0, player.currentAnswer.responseTimeMs));
              const remainingRatio = Math.max(0.2, (timeLimitMs - elapsedMs) / timeLimitMs);
              // Points per correct option = totalPoints / numCorrect (evenly divided)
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

        // Compute updated sorted leaderboard
        const leaderboard = Array.from(room.players.values())
          .map(p => ({
            name: p.name,
            score: p.score,
            avgTimeMs: p.avgTimeMs || (p.answersSubmittedCount > 0 ? Math.round(p.totalResponseTimeMs / p.answersSubmittedCount) : 0),
            answersCount: p.answersSubmittedCount
          }))
          .sort((a, b) => b.score - a.score);

        // Broadcast correct answers AND direct verified player results to all
        this.io.to(pin).emit('correct_answer_revealed', {
          correctIndices,
          correctIndex: correctIndices[0],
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
      socket.on('host_finish_quiz', (data) => {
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
      });

      // ================= 9. HOST: END ROOM (Explicit Termination) =================
      socket.on('host_end_room', (data) => {
        const pin = data.pin;
        const room = this.rooms.get(pin);
        if (!room) return;
        if (room.hostSocketId !== socket.id && room.hostSecret !== data.hostSecret) return;

        if (room.hostDisconnectTimer) {
          clearTimeout(room.hostDisconnectTimer);
          room.hostDisconnectTimer = null;
        }

        this.io.to(pin).emit('room_ended');
        this.rooms.delete(pin);
        console.log(`[Host] Room #${pin} explicitly terminated by host.`);
      });

      // ================= 10. DISCONNECT HANDLER (With Host 60s Grace Period) =================
      socket.on('disconnect', () => {
        const info = this.socketToRoom.get(socket.id);
        if (!info) return;

        const { pin, role, name } = info;
        const room = this.rooms.get(pin);

        if (room) {
          if (role === 'host') {
            console.log(`[Host] Disconnected from Room #${pin}. Starting 60s recovery grace period...`);
            room.hostConnected = false;

            // Notify participants that host has disconnected temporarily
            this.io.to(pin).emit('host_temporarily_disconnected', {
              gracePeriodSeconds: 60
            });

            // Start 60s timer before terminating the room
            if (room.hostDisconnectTimer) clearTimeout(room.hostDisconnectTimer);
            room.hostDisconnectTimer = setTimeout(() => {
              const currentRoom = this.rooms.get(pin);
              if (currentRoom && !currentRoom.hostConnected) {
                console.log(`[Host Grace Expired] Room #${pin} automatically closed after 60s.`);
                this.io.to(pin).emit('room_ended');
                this.rooms.delete(pin);
              }
            }, 60000);

          } else if (role === 'player') {
            // Soft-delete: keep player data for rejoin, just mark disconnected
            const player = room.players.get(socket.id);
            if (player) {
              player.disconnected = true;
              console.log(`[Player] "${name}" disconnected from Room #${pin} (score preserved: ${player.score})`);
            }

            const playerList = Array.from(room.players.values())
              .filter(p => !p.disconnected)
              .map(p => ({ name: p.name, score: p.score, avgTimeMs: p.avgTimeMs }));

            this.io.to(pin).emit('player_left', {
              players: playerList,
              totalPlayers: playerList.length
            });
          }
        }

        this.socketToRoom.delete(socket.id);
      });
    });
  }

  // ================= HELPER: Send current room state to a rejoined player =================
  _sendCurrentStateToPlayer(socket, room) {
    const leaderboard = Array.from(room.players.values())
      .map(p => ({
        name: p.name,
        score: p.score,
        avgTimeMs: p.avgTimeMs || 0,
        answersCount: p.answersSubmittedCount
      }))
      .sort((a, b) => b.score - a.score);

    switch (room.state) {
      case 'LOBBY':
        // Already handled by join_success — nothing extra needed
        break;

      case 'QUESTION_ACTIVE': {
        const q = room.quiz.questions[room.currentQuestionIndex];
        const elapsed = Date.now() - room.questionStartTime;
        const remainingSeconds = Math.max(0, room.timeLimit - Math.floor(elapsed / 1000));
        socket.emit('question_started', {
          questionIndex: room.currentQuestionIndex,
          totalQuestions: room.quiz.questions.length,
          question: q.question,
          options: q.options,
          timeLimit: remainingSeconds, // remaining time only
          points: room.currentPoints,
          correctCount: room.correctIndices.length
        });
        break;
      }

      case 'ANSWERS_LOCKED':
        socket.emit('answers_locked');
        break;

      case 'ANSWER_REVEALED':
      case 'LEADERBOARD':
        socket.emit('leaderboard_update', { leaderboard });
        break;

      case 'FINISHED':
        socket.emit('quiz_finished', { leaderboard });
        break;
    }
  }
}

module.exports = { QuizEngine };
