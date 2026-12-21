const incidentService = require('../services/incident.service');
const { sendSuccess } = require('../utils/response');

async function list(req, res) {
  const incidents = await incidentService.listIncidents(req.user.id, req.validated);
  sendSuccess(res, { incidents });
}

async function getOne(req, res) {
  const incident = await incidentService.getOwnedIncident(req.user.id, req.params.id);
  sendSuccess(res, { incident });
}

async function acknowledge(req, res) {
  const incident = await incidentService.acknowledgeIncident(req.user, req.params.id);
  sendSuccess(res, { incident });
}

async function addNote(req, res) {
  const incident = await incidentService.addNote(req.user, req.params.id, req.validated.text);
  sendSuccess(res, { incident }, 201);
}

module.exports = { list, getOne, acknowledge, addNote };
