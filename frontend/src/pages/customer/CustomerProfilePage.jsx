import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { User, Phone, Mail, MapPin, Calendar, Lock, Save, ShieldCheck, KeyRound, CheckCircle2, Loader2, LogOut, ChevronRight, MessageCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export const CustomerProfilePage = () => {
  const { user, updateUser, logout } = useAuth();
  const { isMarathi } = useLanguage();
  const navigate = useNavigate();
  const customer = user?.customer;

  const handleLogout = () => {
    logout();
    toast.success(isMarathi ? 'यशस्वीरीत्या लॉगआउट झाले.' : 'Logged out successfully.');
    navigate('/login', { replace: true });
  };

  const [formData, setFormData] = useState({
    name: customer?.name || '',
    phone: customer?.phone || '',
    email: customer?.email || user?.email || '',
    address: customer?.address || '',
    emergencyContact: customer?.emergencyContact || '',
  });

  const [saving, setSaving] = useState(false);
  const [messPhone, setMessPhone] = useState('');

  useEffect(() => {
    api.get('/settings/public')
      .then((res) => {
        const phone = res?.data?.settings?.phone || '';
        setMessPhone(phone);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (customer) {
      setFormData({
        name: customer.name || '',
        phone: customer.phone || '',
        email: customer.email || user?.email || '',
        address: customer.address || '',
        emergencyContact: customer.emergencyContact || '',
      });
    }
  }, [customer]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put('/auth/update-profile', formData);
      toast.success(res.message || (isMarathi ? 'प्रोफाइल माहिती यशस्वीरित्या अद्यतनित केली!' : 'Profile updated successfully!'));
      if (res?.data?.customer) {
        updateUser({ customer: res.data.customer });
      }
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'प्रोफाइल अद्यतनित करता आली नाही' : 'Could not update profile'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#24352D] tracking-tight flex items-center gap-2">
          <User className="w-6 h-6 text-[#205D48]" />
          <span>{isMarathi ? 'माझे सभासद प्रोफाइल' : 'My Member Profile'}</span>
        </h1>
        <p className="text-xs text-slate-600 font-medium">
          {isMarathi
            ? 'आपला मोबाईल क्रमांक, पत्ता आणि आणीबाणी संपर्क अद्यतनित करा'
            : 'Update your mobile number, address, and emergency contact'}
        </p>
      </div>

      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-8 border border-slate-200 shadow-xl space-y-4 sm:space-y-6">
        <div className="flex items-center gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-slate-100">
          <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-[#205D48] text-[#FAF6ED] flex items-center justify-center text-xl sm:text-2xl font-black shadow-md shrink-0">
            {customer?.name?.charAt(0) || (isMarathi ? 'म' : 'M')}
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-900">{customer?.name}</h2>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="font-mono text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-200">
                {customer?.customerCode}
              </span>
              <span className="text-[11px] text-slate-600 font-semibold">
                {isMarathi ? 'बारामती मेसवाला सभासद' : 'Baramati Messwala Member'}
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isMarathi ? 'पूर्ण नाव (Full Name)' : 'Full Name'}
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-blue-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isMarathi ? 'मोबाईल क्रमांक (Phone Number)' : 'Phone Number'}
              </label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-blue-500 font-mono"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isMarathi ? 'ईमेल पत्ता (Email)' : 'Email Address'}
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isMarathi ? 'आणीबाणी संपर्क / पालकांचा फोन' : 'Emergency Contact / Parent Phone'}
              </label>
              <input
                type="tel"
                placeholder={isMarathi ? 'पालक / रूममेट फोन नंबर' : 'Parent / Roommate phone number'}
                value={formData.emergencyContact}
                onChange={(e) => setFormData({ ...formData, emergencyContact: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isMarathi ? 'स्थानिक राहण्याचा पत्ता / वसतिगृह / रूम क्र.' : 'Local Address / Hostel / Room No.'}
            </label>
            <textarea
              rows="3"
              placeholder={isMarathi ? 'रूम नंबर, हॉस्टेल / बिल्डिंगचे नाव, अहिल्यानगर' : 'Room No., Hostel / Building name, Baramati'}
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-blue-500"
            ></textarea>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 bg-[#205D48] hover:bg-[#123F30] text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-md disabled:opacity-75 min-h-[44px] cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? (isMarathi ? 'अद्यतनित होत आहे...' : 'Updating...') : (isMarathi ? 'प्रोफाइल सेव्ह करा' : 'Save Profile')}</span>
          </button>
        </form>
      </div>

      {/* WhatsApp Mess Support Card */}
      {messPhone && (
        <a
          href={`https://wa.me/${messPhone.replace(/\D/g, '').length === 10 ? `91${messPhone.replace(/\D/g, '')}` : messPhone.replace(/\D/g, '')}`}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-emerald-50 hover:bg-emerald-100/80 rounded-2xl p-5 border border-emerald-200 flex items-center justify-between gap-4 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-emerald-950">
                {isMarathi ? 'मेस व्यवस्थापनाशी WhatsApp वर संपर्क' : 'Contact Mess Management on WhatsApp'}
              </h2>
              <p className="text-xs text-emerald-800/80 mt-0.5">
                {isMarathi
                  ? `अडचण किंवा मदतीसाठी थेट मेसेज पाठवा (${messPhone})`
                  : `Send a direct message for help or support (${messPhone})`}
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-emerald-700 shrink-0" />
        </a>
      )}

      {/* Separate Security & Password Link Card */}
      <Link
        to="/customer/security"
        className="bg-[#FAF6ED] hover:bg-[#FAF6ED]/80 rounded-2xl p-5 border border-[#205D48]/20 flex items-center justify-between gap-4 transition-colors group"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#205D48] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[#24352D]">
              {isMarathi ? 'सुरक्षितता आणि पासवर्ड' : 'Security & Password'}
            </h2>
            <p className="text-xs text-[#556159] mt-0.5">
              {isMarathi
                ? 'पासवर्ड बदलण्यासाठी व खात्याच्या सुरक्षिततेसाठी येथे क्लिक करा'
                : 'Click here to change password and manage account security'}
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#205D48] group-hover:translate-x-0.5 transition-transform shrink-0" />
      </Link>

      {/* Account Logout Card */}
      <div className="bg-red-50/60 dark:bg-red-950/20 rounded-3xl p-5 sm:p-6 border border-red-200 dark:border-red-900/30 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-red-900 dark:text-red-300">
            {isMarathi ? 'खात्यातून बाहेर पडा (Logout)' : 'Logout from Account'}
          </h3>
          <p className="text-xs text-red-700/80 dark:text-red-400 mt-0.5">
            {isMarathi
              ? 'आपले काम पूर्ण झाल्यावर सुरक्षिततेसाठी खात्यातून लॉगआउट करा.'
              : 'Log out safely once you finish using your account.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full sm:w-auto px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-xs transition-colors shrink-0 cursor-pointer min-h-[44px]"
        >
          <LogOut className="w-4 h-4" />
          <span>{isMarathi ? 'लॉगआउट करा' : 'Logout'}</span>
        </button>
      </div>
    </div>
  );
};
