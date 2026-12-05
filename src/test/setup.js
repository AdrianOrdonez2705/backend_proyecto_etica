import { randomBytes } from 'node:crypto';
// La suite unitaria no consume ENV reales ni escribe en la base de integración.
process.env.JWT_SECRET = randomBytes(48).toString('hex');
process.env.LOG_HASH_SECRET = randomBytes(48).toString('hex');
process.env.SUPABASE_URL = 'http://127.0.0.1:1';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-unitaria-no-utilizable';
process.env.JWT_CAMBIO_SECRET = randomBytes(48).toString('hex');
