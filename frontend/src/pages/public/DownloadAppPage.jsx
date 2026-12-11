import React from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Smartphone,
  Download,
  QrCode,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const DownloadAppPage = () => {
  const { isMarathi } = useLanguage();
  const apkUrl = (import.meta.env.VITE_APK_DOWNLOAD_URL || '').trim();
  const isVerifiedHttpsUrl = apkUrl.startsWith('https://');
  const apkVersion = (import.meta.env.VITE_APK_VERSION || '1.0').trim();
  const apkSize = (import.meta.env.VITE_APK_SIZE || '').trim();

  return (
    <div className="min-h-[80vh] bg-[#FAF6ED] py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#205D48] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isMarathi ? 'मुख्यपृष्ठावर परत जा' : 'Back to Home'}</span>
        </Link>

        <div className="rounded-3xl bg-white border border-[#EAE3D2] shadow-md p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            <div className="md:col-span-2 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0F6F2] text-[#205D48] text-xs font-extrabold border border-[#CCE6D8]">
                <Smartphone className="w-4 h-4" />
                <span>
                  MessMate Android App • v{apkVersion}
                  {apkSize ? ` • ${apkSize}` : ' • APK Pending'}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-[#123F30] tracking-tight">
                Download MessMate Android App
              </h1>

              <p className="text-sm text-stone-600 leading-relaxed">
                Manage your meals, attendance, subscriptions and payments conveniently using the MessMate mobile application.
              </p>

              {isVerifiedHttpsUrl ? (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={apkUrl}
                    download
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm transition-colors"
                  >
                    <Download className="w-4 h-4 text-[#FFC94A]" />
                    <span>Download MessMate App</span>
                  </a>
                </div>
              ) : (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-1.5">
                  <div className="flex items-center gap-2 font-extrabold">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>APK File Required First</span>
                  </div>
                  <p className="leading-relaxed">
                    No verified Android APK file exists in this project yet. Once a signed release APK is built, verified, and hosted over HTTPS, setting <code className="font-mono font-bold">VITE_APK_DOWNLOAD_URL</code> enables the direct download button and QR code automatically.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col items-center justify-center rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] p-5 text-center space-y-2.5">
              {isVerifiedHttpsUrl ? (
                <>
                  <div className="bg-white p-3 rounded-2xl border border-[#EAE3D2] shadow-xs">
                    <QRCodeSVG value={apkUrl} size={184} level="H" includeMargin />
                  </div>
                  <p className="text-xs font-extrabold text-[#123F30]">
                    Scan to Download MessMate
                  </p>
                  <p className="text-[11px] text-stone-500">
                    Direct HTTPS APK Download
                  </p>
                </>
              ) : (
                <div className="py-6 px-3 space-y-2">
                  <QrCode className="w-12 h-12 text-[#205D48]/50 mx-auto" />
                  <p className="text-xs font-bold text-[#123F30]">
                    QR Code Unavailable Until APK Exists
                  </p>
                  <p className="text-[11px] text-stone-500">
                    No placeholder QR code is generated without a real verified APK URL.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-[#EAE3D2] pt-5 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] p-4 space-y-2 text-xs text-stone-700">
              <p className="font-extrabold text-[#123F30] text-sm">
                Android Installation Instructions
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-stone-600 leading-relaxed">
                <li>Scan the MessMate download QR code or open this page on your phone.</li>
                <li>Tap <strong>Download MessMate App</strong> to download the <code className="font-mono">.apk</code> file.</li>
                <li>Open the downloaded APK from your browser downloads or Files app.</li>
                <li>If prompted, allow installation from that browser in Android Settings.</li>
                <li>Tap <strong>Install</strong>, then open MessMate.</li>
                <li>Log in using your registered mobile number and password.</li>
              </ol>
            </div>

            <div className="rounded-2xl bg-[#F0F6F2] border border-[#CCE6D8] p-4 space-y-2 text-xs text-[#123F30]">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <ShieldCheck className="w-4 h-4 text-[#205D48]" />
                <span>Security Note for Customers</span>
              </div>
              <p className="text-stone-700 leading-relaxed">
                Because MessMate is installed directly outside Google Play Store, Android may show a prompt asking permission for your browser to install apps. Approve permission only for that browser — do not disable general Android device security protections.
              </p>
              <div className="pt-1 flex items-center gap-2 font-bold text-[#205D48]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Direct official Baramati Messwala distribution</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DownloadAppPage;
