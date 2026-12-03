import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load staging environment strictly overriding any default .env values
dotenv.config({ path: path.resolve(__dirname, '../.env.staging'), override: true });
process.env.PORT = '5000';
process.env.OWNER_PHONE = '9209184035';

const dbUrl = process.env.DATABASE_URL || '';
if (!dbUrl.includes('127.0.0.1:5433') || dbUrl.includes('supabase.co')) {
  console.error('❌ SAFETY ABORT: Staging server refused to start — DATABASE_URL does not point to 127.0.0.1:5433!');
  process.exit(1);
}

console.log('🔒 Starting Staging Backend strictly on 127.0.0.1:5433 (Port 5000)...');
await import('../src/server.js');
