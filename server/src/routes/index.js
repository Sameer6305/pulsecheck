/** Mounts every feature router under /api. New features add one line here. */
const { Router } = require('express');
const { health } = require('../controllers/health.controller');
const authRoutes = require('./auth.routes');
const monitorRoutes = require('./monitor.routes');
const incidentRoutes = require('./incident.routes');

const router = Router();

router.get('/health', health);
router.use('/auth', authRoutes);
router.use('/monitors', monitorRoutes);
router.use('/incidents', incidentRoutes);

module.exports = router;
