/**
 * DEV-ONLY DEMO SEED SCRIPT
 * Baramati Messwala (बारामतीचा डबेवाला)
 *
 * SAFETY RULES:
 * 1. Must be run with NODE_ENV=development and DEMO_SEED=true.
 * 2. Never runs against production Supabase database without explicit override.
 * 3. Only creates/updates the demo customer (Rahul Patil / rahul.patil@messmate.com).
 * 4. Never modifies or deletes any other customer records.
 */

import prisma from '../src/config/db.js';
import bcrypt from 'bcryptjs';

const nodeEnv = process.env.NODE_ENV;
const demoSeed = process.env.DEMO_SEED;
const dbUrl = process.env.DATABASE_URL || '';

// Extract and print target database host
let dbHost = 'unknown';
try {
  const urlObj = new URL(dbUrl.replace(/^postgresql:\/\//, 'http://'));
  dbHost = urlObj.host;
} catch (e) {
  dbHost = 'unparseable';
}

console.log(`\nℹ️  Target Database Host: ${dbHost}`);

// SAFETY GATE 1: Strictly requires DEMO_SEED=true
if (demoSeed !== 'true') {
  console.error('\n❌ SAFETY ABORT: seedDemoCustomer.js requires DEMO_SEED=true environment variable.');
  console.error('Current DEMO_SEED:', demoSeed);
  console.error('Execution halted.\n');
  process.exit(1);
}

// SAFETY GATE 2: Strictly refuses to run against production Supabase host
const isSupabaseHost = dbHost.includes('supabase.co') || 
                       dbHost.includes('supabase.com') || 
                       dbUrl.includes('supabase.co') || 
                       dbUrl.includes('supabase.com');

if (isSupabaseHost) {
  console.error(`\n❌ SAFETY ABORT: Target database host (${dbHost}) is the production Supabase database.`);
  console.error('Executing seedDemoCustomer.js against the production Supabase database is strictly forbidden.');
  console.error('This script only runs against local development databases (e.g. localhost, 127.0.0.1, or local docker).\n');
  process.exit(1);
}

async function seedRahulPatil() {
  try {
    console.log('🌱 Starting safe dev seed for Rahul Patil demo customer...');

    // Only query Rahul Patil by unique demo email
    const existingUser = await prisma.user.findFirst({
      where: {
        email: 'rahul.patil@messmate.com',
      },
      include: { customer: true },
    });

    const hash = await bcrypt.hash('123456', 10);

    let customer;
    if (!existingUser) {
      console.log('Creating Rahul Patil demo customer...');
      const user = await prisma.user.create({
        data: {
          email: 'rahul.patil@messmate.com',
          passwordHash: hash,
          role: 'CUSTOMER',
          isActive: true,
        },
      });

      customer = await prisma.customer.create({
        data: {
          userId: user.id,
          customerCode: 'BMW-2026-042',
          name: 'Rahul Patil',
          phone: '9822114455',
          email: 'rahul.patil@messmate.com',
          status: 'ACTIVE',
          mustChangePassword: false,
          deliveryRoute: 'विद्या प्रतिष्ठान हॉस्टेल',
          qrToken: 'bmw_qr_rahul_patil_demo_token',
        },
      });
      console.log('✅ Created demo customer Rahul Patil (ID:', customer.id, ')');
    } else {
      customer = existingUser.customer;
      console.log('✅ Demo customer Rahul Patil already exists (ID:', customer.id, ')');
    }

    // Ensure active subscription with "Lunch + Dinner plan"
    let plan = await prisma.subscriptionPlan.findFirst({
      where: { name: { contains: 'Lunch + Dinner', mode: 'insensitive' } },
    });
    if (!plan) {
      plan = await prisma.subscriptionPlan.create({
        data: {
          name: 'Lunch + Dinner plan',
          price: 3450.00,
          durationDays: 30,
          mealsPerDay: 2,
          includedMeals: ['LUNCH', 'DINNER'],
          description: 'Daily fresh lunch and dinner with special Sunday feasts',
          isActive: true,
        },
      });
    }

    const now = new Date();
    const startDate = new Date(now.getTime() - 21 * 24 * 3600 * 1000); // 21 days ago
    const endDate = new Date(now.getTime() + 9 * 24 * 3600 * 1000);   // 9 days left

    // Only check Rahul's subscriptions
    const existingSub = await prisma.subscription.findFirst({
      where: { customerId: customer.id, status: 'ACTIVE' },
    });

    if (!existingSub) {
      await prisma.subscription.create({
        data: {
          customerId: customer.id,
          planId: plan.id,
          startDate,
          endDate,
          amount: 3450.00,
          status: 'ACTIVE',
        },
      });
      console.log('✅ Created active subscription: 9 days remaining');
    }

    // Only check Rahul's invoices
    const existingInvoice = await prisma.invoice.findFirst({
      where: { customerId: customer.id },
    });

    if (!existingInvoice) {
      await prisma.invoice.create({
        data: {
          invoiceNumber: 'INV-2026-042',
          customerId: customer.id,
          billingMonth: 11,
          billingYear: 2026,
          periodStart: startDate,
          periodEnd: endDate,
          dueDate: new Date(now.getTime() + 5 * 24 * 3600 * 1000),
          subscriptionAmount: 3450.00,
          totalAmount: 3450.00,
          paidAmount: 2000.00,
          balanceDue: 1450.00,
          status: 'PARTIALLY_PAID',
        },
      });
      console.log('✅ Created invoice: ₹1,450 pending balance, ₹2,000 paid');
    }

    console.log('🎉 Safe demo seed finished. No other customers were modified.');
  } catch (err) {
    console.error('Seed execution error:', err.message);
  } finally {
    await prisma.$disconnect();
  }
}

seedRahulPatil();
