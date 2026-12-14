import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowLeft } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const PrivacyPolicyPage = () => {
  const { isMarathi } = useLanguage();

  return (
    <div className="min-h-[80vh] bg-[#FAF6ED] py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#205D48] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isMarathi ? 'मुख्यपृष्ठावर परत जा' : 'Back to Home'}</span>
        </Link>

        <div className="rounded-3xl bg-white border border-[#EAE3D2] shadow-sm p-6 sm:p-8 space-y-5 text-sm text-stone-700 leading-relaxed">
          <div className="flex items-center gap-2.5 text-[#123F30]">
            <ShieldCheck className="w-6 h-6 text-[#205D48]" />
            <h1 className="text-2xl font-black tracking-tight">
              {isMarathi ? 'गोपनीयता धोरण (Privacy Policy)' : 'Privacy Policy'}
            </h1>
          </div>
          <p className="text-xs text-stone-600 font-semibold">
            MessMate – Smart Mess &amp; Tiffin Management System (Baramati Messwala)
          </p>

          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#123F30]">1. Information We Collect</h2>
            <p>
              We collect only necessary customer details: mobile number, encrypted password hash, age, gender, selected meal plan (One Time or Two Times), meal attendance records, invoices, and UPI/cash payment proofs.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#123F30]">2. How Data Is Protected</h2>
            <p>
              Passwords are stored using cryptographic bcrypt hashes. Private payment screenshots and customer invoices are restricted strictly to the owning customer and authorized mess administrators.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#123F30]">3. Camera &amp; Notifications</h2>
            <p>
              Camera access is used only when you scan mess QR attendance codes. Notification permissions are used solely for subscription expiry, billing, and meal updates.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};

export default PrivacyPolicyPage;
