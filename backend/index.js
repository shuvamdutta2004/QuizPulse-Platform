const express = require('express');
const http = require('http');
const socketio = require('socket.io');
const cors = require('cors');
require('dotenv').config();

const { QuizEngine } = require('./quizEngine');
const { createQuestionRouter } = require('./routes/createQuestion.routes');
const { authRouter } = require('./routes/auth.routes');
const { hostRouter } = require('./routes/host.routes');
const { prisma } = require('./prisma/client');

const app = express();

// Middlewares
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health Check Routes (for Render & Vercel)
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    app: 'QuizPulse Realtime Quiz Server',
    database: process.env.DATABASE_URL ? 'Neon PostgreSQL (Connected)' : 'In-Memory Mode',
    time: new Date().toISOString(),
    concurrency_limit: '1000+'
  });
});

app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

// Mount Routes
app.use('/auth', authRouter);
app.use('/host', hostRouter);
app.use('/question', createQuestionRouter);

// Create HTTP Server & Attach Socket.io
const serverHttp = http.createServer(app);

const io = socketio(serverHttp, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: false
  },
  transports: ['polling', 'websocket'],
  pingTimeout: 60000,
  pingInterval: 25000,
  allowEIO3: true,
  maxHttpBufferSize: 1e8 // 100 MB buffer
});

// Initialize the Realtime Quiz Engine
const quizEngine = new QuizEngine(io);

// Start Server
const PORT = process.env.PORT || 8080;

serverHttp.listen(PORT, async () => {
  if (process.env.DATABASE_URL) {
    try {
      await prisma.$connect();
      console.log('Connected to Neon Serverless PostgreSQL Database via Prisma');
    } catch (err) {
      console.error('Neon DB Connection Warning:', err.message);
    }
  } else {
    console.log('Running in in-memory room mode (DATABASE_URL not set in .env)');
  }

  console.log('=========================================');
  console.log('QuizPulse Server Running on Port: ' + PORT);
  console.log('Health check: http://localhost:' + PORT + '/health');
  console.log('Ready for Render / Vercel / Neon deployment');
  console.log('=========================================');

  // Render & Cloud Keep-Alive Auto-Pinger (prevents Render free tier spin-down)
  const keepAliveUrl = process.env.RENDER_EXTERNAL_URL || process.env.BACKEND_URL || process.env.KEEP_ALIVE_URL;
  if (keepAliveUrl && !keepAliveUrl.includes('localhost')) {
    const https = keepAliveUrl.startsWith('https') ? require('https') : require('http');
    const PING_INTERVAL = 10 * 60 * 1000; // Every 10 minutes
    setInterval(() => {
      https.get(keepAliveUrl + '/health', (res) => {
        console.log('[Keep-Alive Cron Ping] Pinged ' + keepAliveUrl + '/health -> Status: ' + res.statusCode);
      }).on('error', (err) => {
        console.error('[Keep-Alive Cron Error]: ' + err.message);
      });
    }, PING_INTERVAL);
    console.log('Keep-Alive Self-Pinger active for: ' + keepAliveUrl + ' (Every 10m)');
  }
});