import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env.staging'), override: true });

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL } },
});

async function main() {
  const dbUrl = process.env.DATABASE_URL || '';
  console.log(`Database URL Host: ${dbUrl ? new URL(dbUrl).host : 'unset'}`);

  if (dbUrl.includes('supabase.co')) {
    console.error('SAFETY ABORT: Attempting to run on production Supabase!');
    process.exit(1);
  }

  // 1. Ensure business settings
  const settings = await prisma.businessSettings.upsert({
    where: { id: 'default' },
    update: {
      phone: '9209184035',
      email: 'admin@baramatimesswala.com',
    },
    create: {
      id: 'default',
      businessName: 'बारामतीचा डबेवाला (MessMate)',
      tagline: 'घरगुती चव, विश्वासाची सेवा!',
      developerName: 'Devidas Pund',
      phone: '9209184035',
      email: 'admin@baramatimesswala.com',
      address: 'Shop No. 4, College Corner, Vidyanagari, Baramati, Maharashtra 413133',
      googleMapsUrl: 'https://maps.google.com/?q=Baramati+Messwala+Vidyanagari',
      upiId: 'baramatimesswala@upi',
      upiPayeeName: 'Baramati Messwala',
      breakfastStartTime: '07:30',
      breakfastEndTime: '10:00',
      lunchStartTime: '12:00',
      lunchEndTime: '15:00',
      dinnerStartTime: '19:30',
      dinnerEndTime: '22:30',
      extraBreakfastPrice: 40.0,
      extraLunchPrice: 90.0,
      extraDinnerPrice: 90.0,
      guestMealPrice: 110.0,
      expiryReminderDays: '7,3,1',
      whatsappEnabled: false,
    },
  });
  console.log('Business Settings upserted:', settings.id);

  // 2. Ensure Super Admin user
  const adminPasswordHash = await bcrypt.hash('Admin@123', 10);
  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@baramatimesswala.com' },
    update: {
      passwordHash: adminPasswordHash,
      role: 'SUPER_ADMIN',
      isActive: true,
    },
    create: {
      email: 'admin@baramatimesswala.com',
      passwordHash: adminPasswordHash,
      role: 'SUPER_ADMIN',
      isActive: true,
    },
  });
  console.log('Super Admin user ready:', adminUser.email, adminUser.role);
}

main()
  .catch((err) => {
    console.error('Error seeding admin:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
