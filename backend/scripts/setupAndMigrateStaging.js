/**
 * STAGING DATABASE SETUP & MIGRATION SCRIPT
 * Baramati Messwala (बारामतीचा डबेवाला)
 * 
 * Safety Rules:
 * 1. Prints ONLY the hostname of DATABASE_URL.
 * 2. Strictly halts if hostname is the production Supabase host.
 * 3. Applies Prisma schema to staging database only.
 */

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Explicitly load .env.staging
dotenv.config({ path: path.resolve(__dirname, '../.env.staging') });

const dbUrl = process.env.DATABASE_URL || '';
let dbHost = 'unknown';

try {
  const urlObj = new URL(dbUrl.replace(/^postgresql:\/\//, 'http://'));
  dbHost = urlObj.host;
} catch (e) {
  dbHost = 'unparseable';
}

console.log('====================================================');
console.log(`[SAFETY CHECK] Target DATABASE_URL Hostname: ${dbHost}`);
console.log('====================================================');

// Mandatory Safety Gate: Refuse production host
const PRODUCTION_HOST = 'kaiimhojwfgefbkiwzkm.supabase.co';
if (dbHost.includes(PRODUCTION_HOST) || dbUrl.includes(PRODUCTION_HOST)) {
  console.error('\n❌ FATAL SAFETY ABORT:');
  console.error(`DATABASE_URL hostname matches production host: ${PRODUCTION_HOST}`);
  console.error('Execution halted to protect live production data.\n');
  process.exit(1);
}

if (!dbHost.includes('127.0.0.1') && !dbHost.includes('localhost')) {
  console.error('\n❌ SAFETY ABORT: Staging database must be local (127.0.0.1 / localhost).');
  console.error(`Received: ${dbHost}`);
  process.exit(1);
}

console.log('✅ Safety verification passed: Target is safe local staging database.');
console.log('🚀 Pushing Prisma schema to staging database (127.0.0.1:5433/messmate_staging)...');

try {
  const output = execSync('npx prisma db push --schema=./prisma/schema.prisma', {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: dbUrl,
      DIRECT_URL: process.env.DIRECT_URL || dbUrl,
    },
    stdio: 'pipe',
  }).toString();
  console.log(output);

  console.log('🔍 Verifying connection and inspecting table counts in staging database...');
  const stagingPrisma = new PrismaClient({
    datasources: {
      db: {
        url: dbUrl,
      },
    },
  });

  const tableList = await stagingPrisma.$queryRaw`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    ORDER BY table_name;
  `;

  console.log(`✅ Staging database connected successfully! Found ${tableList.length} tables in public schema:`);
  console.log(tableList.map(t => t.table_name).join(', '));

  await stagingPrisma.$disconnect();
  console.log('\n🎉 Staging database setup and schema push complete!\n');
} catch (err) {
  console.error('❌ Failed to push schema to staging DB:', err.message);
  process.exit(1);
}
