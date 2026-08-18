// QuizPulse - Database Seeder for Neon Postgres
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding default quizzes to database...');

  const techQuiz = await prisma.quiz.create({
    data: {
      title: '🌐 Web Tech & Architecture Trivia',
      description: 'Test your team on modern web protocols and cloud architecture.',
      questions: {
        create: [
          {
            question: 'What protocol does Socket.io use for real-time bidirectional messaging?',
            timeLimit: 20,
            order: 0,
            options: {
              create: [
                { text: 'HTTP Polling', isCorrect: false },
                { text: 'WebSockets', isCorrect: true },
                { text: 'Server-Sent Events', isCorrect: false },
                { text: 'gRPC Stream', isCorrect: false }
              ]
            }
          },
          {
            question: 'Which HTTP status code signifies "Too Many Requests" (Rate Limiting)?',
            timeLimit: 20,
            order: 1,
            options: {
              create: [
                { text: '401 Unauthorized', isCorrect: false },
                { text: '403 Forbidden', isCorrect: false },
                { text: '429 Too Many Requests', isCorrect: true },
                { text: '503 Service Unavailable', isCorrect: false }
              ]
            }
          }
        ]
      }
    }
  });

  console.log(`✅ Seeded quiz: "${techQuiz.title}" (ID: ${techQuiz.id})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
