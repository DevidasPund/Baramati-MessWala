import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Scan, CalendarCheck, Search, Coffee, Utensils, Moon, ChevronRight } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { HeroCard, StatTile, SurfaceCard } from '../../components/common/DesignSystem';
import {
  ListSkeleton,
  EmptyState,
  ErrorState,
  DashboardUpdatingTag,
  CachedRefreshWarning,
} from '../../components/common/StatePrimitives';
import { PullToRefresh, LastUpdatedBar } from '../../components/common/PullToRefresh';
import { useAttendanceRealtime } from '../../hooks/useAttendanceRealtime';
import { readDashboardCache, writeDashboardCache } from '../../services/dashboardCache';
import { formatCountOrUnavailable } from '../../utils/dashboardMetrics';

export const StaffDashboardPage = () => {
  const { user } = useAuth();
  const { isMarathi, t } = useLanguage();
  const initialCache = useMemo(
    () => readDashboardCache({ user, key: 'staff_dashboard' }),
    [user]
  );

  const [stats, setStats] = useState(() => initialCache?.data || null);
  const [loading, setLoading] = useState(() => !initialCache?.data);
  const [isUpdating, setIsUpdating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(() =>
    initialCache?.savedAt ? new Date(initialCache.savedAt) : null
  );
  const inFlightRef = useRef(false);
  const hasStatsRef = useRef(Boolean(initialCache?.data));

  const fetchStats = useCallback(async (initial = false, isManualRefresh = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (isManualRefresh) {
      setRefreshing(true);
    } else if (hasStatsRef.current) {
      setIsUpdating(true);
    } else if (initial) {
      setLoading(true);
    }
    setError('');
    setRefreshError('');
    try {
      const res = await api.get('/staff/dashboard', isManualRefresh ? { forceRefresh: true } : {});
      if (res?.data) {
        setStats(res.data);
        hasStatsRef.current = true;
        const nowDate = new Date();
        setLastUpdated(nowDate);
        writeDashboardCache({
          user,
          key: 'staff_dashboard',
          data: res.data,
          now: nowDate.getTime(),
        });
      }
    } catch (err) {
      const msg =
        err?.message ||
        (isMarathi
          ? 'स्टाफ डॅशबोर्ड माहिती लोड करता आली नाही. कृपया पुन्हा प्रयत्न करा.'
          : 'Unable to load staff dashboard statistics. Please try again.');
      if (hasStatsRef.current) {
        setRefreshError(msg);
      } else if (initial || isManualRefresh) {
        setError(msg);
      }
    } finally {
      setLoading(false);
      setIsUpdating(false);
      setRefreshing(false);
      inFlightRef.current = false;
    }
  }, [isMarathi, user]);

  useEffect(() => {
    fetchStats(true);
  }, [fetchStats]);

  const { isLive } = useAttendanceRealtime({
    enabled: true,
    onAttendanceEvent: useCallback(() => {
      fetchStats(false);
    }, [fetchStats]),
    onReconnect: useCallback(() => {
      fetchStats(false);
    }, [fetchStats]),
  });

  return (
    <PullToRefresh onRefresh={() => fetchStats(false, true)} refreshing={refreshing}>
      <div className="space-y-5">
      {/* Forest-Green Counter Hero */}
      <HeroCard className="space-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center text-[11px] font-extrabold uppercase tracking-wider text-[#123F30] bg-[#FFC94A] px-2.5 py-0.5 rounded-full">
              {t('brand.staffSubtitle')}
            </span>
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${isLive ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30' : 'bg-white/10 text-white/75'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-300 animate-pulse' : 'bg-amber-300'}`} />
              {isLive ? (isMarathi ? 'थेट सिंक' : 'Live') : (isMarathi ? 'जोडत आहे' : 'Connecting')}
            </span>
            <DashboardUpdatingTag isUpdating={isUpdating} />
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-2">
            {isMarathi ? 'काउंटर हजेरी टर्मिनल' : 'Counter Attendance Terminal'}
          </h1>
          <p className="text-xs sm:text-sm text-[#FAF6ED]/85 max-w-lg mt-1">
            {isMarathi
              ? 'ग्राहकांचा QR पास स्कॅन करा किंवा कोड/फोनद्वारे सदस्य तपासा.'
              : 'Scan arriving member passes or search customers to verify valid meal plans in real time.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <Link
            to="/staff/qr-scanner"
            className="min-h-[48px] px-5 py-2.5 bg-[#FFC94A] hover:bg-[#f5bc38] text-[#123F30] font-extrabold rounded-xl text-xs sm:text-sm shadow-xs transition-colors inline-flex items-center gap-2"
          >
            <Scan className="w-4 h-4" />
            <span>{isMarathi ? 'QR कॅमेरा स्कॅनर उघडा' : 'Open QR Camera Scanner'}</span>
          </Link>
          <Link
            to="/staff/search"
            className="min-h-[48px] px-4 py-2.5 bg-white/15 hover:bg-white/25 text-white font-bold rounded-xl text-xs sm:text-sm border border-white/20 transition-colors inline-flex items-center gap-2"
          >
            <Search className="w-4 h-4" />
            <span>{t('staff.customerSearch')}</span>
          </Link>
        </div>
      </HeroCard>

      <CachedRefreshWarning
        message={refreshError}
        onRetry={() => fetchStats(false, true)}
        retrying={refreshing}
        isMarathi={isMarathi}
      />

      {lastUpdated && (
        <LastUpdatedBar
          lastUpdated={lastUpdated}
          onRefresh={() => fetchStats(false, true)}
          refreshing={refreshing}
        />
      )}

      {/* 2x2 Mobile / 4-col Desktop KPI Counters */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 animate-pulse motion-reduce:animate-none">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-[#EAE3D2] p-4 space-y-2">
              <div className="h-3 w-16 rounded bg-stone-200" />
              <div className="h-6 w-12 rounded bg-[#FAF6ED]" />
            </div>
          ))}
        </div>
      ) : error && !stats ? (
        <ErrorState
          title={isMarathi ? 'डॅशबोर्ड लोड होऊ शकला नाही' : 'Could not load dashboard'}
          description={error}
          onRetry={() => fetchStats(true)}
          retrying={loading}
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <StatTile
            label={isMarathi ? 'आजचे एकूण स्कॅन' : "Today's Scans"}
            value={formatCountOrUnavailable(stats?.todayAttendance?.total)}
            icon={CalendarCheck}
            iconTone="bg-[#205D48] text-white"
          />
          <StatTile
            label={isMarathi ? 'नाश्ता' : 'Breakfast'}
            value={formatCountOrUnavailable(stats?.todayAttendance?.breakfast)}
            icon={Coffee}
            iconTone="bg-[#E8A33A]/15 text-[#855206]"
          />
          <StatTile
            label={isMarathi ? 'दुपारचे जेवण' : 'Lunch'}
            value={formatCountOrUnavailable(stats?.todayAttendance?.lunch)}
            icon={Utensils}
            iconTone="bg-[#21865B]/15 text-[#1A6B48]"
          />
          <StatTile
            label={isMarathi ? 'रात्रीचे जेवण' : 'Dinner'}
            value={formatCountOrUnavailable(stats?.todayAttendance?.dinner)}
            icon={Moon}
            iconTone="bg-[#FAF6ED] text-[#205D48]"
          />
        </div>
      )}

      {/* Recent Scans Feed */}
      <SurfaceCard padding="p-0 overflow-hidden">
        <div className="p-4 border-b border-[#EAE3D2] flex items-center justify-between">
          <h2 className="font-extrabold text-sm text-[#24352D]">
            {isMarathi ? 'आजच्या ताज्या हजेरी नोंदी' : 'Recent Scans Today'}
          </h2>
          <Link
            to="/staff/attendance"
            className="text-xs text-[#205D48] font-bold hover:underline inline-flex items-center gap-1"
          >
            <span>{t('common.viewAll')}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="p-4">
            <ListSkeleton rows={3} />
          </div>
        ) : stats?.recentScans?.length > 0 ? (
          <div className="divide-y divide-[#F5EFE6] text-xs">
            {stats.recentScans.map((s) => (
              <div key={s.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-extrabold text-sm text-[#24352D] truncate">
                    {s.customer?.name}
                  </div>
                  <div className="text-[11px] font-mono text-[#556159] mt-0.5">
                    {s.customer?.customerCode} • {s.mealType}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] text-[#205D48] font-bold shrink-0">
                  {new Date(s.scanTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4">
            <EmptyState
              icon={CalendarCheck}
              title={isMarathi ? 'आज अद्याप कोणतीही नोंद नाही.' : 'No scans recorded yet today.'}
            />
          </div>
        )}
      </SurfaceCard>
      </div>
    </PullToRefresh>
  );
};
