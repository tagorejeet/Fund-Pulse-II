import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Header from './components/Header';
import SummaryCards from './components/SummaryCards';
import CategoryFilter from './components/CategoryFilter';
import FundTable from './components/FundTable';
import CustomFundList from './components/CustomFundList';
import DayDatePicker from './components/DayDatePicker';
import FundDetailModal from './components/FundDetailModal';
import DisclaimerFooter from './components/DisclaimerFooter';
import SipCalculator from './components/SipCalculator/SipCalculator';
import NseIndicesTable from './components/NseSection/NseIndicesTable';
import { fetchFunds, fetchBatchFunds, triggerRefresh, fetchNSEIndices, triggerNSERefresh } from './services/api';
import { exportNseListToExcel } from './services/excelExport';
import { AlertTriangle, RefreshCw, CheckCircle2 } from 'lucide-react';

const LOCAL_STORAGE_KEY = 'fundpulse_custom_fund_ids';
const LOCAL_STORAGE_SUGGESTION_KEY = 'fundpulse_suggestion_funds';
const LOCAL_STORAGE_NSE_KEY = 'fundpulse_selected_nse_indices';
const LOCAL_STORAGE_CUSTOM_DAYS_LIST = 'fundpulse_custom_days_list';
const LOCAL_STORAGE_CUSTOM_DAYS = 'fundpulse_custom_days';
const LOCAL_STORAGE_ACTIVE_TAB = 'fundpulse_active_tab';
const LOCAL_STORAGE_MODE = 'fundpulse_mode';
const LOCAL_STORAGE_PLAN = 'fundpulse_selected_plan';
const LOCAL_STORAGE_CALC_DATE = 'fundpulse_calc_date';
const LOCAL_STORAGE_START_DATE = 'fundpulse_start_date';
const LOCAL_STORAGE_END_DATE = 'fundpulse_end_date';

const DEFAULT_SUGGESTION_IDS = [
  'nippon-india-large-cap-growth',
  'aditya-birla-large-cap-growth',
  'icici-prudential-bluechip-growth',
  'kotak-large-cap-growth',
  'hdfc-mid-cap-growth',
  'edelweiss-mid-cap-growth',
  'nippon-india-growth-mid-cap-growth',
  'whiteoak-capital-mid-cap-growth',
  'icici-prudential-large-mid-cap-growth',
  'bandhan-large-mid-cap-growth',
  'mirae-asset-large-midcap-growth',
  'bandhan-small-cap-growth',
  'pgim-small-cap-growth',
  'nippon-india-small-cap-growth',
  'sundaram-small-cap-growth',
  'nippon-india-multicap-growth',
  'kotak-multicap-regular-growth',
  'whiteoak-capital-multi-cap-growth',
  'axis-multicap-regular-growth',
  'mahindra-manulife-multi-cap-regular-growth',
  'bandhan-value-growth',
  'templeton-india-value-growth',
  'hsbc-value-growth',
  'nippon-india-value-growth',
  'icici-value-growth',
  'jm-flexi-cap-growth',
  'aditya-birla-flexi-cap-growth',
  'edelweiss-flexi-cap-growth',
  'hdfc-flexi-cap-growth',
  'parag-parikh-flexi-cap-growth',
  'nippon-india-consumption-growth',
  'sundaram-consumption-growth',
  'bajaj-finserv-consumption-growth',
  'union-innovation-opportunity-growth'
];

export const getTodayIso = () => {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch (e) {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
};

export const formatAmfiDateToIso = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  
  const parts = trimmed.split(/[-/ ]/);
  if (parts.length === 3) {
    let day = parts[0];
    let month = parts[1];
    let year = parts[2];
    
    if (day.length === 4) {
      return `${day}-${month.padStart(2, '0')}-${year.padStart(2, '0')}`;
    }

    const monthMap = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
    };

    const mLower = month.toLowerCase().slice(0, 3);
    const mNum = monthMap[mLower] || month.padStart(2, '0');
    return `${year}-${mNum}-${day.padStart(2, '0')}`;
  }
  return null;
};

export function App() {
  const isDateManuallyChangedRef = useRef(false);

  // Top-Level Application Mode: 'analysis' (Fund Analysis) | 'sip' (SIP Calculator)
  const [appMode, setAppMode] = useState('analysis');

  // Navigation & View State (for Fund Analysis mode)
  // Default to Suggestion Sheet on startup / reload (Change 5)
  const [activeTab, setActiveTab] = useState('suggestion');

  const [sipActiveTab, setSipActiveTab] = useState('calculator'); // 'calculator' | 'custom'

  const [mode, setMode] = useState(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_MODE);
      if (saved && ['yearly', 'days'].includes(saved)) return saved;
    } catch (e) {}
    return 'yearly';
  });

  const [selectedPlan, setSelectedPlan] = useState(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_PLAN);
      if (saved && ['regular', 'direct', 'both'].includes(saved)) return saved;
    } catch (e) {}
    return 'regular';
  });

  const [activeCategory, setActiveCategory] = useState('all');
  const [activeDebtSubCategory, setActiveDebtSubCategory] = useState('all');
  const [debtSubCategories, setDebtSubCategories] = useState([]);
  const [activeHybridSubCategory, setActiveHybridSubCategory] = useState('all');
  const [hybridSubCategories, setHybridSubCategories] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [sortField, setSortField] = useState('displayName');
  const [sortOrder, setSortOrder] = useState('asc');
  const activeRequestIdRef = useRef(0);
  const activeCustomRequestIdRef = useRef(0);
  const activeSuggestionRequestIdRef = useRef(0);
  const abortControllerRef = useRef(null);
  const customAbortRef = useRef(null);
  const suggestionAbortRef = useRef(null);
  const skipNextAutoCustomRef = useRef(false);
  const skipNextAutoSuggestionRef = useRef(false);

  // Debounce search query to eliminate network race conditions and input lag
  useEffect(() => {
    if (!searchQuery) {
      setDebouncedSearchQuery('');
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 280);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // When debounced search changes, reset page to 1
  useEffect(() => {
    setPage(1);
  }, [debouncedSearchQuery]);

  // Custom Day Period State (persisted to localStorage)
  const todayStr = useMemo(() => getTodayIso(), []);
  const getDefaultStartDate = useCallback((days) => {
    const [y, m, day] = getTodayIso().split('-').map(Number);
    const d = new Date(y, m - 1, day);
    d.setDate(d.getDate() - days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const [customDaysList, setCustomDaysList] = useState(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_CUSTOM_DAYS_LIST);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return [33, 50, 67];
  });

  const [customDays, setCustomDays] = useState(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_CUSTOM_DAYS);
      if (saved) {
        const num = parseInt(saved, 10);
        if (!isNaN(num) && num > 0) return num;
      }
    } catch (e) {}
    return 33;
  });

  const [calculationDate, setCalculationDate] = useState(() => getTodayIso());

  const [startDate, setStartDate] = useState(() => {
    const [y, m, day] = getTodayIso().split('-').map(Number);
    const d = new Date(y, m - 1, day);
    d.setDate(d.getDate() - 33);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });

  const [endDate, setEndDate] = useState(() => getTodayIso());

  // Clear legacy active tab and stale date storage so startup/reload always defaults to current date and Suggestion Sheet
  useEffect(() => {
    try {
      localStorage.removeItem(LOCAL_STORAGE_ACTIVE_TAB);
      localStorage.removeItem(LOCAL_STORAGE_CALC_DATE);
      localStorage.removeItem(LOCAL_STORAGE_START_DATE);
      localStorage.removeItem(LOCAL_STORAGE_END_DATE);
    } catch (e) {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_MODE, mode);
    } catch (e) {}
  }, [mode]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_PLAN, selectedPlan);
    } catch (e) {}
  }, [selectedPlan]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_CUSTOM_DAYS_LIST, JSON.stringify(customDaysList));
      localStorage.setItem(LOCAL_STORAGE_CUSTOM_DAYS, String(customDays));
    } catch (e) {}
  }, [customDaysList, customDays]);

  // Data State
  const [funds, setFunds] = useState([]);
  const [customFunds, setCustomFunds] = useState([]);
  const [suggestionFunds, setSuggestionFunds] = useState([]);
  const [totalFunds, setTotalFunds] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [categoriesList, setCategoriesList] = useState([]);
  const [meta, setMeta] = useState(null);

  // Status State
  const [isLoading, setIsLoading] = useState(true);
  const [isCustomLoading, setIsCustomLoading] = useState(false);
  const [isSuggestionLoading, setIsSuggestionLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Selected Fund Modal State
  const [selectedFundModal, setSelectedFundModal] = useState(null);

  // Persistent Selected Custom Fund IDs (Set stored in localStorage, with 34 default funds removed)
  const [selectedFundIds, setSelectedFundIds] = useState(() => {
    try {
      const migrated = localStorage.getItem('fundpulse_custom_migrated_v4');
      if (!migrated) {
        localStorage.setItem('fundpulse_custom_migrated_v4', 'true');
        const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.filter(id => !DEFAULT_SUGGESTION_IDS.includes(id));
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cleaned));
            return new Set(cleaned);
          }
        }
        return new Set();
      }
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return new Set(parsed);
      }
    } catch (e) {
      console.error('Error loading saved custom fund selection:', e);
    }
    return new Set();
  });

  // Save selectedFundIds to localStorage on change
  useEffect(() => {
    try {
      const arr = Array.from(selectedFundIds);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(arr));
    } catch (e) {
      console.error('Error saving custom fund selection:', e);
    }
  }, [selectedFundIds]);

  // Persistent Selected Suggestion Sheet Fund IDs (Default to all 34 predefined funds)
  const [suggestionFundIds, setSuggestionFundIds] = useState(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_SUGGESTION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return new Set(parsed);
      }
    } catch (e) {
      console.error('Error loading saved suggestion fund selection:', e);
    }
    return new Set(DEFAULT_SUGGESTION_IDS);
  });

  // Save suggestionFundIds to localStorage on change
  useEffect(() => {
    try {
      const arr = Array.from(suggestionFundIds);
      localStorage.setItem(LOCAL_STORAGE_SUGGESTION_KEY, JSON.stringify(arr));
    } catch (e) {
      console.error('Error saving suggestion fund selection:', e);
    }
  }, [suggestionFundIds]);

  // Persistent Selected NSE Index IDs (Default to all 4 indices pre-selected)
  const [selectedNseIndexIds, setSelectedNseIndexIds] = useState(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_NSE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return new Set(parsed);
      }
    } catch (e) {
      console.error('Error loading saved NSE selection:', e);
    }
    return new Set(['NIFTY 50', 'NIFTY 500', 'NIFTY MIDCAP 150', 'NIFTY SMALLCAP 250']);
  });

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_NSE_KEY, JSON.stringify(Array.from(selectedNseIndexIds)));
    } catch (e) {
      console.error('Error saving NSE selection:', e);
    }
  }, [selectedNseIndexIds]);

  // Official NSE Indices Data State
  const [nseIndices, setNseIndices] = useState([]);
  const [nseMeta, setNseMeta] = useState(null);
  const [isLoadingNse, setIsLoadingNse] = useState(true);
  const [refreshStatusMessage, setRefreshStatusMessage] = useState(null);

  // Load Official NSE Benchmark Indices for the selected valuation date & day intervals
  const loadNseIndices = useCallback(async (dateToUse, daysList = customDaysList, sDate = startDate, eDate = endDate) => {
    setIsLoadingNse(true);
    try {
      const res = await fetchNSEIndices(dateToUse, {
        days: daysList,
        startDate: sDate,
        endDate: eDate
      });
      if (res?.success) {
        setNseIndices(res.indices || []);
        setNseMeta({
          source: res.source,
          selectedDate: res.selectedDate,
          lastUpdated: res.lastUpdated,
          isCached: res.isCached,
          customDaysList: res.customDaysList
        });
      }
    } catch (err) {
      console.error('Failed to load official NSE indices:', err);
    } finally {
      setIsLoadingNse(false);
    }
  }, [customDaysList, startDate, endDate]);

  useEffect(() => {
    loadNseIndices(calculationDate, customDaysList, startDate, endDate);
  }, [calculationDate, customDaysList, startDate, endDate, loadNseIndices]);

  // Handlers for NSE Index selection & export
  const handleToggleSelectNseIndex = (id) => {
    setSelectedNseIndexIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllNse = (indicesToToggle = null, forceState = null) => {
    setSelectedNseIndexIds(prev => {
      const targetList = (Array.isArray(indicesToToggle) && indicesToToggle.length > 0)
        ? indicesToToggle
        : nseIndices;
      if (!targetList || targetList.length === 0) return prev;

      const shouldSelect = typeof forceState === 'boolean'
        ? forceState
        : !targetList.every(i => prev.has(i.id));

      const next = new Set(prev);
      if (shouldSelect) {
        targetList.forEach(i => next.add(i.id));
      } else {
        targetList.forEach(i => next.delete(i.id));
      }
      return next;
    });
  };

  const handleRemoveNseIndex = (id) => {
    setSelectedNseIndexIds(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const handleExportNseExcel = (selectedIds) => {
    const toExport = nseIndices.filter(i => selectedIds.has(i.id));
    exportNseListToExcel(toExport, calculationDate, mode, customDaysList);
  };

  // Load Main Paginated Schemes (optimized with AbortController for instant search response)
  const loadFunds = useCallback(async (
    cat = activeCategory,
    query = debouncedSearchQuery,
    plan = selectedPlan,
    p = page,
    daysList = customDaysList,
    sDate = startDate,
    eDate = endDate,
    calcDate = calculationDate,
    subCat = activeDebtSubCategory,
    hybridSubCat = activeHybridSubCategory,
    sBy = sortField,
    sOrder = sortOrder
  ) => {
    const requestId = ++activeRequestIdRef.current;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setError(null);
    try {
      const formattedDays = Array.isArray(daysList) ? daysList.join(',') : String(daysList);
      const isSearchActive = Boolean(query && query.trim());
      const isDebt = cat === 'Debt / Liquid' || (cat && cat.toLowerCase().includes('debt'));
      const isHybrid = cat === 'Hybrid' || (cat && cat.toLowerCase().includes('hybrid'));
      const activeSub = isDebt ? subCat : (isHybrid ? hybridSubCat : 'all');
      const res = await fetchFunds({
        category: cat,
        subCategory: activeSub,
        search: query,
        plan,
        option: 'growth',
        page: p,
        limit: isSearchActive ? 30 : 50,
        sortBy: sBy,
        sortOrder: sOrder,
        days: formattedDays,
        startDate: sDate,
        endDate: eDate,
        asOfDate: calcDate,
        signal: controller.signal
      });

      // Ignore response if a newer search/pagination request was triggered
      if (requestId !== activeRequestIdRef.current) return;

      const returnedFunds = res.data.funds || [];
      setFunds(returnedFunds);
      setTotalFunds(res.data.total || 0);
      setTotalPages(res.data.totalPages || 1);
      if (res.data.categories) setCategoriesList(res.data.categories);
      if (res.data.debtSubCategories) setDebtSubCategories(res.data.debtSubCategories);
      if (res.data.hybridSubCategories) setHybridSubCategories(res.data.hybridSubCategories);

      let effectiveReportDate = res.data.reportDate;
      for (const f of returnedFunds) {
        if (f.navDate) {
          if (!effectiveReportDate) {
            effectiveReportDate = f.navDate;
          } else {
            const fIso = formatAmfiDateToIso(f.navDate);
            const effIso = formatAmfiDateToIso(effectiveReportDate);
            if (fIso && effIso && fIso > effIso) {
              effectiveReportDate = f.navDate;
            }
          }
        }
      }
      effectiveReportDate = effectiveReportDate || returnedFunds[0]?.navDate;

      setMeta({
        reportDate: effectiveReportDate,
        reportDates: res.data.reportDates,
        groupReportDate: res.data.groupReportDate,
        activeGroup: res.data.activeGroup,
        lastUpdated: res.data.lastUpdated,
        isCached: res.data.isCached,
        limit: res.data.limit,
        sortBy: res.data.sortBy,
        sortOrder: res.data.sortOrder,
        sortedGlobally: res.data.sortedGlobally
      });
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (requestId === activeRequestIdRef.current) {
        setError(err.message || 'AMFI data is temporarily unavailable.');
      }
    } finally {
      if (requestId === activeRequestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [activeCategory, activeDebtSubCategory, activeHybridSubCategory, debouncedSearchQuery, selectedPlan, page, sortField, sortOrder, customDaysList, startDate, endDate, calculationDate]);

  // Load Batch Schemes for Custom Fund List
  const [customFundsError, setCustomFundsError] = useState(null);
  const loadCustomFunds = useCallback(async (
    idsSet = selectedFundIds,
    plan = selectedPlan,
    daysList = customDaysList,
    sDate = startDate,
    eDate = endDate,
    calcDate = calculationDate
  ) => {
    const requestId = ++activeCustomRequestIdRef.current;
    if (!idsSet || idsSet.size === 0) {
      if (customAbortRef.current) customAbortRef.current.abort();
      setCustomFunds([]);
      setCustomFundsError(null);
      setIsCustomLoading(false);
      return;
    }

    if (customAbortRef.current) {
      customAbortRef.current.abort();
    }
    const controller = new AbortController();
    customAbortRef.current = controller;

    setIsCustomLoading(true);
    setCustomFundsError(null);
    try {
      const formattedDays = Array.isArray(daysList) ? daysList.join(',') : String(daysList);
      const res = await fetchBatchFunds({
        ids: Array.from(idsSet),
        plan,
        days: formattedDays,
        startDate: sDate,
        endDate: eDate,
        asOfDate: calcDate,
        signal: controller.signal
      });

      if (requestId !== activeCustomRequestIdRef.current) return;

      const returnedFunds = res.data?.funds || [];
      setCustomFunds(returnedFunds);

      let effectiveReportDate = res.data?.reportDate;
      for (const f of returnedFunds) {
        if (f.navDate) {
          if (!effectiveReportDate) {
            effectiveReportDate = f.navDate;
          } else {
            const fIso = formatAmfiDateToIso(f.navDate);
            const effIso = formatAmfiDateToIso(effectiveReportDate);
            if (fIso && effIso && fIso > effIso) {
              effectiveReportDate = f.navDate;
            }
          }
        }
      }
      effectiveReportDate = effectiveReportDate || returnedFunds[0]?.navDate;

      if (effectiveReportDate) {
        setMeta(prev => ({
          ...prev,
          reportDate: effectiveReportDate,
          reportDates: res.data?.reportDates || prev?.reportDates,
          lastUpdated: res.data?.lastUpdated || prev?.lastUpdated || new Date().toISOString()
        }));
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (requestId === activeCustomRequestIdRef.current) {
        console.error('Failed to load custom fund list details:', err);
        setCustomFundsError(err.message || 'Server timeout or network error while fetching fund details.');
      }
    } finally {
      if (requestId === activeCustomRequestIdRef.current) {
        setIsCustomLoading(false);
      }
    }
  }, [selectedFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate]);

  // Load Batch Schemes for Suggestion Sheet
  const [suggestionFundsError, setSuggestionFundsError] = useState(null);
  const loadSuggestionFunds = useCallback(async (
    idsSet = suggestionFundIds,
    plan = selectedPlan,
    daysList = customDaysList,
    sDate = startDate,
    eDate = endDate,
    calcDate = calculationDate
  ) => {
    const requestId = ++activeSuggestionRequestIdRef.current;
    if (!idsSet || idsSet.size === 0) {
      if (suggestionAbortRef.current) suggestionAbortRef.current.abort();
      setSuggestionFunds([]);
      setSuggestionFundsError(null);
      setIsSuggestionLoading(false);
      return;
    }

    if (suggestionAbortRef.current) {
      suggestionAbortRef.current.abort();
    }
    const controller = new AbortController();
    suggestionAbortRef.current = controller;

    setIsSuggestionLoading(true);
    setSuggestionFundsError(null);
    try {
      const formattedDays = Array.isArray(daysList) ? daysList.join(',') : String(daysList);
      const res = await fetchBatchFunds({
        ids: Array.from(idsSet),
        plan,
        days: formattedDays,
        startDate: sDate,
        endDate: eDate,
        asOfDate: calcDate,
        signal: controller.signal
      });

      if (requestId !== activeSuggestionRequestIdRef.current) return;

      const returnedFunds = res.data?.funds || [];
      setSuggestionFunds(returnedFunds);

      let effectiveReportDate = res.data?.reportDate;
      for (const f of returnedFunds) {
        if (f.navDate) {
          if (!effectiveReportDate) {
            effectiveReportDate = f.navDate;
          } else {
            const fIso = formatAmfiDateToIso(f.navDate);
            const effIso = formatAmfiDateToIso(effectiveReportDate);
            if (fIso && effIso && fIso > effIso) {
              effectiveReportDate = f.navDate;
            }
          }
        }
      }
      effectiveReportDate = effectiveReportDate || returnedFunds[0]?.navDate;

      if (effectiveReportDate) {
        setMeta(prev => ({
          ...prev,
          reportDate: effectiveReportDate,
          reportDates: res.data?.reportDates || prev?.reportDates,
          lastUpdated: res.data?.lastUpdated || prev?.lastUpdated || new Date().toISOString()
        }));
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (requestId === activeSuggestionRequestIdRef.current) {
        console.error('Failed to load suggestion fund list details:', err);
        setSuggestionFundsError(err.message || 'Server timeout or network error while fetching fund details.');
      }
    } finally {
      if (requestId === activeSuggestionRequestIdRef.current) {
        setIsSuggestionLoading(false);
      }
    }
  }, [suggestionFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate]);

  // Initial Load & Effect triggers
  useEffect(() => {
    loadFunds(activeCategory, debouncedSearchQuery, selectedPlan, page, customDaysList, startDate, endDate, calculationDate, activeDebtSubCategory, activeHybridSubCategory, sortField, sortOrder);
  }, [activeCategory, activeDebtSubCategory, activeHybridSubCategory, debouncedSearchQuery, selectedPlan, page, sortField, sortOrder, customDaysList, startDate, endDate, calculationDate, loadFunds]);

  // Load custom funds when custom tab is active, or gently preload after initial mount
  useEffect(() => {
    if (isRefreshing) return;
    if (skipNextAutoCustomRef.current) {
      skipNextAutoCustomRef.current = false;
      return;
    }
    if (selectedFundIds && selectedFundIds.size > 0) {
      if (activeTab === 'custom') {
        loadCustomFunds(selectedFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate);
      } else {
        const timer = setTimeout(() => {
          loadCustomFunds(selectedFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate);
        }, 1200);
        return () => clearTimeout(timer);
      }
    } else {
      setCustomFunds([]);
    }
  }, [selectedFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate, loadCustomFunds, activeTab, isRefreshing]);

  // Load suggestion sheet funds when suggestion tab is active, or gently preload after initial mount
  useEffect(() => {
    if (isRefreshing) return;
    if (skipNextAutoSuggestionRef.current) {
      skipNextAutoSuggestionRef.current = false;
      return;
    }
    if (suggestionFundIds && suggestionFundIds.size > 0) {
      if (activeTab === 'suggestion') {
        loadSuggestionFunds(suggestionFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate);
      } else {
        const timer = setTimeout(() => {
          loadSuggestionFunds(suggestionFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate);
        }, 1800);
        return () => clearTimeout(timer);
      }
    } else {
      setSuggestionFunds([]);
    }
  }, [suggestionFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate, loadSuggestionFunds, activeTab, isRefreshing]);

  const handleApplyCustomDays = ({ customDaysList: newDaysList, startDate: newStart, endDate: newEnd }) => {
    const validList = (newDaysList && newDaysList.length > 0) ? newDaysList : [33, 50, 67];
    const nextEnd = newEnd || calculationDate;
    const daysUnchanged = JSON.stringify(validList) === JSON.stringify(customDaysList);
    const startUnchanged = (newStart || '') === (startDate || '');
    const endUnchanged = (nextEnd || '') === (endDate || '');
    const calcUnchanged = (nextEnd || '') === (calculationDate || '');

    setCustomDaysList(validList);
    setCustomDays(validList[0] || 33);
    if (newStart) setStartDate(newStart);
    if (newEnd) {
      setEndDate(newEnd);
      setCalculationDate(newEnd);
    }
    setPage(1);

    // Only manually trigger reload if state didn't change (otherwise reactive useEffects handle it once)
    if (daysUnchanged && startUnchanged && endUnchanged && calcUnchanged) {
      loadFunds(activeCategory, searchQuery, selectedPlan, 1, validList, newStart, newEnd, nextEnd, activeDebtSubCategory, activeHybridSubCategory);
      if (selectedFundIds.size > 0) {
        loadCustomFunds(selectedFundIds, selectedPlan, validList, newStart, newEnd, nextEnd);
      }
      if (suggestionFundIds.size > 0) {
        loadSuggestionFunds(suggestionFundIds, selectedPlan, validList, newStart, newEnd, nextEnd);
      }
    }
  };

  const handleSelectCalculationDate = (newDate) => {
    isDateManuallyChangedRef.current = true;
    const dateUnchanged = newDate === calculationDate && newDate === endDate && page === 1;
    setCalculationDate(newDate);
    setEndDate(newDate);
    setPage(1);
    setIsLoading(true);
    if (selectedFundIds.size > 0) setIsCustomLoading(true);
    if (suggestionFundIds.size > 0) setIsSuggestionLoading(true);
    if (newDate) {
      const parts = newDate.split('-');
      if (parts.length === 3) {
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const mIdx = parseInt(parts[1], 10) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          const optDate = `${parts[2]}-${monthNames[mIdx]}-${parts[0]}`;
          setMeta(prev => ({
            ...prev,
            reportDate: optDate
          }));
        }
      }
    }
    // Only manually trigger reload if state didn't change (otherwise reactive useEffects handle it once)
    if (dateUnchanged) {
      loadFunds(activeCategory, searchQuery, selectedPlan, 1, customDaysList, startDate, newDate, newDate, activeDebtSubCategory, activeHybridSubCategory);
      if (selectedFundIds.size > 0) {
        loadCustomFunds(selectedFundIds, selectedPlan, customDaysList, startDate, newDate, newDate);
      }
      if (suggestionFundIds.size > 0) {
        loadSuggestionFunds(suggestionFundIds, selectedPlan, customDaysList, startDate, newDate, newDate);
      }
    }
  };

  // Custom List Checkbox Handlers (Blue Checkbox)
  const handleToggleSelectFund = (id) => {
    setSelectedFundIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSelectAllPage = (pageFunds) => {
    if (!pageFunds || pageFunds.length === 0) return;
    const allSelected = pageFunds.every(f => selectedFundIds.has(f.id));

    setSelectedFundIds(prev => {
      const next = new Set(prev);
      if (allSelected) {
        pageFunds.forEach(f => next.delete(f.id));
      } else {
        pageFunds.forEach(f => next.add(f.id));
      }
      return next;
    });
  };

  const handleRemoveFund = (id) => {
    setSelectedFundIds(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const handleClearAll = () => {
    setSelectedFundIds(new Set());
    setSelectedNseIndexIds(new Set());
    setCustomFunds([]);
    try {
      localStorage.removeItem('fundpulse_deselected_custom');
      localStorage.removeItem('fundpulse_deselected_nse_custom');
    } catch (e) {}
  };

  // Suggestion Sheet Checkbox Handlers (Orange Checkbox)
  const handleToggleSuggestionFund = (id) => {
    setSuggestionFundIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        // If fund is being explicitly added, ensure it is not marked as deselected
        try {
          const saved = localStorage.getItem('fundpulse_deselected_suggestion');
          if (saved) {
            const arr = JSON.parse(saved);
            if (Array.isArray(arr) && arr.includes(id)) {
              localStorage.setItem('fundpulse_deselected_suggestion', JSON.stringify(arr.filter(x => x !== id)));
            }
          }
        } catch (e) {}
      }
      return next;
    });
  };

  const handleToggleSelectAllSuggestionPage = (pageFunds) => {
    if (!pageFunds || pageFunds.length === 0) return;
    const allSelected = pageFunds.every(f => suggestionFundIds.has(f.id));

    setSuggestionFundIds(prev => {
      const next = new Set(prev);
      if (allSelected) {
        pageFunds.forEach(f => next.delete(f.id));
      } else {
        pageFunds.forEach(f => next.add(f.id));
        try {
          const saved = localStorage.getItem('fundpulse_deselected_suggestion');
          if (saved) {
            const arr = JSON.parse(saved);
            if (Array.isArray(arr)) {
              const toAdd = new Set(pageFunds.map(f => f.id));
              localStorage.setItem('fundpulse_deselected_suggestion', JSON.stringify(arr.filter(x => !toAdd.has(x))));
            }
          }
        } catch (e) {}
      }
      return next;
    });
  };

  const handleRemoveSuggestionFund = (id) => {
    setSuggestionFundIds(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const handleClearSuggestionAll = () => {
    setSuggestionFundIds(new Set());
    setSuggestionFunds([]);
    try {
      localStorage.removeItem('fundpulse_deselected_suggestion');
      localStorage.removeItem('fundpulse_deselected_nse_suggestion');
    } catch (e) {}
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    setRefreshStatusMessage('Refreshing AMFI data...');
    let amfiSuccess = false;
    let nseSuccess = false;

    const today = getTodayIso();
    setPage(1);

    const targetDate = today;
    setCalculationDate(today);
    setEndDate(today);
    isDateManuallyChangedRef.current = false;

    try {
      const refreshRes = await triggerRefresh();
      if (refreshRes?.data?.reportDate) {
        setMeta(prev => ({
          ...prev,
          reportDate: refreshRes.data.reportDate,
          lastUpdated: refreshRes.data.lastUpdated || new Date().toISOString()
        }));
      }
      amfiSuccess = true;
    } catch (err) {
      console.error('AMFI refresh error:', err);
    }

    setRefreshStatusMessage('Refreshing NSE data...');
    try {
      await triggerNSERefresh();
      await loadNseIndices(targetDate, customDaysList, startDate, targetDate);
      nseSuccess = true;
    } catch (err) {
      console.error('NSE refresh error:', err);
    }

    try {
      await loadFunds(activeCategory, searchQuery, selectedPlan, 1, customDaysList, startDate, targetDate, targetDate, activeDebtSubCategory, activeHybridSubCategory);
      if (activeTab === 'custom' && selectedFundIds.size > 0) {
        skipNextAutoCustomRef.current = true;
        await loadCustomFunds(selectedFundIds, selectedPlan, customDaysList, startDate, targetDate, targetDate);
      } else if (activeTab === 'suggestion' && suggestionFundIds.size > 0) {
        skipNextAutoSuggestionRef.current = true;
        await loadSuggestionFunds(suggestionFundIds, selectedPlan, customDaysList, startDate, targetDate, targetDate);
      }
    } catch (err) {
      console.error('Reload error:', err);
    } finally {
      setIsRefreshing(false);
      if (amfiSuccess && nseSuccess) {
        setRefreshStatusMessage(`Data refreshed successfully. Showing ${targetDate} values.`);
      } else if (amfiSuccess && !nseSuccess) {
        setRefreshStatusMessage('AMFI refreshed successfully. NSE data could not be refreshed.');
      } else if (!amfiSuccess && nseSuccess) {
        setRefreshStatusMessage('NSE refreshed successfully. AMFI data could not be refreshed.');
      } else {
        setRefreshStatusMessage('Failed to refresh data. Showing cached records.');
      }
      setTimeout(() => setRefreshStatusMessage(null), 5000);
    }
  };

  const handleRefreshNse = async () => {
    setIsLoadingNse(true);
    const targetDate = calculationDate || getTodayIso();
    try {
      await triggerNSERefresh();
    } catch (err) {
      console.error('NSE refresh error:', err);
    }
    await loadNseIndices(targetDate, customDaysList, startDate, targetDate);
    setIsLoadingNse(false);
  };

  const categoryCountsMap = useMemo(() => {
    const map = {};
    if (categoriesList) {
      categoriesList.forEach(c => {
        map[c.name] = c.count;
      });
    }
    return map;
  }, [categoriesList]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#061024] text-slate-900 dark:text-slate-100 font-sans antialiased selection:bg-[#CD9B30]/30 selection:text-slate-900 dark:selection:text-white transition-colors duration-200">
      
      {/* Header Bar with Top-Level Mode Toggle */}
      <Header 
        onRefresh={handleManualRefresh} 
        isRefreshing={isRefreshing} 
        meta={meta}
        appMode={appMode}
        onSelectAppMode={(m) => setAppMode(m)}
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        mode={mode}
        onSelectMode={(m) => setMode(m)}
        selectedPlan={selectedPlan}
        onSelectPlan={(plan) => setSelectedPlan(plan)}
        selectedCount={selectedFundIds.size}
        suggestionCount={suggestionFundIds.size}
        nseSelectedCount={selectedNseIndexIds.size}
        calculationDate={calculationDate}
        onSelectCalculationDate={handleSelectCalculationDate}
        sipActiveTab={sipActiveTab}
        onSelectSipTab={(tab) => setSipActiveTab(tab)}
        sipCustomCount={selectedFundIds.size}
      />

      {/* Manual Refresh Status Toast Banner */}
      {refreshStatusMessage && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-3">
          <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-brand-500/30 text-slate-800 dark:text-white text-xs shadow-md animate-fade-in">
            {isRefreshing ? (
              <RefreshCw className="w-4 h-4 text-brand-500 animate-spin shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="font-medium">{refreshStatusMessage}</span>
          </div>
        </div>
      )}

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        
        {error && (
          funds.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs shadow-sm">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  Server temporarily interrupted ({error}). Showing last verified returns below.
                </span>
              </div>
              <button
                onClick={() => loadFunds(activeCategory, debouncedSearchQuery, selectedPlan, page, customDaysList, startDate, endDate, calculationDate, activeDebtSubCategory, activeHybridSubCategory, sortField, sortOrder)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold transition-all"
              >
                <RefreshCw className="h-3 w-3" /> Retry Sync
              </button>
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-center space-y-3 my-4">
              <AlertTriangle className="h-10 w-10 text-rose-500 dark:text-rose-400 mx-auto" />
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">AMFI Data Unavailable</h3>
              <p className="text-xs text-rose-600/90 dark:text-rose-200/80 max-w-md mx-auto">{error}</p>
              <button
                onClick={() => loadFunds(activeCategory, debouncedSearchQuery, selectedPlan, page, customDaysList, startDate, endDate, calculationDate, activeDebtSubCategory, activeHybridSubCategory, sortField, sortOrder)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-lg transition-all"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry Fetching AMFI Data
              </button>
            </div>
          )
        )}

        {/* MODE 1: SIP CALCULATOR */}
        {appMode === 'sip' && (
          <SipCalculator
            allFunds={funds}
            customFundIds={selectedFundIds}
            meta={meta}
            selectedPlan={selectedPlan}
            onSelectPlan={(plan) => setSelectedPlan(plan)}
            initialCalculationDate={calculationDate}
            activeSipTab={sipActiveTab}
            onSelectSipTab={(tab) => setSipActiveTab(tab)}
          />
        )}

        {/* MODE 2: FUND ANALYSIS (Yearly Performance / Day Calculation) */}
        {appMode === 'analysis' && (
          <>
            {/* Summary Dashboard Cards (Only in Yearly mode) */}
            {mode === 'yearly' && (
              <SummaryCards meta={meta} totalFundsCount={totalFunds || 10195} />
            )}

            {/* Day Calculation Calendar Range Bar (Visible at top when mode === 'days') */}
            {mode === 'days' && (
              <DayDatePicker
                customDaysList={customDaysList}
                startDate={startDate}
                endDate={endDate}
                calculationDate={calculationDate}
                onSelectCalculationDate={handleSelectCalculationDate}
                onApplyCustomDays={handleApplyCustomDays}
                meta={meta}
              />
            )}

            {/* Tab 1: All Schemes View */}
            {activeTab === 'all' && (
              <div className="space-y-4">
                {/* Category Navigation Tabs & Debt/Hybrid Subcategory Selector */}
                <CategoryFilter
                  activeCategory={activeCategory}
                  onSelectCategory={(cat) => {
                    setActiveCategory(cat);
                    if (cat !== 'Debt / Liquid' && !cat.toLowerCase().includes('debt')) {
                      setActiveDebtSubCategory('all');
                    }
                    if (cat !== 'Hybrid' && !cat.toLowerCase().includes('hybrid')) {
                      setActiveHybridSubCategory('all');
                    }
                    setPage(1);
                  }}
                  categoriesList={categoriesList}
                  categoryCounts={categoryCountsMap}
                  totalSchemesCount={totalFunds}
                  activeDebtSubCategory={activeDebtSubCategory}
                  onSelectDebtSubCategory={(subCat) => {
                    setActiveDebtSubCategory(subCat);
                    setPage(1);
                  }}
                  debtSubCategories={debtSubCategories}
                  activeHybridSubCategory={activeHybridSubCategory}
                  onSelectHybridSubCategory={(subCat) => {
                    setActiveHybridSubCategory(subCat);
                    setPage(1);
                  }}
                  hybridSubCategories={hybridSubCategories}
                />

                {/* Main Master Fund Performance Table */}
                <FundTable
                  funds={funds}
                  totalFunds={totalFunds}
                  page={page}
                  totalPages={totalPages}
                  onPageChange={(p) => setPage(p)}
                  sortField={sortField}
                  sortOrder={sortOrder}
                  onSortChange={(nextField, nextOrder) => {
                    setSortField(nextField);
                    setSortOrder(nextOrder);
                    setPage(1);
                  }}
                  isLoading={isLoading}
                  mode={mode}
                  customDays={customDays}
                  customDaysList={customDaysList}
                  startDate={startDate}
                  endDate={endDate}
                  calculationDate={calculationDate}
                  selectedPlan={selectedPlan}
                  selectedFundIds={selectedFundIds}
                  onToggleSelectFund={handleToggleSelectFund}
                  onToggleSelectAllPage={handleToggleSelectAllPage}
                  suggestionFundIds={suggestionFundIds}
                  onToggleSuggestionFund={handleToggleSuggestionFund}
                  onToggleSelectAllSuggestionPage={handleToggleSelectAllSuggestionPage}
                  onSelectFund={(fund) => setSelectedFundModal(fund)}
                  searchQuery={searchQuery}
                  setSearchQuery={(q) => {
                    setSearchQuery(q);
                    setPage(1);
                  }}
                  meta={meta}
                />
              </div>
            )}

            {/* Tab 2: Custom Fund List View */}
            {activeTab === 'custom' && (
              <CustomFundList
                type="custom"
                title="Custom Portfolio Selection"
                funds={customFunds}
                nseIndices={nseIndices}
                selectedNseIndexIds={selectedNseIndexIds}
                onToggleSelectNseIndex={handleToggleSelectNseIndex}
                onRemoveNseIndex={handleRemoveNseIndex}
                isLoading={isCustomLoading}
                error={customFundsError}
                onRetry={() => loadCustomFunds(selectedFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate)}
                mode={mode}
                customDays={customDays}
                customDaysList={customDaysList}
                startDate={startDate}
                endDate={endDate}
                calculationDate={calculationDate}
                selectedPlan={selectedPlan}
                onRemoveFund={handleRemoveFund}
                onClearAll={handleClearAll}
                meta={meta}
                onSelectFund={(fund) => setSelectedFundModal(fund)}
              />
            )}

            {/* Tab 3: Suggestion Sheet View */}
            {activeTab === 'suggestion' && (
              <CustomFundList
                type="suggestion"
                title="Suggestion Sheet"
                funds={suggestionFunds}
                nseIndices={nseIndices}
                selectedNseIndexIds={selectedNseIndexIds}
                onToggleSelectNseIndex={handleToggleSelectNseIndex}
                onRemoveNseIndex={handleRemoveNseIndex}
                isLoading={isSuggestionLoading}
                error={suggestionFundsError}
                onRetry={() => loadSuggestionFunds(suggestionFundIds, selectedPlan, customDaysList, startDate, endDate, calculationDate)}
                mode={mode}
                customDays={customDays}
                customDaysList={customDaysList}
                startDate={startDate}
                endDate={endDate}
                calculationDate={calculationDate}
                selectedPlan={selectedPlan}
                onRemoveFund={handleRemoveSuggestionFund}
                onClearAll={handleClearSuggestionAll}
                meta={meta}
                onSelectFund={(fund) => setSelectedFundModal(fund)}
              />
            )}

            {/* SEPARATE NSE BENCHMARK INDICES SECTION (Bottom of Main Dashboard) */}
            <NseIndicesTable
              indices={nseIndices}
              isLoading={isLoadingNse}
              selectedDate={calculationDate}
              onSelectDate={handleSelectCalculationDate}
              mode={mode}
              customDaysList={customDaysList}
              source={nseMeta?.source || 'NSE India / NSE Indices'}
              lastUpdated={nseMeta?.lastUpdated}
              isCached={nseMeta?.isCached}
              selectedNseIndexIds={selectedNseIndexIds}
              onToggleSelectIndex={handleToggleSelectNseIndex}
              onToggleSelectAll={handleToggleSelectAllNse}
              onExportNseExcel={handleExportNseExcel}
              onRefreshNse={handleRefreshNse}
            />
          </>
        )}

      </main>

      {/* Fund Details Modal */}
      {selectedFundModal && (
        <FundDetailModal
          fund={selectedFundModal}
          onClose={() => setSelectedFundModal(null)}
        />
      )}

      {/* Regulatory & Disclaimer Footer */}
      <DisclaimerFooter reportDate={meta?.reportDate} />

    </div>
  );
}

export default App;
