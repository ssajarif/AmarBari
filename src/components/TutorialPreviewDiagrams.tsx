import React from 'react';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  KeyRound,
  LayoutGrid,
  Lock,
  Moon,
  PieChart,
  Plus,
  Printer,
  Receipt,
  Settings as SettingsIcon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import type { TutorialDiagramId } from '../data/tutorialContent';
import { formatNumber, formatTaka } from '../i18n/translations';
import type { Language } from '../types/ledger';

interface TutorialPreviewDiagramProps {
  diagramId: TutorialDiagramId;
  lang: Language;
  banglaNumerals: boolean;
}

const CalloutBadge: React.FC<{ n: number; bn: boolean }> = ({ n, bn }) => (
  <span
    aria-hidden="true"
    className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[var(--accent-primary)] text-[var(--accent-text)] text-xs font-bold tabular-nums shrink-0"
  >
    {formatNumber(n, bn)}
  </span>
);

export const TutorialPreviewDiagram: React.FC<TutorialPreviewDiagramProps> = ({
  diagramId,
  lang,
  banglaNumerals,
}) => {
  const bn = banglaNumerals;
  const isBn = lang === 'bn';

  const navTabs = [
    { key: 'units', label: isBn ? 'ইউনিট' : 'Units', Icon: LayoutGrid },
    { key: 'monthly', label: isBn ? 'মাসিক' : 'Monthly', Icon: CalendarDays },
    { key: 'dashboard', label: isBn ? 'হিসাব' : 'Dashboard', Icon: PieChart },
    { key: 'settings', label: isBn ? 'সেটিংস' : 'Settings', Icon: SettingsIcon },
  ] as const;

  const renderNavBar = (activeKey: string, numberedKey?: { key: string; n: number }) => (
    <div className="grid grid-cols-4 gap-1.5 p-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {navTabs.map(({ key, label, Icon }) => {
        const isActive = activeKey === key;
        const badgeN = numberedKey && numberedKey.key === key ? numberedKey.n : null;
        return (
          <div
            key={key}
            className={`relative rounded-lg px-1.5 py-2 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-bold text-center ${
              isActive
                ? 'bg-[var(--accent-primary)] text-[var(--accent-text)]'
                : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
            }`}
          >
            {badgeN !== null && (
              <span className="absolute -top-2 -right-1">
                <CalloutBadge n={badgeN} bn={bn} />
              </span>
            )}
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate max-w-full">{label}</span>
          </div>
        );
      })}
    </div>
  );

  const shellClass =
    'rounded-xl border border-[var(--border-subtle)] hc-border bg-[var(--bg-canvas)] p-3 sm:p-4 space-y-3 text-[var(--text-primary)] select-none';

  switch (diagramId) {
    case 'quick_dashboard_nav':
    case 'detail_navigation':
      return (
        <div className={shellClass} aria-hidden="true">
          {/* Header simulation */}
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalloutBadge n={1} bn={bn} />
              <Building2 className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <span className="text-xs sm:text-sm font-bold truncate">
                {isBn ? 'শান্তি নিবাস' : 'Shanti Nibash'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <CalloutBadge n={3} bn={bn} />
              <span className="tabular-nums">
                {isBn ? 'মাস বদলান' : 'Month ◀ ▶'}
              </span>
            </div>
          </div>

          {/* Dashboard KPI preview */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>{isBn ? 'আদায়ের অগ্রগতি' : 'Collection Progress'}</span>
              <span className="text-[var(--accent-primary)] tabular-nums">
                {formatNumber(75, bn)}%
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div className="h-full w-3/4 bg-[var(--accent-primary)]" />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] sm:text-xs">
              <div className="rounded-lg bg-[var(--bg-subtle)] p-2">
                <span className="block text-[var(--text-secondary)]">
                  {isBn ? 'মোট প্রাপ্য' : 'Total Due'}
                </span>
                <span className="font-bold tabular-nums">
                  {formatTaka(60000, bn)}
                </span>
              </div>
              <div className="rounded-lg bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] p-2">
                <span className="block">{isBn ? 'জমা' : 'Paid'}</span>
                <span className="font-bold tabular-nums">
                  {formatTaka(45000, bn)}
                </span>
              </div>
              <div className="rounded-lg bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-2">
                <span className="block">{isBn ? 'বাকি' : 'Pending'}</span>
                <span className="font-bold tabular-nums">
                  {formatTaka(15000, bn)}
                </span>
              </div>
            </div>
          </div>

          <div className="relative pt-1">
            <div className="flex items-center gap-1.5 mb-1.5 text-xs font-bold text-[var(--text-secondary)]">
              <CalloutBadge n={2} bn={bn} />
              <span>{isBn ? '৪টি মূল ট্যাব' : '4 Main Tabs'}</span>
            </div>
            {renderNavBar('dashboard')}
          </div>
        </div>
      );

    case 'quick_properties_units':
    case 'detail_properties_units':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <CalloutBadge n={1} bn={bn} />
              <span>{isBn ? 'কলাম:' : 'Columns:'}</span>
              <span className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] tabular-nums">
                {formatNumber(3, bn)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--accent-primary)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] text-xs font-bold">
              <CalloutBadge n={2} bn={bn} />
              <span>{isBn ? 'ইউনিট ব্যবস্থাপনা' : 'Manage Units'}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] p-2.5 space-y-1">
              <div className="flex items-center justify-between font-bold text-xs">
                <span>A2</span>
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>
              <p className="text-[11px] font-semibold">
                {isBn ? 'পরিশোধিত' : 'Paid'}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-2.5 space-y-1">
              <div className="flex items-center justify-between font-bold text-xs">
                <span>B2</span>
                <span className="tabular-nums text-[10px]">
                  {formatTaka(5000, bn)}
                </span>
              </div>
              <p className="text-[11px] font-semibold">
                {isBn ? 'বাকি' : 'Unpaid'}
              </p>
            </div>
            <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1">
              <div className="flex items-center justify-between font-bold text-xs">
                <span>C2</span>
                <UserPlus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isBn ? 'খালি · + যোগ' : 'Vacant · + Add'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-bold">
            <span className="flex items-center gap-1.5">
              <CalloutBadge n={3} bn={bn} />
              <Plus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>{isBn ? 'নতুন ইউনিট / লুকানো ইউনিট' : 'Add Unit / Hide'}</span>
            </span>
            <span className="text-[var(--text-secondary)]">
              {isBn ? 'সেটিংস → বাড়িসমূহ' : 'Settings → Buildings'}
            </span>
          </div>
        </div>
      );

    case 'quick_tenants_leases':
    case 'detail_tenants':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalloutBadge n={1} bn={bn} />
                <div className="w-8 h-8 rounded-lg bg-[var(--bg-subtle)] flex items-center justify-center">
                  <Users className="w-4 h-4 text-[var(--accent-primary)]" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold">
                    {isBn ? 'A2 — করিম উদ্দিন' : 'A2 — Karim Uddin'}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {isBn ? 'ধাপ ১–৩: পরিচয় · চুক্তি · বিল' : 'Steps 1–3: Info · Lease · Terms'}
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-[var(--accent-primary)]">
                {isBn ? 'পরিবর্তন' : 'Edit'}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
              <span className="flex items-center gap-1.5 tabular-nums">
                <CalloutBadge n={2} bn={bn} />
                <span>NID: •••• ••{formatNumber(4821, bn)}</span>
              </span>
              <span className="font-semibold text-[var(--accent-primary)]">
                {isBn ? 'কল · হোয়াটসঅ্যাপ · এসএমএস' : 'Call · WhatsApp · SMS'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs font-bold">
              <span className="flex items-center gap-1.5">
                <CalloutBadge n={3} bn={bn} />
                <History className="w-3.5 h-3.5" />
                <span>{isBn ? 'পুরনো ভাড়াটিয়া' : 'Past Tenants'}</span>
              </span>
              <span className="text-[var(--status-unpaid-text)]">
                {isBn ? 'ভাড়া শেষ করুন' : 'Close Lease'}
              </span>
            </div>
          </div>
        </div>
      );

    case 'detail_leases':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold">
                <CalloutBadge n={1} bn={bn} />
                <span>{isBn ? 'জামানত ও প্রারম্ভিক জের' : 'Deposit & Opening Balance'}</span>
              </span>
              <span className="font-bold tabular-nums text-[var(--accent-primary)]">
                {formatTaka(30000, bn)}
              </span>
            </div>
            <div className="rounded-lg bg-[var(--bg-subtle)] p-2.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold">
                <CalloutBadge n={2} bn={bn} />
                <span>{isBn ? 'কার্যকর মাস থেকে ভাড়া/বিল পরিবর্তন' : 'Change Rent / Bills from Month'}</span>
              </span>
              <span className="font-bold tabular-nums">
                {formatTaka(15880, bn)}
              </span>
            </div>
            <div className="rounded-lg border border-[var(--status-unpaid-border)] bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-2.5 flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5">
                <CalloutBadge n={3} bn={bn} />
                <span>{isBn ? 'ভাড়া শেষ ও জামানত ফেরতের নোট' : 'Close Lease & Deposit Settlement'}</span>
              </span>
            </div>
          </div>
        </div>
      );

    case 'quick_rent_dues':
    case 'detail_rent_receipts':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold">
                <CalloutBadge n={1} bn={bn} />
                <span>{isBn ? '+ নতুন জমা যোগ করুন' : '+ Add Payment'}</span>
              </div>
              <span className="text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-[var(--status-paid-bg)] text-[var(--status-paid-text)]">
                {formatTaka(15000, bn)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px] sm:text-xs pt-1 border-t border-[var(--border-subtle)]">
              <div>
                <span className="block text-[var(--text-secondary)]">
                  {isBn ? 'মোট প্রাপ্য' : 'Total Due'}
                </span>
                <span className="font-bold tabular-nums">{formatTaka(15000, bn)}</span>
              </div>
              <div>
                <span className="block text-[var(--text-secondary)]">
                  {isBn ? 'জমা' : 'Paid'}
                </span>
                <span className="font-bold text-[var(--status-paid-text)] tabular-nums">
                  {formatTaka(10000, bn)}
                </span>
              </div>
              <div>
                <span className="block text-[var(--text-secondary)]">
                  {isBn ? 'বাকি' : 'Remaining'}
                </span>
                <span className="font-bold text-[var(--status-unpaid-text)] tabular-nums">
                  {formatTaka(5000, bn)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs font-bold">
              <span className="flex items-center gap-1.5">
                <CalloutBadge n={2} bn={bn} />
                <span>{isBn ? 'পরিবর্তন · মুছুন (Undo)' : 'Edit · Delete (Undo)'}</span>
              </span>
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-text)]">
                <CalloutBadge n={3} bn={bn} />
                <Receipt className="w-3.5 h-3.5" />
                <span>{isBn ? 'রসিদ (PNG/PDF)' : 'Receipt (PNG/PDF)'}</span>
              </span>
            </div>
          </div>
        </div>
      );

    case 'detail_advance_dues':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-bold">
              <CalloutBadge n={1} bn={bn} />
              <span>{isBn ? 'মাসিক হিসাবের ধারাবাহিকতা' : 'Monthly Balance Roll-Over'}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid-text)] p-2">
                <span className="block font-semibold">{isBn ? 'আগের বকেয়া' : 'Carry-In Due'}</span>
                <span className="font-bold tabular-nums">+{formatTaka(2000, bn)}</span>
              </div>
              <div className="rounded-lg bg-[var(--bg-subtle)] p-2">
                <span className="block text-[var(--text-secondary)]">{isBn ? 'চলতি বিল' : 'Month Bill'}</span>
                <span className="font-bold tabular-nums">+{formatTaka(15000, bn)}</span>
              </div>
              <div className="rounded-lg bg-[var(--status-paid-bg)] text-[var(--status-paid-text)] p-2">
                <span className="block font-semibold">{isBn ? 'জমা' : 'Paid'}</span>
                <span className="font-bold tabular-nums">-{formatTaka(19000, bn)}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] font-bold">
              <span className="flex items-center gap-1.5 text-[var(--status-paid-text)]">
                <CalloutBadge n={2} bn={bn} />
                <span>
                  {isBn ? 'পরের মাসে অগ্রিম:' : 'Advance Carried:'}{' '}
                  <span className="tabular-nums">{formatTaka(2000, bn)}</span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <CalloutBadge n={3} bn={bn} />
                <span>{isBn ? 'বাকি থাকা ইউনিট তালিকা' : 'Dashboard Unpaid List'}</span>
              </span>
            </div>
          </div>
        </div>
      );

    case 'detail_utilities_adjustments':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-bold">
              <CalloutBadge n={1} bn={bn} />
              <span>{isBn ? '৬টি বিল খাত' : '6 Charge Categories'}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 tabular-nums">
              {[
                [isBn ? 'ভাড়া' : 'Rent', 14000],
                [isBn ? 'পানি' : 'Water', 500],
                [isBn ? 'বিদ্যুৎ' : 'Elec.', 1200],
                [isBn ? 'গ্যাস' : 'Gas', 1080],
                [isBn ? 'পরিচ্ছন্নতা' : 'Cleaner', 300],
                [isBn ? 'অন্যান্য' : 'Others', 0],
              ].map(([label, amt]) => (
                <div key={String(label)} className="rounded bg-[var(--bg-subtle)] px-2 py-1.5">
                  <span className="block text-[10px] text-[var(--text-secondary)]">{label}</span>
                  <span className="font-bold">{formatTaka(Number(amt), bn)}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] font-bold">
              <span className="flex items-center gap-1.5">
                <CalloutBadge n={2} bn={bn} />
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>{isBn ? 'এই মাসের চার্জ সমন্বয়' : 'Adjust Month Charges'}</span>
              </span>
              <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <CalloutBadge n={3} bn={bn} />
                <span>{isBn ? 'চুক্তির হারে রিসেট' : 'Reset to Lease Terms'}</span>
              </span>
            </div>
          </div>
        </div>
      );

    case 'quick_receipts_reports':
    case 'detail_reports':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5">
                <CalloutBadge n={1} bn={bn} />
                <Receipt className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>{isBn ? 'টাকা আদায়ের রসিদ খাতা' : 'Money Receipts Log'}</span>
              </span>
              <span className="text-[var(--status-paid-text)] tabular-nums">
                {formatTaka(45000, bn)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-2 font-bold flex items-center gap-1.5">
                <CalloutBadge n={2} bn={bn} />
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isBn ? 'মাসিক / বার্ষিক CSV' : 'Monthly / Yearly CSV'}</span>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-2 font-bold flex items-center gap-1.5">
                <CalloutBadge n={3} bn={bn} />
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isBn ? 'মাসিক / বার্ষিক PDF' : 'Monthly / Yearly PDF'}</span>
              </div>
            </div>
          </div>
        </div>
      );

    case 'detail_backup_restore':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2 font-bold">
              <div className="rounded-lg bg-[var(--accent-primary)] text-[var(--accent-text)] px-2.5 py-2 flex items-center gap-1.5">
                <CalloutBadge n={1} bn={bn} />
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isBn ? 'ব্যাকআপ সেভ' : 'Save Backup'}</span>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-2 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isBn ? 'ফাইল ফিরিয়ে আনুন' : 'Restore File'}</span>
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5 flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5">
                <CalloutBadge n={2} bn={bn} />
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>{isBn ? 'গুগল ড্রাইভ (AES-256-GCM)' : 'Google Drive (AES-256-GCM)'}</span>
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              <CalloutBadge n={3} bn={bn} />
              <span>{isBn ? '৭ দিনের অটো কপি + পুরনো ছবি সুরক্ষা' : '7-day snapshots + existing photo safeguard'}</span>
            </div>
          </div>
        </div>
      );

    case 'detail_security_lock':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5 text-[var(--status-paid-text)]">
                <CalloutBadge n={1} bn={bn} />
                <Lock className="w-3.5 h-3.5" />
                <span>{isBn ? 'ডিভাইস এনক্রিপশন চালু' : 'Device Encryption Active'}</span>
              </span>
              <span>AES-256-GCM</span>
            </div>
            <div className="grid grid-cols-2 gap-2 font-bold">
              <div className="rounded-lg bg-[var(--bg-subtle)] p-2 flex items-center gap-1.5">
                <CalloutBadge n={2} bn={bn} />
                <span>{isBn ? '৪-অঙ্ক পিন / পাসফ্রেজ' : 'PIN / Passphrase'}</span>
              </div>
              <div className="rounded-lg bg-[var(--bg-subtle)] p-2 flex items-center gap-1.5">
                <CalloutBadge n={3} bn={bn} />
                <KeyRound className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>{isBn ? 'ফিঙ্গারপ্রিন্ট ও অটো-লক' : 'Passkey & Auto-Lock'}</span>
              </div>
            </div>
          </div>
        </div>
      );

    case 'quick_backup_settings':
    case 'detail_settings_pwa':
      return (
        <div className={shellClass} aria-hidden="true">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
              <span className="flex items-center gap-1.5">
                <CalloutBadge n={1} bn={bn} />
                <span>English / বাংলা · {formatNumber(123, bn)}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <CalloutBadge n={2} bn={bn} />
                <Sun className="w-3.5 h-3.5" />
                <Moon className="w-3.5 h-3.5" />
                <span>{isBn ? 'হালকা · ডার্ক' : 'Light · Dark'}</span>
              </span>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5 flex flex-wrap items-center justify-between gap-2 font-bold">
              <span className="flex items-center gap-1.5">
                <CalloutBadge n={3} bn={bn} />
                <span>{isBn ? 'সহায়তা ও টিউটোরিয়াল · ব্যাকআপ ও লক' : 'Help & Tutorials · Backup & Lock'}</span>
              </span>
              <span className="text-[var(--accent-primary)]">
                {isBn ? 'অ্যাপ ইনস্টল' : 'Install PWA'}
              </span>
            </div>
          </div>
          {renderNavBar('settings')}
        </div>
      );
  }
};
