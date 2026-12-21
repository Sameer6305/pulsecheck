const monitorService = require('../services/monitor.service');
const { sendSuccess } = require('../utils/response');

async function list(req, res) {
  const monitors = await monitorService.listMonitors(req.user.id);
  sendSuccess(res, { monitors });
}

async function create(req, res) {
  const monitor = await monitorService.createMonitor(req.user.id, req.validated);
  sendSuccess(res, { monitor }, 201);
}

async function getOne(req, res) {
  const monitor = await monitorService.getOwnedMonitor(req.user.id, req.params.id);
  sendSuccess(res, { monitor });
}

async function update(req, res) {
  const monitor = await monitorService.updateMonitor(req.user.id, req.params.id, req.validated);
  sendSuccess(res, { monitor });
}

async function remove(req, res) {
  await monitorService.deleteMonitor(req.user.id, req.params.id);
  sendSuccess(res, { deleted: true });
}

module.exports = { list, create, getOne, update, remove };
