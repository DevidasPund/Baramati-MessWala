import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

const prisma = new PrismaClient();

async function main() {
  const logs = await prisma.auditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 15,
  });

  console.log('Recent 15 audit logs in production:');
  for (const log of logs) {
    console.log(log.createdAt, log.action, log.entityType, log.entityId, log.details);
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
