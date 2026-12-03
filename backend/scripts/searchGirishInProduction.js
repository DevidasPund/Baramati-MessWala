import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

const prisma = new PrismaClient();

async function main() {
  const matches = await prisma.customer.findMany({
    where: {
      OR: [
        { name: { contains: 'Girish', mode: 'insensitive' } },
        { name: { contains: 'sabale', mode: 'insensitive' } },
        { phone: { contains: '8087900505' } },
        { email: { contains: 'girish', mode: 'insensitive' } },
      ],
    },
    include: {
      user: {
        select: { id: true, email: true, role: true, isActive: true },
      },
      subscriptions: true,
    },
  });

  console.log('Matches for Girish in production:', matches.length);
  for (const m of matches) {
    console.log({
      id: m.id,
      customerCode: m.customerCode,
      name: m.name,
      phone: m.phone,
      email: m.email,
      status: m.status,
      createdAt: m.createdAt,
      user: m.user,
      subscriptionsCount: m.subscriptions.length,
    });
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
