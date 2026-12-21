const { Router } = require('express');
const statsController = require('../controllers/stats.controller');
const authenticate = require('../middleware/auth');

const router = Router();

router.use(authenticate);
router.get('/summary', statsController.dashboardSummary);

module.exports = router;
