// SFA Return — Server entry (the app itself lives in src/app.ts so tests can import it)
import { app } from './app';

const PORT = Number(process.env.PORT || 3001);

if (process.env.NODE_ENV === 'production' && !process.env.SUPERADMIN_PASSWORD) {
  console.error('SUPERADMIN_PASSWORD is required in production. Set it in the environment and restart.');
  process.exit(1);
}

app.listen(PORT);

console.log(`SFA Return Backend listening on http://localhost:${PORT}`);
console.log(`Health: http://localhost:${PORT}/api/health`);
