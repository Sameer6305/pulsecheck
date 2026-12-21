const jwt = require('jsonwebtoken');
const User = require('../src/models/User');
const { app, request, registerUser, authHeader } = require('./helpers');

const SECRET = process.env.JWT_SECRET;

describe('POST /api/auth/register', () => {
  const valid = { name: 'Ada Lovelace', email: 'Ada@Example.com', password: 'password123' };

  it('creates a user and returns a token without exposing the password', async () => {
    const res = await request(app).post('/api/auth/register').send(valid);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.com' });
    expect(res.body.data.user.id).toEqual(expect.any(String));
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data.user).not.toHaveProperty('_id');
  });

  it('stores a bcrypt hash, never the plain password', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const stored = await User.findOne({ email: 'ada@example.com' }).select('+passwordHash');

    expect(stored.passwordHash).not.toBe(valid.password);
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('rejects a duplicate email regardless of letter case', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...valid, email: 'ADA@example.com' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'CONFLICT', message: expect.any(String) },
    });
  });

  it('returns a 400 with one message per invalid field', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '', email: 'not-an-email', password: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const fields = res.body.error.details.map((d) => d.field).sort();
    expect(fields).toEqual(['email', 'name', 'password']);
  });

  it('rejects passwords longer than bcrypt can use', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...valid, password: 'a'.repeat(73) });

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('password');
  });

  it('ignores fields that are not part of the form (no mass assignment)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...valid, passwordHash: 'injected', _id: '507f1f77bcf86cd799439011' });

    expect(res.status).toBe(201);
    expect(res.body.data.user.id).not.toBe('507f1f77bcf86cd799439011');
    const stored = await User.findOne({ email: 'ada@example.com' }).select('+passwordHash');
    expect(stored.passwordHash).not.toBe('injected');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with the right credentials', async () => {
    const { user, password } = await registerUser();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email.toUpperCase(), password });

    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user.email).toBe(user.email);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('returns the same 401 for a wrong password and an unknown email', async () => {
    const { user } = await registerUser();

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'password123' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error).toEqual(unknownEmail.body.error);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('validates the login form', async () => {
    const res = await request(app).post('/api/auth/login').send({});

    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d) => d.field).sort();
    expect(fields).toEqual(['email', 'password']);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the current user for a valid token', async () => {
    const { token, user } = await registerUser();
    const res = await request(app).get('/api/auth/me').set(authHeader(token));

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ id: user.id, email: user.email });
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects a malformed token', async () => {
    const res = await request(app).get('/api/auth/me').set(authHeader('not.a.jwt'));

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects a token signed with a different secret', async () => {
    const { user } = await registerUser();
    const forged = jwt.sign({}, 'some-other-secret', { subject: user.id });
    const res = await request(app).get('/api/auth/me').set(authHeader(forged));

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('tells the client when the token has expired', async () => {
    const { user } = await registerUser();
    const expired = jwt.sign({ exp: Math.floor(Date.now() / 1000) - 60 }, SECRET, {
      subject: user.id,
    });
    const res = await request(app).get('/api/auth/me').set(authHeader(expired));

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('rejects a valid token whose user no longer exists', async () => {
    const { token, user } = await registerUser();
    await User.findByIdAndDelete(user.id);
    const res = await request(app).get('/api/auth/me').set(authHeader(token));

    expect(res.status).toBe(401);
  });
});

describe('app-level behaviour', () => {
  it('reports health when the database is connected', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
  });

  it('returns a 404 in the standard error shape for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found: GET /api/does-not-exist' },
    });
  });

  it('returns a 400 for a malformed JSON body', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Request body is not valid JSON');
  });

  it('sets security headers', async () => {
    const res = await request(app).get('/api/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers).not.toHaveProperty('x-powered-by');
  });
});
