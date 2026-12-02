import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { RefreshSession } from '../src/models/refresh-session.js';
import { User } from '../src/models/user.js';

const passwords = 'a long demo password';
const enrollmentSecret = 'test-only-enrollment-secret-32-characters';
const config = {
  secureCookies: true,
  accessSecret: new Uint8Array(32).fill(71),
  adminEnrollmentSecret: enrollmentSecret,
  corsOrigins: ['https://app.example.test'],
};

function fixture() {
  const accounts = new Map();
  const sessions = new Map();
  const newRecord = (fields) => ({ _id: new mongoose.Types.ObjectId(), ...fields });
  const save = (collection, record) => {
    collection.set(String(record._id), record);
    return record;
  };
  const matchingSession = ({ _id, userId, tokenHash, expiresAt }) => Array.from(sessions.values()).find(
    (session) => (!_id || String(session._id) === String(_id))
      && (!userId || String(session.userId) === String(userId))
      && (!tokenHash || session.tokenHash === tokenHash)
      && (!expiresAt || session.expiresAt > expiresAt.$gt),
  );

  return {
    store: { accounts, sessions },
    users: {
      async create(fields) {
        if (Array.from(accounts.values()).some((user) => user.phoneNumber === fields.phoneNumber)) {
          throw Object.assign(new Error('Duplicate fixture phone number'), { code: 11000 });
        }
        return save(accounts, newRecord(fields));
      },
      findOne({ phoneNumber, role }) {
        return {
          select: async () => Array.from(accounts.values())
            .find((user) => user.phoneNumber === phoneNumber && role.$in.includes(user.role)),
        };
      },
      async findById(id) {
        return accounts.get(String(id));
      },
      async findOneAndUpdate({ _id, role }, { $set }) {
        const user = accounts.get(String(_id));
        if (user?.role === role) return save(accounts, { ...user, ...$set });
      },
    },
    refreshSessions: {
      async create(fields) {
        return save(sessions, newRecord(fields));
      },
      async exists(filter) {
        return matchingSession(filter);
      },
      async findOneAndUpdate(filter, { $set }) {
        const session = matchingSession(filter);
        if (session) return save(sessions, { ...session, ...$set });
      },
      async deleteOne(filter) {
        const session = matchingSession(filter);
        if (session) sessions.delete(String(session._id));
      },
    },
  };
}

test('account API validates roles and rotates and revokes sessions', async (t) => {
  let models;
  let readHashes;
  if (process.env.MARKETWATCH_TEST_MONGO === '1') {
    const dbName = `marketwatch_test_${randomUUID().replaceAll('-', '')}`;
    const uri = `mongodb://127.0.0.1:27017/${dbName}`;
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
    t.after(async () => {
      try {
        if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
      } finally {
        await mongoose.disconnect();
      }
    });
    await Promise.all([User.init(), RefreshSession.init()]);
    models = { users: User, refreshSessions: RefreshSession };
    readHashes = async (id) => ({
      passwordHash: (await User.findById(id).select('+passwordHash')).passwordHash,
      tokenHashes: (await RefreshSession.find({ userId: id })).map(({ tokenHash }) => tokenHash),
    });
  } else {
    const { store, ...stubs } = fixture();
    models = stubs;
    readHashes = async (id) => ({
      passwordHash: store.accounts.get(id).passwordHash,
      tokenHashes: Array.from(store.sessions.values())
        .filter(({ userId }) => String(userId) === id).map(({ tokenHash }) => tokenHash),
    });
  }
  const server = createApp(config, models).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  async function call(path, { method = 'POST', body, headers = {} } = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = response.status === 204 ? null : await response.json();
    const setCookie = response.headers.get('set-cookie');
    return { status: response.status, data, setCookie, cookie: setCookie?.split(';')[0] };
  }

  const customerData = { firstName: '  Ali ', lastName: 'Valiyev', phoneNumber: '90 000 00 01' };
  const customer = await call('/auth/register/customer', { body: customerData });
  assert.equal(customer.status, 201);
  assert.equal(customer.data.user.phoneNumber, '+998900000001');
  assert.equal(customer.data.user.firstName, 'Ali');
  assert.equal(customer.data.user.role, 'customer');
  assert.equal(customer.cookie, undefined);
  assert.equal(customer.data.token, undefined);
  assert.equal((await call('/auth/register/customer', { body: { ...customerData, role: 'admin' } })).status, 400);
  assert.equal((await call('/auth/register/customer', { body: customerData })).status, 409);
  assert.equal((await call('/auth/login', { body: { phoneNumber: customerData.phoneNumber, password: passwords } })).status, 401);

  const merchantData = { phoneNumber: '+998 90 000 00 02', password: passwords };
  const adminData = { phoneNumber: '900000003', password: passwords };
  const merchant = await call('/auth/register/merchant', { body: merchantData });
  assert.equal(merchant.status, 201);
  assert.equal(merchant.data.user.onboardingComplete, false);
  assert.equal(merchant.data.user.passwordHash, undefined);
  assert.equal((await call('/auth/register/admin', { body: adminData })).status, 403);
  assert.equal((await call('/auth/register/admin', {
    body: adminData,
    headers: { 'x-admin-enrollment-secret': 'invalid-secret' },
  })).status, 403);
  const admin = await call('/auth/register/admin', {
    body: adminData,
    headers: { 'x-admin-enrollment-secret': enrollmentSecret },
  });
  assert.equal(admin.status, 201);
  assert.equal(admin.data.user.role, 'admin');

  const signIn = await call('/auth/login', { body: merchantData });
  const adminSignIn = await call('/auth/login', { body: adminData });
  assert.equal(signIn.status, 200);
  assert.equal(adminSignIn.status, 200);
  assert.match(signIn.setCookie, /HttpOnly/);
  assert.match(signIn.setCookie, /Secure/);
  assert.match(signIn.setCookie, /SameSite=Strict/);
  const hashes = await readHashes(merchant.data.user.id);
  assert.match(hashes.passwordHash, /^\$argon2id\$/);
  assert.equal(hashes.tokenHashes.length, 1);
  assert.match(hashes.tokenHashes[0], /^[a-f0-9]{64}$/);
  assert.equal(signIn.cookie.includes(hashes.tokenHashes[0]), false);

  const bearer = (token) => ({ authorization: `Bearer ${token}` });
  assert.equal(signIn.data.user.companyId, null);
  assert.equal(signIn.data.user.companyStatus, null);
  assert.equal(signIn.data.user.merchantProfile, undefined);

  const oldCookie = { cookie: signIn.cookie };
  assert.equal((await call('/auth/refresh', {
    headers: { ...oldCookie, origin: 'https://other.example.test' },
  })).status, 403);
  const refreshes = await Promise.all([
    call('/auth/refresh', { headers: oldCookie }),
    call('/auth/refresh', { headers: oldCookie }),
  ]);
  assert.deepEqual(refreshes.map(({ status }) => status).sort(), [200, 401]);
  const refreshed = refreshes.find(({ status }) => status === 200);
  assert.notEqual(refreshed.cookie, signIn.cookie);
  assert.notEqual(refreshed.data.token, signIn.data.token);
  const me = (token) => call('/auth/me', { method: 'GET', headers: bearer(token) });
  assert.equal((await me(refreshed.data.token)).status, 200);
  const logout = await call('/auth/logout', { headers: { cookie: refreshed.cookie } });
  assert.equal(logout.status, 204);
  assert.equal((await call('/auth/refresh', { headers: { cookie: refreshed.cookie } })).status, 401);
  assert.equal((await me(refreshed.data.token)).status, 401);
});
