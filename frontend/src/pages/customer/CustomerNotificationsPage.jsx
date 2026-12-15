import React, { useState, useEffect, useCallback } from 'react';
import {
  Bell,
  AlertCircle,
  CheckCircle2,
  Info,
  Clock,
  Megaphone,
  RefreshCw,
} from 'lucide-react';
import api from '../../services/api';
import { formatDateDDMMYYYY } from '../../utils/date';
import { useLanguage } from '../../context/LanguageContext';

export const CustomerNotificationsPage = () => {
  const { isMarathi } = useLanguage();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchNotifs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/notifications/my');
      const list = res?.data?.notifications || [];
      setNotifications(Array.isArray(list) ? list : []);
    } catch {
      setError(
        isMarathi
          ? 'सूचना लोड करण्यात अडचण आली. कृपया पुन्हा प्रयत्न करा.'
          : 'Failed to load notifications. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [isMarathi]);

  useEffect(() => {
    fetchNotifs();
  }, [fetchNotifs]);

  const handleMarkAsRead = async (notif) => {
    if (notif.isRead || notif.read) return;
    try {
      await api.put(`/notifications/${notif.id}/read`);
      setNotifications((prev) =>
        prev.map((item) => (item.id === notif.id ? { ...item, isRead: true, read: true } : item))
      );
    } catch {
      // Ignore transient mark-read failure
    }
  };

  const getIcon = (type) => {
    switch (type) {
      case 'ALERT':
      case 'EXPIRY_REMINDER':
      case 'PAYMENT_REMINDER':
        return <AlertCircle className="w-5 h-5 text-amber-500" />;
      case 'ANNOUNCEMENT':
        return <Megaphone className="w-5 h-5 text-purple-500" />;
      case 'NOTICE':
        return <Clock className="w-5 h-5 text-blue-500" />;
      default:
        return <Info className="w-5 h-5 text-emerald-600" />;
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#24352D] tracking-tight flex items-center gap-2">
            <Bell className="w-6 h-6 text-[#205D48]" />
            <span>{isMarathi ? 'सूचना आणि मेस घोषणा' : 'Notifications & Announcements'}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            {isMarathi
              ? 'जेवणाच्या वेळा, रविवार स्पेशल मेनू, बिल स्मरणपत्र आणि महत्त्वाच्या सूचना'
              : 'Meal timings, Sunday specials, billing reminders, and mess announcements'}
          </p>
        </div>

        <button
          type="button"
          onClick={fetchNotifs}
          className="px-3 py-2 min-h-[40px] bg-white border border-slate-200 rounded-xl text-xs font-bold text-[#205D48] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isMarathi ? 'रिफ्रेश' : 'Refresh'}</span>
        </button>
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 bg-white rounded-2xl border border-slate-200" />
          ))}
        </div>
      ) : error ? (
        <div className="bg-white p-6 rounded-2xl border border-rose-200 text-center space-y-3">
          <p className="text-xs font-bold text-rose-700">{error}</p>
          <button
            type="button"
            onClick={fetchNotifs}
            className="px-4 py-2 bg-[#205D48] text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            {isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}
          </button>
        </div>
      ) : notifications.length === 0 ? (
        <div className="bg-white p-10 rounded-3xl border border-slate-200 text-center space-y-2">
          <Bell className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            {isMarathi ? 'सध्या कोणतीही नवीन सूचना नाही.' : 'No notifications right now.'}
          </p>
          <p className="text-xs text-slate-500">
            {isMarathi
              ? 'पेमेंट, सबस्क्रिप्शन आणि बिलासंबंधी सर्व अपडेट्स येथे दिसतील.'
              : 'Updates on payments, subscriptions, and bills will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((notif) => {
            const isRead = Boolean(notif.isRead ?? notif.read);
            return (
              <div
                key={notif.id}
                onClick={() => handleMarkAsRead(notif)}
                className={`bg-white rounded-2xl p-4 sm:p-5 border transition-all flex gap-4 cursor-pointer ${
                  isRead
                    ? 'border-slate-200 shadow-2xs'
                    : 'border-[#205D48]/30 bg-[#FAF6ED]/50 shadow-sm'
                }`}
              >
                <div className="w-10 h-10 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center shrink-0">
                  {getIcon(notif.type)}
                </div>

                <div className="flex-1 space-y-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {notif.title || notif.type || (isMarathi ? 'सूचना' : 'Notification')}
                    </h3>
                    <span className="text-[10px] font-semibold text-slate-600 shrink-0">
                      {notif.createdAt
                        ? formatDateDDMMYYYY(notif.createdAt)
                        : notif.date
                        ? formatDateDDMMYYYY(notif.date, notif.date)
                        : (isMarathi ? 'नवीन' : 'New')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed font-medium break-words">
                    {notif.message}
                  </p>
                  {!isRead && (
                    <div className="pt-1 flex items-center gap-1 text-[10px] font-bold text-[#205D48]">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>वाचले म्हणून खूण करण्यासाठी क्लिक करा</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
