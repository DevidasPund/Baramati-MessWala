/**
 * SEED DUMMY CUSTOMER IN STAGING DATABASE
 * Baramati Messwala (बारामतीचा डबेवाला)
 * 
 * Safety Rules:
 * 1. Strictly refuses to run against production Supabase host.
 * 2. Only creates/updates customer 9999900001 in isolated staging database.
 */

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import { getNextCustomerCode } from '../src/utils/customerCodeGenerator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env.staging'), override: true });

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

// Mandatory Safety Gate
const PRODUCTION_HOST = 'kaiimhojwfgefbkiwzkm.supabase.co';
if (dbHost.includes(PRODUCTION_HOST) || dbUrl.includes(PRODUCTION_HOST)) {
  console.error('\n❌ FATAL SAFETY ABORT:');
  console.error(`DATABASE_URL points to production Supabase host (${PRODUCTION_HOST})!`);
  console.error('Refusing to execute.\n');
  process.exit(1);
}

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: dbUrl,
    },
  },
});

async function main() {
  const targetPhone = '9999900001';
  const plainPassword = 'DummyCust@99901#';
  const cleanPhone = targetPhone.replace(/[^0-9]/g, '').slice(-10);
  const email = `${cleanPhone}@customer.baramatimesswala.com`;

  console.log(`Checking existing customer with phone: ${cleanPhone}...`);
  const existingCustomer = await prisma.customer.findFirst({
    where: {
      OR: [
        { phone: cleanPhone },
        { phone: { contains: cleanPhone } },
        { email },
      ],
    },
    include: { user: true },
  });

  if (existingCustomer) {
    console.log(`Customer already exists in staging: ${existingCustomer.customerCode} (Status: ${existingCustomer.status})`);
    return;
  }

  // Hash password using bcrypt (10 rounds)
  const passwordHash = await bcrypt.hash(plainPassword, 10);

  console.log(`Creating user & customer in staging with safe atomic customerCode...`);
  const result = await prisma.$transaction(async (tx) => {
    // Generate Customer Code according to workflow
    const customerCode = await getNextCustomerCode(tx);
    const qrToken = 'bmw_qr_' + crypto.randomBytes(16).toString('hex');
    // 1. Create User
    const user = await tx.user.create({
      data: {
        email,
        passwordHash,
        role: 'CUSTOMER',
        isActive: true,
      },
    });

    // 2. Create Customer Profile with ACTIVE status (verified/approved)
    const customer = await tx.customer.create({
      data: {
        userId: user.id,
        customerCode,
        name: 'Staging Dummy Customer',
        phone: cleanPhone,
        email,
        address: 'Baramati Test Road, Staging Environment',
        emergencyContact: '9876543210',
        status: 'ACTIVE',
        mustChangePassword: false,
        phoneVerified: true,
        qrToken,
        advanceBalance: 0.00,
        deliveryRoute: 'Route A - Staging',
      },
    });

    // 3. Ensure a sample Subscription Plan exists
    let plan = await tx.subscriptionPlan.findFirst({ where: { name: 'Monthly Veg Regular' } });
    if (!plan) {
      plan = await tx.subscriptionPlan.create({
        data: {
          code: 'MVR-01',
          name: 'Monthly Veg Regular',
          description: 'Standard veg tiffin subscription for staging test',
          price: 2500.00,
          durationDays: 30,
          planType: 'MONTHLY',
          includedMeals: ['LUNCH', 'DINNER'],
          isActive: true,
        },
      });
    }

    // 4. Create Active Subscription for testing customer dashboard
    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(startDate.getDate() + 30);

    const subscription = await tx.subscription.create({
      data: {
        customerId: customer.id,
        planId: plan.id,
        startDate,
        endDate,
        amount: plan.price,
        status: 'ACTIVE',
      },
    });

    // 5. Ensure Business Settings exist for dashboard
    const settings = await tx.businessSettings.findFirst();
    if (!settings) {
      await tx.businessSettings.create({
        data: {
          businessName: 'बारामतीचा डबेवाला (Staging)',
          developerName: 'Devidas Pund',
          phone: '9209184035',
          email: 'staging@baramatimesswala.com',
          address: 'Baramati, Maharashtra',
          lunchStartTime: '11:30',
          lunchEndTime: '14:30',
          dinnerStartTime: '19:00',
          dinnerEndTime: '22:00',
        },
      });
    }

    return { user, customer, subscription, plan };
  });

  console.log('✅ Staging Dummy Customer Created Successfully!');
  console.log(`   Customer Code: ${result.customer.customerCode}`);
  console.log(`   Mobile Number: ${result.customer.phone}`);
  console.log(`   Email:         ${result.customer.email}`);
  console.log(`   Status:        ${result.customer.status}`);
  console.log(`   Role:          ${result.user.role}`);
  console.log(`   Plan:          ${result.plan.name} (Active)`);
}

main()
  .catch((e) => {
    console.error('❌ Error creating staging dummy customer:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
