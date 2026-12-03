import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

const prisma = new PrismaClient();

async function main() {
  const customerId = '0a5386e5-5fd6-48d5-960f-5b24751ade3d';

  const subs = await prisma.subscription.findMany({ where: { customerId } });
  console.log('Subscriptions:', subs.length);
  console.table(subs);

  const leaves = await prisma.mealSkipRequest.findMany({ where: { customerId } });
  console.log('MealSkipRequests (Leaves):', leaves.length);
  console.table(leaves);

  const extras = await prisma.extraMealRequest.findMany({ where: { customerId } });
  console.log('ExtraMealRequests:', extras.length);
  console.table(extras);

  const invoices = await prisma.invoice.findMany({ where: { customerId } });
  console.log('Invoices:', invoices.length);
  console.table(invoices);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
