import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, ShieldCheck, CheckCircle2, Loader2, LogOut, Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const CustomerSecurityPage = () => {
  const { logout } = useAuth();
  const { t, isMarathi } = useLanguage();
  const navigate = useNavigate();

  const [passData, setPassData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [changingPass, setChangingPass] = useState(false);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (!passData.currentPassword || !passData.newPassword) {
      toast.error(
        isMarathi
          ? 'कृपया सध्याचा आणि नवीन पासवर्ड प्रविष्ट करा.'
          : 'Please enter your current and new password.'
      );
      return;
    }
    if (passData.newPassword !== passData.confirmPassword) {
      toast.error(t('customer.security.mismatchError'));
      return;
    }
    if (passData.newPassword.length < 6) {
      toast.error(t('customer.security.minLengthError'));
      return;
    }

    setChangingPass(true);
    try {
      const res = await api.post('/auth/change-password', passData);
      toast.success(res?.message || t('customer.security.updatedSuccess'));
      setPassData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      if (res?.data?.token) {
        localStorage.setItem('messmate_token', res.data.token);
      }
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          (isMarathi ? 'पासवर्ड बदलता आला नाही.' : 'Unable to update password.')
      );
    } finally {
      setChangingPass(false);
    }
  };

  const handleLogout = () => {
    logout();
    toast.success(t('common.logoutSuccess'));
    navigate('/login', { replace: true });
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#24352D] tracking-tight flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-[#205D48] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <span>{t('customer.security.title')}</span>
        </h1>
        <p className="text-sm text-[#758179] mt-1">{t('customer.security.subtitle')}</p>
      </div>

      {/* Password Update Card */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/80 shadow-xs space-y-4">
        <div className="flex items-center gap-3 pb-3.5 border-b border-stone-100">
          <div className="w-10 h-10 rounded-xl bg-[#FAF6ED] text-[#205D48] flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#24352D]">
              {t('customer.security.updatePassword')}
            </h2>
            <p className="text-xs text-[#758179]">
              {isMarathi
                ? 'किमान ६ अक्षरे किंवा अंकांचा सुरक्षित पासवर्ड वापरा'
                : 'Use a strong password of at least 6 characters'}
            </p>
          </div>
        </div>

        <form onSubmit={handlePasswordChange} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#24352D] mb-1.5">
              {t('customer.security.currentPassword')} *
            </label>
            <div className="relative">
              <input
                type={showCurrent ? 'text' : 'password'}
                required
                value={passData.currentPassword}
                onChange={(e) => setPassData({ ...passData, currentPassword: e.target.value })}
                placeholder={
                  isMarathi ? 'सध्याचा पासवर्ड प्रविष्ट करा' : 'Enter current password'
                }
                className="w-full px-3.5 py-2.5 pr-11 bg-[#F4F6F1] border border-stone-200 rounded-xl text-sm font-semibold text-[#24352D] focus:outline-none focus:border-[#205D48] min-h-[44px]"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                aria-label="Toggle current password visibility"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#758179] hover:text-[#205D48]"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#24352D] mb-1.5">
                {t('customer.security.newPassword')} *
              </label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  value={passData.newPassword}
                  onChange={(e) => setPassData({ ...passData, newPassword: e.target.value })}
                  placeholder={isMarathi ? 'किमान ६ अक्षरे' : 'Minimum 6 characters'}
                  className="w-full px-3.5 py-2.5 pr-11 bg-[#F4F6F1] border border-stone-200 rounded-xl text-sm font-semibold text-[#24352D] focus:outline-none focus:border-[#205D48] min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label="Toggle new password visibility"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#758179] hover:text-[#205D48]"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#24352D] mb-1.5">
                {t('customer.security.confirmPassword')} *
              </label>
              <input
                type="password"
                required
                value={passData.confirmPassword}
                onChange={(e) => setPassData({ ...passData, confirmPassword: e.target.value })}
                placeholder={isMarathi ? 'पासवर्ड पुन्हा टाका' : 'Re-enter new password'}
                className="w-full px-3.5 py-2.5 bg-[#F4F6F1] border border-stone-200 rounded-xl text-sm font-semibold text-[#24352D] focus:outline-none focus:border-[#205D48] min-h-[44px]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={changingPass}
            className="w-full min-h-[48px] py-3 bg-[#205D48] hover:bg-[#123F30] text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
          >
            {changingPass ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isMarathi ? 'पासवर्ड बदलत आहे...' : 'Updating password...'}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('customer.security.updatePassword')}</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Logout Card */}
      <div className="bg-[#FAF6ED] rounded-2xl p-5 border border-[#D94A43]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-extrabold text-[#24352D]">
            {isMarathi ? 'खात्यातून बाहेर पडा' : 'Sign out of your account'}
          </h3>
          <p className="text-xs text-[#758179] mt-0.5">
            {isMarathi
              ? 'तुमचे काम पूर्ण झाल्यावर सुरक्षिततेसाठी खात्यातून लॉगआउट करा.'
              : 'Log out safely when you finish using MessMate.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 bg-[#D94A43] hover:bg-[#b73933] text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>{t('common.logout')}</span>
        </button>
      </div>
    </div>
  );
};
