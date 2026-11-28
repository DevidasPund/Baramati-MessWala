/**
 * DELETE DEMO CUSTOMER SCRIPT
 * Baramati Messwala (बारामतीचा डबेवाला)
 *
 * Safely removes the demo customer (Rahul Patil / 9822114455 / rahul.patil@messmate.com)
 * from any target database (local, staging, or production cleanup).
 *
 * SAFETY RULES:
 * 1. Always extracts and prints the target database host before execution.
 * 2. Only targets the demo customer (rahul.patil@messmate.com / 9822114455).
 * 3. Never deletes or alters any other customer records.
 */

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
console.log(`MessMate Demo Customer Safe Deletion Script`);
console.log(`Target Database Host: ${dbHost}`);
console.log(`====================================================\n`);

async function deleteRahulPatil() {
  try {
    // 2. Identify the demo customer
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: 'rahul.patil@messmate.com' },
          { customer: { phone: '9822114455' } },
        ],
      },
      include: {
        customer: true,
      },
    });

    if (!user || !user.customer) {
      console.log('ℹ️  Demo customer Rahul Patil (9822114455) was not found in this database. Nothing to delete.');
      await prisma.$disconnect();
      return;
    }

    const customerId = user.customer.id;
    const userId = user.id;

    console.log(`Found demo customer: ${user.customer.name} (ID: ${customerId}, Phone: ${user.customer.phone})`);
    console.log('Proceeding with atomic deletion of demo customer records...\n');

    // 3. Delete demo records in transaction
    const deletionSummary = await prisma.$transaction(async (tx) => {
      const deletedAttendances = await tx.attendance.deleteMany({ where: { customerId } });
      const deletedFeedbacks = await tx.feedback.deleteMany({ where: { customerId } });
      const deletedMealRequests = await tx.mealRequest.deleteMany({ where: { customerId } });
      const deletedExtraMeals = await tx.extraMeal.deleteMany({ where: { customerId } });
      const deletedDailyDabbas = await tx.dailyDabba.deleteMany({ where: { customerId } });
      const deletedSubscriptions = await tx.subscription.deleteMany({ where: { customerId } });
      const deletedPayments = await tx.payment.deleteMany({ where: { customerId } });
      const deletedInvoices = await tx.invoice.deleteMany({ where: { customerId } });
      const deletedCustomer = await tx.customer.delete({ where: { id: customerId } });
      const deletedUser = await tx.user.delete({ where: { id: userId } });

      return {
        attendances: deletedAttendances.count,
        feedbacks: deletedFeedbacks.count,
        mealRequests: deletedMealRequests.count,
        extraMeals: deletedExtraMeals.count,
        dailyDabbas: deletedDailyDabbas.count,
        subscriptions: deletedSubscriptions.count,
        payments: deletedPayments.count,
        invoices: deletedInvoices.count,
        customer: deletedCustomer.name,
        user: deletedUser.email,
      };
    });

    console.log('✅ Demo customer successfully deleted:');
    console.log(`   - Customer: ${deletionSummary.customer}`);
    console.log(`   - User: ${deletionSummary.user}`);
    console.log(`   - Attendances deleted: ${deletionSummary.attendances}`);
    console.log(`   - Feedbacks deleted: ${deletionSummary.feedbacks}`);
    console.log(`   - Meal Requests deleted: ${deletionSummary.mealRequests}`);
    console.log(`   - Extra Meals deleted: ${deletionSummary.extraMeals}`);
    console.log(`   - Daily Dabbas deleted: ${deletionSummary.dailyDabbas}`);
    console.log(`   - Subscriptions deleted: ${deletionSummary.subscriptions}`);
    console.log(`   - Payments deleted: ${deletionSummary.payments}`);
    console.log(`   - Invoices deleted: ${deletionSummary.invoices}`);

    // Verification check
    const checkUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: 'rahul.patil@messmate.com' },
          { customer: { phone: '9822114455' } },
        ],
      },
    });

    if (!checkUser) {
      console.log('\n🔒 Verification confirmed: Demo customer completely purged from database.\n');
    } else {
      console.error('\n⚠️ Verification warning: Demo customer record still found after deletion attempt.\n');
    }

  } catch (error) {
    console.error('❌ Error during demo customer deletion:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

deleteRahulPatil();
