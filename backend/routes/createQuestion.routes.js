const express = require("express");
const { prisma } = require("../prisma/client");

const createQuestionRouter = express.Router();

// Submit question (saves to Neon PostgreSQL if DATABASE_URL is configured)
createQuestionRouter.post('/submit-question', async (req, res) => {
    try {
        const { question, options, quizId } = req.body;

        if (process.env.DATABASE_URL) {
            const savedQuestion = await prisma.question.create({
                data: {
                    question,
                    quiz: quizId ? { connect: { id: quizId } } : undefined,
                    options: {
                        create: options.map((opt) => ({
                            text: opt.option || opt.text,
                            isCorrect: opt.is_correct || opt.isCorrect || false
                        }))
                    }
                },
                include: {
                    options: true
                }
            });

            return res.json({ message: 'Question saved to Neon Database', question: savedQuestion });
        }

        // Fallback for in-memory mode
        const mockQuestion = {
            id: 'mock_' + Date.now(),
            question,
            options
        };
        res.json({ message: 'Question saved successfully (in-memory mode)', question: mockQuestion });

    } catch (error) {
        console.error('Error saving question:', error);
        res.status(500).json({ error: error.message, message: 'Could not save question' });
    }
});

// Get question by ID
createQuestionRouter.get('/get-question/:id', async (req, res) => {
    try {
        if (process.env.DATABASE_URL) {
            const question = await prisma.question.findUnique({
                where: { id: req.params.id },
                include: { options: true }
            });

            if (!question) {
                return res.status(404).json({ message: 'Question not found' });
            }
            return res.json({ msg: "Question Found", question });
        }

        res.status(404).json({ message: 'Database connection is not configured yet.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// Get all quizzes & questions
createQuestionRouter.get('/get-all-quizzes', async (req, res) => {
    try {
        if (process.env.DATABASE_URL) {
            const quizzes = await prisma.quiz.findMany({
                include: {
                    questions: {
                        include: { options: true }
                    }
                }
            });
            return res.json({ msg: "Quizzes Found", quizzes });
        }

        res.json({ msg: "Running in memory mode", quizzes: [] });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server Error' });
    }
});

module.exports = { createQuestionRouter };