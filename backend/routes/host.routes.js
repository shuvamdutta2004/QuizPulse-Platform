const express = require('express');
const jwt = require('jsonwebtoken');
const { prisma } = require('../prisma/client');
const { JWT_SECRET } = require('./auth.routes');

const hostRouter = express.Router();

// Middleware: Authenticate Host Token
const requireHostAuth = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Please log in as a host to access this resource.' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET);
    req.hostUser = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Host session expired. Please log in again.' });
  }
};

// 1. Get Host's Saved Quizzes
hostRouter.get('/quizzes', requireHostAuth, async (req, res) => {
  try {
    const hostId = req.hostUser.id;

    if (process.env.DATABASE_URL) {
      const quizzes = await prisma.quiz.findMany({
        where: { hostId },
        include: {
          questions: {
            orderBy: { order: 'asc' },
            include: { options: true }
          }
        },
        orderBy: { updatedAt: 'desc' }
      });

      // Format for frontend
      const formatted = quizzes.map((q) => ({
        id: q.id,
        title: q.title,
        description: q.description || '',
        updatedAt: q.updatedAt,
        questions: q.questions.map((quest) => ({
          id: quest.id,
          question: quest.question,
          timeLimit: quest.timeLimit || 20,
          points: quest.points || 1000,
          options: quest.options.map((opt) => opt.text),
          correctIndices: quest.options
            .map((opt, idx) => (opt.isCorrect ? idx : -1))
            .filter((idx) => idx !== -1)
        }))
      }));

      return res.json({ quizzes: formatted });
    }

    return res.json({ quizzes: [] });
  } catch (err) {
    console.error('[Host Quizzes GET Error]:', err);
    return res.status(500).json({ error: 'Failed to retrieve host quizzes: ' + err.message });
  }
});

// 2. Save / Upsert Quiz for Host
hostRouter.post('/quizzes', requireHostAuth, async (req, res) => {
  try {
    const hostId = req.hostUser.id;
    const { id, title, description, questions } = req.body;

    if (!title || !Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ error: 'Quiz must have a title and at least one question.' });
    }

    if (process.env.DATABASE_URL) {
      // If quiz exists and belongs to host, delete old questions to clean re-insert
      if (id) {
        const existing = await prisma.quiz.findFirst({
          where: { id, hostId }
        });

        if (existing) {
          await prisma.question.deleteMany({ where: { quizId: id } });
          const updated = await prisma.quiz.update({
            where: { id },
            data: {
              title: title.trim(),
              description: description || '',
              questions: {
                create: questions.map((q, qIdx) => {
                  const correctSet = new Set(
                    Array.isArray(q.correctIndices)
                      ? q.correctIndices
                      : [typeof q.correctIndex === 'number' ? q.correctIndex : 0]
                  );

                  return {
                    question: q.question || 'Untitled Question',
                    timeLimit: q.timeLimit || 20,
                    points: q.points || 1000,
                    order: qIdx,
                    options: {
                      create: (q.options || ['Option 1', 'Option 2', 'Option 3', 'Option 4']).map((optText, optIdx) => ({
                        text: optText,
                        isCorrect: correctSet.has(optIdx)
                      }))
                    }
                  };
                })
              }
            },
            include: {
              questions: { include: { options: true } }
            }
          });

          return res.json({ message: 'Quiz updated successfully in database!', quiz: updated });
        }
      }

      // Create new quiz
      const newQuiz = await prisma.quiz.create({
        data: {
          title: title.trim(),
          description: description || '',
          hostId,
          questions: {
            create: questions.map((q, qIdx) => {
              const correctSet = new Set(
                Array.isArray(q.correctIndices)
                  ? q.correctIndices
                  : [typeof q.correctIndex === 'number' ? q.correctIndex : 0]
              );

              return {
                question: q.question || 'Untitled Question',
                timeLimit: q.timeLimit || 20,
                points: q.points || 1000,
                order: qIdx,
                options: {
                  create: (q.options || ['Option 1', 'Option 2', 'Option 3', 'Option 4']).map((optText, optIdx) => ({
                    text: optText,
                    isCorrect: correctSet.has(optIdx)
                  }))
                }
              };
            })
          }
        },
        include: {
          questions: { include: { options: true } }
        }
      });

      return res.status(201).json({ message: 'Quiz created successfully in database!', quiz: newQuiz });
    }

    return res.json({ message: 'Quiz saved (in-memory mode)', quiz: req.body });

  } catch (err) {
    console.error('[Host Quizzes POST Error]:', err);
    return res.status(500).json({ error: 'Failed to save quiz: ' + err.message });
  }
});

// 3. Delete Host Quiz
hostRouter.delete('/quizzes/:id', requireHostAuth, async (req, res) => {
  try {
    const hostId = req.hostUser.id;
    const { id } = req.params;

    if (process.env.DATABASE_URL) {
      const existing = await prisma.quiz.findFirst({
        where: { id, hostId }
      });

      if (!existing) {
        return res.status(404).json({ error: 'Quiz not found or unauthorized.' });
      }

      await prisma.quiz.delete({ where: { id } });
      return res.json({ message: 'Quiz deleted successfully.' });
    }

    return res.json({ message: 'Quiz deleted (in-memory mode).' });
  } catch (err) {
    console.error('[Host Quiz DELETE Error]:', err);
    return res.status(500).json({ error: 'Failed to delete quiz: ' + err.message });
  }
});

// 4. Get Host's Game History & Reports
hostRouter.get('/history', requireHostAuth, async (req, res) => {
  try {
    const hostId = req.hostUser.id;

    if (process.env.DATABASE_URL) {
      const sessions = await prisma.gameSession.findMany({
        where: { hostId },
        include: {
          participants: {
            orderBy: { score: 'desc' }
          }
        },
        orderBy: { createdAt: 'desc' },
        take: 30
      });

      const formatted = sessions.map((s) => ({
        id: s.id,
        pin: s.pin,
        quizTitle: s.quizTitle || 'Live Quiz',
        createdAt: s.createdAt,
        endedAt: s.endedAt,
        totalPlayers: s.participants.length,
        topRankings: s.participants.slice(0, 5).map((p, idx) => ({
          rank: idx + 1,
          name: p.name,
          score: p.score,
          avgTimeMs: p.avgTimeMs || 0
        }))
      }));

      return res.json({ history: formatted });
    }

    return res.json({ history: [] });
  } catch (err) {
    console.error('[Host History GET Error]:', err);
    return res.status(500).json({ error: 'Failed to load history: ' + err.message });
  }
});

module.exports = { hostRouter };