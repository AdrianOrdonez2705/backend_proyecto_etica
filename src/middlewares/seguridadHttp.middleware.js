const helmet = require('helmet');

// Sustituye la única instancia global de Helmet; no agrega una segunda capa.
const cabecerasApi = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'none'"],
    },
  },
  xFrameOptions: { action: 'deny' },
  referrerPolicy: { policy: 'no-referrer' },
  strictTransportSecurity: false,
});
const hsts = helmet.strictTransportSecurity({ maxAge: 31536000, includeSubDomains: false });

function seguridadHttpMiddleware(req, res, next) {
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.set('Cache-Control', 'no-store');
  cabecerasApi(req, res, () => {
    // req.secure respeta la configuración existente de trust proxy.
    if (process.env.NODE_ENV === 'production' && req.secure) return hsts(req, res, next);
    next();
  });
}

module.exports = { seguridadHttpMiddleware };
