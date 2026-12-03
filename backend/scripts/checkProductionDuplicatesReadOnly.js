import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

const prisma = new PrismaClient();

async function main() {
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
    orderBy: { createdAt: 'asc' },
  });

  console.log(`Total Customers in Production: ${customers.length}`);

  // Group by normalized 10-digit phone
  const byPhone = {};
  for (const c of customers) {
    const clean = (c.phone || '').replace(/[^0-9]/g, '').slice(-10);
    byPhone[clean] = byPhone[clean] || [];
    byPhone[clean].push(c);
  }

  console.log('\n--- DUPLICATE PHONES ---');
  let dupPhoneGroups = 0;
  for (const [phone, list] of Object.entries(byPhone)) {
    if (list.length > 1) {
      dupPhoneGroups++;
      console.log(`Phone ${phone} has ${list.length} records:`);
      console.table(list);
    }
  }
  if (dupPhoneGroups === 0) console.log('No duplicate phone numbers found.');

  // Group by name (case-insensitive trimmed)
  const byName = {};
  for (const c of customers) {
    const cleanName = (c.name || '').trim().toLowerCase();
    byName[cleanName] = byName[cleanName] || [];
    byName[cleanName].push(c);
  }

  console.log('\n--- DUPLICATE NAMES ---');
  for (const [name, list] of Object.entries(byName)) {
    if (list.length > 1) {
      console.log(`Name "${name}" has ${list.length} records:`);
      console.table(list);
    }
  }

  // Recent 10 registrations
  console.log('\n--- LAST 10 REGISTRATIONS ---');
  console.table(customers.slice(-10));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
