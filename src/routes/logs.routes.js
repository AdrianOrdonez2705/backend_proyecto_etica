const router = require('express').Router();
const { verificarAutenticacion } = require('../middlewares/auth.middleware');
const { verificarOSI } = require('../middlewares/osi.middleware');
const controlador = require('../controllers/logs.controller');
const { validarParametros } = require('../middlewares/validarParametros.middleware');
router.use(verificarAutenticacion, verificarOSI);
router.get('/', controlador.listar);
router.get('/:id', validarParametros({ id: 'uuid' }), controlador.detalle);
module.exports = router;
