# ⚡ QuizPulse — Realtime Interactive Quiz & Live Presenter Platform

[![Next.js 14](https://img.shields.io/badge/Next.js-14.2-black?style=flat&logo=next.js)](https://nextjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-18+-green?style=flat&logo=node.js)](https://nodejs.org/)
[![Socket.io](https://img.shields.io/badge/Socket.io-4.8-blue?style=flat&logo=socket.io)](https://socket.io/)
[![Prisma](https://img.shields.io/badge/Prisma-6.3-indigo?style=flat&logo=prisma)](https://www.prisma.io/)
[![Neon PostgreSQL](https://img.shields.io/badge/Neon-Serverless_PostgreSQL-00e599?style=flat&logo=postgresql)](https://neon.tech/)
[![Deployment: Vercel + Render](https://img.shields.io/badge/Deploy-Vercel%20%2B%20Render-blueviolet?style=flat)](https://render.com)

**QuizPulse** is a realtime multiplayer quiz and live audience engagement platform (inspired by Slido, Kahoot, and Mentimeter). It features synchronized presenter screens, high-resolution QR code join modals, speed-decay scoring, strict multi-correct answer validation, 60-second host reconnection recovery, and support for 1,000+ concurrent players across multiple isolated quiz rooms.

---

## 🌟 Key Features

### 🎙️ Host & Presenter Screen (`/host`)
* **Realtime Synchronization:** Synchronized countdown timers, live response bar charts, and answer distribution.
* **Instant QR Code Joining:** 1-click modal displaying a crisp QR code for audiences to scan and join instantly from smartphones.
* **60-Second Host Recovery Grace Period:** Accidental browser refreshes, tab closures, or network drops are automatically restored via a secure cryptographic token stored in `localStorage`.
* **Multi-Room Concurrency:** Multiple independent hosts can run distinct quizzes simultaneously with unique 6-digit PIN codes (`#XXXXXX`).
* **Visual Slide Strip & Editor:** Rapidly add, reorder, duplicate, customize points (50–300 pts), and set countdown limits (10s–60s) per question.

### 📱 Mobile Participant Game Client (`/play`)
* **Zero App Install / Zero Signup:** Participants enter with a 6-digit PIN and display name.
* **Adaptive Single vs Multi-Choice Touch Grid:** Auto-switches between radio buttons (single correct) and checkboxes with multi-selection submit bars (multi-correct).
* **Speed-Decay Scoring Engine:** Points decay proportionally based on answer submission speed:
  $$\text{Points} = \text{Base Points} \times \left(0.5 + 0.5 \times \frac{\text{Time Remaining}}{\text{Time Limit}}\right)$$
* **Strict Multi-Correct Penalty Rule:** If any incorrect option is selected, score awarded is strictly **0 points**. Full or divided points are awarded only when chosen options are correct.
* **Instant Timeout Screen:** When the timer hits 0s, inputs are locked immediately with a neutral holding state until results are revealed by the presenter.
* **Player Soft-Disconnect Recovery:** Disconnected participants can rejoin with their nickname to restore their active score and standing.

### 📊 Live Speed Leaderboard & Podium
* Realtime Top 10 rankings with millisecond response time averages (`avgTimeMs`).
* Gold, Silver, and Bronze celebratory podium screen with particle confetti animations.

---

## 🏗️ System Architecture

```
                               ┌────────────────────────┐
                               │  Vercel Edge Network   │
                               │   (Next.js Frontend)   │
                               └───────────┬────────────┘
                                           │
                        WebSocket (Socket.io) / REST API
                                           │
                               ┌───────────▼────────────┐
                               │    Render Web Server   │
                               │  (Express + Socket.io) │
                               └───────────┬────────────┘
                                           │
                               ┌───────────▼────────────┐
                               │   Neon Serverless DB   │
                               │ (PostgreSQL via Prisma)│
                               └────────────────────────┘
```

---

## 📂 Project Structure

```
QuizPulse/
├── .github/
│   └── workflows/
│       └── render-keep-alive.yml   # 24/7 Keep-Alive Cron (pings Render every 10m)
├── backend/
│   ├── prisma/
│   │   ├── client.js               # Prisma Neon database client
│   │   ├── schema.prisma           # Neon PostgreSQL schemas
│   │   └── seed.js                 # Initial trivia questions
│   ├── routes/
│   │   └── createQuestion.routes.js # REST API endpoints
│   ├── index.js                    # Express + Socket.io Server + Self-Pinger
│   ├── quizEngine.js               # Realtime Concurrency & Scoring Engine
│   └── package.json
└── frontend/
    ├── app/
    │   ├── host/page.tsx           # Host Presenter View & Quiz Builder
    │   ├── play/page.tsx           # Mobile Participant Client & Leaderboards
    │   ├── studio/page.tsx         # Quiz Studio Workspace
    │   ├── globals.css             # Unified SaaS tokens & mobile breakpoints
    │   ├── layout.tsx              # Root layout with Season Sans typography
    │   └── page.tsx                # Landing page with Quick PIN join
    ├── components/
    │   ├── Navbar.tsx              # Responsive navigation with mobile hamburger
    │   └── Footer.tsx              # Standard footer
    ├── lib/
    │   └── config.ts               # Backend URL environment resolver
    ├── types/
    │   └── quiz.ts                 # TypeScript data contracts
    └── package.json
```

---

## 🚀 Deployment Guide

### 1. Deploying the Backend on [Render](https://render.com)

1. Create a **New Web Service** on Render and connect your GitHub repository.
2. Configure the following service settings:
   * **Name:** `quizpulse-backend`
   * **Root Directory:** `backend`
   * **Environment:** `Node`
   * **Build Command:** `npm install && npx prisma generate`
   * **Start Command:** `node index.js`
3. Add the following **Environment Variables** in the Render Dashboard:

| Variable Name | Example / Value | Description |
|---|---|---|
| `PORT` | `8080` | Server listening port |
| `DATABASE_URL` | `postgresql://neondb_owner:password@ep-xyz.us-east-2.aws.neon.tech/neondb?sslmode=require` | Your Neon PostgreSQL connection string |
| `RENDER_EXTERNAL_URL` | `https://quizpulse-backend.onrender.com` | Your Render public URL (enables automatic keep-alive self-ping) |

4. Click **Deploy Web Service**. Once deployed, your backend URL will be:  
   `https://quizpulse-backend.onrender.com`

---

### 2. Deploying the Frontend on [Vercel](https://vercel.com)

1. Import your GitHub repository on Vercel.
2. In the project configuration:
   * **Framework Preset:** `Next.js`
   * **Root Directory:** Click **Edit** and choose `frontend`
   * **Build Command:** `next build` (default)
3. Add the following **Environment Variable**:

| Variable Name | Value | Description |
|---|---|---|
| `NEXT_PUBLIC_BACKEND_URL` | `https://quizpulse-backend.onrender.com` | The public URL of your Render backend |

4. Click **Deploy**. Vercel will build and serve your frontend globally.

---

## ⏱️ Keeping Render Active 24/7 (Preventing Sleep)

Free tier Web Services on Render automatically spin down after 15 minutes of inactivity. **QuizPulse includes 2 built-in mechanisms to ensure your Render backend stays active 24/7 with zero cold starts**:

### Method A: Built-in Server Auto-Pinger
In `backend/index.js`, when `RENDER_EXTERNAL_URL` is set, the server automatically pings its own `/health` endpoint every 10 minutes:
```javascript
// Render & Cloud Keep-Alive Auto-Pinger
const keepAliveUrl = process.env.RENDER_EXTERNAL_URL;
if (keepAliveUrl) {
  setInterval(() => {
    https.get(`${keepAliveUrl}/health`);
  }, 10 * 60 * 1000);
}
```

### Method B: GitHub Actions Cron Workflow (`.github/workflows/render-keep-alive.yml`)
A standalone GitHub Actions workflow runs every 10 minutes (`*/10 * * * *`) to send an HTTP GET request to your Render backend `/health` endpoint.
* To customize your URL, set the repository secret `RENDER_BACKEND_URL` in your GitHub repo settings under **Settings &rarr; Secrets and variables &rarr; Actions &rarr; New repository secret**.

---

## 💻 Local Development

### Prerequisites
* **Node.js:** v18.0.0 or higher
* **npm:** v9.0.0 or higher

### 1. Start the Backend
```bash
cd backend
npm install
node index.js
```
* Backend runs on: `http://localhost:8080`
* Health check: `http://localhost:8080/health`

### 2. Start the Frontend
```bash
cd frontend
npm install
npm run dev -- -p 3001
```
* Frontend runs on: `http://localhost:3001`
* Presenter View: `http://localhost:3001/host`
* Participant Screen: `http://localhost:3001/play`

---

## 📄 License
MIT License. Created with ❤️ for interactive live presentations and trivia events.
