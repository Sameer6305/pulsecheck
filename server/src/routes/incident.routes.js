const { Router } = require('express');
const incidentController = require('../controllers/incident.controller');
const authenticate = require('../middleware/auth');
const validate = require('../middleware/validate');
const { listIncidentRules, noteRules } = require('../validators/incident.validators');

const router = Router();

router.use(authenticate);

router.get('/', validate(listIncidentRules), incidentController.list);
router.get('/:id', incidentController.getOne);
router.post('/:id/acknowledge', incidentController.acknowledge);
router.post('/:id/notes', validate(noteRules), incidentController.addNote);

module.exports = router;
