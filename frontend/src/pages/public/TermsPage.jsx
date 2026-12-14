import React from 'react';
import { Link } from 'react-router-dom';
import { FileText, ArrowLeft } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const TermsPage = () => {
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
            <FileText className="w-6 h-6 text-[#205D48]" />
            <h1 className="text-2xl font-black tracking-tight">
              {isMarathi ? 'सेवा अटी व नियम (Terms & Conditions)' : 'Terms & Conditions'}
            </h1>
          </div>
          <p className="text-xs text-stone-600 font-semibold">
            MessMate – Baramati Messwala
          </p>

          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#123F30]">1. Membership &amp; Activation</h2>
            <p>
              Every student must register before using MessMate services. Accounts remain in Pending Approval status until payment verification and approval by mess management.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#123F30]">2. Meal Plans &amp; Attendance</h2>
            <p>
              Monthly plans are strictly 1 Time Meal Plan (₹1,800/30 days) or 2 Time Meal Plan (₹3,500/30 days). QR attendance must be scanned per meal session; duplicate scans for the same meal session are automatically prevented.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#123F30]">3. Meal Skip Cutoffs</h2>
            <p>
              Meal skip requests must be submitted before 10:00 AM IST for Lunch and 05:00 PM IST for Dinner. Approved skips are credited according to mess policy.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};

export default TermsPage;
