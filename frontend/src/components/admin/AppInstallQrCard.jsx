import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { QrCode, Download, Printer, Copy, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLanguage } from '../../context/LanguageContext';
import { getOfficialAppUrl } from '../../utils/pwa';

export const AppInstallQrCard = () => {
  const { isMarathi } = useLanguage();
  const appUrl = getOfficialAppUrl();

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      toast.success(isMarathi ? 'वेबसाइट लिंक कॉपी केली!' : 'Website link copied!');
    } catch {
      toast.error(isMarathi ? 'लिंक कॉपी करता आली नाही.' : 'Unable to copy link.');
    }
  };

  const handleDownloadPng = () => {
    const svgEl = document.getElementById('admin-app-install-qr-svg');
    if (!svgEl) return;

    try {
      const serializer = new XMLSerializer();
      const svgStr = serializer.serializeToString(svgEl);
      const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();

      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 900;
        canvas.height = 1080;
        const ctx = canvas.getContext('2d');

        // Background
        ctx.fillStyle = '#FAF6ED';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Top Baramati Messwala Green Header
        ctx.fillStyle = '#1F5C3D';
        ctx.fillRect(0, 0, canvas.width, 190);

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.font = 'bold 42px sans-serif';
        ctx.fillText('Baramati Messwala (MessMate)', canvas.width / 2, 85);
        ctx.font = 'bold 26px sans-serif';
        ctx.fillStyle = '#D1FAE5';
        ctx.fillText('बारामती मेसवाला • स्मार्ट मेस व टिफिन पोर्टल', canvas.width / 2, 138);

        // White QR Card
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(140, 240, 620, 620);
        ctx.strokeStyle = '#EAE3D2';
        ctx.lineWidth = 4;
        ctx.strokeRect(140, 240, 620, 620);

        ctx.drawImage(img, 180, 280, 540, 540);

        // Footer Titles
        ctx.fillStyle = '#123F30';
        ctx.font = 'bold 30px sans-serif';
        ctx.fillText('Scan to Install Baramati Messwala App', canvas.width / 2, 925);

        ctx.font = 'bold 26px sans-serif';
        ctx.fillText('स्कॅन करा आणि बारामती मेसवाला ॲप इन्स्टॉल करा', canvas.width / 2, 975);

        ctx.fillStyle = '#4B5563';
        ctx.font = '20px monospace';
        ctx.fillText(appUrl, canvas.width / 2, 1025);

        URL.revokeObjectURL(url);
        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = 'baramati-messwala-app-install-qr.png';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success(isMarathi ? 'QR कोड PNG डाउनलोड झाला!' : 'QR Code PNG downloaded!');
      };

      img.onerror = () => {
        URL.revokeObjectURL(url);
        toast.error(isMarathi ? 'PNG तयार करता आले नाही.' : 'Failed to generate PNG.');
      };

      img.src = url;
    } catch {
      toast.error(isMarathi ? 'PNG तयार करता आले नाही.' : 'Failed to generate PNG.');
    }
  };

  const handlePrint = () => {
    const svgEl = document.getElementById('admin-app-install-qr-svg');
    if (!svgEl) return;
    const svgHtml = new XMLSerializer().serializeToString(svgEl);
    const printWin = window.open('', '_blank', 'width=720,height=900');
    if (!printWin) {
      toast.error(isMarathi ? 'प्रिंट विंडो उघडता आली नाही.' : 'Please allow popups to print QR code.');
      return;
    }
    printWin.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Baramati Messwala - App Installation QR Code</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 32px; background: #FAF6ED; color: #123F30; display: flex; justify-content: center; }
            .poster { background: #fff; border: 2px solid #EAE3D2; border-radius: 24px; max-width: 520px; width: 100%; overflow: hidden; text-align: center; box-shadow: 0 8px 24px rgba(0,0,0,0.06); }
            .header { background: #1F5C3D; color: #fff; padding: 24px 20px; }
            .header img { width: 56px; height: 56px; border-radius: 12px; background: #fff; padding: 4px; margin-bottom: 8px; }
            .header h1 { margin: 0; font-size: 24px; }
            .header p { margin: 4px 0 0; font-size: 13px; color: #D1FAE5; }
            .body { padding: 28px 24px; }
            .qr-box { display: inline-block; padding: 16px; border: 2px solid #EAE3D2; border-radius: 18px; background: #fff; }
            .title-en { font-size: 18px; font-weight: 800; margin: 18px 0 6px; }
            .title-mr { font-size: 16px; font-weight: 700; color: #1F5C3D; margin: 0 0 12px; }
            .url { font-family: monospace; font-size: 13px; color: #475569; background: #F8FAFC; padding: 8px 12px; border-radius: 8px; display: inline-block; }
            .steps { margin-top: 16px; font-size: 12px; color: #475569; }
            @media print { body { background: #fff; padding: 0; } .poster { box-shadow: none; } }
          </style>
        </head>
        <body>
          <div class="poster">
            <div class="header">
              <img src="${window.location.origin}/icons/icon-192x192.png" alt="Baramati Messwala" />
              <h1>Baramati Messwala (MessMate)</h1>
              <p>बारामती मेसवाला • स्मार्ट मेस पोर्टल</p>
            </div>
            <div class="body">
              <div class="qr-box">${svgHtml}</div>
              <div class="title-en">Scan to Install Baramati Messwala App</div>
              <div class="title-mr">स्कॅन करा आणि बारामती मेसवाला ॲप इन्स्टॉल करा</div>
              <div class="url">${appUrl}</div>
              <div class="steps">Android: Chrome → Install App &nbsp;|&nbsp; iPhone: Safari → Share → Add to Home Screen</div>
            </div>
          </div>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  return (
    <section className="bg-white rounded-2xl border border-[#EAE3D2] shadow-xs p-4 sm:p-5">
      <div className="flex flex-col md:flex-row items-center gap-5">
        <div className="bg-[#FAF6ED] p-3.5 rounded-2xl border border-[#EAE3D2] shrink-0 text-center">
          <div className="bg-white p-2.5 rounded-xl border border-[#EAE3D2] inline-block">
            <QRCodeSVG
              id="admin-app-install-qr-svg"
              value={appUrl}
              size={180}
              level="M"
              includeMargin
            />
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-3 text-center md:text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0F6F2] text-[#1F5C3D] text-xs font-extrabold border border-[#CCE6D8]">
            <QrCode className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'ॲप इन्स्टॉलेशन QR कोड' : 'App Installation QR Code'}</span>
          </div>

          <div>
            <h3 className="text-base sm:text-lg font-black text-[#123F30]">
              {isMarathi
                ? 'स्कॅन करा आणि बारामती मेसवाला ॲप इन्स्टॉल करा'
                : 'Scan to Install Baramati Messwala App'}
            </h3>
            <p className="text-xs text-stone-600 mt-1">
              {isMarathi
                ? 'हा QR कोड काउंटरवर किंवा नोटीस बोर्डवर लावा. ग्राहक Android किंवा iPhone कॅमेऱ्याने स्कॅन करून थेट होम स्क्रीनवर ॲप इन्स्टॉल करू शकतात.'
                : 'Print or share this QR code at the mess counter. Customers can scan with Android or iPhone camera to open and install the app.'}
            </p>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FAF6ED] border border-[#EAE3D2] text-xs font-mono text-[#123F30] max-w-full overflow-x-auto">
            <span>{appUrl}</span>
            <a
              href={appUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={isMarathi ? 'वेबसाइट उघडा' : 'Open website'}
              className="text-[#1F5C3D] hover:opacity-80 shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 pt-1">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F5C3D] hover:bg-[#16452D] text-white text-xs font-extrabold cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'PNG डाउनलोड करा' : 'Download PNG'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F0F6F2] hover:bg-[#E2EFE8] text-[#123F30] border border-[#CCE6D8] text-xs font-extrabold cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-[#1F5C3D]" />
              <span>{isMarathi ? 'QR प्रिंट करा' : 'Print QR Code'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-stone-50 text-[#123F30] border border-[#EAE3D2] text-xs font-extrabold cursor-pointer transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-stone-600" />
              <span>{isMarathi ? 'लिंक कॉपी करा' : 'Copy Link'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
