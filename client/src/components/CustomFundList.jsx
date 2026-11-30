import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  FileSpreadsheet, 
  Trash2, 
  AlertTriangle, 
  X, 
  CheckSquare, 
  Sparkles, 
  Building2, 
  TrendingUp, 
  Download, 
  Layers,
  ChevronDown
} from 'lucide-react';
import { 
  exportCustomListToExcel, 
  exportNseListToExcel, 
  exportEverythingToExcel 
} from '../services/excelExport';

const CATEGORY_ORDER = {
  'Large Cap': 1,
  'Mid Cap': 2,
  'Large & Mid Cap': 3,
  'Small Cap': 4,
  'Multi Cap': 5,
  'Value': 6,
  'Flexi Cap': 7,
  'Sectoral / Thematic': 8,
  'ELSS': 9,
  'Contra': 10,
  'Dividend Yield': 11,
  'Focused': 12,
  'Index Funds': 13,
  'Hybrid': 14,
  'Debt / Liquid': 15,
  'Other': 16
};

export const CustomFundList = ({
  funds = [],
  nseIndices = [],
  selectedNseIndexIds = new Set(),
  onToggleSelectNseIndex,
  onRemoveNseIndex,
  isLoading = false,
  error = null,
  onRetry = null,
  mode = 'yearly',
  customDays = 33,
  customDaysList = [33, 50, 67],
  selectedPlan = 'regular',
  calculationDate = null,
  onRemoveFund,
  onClearAll,
  meta,
  onSelectFund,
  type = 'custom',
  title = null
}) => {
  const isSuggestion = type === 'suggestion';
  const displayTitle = title || (isSuggestion ? 'Suggestion Sheet Portfolio' : 'Custom Portfolio Selection');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Filter selected NSE indices
  const selectedNseIndicesList = useMemo(() => {
    if (!nseIndices) return [];
    return nseIndices.filter(idx => selectedNseIndexIds.has(idx.id));
  }, [nseIndices, selectedNseIndexIds]);

  // Storage keys for persistent deselection
  const deselectedStorageKey = `fundpulse_deselected_${type}`;
  const deselectedNseStorageKey = `fundpulse_deselected_nse_${type}`;

  // Persistent Set of explicitly deselected fund IDs for export
  const [deselectedFundIds, setDeselectedFundIds] = useState(() => {
    try {
      const saved = localStorage.getItem(`fundpulse_deselected_${type}`);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) return new Set(arr);
      }
    } catch (e) {}
    return new Set();
  });

  // Persistent Set of explicitly deselected NSE index IDs for export
  const [deselectedNseIds, setDeselectedNseIds] = useState(() => {
    try {
      const saved = localStorage.getItem(`fundpulse_deselected_nse_${type}`);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) return new Set(arr);
      }
    } catch (e) {}
    return new Set();
  });

  // Keep localStorage synchronized whenever deselectedFundIds changes
  useEffect(() => {
    try {
      localStorage.setItem(deselectedStorageKey, JSON.stringify(Array.from(deselectedFundIds)));
    } catch (e) {}
  }, [deselectedFundIds, deselectedStorageKey]);

  // Keep localStorage synchronized whenever deselectedNseIds changes
  useEffect(() => {
    try {
      localStorage.setItem(deselectedNseStorageKey, JSON.stringify(Array.from(deselectedNseIds)));
    } catch (e) {}
  }, [deselectedNseIds, deselectedNseStorageKey]);

  // Checked state for AMFI funds: any fund in list that is NOT explicitly deselected
  const checkedForExportIds = useMemo(() => {
    const set = new Set();
    funds.forEach(f => {
      if (!deselectedFundIds.has(f.id)) {
        set.add(f.id);
      }
    });
    return set;
  }, [funds, deselectedFundIds]);

  // Checked state for NSE indices: any index in list that is NOT explicitly deselected
  const checkedNseExportIds = useMemo(() => {
    const set = new Set();
    selectedNseIndicesList.forEach(i => {
      if (!deselectedNseIds.has(i.id)) {
        set.add(i.id);
      }
    });
    return set;
  }, [selectedNseIndicesList, deselectedNseIds]);

  const handleToggleExportFund = (id) => {
    setDeselectedFundIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id); // Was deselected -> re-select
      } else {
        next.add(id); // Was selected -> deselect
      }
      return next;
    });
  };

  const handleToggleNseExport = (id) => {
    setDeselectedNseIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id); // Was deselected -> re-select
      } else {
        next.add(id); // Was selected -> deselect
      }
      return next;
    });
  };

  const handleToggleCategoryExport = (catFunds) => {
    const allCatChecked = catFunds.every(f => !deselectedFundIds.has(f.id));
    setDeselectedFundIds(prev => {
      const next = new Set(prev);
      if (allCatChecked) {
        catFunds.forEach(f => next.add(f.id));
      } else {
        catFunds.forEach(f => next.delete(f.id));
      }
      return next;
    });
  };

  const handleToggleAllAmfiExport = () => {
    const allChecked = funds.length > 0 && funds.every(f => !deselectedFundIds.has(f.id));
    setDeselectedFundIds(prev => {
      const next = new Set(prev);
      if (allChecked) {
        funds.forEach(f => next.add(f.id));
      } else {
        funds.forEach(f => next.delete(f.id));
      }
      return next;
    });
  };

  const handleToggleAllNseExport = () => {
    const allChecked = selectedNseIndicesList.length > 0 && selectedNseIndicesList.every(i => !deselectedNseIds.has(i.id));
    setDeselectedNseIds(prev => {
      const next = new Set(prev);
      if (allChecked) {
        selectedNseIndicesList.forEach(i => next.add(i.id));
      } else {
        selectedNseIndicesList.forEach(i => next.delete(i.id));
      }
      return next;
    });
  };

  const handleRemoveFundAction = (id) => {
    setDeselectedFundIds(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (onRemoveFund) onRemoveFund(id);
  };

  const handleRemoveNseAction = (id) => {
    setDeselectedNseIds(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (onRemoveNseIndex) onRemoveNseIndex(id);
  };

  const handleClearAllAction = () => {
    setDeselectedFundIds(new Set());
    setDeselectedNseIds(new Set());
    try {
      localStorage.removeItem(deselectedStorageKey);
      localStorage.removeItem(deselectedNseStorageKey);
    } catch (e) {}
    if (onClearAll) onClearAll();
    setShowClearConfirm(false);
  };

  const formatPct = (val) => {
    if (val === null || val === undefined || isNaN(val)) return <span className="text-slate-500 font-sans">N/A</span>;
    const num = Number(val);
    const formatted = num.toFixed(2);
    const isPositive = num > 0;
    return (
      <span className={num === 0 ? 'text-slate-300' : isPositive ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
        {isPositive ? `+${formatted}%` : `${formatted}%`}
      </span>
    );
  };

  const formatNav = (val) => {
    if (val === null || val === undefined || isNaN(val)) return 'N/A';
    return `₹${Number(val).toFixed(2)}`;
  };

  const formatValue = (val) => {
    if (val === null || val === undefined || isNaN(val)) return 'N/A';
    return `₹${Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const determineOption = (fund) => {
    if (fund.schemeOption) return fund.schemeOption;
    const name = fund.displayName || '';
    const lower = name.toLowerCase().trim();
    if (/\bbonus\b/i.test(lower)) return 'bonus';
    if (/\b(idcw|dividend|div)\b/i.test(lower)) return 'idcw';
    if (/(\s*-\s*growth\b|\s*-\s*gr\b|\bgrowth\s*option\b|\bgrowth\s*plan\b|\(growth\)|\(gr\)|\bregular\s+growth\b|\bdirect\s+growth\b|\s*-\s*growth\s*$|\bgrowth\s*$)/i.test(lower)) {
      return 'growth';
    }
    return 'other';
  };

  const growthFunds = useMemo(() => {
    if (!funds) return [];
    return funds.filter(f => determineOption(f) === 'growth');
  }, [funds]);

  // Group mutual funds by category
  const groupedFunds = useMemo(() => {
    const groups = {};
    growthFunds.forEach(fund => {
      const cat = fund.category || 'Other';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(fund);
    });

    return Object.entries(groups).sort(([catA], [catB]) => {
      const orderA = CATEGORY_ORDER[catA] || 99;
      const orderB = CATEGORY_ORDER[catB] || 99;
      return orderA - orderB;
    });
  }, [growthFunds]);

  // Export handlers
  const handleExportCustomList = async () => {
    const exportableAmfi = growthFunds.filter(f => checkedForExportIds.has(f.id));
    const exportableNse = selectedNseIndicesList.filter(i => checkedNseExportIds.has(i.id));
    await exportCustomListToExcel({
      funds: exportableAmfi,
      nseIndices: exportableNse,
      plan: selectedPlan,
      mode,
      customDays,
      customDaysList,
      reportDate: meta?.reportDate,
      calculationDate
    });
    setExportMenuOpen(false);
  };

  const handleExportNseOnly = async () => {
    const exportableNse = selectedNseIndicesList.filter(i => checkedNseExportIds.has(i.id));
    await exportNseListToExcel(exportableNse, calculationDate, mode, customDaysList);
    setExportMenuOpen(false);
  };

  const handleExportEverything = async () => {
    const exportableAmfi = growthFunds.filter(f => checkedForExportIds.has(f.id));
    const exportableNse = selectedNseIndicesList.filter(i => checkedNseExportIds.has(i.id));
    await exportEverythingToExcel({
      funds: exportableAmfi,
      nseIndices: exportableNse,
      plan: selectedPlan,
      mode,
      customDays,
      customDaysList,
      reportDate: meta?.reportDate,
      calculationDate
    });
    setExportMenuOpen(false);
  };

  const checkedAmfiCount = growthFunds.filter(f => checkedForExportIds.has(f.id)).length;
  const checkedNseCount = selectedNseIndicesList.filter(i => checkedNseExportIds.has(i.id)).length;
  const isBoth = selectedPlan === 'both';
  const totalCustomItems = growthFunds.length + selectedNseIndicesList.length;

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Top Controls & Comprehensive Portfolio Counters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-white dark:bg-[#0B1936] border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2 font-serif sm:font-sans">
            {isSuggestion ? (
              <Sparkles className="w-5 h-5 text-[#CD9B30]" />
            ) : (
              <CheckSquare className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            )}
            <span>{displayTitle}</span>
            <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold font-mono ${
              isSuggestion 
                ? 'bg-[#CD9B30]/10 text-[#CD9B30] dark:text-amber-400 border border-[#CD9B30]/30' 
                : 'bg-[#061C41]/10 text-[#061C41] dark:bg-brand-500/10 dark:text-brand-400 border border-[#061C41]/20 dark:border-brand-500/30'
            }`}>
              {growthFunds.length} Mutual Funds{selectedNseIndicesList.length > 0 ? ` + ${selectedNseIndicesList.length} NSE Indices` : ''}
            </span>
          </h2>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
            <span>AMFI: <strong className="text-slate-900 dark:text-white">{checkedAmfiCount}/{growthFunds.length}</strong> checked for export</span>
            <span>•</span>
            <span>NSE: <strong className="text-emerald-700 dark:text-emerald-400">{checkedNseCount}/{selectedNseIndicesList.length}</strong> checked for export</span>
            <span>•</span>
            <span className="text-slate-400 dark:text-slate-500">Unchecked items remain visible in list</span>
          </div>
        </div>

        {/* Action Buttons & Multi-Option Excel Exporter */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Multi-Option Excel Dropdown */}
          <div className="relative">
            <button
              onClick={() => setExportMenuOpen(!exportMenuOpen)}
              disabled={checkedAmfiCount === 0 && checkedNseCount === 0}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#891228] hover:bg-[#700E20] dark:bg-[#A82038] dark:hover:bg-[#891228] disabled:opacity-50 text-white font-semibold text-xs transition-all shadow-sm"
              title="Download Excel in exact Suggestion Sheet format"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Import / Export Excel ({checkedAmfiCount + checkedNseCount})</span>
              <ChevronDown className="w-3.5 h-3.5 ml-0.5" />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-30 overflow-hidden py-1.5 animate-scale-up font-sans">
                <button
                  onClick={handleExportCustomList}
                  className="w-full text-left px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white flex items-start gap-2.5 transition-colors"
                >
                  <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-semibold text-emerald-700 dark:text-emerald-300">Download Suggestion Sheet (Import Excel)</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Exact "Our Suggestion Sheet" format with Times New Roman & dynamic categories</div>
                  </div>
                </button>

                <button
                  onClick={handleExportNseOnly}
                  disabled={checkedNseCount === 0}
                  className="w-full text-left px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 flex items-start gap-2.5 transition-colors border-t border-slate-100 dark:border-slate-800"
                >
                  <TrendingUp className="w-4 h-4 text-[#061C41] dark:text-brand-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-semibold">Download NSE Indices</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Only selected NSE Benchmark Indices</div>
                  </div>
                </button>

                <button
                  onClick={handleExportEverything}
                  className="w-full text-left px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white flex items-start gap-2.5 transition-colors border-t border-slate-100 dark:border-slate-800"
                >
                  <Layers className="w-4 h-4 text-[#CD9B30] dark:text-purple-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-semibold">Download Everything</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Suggestion Sheet + NSE Indices + Combined Summary</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Clear All Button */}
          {totalCustomItems > 0 && (
            <button
              onClick={() => setShowClearConfirm(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 border border-slate-200 dark:border-slate-700/80 text-xs font-semibold transition-all shadow-sm"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      {/* SECTION 1: CUSTOM MUTUAL FUNDS */}
      <div className="space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#CD9B30]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Custom Mutual Funds
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">({growthFunds.length} schemes)</span>
          </div>

          {growthFunds.length > 0 && (
            <button
              onClick={handleToggleAllAmfiExport}
              className="text-[11px] font-semibold text-[#061C41] dark:text-brand-300 hover:underline transition-colors"
            >
              {growthFunds.every(f => checkedForExportIds.has(f.id)) ? 'Deselect All AMFI for Export' : 'Select All AMFI for Export'}
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="py-24 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 flex flex-col items-center justify-center gap-3 text-center shadow-sm">
            <div className="snazzy-spinner mx-auto"></div>
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300 tracking-wide">Fetching fund data...</p>
          </div>
        ) : error ? (
          <div className="py-12 px-6 rounded-2xl bg-white dark:bg-slate-900/60 border border-amber-200 dark:border-amber-800/50 flex flex-col items-center justify-center gap-3 text-center shadow-sm">
            <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-lg">!</div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{error}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">AMFI or server data connection timed out. Click below to retry.</p>
            {onRetry && (
              <button
                onClick={onRetry}
                className="mt-2 px-4 py-2 rounded-xl bg-snazzy-navy dark:bg-snazzy-gold text-white dark:text-snazzy-navy text-xs font-bold shadow hover:opacity-90 transition-all cursor-pointer"
              >
                Retry Loading
              </button>
            )}
          </div>
        ) : growthFunds.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 text-center text-slate-500 dark:text-slate-400 text-xs shadow-sm">
            {isSuggestion 
              ? 'No mutual funds in Suggestion Sheet yet. Check the orange boxes beside schemes in the main table to add them.'
              : 'No mutual funds added to Custom List yet. Check the blue boxes beside schemes in the main table to add them.'}
          </div>
        ) : (
          <div className="space-y-6">
            {groupedFunds.map(([category, catFunds]) => {
              const allCatChecked = catFunds.every(f => checkedForExportIds.has(f.id));
              return (
                <div key={category} className="bg-white dark:bg-[#0B1936] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                  {/* Category Header */}
                  <div className="bg-slate-50 dark:bg-slate-900/90 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={allCatChecked}
                        onChange={() => handleToggleCategoryExport(catFunds)}
                        title="Toggle export for this category"
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#061C41] focus:ring-[#061C41] cursor-pointer accent-[#061C41]"
                      />
                      <span className="font-bold text-slate-900 dark:text-white text-xs">{category}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-400 font-mono">
                        {catFunds.length}
                      </span>
                    </div>

                    <button
                      onClick={() => handleToggleCategoryExport(catFunds)}
                      className="text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                    >
                      {allCatChecked ? 'Uncheck Category' : 'Check Category'}
                    </button>
                  </div>

                  {/* Fund Rows */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50/70 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800/80 text-[11px]">
                        <tr>
                          <th className="p-3 w-10 text-center">Export</th>
                          <th className="p-3 min-w-[200px]">Scheme Name</th>
                          {isBoth ? (
                            <>
                              <th className="p-3">NAV Reg</th>
                              <th className="p-3">NAV Dir</th>
                            </>
                          ) : (
                            <th className="p-3">NAV</th>
                          )}
                          {mode === 'yearly' ? (
                            isBoth ? (
                              <>
                                <th className="p-3 text-center">1Y Reg</th>
                                <th className="p-3 text-center">1Y Dir</th>
                                <th className="p-3 text-center">2Y Reg</th>
                                <th className="p-3 text-center">2Y Dir</th>
                                <th className="p-3 text-center">3Y Reg</th>
                                <th className="p-3 text-center">3Y Dir</th>
                                <th className="p-3 text-center">5Y Reg</th>
                                <th className="p-3 text-center">5Y Dir</th>
                                <th className="p-3 text-center">10Y Reg</th>
                                <th className="p-3 text-center">10Y Dir</th>
                                <th className="p-3 text-center">SI Reg</th>
                                <th className="p-3 text-center">SI Dir</th>
                              </>
                            ) : (
                              <>
                                <th className="p-3 text-center">1Y</th>
                                <th className="p-3 text-center">2Y</th>
                                <th className="p-3 text-center">3Y</th>
                                <th className="p-3 text-center">5Y</th>
                                <th className="p-3 text-center">10Y</th>
                                <th className="p-3 text-center">SI</th>
                              </>
                            )
                          ) : (
                            customDaysList.map(d => isBoth ? (
                              <React.Fragment key={d}>
                                <th className="p-3 text-center">{d}D Reg</th>
                                <th className="p-3 text-center">{d}D Dir</th>
                              </React.Fragment>
                            ) : (
                              <th key={d} className="p-3 text-center">{d}D</th>
                            ))
                          )}
                          <th className="p-3">AUM (Cr)</th>
                          <th className="p-3 text-right pr-4">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/60 font-mono">
                        {catFunds.map((fund) => {
                          const isChecked = checkedForExportIds.has(fund.id);
                          return (
                            <tr
                              key={fund.id}
                              onClick={() => {
                                const sel = window.getSelection();
                                if (sel && sel.toString().trim().length > 0) return;
                                if (onSelectFund) onSelectFund(fund);
                              }}
                              className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors ${
                                !isChecked ? 'opacity-60 bg-slate-100/50 dark:bg-slate-950/40' : ''
                              }`}
                            >
                              <td className="p-3 text-center" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleExportFund(fund.id)}
                                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#061C41] focus:ring-[#061C41] cursor-pointer accent-[#061C41]"
                                />
                              </td>
                              <td 
                                className="p-3 font-sans select-text cursor-text"
                                onClick={(e) => {
                                  const sel = window.getSelection();
                                  if (sel && sel.toString().trim().length > 0) {
                                    e.stopPropagation();
                                  }
                                }}
                              >
                                <div className="font-bold text-slate-900 dark:text-white text-xs select-text">{fund.displayName}</div>
                                <div className="flex items-center gap-2 mt-0.5 select-text">
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400">{fund.amcName}</span>
                                  {fund.subCategoryName && (
                                    <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50">
                                      {fund.subCategoryName}
                                    </span>
                                  )}
                                </div>
                              </td>
                              {isBoth ? (
                                <>
                                  <td className="p-3 text-slate-800 dark:text-slate-200">
                                    <div>{formatNav(fund.regNav ?? fund.currentNav)}</div>
                                    {fund.navDate && (
                                      <div className="text-[9px] text-slate-400 dark:text-slate-500 font-mono font-normal">
                                        as of {fund.navDate}
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-3 text-emerald-700 dark:text-emerald-300 font-semibold">
                                    <div>{formatNav(fund.dirNav ?? fund.currentNav)}</div>
                                    {fund.navDate && (
                                      <div className="text-[9px] text-slate-400 dark:text-slate-500 font-mono font-normal">
                                        as of {fund.navDate}
                                      </div>
                                    )}
                                  </td>
                                </>
                              ) : (
                                <td className="p-3 text-slate-800 dark:text-slate-200">
                                  <div>{formatNav(fund.currentNav)}</div>
                                  {fund.navDate && (
                                    <div className="text-[9px] text-slate-400 dark:text-slate-500 font-mono font-normal">
                                      as of {fund.navDate}
                                    </div>
                                  )}
                                </td>
                              )}
                              {mode === 'yearly' ? (
                                isBoth ? (
                                  <>
                                    <td className="p-3 text-center">{formatPct(fund.regReturn1Yr ?? fund.return1Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.dirReturn1Yr ?? fund.return1Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.regReturn2Yr ?? fund.return2Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.dirReturn2Yr ?? fund.return2Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.regReturn3Yr ?? fund.return3Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.dirReturn3Yr ?? fund.return3Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.regReturn5Yr ?? fund.return5Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.dirReturn5Yr ?? fund.return5Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.regReturn10Yr ?? fund.return10Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.dirReturn10Yr ?? fund.return10Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.regReturnSI ?? fund.returnSI)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.dirReturnSI ?? fund.returnSI)}</td>
                                  </>
                                ) : (
                                  <>
                                    <td className="p-3 text-center">{formatPct(fund.return1Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.return2Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.return3Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.return5Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.return10Yr)}</td>
                                    <td className="p-3 text-center">{formatPct(fund.returnSI)}</td>
                                  </>
                                )
                              ) : (
                                customDaysList.map((d) => {
                                  if (isBoth) {
                                    const regVal = fund.regDayReturns ? fund.regDayReturns[d] : fund[`reg_return_${d}d`];
                                    const dirVal = fund.dirDayReturns ? fund.dirDayReturns[d] : fund[`dir_return_${d}d`];
                                    return (
                                      <React.Fragment key={d}>
                                        <td className="p-3 text-center">{formatPct(regVal)}</td>
                                        <td className="p-3 text-center">{formatPct(dirVal)}</td>
                                      </React.Fragment>
                                    );
                                  }
                                  const val = fund.dayReturns ? fund.dayReturns[d] : fund[`return_${d}d`];
                                  return <td key={d} className="p-3 text-center">{formatPct(val)}</td>;
                                })
                              )}
                              <td className="p-3 text-slate-800 dark:text-slate-200">{fund.dailyAUMFormatted || 'N/A'}</td>
                              <td className="p-3 text-right pr-4" onClick={(e) => e.stopPropagation()}>
                                <button
                                  onClick={() => handleRemoveFundAction(fund.id)}
                                  className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-300 hover:text-white transition-all shadow-sm"
                                  title="Remove scheme from Custom List"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: NSE INDICES (Dedicated separate container below mutual funds) */}
      <div className="space-y-4 pt-6 border-t-2 border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Custom NSE Indices
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">({selectedNseIndicesList.length} benchmark indices)</span>
          </div>

          {selectedNseIndicesList.length > 0 && (
            <button
              onClick={handleToggleAllNseExport}
              className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline transition-colors"
            >
              {selectedNseIndicesList.every(i => checkedNseExportIds.has(i.id)) ? 'Deselect All NSE for Export' : 'Select All NSE for Export'}
            </button>
          )}
        </div>

        {selectedNseIndicesList.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 text-center text-slate-500 dark:text-slate-400 text-xs shadow-sm">
            No NSE indices selected yet. Select checkboxes in the "NSE Indices" section at the bottom of the page to add them here.
          </div>
        ) : (
          <div className="bg-white dark:bg-[#0B1936] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800/80 text-[11px]">
                  <tr>
                    <th className="p-3 w-10 text-center">Export</th>
                    <th className="p-3 min-w-[200px]">Index Name</th>
                    <th className="p-3 text-right">Value (Close)</th>
                    {mode === 'days' ? (
                      customDaysList.map(d => (
                        <th key={d} className="p-3 text-right min-w-[80px]">{d}D</th>
                      ))
                    ) : (
                      <>
                        <th className="p-3 text-right">1Y</th>
                        <th className="p-3 text-right">2Y</th>
                        <th className="p-3 text-right">3Y</th>
                        <th className="p-3 text-right">5Y</th>
                        <th className="p-3 text-right">10Y</th>
                        <th className="p-3 text-right">SI</th>
                      </>
                    )}
                    <th className="p-3 text-center min-w-[130px]">Valuation Date</th>
                    <th className="p-3 text-right pr-4">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/60 font-mono">
                  {selectedNseIndicesList.map(idx => {
                    const isChecked = checkedNseExportIds.has(idx.id);
                    return (
                      <tr 
                        key={idx.id} 
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                          !isChecked ? 'opacity-60 bg-slate-100/50 dark:bg-slate-950/40' : ''
                        }`}
                      >
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleNseExport(idx.id)}
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#061C41] focus:ring-[#061C41] cursor-pointer accent-[#061C41]"
                          />
                        </td>
                        <td className="p-3 font-sans">
                          <div className="font-bold text-slate-900 dark:text-white text-xs">{idx.displayName}</div>
                          <div className="text-[10px] text-slate-500 dark:text-brand-300 mt-0.5">{idx.officialName}</div>
                        </td>
                        <td className="p-3 text-right font-bold text-slate-900 dark:text-white">
                          {formatValue(idx.currentValue)}
                        </td>
                        {mode === 'days' ? (
                          customDaysList.map(d => (
                            <td key={d} className="p-3 text-right">
                              {formatPct(idx.dayReturns?.[d] ?? idx[`return_${d}d`] ?? idx[`return${d}d`])}
                            </td>
                          ))
                        ) : (
                          <>
                            <td className="p-3 text-right">{formatPct(idx.return1Yr)}</td>
                            <td className="p-3 text-right">{formatPct(idx.return2Yr)}</td>
                            <td className="p-3 text-right">{formatPct(idx.return3Yr)}</td>
                            <td className="p-3 text-right">{formatPct(idx.return5Yr)}</td>
                            <td className="p-3 text-right">{formatPct(idx.return10Yr)}</td>
                            <td className="p-3 text-right">{formatPct(idx.returnSI)}</td>
                          </>
                        )}
                        <td className="p-3 text-center text-xs font-sans">
                          <div className="font-bold text-slate-900 dark:text-white font-mono text-[12px]">
                            {idx.selectedDate || 'Today'}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                            Trading: <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{idx.dataDate || 'N/A'}</span>
                          </div>
                        </td>
                        <td className="p-3 text-right pr-4">
                          <button
                            onClick={() => handleRemoveNseAction(idx.id)}
                            className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-300 hover:text-white transition-all shadow-sm"
                            title="Remove index from Custom List"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Clear All Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in font-sans">
          <div className="bg-white dark:bg-[#0B1936] max-w-sm w-full p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isSuggestion ? 'Clear Suggestion Sheet?' : 'Clear Custom Selection?'}
              </h3>
            </div>
            
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isSuggestion 
                ? 'Are you sure you want to clear your selected mutual funds and NSE indices from the suggestion sheet?' 
                : 'Are you sure you want to clear your selected mutual funds and NSE indices from the custom list?'}
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-all border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleClearAllAction}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-md transition-all"
              >
                Yes, Clear All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomFundList;
