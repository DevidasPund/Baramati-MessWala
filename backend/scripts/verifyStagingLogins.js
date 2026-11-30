import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { generateToken, verifyToken } from '../src/utils/tokens.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env.staging'), override: true });

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL } },
});

async function testLogins() {
  console.log('Testing Staging Logins...');

  // 1. Test Admin Login
  const admin = await prisma.user.findUnique({
    where: { email: 'admin@baramatimesswala.com' },
  });
  if (!admin) throw new Error('Admin not found');
  const adminPassMatch = await bcrypt.compare('Admin@123', admin.passwordHash);
  console.log('Admin Password Match (Admin@123):', adminPassMatch);
  if (!adminPassMatch) throw new Error('Admin password does not match');

  const adminToken = generateToken({
    userId: admin.id,
    email: admin.email,
    role: admin.role,
  });
  const decodedAdmin = verifyToken(adminToken);
  console.log('Admin Token Verified, Role:', decodedAdmin.role);

  // 2. Test Customer Login
  const customer = await prisma.customer.findFirst({
    where: { phone: '9999900001' },
    include: { user: true },
  });
  if (!customer) throw new Error('Customer 9999900001 not found');
  const custPassMatch = await bcrypt.compare('DummyCust@99901#', customer.user.passwordHash);
  console.log('Customer Password Match (DummyCust@99901#):', custPassMatch);
  if (!custPassMatch) throw new Error('Customer password does not match');

  const custToken = generateToken({
    userId: customer.user.id,
    email: customer.user.email,
    role: customer.user.role,
  });
  const decodedCust = verifyToken(custToken);
  console.log('Customer Token Verified, Role:', decodedCust.role, 'Status:', customer.status);

  console.log('ALL STAGING AUTH VERIFICATIONS PASSED SUCCESSFULLY!');
}

testLogins()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
