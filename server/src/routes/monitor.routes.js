const { Router } = require('express');
const monitorController = require('../controllers/monitor.controller');
const authenticate = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createMonitorRules, updateMonitorRules } = require('../validators/monitor.validators');

const router = Router();

router.use(authenticate); // every monitor route needs a logged-in user

router.get('/', monitorController.list);
router.post('/', validate(createMonitorRules), monitorController.create);
router.get('/:id', monitorController.getOne);
router.patch('/:id', validate(updateMonitorRules), monitorController.update);
router.delete('/:id', monitorController.remove);
router.post('/:id/check', monitorController.checkNow);

module.exports = router;
