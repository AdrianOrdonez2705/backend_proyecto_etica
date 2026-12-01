const router = require('express').Router();
const { verificarAutenticacion } = require('../middlewares/auth.middleware');
const { verificarOSI } = require('../middlewares/osi.middleware');
const controlador = require('../controllers/logs.controller');
router.use(verificarAutenticacion, verificarOSI);
router.get('/', controlador.listar);
router.get('/:id', controlador.detalle);
module.exports = router;
