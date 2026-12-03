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
    where: {
      OR: [
        { details: { contains: '8087900505' } },
        { details: { contains: 'Girish' } },
        { action: { contains: 'REGISTER' } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });

  console.log('Audit logs matching Girish / register:');
  console.table(logs);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
