import React, { useState, useEffect } from 'react';
import {
  Settings,
  Save,
  ShieldCheck,
  IndianRupee,
  Clock,
  Smartphone,
  MapPin,
  Building,
  HeartHandshake,
  Database,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

export const SettingsPage = () => {
  const { isMarathi } = useLanguage();
  const [settings, setSettings] = useState({
    businessName: 'Baramati Messwala',
    tagline: 'Manage Your Mess, The Smart Way!',
    phone: '92091 84035',
    email: 'contact@baramatimesswala.com',
    address: 'Shriram Chowk, Pipeline Road, Ahilyanagar, Maharashtra, India',
    googleMapsUrl: 'https://maps.google.com/?q=Shriram+Chowk+Pipeline+Road+Ahilyanagar',
    upiId: 'baramatimesswala@upi',
    upiPayeeName: 'Baramaticha Dabewala',
    breakfastStartTime: '08:00',
    breakfastEndTime: '10:00',
    lunchStartTime: '12:00',
    lunchEndTime: '15:00',
    dinnerStartTime: '19:30',
    dinnerEndTime: '22:30',
    extraBreakfastPrice: 40,
    extraLunchPrice: 90,
    extraDinnerPrice: 90,
    guestMealPrice: 110,
    expiryReminderDays: '7,3,1',
    whatsappEnabled: false,
    whatsappAccessToken: '',
    whatsappPhoneId: '',
    whatsappAccountId: '',
    whatsappApiVersion: 'v21.0',
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [changingPw, setChangingPw] = useState(false);

  const handleChangeAdminPassword = async (e) => {
    e.preventDefault();
    if (!pwForm.currentPassword || !pwForm.newPassword) {
      toast.error(isMarathi ? 'कृपया जुना आणि नवीन पासवर्ड भरा.' : 'Please enter current and new password.');
      return;
    }
    if (pwForm.newPassword.length < 6) {
      toast.error(isMarathi ? 'नवीन पासवर्ड किमान ६ अक्षरांचा असावा.' : 'New password must be at least 6 characters.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      toast.error(isMarathi ? 'नवीन पासवर्ड जुळत नाही.' : 'New passwords do not match.');
      return;
    }
    setChangingPw(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      toast.success(isMarathi ? 'अ‍ॅडमिन पासवर्ड यशस्वीरित्या बदलला!' : 'Admin password changed successfully!');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || (isMarathi ? 'पासवर्ड बदलता आला नाही.' : 'Failed to change password.'));
    } finally {
      setChangingPw(false);
    }
  };

  const handleManualBackup = async () => {
    setBackingUp(true);
    try {
      const res = await api.post('/admin/backup/now');
      toast.success(res.message || (isMarathi ? 'डेटाबॅकअप यशस्वीरित्या पूर्ण झाला!' : 'Database backup completed!'));
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'बॅकअप घेण्यात अडचण आली.' : 'Failed to create backup.'));
    } finally {
      setBackingUp(false);
    }
  };

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const res = await api.get('/settings');
        if (res?.data?.settings) {
          setSettings((prev) => ({
            ...prev,
            ...res.data.settings,
            // Ensure official brand details are preserved
            upiPayeeName: res.data.settings.upiPayeeName || 'Baramaticha Dabewala',
            phone: res.data.settings.phone || '92091 84035',
            address: res.data.settings.address || 'Shriram Chowk, Pipeline Road, Ahilyanagar, Maharashtra, India',
          }));
        }
      } catch (err) {
        toast.error(isMarathi ? 'सेटिंग्ज लोड करता आल्या नाहीत' : 'Failed to load settings');
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put('/settings', settings);
      toast.success(res.message || (isMarathi ? 'सर्व व्यावसायिक सेटिंग्ज यशस्वीरित्या सेव्ह केल्या!' : 'Settings saved successfully!'));
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'सेटिंग्ज जतन करता आल्या नाहीत' : 'Failed to save settings'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
          <Settings className="w-6 h-6 text-blue-600" />
          <span>{isMarathi ? 'मेस व्यावसायिक व सिस्टीम सेटिंग्ज' : 'Business & System Settings'}</span>
        </h1>
        <p className="text-xs text-slate-500 font-medium">
          {isMarathi
            ? 'बारामती मेसवाला माहिती, अधिकृत UPI बिलिंग, जेवणाच्या वेळा आणि WhatsApp Cloud API'
            : 'Baramati Messwala profile, UPI billing, kitchen timings, and WhatsApp Cloud API'}
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6 text-xs">
        {/* Business Identity */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm pb-2 border-b border-slate-100">
            <Building className="w-4 h-4 text-blue-600" />
            <span>{isMarathi ? 'मेस व्यवसाय ब्रँडिंग व संपर्क माहिती' : 'Business Identity & Contact'}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'मेस व्यवसायाचे नाव' : 'Business Name'}
              </label>
              <input
                type="text"
                required
                value={settings.businessName}
                onChange={(e) => setSettings({ ...settings, businessName: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'टॅगलाइन (Tagline)' : 'Tagline'}
              </label>
              <input
                type="text"
                value={settings.tagline}
                onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'हेल्पलाइन फोन क्रमांक' : 'Helpline Phone'}
              </label>
              <input
                type="text"
                value={settings.phone}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'अधिकृत संपर्क ईमेल' : 'Official Contact Email'}
              </label>
              <input
                type="email"
                value={settings.email}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'मेस प्रत्यक्ष पत्ता' : 'Mess Address'}
              </label>
              <input
                type="text"
                value={settings.address}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        {/* UPI Payments Configuration */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm pb-2 border-b border-slate-100">
            <IndianRupee className="w-4 h-4 text-emerald-600" />
            <span>{isMarathi ? 'अधिकृत PhonePe / UPI पेमेंट माहिती आणि अतिरिक्त जेवण दर' : 'UPI Payment & Extra Meal Rates'}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'मेस UPI ID' : 'Mess UPI ID'}
              </label>
              <input
                type="text"
                required
                value={settings.upiId}
                onChange={(e) => setSettings({ ...settings, upiId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'अधिकृत पेयी नाव (UPI Payee Name)' : 'UPI Payee Name'}
              </label>
              <input
                type="text"
                required
                value={settings.upiPayeeName}
                onChange={(e) => setSettings({ ...settings, upiPayeeName: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-bold text-blue-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'अतिरिक्त नाश्ता दर (₹)' : 'Extra Breakfast Rate (₹)'}
              </label>
              <input
                type="number"
                value={settings.extraBreakfastPrice}
                onChange={(e) => setSettings({ ...settings, extraBreakfastPrice: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'अतिरिक्त दुपार जेवण दर (₹)' : 'Extra Lunch Rate (₹)'}
              </label>
              <input
                type="number"
                value={settings.extraLunchPrice}
                onChange={(e) => setSettings({ ...settings, extraLunchPrice: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'अतिरिक्त रात्र जेवण दर (₹)' : 'Extra Dinner Rate (₹)'}
              </label>
              <input
                type="number"
                value={settings.extraDinnerPrice}
                onChange={(e) => setSettings({ ...settings, extraDinnerPrice: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'पाहुणे थाळी दर (Guest Meal ₹)' : 'Guest Meal Rate (₹)'}
              </label>
              <input
                type="number"
                value={settings.guestMealPrice}
                onChange={(e) => setSettings({ ...settings, guestMealPrice: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono font-bold"
              />
            </div>
          </div>
        </div>

        {/* Meal Timings */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm pb-2 border-b border-slate-100">
            <Clock className="w-4 h-4 text-blue-600" />
            <span>{isMarathi ? 'दैनिक मेस सेवा वेळा (Kitchen Timings)' : 'Daily Kitchen Timings'}</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'नाश्ता सुरु' : 'Breakfast Start'}
              </label>
              <input
                type="time"
                value={settings.breakfastStartTime}
                onChange={(e) => setSettings({ ...settings, breakfastStartTime: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'नाश्ता समाप्त' : 'Breakfast End'}
              </label>
              <input
                type="time"
                value={settings.breakfastEndTime}
                onChange={(e) => setSettings({ ...settings, breakfastEndTime: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'दुपार जेवण सुरु' : 'Lunch Start'}
              </label>
              <input
                type="time"
                value={settings.lunchStartTime}
                onChange={(e) => setSettings({ ...settings, lunchStartTime: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'दुपार जेवण समाप्त' : 'Lunch End'}
              </label>
              <input
                type="time"
                value={settings.lunchEndTime}
                onChange={(e) => setSettings({ ...settings, lunchEndTime: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'रात्रीचे जेवण सुरु' : 'Dinner Start'}
              </label>
              <input
                type="time"
                value={settings.dinnerStartTime}
                onChange={(e) => setSettings({ ...settings, dinnerStartTime: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'रात्रीचे जेवण समाप्त' : 'Dinner End'}
              </label>
              <input
                type="time"
                value={settings.dinnerEndTime}
                onChange={(e) => setSettings({ ...settings, dinnerEndTime: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
          </div>
        </div>

        {/* WhatsApp Business API */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
              <Smartphone className="w-4 h-4 text-emerald-600" />
              <span>{isMarathi ? 'WhatsApp Cloud API संरचना' : 'WhatsApp Cloud API Configuration'}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="waToggle"
                checked={settings.whatsappEnabled}
                onChange={(e) => setSettings({ ...settings, whatsappEnabled: e.target.checked })}
                className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
              />
              <label htmlFor="waToggle" className="font-bold text-slate-800">
                {isMarathi ? 'लाइव्ह Cloud API सक्षम करा' : 'Enable Live Cloud API'}
              </label>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
            {isMarathi
              ? 'हे बंद असताना किंवा माहिती रिक्त असल्यास, MessMate मधील इनबिल्ट मॉक नोटिफिकेशन प्रोव्हायडर वापरले जाते, ज्याद्वारे ग्राहकांच्या ॲपमधील इनबॉक्समध्ये सर्व सूचना तात्काळ सिंक होतात.'
              : 'When disabled or unconfigured, MessMate uses the built-in mock provider so notifications sync to the customer in-app inbox.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'फोन नंबर ID (Phone Number ID)' : 'Phone Number ID'}
              </label>
              <input
                type="text"
                placeholder="उदा. 1029384756"
                value={settings.whatsappPhoneId || ''}
                onChange={(e) => setSettings({ ...settings, whatsappPhoneId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'बिझनेस अकाउंट ID' : 'Business Account ID'}
              </label>
              <input
                type="text"
                placeholder="उदा. 9876543210"
                value={settings.whatsappAccountId || ''}
                onChange={(e) => setSettings({ ...settings, whatsappAccountId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {isMarathi ? 'सिस्टीम ॲक्सेस टोकन (System Access Token)' : 'System Access Token'}
              </label>
              <input
                type="password"
                placeholder="EAAG..."
                value={settings.whatsappAccessToken || ''}
                onChange={(e) => setSettings({ ...settings, whatsappAccessToken: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
          </div>
        </div>

        {/* Database Backup & Safety */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
              <Database className="w-4 h-4 text-emerald-600" />
              <span>{isMarathi ? 'डेटा सुरक्षितता व ऑटो-बॅकअप (Data Backup & Safety)' : 'Data Backup & Safety'}</span>
            </div>
            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
              {isMarathi ? 'दररोज ०२:०० AM सक्रिय' : 'Daily 02:00 AM Active'}
            </span>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed font-medium">
            {isMarathi
              ? 'दररोज रात्री ०२:०० वाजता (IST) सर्व ग्राहक, सबस्क्रिप्शन, हजेरी व पेमेंट डेटाचा स्वयंचलित सुरक्षित बॅकअप घेतला जातो. सिस्टीम मागील १४ बॅकअप सुरक्षित ठेवते.'
              : 'Automatic encrypted backups run daily at 02:00 AM IST, retaining the latest 14 backups.'}
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-200/80 gap-3">
            <div className="text-xs text-slate-700 font-semibold">
              <span>{isMarathi ? 'स्थानिक व क्लाऊड डेटाबॅकअप फाईल तयार करा:' : 'Create on-demand database backup:'}</span>
            </div>
            <button
              type="button"
              onClick={handleManualBackup}
              disabled={backingUp}
              className="px-5 py-2.5 bg-[#205D48] hover:bg-[#184838] text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-75 cursor-pointer min-h-[40px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${backingUp ? 'animate-spin' : ''}`} />
              <span>
                {backingUp
                  ? (isMarathi ? 'बॅकअप तयार होत आहे...' : 'Creating Backup...')
                  : (isMarathi ? 'डेटाबॅकअप आत्ताच घ्या (Backup Now)' : 'Backup Now')}
              </span>
            </button>
          </div>
        </div>

        {/* Developer Credit */}
        <div className="p-4 bg-slate-100 rounded-2xl border border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <HeartHandshake className="w-4 h-4 text-blue-600" />
            <span>
              {isMarathi ? 'प्रणाली विकासक:' : 'Developed by:'}{' '}
              <strong className="text-slate-900 font-bold">देविदास पुंड (Devidas Pund)</strong>
            </span>
          </div>
          <span className="font-mono text-slate-600 text-[11px]">MessMate Production v1.0.0</span>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3.5 bg-[#1F5C3D] hover:bg-[#16452D] text-white font-bold rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-75 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>
            {saving
              ? (isMarathi ? 'सेटिंग्ज जतन होत आहेत...' : 'Saving Settings...')
              : (isMarathi ? 'सर्व सेटिंग्ज सेव्ह करा' : 'Save All Settings')}
          </span>
        </button>
      </form>

      {/* Admin Password Change Section */}
      <form onSubmit={handleChangeAdminPassword} className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 text-slate-900 font-bold text-sm pb-2 border-b border-slate-100">
          <ShieldCheck className="w-4 h-4 text-[#1F5C3D]" />
          <span>{isMarathi ? 'अ‍ॅडमिन पासवर्ड बदला (Change Admin Password)' : 'Change Admin Password'}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isMarathi ? 'सध्याचा पासवर्ड' : 'Current Password'}
            </label>
            <input
              type="password"
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm((prev) => ({ ...prev, currentPassword: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1F5C3D]"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isMarathi ? 'नवीन पासवर्ड' : 'New Password'}
            </label>
            <input
              type="password"
              minLength={6}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm((prev) => ({ ...prev, newPassword: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1F5C3D]"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isMarathi ? 'नवीन पासवर्डची पुष्टी करा' : 'Confirm New Password'}
            </label>
            <input
              type="password"
              minLength={6}
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm((prev) => ({ ...prev, confirmPassword: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1F5C3D]"
              required
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={changingPw}
          className="px-5 py-2.5 bg-[#1F5C3D] hover:bg-[#16452D] text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-75"
        >
          {changingPw
            ? (isMarathi ? 'पासवर्ड बदलत आहे...' : 'Updating Password...')
            : (isMarathi ? 'पासवर्ड अपडेट करा' : 'Update Admin Password')}
        </button>
      </form>
    </div>
  );
};
