import React from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Smartphone,
  Download,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
  Globe,
  Share,
  MoreVertical,
  Monitor,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { usePwaInstall } from '../../context/PwaContext';
import { InstallAppButton } from '../../components/common/InstallAppButton';

export const DownloadAppPage = () => {
  const { isMarathi } = useLanguage();
  const { canInstall, isInstalled, isNative, platform } = usePwaInstall();

  const apkUrl = (import.meta.env.VITE_APK_DOWNLOAD_URL || '').trim();
  const isVerifiedHttpsApk = apkUrl.startsWith('https://');
  const apkVersion = (import.meta.env.VITE_APK_VERSION || '1.0').trim();
  const apkSize = (import.meta.env.VITE_APK_SIZE || '').trim();

  const appInstallUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/download`
      : 'https://baramati-messwala-1.onrender.com/download';

  const qrValue = isVerifiedHttpsApk ? apkUrl : appInstallUrl;

  return (
    <div className="min-h-[80vh] bg-[#FAF6ED] py-8 sm:py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#205D48] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isMarathi ? 'मुख्यपृष्ठावर परत जा' : 'Back to Home'}</span>
        </Link>

        {/* Main Hero Card */}
        <div className="rounded-3xl bg-white border border-[#EAE3D2] shadow-md p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            <div className="md:col-span-2 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0F6F2] text-[#205D48] text-xs font-extrabold border border-[#CCE6D8]">
                <Smartphone className="w-4 h-4" />
                <span>
                  {isMarathi
                    ? 'MessMate PWA • त्वरित मोबाईल ॲप'
                    : 'MessMate Web App (PWA) • Instant Install'}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-[#123F30] tracking-tight leading-tight">
                {isMarathi
                  ? 'तुमच्या फोनवर MessMate ॲप इन्स्टॉल करा'
                  : 'Install MessMate App on Your Phone'}
              </h1>

              <p className="text-sm text-stone-600 leading-relaxed">
                {isMarathi
                  ? 'Play Store शिवाय थेट Chrome किंवा Safari मधून MessMate होम स्क्रीनवर जोडा. दैनंदिन मेनू, QR हजेरी, जेवण रद्द करणे, आणि बिलाची माहिती एका टॅपवर मिळवा.'
                  : 'Add MessMate directly to your home screen from Chrome or Safari — no app store required. Access your QR pass, meal skip controls, daily menu, and bills in one tap.'}
              </p>

              {/* Dynamic Install / Status Actions */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {isInstalled || isNative ? (
                  <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-extrabold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      {isMarathi
                        ? 'MessMate तुमच्या डिव्हाइसवर इन्स्टॉल आहे'
                        : 'MessMate is already installed on this device'}
                    </span>
                  </div>
                ) : (
                  <InstallAppButton />
                )}

                {isVerifiedHttpsApk && (
                  <a
                    href={apkUrl}
                    download
                    className="min-h-[48px] px-5 py-3 rounded-xl bg-[#FAF6ED] hover:bg-[#F3EBDC] text-[#123F30] border border-[#D8CCB4] text-sm font-extrabold inline-flex items-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4 text-[#205D48]" />
                    <span>
                      {isMarathi
                        ? `Android APK (v${apkVersion}${apkSize ? ` • ${apkSize}` : ''})`
                        : `Download APK (v${apkVersion}${apkSize ? ` • ${apkSize}` : ''})`}
                    </span>
                  </a>
                )}

                <Link
                  to="/login"
                  className="min-h-[48px] px-5 py-3 rounded-xl bg-[#F0F6F2] hover:bg-[#E2EFE8] text-[#123F30] border border-[#CCE6D8] text-sm font-extrabold inline-flex items-center gap-2 transition-colors"
                >
                  <Globe className="w-4 h-4 text-[#205D48]" />
                  <span>{isMarathi ? 'ग्राहक लॉगिन उघडा' : 'Open Customer Login'}</span>
                </Link>
              </div>

              {!canInstall && !isInstalled && !isNative && (
                <p className="text-xs text-stone-600 leading-relaxed">
                  {isMarathi
                    ? 'टीप: तुमचा ब्राउझर थेट Install पॉप-अप दाखवत नसल्यास, खालील पायऱ्यांनुसार स्वतः होम स्क्रीनवर जोडू शकता.'
                    : 'Note: If your browser does not show the automatic install button, follow the quick manual steps for your device below.'}
                </p>
              )}
            </div>

            {/* Branded Preview / Mobile Scan QR */}
            <div className="flex flex-col items-center justify-center rounded-2xl bg-[#FAF6ED] border border-[#EAE3D2] p-5 text-center space-y-2.5">
              <div className="bg-white p-3 rounded-2xl border border-[#EAE3D2] shadow-xs">
                <QRCodeSVG value={qrValue} size={172} level="M" includeMargin />
              </div>
              <p className="text-xs font-extrabold text-[#123F30]">
                {isVerifiedHttpsApk
                  ? isMarathi
                    ? 'APK डाउनलोडसाठी स्कॅन करा'
                    : 'Scan to Download APK'
                  : isMarathi
                  ? 'फोनवर उघडण्यासाठी स्कॅन करा'
                  : 'Scan to Open on Phone'}
              </p>
              <p className="text-[11px] text-stone-600">
                {isVerifiedHttpsApk
                  ? `v${apkVersion}${apkSize ? ` • ${apkSize}` : ''}`
                  : isMarathi
                  ? 'मोबाईल कॅमेऱ्याने स्कॅन करून इन्स्टॉल करा'
                  : 'Scan with mobile camera to install MessMate'}
              </p>
            </div>
          </div>

          {/* Browser-Specific Manual Installation Instructions */}
          <div className="border-t border-[#EAE3D2] pt-6 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#205D48]" />
              <h2 className="text-base sm:text-lg font-black text-[#123F30]">
                {isMarathi
                  ? 'डिव्हाइसनुसार इन्स्टॉल करण्याची सोपी पद्धत'
                  : 'Step-by-Step Installation Guide'}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Android Chrome */}
              <div
                className={`rounded-2xl border p-4 space-y-2.5 text-xs ${
                  platform === 'android-chrome'
                    ? 'bg-[#F0F6F2] border-[#205D48] ring-1 ring-[#205D48]/20'
                    : 'bg-[#FAF6ED] border-[#EAE3D2]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-extrabold text-[#123F30] text-sm">
                    <MoreVertical className="w-4 h-4 text-[#205D48] shrink-0" />
                    <span>{isMarathi ? 'Android (Chrome)' : 'Android (Chrome)'}</span>
                  </div>
                  {platform === 'android-chrome' && (
                    <span className="px-2 py-0.5 rounded-full bg-[#205D48] text-white text-[10px] font-bold">
                      {isMarathi ? 'तुमचा फोन' : 'Your Device'}
                    </span>
                  )}
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-stone-700 leading-relaxed">
                  {isMarathi ? (
                    <>
                      <li>Google Chrome मध्ये ही वेबसाइट उघडा.</li>
                      <li>वर उजव्या कोपऱ्यातील <strong>⋮ (तीन ठिपके)</strong> मेनूवर टॅप करा.</li>
                      <li><strong>Add to Home screen</strong> किंवा <strong>Install app</strong> निवडा.</li>
                      <li><strong>Install</strong> वर टॅप करा — आयकॉन होम स्क्रीनवर दिसेल.</li>
                    </>
                  ) : (
                    <>
                      <li>Open this page in Google Chrome on Android.</li>
                      <li>Tap the <strong>⋮ (three dots)</strong> menu at the top right.</li>
                      <li>Select <strong>Add to Home screen</strong> or <strong>Install app</strong>.</li>
                      <li>Confirm by tapping <strong>Install</strong>.</li>
                    </>
                  )}
                </ol>
              </div>

              {/* iPhone / iPad Safari */}
              <div
                className={`rounded-2xl border p-4 space-y-2.5 text-xs ${
                  platform === 'ios-safari'
                    ? 'bg-[#F0F6F2] border-[#205D48] ring-1 ring-[#205D48]/20'
                    : 'bg-[#FAF6ED] border-[#EAE3D2]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-extrabold text-[#123F30] text-sm">
                    <Share className="w-4 h-4 text-[#205D48] shrink-0" />
                    <span>{isMarathi ? 'iPhone / iPad (Safari)' : 'iPhone / iPad (Safari)'}</span>
                  </div>
                  {platform === 'ios-safari' && (
                    <span className="px-2 py-0.5 rounded-full bg-[#205D48] text-white text-[10px] font-bold">
                      {isMarathi ? 'तुमचा फोन' : 'Your Device'}
                    </span>
                  )}
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-stone-700 leading-relaxed">
                  {isMarathi ? (
                    <>
                      <li>Apple <strong>Safari</strong> ब्राउझरमध्ये ही वेबसाइट उघडा.</li>
                      <li>तळाशी असलेल्या <strong>Share (□↑)</strong> बटणावर टॅप करा.</li>
                      <li>खाली स्क्रोल करून <strong>Add to Home Screen</strong> निवडा.</li>
                      <li>वर उजवीकडे <strong>Add</strong> वर टॅप करा.</li>
                    </>
                  ) : (
                    <>
                      <li>Open MessMate in the Apple <strong>Safari</strong> browser.</li>
                      <li>Tap the <strong>Share (□↑)</strong> icon at the bottom bar.</li>
                      <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                      <li>Tap <strong>Add</strong> at the top right corner.</li>
                    </>
                  )}
                </ol>
              </div>

              {/* Desktop Chrome / Edge */}
              <div
                className={`rounded-2xl border p-4 space-y-2.5 text-xs ${
                  platform === 'desktop-chromium'
                    ? 'bg-[#F0F6F2] border-[#205D48] ring-1 ring-[#205D48]/20'
                    : 'bg-[#FAF6ED] border-[#EAE3D2]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-extrabold text-[#123F30] text-sm">
                    <Monitor className="w-4 h-4 text-[#205D48] shrink-0" />
                    <span>{isMarathi ? 'लॅपटॉप / PC (Chrome / Edge)' : 'Desktop (Chrome / Edge)'}</span>
                  </div>
                  {platform === 'desktop-chromium' && (
                    <span className="px-2 py-0.5 rounded-full bg-[#205D48] text-white text-[10px] font-bold">
                      {isMarathi ? 'सध्याचे डिव्हाइस' : 'This Device'}
                    </span>
                  )}
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-stone-700 leading-relaxed">
                  {isMarathi ? (
                    <>
                      <li>ब्राउझरच्या अ‍ॅड्रेस बारच्या उजव्या बाजूला <strong>Install (⊕)</strong> आयकॉनवर क्लिक करा.</li>
                      <li>किंवा ब्राउझर मेनूमधून <strong>Install MessMate</strong> निवडा.</li>
                      <li><strong>Install</strong> दाबून डेस्कटॉप शॉर्टकट तयार करा.</li>
                    </>
                  ) : (
                    <>
                      <li>Click the <strong>Install (⊕)</strong> icon in the address bar.</li>
                      <li>Or open the browser menu and select <strong>Install MessMate</strong>.</li>
                      <li>Click <strong>Install</strong> to launch in its own app window.</li>
                    </>
                  )}
                </ol>
              </div>
            </div>
          </div>

          {/* Safety & Privacy Assurance */}
          <div className="rounded-2xl bg-[#F0F6F2] border border-[#CCE6D8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#123F30]">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#205D48] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-extrabold">
                  {isMarathi ? 'सुरक्षित आणि खाजगी डेटा संरक्षण' : 'Safe, Fast & Privacy-First'}
                </p>
                <p className="text-stone-700 leading-relaxed">
                  {isMarathi
                    ? 'अधिकृत बारामतीचा डबेवाला पोर्टल — तुमचे पेमेंट, बिले आणि वैयक्तिक माहिती कधीही ऑफलाइन कॅशमध्ये साठवली जात नाही.'
                    : 'Official Baramati Messwala web app — private API data, payments, and customer records are never stored in offline browser caches.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 font-extrabold text-[#205D48] shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              <span>HTTPS Secured</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DownloadAppPage;
