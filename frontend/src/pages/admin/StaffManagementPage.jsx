import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ShieldCheck, Plus, AlertCircle, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

const STAFF_FETCH_TIMEOUT_MS = 10000;

export const StaffManagementPage = () => {
  const { isMarathi } = useLanguage();
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const abortRef = useRef(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    designation: 'मेस हजेरी व व्यवस्थापन कर्मचारी',
    role: 'STAFF',
    permissions: ['scan_attendance', 'view_menu', 'customer_search', 'mark_attendance'],
  });

  const fetchStaff = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, STAFF_FETCH_TIMEOUT_MS);

    setLoading(true);
    setFetchError(null);

    try {
      const res = await api.get('/staff', {
        signal: controller.signal,
        timeout: STAFF_FETCH_TIMEOUT_MS,
      });
      if (controller.signal.aborted) return;
      if (res?.data?.staff) {
        setStaff(res.data.staff);
      } else {
        setStaff([]);
      }
    } catch (err) {
      if ((err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') && !timedOut) {
        return;
      }
      const msg = timedOut
        ? isMarathi
          ? 'कर्मचारी माहिती लोड होण्यास उशीर होत आहे (टाइमआउट). कृपया पुन्हा प्रयत्न करा.'
          : 'Staff directory request timed out after 10 seconds. Please retry.'
        : isMarathi
        ? 'कर्मचारी माहिती लोड करता आली नाही. कृपया पुन्हा प्रयत्न करा.'
        : 'Failed to load staff members. Please retry.';
      setFetchError(msg);
      toast.error(msg);
    } finally {
      clearTimeout(timeoutId);
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
    }
  }, [isMarathi]);

  useEffect(() => {
    fetchStaff();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [fetchStaff]);

  const handleTogglePermission = (perm) => {
    setFormData((prev) => {
      const current = prev.permissions;
      if (current.includes(perm)) {
        return { ...prev, permissions: current.filter((p) => p !== perm) };
      }
      return { ...prev, permissions: [...current, perm] };
    });
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.phone || !formData.email || !formData.password) {
      toast.error(isMarathi ? 'कृपया सर्व आवश्यक माहिती भरा.' : 'Please fill in all required fields.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/staff', formData);
      toast.success(
        isMarathi
          ? 'नवीन कर्मचारी खाते यशस्वीरित्या तयार केले!'
          : 'Staff member added successfully!'
      );
      setModalOpen(false);
      setFormData({
        name: '',
        phone: '',
        email: '',
        password: '',
        designation: isMarathi ? 'मेस हजेरी व व्यवस्थापन कर्मचारी' : 'Mess Staff Member',
        role: 'STAFF',
        permissions: ['scan_attendance', 'view_menu', 'customer_search'],
      });
      fetchStaff();
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          (isMarathi ? 'कर्मचारी खाते तयार करता आले नाही.' : 'Could not create staff account.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (id, currentStatus) => {
    try {
      await api.put(`/staff/${id}`, { isActive: !currentStatus });
      toast.success(isMarathi ? 'कर्मचारी स्थिती अद्यतनित केली.' : 'Staff status updated.');
      fetchStaff();
    } catch (err) {
      toast.error(err.message || (isMarathi ? 'स्थिती बदलता आली नाही.' : 'Failed to update status.'));
    }
  };

  const getPermissionLabel = (p) => {
    if (p === 'scan_attendance') return isMarathi ? 'QR स्कॅनिंग' : 'QR Scan';
    if (p === 'customer_search') return isMarathi ? 'ग्राहक शोध' : 'Customer Search';
    if (p === 'view_menu') return isMarathi ? 'मेनू' : 'Menu';
    if (p === 'mark_attendance') return isMarathi ? 'मॅन्युअल हजेरी' : 'Manual Attendance';
    return p;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#205D48]" />
            <span>{isMarathi ? 'कर्मचारी व्यवस्थापन' : 'Staff Management'}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            {isMarathi
              ? 'बारामती मेस कर्मचारी खाती आणि भूमिका (QR स्कॅनिंग, हजेरी नोंदणी व मेनू व्यवस्थापन)'
              : 'Manage staff accounts and permissions (QR scanning, attendance, and menu access)'}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={fetchStaff}
            className="min-h-[42px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            title={isMarathi ? 'रिफ्रेश' : 'Refresh'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isMarathi ? 'रिफ्रेश' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex-1 sm:flex-initial min-h-[42px] px-4 py-2.5 bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isMarathi ? 'नवीन कर्मचारी जोडा' : 'Add Staff Member'}</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : fetchError ? (
          <div className="text-center py-14 px-4 space-y-3">
            <AlertCircle className="w-9 h-9 text-rose-500 mx-auto" />
            <p className="text-sm font-bold text-slate-800">{fetchError}</p>
            <button
              type="button"
              onClick={fetchStaff}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] bg-[#205D48] hover:bg-[#123F30] text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isMarathi ? 'पुन्हा प्रयत्न करा' : 'Retry'}</span>
            </button>
          </div>
        ) : staff.length > 0 ? (
          <>
            {/* Mobile Staff Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {staff.map((s) => (
                <div key={s.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">{s.name}</div>
                      <div className="text-xs font-mono text-slate-500">{s.phone} • {s.staffCode}</div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        s.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {s.isActive ? (isMarathi ? 'सक्रिय' : 'Active') : isMarathi ? 'निष्क्रिय' : 'Inactive'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">{s.designation}</div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] font-bold text-blue-700">
                      {s.role === 'STAFF' ? (isMarathi ? 'कर्मचारी' : 'Staff') : isMarathi ? 'व्यवस्थापक' : 'Admin'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(s.id, s.isActive)}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg cursor-pointer ${
                        s.isActive
                          ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {s.isActive
                        ? isMarathi
                          ? 'निष्क्रिय करा'
                          : 'Deactivate'
                        : isMarathi
                        ? 'सक्रिय करा'
                        : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-5">{isMarathi ? 'कर्मचारी कोड' : 'Staff Code'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'नाव आणि संपर्क' : 'Name & Contact'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'पद' : 'Designation'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'भूमिका' : 'Role'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'परवानग्या' : 'Permissions'}</th>
                    <th className="py-3 px-5">{isMarathi ? 'स्थिती' : 'Status'}</th>
                    <th className="py-3 px-5 text-right">{isMarathi ? 'कृती' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {staff.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5 font-bold font-mono text-blue-700">{s.staffCode}</td>
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900">{s.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{s.phone}</div>
                      </td>
                      <td className="py-3.5 px-5 text-slate-600 font-medium">{s.designation}</td>
                      <td className="py-3.5 px-5">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700">
                          {s.role === 'STAFF'
                            ? isMarathi
                              ? 'कर्मचारी'
                              : 'Staff'
                            : isMarathi
                            ? 'व्यवस्थापक'
                            : 'Admin'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="flex flex-wrap gap-1">
                          {Array.isArray(s.permissions) ? (
                            s.permissions.map((p) => (
                              <span
                                key={p}
                                className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[11px] font-medium"
                              >
                                {getPermissionLabel(p)}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-400 text-[11px]">{isMarathi ? 'मानक' : 'Standard'}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            s.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {s.isActive ? (isMarathi ? 'सक्रिय' : 'Active') : isMarathi ? 'निष्क्रिय' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(s.id, s.isActive)}
                          className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                            s.isActive
                              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {s.isActive
                            ? isMarathi
                              ? 'निष्क्रिय करा'
                              : 'Deactivate'
                            : isMarathi
                            ? 'सक्रिय करा'
                            : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="text-center py-16 space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-500">
              {isMarathi ? 'कोणताही कर्मचारी नोंदवलेला नाही.' : 'No staff members registered yet.'}
            </p>
          </div>
        )}
      </div>

      {/* Add Staff Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isMarathi ? 'नवीन कर्मचारी खाते तयार करा' : 'Add Staff Account'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'पूर्ण नाव *' : 'Full Name *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={isMarathi ? 'उदा. रमेश शिंदे' : 'e.g. Ramesh Shinde'}
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'मोबाईल क्रमांक *' : 'Mobile Number *'}
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="9822334411"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    {isMarathi ? 'पद' : 'Designation'}
                  </label>
                  <input
                    type="text"
                    placeholder={isMarathi ? 'मेस मॅनेजर' : 'Counter Staff'}
                    value={formData.designation}
                    onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'लॉगिन ईमेल *' : 'Login Email *'}
                </label>
                <input
                  type="email"
                  required
                  placeholder="staff@baramatimesswala.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'तात्पुरता पासवर्ड *' : 'Temporary Password *'}
                </label>
                <input
                  type="password"
                  required
                  placeholder={isMarathi ? 'किमान ६ अक्षरे' : 'Minimum 6 characters'}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {isMarathi ? 'दिलेल्या परवानग्या' : 'Permissions'}
                </label>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {[
                    { id: 'scan_attendance', label: isMarathi ? 'QR कोड हजेरी स्कॅन' : 'QR Scan' },
                    { id: 'customer_search', label: isMarathi ? 'ग्राहक शोधा' : 'Customer Search' },
                    { id: 'view_menu', label: isMarathi ? 'दैनिक मेनू पहा' : 'View Menu' },
                    { id: 'mark_attendance', label: isMarathi ? 'मॅन्युअल हजेरी नोंदवा' : 'Manual Attendance' },
                  ].map((p) => (
                    <label key={p.id} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.permissions.includes(p.id)}
                        onChange={() => handleTogglePermission(p.id)}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-[11px] font-semibold text-slate-700">{p.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-700 cursor-pointer"
                >
                  {isMarathi ? 'रद्द करा' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-[#205D48] hover:bg-[#123F30] text-white rounded-xl font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? isMarathi
                      ? 'नोंद होत आहे...'
                      : 'Saving...'
                    : isMarathi
                    ? 'कर्मचारी जोडा'
                    : 'Create Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
