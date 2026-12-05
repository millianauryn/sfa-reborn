import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { serveStatic } from '@hono/node-server/serve-static';
import { db, testConnection } from './db/connection.js';
import authRoutes from './routes/auth.js';
import salesRoutes from './routes/sales.js';
import adminRoutes from './routes/admin.js';
import adminUsersRoutes from './routes/admin-users.js';
import exportRoutes from './routes/export.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { securityHeaders } from './middleware/security-headers.js';

const app = new Hono();

// Middleware
app.use('*', cors({
  origin: ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:8081'],
  allowHeaders: ['Content-Type', 'Authorization'],
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  credentials: true,
}));

app.use('*', securityHeaders);

app.use('*', errorHandler);

// Health check
app.get('/health', async (c) => {
  const connected = await testConnection();
  return c.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    database: connected ? 'connected' : 'disconnected'
  });
});

// API Routes
app.route('/api/auth', authRoutes);
app.route('/api/sales', salesRoutes);
app.route('/api/admin', adminRoutes);
app.route('/api/admin/users', adminUsersRoutes);
app.route('/api/admin/export', exportRoutes);

// Serve uploaded photos
app.use('/uploads/*', serveStatic({ root: './' }));

// 404 handler
app.notFound(notFoundHandler);

// Start server
const PORT = parseInt(process.env.PORT || '3000');

export default {
  fetch: app.fetch,
  port: PORT,
};

console.log(`Server running on port ${PORT}`);