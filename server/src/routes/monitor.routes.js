const { Router } = require('express');
const monitorController = require('../controllers/monitor.controller');
const statsController = require('../controllers/stats.controller');
const authenticate = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createMonitorRules,
  updateMonitorRules,
  historyRules,
} = require('../validators/monitor.validators');

const router = Router();

router.use(authenticate); // every monitor route needs a logged-in user

router.get('/', monitorController.list);
router.post('/', validate(createMonitorRules), monitorController.create);
router.get('/:id', monitorController.getOne);
router.patch('/:id', validate(updateMonitorRules), monitorController.update);
router.delete('/:id', monitorController.remove);
router.post('/:id/check', monitorController.checkNow);
router.get('/:id/stats', statsController.monitorStats);
router.get('/:id/checks', validate(historyRules), statsController.monitorChecks);

module.exports = router;
