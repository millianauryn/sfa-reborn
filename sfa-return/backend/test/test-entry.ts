// Test entry point - sets up environment before any modules are loaded
process.env.JWT_SECRET = 'test-secret-key-for-testing-only-32chars-long-enough';
process.env.SALES_JWT_SECRET = 'test-sales-secret-key-for-testing-32chars-long';
process.env.DB_HOST = 'localhost';
process.env.DB_PORT = '3306';
process.env.DB_USER = 'root';
process.env.DB_PASSWORD = '';
process.env.DB_NAME = 'sfa_db';
process.env.PORT = '3001';
process.env.NODE_ENV = 'test';
process.env.BASE_URL = 'http://localhost:3001';
process.env.UPLOAD_DIR = './uploads/photos';
process.env.ALLOWED_PHOTO_HOSTS = 'localhost';

// Now import and run tests
import { run } from 'vitest';

await run([]);