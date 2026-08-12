const crypto = require('crypto');
const { read, write } = require('../utils/fileStore');

const hashPassword = (password, salt = crypto.randomBytes(16).toString('hex')) => {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
};
const passwordsMatch = (password, stored) => {
  const [salt, saved] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(saved, 'hex'), Buffer.from(candidate, 'hex'));
};
const cleanUser = ({ id, username, name }) => ({ id, username, name });

function register({ username, name, password }) {
  username = String(username || '').trim().toLowerCase();
  name = String(name || '').trim();
  if (!/^[a-z0-9_.-]{3,30}$/.test(username)) throw new Error('Use a 3–30 character username (letters, numbers, . _ -).');
  if (password.length < 6) throw new Error('Password must be at least 6 characters.');
  const users = read('users.json');
  if (users.some((user) => user.username === username)) throw new Error('That username is already registered.');
  const user = { id: crypto.randomUUID(), username, name: name || username, passwordHash: hashPassword(password) };
  users.push(user); write('users.json', users); write('session.json', { userId: user.id });
  return cleanUser(user);
}

function login({ username, password }) {
  const user = read('users.json').find((item) => item.username === String(username || '').trim().toLowerCase());
  if (!user || !passwordsMatch(String(password || ''), user.passwordHash)) throw new Error('Incorrect username or password.');
  write('session.json', { userId: user.id });
  return cleanUser(user);
}

function logout() { write('session.json', {}); return true; }
function currentUser() {
  const session = read('session.json');
  if (!session.userId) return null;
  const user = read('users.json').find((item) => item.id === session.userId);
  return user ? cleanUser(user) : null;
}
module.exports = { register, login, logout, currentUser };
