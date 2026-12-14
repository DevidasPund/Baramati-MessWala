import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, Lock, Eye, EyeOff, Loader2, CheckCircle2, LogOut } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const InitialPasswordChangeModal = ({ isOpen }) => {
  const { user, login, logout } = useAuth();
  const { isMarathi } = useLanguage();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const phoneDigits = (user?.customer?.phone || user?.staff?.phone || '').replace(/[^0-9]/g, '').slice(-10);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!currentPassword) {
      toast.error(
        isMarathi
          ? 'कृपया सध्याचा पासवर्ड किंवा तात्पुरता पिन प्रविष्ट करा.'
          : 'Please enter your current password or temporary PIN.'
      );
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      toast.error(
        isMarathi
          ? 'नवीन पासवर्ड किमान ६ अक्षरे किंवा अंकांचा असणे आवश्यक आहे.'
          : 'New password must be at least 6 characters.'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error(
        isMarathi
          ? 'नवीन पासवर्ड आणि पुष्टीकरण पासवर्ड जुळत नाहीत.'
          : 'New password and confirmation do not match.'
      );
      return;
    }

    if (phoneDigits && (newPassword === phoneDigits || newPassword.includes(phoneDigits))) {
      toast.error(
        isMarathi
          ? 'सुरक्षिततेसाठी नवीन पासवर्डमध्ये मोबाइल नंबर वापरू नका.'
          : 'For security, your new password cannot contain your mobile number.'
      );
      return;
    }

    setLoading(true);

    try {
      const res = await api.post('/auth/change-password', {
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (res?.data?.token) {
        const updatedUser = {
          ...user,
          mustChangePassword: false,
          customer: user?.customer ? { ...user.customer, mustChangePassword: false } : null,
        };
        login(res.data.token, updatedUser);
        toast.success(
          isMarathi
            ? 'पासवर्ड यशस्वीरीत्या बदलला आहे! आता आपण खाते वापरू शकता.'
            : 'Password updated successfully! You can now continue.'
        );
      }
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          (isMarathi ? 'पासवर्ड बदलताना त्रुटी आली.' : 'Failed to update password.')
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 space-y-5">
        {/* Header Badge */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 bg-blue-100 text-blue-700 rounded-2xl flex items-center justify-center mx-auto shadow-xs">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {isMarathi ? 'पासवर्ड बदलणे आवश्यक आहे' : 'Password Change Required'}
          </h2>
          <p className="text-xs text-slate-500 font-medium">
            {isMarathi
              ? 'सुरक्षिततेसाठी पुढील वापरापूर्वी नवीन मजबूत पासवर्ड सेट करा'
              : 'Please set a strong personal password before continuing'}
          </p>
        </div>

        {/* Notice Banner */}
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-xs text-blue-900 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold block text-blue-950 mb-0.5">
              {isMarathi ? 'महत्त्वाची सुरक्षा सूचना:' : 'Important Security Notice:'}
            </span>
            <p className="leading-relaxed font-medium">
              {isMarathi
                ? 'तुमचे खाते सध्या तात्पुरत्या पासवर्डने संरक्षित आहे. सुरक्षिततेसाठी कृपया किमान ६ अक्षरी नवीन पासवर्ड सेट करा.'
                : 'Your account is currently using a temporary credential. Set a personal password of at least 6 characters to unlock full access.'}
            </p>
          </div>
        </div>

        {/* Password Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isMarathi ? 'सध्याचा / तात्पुरता पासवर्ड *' : 'Current / Temporary Password *'}
            </label>
            <div className="relative flex items-center">
              <input
                type={showCurrent ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-3.5 pr-10 h-11 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowCurrent(!showCurrent)}
                aria-label="Toggle current password visibility"
                className="absolute right-3 p-1 text-slate-600 hover:text-slate-600 focus:outline-none cursor-pointer"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isMarathi ? 'नवीन पासवर्ड *' : 'New Password *'}
            </label>
            <div className="relative flex items-center">
              <input
                type={showNew ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={isMarathi ? 'किमान ६ अक्षरे किंवा अंक' : 'Minimum 6 characters'}
                className="w-full pl-3.5 pr-10 h-11 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                aria-label="Toggle new password visibility"
                className="absolute right-3 p-1 text-slate-600 hover:text-slate-600 focus:outline-none cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-600 mt-1">
              {isMarathi
                ? 'नवीन पासवर्ड मोबाइल नंबरपेक्षा वेगळा आणि मजबूत असावा.'
                : 'Choose a unique password different from your phone number.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isMarathi ? 'नवीन पासवर्ड पुष्टी करा *' : 'Confirm New Password *'}
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={isMarathi ? 'नवीन पासवर्ड पुन्हा टाका' : 'Re-enter new password'}
              className="w-full px-3.5 h-11 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isMarathi ? 'पासवर्ड सेव्ह करत आहे...' : 'Saving password...'}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>{isMarathi ? 'सुरक्षित नवीन पासवर्ड सेव्ह करा' : 'Save New Password'}</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={() => {
              logout();
              toast.success(isMarathi ? 'यशस्वीरीत्या लॉगआउट झाले.' : 'Logged out successfully.');
              navigate('/login', { replace: true });
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-red-600 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isMarathi ? 'खात्यातून बाहेर पडा (Logout)' : 'Sign Out'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
