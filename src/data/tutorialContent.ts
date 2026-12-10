import type { Language } from '../types/ledger';

export type TutorialDiagramId =
  | 'quick_dashboard_nav'
  | 'quick_properties_units'
  | 'quick_tenants_leases'
  | 'quick_rent_dues'
  | 'quick_receipts_reports'
  | 'quick_backup_settings'
  | 'detail_navigation'
  | 'detail_properties_units'
  | 'detail_tenants'
  | 'detail_leases'
  | 'detail_rent_receipts'
  | 'detail_advance_dues'
  | 'detail_utilities_adjustments'
  | 'detail_reports'
  | 'detail_backup_restore'
  | 'detail_security_lock'
  | 'detail_settings_pwa';

export interface QuickGuideStepContent {
  id: string;
  title: string;
  whereToFind: string;
  summary: string;
  highlights: string[];
  diagramId: TutorialDiagramId;
}

export interface QuickGuideCompletionContent {
  title: string;
  summary: string;
  detailedGuideLocationNote: string;
}

export interface DetailedChapterSubsection {
  title: string;
  body: string;
  steps: string[];
}

export interface DetailedGuideChapterContent {
  id: string;
  shortTitle: string;
  title: string;
  overview: string;
  diagramId: TutorialDiagramId;
  callouts: string[];
  subsections: DetailedChapterSubsection[];
}

export const QUICK_GUIDE_STEPS: Record<Language, QuickGuideStepContent[]> = {
  en: [
    {
      id: 'dashboard-nav',
      title: 'Dashboard & App Layout',
      whereToFind: 'Bottom bar (mobile) or top bar (desktop) → Dashboard / Units',
      summary:
        'Move across Units, Monthly, Dashboard, and Settings with one tap. Open Dashboard anytime to see total due, collected amount, unpaid units, and recent receipts at a glance.',
      highlights: [
        'Use the top building selector when you manage more than one building.',
        'Tap Dashboard for collection progress bars, pending balances, and yearly totals.',
      ],
      diagramId: 'quick_dashboard_nav',
    },
    {
      id: 'properties-units',
      title: 'Properties & Units',
      whereToFind: 'Units tab → Manage Units · Settings → My Buildings',
      summary:
        'See all flats on the Units grid with color-and-word status badges. Tap Manage Units to add, rename, hide, or remove unused units, or open Settings to add another building.',
      highlights: [
        'Adjust how many unit cards show per row (1–8 columns) right above the grid.',
        'Add extra buildings or switch active buildings inside Settings → My Buildings.',
      ],
      diagramId: 'quick_properties_units',
    },
    {
      id: 'tenants-leases',
      title: 'Tenants & Leases',
      whereToFind: 'Units tab → tap Vacant unit (to add) or Occupied unit (to manage)',
      summary:
        'Tap any Vacant unit card to open the 3-step Add Tenant wizard: profile & NID/photo, move-in date & security deposit, and monthly rent plus utility charges.',
      highlights: [
        'Tap any occupied unit card to edit tenant info, call/WhatsApp, or close a lease.',
        'Tap Past tenants on any unit card to view previous tenants (read-only).',
      ],
      diagramId: 'quick_tenants_leases',
    },
    {
      id: 'rent-dues',
      title: 'Recording Rent & Checking Dues',
      whereToFind: 'Monthly tab · Dashboard → Unpaid Units · Unit Details → Collect payment',
      summary:
        'Open Monthly (or tap an unpaid unit on Dashboard) to record full or partial rent payments in seconds. Amar Bari automatically carries unpaid dues or advance credits into the next month.',
      highlights: [
        'Every unit shows Total Due, Paid, and Remaining Due or Advance Carried.',
        'Attach optional notes or receipt photos, and edit or undo mistaken entries.',
      ],
      diagramId: 'quick_rent_dues',
    },
    {
      id: 'receipts-reports',
      title: 'Receipts, Utilities & Reports',
      whereToFind: 'Unit Payment → Receipt · Dashboard → Money Receipts Log & Reports',
      summary:
        'Open any payment’s Receipt button to download PNG, print PDF, or share on WhatsApp. Adjust monthly utility bills per unit and export Monthly/Yearly CSV or PDF reports from Dashboard.',
      highlights: [
        'Update future rent/utilities via Change rent / bills, or one month via Adjust this month’s charges.',
        'Download Monthly or Yearly Excel (CSV) and printable PDF summaries in Dashboard.',
      ],
      diagramId: 'quick_receipts_reports',
    },
    {
      id: 'backup-settings',
      title: 'Backup, Security & Settings',
      whereToFind: 'Settings tab (rightmost tab)',
      summary:
        'Keep your ledger safe and customize how Amar Bari looks. Export encrypted backup files, save to private Google Drive, lock with a PIN/passphrase or fingerprint, and switch English/বাংলা.',
      highlights: [
        'Backup & Safety stores automatic 7-day local snapshots plus Drive/file backups.',
        'Switch Light/Dark/High-Contrast themes, Bangla numerals, and auto-lock timer.',
      ],
      diagramId: 'quick_backup_settings',
    },
  ],
  bn: [
    {
      id: 'dashboard-nav',
      title: 'ড্যাশবোর্ড ও মূল ন্যাভিগেশন',
      whereToFind: 'নিচের বার (মোবাইল) বা উপরের বার (ডেস্কটপ) → হিসাব / ইউনিট',
      summary:
        'এক ট্যাপেই ইউনিট, মাসিক, হিসাব এবং সেটিংস-এ যান। যেকোনো সময় হিসাব (Dashboard) ট্যাবে মোট প্রাপ্য, আদায়, বাকি থাকা ইউনিট এবং রসিদ খাতা এক নজরে দেখতে পারবেন।',
      highlights: [
        'একাধিক বাড়ি থাকলে উপরের ড্রপডাউন থেকে বাড়ি বদলান।',
        'হিসাব ট্যাবে আদায়ের অগ্রগতি, বকেয়া ও বার্ষিক মোট আদায় দেখা যায়।',
      ],
      diagramId: 'quick_dashboard_nav',
    },
    {
      id: 'properties-units',
      title: 'বাড়ি ও ইউনিট পরিচালনা',
      whereToFind: 'ইউনিট ট্যাব → ইউনিট ব্যবস্থাপনা · সেটিংস → আমার বাড়িসমূহ',
      summary:
        'ইউনিট গ্রিডে প্রতিটি ফ্ল্যাটের অবস্থা রঙ ও লেখা সহ দেখা যায়। ইউনিট যোগ, নাম বদল বা লুকাতে "ইউনিট ব্যবস্থাপনা" চাপুন, আর নতুন বাড়ি যোগ করতে সেটিংস-এ যান।',
      highlights: [
        'গ্রিডের উপরে এক সারিতে ১ থেকে ৮টি পর্যন্ত ইউনিট কার্ড দেখানোর সংখ্যা ঠিক করুন।',
        'সেটিংস → আমার বাড়িসমূহ থেকে নতুন বাড়ি যোগ বা পরিবর্তন করুন।',
      ],
      diagramId: 'quick_properties_units',
    },
    {
      id: 'tenants-leases',
      title: 'ভাড়াটিয়া ও ভাড়ার চুক্তি',
      whereToFind: 'ইউনিট ট্যাব → খালি ইউনিট (নতুন ভাড়াটিয়া) বা ভাড়া দেওয়া ইউনিট',
      summary:
        'যেকোনো খালি ইউনিটে চাপ দিয়ে ৩ ধাপে ভাড়াটিয়া যোগ করুন: নাম ও NID/ছবি, শুরুর তারিখ ও জামানত, এবং মাসিক ভাড়া ও ইউটিলিটি বিল।',
      highlights: [
        'ভাড়া দেওয়া ইউনিটে ঢুকে তথ্য পরিবর্তন, কল/হোয়াটসঅ্যাপ বা ভাড়া সমাপ্ত করা যায়।',
        'ইউনিটের "পুরনো ভাড়াটিয়া" বাটনে আগের ভাড়াটিয়াদের ইতিহাস দেখা যায়।',
      ],
      diagramId: 'quick_tenants_leases',
    },
    {
      id: 'rent-dues',
      title: 'ভাড়া আদায় ও বকেয়া দেখা',
      whereToFind: 'মাসিক ট্যাব · হিসাব → বাকি থাকা ইউনিট · ইউনিট বিবরণ → জমা নিন',
      summary:
        'মাসিক ট্যাব থেকে দ্রুত যেকোনো ইউনিটের আংশিক বা সম্পূর্ণ ভাড়া জমা নিন। বকেয়া বা অগ্রিম টাকা স্বয়ংক্রিয়ভাবে পরের মাসের হিসাবে যুক্ত হয়ে যায়।',
      highlights: [
        'প্রতিটি ইউনিটে মোট প্রাপ্য, জমা এবং বাকি বা অগ্রিম পরিষ্কারভাবে দেখায়।',
        'চাইলে নোট ও রসিদের ছবি যোগ করুন; ভুল এন্ট্রি এডিট বা মুছে Undo করা যায়।',
      ],
      diagramId: 'quick_rent_dues',
    },
    {
      id: 'receipts-reports',
      title: 'রসিদ, ইউটিলিটি বিল ও রিপোর্ট',
      whereToFind: 'জমা স্ক্রিন → রসিদ · হিসাব → রসিদ খাতা ও রিপোর্ট',
      summary:
        'যেকোনো জমার "রসিদ" বাটনে চাপ দিয়ে PNG ছবি, PDF প্রিন্ট বা হোয়াটসঅ্যাপে রসিদ পাঠান। ইউটিলিটি বিল সমন্বয় করুন এবং হিসাব ট্যাব থেকে মাসিক/বার্ষিক CSV ও PDF নিন।',
      highlights: [
        'ভবিষ্যতের ভাড়া/বিল বদলাতে "ভাড়া/বিল পরিবর্তন", আর শুধু চলতি মাসের জন্য "এই মাসের চার্জ সমন্বয়" ব্যবহার করুন।',
        'হিসাব ট্যাব থেকে মাসিক ও বার্ষিক এক্সেল (CSV) এবং PDF রিপোর্ট পান।',
      ],
      diagramId: 'quick_receipts_reports',
    },
    {
      id: 'backup-settings',
      title: 'ব্যাকআপ, নিরাপত্তা ও সেটিংস',
      whereToFind: 'সেটিংস ট্যাব (সবার ডানদিকে)',
      summary:
        'আপনার খাতা সুরক্ষিত রাখুন ও পছন্দমতো সাজান। সেটিংস থেকে এনক্রিপ্টেড ফাইল বা গুগল ড্রাইভ ব্যাকআপ নিন, পিন/পাসফ্রেজ ও ফিঙ্গারপ্রিন্ট লক চালান এবং বাংলা/ইংরেজি বা থিম বদলান।',
      highlights: [
        'ব্যাকআপ ও নিরাপত্তা অংশে ৭ দিনের স্বয়ংক্রিয় কপি ও ড্রাইভ ব্যাকআপ পাবেন।',
        'হালকা/ডার্ক/উচ্চ-কনট্রাস্ট থিম, বাংলা সংখ্যা (১২৩) এবং অটো-লক সেট করুন।',
      ],
      diagramId: 'quick_backup_settings',
    },
  ],
};

export const QUICK_GUIDE_COMPLETION: Record<
  Language,
  QuickGuideCompletionContent
> = {
  en: {
    title: 'You’re ready to use Amar Bari!',
    summary:
      'You now know where every core tool lives—units, tenants, rent collection, money receipts, utility adjustments, encrypted backups, and Settings.',
    detailedGuideLocationNote:
      'Need step-by-step instructions later? You can open the Detailed User Guide anytime from Settings → Help & Tutorials.',
  },
  bn: {
    title: 'আমার বাড়ি ব্যবহারের জন্য আপনি প্রস্তুত!',
    summary:
      'ইউনিট, ভাড়াটিয়া, ভাড়া আদায়, মানি রসিদ, ইউটিলিটি সমন্বয়, এনক্রিপ্টেড ব্যাকআপ এবং সেটিংস—সব মূল অংশ কোথায় আছে তা আপনি জেনে নিয়েছেন।',
    detailedGuideLocationNote:
      'পরবর্তীতে যেকোনো সময় ধাপে ধাপে বিস্তারিত নিয়ম দেখতে চাইলে সেটিংস → সহায়তা ও টিউটোরিয়াল থেকে বিস্তারিত ব্যবহার গাইড খুলতে পারবেন।',
  },
};

export const DETAILED_GUIDE_CHAPTERS: Record<
  Language,
  DetailedGuideChapterContent[]
> = {
  en: [
    {
      id: 'intro-navigation',
      shortTitle: 'Navigation',
      title: '1. Introduction & Navigation',
      overview:
        'Amar Bari is an offline-first ledger stored directly on your device. Everything is organized around four primary tabs and a consistent month/building header.',
      diagramId: 'detail_navigation',
      callouts: [
        '1. Building Switcher: Switch between multiple buildings whenever you have 2 or more added.',
        '2. Four Core Tabs: Units (visual grid), Monthly (collection list), Dashboard (totals & reports), Settings.',
        '3. Month Switcher & Offline Notice: Move forward/backward by month or jump back to Current Month.',
      ],
      subsections: [
        {
          title: 'Primary Tabs on Mobile & Desktop',
          body: 'On phones, tabs sit along the bottom thumb bar (and hide automatically while typing). On tablets and desktops, the same four tabs appear in the top header.',
          steps: [
            'Units: Visual overview of every flat card—Occupied, Vacant, Paid, Partly Paid, or Unpaid.',
            'Monthly: Focused list of occupied units for the selected month—fastest way to collect rent.',
            'Dashboard: Financial summary, unpaid reminders, money receipts log, and CSV/PDF reports.',
            'Settings: Language, theme, multi-building manager, app lock, backups, and tutorials.',
          ],
        },
        {
          title: 'Working Offline & Switching Months',
          body: 'Because records are stored locally in encrypted IndexedDB storage, you can browse and record payments without internet. When offline, a subtle banner appears below the header.',
          steps: [
            'Use Previous / Next Month arrows in Units or Dashboard, or pick Month & Year in Monthly.',
            'Tap Current Month whenever viewing a past or future month to snap back to today.',
          ],
        },
      ],
    },
    {
      id: 'property-unit',
      shortTitle: 'Properties & Units',
      title: '2. Property & Unit Management',
      overview:
        'Manage one or multiple apartment buildings and tailor the flat list to match your building layout.',
      diagramId: 'detail_properties_units',
      callouts: [
        '1. Units per Row (1–8): Adjust card density to fit your screen comfortably.',
        '2. Manage Units Toggle: Reveals Add Unit, Rename, Hide, and Delete buttons on cards.',
        '3. My Buildings in Settings: Add another property, edit building address, or switch active building.',
      ],
      subsections: [
        {
          title: 'Adding, Renaming, Hiding & Deleting Units',
          body: 'Inside the Units tab, tap Manage Units to edit your building’s flats without risking accidental taps during normal rent collection.',
          steps: [
            'Tap + Add Unit to create a new flat at the end of your grid.',
            'Tap Rename on any card to change unit labels (e.g., A2, 2B, Ground Floor).',
            'Use Hide to tuck away unused or owner-occupied units; toggle Show hidden units anytime to restore them.',
            'Unused units without tenant/payment history can be deleted permanently (with an Undo option and safety snapshot).',
          ],
        },
        {
          title: 'Managing Multiple Buildings',
          body: 'Open Settings → My Buildings to manage multiple properties under one encrypted ledger.',
          steps: [
            'Tap Add new building, enter Building Name, optional address, and initial unit count (0–60).',
            'Tap Switch to this (or use the top header dropdown) to view and manage another building.',
            'You can edit any building’s name/address or delete an extra building once you have more than one.',
          ],
        },
      ],
    },
    {
      id: 'tenant-management',
      shortTitle: 'Tenants',
      title: '3. Tenant Management',
      overview:
        'Register new tenants onto vacant units, store optional NID and compressed photos privately on your device, and keep past tenant records safely archived.',
      diagramId: 'detail_tenants',
      callouts: [
        '1. Vacant Card Action: Tap any Vacant unit card to launch the 3-step Add Tenant wizard.',
        '2. Privacy-Masked NID & Contact Bar: Reveal masked NID when needed or tap Call / WhatsApp / SMS.',
        '3. Past Tenants Archive: View read-only history of moved-out tenants and closed leases.',
      ],
      subsections: [
        {
          title: 'Adding & Editing Tenant Details',
          body: 'Step 1 of Add Tenant captures tenant identity details. Only Tenant Name is mandatory—phone, NID number, permanent address, and tenant photo are optional.',
          steps: [
            'Tap a Vacant unit card on the Units grid and fill Step 1 (Name, Phone, NID, Address, Photo).',
            'Photos chosen via camera or gallery are validated and shrunk locally before encrypted storage.',
            'To update details later, open the occupied unit → Edit Tenant.',
          ],
        },
        {
          title: 'Quick Contact & Past Tenants History',
          body: 'Unit Details gives one-tap Phone, WhatsApp, and SMS links when a phone number is saved, plus masked NID display (•••• ••1234) with an eye toggle.',
          steps: [
            'Tap the eye icon next to NID to temporarily reveal or hide the full number.',
            'Tap Past tenants from a unit card or Unit Details to inspect closed leases, payments, and deposit notes.',
          ],
        },
      ],
    },
    {
      id: 'lease-management',
      shortTitle: 'Leases',
      title: '4. Lease Management',
      overview:
        'Each occupied unit has one active lease tracking move-in dates, security deposit, opening balance, and effective-month rent terms.',
      diagramId: 'detail_leases',
      callouts: [
        '1. Tracking Start Month & Opening Balance: Set where Amar Bari begins counting rent and any carried dues/advance.',
        '2. Rent Terms History: Schedule permanent rent or utility updates starting from any chosen month.',
        '3. Close Lease & Move Out: Ends the active lease, settles security deposit status, and frees the unit.',
      ],
      subsections: [
        {
          title: 'Starting a Lease, Opening Balance & Security Deposit',
          body: 'Step 2 of the Add Tenant wizard sets Move-in Date, Tracking Start Month, optional pre-existing Opening Dues or Opening Advance, and Security Deposit amount.',
          steps: [
            'Choose "Previous Dues" if the tenant already owed money before you started using Amar Bari, or "Advance Credit" if they paid ahead.',
            'Security Deposit is tracked separately from monthly rent income so deposit totals never distort rent collection reports.',
          ],
        },
        {
          title: 'Changing Ongoing Rent Terms & Closing a Lease',
          body: 'In Unit Details, you can update ongoing rent/bills effective from a specific month, or close the lease when a tenant moves out.',
          steps: [
            'Tap Change rent / bills, pick the Effective From Month, and save new Rent or Utility amounts—earlier months stay unchanged.',
            'When a tenant leaves, tap Close lease, choose Move-out Date and Security Deposit status (Kept, Returned in full, or Partly deducted & returned with note).',
          ],
        },
      ],
    },
    {
      id: 'rent-receipts',
      shortTitle: 'Rent & Receipts',
      title: '5. Rent Collection & Payment Receipts',
      overview:
        'Collect rent in two taps from Monthly view, attach receipt photos, edit or undo entries safely, and issue bilingual PNG or PDF money receipts.',
      diagramId: 'detail_rent_receipts',
      callouts: [
        '1. Add Payment Form: Pre-fills Remaining Due, today’s date, optional note, and receipt photos.',
        '2. Payment History Controls: Edit any entry, delete with Undo toast, or tap Receipt.',
        '3. Money Receipt Modal: Save PNG image, Print/Save PDF, or send summary via WhatsApp.',
      ],
      subsections: [
        {
          title: 'Recording, Editing & Deleting Payments',
          body: 'Tap any occupied unit inside Monthly (or tap Collect payment inside Unit Details / Unpaid Units on Dashboard) to open Unit Payment.',
          steps: [
            'Tap Add payment—Remaining Due is pre-filled, or enter a partial/advance whole-Taka amount.',
            'Optionally add a note (e.g. bKash / cash) and up to multiple compressed receipt photos.',
            'Use Edit to fix a date, amount, or note; Delete saves a safety snapshot and shows a temporary Undo bar.',
          ],
        },
        {
          title: 'Generating & Sharing Money Receipts',
          body: 'Tap Receipt beside any payment in Unit Payment or in Dashboard → Money Receipts Log.',
          steps: [
            'Preview the bilingual Rent Money Receipt with unit, tenant, bill breakdown, paid amount, and balance.',
            'Tap Save receipt image (PNG), Share receipt image, Save as PDF / Print, or Send on WhatsApp.',
          ],
        },
      ],
    },
    {
      id: 'advance-dues',
      shortTitle: 'Advance & Dues',
      title: '6. Advance Payments & Outstanding Dues',
      overview:
        'Amar Bari computes whole-Taka balances automatically across months using full-month billing and sequential carry-over.',
      diagramId: 'detail_advance_dues',
      callouts: [
        '1. Monthly Equation: Previous Dues (or Advance Credit) + This Month’s Bill − Paid = Remaining Due or Advance Carried.',
        '2. Status Badges: Paid, Partly Paid, Unpaid, and Vacant pair clear colors with icons/labels.',
        '3. Unpaid Units Shortcut: Dashboard lists all Pending/Partial units for quick follow-up.',
      ],
      subsections: [
        {
          title: 'How Full-Month Carry-Over Works',
          body: 'Starting from the lease Tracking Start Month (and up through any active month before close/end), each month adds that month’s total bill to any positive carry-in dues or subtracts any advance credit.',
          steps: [
            'Partial payment: Remaining unpaid Taka automatically carries into the following month as Previous Dues.',
            'Overpayment / Advance: Extra Taka paid above Effective Due carries into future months as Advance Credit until used up.',
            'Check Dashboard → Total Previous Dues and Unpaid Units to spot every tenant needing follow-up.',
          ],
        },
      ],
    },
    {
      id: 'utilities-adjustments',
      shortTitle: 'Utilities & Charges',
      title: '7. Utility Bills & Monthly Charge Adjustments',
      overview:
        'Amar Bari tracks six charge categories per unit lease—Rent, Water, Electricity, Gas, Cleaner, and Others—with both ongoing terms and one-month overrides.',
      diagramId: 'detail_utilities_adjustments',
      callouts: [
        '1. Six Standard Categories: Rent, Water, Electricity, Gas, Cleaner, Others.',
        '2. Adjust This Month’s Charges: Collapsed section inside Unit Payment for one-month bills like variable electricity.',
        '3. Reset to Standard Terms: Removes a one-month override to restore the lease’s regular terms.',
      ],
      subsections: [
        {
          title: 'Ongoing Lease Terms vs. Monthly Charge Adjustments',
          body: 'Use Lease Terms when rent or fixed bills change permanently from a month onward. Use Monthly Charge Adjustments when only one specific month differs (for example, higher electricity or a one-time repair deduction/fee).',
          steps: [
            'For permanent changes: open Unit Details → Change rent / bills and pick Effective From Month.',
            'For one-month differences: open Unit Payment for that month → expand Adjust this month’s charges.',
            'Update the Taka amounts, enter an optional Adjustment Note shown on receipts, and save—or tap Reset to restore standard lease terms.',
          ],
        },
      ],
    },
    {
      id: 'reports',
      shortTitle: 'Reports',
      title: '8. Monthly & Yearly Reports',
      overview:
        'Review monthly progress, browse all collected receipts, export spreadsheet-safe CSV files, and print clean PDF reports.',
      diagramId: 'detail_reports',
      callouts: [
        '1. Progress & YTD Cards: Track monthly collection % alongside Year-to-Date collected Taka.',
        '2. Monthly CSV & PDF: Detailed breakdown of every occupied unit for the selected month.',
        '3. Yearly CSV & PDF: Month-by-month totals plus accurate historical tenant attribution.',
      ],
      subsections: [
        {
          title: 'Monthly & Yearly CSV / PDF Exports',
          body: 'Scroll to Reports & Export at the bottom of Dashboard to download spreadsheets or open print-formatted report sheets.',
          steps: [
            'Monthly Excel (CSV) / PDF lists each occupied unit’s bill, carry-in dues, total due, paid amount, remaining balance, and status.',
            'Yearly Excel (CSV) / PDF summarizes all 12 months, unit totals, and per-tenant attribution—even if two different tenants occupied the same flat during the year.',
            'CSV exports automatically sanitize formulas (=, +, -, @) so spreadsheets open safely while preserving numeric currency values.',
            'Future months after the current calendar month are marked Upcoming unless prepaid.',
          ],
        },
      ],
    },
    {
      id: 'backup-restore',
      shortTitle: 'Backup & Restore',
      title: '9. Backup & Data Restoration',
      overview:
        'Because your ledger lives only in this browser, regular encrypted backups protect you if you clear browser data, switch phones, or lose a device.',
      diagramId: 'detail_backup_restore',
      callouts: [
        '1. Save / Restore Backup File: Encrypted AES-256-GCM JSON (recommended) or optional unencrypted JSON.',
        '2. Google Drive Backup: Optional private appDataFolder storage encrypted before leaving your device.',
        '3. 7-Day Snapshots & Photo Safeguard: Local daily/pre-action copies plus option to keep existing photos on photo-less restores.',
      ],
      subsections: [
        {
          title: 'Local Encrypted JSON & Google Drive Backups',
          body: 'Inside Settings → Backup & Safety, export an encrypted backup file using your app PIN/passphrase, a custom 10+ char password, or a generated 24-character recovery key.',
          steps: [
            'Toggle "Include tenant and receipt photos" off when you want a fast, compact ledger-only backup.',
            'Connect Google Drive (optional) to upload or restore encrypted backups inside Google Drive’s hidden appDataFolder—Amar Bari cannot read other files in your Drive.',
            'Before any restore applies, Amar Bari validates all IDs/references and shows a confirmation preview comparing incoming counts vs. current device data.',
          ],
        },
        {
          title: 'Automatic Snapshots & Photo Protection',
          body: 'Amar Bari saves automatic daily snapshots (keeping the latest 7) and pre-action safety snapshots before major deletes or restores.',
          steps: [
            'If you restore a photo-less backup onto a device that already holds photos, Amar Bari preserves your existing photos by default unless you tick the delete checkbox.',
          ],
        },
      ],
    },
    {
      id: 'security-encryption',
      shortTitle: 'Security & PIN',
      title: '10. Security, PIN/Passphrase & Encryption',
      overview:
        'Every building, unit, tenant, NID, photo, and payment record is encrypted locally on your device using AES-256-GCM before being saved to IndexedDB.',
      diagramId: 'detail_security_lock',
      callouts: [
        '1. Lock Screen & Lockout: Verifies your PIN/passphrase via PBKDF2-SHA256 with progressive delays after wrong attempts.',
        '2. PIN vs. Strong Passphrase: Switch to a 10+ character passphrase in Settings for much stronger offline protection.',
        '3. Fingerprint / Passkey & Auto-Lock: Hardware-backed WebAuthn PRF unlock plus configurable background lock timeout.',
      ],
      subsections: [
        {
          title: 'Encryption, Lockouts & Recovery Boundaries',
          body: 'Your PIN or passphrase wraps the local encryption key. While unlocked, open browser tabs hold the active session key in memory until locked.',
          steps: [
            'Tap Lock app now in Settings anytime, or pick an Auto-lock timer (Immediately, 1/5/15 min, or Never).',
            'Important: Amar Bari has no server or hidden master key—if you forget your PIN/passphrase, local data cannot be unlocked without wiping storage and restoring a saved backup.',
          ],
        },
        {
          title: 'Fingerprint / Passkey (WebAuthn PRF)',
          body: 'On supported modern browsers and devices, you can register Fingerprint or Face unlock in Settings → App Lock & Encryption after confirming your current PIN/passphrase.',
          steps: [
            'Registering biometric unlock wraps the device key locally via WebAuthn PRF—biometric templates never leave your device hardware.',
          ],
        },
      ],
    },
    {
      id: 'settings-customization',
      shortTitle: 'Settings & PWA',
      title: '11. Settings & Customization',
      overview:
        'Tailor Amar Bari’s language, numerals, visual contrast, offline PWA installation, and tutorials—completely independent of your financial backups.',
      diagramId: 'detail_settings_pwa',
      callouts: [
        '1. Language & Bangla Numerals: Switch freely between English and বাংলা, with optional বাংলা numerals (১২৩).',
        '2. Theme & High Contrast: Pick Light, Dark, or Follow phone setting, plus High Contrast mode.',
        '3. Help & Tutorials / Sample Data: Re-run the Quick Guide anytime, open this manual, or test with a 6-unit sample building.',
      ],
      subsections: [
        {
          title: 'Display, Offline PWA Install & Sample Reset',
          body: 'Use Settings → Language & Display for instant readability adjustments, or install Amar Bari to your Home Screen for full-screen offline access.',
          steps: [
            'Tap Install App (or use Safari Share → Add to Home Screen on iPhone/iPad) for one-tap offline launch.',
            'Your Quick Startup Guide and Detailed User Guide progress are saved on this device only and never included inside financial backup files.',
          ],
        },
      ],
    },
  ],
  bn: [
    {
      id: 'intro-navigation',
      shortTitle: 'ন্যাভিগেশন',
      title: '১. পরিচিতি ও মূল ন্যাভিগেশন',
      overview:
        'আমার বাড়ি একটি অফলাইন-প্রথম খাতা অ্যাপ যা সম্পূর্ণ আপনার নিজের ডিভাইসেই সংরক্ষিত থাকে। পুরো অ্যাপটি ৪টি প্রধান ট্যাব এবং বাড়ি ও মাস পরিবর্তনের হেডার নিয়ে সাজানো।',
      diagramId: 'detail_navigation',
      callouts: [
        '১. বাড়ি পরিবর্তন: ২টি বা তার বেশি বাড়ি থাকলে উপরের ড্রপডাউন থেকে সহজেই বাড়ি বদলান।',
        '২. ৪টি মূল ট্যাব: ইউনিট (গ্রিড), মাসিক (আদায় তালিকা), হিসাব (সারসংক্ষেপ ও রিপোর্ট), সেটিংস।',
        '৩. মাস পরিবর্তন ও অফলাইন বার্তা: আগের/পরের মাসে যান অথবা "বর্তমান মাস" বাটনে ফিরুন।',
      ],
      subsections: [
        {
          title: 'মোবাইল ও ডেস্কটপে মূল ট্যাবসমূহ',
          body: 'ফোনে নিচের বারে ৪টি ট্যাব থাকে (কীবোর্ড খুললে স্বয়ংক্রিয়ভাবে সরে যায়)। ডেস্কটপ বা ট্যাবলেটে একই ৪টি ট্যাব উপরের বারে দেখা যায়।',
          steps: [
            'ইউনিট: প্রতিটি ফ্ল্যাটের কার্ড ও অবস্থা (পরিশোধিত, আংশিক, বাকি বা খালি) দেখায়।',
            'মাসিক: নির্বাচিত মাসে ভাড়া দেওয়া ইউনিটগুলোর তালিকা—দ্রুত ভাড়া তোলার সেরা জায়গা।',
            'হিসাব (Dashboard): আদায়ের অগ্রগতি, বাকি থাকা তালিকা, রসিদ খাতা এবং CSV/PDF রিপোর্ট।',
            'সেটিংস: ভাষা, থিম, একাধিক বাড়ি, অ্যাপ লক, ব্যাকআপ এবং টিউটোরিয়াল।',
          ],
        },
        {
          title: 'অফলাইন ব্যবহার ও মাস পরিবর্তন',
          body: 'ইন্টারনেট ছাড়াই আপনি সব হিসাব দেখতে ও নতুন জমা লিখতে পারবেন। অফলাইনে থাকলে হেডারের নিচে একটি সংক্ষিপ্ত বার্তা দেখাবে।',
          steps: [
            'ইউনিট বা হিসাব ট্যাবে তীর বাটনে চাপ দিয়ে কিংবা মাসিক ট্যাব থেকে মাস ও বছর বেছে নিন।',
            'যেকোনো পুরনো বা ভবিষ্যৎ মাস দেখার পর "বর্তমান মাস" বাটনে চাপ দিয়ে আজকের মাসে ফিরুন।',
          ],
        },
      ],
    },
    {
      id: 'property-unit',
      shortTitle: 'বাড়ি ও ইউনিট',
      title: '২. বাড়ি ও ইউনিট ব্যবস্থাপনা',
      overview:
        'এক বা একাধিক বাড়ি যোগ করুন এবং আপনার বাড়ির ফ্ল্যাটের সংখ্যা ও নাম অনুযায়ী ইউনিট গ্রিড সাজিয়ে নিন।',
      diagramId: 'detail_properties_units',
      callouts: [
        '১. প্রতি সারিতে কলাম (১–৮): স্ক্রিন অনুযায়ী এক সারিতে কয়টি ইউনিট কার্ড দেখাবে ঠিক করুন।',
        '২. ইউনিট ব্যবস্থাপনা: চালু করলে ইউনিট যোগ, নাম পরিবর্তন, লুকানো বা মোছার বাটন দেখাবে।',
        '৩. আমার বাড়িসমূহ (সেটিংস): নতুন বাড়ি যোগ, নাম/ঠিকানা সংশোধন বা বাড়ি পরিবর্তন করুন।',
      ],
      subsections: [
        {
          title: 'ইউনিট যোগ, নাম বদল, লুকানো ও মোছা',
          body: 'ইউনিট ট্যাবে "ইউনিট ব্যবস্থাপনা" চালু করলে ফ্ল্যাটের তালিকা পরিবর্তন করা যায়—সাধারণ সময়ে ভুল চাপ পড়া থেকে এটি রক্ষা করে।',
          steps: [
            '+ নতুন ইউনিট যোগ করুন বাটনে চাপ দিয়ে নতুন ফ্ল্যাট তৈরি করুন।',
            'যেকোনো কার্ডে "নাম বদলান" চেপে ফ্ল্যাটের নাম ঠিক করুন (যেমন: A2, ২বি, নিচতলা)।',
            'ব্যবহৃত হচ্ছে না এমন ফ্ল্যাট "লুকান" দিয়ে লুকিয়ে রাখুন এবং প্রয়োজনে "লুকানো ইউনিট দেখুন" চালু করুন।',
            'ভাড়াটিয়া বা পেমেন্টের ইতিহাস নেই এমন অপ্রয়োজনীয় ইউনিট মুছে ফেলা যায় (Undo সুবিধা সহ)।',
          ],
        },
        {
          title: 'একাধিক বাড়ি পরিচালনা',
          body: 'একই এনক্রিপ্টেড অ্যাপের ভেতরে একাধিক বাড়ি রাখতে সেটিংস → আমার বাড়িসমূহ অংশ ব্যবহার করুন।',
          steps: [
            '"নতুন বাড়ি যোগ করুন" চেপে বাড়ির নাম, ঐচ্ছিক ঠিকানা এবং শুরুতে কতটি ইউনিট থাকবে (০–৬০) লিখুন।',
            'যেকোনো বাড়ির পাশে "এটি দেখুন" চেপে অথবা উপরের হেডার থেকে বাড়ি বদলান।',
            'একটির বেশি বাড়ি থাকলে যেকোনো বাড়ির তথ্য আপডেট বা অতিরিক্ত বাড়ি মুছে ফেলতে পারবেন।',
          ],
        },
      ],
    },
    {
      id: 'tenant-management',
      shortTitle: 'ভাড়াটিয়া',
      title: '৩. ভাড়াটিয়া ব্যবস্থাপনা',
      overview:
        'খালি ইউনিটে নতুন ভাড়াটিয়া যোগ করুন, জাতীয় পরিচয়পত্র (NID) ও ছোট করা ছবি নিরাপদে রাখুন এবং পুরনো ভাড়াটিয়ার রেকর্ড আলাদাভাবে সংরক্ষণ করুন।',
      diagramId: 'detail_tenants',
      callouts: [
        '১. খালি ইউনিটে চাপ: যেকোনো খালি কার্ডে চাপ দিলেই ৩ ধাপের ভাড়াটিয়া যোগ করার ফর্ম খুলবে।',
        '২. গোপনীয় NID ও যোগাযোগ: NID লুকানো থাকে (চোখ আইকনে দেখা যায়) ও সরাসরি কল/হোয়াটসঅ্যাপ/এসএমএস করা যায়।',
        '৩. পুরনো ভাড়াটিয়া: বাসা ছেড়ে যাওয়া ভাড়াটিয়াদের পূর্ববর্তী হিসাব নিরাপদে দেখা যায়।',
      ],
      subsections: [
        {
          title: 'ভাড়াটিয়া যোগ ও তথ্য পরিবর্তন',
          body: 'প্রথম ধাপে ভাড়াটিয়ার নাম লিখতে হয়; মোবাইল নম্বর, NID নম্বর, স্থায়ী ঠিকানা এবং ছবি ঐচ্ছিক।',
          steps: [
            'ইউনিট ট্যাবে খালি কার্ডে চাপ দিন এবং ভাড়াটিয়ার পরিচয় তথ্য দিন।',
            'ক্যামেরা বা গ্যালারি থেকে নেওয়া ছবি ডিভাইসে ছোট করে এনক্রিপ্টেড অবস্থায় সংরক্ষণ করা হয়।',
            'পরে কোনো তথ্য বদলাতে চাইলে ইউনিট বিস্তারিত স্ক্রিনে গিয়ে "তথ্য পরিবর্তন" চাপুন।',
          ],
        },
        {
          title: 'দ্রুত যোগাযোগ ও পুরনো ভাড়াটিয়ার ইতিহাস',
          body: 'ফোন নম্বর সংরক্ষিত থাকলে ইউনিট বিস্তারিত স্ক্রিনে এক ট্যাপেই কল, হোয়াটসঅ্যাপ এবং এসএমএস বাটন কাজ করে।',
          steps: [
            'NID নম্বরের পাশের চোখ আইকনে চাপ দিয়ে পুরো নম্বর দেখতে বা আড়াল করতে পারেন।',
            'কোনো ইউনিটের "পুরনো ভাড়াটিয়া" বাটনে চাপ দিয়ে আগের ভাড়াটিয়াদের সব পেমেন্ট ও জামানত হিসাব দেখুন।',
          ],
        },
      ],
    },
    {
      id: 'lease-management',
      shortTitle: 'চুক্তি ও জামানত',
      title: '৪. ভাড়ার চুক্তি ও জামানত',
      overview:
        'প্রতিটি ভাড়া দেওয়া ইউনিটে একটি সক্রিয় চুক্তি থাকে, যেখানে ওঠার তারিখ, হিসাব শুরুর মাস, প্রারম্ভিক জের, জামানত এবং মাসিক ভাড়া-বিলের ইতিহাস থাকে।',
      diagramId: 'detail_leases',
      callouts: [
        '১. হিসাব শুরুর মাস ও প্রারম্ভিক জের: পুরনো বকেয়া বা অগ্রিম থাকলে শুরুতেই যোগ করা যায়।',
        '২. কার্যকর মাস অনুযায়ী ভাড়া পরিবর্তন: নির্দিষ্ট মাস থেকে নতুন ভাড়া/বিল চালু করুন।',
        '৩. ভাড়া শেষ করুন: ভাড়াটিয়া চলে গেলে জামানত ফেরত বা কাটার নোট সহ চুক্তি সমাপ্ত করুন।',
      ],
      subsections: [
        {
          title: 'চুক্তি শুরু, প্রারম্ভিক জের ও জামানত',
          body: 'ভাড়াটিয়া যোগ করার ২য় ধাপে বাসায় ওঠার তারিখ, হিসাব শুরুর মাস, প্রারম্ভিক বকেয়া বা অগ্রিম এবং জামানতের পরিমাণ নির্ধারণ করা হয়।',
          steps: [
            'অ্যাপ শুরুর আগেই কোনো বকেয়া থাকলে "আগের বকেয়া" বা অগ্রিম থাকলে "আগের অগ্রিম" বেছে নিন।',
            'জামানত (Security Deposit) মাসিক ভাড়ার আয় থেকে আলাদাভাবে রাখা হয়, যাতে মাসিক আয়ের হিসাব সঠিক থাকে।',
          ],
        },
        {
          title: 'ভবিষ্যতের ভাড়া পরিবর্তন ও ভাড়া সমাপ্ত করা',
          body: 'ইউনিট বিস্তারিত স্ক্রিন থেকে যেকোনো ভবিষ্যৎ মাস থেকে ভাড়া/বিল বদলানো বা চুক্তি সমাপ্ত করা যায়।',
          steps: [
            '"ভাড়া ও বিল পরিবর্তন" চাপুন, কোন মাস থেকে কার্যকর হবে তা বেছে নিন ও নতুন পরিমাণ সেভ করুন—আগের মাসের হিসাব বদলাবে না।',
            'ভাড়াটিয়া চলে গেলে "ভাড়া শেষ করুন" চেপে বাসা ছাড়ার তারিখ ও জামানত ফেরতের অবস্থা (সম্পূর্ণ ফেরত / আংশিক কেটে ফেরত / ফেরত দেওয়া হয়নি) লিখুন।',
          ],
        },
      ],
    },
    {
      id: 'rent-receipts',
      shortTitle: 'আদায় ও রসিদ',
      title: '৫. ভাড়া আদায় ও মানি রসিদ',
      overview:
        'মাসিক ট্যাব থেকে মাত্র দুই ট্যাপে ভাড়া আদায় লিখুন, রসিদের ছবি রাখুন, প্রয়োজনে Undo করুন এবং ভাড়াটিয়াকে রসিদ পাঠান।',
      diagramId: 'detail_rent_receipts',
      callouts: [
        '১. নতুন জমা ফর্ম: বাকি থাকা টাকা স্বয়ংক্রিয়ভাবে বসানো থাকে; আংশিক বা পূর্ণ টাকা লিখুন।',
        '২. জমার তালিকা: যেকোনো জমা পরিবর্তন, মুছে Undo, বা "রসিদ" বাটনে প্রবেশ করুন।',
        '৩. মানি রসিদ প্রিভিউ: PNG ছবি সেভ, PDF প্রিন্ট বা হোয়াটসঅ্যাপে লেখা/ছবি শেয়ার করুন।',
      ],
      subsections: [
        {
          title: 'ভাড়া জমা নেওয়া, এডিট ও Undo',
          body: 'মাসিক ট্যাবে ইউনিটের নামে চাপ দিয়ে (অথবা ইউনিট বিস্তারিত থেকে "ভাড়া নিন" চেপে) জমা স্ক্রিনে যান।',
          steps: [
            '"+ নতুন জমা যোগ করুন" চাপুন—বাকি থাকা টাকা আগে থেকেই লেখা থাকে; চাইলে আংশিক বা বেশি টাকা লিখুন।',
            'ঐচ্ছিক নোট (যেমন: বিকাশ / নগদ) ও রসিদের ছবি যুক্ত করতে পারবেন।',
            'যেকোনো জমা এডিট করা যায়; মুছে ফেললে নিরাপত্তার জন্য অস্থায়ী Undo বার দেখা যায়।',
          ],
        },
        {
          title: 'মানি রসিদ তৈরি ও পাঠানো',
          body: 'প্রতিটি জমার পাশে অথবা হিসাব → টাকা আদায়ের রসিদ খাতা থেকে "রসিদ" বাটনে চাপ দিন।',
          steps: [
            'রসিদে বাড়ির নাম, ফ্ল্যাট, ভাড়াটিয়ার নাম, বিলের বিবরণ, আদায় এবং জের পরিষ্কারভাবে দেখা যায়।',
            'রসিদ ছবি সেভ (PNG), শেয়ার, PDF প্রিন্ট অথবা সরাসরি ভাড়াটিয়ার হোয়াটসঅ্যাপে পাঠাতে পারবেন।',
          ],
        },
      ],
    },
    {
      id: 'advance-dues',
      shortTitle: 'অগ্রিম ও বকেয়া',
      title: '৬. অগ্রিম টাকা ও বকেয়া হিসাব',
      overview:
        'আমার বাড়ি পূর্ণ মাস অনুযায়ী পূর্ণ টাকার (integer Taka) হিসাব রাখে এবং প্রতিটি মাসের বাকি বা অগ্রিম পরের মাসে নিয়ে যায়।',
      diagramId: 'detail_advance_dues',
      callouts: [
        '১. মাসিক সূত্র: আগের জের (বকেয়া বা অগ্রিম) + চলতি মাসের বিল − জমা = পরের মাসের বাকি বা অগ্রিম।',
        '২. অবস্থার ব্যাজ: পরিশোধিত, আংশিক, বাকি এবং খালি—রঙ ও লেখা উভয়ভাবেই বোঝা যায়।',
        '৩. বাকি থাকা ইউনিট: হিসাব ট্যাবে এক নজরে সব বাকি ও আংশিক পরিশোধিত ইউনিট দেখায়।',
      ],
      subsections: [
        {
          title: 'বকেয়া ও অগ্রিম কীভাবে পরের মাসে যায়',
          body: 'হিসাব শুরুর মাস থেকে সক্রিয় প্রতিটি মাসে ধারাবাহিকভাবে বিল ও জমা হিসাব হয়।',
          steps: [
            'আংশিক জমা: প্রাপ্য টাকার চেয়ে কম জমা হলে বাকি অংশ পরের মাসে "আগের বকেয়া" হয়ে যোগ হয়।',
            'অতিরিক্ত / অগ্রিম জমা: মোট প্রাপ্যের চেয়ে বেশি জমা হলে বাড়তি টাকা পরের মাসে "অগ্রিম জমা" হিসেবে বিল কমিয়ে দেয়।',
            'হিসাব ট্যাবে "সকল ইউনিটের আগের বকেয়া" ও "বাকি থাকা ইউনিট" দেখে দ্রুত তাগাদা দিতে পারবেন।',
          ],
        },
      ],
    },
    {
      id: 'utilities-adjustments',
      shortTitle: 'বিল ও সমন্বয়',
      title: '৭. ইউটিলিটি বিল ও মাসিক চার্জ সমন্বয়',
      overview:
        'প্রতিটি ইউনিটে ৬টি খাতে বিল হিসাব হয়—ভাড়া, পানি, বিদ্যুৎ, গ্যাস, পরিচ্ছন্নতাকর্মী এবং অন্যান্য—যা স্থায়ীভাবে বা শুধু এক মাসের জন্য বদলানো যায়।',
      diagramId: 'detail_utilities_adjustments',
      callouts: [
        '১. ৬টি নির্ধারিত খাত: ভাড়া, পানি, বিদ্যুৎ, গ্যাস, পরিচ্ছন্নতা ও অন্যান্য।',
        '২. শুধু চলতি মাসের চার্জ সমন্বয়: কোনো মাসে বিদ্যুৎ বা অন্যান্য বিল আলাদা হলে ব্যবহার করুন।',
        '৩. সাধারণ নিয়মে ফিরিয়ে নেওয়া: প্রয়োজনে এক-মাসের পরিবর্তন রিসেট করে চুক্তির হারে ফিরুন।',
      ],
      subsections: [
        {
          title: 'স্থায়ী চুক্তির হার বনাম এক মাসের সমন্বয়',
          body: 'মাসিক ভাড়া স্থায়ীভাবে বাড়লে বা কমলে কার্যকর মাস নির্ধারণ করে চুক্তির হার বদলান; আর কেবল এক মাসের বিল আলাদা হলে মাসিক চার্জ সমন্বয় ব্যবহার করুন।',
          steps: [
            'স্থায়ী পরিবর্তনের জন্য: ইউনিট বিস্তারিত → ভাড়া ও বিল পরিবর্তন থেকে কার্যকর মাস বেছে নিয়ে সেভ করুন।',
            'এক মাসের পরিবর্তনের জন্য: মাসিক → ইউনিট → "এই মাসের চার্জ সমন্বয় করুন" অংশটি খুলুন।',
            'বিদ্যুৎ বা অন্যান্য খাত সংশোধন করে চাইলে কারণ নোট লিখুন; পরে "রিসেট" করলে চুক্তির মূল হার ফিরে আসবে।',
          ],
        },
      ],
    },
    {
      id: 'reports',
      shortTitle: 'রিপোর্ট',
      title: '৮. মাসিক ও বার্ষিক রিপোর্ট',
      overview:
        'আদায়ের অগ্রগতি দেখুন, সব রসিদ একত্রে পান, নিরাপদ CSV ডাউনলোড করুন এবং প্রিন্ট উপযোগী PDF রিপোর্ট তৈরি করুন।',
      diagramId: 'detail_reports',
      callouts: [
        '১. আদায়ের অগ্রগতি ও চলতি বছরের মোট: মাসের শতাংশ ও বছরের মোট আদায় দেখায়।',
        '২. মাসিক CSV ও PDF: নির্বাচিত মাসের প্রতিটি ভাড়া দেওয়া ইউনিটের পূর্ণ হিসাব।',
        '৩. বার্ষিক CSV ও PDF: ১২ মাসের হিসাব ও বছরের ভেতর ভাড়াটিয়া বদলালেও সঠিক নাম অনুযায়ী সারসংক্ষেপ।',
      ],
      subsections: [
        {
          title: 'মাসিক ও বার্ষিক এক্সেল (CSV) এবং PDF',
          body: 'হিসাব (Dashboard) ট্যাবের নিচে "রিপোর্ট ও ডাউনলোড" অংশে মাসিক ও বার্ষিক সব এক্সপোর্ট বাটন পাবেন।',
          steps: [
            'মাসিক CSV ও PDF-এ প্রতিটি ইউনিটের বিল, আগের বকেয়া, মোট প্রাপ্য, জমা, বাকি এবং অবস্থা দেখায়।',
            'বার্ষিক রিপোর্টে একই ইউনিটে বছরের মধ্যে একাধিক ভাড়াটিয়া থাকলে প্রত্যেকের জমার হিসাব আলাদাভাবে সঠিকভাবে দেখানো হয়।',
            'CSV ফাইল ফর্মুলা ইনজেকশন থেকে সুরক্ষিত রেখে টাকার অঙ্ক ঠিক রাখে; চলতি মাসের পরের মাসগুলো অগ্রিম না থাকলে "আসন্ন" হিসেবে দেখায়।',
          ],
        },
      ],
    },
    {
      id: 'backup-restore',
      shortTitle: 'ব্যাকআপ',
      title: '৯. ব্যাকআপ ও তথ্য পুনরুদ্ধার',
      overview:
        'সব তথ্য কেবল এই ব্রাউজারে থাকে বলে ব্রাউজার ডেটা মুছলে বা ফোন হারালে তথ্য ফেরাতে নিয়মিত এনক্রিপ্টেড ব্যাকআপ রাখা জরুরি।',
      diagramId: 'detail_backup_restore',
      callouts: [
        '১. ব্যাকআপ ফাইল সেভ ও ফিরিয়ে আনা: AES-256-GCM এনক্রিপ্টেড JSON (সুপারিশকৃত) বা সাধারণ JSON।',
        '২. গুগল ড্রাইভ ব্যাকআপ: আপনার নিজের ড্রাইভের গোপন appDataFolder-এ এনক্রিপ্টেড কপি রাখে।',
        '৩. ৭ দিনের কপি ও ছবির সুরক্ষা: স্বয়ংক্রিয় কপি এবং ছবি ছাড়া ব্যাকআপ আনলে ফোনের ছবি না হারানোর সুবিধা।',
      ],
      subsections: [
        {
          title: 'এনক্রিপ্টেড ফাইল ও গুগল ড্রাইভ ব্যাকআপ',
          body: 'সেটিংস → ব্যাকআপ ও নিরাপত্তা থেকে আপনার অ্যাপ পিন, আলাদা পাসওয়ার্ড (১০+ অক্ষর) অথবা ২৪-অক্ষরের রিকভারি কী দিয়ে এনক্রিপ্টেড ব্যাকআপ তৈরি করুন।',
          steps: [
            'ছবি ছাড়া ছোট ফাইল চাইলে "ছবি এই ব্যাকআপে রাখুন" টিক বন্ধ করতে পারেন।',
            'গুগল ড্রাইভ ব্যবহার করলে আপলোডের আগেই ফোনে ব্যাকআপ এনক্রিপ্ট হয় এবং কেবল অ্যাপের গোপন ফোল্ডারেই রাখা হয়।',
            'ফিরিয়ে আনার আগে অ্যাপ সব আইডি যাচাই করে বর্তমান তথ্যের সাথে তুলনা দেখিয়ে নিশ্চিত হতে বলবে।',
          ],
        },
        {
          title: 'স্বয়ংক্রিয় কপি ও ছবির নিরাপত্তা',
          body: 'অ্যাপ প্রতিদিন স্বয়ংক্রিয় কপি (সর্বশেষ ৭টি) এবং গুরুত্বপূর্ণ কিছু মোছা বা পুনরুদ্ধারের আগে পূর্ববর্তী কপি সেভ রাখে।',
          steps: [
            'ছবি ছাড়া কোনো ব্যাকআপ রিস্টোর করলে আলাদাভাবে টিক না দেওয়া পর্যন্ত আপনার ফোনে থাকা ছবিগুলো নিরাপদ রাখা হয়।',
          ],
        },
      ],
    },
    {
      id: 'security-encryption',
      shortTitle: 'নিরাপত্তা ও পিন',
      title: '১০. নিরাপত্তা, পিন/পাসফ্রেজ ও এনক্রিপশন',
      overview:
        'আপনার বাড়ির সব তথ্য, ভাড়াটিয়ার নাম, NID, ছবি এবং লেনদেন IndexedDB-তে সংরক্ষণের আগে AES-256-GCM দিয়ে এনক্রিপ্ট করা হয়।',
      diagramId: 'detail_security_lock',
      callouts: [
        '১. লক স্ক্রিন ও অপেক্ষা সময়: ভুল পিন বা পাসফ্রেজ দিলে ধীরে ধীরে অপেক্ষার সময় বাড়ে।',
        '২. ৪ সংখ্যার পিন বনাম পাসফ্রেজ: সেটিংস থেকে ১০+ অক্ষরের পাসফ্রেজ দিলে নিরাপত্তা অনেক বাড়ে।',
        '৩. ফিঙ্গারপ্রিন্ট / পাসকী ও অটো-লক: সমর্থিত ডিভাইসে বায়োমেট্রিক আনলক ও ব্যাকগ্রাউন্ড লক টাইমার।',
      ],
      subsections: [
        {
          title: 'এনক্রিপশন ও পিন ভুলে গেলে করণীয়',
          body: 'আপনার পিন বা পাসফ্রেজ দিয়েই ডেটা এনক্রিপশন কী সুরক্ষিত থাকে। অ্যাপ লক থাকা অবস্থায় সংরক্ষিত তথ্য খোলা যায় না।',
          steps: [
            'যেকোনো সময় সেটিংস থেকে "এখনই লক করুন" চাপুন বা অটো-লক সময় (সাথে সাথে / ১ / ৫ / ১৫ মিনিট / কখনো নয়) বেছে নিন।',
            'সতর্কতা: আমার বাড়িতে কোনো গোপন মাস্টার কী নেই—পিন বা পাসফ্রেজ ভুলে গেলে ডেটা মুছে সেভ করা ব্যাকআপ ফিরিয়ে আনতে হবে।',
          ],
        },
        {
          title: 'ফিঙ্গারপ্রিন্ট / ফেস আনলক',
          body: 'আধুনিক ও সমর্থিত ব্রাউজারে সেটিংস থেকে আপনার বর্তমান পিন/পাসফ্রেজ নিশ্চিত করে ফিঙ্গারপ্রিন্ট বা পাসকী চালু করা যায়।',
          steps: [
            'বায়োমেট্রিক তথ্য কখনোই আপনার ফোনের হার্ডওয়্যার ছেড়ে বাইরে যায় না।',
          ],
        },
      ],
    },
    {
      id: 'settings-customization',
      shortTitle: 'সেটিংস ও PWA',
      title: '১১. সেটিংস ও অ্যাপ কাস্টমাইজেশন',
      overview:
        'ভাষা, বাংলা সংখ্যা, থিম, অফলাইন অ্যাপ ইনস্টলেশন এবং টিউটোরিয়াল পছন্দমতো সেট করুন। এই পছন্দগুলো আপনার আর্থিক ব্যাকআপ থেকে আলাদা থাকে।',
      diagramId: 'detail_settings_pwa',
      callouts: [
        '১. ভাষা ও বাংলা সংখ্যা: English ও বাংলা ভাষা এবং ১২৩ বাংলা সংখ্যা চালু/বন্ধ করুন।',
        '২. থিম ও উচ্চ-কনট্রাস্ট: হালকা, ডার্ক বা ফোনের মতো থিম এবং স্পষ্ট দৃশ্যমানতার জন্য হাই-কনট্রাস্ট।',
        '৩. সহায়তা, নমুনা বাড়ি ও রিসেট: যেকোনো সময় টিউটোরিয়াল চালু করুন বা নমুনা বাড়ি দেখে নিন।',
      ],
      subsections: [
        {
          title: 'ভাষা, থিম, অফলাইন ইনস্টল ও টিউটোরিয়াল',
          body: 'সেটিংস → ভাষা ও প্রদর্শনী অংশ থেকে লেখা ও রঙ পরিষ্কার করে নিন, অথবা হোম স্ক্রিনে ইনস্টল করে পুরো স্ক্রিনে অফলাইন অ্যাপের মতো ব্যবহার করুন।',
          steps: [
            'অ্যাপ ইনস্টল বাটনে চাপ দিয়ে (বা আইফোনে Share → Add to Home Screen) ফোনে শর্টকাট যোগ করুন।',
            'আপনার দ্রুত শুরু গাইড ও বিস্তারিত গাইডের অগ্রগতি কেবল এই ডিভাইসেই সংরক্ষিত থাকে এবং ব্যাকআপ ফাইলে যুক্ত হয় না।',
          ],
        },
      ],
    },
  ],
};
