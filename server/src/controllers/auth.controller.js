/**
 * Controllers are thin: read validated input, call a service, send the response.
 * Business rules live in services so they can be tested without HTTP.
 */
const authService = require('../services/auth.service');
const { sendSuccess } = require('../utils/response');

async function register(req, res) {
  const result = await authService.register(req.validated);
  sendSuccess(res, result, 201);
}

async function login(req, res) {
  const result = await authService.login(req.validated);
  sendSuccess(res, result);
}

function me(req, res) {
  sendSuccess(res, { user: req.user });
}

module.exports = { register, login, me };
