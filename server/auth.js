import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { findUserByEmail, findUserById, createUser } from './db.js';
import { ACCOUNT_ROLES, EMAIL_REGEX, isRealName } from '../shared/authRules.js';

const configuredSecret = process.env.JWT_SECRET?.trim();
if (!configuredSecret && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET must be configured in production.');
}
if (!configuredSecret && process.env.NODE_ENV !== 'test') {
  console.warn('JWT_SECRET is unset; sessions will not survive an API restart.');
}
const JWT_SECRET =
  configuredSecret ||
  (process.env.NODE_ENV === 'test'
    ? 'briefready-test-only-secret'
    : crypto.randomBytes(32).toString('hex'));
const TOKEN_TTL = '7d';

function signToken(user) {
  return jwt.sign(
    { sub: String(user._id), email: user.email, role: user.role || 'developer', name: user.name },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: TOKEN_TTL }
  );
}

function tokenFromRequest(req) {
  const header = req.headers.authorization || '';
  return /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim() || '';
}

function verifyToken(token) {
  const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  return {
    id: payload.sub,
    email: payload.email,
    role: payload.role || 'developer',
    name: payload.name
  };
}

export function requireAuth(req, res, next) {
  const token = tokenFromRequest(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  try {
    req.user = verifyToken(token);
    return next();
  } catch {
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

/**
 * Attach `req.user` when a valid bearer token is present, but never reject the
 * request. Used by public share links so signed-in viewers can be recorded.
 */
export function optionalAuth(req, _res, next) {
  const token = tokenFromRequest(req);
  if (token) {
    try {
      req.user = verifyToken(token);
    } catch {
      req.user = null;
    }
  }
  return next();
}

/**
 * Gate an endpoint to one account role. Clients can only view shared briefs and
 * post lightweight project requests; developers own the analysis workspace.
 */
export function requireAccountRole(role) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    if (req.user.role !== role) {
      return res.status(403).json({
        error:
          role === 'developer'
            ? 'Only developer accounts can create and edit analysed briefs.'
            : 'This action is not available for your account role.'
      });
    }
    return next();
  };
}

export async function handleRegister(req, res) {
  const { name, email, password, role } = req.body || {};
  if (!isRealName(name)) {
    return res.status(400).json({ error: 'Enter your full real name (2–80 letters).' });
  }
  if (!EMAIL_REGEX.test(String(email || '').trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!password || typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  const requestedRole = role === undefined || role === '' ? 'developer' : String(role).toLowerCase();
  if (!ACCOUNT_ROLES.includes(requestedRole)) {
    return res.status(400).json({ error: 'Choose either the Client or Developer role.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = await findUserByEmail(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await createUser({
    name: name.trim().replace(/\s+/g, ' '),
    email: normalizedEmail,
    passwordHash,
    role: requestedRole
  });
  const token = signToken(user);

  return res.status(201).json({ token, user });
}

export async function handleLogin(req, res) {
  const { email, password, role } = req.body || {};
  if (
    typeof email !== 'string' ||
    !EMAIL_REGEX.test(email.trim()) ||
    typeof password !== 'string' ||
    !password
  ) {
    return res.status(400).json({ error: 'A valid email and password are required.' });
  }
  if (role !== undefined && role !== '' && !ACCOUNT_ROLES.includes(String(role).toLowerCase())) {
    return res.status(400).json({ error: 'Choose either the Client or Developer role.' });
  }

  const user = await findUserByEmail(email.trim().toLowerCase());
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const requestedRole = role ? String(role).toLowerCase() : '';
  if (
    requestedRole &&
    ACCOUNT_ROLES.includes(user.role) &&
    user.role !== requestedRole
  ) {
    return res.status(403).json({
      error: `This account is registered as a ${user.role}. Please sign in with the matching role.`
    });
  }

  const safeUser = {
    _id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role || 'developer'
  };
  const token = signToken(safeUser);
  return res.json({ token, user: safeUser });
}

export async function handleMe(req, res) {
  const user = await findUserById(req.user.id);
  if (!user) {
    return res.status(404).json({ error: 'User account not found.' });
  }
  return res.json({
    user: {
      _id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role || 'developer'
    }
  });
}
