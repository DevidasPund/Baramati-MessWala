import React from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Smartphone,
  Download,
  Clock,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
  Globe,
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
                  {isVerifiedHttpsUrl
                    ? `MessMate Android App • v${apkVersion}${apkSize ? ` • ${apkSize}` : ''}`
                    : isMarathi
                    ? 'Android ॲप • लवकरच येत आहे'
                    : 'Android App • Coming Soon'}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-[#123F30] tracking-tight">
                {isVerifiedHttpsUrl
                  ? isMarathi
                    ? 'MessMate Android ॲप डाउनलोड करा'
                    : 'Download MessMate Android App'
                  : isMarathi
                  ? 'MessMate Android ॲप लवकरच उपलब्ध होईल'
                  : 'MessMate Android App Coming Soon'}
              </h1>

              <p className="text-sm text-stone-600 leading-relaxed">
                {isVerifiedHttpsUrl
                  ? isMarathi
                    ? 'MessMate मोबाईल ॲप वापरून तुमचे जेवण, हजेरी, सबस्क्रिप्शन आणि बिले सहज व्यवस्थापित करा.'
                    : 'Manage your meals, attendance, subscriptions, and payments conveniently using the MessMate mobile application.'
                  : isMarathi
                  ? 'आमचे अधिकृत Android ॲप लवकरच येत आहे. तोपर्यंत तुम्ही मोबाईल ब्राउझरवरून सर्व MessMate सुविधा (QR हजेरी, बिल भरणे, जेवण रद्द करणे) सहज वापरू शकता.'
                  : 'Our official Android app is launching soon. Until then, you can use all MessMate features seamlessly right from your mobile browser.'}
              </p>

              {isVerifiedHttpsUrl ? (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={apkUrl}
                    download
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm transition-colors"
                  >
                    <Download className="w-4 h-4 text-[#FFC94A]" />
                    <span>{isMarathi ? 'MessMate ॲप डाउनलोड करा' : 'Download MessMate App'}</span>
                  </a>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-4 text-xs text-[#78350F] space-y-2">
                  <div className="flex items-center gap-2 font-extrabold">
                    <Clock className="w-4 h-4 text-[#D97706] shrink-0" />
                    <span>
                      {isMarathi
                        ? 'थेट वेबसाइटवरून सुरू ठेवा (Install करण्याची आवश्यकता नाही)'
                        : 'Use Instant Web Access Now'}
                    </span>
                  </div>
                  <p className="leading-relaxed">
                    {isMarathi
                      ? 'Chrome मधील "Add to Home screen" पर्यायाने तुम्ही MessMate ॲपसारखेच वापरू शकता.'
                      : 'Tap "Add to Home screen" in Chrome to launch MessMate directly like a native app.'}
                  </p>
                  <div className="pt-1">
                    <Link
                      to="/login"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#205D48] hover:bg-[#123F30] text-white font-extrabold text-xs transition-colors"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#FFC94A]" />
                      <span>{isMarathi ? 'ग्राहक पोर्टल उघडा' : 'Open Customer Portal'}</span>
                    </Link>
                  </div>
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
                    {isMarathi ? 'स्कॅन करून MessMate डाउनलोड करा' : 'Scan to Download MessMate'}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {isMarathi ? 'अधिकृत सुरक्षित डाउनलोड लिंक' : 'Official Direct APK Download'}
                  </p>
                </>
              ) : (
                <div className="py-6 px-3 space-y-2">
                  <Clock className="w-12 h-12 text-[#205D48]/60 mx-auto" />
                  <p className="text-xs font-extrabold text-[#123F30]">
                    {isMarathi ? 'लवकरच येत आहे' : 'Coming Soon'}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {isMarathi
                      ? 'Android डाउनलोड लिंक उपलब्ध झाल्यावर येथे दिसेल.'
                      : 'The direct Android download link will appear here once released.'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {isVerifiedHttpsUrl && (
            <div className="border-t border-[#EAE3D2] pt-5 grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] p-4 space-y-2 text-xs text-stone-700">
                <p className="font-extrabold text-[#123F30] text-sm">
                  {isMarathi ? 'Android वर इन्स्टॉल करण्याची पद्धत' : 'Android Installation Instructions'}
                </p>
                <ol className="list-decimal list-inside space-y-1.5 text-stone-600 leading-relaxed">
                  {isMarathi ? (
                    <>
                      <li>डाउनलोड QR कोड स्कॅन करा किंवा फोनवर हे पान उघडा.</li>
                      <li><strong>MessMate ॲप डाउनलोड करा</strong> वर क्लिक करून <code className="font-mono">.apk</code> फाईल मिळवा.</li>
                      <li>ब्राउझर डाउनलोड्स किंवा Files मधून ती APK फाईल उघडा.</li>
                      <li>विचारल्यास त्या ब्राउझरसाठी App Install परवानगी द्या.</li>
                      <li><strong>Install</strong> वर क्लिक करा आणि तुमचा मोबाइल नंबर व पासवर्ड वापरून लॉगिन करा.</li>
                    </>
                  ) : (
                    <>
                      <li>Scan the MessMate download QR code or open this page on your phone.</li>
                      <li>Tap <strong>Download MessMate App</strong> to download the <code className="font-mono">.apk</code> file.</li>
                      <li>Open the downloaded APK from your browser downloads or Files app.</li>
                      <li>If prompted, allow installation from that browser in Android Settings.</li>
                      <li>Tap <strong>Install</strong>, then open MessMate and log in with your mobile number and password.</li>
                    </>
                  )}
                </ol>
              </div>

              <div className="rounded-2xl bg-[#F0F6F2] border border-[#CCE6D8] p-4 space-y-2 text-xs text-[#123F30]">
                <div className="flex items-center gap-2 font-extrabold text-sm">
                  <ShieldCheck className="w-4 h-4 text-[#205D48]" />
                  <span>{isMarathi ? 'ग्राहकांसाठी सुरक्षितता सूचना' : 'Security Note for Customers'}</span>
                </div>
                <p className="text-stone-700 leading-relaxed">
                  {isMarathi
                    ? 'अधिकृत ॲप फक्त बारामती मेसवालाच्या सुरक्षित लिंकवरूनच डाउनलोड करा आणि केवळ निवडलेल्या ब्राउझरलाच तात्पुरती Install परवानगी द्या.'
                    : 'Download only from the official Baramati Messwala link and grant install permission solely for your browser without disabling general device security.'}
                </p>
                <div className="pt-1 flex items-center gap-2 font-bold text-[#205D48]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{isMarathi ? 'अधिकृत बारामती मेसवाला वितरण' : 'Official Baramati Messwala Release'}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DownloadAppPage;
