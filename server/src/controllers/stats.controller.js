const statsService = require('../services/stats.service');
const { sendSuccess } = require('../utils/response');

async function monitorStats(req, res) {
  const stats = await statsService.getMonitorStats(req.user.id, req.params.id);
  sendSuccess(res, { stats });
}

async function monitorChecks(req, res) {
  const history = await statsService.getCheckHistory(
    req.user.id,
    req.params.id,
    req.validated.range,
  );
  sendSuccess(res, history);
}

async function dashboardSummary(req, res) {
  const summary = await statsService.getDashboardSummary(req.user.id);
  sendSuccess(res, summary);
}

module.exports = { monitorStats, monitorChecks, dashboardSummary };
