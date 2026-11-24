import prisma from '../src/config/db.js';
import bcrypt from 'bcryptjs';

async function seedRahulPatil() {
  try {
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: 'rahul.patil@messmate.com' },
          { email: 'rahul@customer.baramatimesswala.com' },
        ],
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
      console.log('Rahul Patil customer created:', customer.id);
    } else {
      customer = existingUser.customer;
      console.log('Rahul Patil already exists:', customer.id);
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

    // Set active subscription
    const existingSub = await prisma.subscription.findFirst({
      where: { customerId: customer.id, status: 'ACTIVE' },
    });

    const now = new Date();
    const startDate = new Date(now.getTime() - 21 * 24 * 3600 * 1000); // 21 days ago
    const endDate = new Date(now.getTime() + 9 * 24 * 3600 * 1000);   // 9 days left!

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
      console.log('Created subscription with 9 days left');
    }

    // Ensure invoice with Pending balance ₹1,450 & Paid ₹2,000
    const inv = await prisma.invoice.findFirst({
      where: { customerId: customer.id },
    });
    if (!inv) {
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
      console.log('Created invoice with ₹1,450 pending and ₹2,000 paid');
    }

    console.log('Seed completed successfully for Rahul Patil!');
  } catch (err) {
    console.error('Seed error:', err);
  } finally {
    await prisma.$disconnect();
  }
}

seedRahulPatil();
