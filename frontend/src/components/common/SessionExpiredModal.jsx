import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LogIn, Clock } from 'lucide-react';

export const SessionExpiredModal = () => {
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handleSessionExpired = () => {
      // Don't show on login page itself
      if (!location.pathname.includes('/login')) {
        setIsOpen(true);
      }
    };

    window.addEventListener('messmate:session-expired', handleSessionExpired);
    return () => {
      window.removeEventListener('messmate:session-expired', handleSessionExpired);
    };
  }, [location.pathname]);

  const handleLoginRedirect = () => {
    setIsOpen(false);
    navigate('/login', { replace: true });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-4 border border-slate-200 shadow-2xl">
        <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
          <Clock className="w-8 h-8" />
        </div>

        <div className="space-y-1">
          <h3 className="text-lg font-black text-slate-900">सत्र संपले आहे (Session Expired)</h3>
          <p className="text-xs text-slate-500 font-medium leading-relaxed">
            सुरक्षिततेसाठी आपले लॉगिन सत्र संपुष्टात आले आहे. कृपया चालू ठेवण्यासाठी पुन्हा लॉगिन करा.
          </p>
        </div>

        <button
          onClick={handleLoginRedirect}
          className="w-full py-3 bg-[#d6112b] hover:bg-[#b50e24] text-white font-bold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>पुन्हा लॉगिन करा</span>
        </button>
      </div>
    </div>
  );
};
