const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { prisma } = require('../prisma/client');

const authRouter = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'quizpulse_super_secure_host_jwt_secret_key_2026';

// In-Memory Hosts store fallback (used if DATABASE_URL is not connected)
const inMemoryHosts = new Map();

// Helper: Generate JWT Token
const generateToken = (host) => {
  return jwt.sign(
    { id: host.id, email: host.email, name: host.name || host.email.split('@')[0] },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
};

// 1. Host Registration
authRouter.post('/register', async (req, res) => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const hashedPassword = await bcrypt.hash(password, 10);
    const displayName = name ? name.trim() : normalizedEmail.split('@')[0];

    // Neon PostgreSQL DB Mode
    if (process.env.DATABASE_URL) {
      const existingHost = await prisma.host.findUnique({
        where: { email: normalizedEmail }
      });

      if (existingHost) {
        return res.status(409).json({ error: 'A host account with this email already exists. Please login instead.' });
      }

      const newHost = await prisma.host.create({
        data: {
          email: normalizedEmail,
          password: hashedPassword,
          name: displayName
        }
      });

      const token = generateToken(newHost);
      return res.status(201).json({
        message: 'Host account registered successfully!',
        token,
        host: {
          id: newHost.id,
          email: newHost.email,
          name: newHost.name
        }
      });
    }

    // In-Memory Mode Fallback
    if (inMemoryHosts.has(normalizedEmail)) {
      return res.status(409).json({ error: 'Host account already exists.' });
    }

    const memHost = {
      id: 'host_' + Date.now().toString(36),
      email: normalizedEmail,
      password: hashedPassword,
      name: displayName
    };
    inMemoryHosts.set(normalizedEmail, memHost);

    const token = generateToken(memHost);
    return res.status(201).json({
      message: 'Host account registered (in-memory mode)',
      token,
      host: { id: memHost.id, email: memHost.email, name: memHost.name }
    });

  } catch (err) {
    console.error('[Auth Register Error]:', err);
    return res.status(500).json({ error: 'Server error during registration: ' + err.message });
  }
});

// 2. Host Login
authRouter.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Please provide both email/ID and password.' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Neon PostgreSQL DB Mode
    if (process.env.DATABASE_URL) {
      const host = await prisma.host.findUnique({
        where: { email: normalizedEmail }
      });

      if (!host) {
        return res.status(401).json({ error: 'No host account found with this email. Please sign up.' });
      }

      const isMatch = await bcrypt.compare(password, host.password);
      if (!isMatch) {
        return res.status(401).json({ error: 'Incorrect password. Please try again.' });
      }

      const token = generateToken(host);
      return res.json({
        message: 'Login successful!',
        token,
        host: {
          id: host.id,
          email: host.email,
          name: host.name
        }
      });
    }

    // In-Memory Mode Fallback
    const memHost = inMemoryHosts.get(normalizedEmail);
    if (!memHost) {
      return res.status(401).json({ error: 'Host account not found.' });
    }

    const isMatch = await bcrypt.compare(password, memHost.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }

    const token = generateToken(memHost);
    return res.json({
      message: 'Login successful (in-memory mode)',
      token,
      host: { id: memHost.id, email: memHost.email, name: memHost.name }
    });

  } catch (err) {
    console.error('[Auth Login Error]:', err);
    return res.status(500).json({ error: 'Server error during login: ' + err.message });
  }
});

// 3. Verify Token & Get Current Host Profile
authRouter.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authorization header missing or invalid.' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET);

    if (process.env.DATABASE_URL) {
      const host = await prisma.host.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, name: true, createdAt: true }
      });

      if (!host) {
        return res.status(404).json({ error: 'Host profile not found.' });
      }

      return res.json({ host });
    }

    return res.json({ host: decoded });

  } catch (err) {
    return res.status(401).json({ error: 'Session expired or invalid token.' });
  }
});

module.exports = { authRouter, JWT_SECRET };