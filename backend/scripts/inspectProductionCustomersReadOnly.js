import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

const prisma = new PrismaClient();

async function main() {
  const dbUrl = process.env.DATABASE_URL || '';
  console.log(`Database Host: ${dbUrl ? new URL(dbUrl).host : 'unset'}`);

  console.log('READ-ONLY CHECK OF CUSTOMERS IN PRODUCTION SUPABASE:');
  const customers = await prisma.customer.findMany({
    select: {
      id: true,
      customerCode: true,
      name: true,
      phone: true,
      email: true,
      status: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });

  console.table(customers);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
