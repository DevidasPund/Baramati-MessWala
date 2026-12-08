import React, { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { QrCode, Download, ShieldCheck, User, Maximize2, X, WifiOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';

const CACHE_KEY = 'messmate_cached_customer_qr';

export const CustomerQrCodePage = () => {
  const { user } = useAuth();
  const customer = user?.customer;
  const [fullscreen, setFullscreen] = useState(false);
  const [cachedQr, setCachedQr] = useState(() => {
    try {
      const saved = localStorage.getItem(CACHE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });

  // Automatically cache customer QR info in localStorage for 100% offline access
  useEffect(() => {
    if (customer?.qrToken) {
      const dataToSave = {
        name: customer.name,
        customerCode: customer.customerCode,
        qrToken: customer.qrToken,
        cachedAt: Date.now(),
      };
      localStorage.setItem(CACHE_KEY, JSON.stringify(dataToSave));
      setCachedQr(dataToSave);
    }
  }, [customer]);

  const activeData = customer?.qrToken ? customer : cachedQr;
  const isFromCache = !customer?.qrToken && Boolean(cachedQr?.qrToken);

  const handleDownload = () => {
    const svg = document.getElementById('my-personal-qr');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      canvas.width = img.width || 240;
      canvas.height = img.height || 240;
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const pngFile = canvas.toDataURL('image/png');
      const downloadLink = document.createElement('a');
      downloadLink.download = `${activeData?.customerCode || 'Baramaticha_Dabewala'}_QR.png`;
      downloadLink.href = pngFile;
      downloadLink.click();
      toast.success('QR कोड फोन गॅलरीमध्ये सेव्ह केला!');
    };
    img.src = url;
  };

  return (
    <div className="max-w-md mx-auto space-y-6">
      <div className="text-center space-y-1">
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
          माझा वैयक्तिक डायनिंग QR कोड
        </h1>
        <p className="text-xs text-slate-500 font-medium">
          पद्धत २: जेवणाच्या वेळी मेस काऊंटरवर हा QR पास स्कॅन करण्यासाठी दाखवा
        </p>
      </div>

      {isFromCache && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-2.5 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold">
          <WifiOff className="w-4 h-4 text-amber-600" />
          <span>ऑफलाइन मोड: कॅश केलेला QR पास उपलब्ध आहे</span>
        </div>
      )}

      <div className="bg-white rounded-3xl p-5 sm:p-8 border border-slate-200 shadow-xl text-center space-y-5">
        <div className="space-y-1 pb-4 border-b border-slate-100">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-50 text-[#d6112b] rounded-full text-xs font-bold mb-2 border border-red-100">
            <User className="w-3.5 h-3.5" />
            <span>बारामतीचा डबेवाला सभासद</span>
          </div>
          <h2 className="text-xl font-black text-slate-900">{activeData?.name || 'सभासद'}</h2>
          <p className="text-xs font-mono font-bold text-[#d6112b] tracking-wider">
            {activeData?.customerCode}
          </p>
        </div>

        {/* High resolution QR */}
        <div className="p-4 bg-slate-50 rounded-3xl border border-slate-200 inline-block shadow-inner mx-auto relative group">
          {activeData?.qrToken ? (
            <QRCodeSVG
              id="my-personal-qr"
              value={activeData.qrToken}
              size={220}
              level="H"
              includeMargin={true}
            />
          ) : (
            <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400 font-medium">
              QR कोड लोड होत आहे...
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            onClick={() => setFullscreen(true)}
            className="flex-1 py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-all min-h-[44px]"
          >
            <Maximize2 className="w-4 h-4 text-blue-600" />
            <span>फुलस्क्रीन दाखवा</span>
          </button>

          <button
            onClick={handleDownload}
            className="flex-1 py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-blue-600/20 min-h-[44px]"
          >
            <Download className="w-4 h-4" />
            <span>गॅलरीमध्ये सेव्ह करा</span>
          </button>
        </div>

        <div className="space-y-2 text-xs text-slate-700 bg-blue-50/60 p-4 rounded-2xl border border-blue-100 text-left">
          <div className="flex items-center gap-2 font-bold text-blue-950">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <span>हजेरी नोंदणी नियम:</span>
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            • आपल्या चालू सबस्क्रिप्शननुसार (दुपार / रात्र) दररोज वैध राहील.<br />
            • एका जेवणासाठी (दुपार किंवा रात्र) फक्त एकदाच हजेरी नोंदवली जाईल.<br />
            • मोबाईल स्क्रीनचा ब्राइटनेस स्पष्ट ठेवा जेणेकरून स्कॅनर जलद स्कॅन करेल.
          </p>
        </div>
      </div>

      {/* Fullscreen QR Modal */}
      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4 animate-in fade-in">
          <button
            onClick={() => setFullscreen(false)}
            className="absolute top-5 right-5 p-3 rounded-full bg-white/20 text-white hover:bg-white/30 transition-all min-h-[48px] min-w-[48px] flex items-center justify-center"
            title="बंद करा"
          >
            <X className="w-6 h-6" />
          </button>

          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center space-y-4 shadow-2xl">
            <div>
              <h3 className="font-black text-lg text-slate-900">{customer?.name}</h3>
              <p className="text-xs font-mono font-bold text-blue-600">{customer?.customerCode}</p>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 inline-block shadow-inner mx-auto">
              {customer?.qrToken && (
                <QRCodeSVG
                  value={customer.qrToken}
                  size={260}
                  level="H"
                  includeMargin={true}
                />
              )}
            </div>

            <p className="text-xs text-slate-500 font-semibold">
              मेस काऊंटर स्कॅनरसमोर हा कोड दाखवा
            </p>

            <button
              onClick={() => setFullscreen(false)}
              className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl text-xs min-h-[44px]"
            >
              पूर्ण झाले / बंद करा
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
