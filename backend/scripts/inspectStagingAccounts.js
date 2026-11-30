import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env.staging'), override: true });

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL } },
});

async function main() {
  console.log('--- USERS ---');
  const users = await prisma.user.findMany({
    select: { id: true, email: true, role: true, isActive: true },
  });
  console.table(users);

  console.log('--- CUSTOMERS ---');
  const customers = await prisma.customer.findMany({
    select: { id: true, customerCode: true, name: true, phone: true, status: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  console.table(customers);
}

main().catch(console.error).finally(() => prisma.$disconnect());
