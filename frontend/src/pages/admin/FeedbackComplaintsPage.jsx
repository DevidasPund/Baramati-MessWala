import React, { useState, useEffect } from 'react';
import { Star, MessageSquareWarning, CheckCircle2, Clock, MessageSquare, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

export const FeedbackComplaintsPage = () => {
  const { isMarathi } = useLanguage();
  const [activeTab, setActiveTab] = useState('complaints');
  const [complaints, setComplaints] = useState([]);
  const [feedbacks, setFeedbacks] = useState([]);
  const [avgRating, setAvgRating] = useState(5.0);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [compRes, feedRes] = await Promise.all([
        api.get('/feedback/complaints'),
        api.get('/feedback/feedback'),
      ]);
      if (compRes?.data?.complaints) setComplaints(compRes.data.complaints);
      if (feedRes?.data?.feedbacks) setFeedbacks(feedRes.data.feedbacks);
      if (feedRes?.data?.avgRating) setAvgRating(feedRes.data.avgRating);
    } catch (err) {
      toast.error(isMarathi ? 'अभिप्राय लोड करता आला नाही' : 'Failed to load feedback');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleResolveComplaint = async (id) => {
    const adminResponse = prompt(isMarathi ? 'ग्राहकासाठी निवारण संदेश / उत्तर लिहा:' : 'Enter resolution response for customer:');
    if (adminResponse === null) return;

    try {
      await api.put(`/feedback/complaints/${id}/resolve`, {
        status: 'RESOLVED',
        adminResponse,
      });
      toast.success(isMarathi ? 'तक्रार यशस्वीरित्या निवारण केली!' : 'Complaint resolved successfully!');
      fetchData();
    } catch (err) {
      toast.error(isMarathi ? 'कृती अयशस्वी झाली' : 'Action failed');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-blue-600" />
            <span>{isMarathi ? 'ग्राहक अभिप्राय व तक्रार निवारण' : 'Customer Feedback & Complaints'}</span>
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            {isMarathi
              ? 'बारामती मेसवाला • जेवणाचा दर्जा, रेटिंग्ज आणि ग्राहकांच्या तक्रारींचे तात्काळ निवारण'
              : 'Baramati Messwala • Meal quality ratings and quick complaint resolution'}
          </p>
        </div>

        <div className="flex items-center gap-3 bg-white px-4 py-2 rounded-2xl border border-slate-200 shadow-2xs">
          <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
          <div>
            <div className="text-xs font-bold text-slate-900 font-mono">
              {avgRating} / 5.0 {isMarathi ? 'रेटिंग' : 'Rating'}
            </div>
            <div className="text-[10px] text-slate-600 font-medium">
              {isMarathi ? `एकूण ${feedbacks.length} पुनरावलोकने` : `${feedbacks.length} total reviews`}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 p-1 bg-white rounded-2xl border border-slate-200 shadow-2xs w-fit">
        <button
          onClick={() => setActiveTab('complaints')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-all ${
            activeTab === 'complaints'
              ? 'bg-blue-600 text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {isMarathi
            ? `तक्रारी व अडचणी (${complaints.filter((c) => c.status === 'OPEN').length} प्रलंबित)`
            : `Complaints (${complaints.filter((c) => c.status === 'OPEN').length} open)`}
        </button>
        <button
          onClick={() => setActiveTab('feedback')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-all ${
            activeTab === 'feedback'
              ? 'bg-blue-600 text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {isMarathi
            ? `ग्राहकांचे अभिप्राय व रेटिंग्ज (${feedbacks.length})`
            : `Feedback & Ratings (${feedbacks.length})`}
        </button>
      </div>

      {/* Complaints Tab */}
      {activeTab === 'complaints' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
          {loading ? (
            <div className="text-center py-20 text-xs text-slate-500 font-medium">
              {isMarathi ? 'तक्रारी लोड होत आहेत...' : 'Loading complaints...'}
            </div>
          ) : complaints.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {complaints.map((c) => (
                <div key={c.id} className="p-6 space-y-3 hover:bg-slate-50/60 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md">
                        {c.complaintNumber}
                      </span>
                      <span className="text-xs font-bold text-slate-900">{c.customer?.name} ({c.customer?.customerCode})</span>
                      <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                        {c.category === 'FOOD_QUALITY'
                          ? (isMarathi ? 'जेवण दर्जा' : 'Food Quality')
                          : c.category === 'HYGIENE'
                          ? (isMarathi ? 'स्वच्छता' : 'Hygiene')
                          : c.category === 'TIMING'
                          ? (isMarathi ? 'वेळ' : 'Timing')
                          : c.category === 'BILLING'
                          ? (isMarathi ? 'बिलिंग' : 'Billing')
                          : (isMarathi ? 'इतर' : 'Other')}
                      </span>
                    </div>

                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      c.status === 'RESOLVED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                    }`}>
                      {c.status === 'RESOLVED' ? (isMarathi ? 'निवारण झाले' : 'Resolved') : (isMarathi ? 'प्रलंबित' : 'Open')}
                    </span>
                  </div>

                  <div>
                    <h4 className="font-bold text-sm text-slate-900">{c.subject}</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed font-medium">{c.description}</p>
                  </div>

                  {c.adminResponse && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                      <span className="font-bold text-slate-700 block">
                        {isMarathi ? 'व्यवस्थापनाचे उत्तर:' : 'Admin Response:'}
                      </span>
                      <p className="text-slate-600 italic">{c.adminResponse}</p>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 text-[11px] text-slate-600">
                    <span>{isMarathi ? 'नोंदणी दिनांक:' : 'Submitted:'} {new Date(c.createdAt).toLocaleString(isMarathi ? 'mr-IN' : 'en-IN')}</span>
                    {c.status === 'OPEN' && (
                      <button
                        onClick={() => handleResolveComplaint(c.id)}
                        className="px-3 py-1 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-lg transition-all"
                      >
                        {isMarathi ? 'उत्तर द्या व निवारण करा' : 'Reply & Resolve'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-16 space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-xs font-semibold text-slate-500">
                {isMarathi ? 'कोणतीही प्रलंबित तक्रार नाही! सर्व ग्राहक समाधानी आहेत.' : 'No open complaints!'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Ratings & Reviews Tab */}
      {activeTab === 'feedback' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
          {loading ? (
            <div className="text-center py-20 text-xs text-slate-500 font-medium">
              {isMarathi ? 'अभिप्राय लोड होत आहेत...' : 'Loading feedback...'}
            </div>
          ) : feedbacks.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {feedbacks.map((f) => (
                <div key={f.id} className="p-6 space-y-2 hover:bg-slate-50/60 transition-colors">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-900 text-xs">{f.customer?.name}</span>
                      <span className="text-[10px] text-slate-600 ml-2">
                        ({f.mealType || (isMarathi ? 'जेवण अभिप्राय' : 'Meal Feedback')} • {f.mealDate || (isMarathi ? 'नुकताच' : 'Recent')})
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-amber-400 text-sm">
                      {'★'.repeat(f.rating)}
                      <span className="text-xs font-bold text-slate-700 ml-1">({f.rating}/5)</span>
                    </div>
                  </div>

                  {f.comments && (
                    <p className="text-xs text-slate-600 italic">"{f.comments}"</p>
                  )}

                  <div className="text-[10px] text-slate-600 pt-1">
                    {isMarathi ? 'दिनांक:' : 'Date:'} {new Date(f.createdAt).toLocaleDateString(isMarathi ? 'mr-IN' : 'en-IN')}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-16 text-slate-600 text-xs font-medium">
              {isMarathi ? 'अद्याप कोणताही अभिप्राय प्राप्त नाही.' : 'No feedback received yet.'}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
