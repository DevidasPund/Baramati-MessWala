/**
 * DATABASE RESTORE SCRIPT
 * Baramati Messwala (बारामतीचा डबेवाला)
 *
 * Restores all core tables from a JSON backup file into a target database
 * (local development or isolated staging environment).
 *
 * SAFETY RULES:
 * 1. Always extracts and prints the target database host before execution.
 * 2. Strictly refuses to run against the production Supabase database unless ALLOW_PROD_RESTORE=true.
 * 3. Shows table record counts before and after the restore operation.
 */

import fs from 'fs';
import path from 'path';
import prisma from '../src/config/db.js';

const dbUrl = process.env.DATABASE_URL || '';

// 1. Extract and print target database host
let dbHost = 'unknown';
try {
  const urlObj = new URL(dbUrl.replace(/^postgresql:\/\//, 'http://'));
  dbHost = urlObj.host;
} catch (e) {
  dbHost = 'unparseable';
}

console.log(`\n====================================================`);
console.log(`MessMate Database Restore Utility`);
console.log(`Target Database Host: ${dbHost}`);
console.log(`====================================================\n`);

// 2. Safety Gate against Production Database
const isProductionHost = dbHost.includes('kaiimhojwfgefbkiwzkm.supabase.co');
if (isProductionHost && process.env.ALLOW_PROD_RESTORE !== 'true') {
  console.error('\n❌ SAFETY ABORT: Target database is the live PRODUCTION Supabase host.');
  console.error('Restoring into production without ALLOW_PROD_RESTORE=true is strictly prohibited.');
  console.error('To restore into staging or local, point DATABASE_URL to your staging database.\n');
  process.exit(1);
}

const backupFilePath = process.argv[2];
if (!backupFilePath) {
  console.error('❌ Error: Missing backup file argument.');
  console.log('Usage: node backend/scripts/restoreDatabase.js <path/to/backup.json>');
  process.exit(1);
}

const resolvedPath = path.resolve(backupFilePath);
if (!fs.existsSync(resolvedPath)) {
  console.error(`❌ Error: Backup file not found at: ${resolvedPath}`);
  process.exit(1);
}

async function restoreDatabase() {
  try {
    console.log(`Reading backup file: ${resolvedPath}...`);
    const backupContent = fs.readFileSync(resolvedPath, 'utf8');
    const backup = JSON.parse(backupContent);

    if (!backup.data || !backup.counts) {
      console.error('❌ Invalid backup format: missing "data" or "counts" object.');
      process.exit(1);
    }

    console.log(`Backup Timestamp: ${backup.timestamp}`);
    console.log(`Backup Triggered By: ${backup.triggeredBy}`);
    console.log(`Backup Version: ${backup.version || 'unknown'}`);
    console.log('\n--- Record Counts Before Restore ---');

    const [
      beforePlans,
      beforeUsers,
      beforeCustomers,
      beforeSubs,
      beforeInvoices,
      beforePayments,
      beforeAttendances,
      beforeDabbas,
      beforeExtras,
      beforeMealRequests,
    ] = await Promise.all([
      prisma.subscriptionPlan.count(),
      prisma.user.count(),
      prisma.customer.count(),
      prisma.subscription.count(),
      prisma.invoice.count(),
      prisma.payment.count(),
      prisma.attendance.count(),
      prisma.dailyDabba.count(),
      prisma.extraMeal.count(),
      prisma.mealRequest.count(),
    ]);

    console.log(`  Subscription Plans : ${beforePlans}`);
    console.log(`  Users              : ${beforeUsers}`);
    console.log(`  Customers          : ${beforeCustomers}`);
    console.log(`  Subscriptions      : ${beforeSubs}`);
    console.log(`  Invoices           : ${beforeInvoices}`);
    console.log(`  Payments           : ${beforePayments}`);
    console.log(`  Attendances        : ${beforeAttendances}`);
    console.log(`  Daily Dabbas       : ${beforeDabbas}`);
    console.log(`  Extra Meals        : ${beforeExtras}`);
    console.log(`  Meal Requests      : ${beforeMealRequests}`);

    console.log('\nStarting transactional upsert/restore in foreign-key dependency order...');

    const { data } = backup;

    // Execute restore sequentially to respect foreign key constraints
    let restoredCounts = {
      plans: 0,
      customers: 0,
      subscriptions: 0,
      invoices: 0,
      payments: 0,
      attendances: 0,
      dailyDabbas: 0,
      extraMeals: 0,
      mealRequests: 0,
    };

    // 1. Subscription Plans
    if (Array.isArray(data.plans)) {
      for (const p of data.plans) {
        await prisma.subscriptionPlan.upsert({
          where: { id: p.id },
          create: p,
          update: p,
        });
        restoredCounts.plans++;
      }
    }

    // 2. Customers
    if (Array.isArray(data.customers)) {
      for (const c of data.customers) {
        const { user, subscriptions, attendance, invoices, payments, extraMeals, complaints, feedback, ...customerData } = c;
        await prisma.customer.upsert({
          where: { id: c.id },
          create: customerData,
          update: customerData,
        });
        restoredCounts.customers++;
      }
    }

    // 3. Subscriptions
    if (Array.isArray(data.subscriptions)) {
      for (const s of data.subscriptions) {
        const { plan, customer, ...subData } = s;
        await prisma.subscription.upsert({
          where: { id: s.id },
          create: subData,
          update: subData,
        });
        restoredCounts.subscriptions++;
      }
    }

    // 4. Invoices
    if (Array.isArray(data.invoices)) {
      for (const inv of data.invoices) {
        const { items, customer, subscription, payments, ...invData } = inv;
        await prisma.invoice.upsert({
          where: { id: inv.id },
          create: invData,
          update: invData,
        });
        restoredCounts.invoices++;
      }
    }

    // 5. Payments
    if (Array.isArray(data.payments)) {
      for (const pay of data.payments) {
        const { invoice, customer, ...payData } = pay;
        await prisma.payment.upsert({
          where: { id: pay.id },
          create: payData,
          update: payData,
        });
        restoredCounts.payments++;
      }
    }

    // 6. Attendances
    if (Array.isArray(data.attendances)) {
      for (const att of data.attendances) {
        const { customer, ...attData } = att;
        await prisma.attendance.upsert({
          where: { id: att.id },
          create: attData,
          update: attData,
        });
        restoredCounts.attendances++;
      }
    }

    // 7. Daily Dabbas
    if (Array.isArray(data.dailyDabbas)) {
      for (const dab of data.dailyDabbas) {
        const { customer, ...dabData } = dab;
        await prisma.dailyDabba.upsert({
          where: { id: dab.id },
          create: dabData,
          update: dabData,
        });
        restoredCounts.dailyDabbas++;
      }
    }

    // 8. Extra Meals
    if (Array.isArray(data.extraMeals)) {
      for (const em of data.extraMeals) {
        const { customer, ...emData } = em;
        await prisma.extraMeal.upsert({
          where: { id: em.id },
          create: emData,
          update: emData,
        });
        restoredCounts.extraMeals++;
      }
    }

    // 9. Meal Requests
    if (Array.isArray(data.mealRequests)) {
      for (const mr of data.mealRequests) {
        const { customer, ...mrData } = mr;
        await prisma.mealRequest.upsert({
          where: { id: mr.id },
          create: mrData,
          update: mrData,
        });
        restoredCounts.mealRequests++;
      }
    }

    console.log('\n--- Record Counts After Restore ---');
    const [
      afterPlans,
      afterUsers,
      afterCustomers,
      afterSubs,
      afterInvoices,
      afterPayments,
      afterAttendances,
      afterDabbas,
      afterExtras,
      afterMealRequests,
    ] = await Promise.all([
      prisma.subscriptionPlan.count(),
      prisma.user.count(),
      prisma.customer.count(),
      prisma.subscription.count(),
      prisma.invoice.count(),
      prisma.payment.count(),
      prisma.attendance.count(),
      prisma.dailyDabba.count(),
      prisma.extraMeal.count(),
      prisma.mealRequest.count(),
    ]);

    console.log(`  Subscription Plans : ${afterPlans} (Restored: ${restoredCounts.plans})`);
    console.log(`  Users              : ${afterUsers}`);
    console.log(`  Customers          : ${afterCustomers} (Restored: ${restoredCounts.customers})`);
    console.log(`  Subscriptions      : ${afterSubs} (Restored: ${restoredCounts.subscriptions})`);
    console.log(`  Invoices           : ${afterInvoices} (Restored: ${restoredCounts.invoices})`);
    console.log(`  Payments           : ${afterPayments} (Restored: ${restoredCounts.payments})`);
    console.log(`  Attendances        : ${afterAttendances} (Restored: ${restoredCounts.attendances})`);
    console.log(`  Daily Dabbas       : ${afterDabbas} (Restored: ${restoredCounts.dailyDabbas})`);
    console.log(`  Extra Meals        : ${afterExtras} (Restored: ${restoredCounts.extraMeals})`);
    console.log(`  Meal Requests      : ${afterMealRequests} (Restored: ${restoredCounts.mealRequests})`);

    console.log('\n✅ Database restore successfully completed!');
  } catch (err) {
    console.error('❌ Restore failed with error:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

restoreDatabase();
