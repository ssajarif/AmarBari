import type { Language } from '../types/ledger';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

export function formatNumber(
  value: number | string,
  banglaNumerals: boolean
): string {
  const str = String(value);
  return banglaNumerals ? toBanglaDigits(str) : str;
}

export function formatTaka(
  amount: number,
  banglaNumerals: boolean
): string {
  const whole = Math.round(amount);
  const absFormatted = Math.abs(whole).toLocaleString('en-IN');
  const sign = whole < 0 ? '-' : '';
  const text = `${sign}৳\u00A0${absFormatted}`;
  return banglaNumerals ? toBanglaDigits(text) : text;
}

export function formatDateDDMMYYYY(
  isoDate: string | undefined,
  banglaNumerals: boolean
): string {
  if (!isoDate) return '—';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  const formatted = `${parts[2]}/${parts[1]}/${parts[0]}`;
  return banglaNumerals ? toBanglaDigits(formatted) : formatted;
}

export function formatDateTimeDDMMYYYY(
  isoTimestamp: string | null | undefined,
  banglaNumerals: boolean
): string {
  if (!isoTimestamp) return '—';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const text = `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  return banglaNumerals ? toBanglaDigits(text) : text;
}

const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const MONTHS_BN = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const SHORT_MONTHS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const SHORT_MONTHS_BN = [
  'জানু',
  'ফেব্রু',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টে',
  'অক্টো',
  'নভে',
  'ডিসে',
];

export function getMonthOptions(lang: Language): Array<{ value: string; label: string }> {
  const list = lang === 'bn' ? MONTHS_BN : MONTHS_EN;
  return list.map((label, idx) => ({
    value: String(idx + 1).padStart(2, '0'),
    label,
  }));
}

export function formatMonthLabel(
  monthKey: string,
  lang: Language,
  banglaNumerals: boolean
): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIndex = Number(mStr) - 1;
  const monthName =
    lang === 'bn'
      ? MONTHS_BN[mIndex] || mStr
      : MONTHS_EN[mIndex] || mStr;
  const year = banglaNumerals ? toBanglaDigits(yStr) : yStr;
  return `${monthName} ${year}`;
}

export function formatShortMonthLabel(
  monthKey: string,
  lang: Language,
  banglaNumerals: boolean
): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIndex = Number(mStr) - 1;
  const monthName =
    lang === 'bn'
      ? SHORT_MONTHS_BN[mIndex] || mStr
      : SHORT_MONTHS_EN[mIndex] || mStr;
  const shortYear = yStr.slice(-2);
  const year = banglaNumerals ? toBanglaDigits(shortYear) : shortYear;
  return `${monthName} ${year}`;
}

export const STRINGS = {
  en: {
    appName: 'Amar Bari',
    appSubtitle: 'Building Rent & Utility Book',
    navUnits: 'Units',
    navMonthly: 'Monthly',
    navDashboard: 'Dashboard',
    navSettings: 'Settings',

    // Offline & Install
    offlineNote: 'Offline Mode — Saved on your phone',
    installApp: 'Install App',
    installIosTitle: 'Install on iPhone / iPad',
    installIosSteps: '1. Tap the Share button at the bottom.\n2. Tap "Add to Home Screen".',

    // Setup Wizard
    setupWelcome: 'Welcome to Amar Bari',
    setupIntro: 'Keep all your apartment rent and utility records safely on your phone—works without internet.',
    setupStepOf: 'Step',
    of: 'of',
    chooseLanguage: 'Choose your language',
    english: 'English',
    bangla: 'বাংলা (Bangla)',
    useBanglaNumerals: 'Use Bangla numbers (০, ১, ২...)',
    optionalPinHeading: 'Protect with a 4-digit PIN (optional)',
    optionalPinHint: 'You can add or change this anytime in Settings.',
    pinPlaceholder: 'Enter 4 digits (leave empty to skip)',
    enablePinToggle: 'Turn on 4-digit PIN lock',
    enableFingerprintToggle: 'Also allow fingerprint / face unlock',
    nextStep: 'Next',
    back: 'Back',
    finishSetup: 'Finish & Start',

    buildingDetailsHeading: 'Your Building Details',
    buildingDetailsHint: 'Start with one building. You can add more buildings later in Settings.',
    buildingNameLabel: 'Building / Property Name',
    buildingNamePlaceholder: 'e.g. Shapla Bhaban',
    buildingAddressLabel: 'Building Address',
    buildingAddressPlaceholder: 'e.g. House 14, Road 6, Dhanmondi, Dhaka',
    importBackupHeading: 'Already have a backup file?',
    importBackupHint: 'Restore your building, units, tenants, and payment records from a saved .json file.',

    unitsSetupHeading: 'Add Your Apartment Units',
    unitsSetupHint: 'Quickly generate unit names or add them one by one.',
    quickGeneratorTitle: 'Quick unit name generator',
    letterFrom: 'Units from',
    letterTo: 'to',
    floorFrom: 'Floors from',
    floorTo: 'to',
    generateUnitsBtn: 'Create unit list',
    orAddCount: 'Or add number of units',
    unitCountLabel: 'How many units?',
    createNumberedBtn: 'Make numbered units',
    unitNamesListTitle: 'Your unit names (tap to edit)',
    addOneMoreUnit: 'Add one more unit',
    loadSampleQuickly: 'Or load a 6-unit sample building to try',

    // Units Grid
    gridPerRow: 'Per row:',
    decreasePerRow: 'Decrease per row',
    increasePerRow: 'Increase per row',
    gridSmallNote: 'Note: 5 or more per row may look small on a phone screen.',
    monthLabel: 'Month',
    yearLabel: 'Year',
    currentMonthBtn: 'Current month',
    vacant: 'Vacant',
    addTenantBtn: 'Add tenant',
    addUnitBtn: 'Add unit',
    manageUnitsBtn: 'Manage units',
    doneManagingBtn: 'Done',
    hideUnitBtn: 'Hide unit',
    showHiddenUnits: 'Show hidden units',
    unhideUnitBtn: 'Show unit again',
    deleteUnitBtn: 'Remove unit',
    renameUnitBtn: 'Rename',
    unitHasHistoryNote: 'This unit has payment records, so it can only be hidden (not deleted).',
    confirmDeleteUnit: 'Remove unit "{name}"? You can undo right after.',
    confirmHideUnit: 'Hide unit "{name}" from the grid? Past records stay safe.',
    unitNameLabel: 'Unit Name',

    // Statuses
    paid: 'Paid',
    partlyPaid: 'Partly paid',
    unpaid: 'Unpaid',

    // Tenant & Lease
    tenantDetailsTitle: 'Tenant & Unit Details',
    tenantName: 'Tenant Full Name',
    phoneNumber: 'Phone Number',
    nidNumber: 'National ID (NID)',
    showNid: 'Show NID',
    hideNid: 'Hide NID',
    permanentAddress: 'Permanent Address',
    editTenant: 'Edit tenant info',

    leaseSection: 'Lease & Deposit',
    leaseStartDate: 'Lease Start Date (required)',
    leaseEndDate: 'Lease End Date (optional)',
    trackingStartMonth: 'Start tracking bills from month',
    trackingStartHint: 'If the tenant moved in long ago, pick the month you want to start recording here.',
    openingBalanceLabel: 'Opening balance before start month',
    openingNone: 'No old dues or advance',
    openingDues: 'Previous unpaid dues',
    openingAdvance: 'Advance credit already paid',
    openingAmountLabel: 'Opening amount (৳)',
    securityDeposit: 'Security Deposit (৳)',
    depositDate: 'Deposit Received Date',

    monthlyTermsSection: 'Monthly Rent & Utilities',
    rent: 'Monthly Rent',
    water: 'Water Bill',
    electricity: 'Electricity Bill',
    gas: 'Gas Bill',
    cleaner: 'Cleaner / Service',
    others: 'Other Charges',
    totalMonthlyBill: 'Monthly Total',
    changeRentBtn: 'Change rent / utilities',
    termsHistoryTitle: 'Rent change history',
    effectiveFromMonth: 'From which month does the new amount apply?',
    effectiveFromHint: 'Past months before this will never change.',
    saveNewTerms: 'Save new amount',

    addTenantStep1: 'Step 1: Tenant Information',
    addTenantStep2: 'Step 2: Lease & Opening Balance',
    addTenantStep3: 'Step 3: Monthly Rent & Utilities',
    saveTenantBtn: 'Save Tenant',

    // Monthly View & Payments
    previousMonth: 'Previous',
    nextMonth: 'Next',
    occupiedUnitsCount: 'Occupied units',
    noOccupiedUnits: 'No occupied units in this month.',
    previousDues: 'Previous dues',
    advanceCredit: 'Advance credit',
    thisMonthBill: 'This month bill',
    totalDue: 'Total due',
    paidAmount: 'Paid',
    remainingAmount: 'Left to pay',
    advanceCarried: 'Advance for next month',

    addPaymentBtn: 'Add payment',
    editPaymentBtn: 'Edit',
    deletePaymentBtn: 'Delete',
    paymentAmountLabel: 'Amount Received (৳)',
    paymentDateLabel: 'Payment Date',
    paymentNoteLabel: 'Short Note (optional)',
    paymentNotePlaceholder: 'e.g. Cash or bKash',
    savePaymentBtn: 'Save Payment',
    updatePaymentBtn: 'Update Payment',
    paymentsThisMonth: 'Payments recorded this month',
    noPaymentsYet: 'No payments recorded for this month yet.',
    adjustChargesToggle: "Adjust this month's charges (e.g. electricity)",
    adjustedTag: 'Adjusted for this month',
    adjustmentNoteLabel: 'Reason for adjustment (optional)',
    saveAdjustedCharges: 'Save adjusted charges',
    resetAdjustedCharges: 'Use regular monthly amount',
    confirmDeletePayment: 'Delete this payment of {amount}?',

    // Dashboard
    dashboardTitle: 'Monthly Summary',
    collectionProgress: 'Collected this month',
    totalPending: 'Still pending',
    totalPreviousDuesAll: 'Total previous dues (all units)',
    ytdCollected: 'Collected this year (to date)',
    unitStatusBreakdown: 'Units by status',
    unpaidUnitsHeading: 'Units with pending rent this month',
    allPaidMessage: 'All occupied units are fully paid for this month.',
    tapToRecord: 'Tap a unit to record payment',

    // Settings & Backup
    languageDisplaySection: 'Language & Display',
    themeModeLabel: 'Color theme',
    themeLight: 'Light (Warm Cream)',
    themeDark: 'Dark',
    themeSystem: 'Follow phone setting',
    highContrastToggle: 'High-contrast mode (extra bold borders & text)',
    securitySection: 'App Lock & Privacy',
    pinLockStatusOn: '4-digit PIN lock is ON',
    pinLockStatusOff: 'App lock is OFF',
    setPinBtn: 'Set 4-digit PIN',
    changePinBtn: 'Change PIN',
    removePinBtn: 'Turn off PIN lock',
    enterNewPin: 'Enter a new 4-digit PIN',
    confirmNewPin: 'Enter the 4-digit PIN again',
    pinMismatch: 'PINs did not match. Please try again.',
    pinSaved: '4-digit PIN saved.',
    autoLockLabel: 'Lock automatically after leaving app',
    autoLockImmediate: 'Immediately',
    autoLock1Min: 'After 1 minute',
    autoLock5Min: 'After 5 minutes',
    autoLock15Min: 'After 15 minutes',
    autoLockNever: 'Never',
    fingerprintStatusUnsupported: 'Fingerprint unlock is not available in this browser. Your 4-digit PIN works everywhere.',
    fingerprintRegisterBtn: 'Turn on fingerprint / face unlock',
    fingerprintDisableBtn: 'Turn off fingerprint unlock',

    backupSection: 'Backup & Safety',
    lastBackupFileLabel: 'Last saved backup file',
    neverSaved: 'Not saved yet',
    saveBackupFileBtn: 'Save backup file',
    restoreBackupFileBtn: 'Restore from backup file',
    weeklyBackupReminderTitle: 'Keep a safe copy of your records',
    weeklyBackupReminderBody: 'Your records stay on this phone. Save a backup file once a week so nothing is ever lost.',
    restoreDailyTitle: 'Restore from a previous day',
    restoreDailyHint: 'The app quietly saves a daily copy (last 7 days) and before major deletions.',
    restoreThisCopyBtn: 'Restore this copy',
    confirmRestoreBackup: 'Replace current records with this backup? A safety copy of your current data will be saved first.',
    backupSavedSuccess: 'Backup file downloaded safely.',
    backupRestoredSuccess: 'Records restored successfully.',
    invalidBackupFile: 'This file is not a valid Amar Bari backup.',

    // Phase 3: Google Drive Backup
    driveSectionTitle: 'Google Drive Backup (Optional)',
    drivePrivacyNote: 'Saved privately inside Amar Bari\'s hidden folder on your own Google Drive. The app cannot see any of your personal Drive files.',
    lastDriveBackupLabel: 'Last Google Drive backup',
    signInWithGoogle: 'Sign in with Google',
    signingInWithGoogle: 'Signing in...',
    signedInAs: 'Signed in as',
    signOutGoogleBtn: 'Sign out',
    backupToDriveBtn: 'Back up to Google Drive now',
    backingUpToDrive: 'Saving to Google Drive...',
    driveBackupSuccess: 'Backup saved safely to your Google Drive.',
    driveBackupsListTitle: 'Saved Google Drive backups',
    refreshDriveListBtn: 'Refresh list',
    loadingDriveBackups: 'Checking Google Drive...',
    noDriveBackupsYet: 'No Amar Bari backups found on this Google Drive yet.',
    restoreFromDriveBtn: 'Restore',
    deleteDriveBackupBtn: 'Delete',
    confirmDeleteDriveBackup: 'Delete backup "{name}" from your Google Drive? This cannot be undone.',
    driveDeleteSuccess: 'Backup removed from Google Drive.',
    driveOfflineNotice: 'Connect to the internet to back up or restore using Google Drive.',
    driveSessionExpired: 'Please sign in with Google again to continue.',
    driveApiDisabledError: 'Google Drive API is not enabled for this app project yet. Enable "Google Drive API" in Google Cloud Console → APIs & Services → Library.',
    drivePermissionMissingError: 'Google Drive permission was not granted. Please sign in again and tick the Google Drive permission checkbox.',
    driveErrorGeneric: 'Could not reach Google Drive right now. Please try again.',
    driveSetupRestoreTitle: 'Or restore from Google Drive',
    driveSetupRestoreHint: 'If you saved a backup to your Google Drive before, sign in to bring it back.',

    // Phase 3: Multiple Buildings
    buildingsSectionTitle: 'My Buildings',
    buildingsSectionHint: 'Manage your buildings and switch between them anytime.',
    switchBuildingLabel: 'Switch building',
    activeBuildingTag: 'Active',
    switchToBuildingBtn: 'Switch to this',
    addBuildingBtn: 'Add new building',
    saveBuildingBtn: 'Save building',
    initialUnitsCountLabel: 'Start with how many units? (0 to add later)',
    unitsCountTag: 'units',
    deleteBuildingBtn: 'Delete',
    confirmDeleteBuilding: 'Delete building "{name}" along with all its units and payment records? A safety copy will be saved first.',
    buildingAddedSuccess: 'New building added and opened.',
    buildingUpdatedSuccess: 'Building details updated.',
    buildingDeletedSuccess: 'Building removed.',

    sampleAndResetSection: 'Testing & Reset',
    loadSampleBtn: 'Load sample building (6 units)',
    confirmLoadSample: 'Replace current data with a 6-unit sample building to test?',
    resetAppBtn: 'Erase all data & start fresh',
    confirmResetApp: 'Erase ALL buildings, units, tenants, and payments? This cannot be undone.',

    privacyTitle: 'Privacy Promise',
    privacyBody: 'All tenant names, National ID numbers, addresses, and payment records stay strictly on your own phone. Nothing is uploaded to any server, and tenants are never contacted automatically.',
    privacyPolicyLink: 'Privacy Policy',
    appOverviewShort: 'Amar Bari is an offline-first rent, utility, and tenant ledger for landlords in Bangladesh. Works offline on your phone with optional encrypted-private Google Drive backup.',

    // Lock Screen
    lockTitle: 'Amar Bari is Locked',
    lockSubtitle: 'Enter your 4-digit PIN to open',
    wrongPin: 'Wrong PIN. Please try again.',
    pinCooldownWait: 'Wrong PIN. Wait {seconds}s before trying again.',
    pinLockoutWait: 'Too many wrong PIN attempts. Locked for {seconds}s.',
    pinCredentialMalformed: 'Saved PIN data is invalid and cannot be verified.',
    pinVerifying: 'Checking PIN...',
    pinCryptoUnsupported: 'PIN lock requires a secure browser connection (HTTPS).',
    unlockWithFingerprint: 'Unlock with Fingerprint / Face',
    clearPin: 'Clear',
    backspace: 'Back',

    // Common
    save: 'Save',
    cancel: 'Cancel',
    confirm: 'Confirm',
    close: 'Close',
    undo: 'Undo',
    deletedNotice: 'Removed.',
    requiredField: 'Please fill this in',
    optional: 'optional',
    goBack: 'Back',
    saveAndContinue: 'Save & Continue',
    edit: 'Edit',
    viewDetails: 'View Details',

    // Phase 2: Photos
    tenantPhoto: 'Tenant Photo',
    receiptPhotos: 'Receipt Photos',
    takePhoto: 'Take photo',
    chooseFromGallery: 'Choose from gallery',
    removePhoto: 'Remove photo',
    photoPrivacyHint: 'Camera and gallery only open when you tap here. Photos are shrunk and stay on your phone.',
    compressingPhoto: 'Shrinking photo...',
    viewPhoto: 'View photo',

    // Phase 2: Call / WhatsApp / SMS
    callTenant: 'Call',
    whatsappTenant: 'WhatsApp',
    smsTenant: 'SMS',

    // Phase 2: Close Lease & Past Tenants
    closeLeaseBtn: 'Close lease',
    closeLeaseTitle: 'Close Lease & Move Out',
    closeLeaseExplain: 'After closing, this unit becomes vacant and the tenant record is saved safely under Past tenants (view-only).',
    moveOutDateLabel: 'Move-out Date',
    depositSettlementLabel: 'Security Deposit Settlement',
    depositHeld: 'Kept / Not returned',
    depositReturned: 'Returned in full',
    depositPartial: 'Partly deducted & returned',
    depositReturnedAmount: 'Amount Returned (৳)',
    depositReturnDate: 'Return Date',
    depositNoteLabel: 'Short Note (optional)',
    depositNotePlaceholder: 'e.g. Deducted 2,000 for painting',
    confirmCloseLease: 'Close this lease and mark unit "{name}" as Vacant?',
    pastTenantsBtn: 'Past tenants',
    pastTenantsTitle: 'Past Tenants History',
    noPastTenants: 'No past tenants recorded for this unit yet.',
    readOnlyNotice: 'View-only past record',
    paymentHistoryTitle: 'Payment History',

    // Phase 2: Receipts & Reports
    receiptBtn: 'Receipt',
    receiptTitle: 'Rent Money Receipt',
    billBreakdownTitle: 'Bill Breakdown',
    shareReceiptBtn: 'Share receipt image (WhatsApp / Apps)',
    downloadReceiptBtn: 'Save receipt image',
    printPdfBtn: 'Save as PDF / Print',
    sendReceiptTextWhatsapp: 'Send text on WhatsApp',
    sendToTenantWhatsapp: 'Send directly to {name} on WhatsApp',
    sendWhatsappPickContact: 'Send on WhatsApp (choose contact)',
    addPhoneForDirectWhatsapp: 'Save a phone number for this tenant to open their WhatsApp directly.',
    receiptsLogTitle: 'Money Receipts Log',
    noReceiptsThisMonth: 'No payments recorded for this month yet.',
    reportsExportTitle: 'Reports & Export',
    exportMonthlyCsv: 'Monthly Excel (CSV)',
    exportMonthlyPdf: 'Monthly Report (PDF)',
    exportYearlyCsv: 'Yearly Excel (CSV)',
    exportYearlyPdf: 'Yearly Report (PDF)',
    yearlySummaryTitle: 'Yearly Summary Report',
    monthlySummaryTitle: 'Monthly Summary Report',
    photosCountLabel: 'photos',
  },
  bn: {
    appName: 'আমার বাড়ি',
    appSubtitle: 'বাড়ি ভাড়া ও বিল হিসাব খাতা',
    navUnits: 'ইউনিট',
    navMonthly: 'মাসিক',
    navDashboard: 'হিসাব',
    navSettings: 'সেটিংস',

    offlineNote: 'অফলাইন মোড — ফোনে সংরক্ষিত',
    installApp: 'অ্যাপ ইনস্টল করুন',
    installIosTitle: 'আইফোনে ইনস্টল করুন',
    installIosSteps: '১. নিচে Share বাটনে চাপ দিন।\n২. "Add to Home Screen" বেছে নিন।',

    setupWelcome: 'আমার বাড়িতে স্বাগতম',
    setupIntro: 'ইন্টারনেট ছাড়াই আপনার ফোনে সব ভাড়াটিয়া, ভাড়া ও বিলের হিসাব নিরাপদে রাখুন।',
    setupStepOf: 'ধাপ',
    of: 'এর',
    chooseLanguage: 'ভাষা নির্বাচন করুন',
    english: 'English (ইংরেজি)',
    bangla: 'বাংলা',
    useBanglaNumerals: 'বাংলা সংখ্যা ব্যবহার করুন (০, ১, ২...)',
    optionalPinHeading: '৪ সংখ্যার পিন লক দিন (ঐচ্ছিক)',
    optionalPinHint: 'সেটিংস থেকে যেকোনো সময় পরিবর্তন বা বন্ধ করতে পারবেন।',
    pinPlaceholder: '৪টি সংখ্যা লিখুন (না চাইলে খালি রাখুন)',
    enablePinToggle: '৪ সংখ্যার পিন লক চালু করুন',
    enableFingerprintToggle: 'ফিঙ্গারপ্রিন্ট / ফেস লকও চালু করুন',
    nextStep: 'পরবর্তী',
    back: 'পিছনে',
    finishSetup: 'সম্পন্ন ও শুরু করুন',

    buildingDetailsHeading: 'বাড়ির তথ্য দিন',
    buildingDetailsHint: 'একটি বাড়ি দিয়ে শুরু করুন। পরে সেটিংস থেকে আরও বাড়ি যোগ করতে পারবেন।',
    buildingNameLabel: 'বাড়ি / ভবনের নাম',
    buildingNamePlaceholder: 'যেমন: শাপলা ভবন',
    buildingAddressLabel: 'বাড়ির ঠিকানা',
    buildingAddressPlaceholder: 'যেমন: বাড়ি ১৪, রোড ৬, ধানমন্ডি, ঢাকা',
    importBackupHeading: 'আগের ব্যাকআপ ফাইল আছে?',
    importBackupHint: 'আগে সেভ করা .json ব্যাকআপ ফাইল থেকে আপনার বাড়ি, ইউনিট, ভাড়াটিয়া ও হিসাব ফিরিয়ে আনুন।',

    unitsSetupHeading: 'ইউনিট বা ফ্ল্যাট যোগ করুন',
    unitsSetupHint: 'দ্রুত ইউনিটের নাম তৈরি করুন অথবা এক এক করে যোগ করুন।',
    quickGeneratorTitle: 'দ্রুত ইউনিট তৈরি করুন',
    letterFrom: 'ইউনিট অক্ষর',
    letterTo: 'থেকে',
    floorFrom: 'তলা',
    floorTo: 'থেকে',
    generateUnitsBtn: 'ইউনিট তালিকা তৈরি করুন',
    orAddCount: 'অথবা মোট সংখ্যা লিখুন',
    unitCountLabel: 'কয়টি ইউনিট?',
    createNumberedBtn: 'নম্বর অনুযায়ী তৈরি করুন',
    unitNamesListTitle: 'ইউনিটের নামসমূহ (বদলাতে চাপ দিন)',
    addOneMoreUnit: 'আরও একটি ইউনিট যোগ করুন',
    loadSampleQuickly: 'অথবা পরীক্ষা করতে ৬ ইউনিটের নমুনা বাড়ি চালু করুন',

    gridPerRow: 'প্রতি সারিতে:',
    decreasePerRow: 'প্রতি সারিতে কমান',
    increasePerRow: 'প্রতি সারিতে বাড়ান',
    gridSmallNote: 'নোট: ফোনে প্রতি সারিতে ৫ বা তার বেশি দিলে লেখা ছোট দেখাতে পারে।',
    monthLabel: 'মাস',
    yearLabel: 'বছর',
    currentMonthBtn: 'চলতি মাস',
    vacant: 'খালি',
    addTenantBtn: 'ভাড়াটিয়া যোগ করুন',
    addUnitBtn: 'নতুন ইউনিট',
    manageUnitsBtn: 'ইউনিট সাজান',
    doneManagingBtn: 'সম্পন্ন',
    hideUnitBtn: 'ইউনিট লুকান',
    showHiddenUnits: 'লুকানো ইউনিট দেখুন',
    unhideUnitBtn: 'আবার দেখান',
    deleteUnitBtn: 'বাদ দিন',
    renameUnitBtn: 'নাম বদলান',
    unitHasHistoryNote: 'এই ইউনিটে ভাড়ার হিসাব আছে, তাই মুছে ফেলা যাবে না—শুধু লুকিয়ে রাখা যাবে।',
    confirmDeleteUnit: '"{name}" ইউনিটটি বাদ দেবেন? চাইলে সাথে সাথে Undo করতে পারবেন।',
    confirmHideUnit: '"{name}" ইউনিটটি তালিকা থেকে লুকাবেন? পুরনো হিসাব নিরাপদ থাকবে।',
    unitNameLabel: 'ইউনিটের নাম',

    paid: 'পরিশোধিত',
    partlyPaid: 'আংশিক',
    unpaid: 'বাকি',

    tenantDetailsTitle: 'ভাড়াটিয়া ও ইউনিটের তথ্য',
    tenantName: 'ভাড়াটিয়ার নাম',
    phoneNumber: 'মোবাইল নম্বর',
    nidNumber: 'জাতীয় পরিচয়পত্র (NID)',
    showNid: 'NID দেখুন',
    hideNid: 'লুকান',
    permanentAddress: 'স্থায়ী ঠিকানা',
    editTenant: 'তথ্য পরিবর্তন করুন',

    leaseSection: 'ভাড়ার চুক্তি ও জামানত',
    leaseStartDate: 'ভাড়া শুরুর তারিখ (আবশ্যক)',
    leaseEndDate: 'শেষ হওয়ার তারিখ (ঐচ্ছিক)',
    trackingStartMonth: 'কোন মাস থেকে হিসাব শুরু হবে?',
    trackingStartHint: 'অনেক আগে উঠে থাকলে যে মাস থেকে এই অ্যাপে হিসাব রাখতে চান তা দিন।',
    openingBalanceLabel: 'শুরুর মাসের আগের বকেয়া বা অগ্রিম',
    openingNone: 'আগের কোনো বকেয়া বা অগ্রিম নেই',
    openingDues: 'আগের বকেয়া বাকি আছে',
    openingAdvance: 'আগের অগ্রিম জমা আছে',
    openingAmountLabel: 'টাকার পরিমাণ (৳)',
    securityDeposit: 'জামানত / অ্যাডভান্স (৳)',
    depositDate: 'জামানত নেওয়ার তারিখ',

    monthlyTermsSection: 'মাসিক ভাড়া ও অন্যান্য বিল',
    rent: 'মাসিক ভাড়া',
    water: 'পানির বিল',
    electricity: 'বিদ্যুৎ বিল',
    gas: 'গ্যাস বিল',
    cleaner: 'পরিচ্ছন্নতা / সার্ভিস',
    others: 'অন্যান্য খরচ',
    totalMonthlyBill: 'মোট মাসিক বিল',
    changeRentBtn: 'ভাড়া / বিল পরিবর্তন করুন',
    termsHistoryTitle: 'ভাড়া পরিবর্তনের ইতিহাস',
    effectiveFromMonth: 'কোন মাস থেকে নতুন ভাড়া কার্যকর হবে?',
    effectiveFromHint: 'এর আগের মাসগুলোর হিসাব কখনো পরিবর্তন হবে না।',
    saveNewTerms: 'নতুন হিসাব সংরক্ষণ করুন',

    addTenantStep1: 'ধাপ ১: ভাড়াটিয়ার তথ্য',
    addTenantStep2: 'ধাপ ২: তারিখ ও আগের হিসাব',
    addTenantStep3: 'ধাপ ৩: মাসিক ভাড়া ও বিল',
    saveTenantBtn: 'ভাড়াটিয়া সংরক্ষণ করুন',

    previousMonth: 'আগের মাস',
    nextMonth: 'পরের মাস',
    occupiedUnitsCount: 'ভাড়া থাকা ইউনিট',
    noOccupiedUnits: 'এই মাসে কোনো ভাড়াটিয়া নেই।',
    previousDues: 'আগের বকেয়া',
    advanceCredit: 'আগের অগ্রিম',
    thisMonthBill: 'এই মাসের বিল',
    totalDue: 'মোট পাওনা',
    paidAmount: 'জমা হয়েছে',
    remainingAmount: 'বাকি আছে',
    advanceCarried: 'পরের মাসের অগ্রিম',

    addPaymentBtn: 'টাকা জমা নিন',
    editPaymentBtn: 'পরিবর্তন',
    deletePaymentBtn: 'মুছুন',
    paymentAmountLabel: 'জমা পাওয়া টাকা (৳)',
    paymentDateLabel: 'জমার তারিখ',
    paymentNoteLabel: 'ছোট নোট (ঐচ্ছিক)',
    paymentNotePlaceholder: 'যেমন: নগদ বা বিকাশ',
    savePaymentBtn: 'জমা সংরক্ষণ করুন',
    updatePaymentBtn: 'তথ্য আপডেট করুন',
    paymentsThisMonth: 'এই মাসে জমা নেওয়া টাকা',
    noPaymentsYet: 'এই মাসে এখনো কোনো টাকা জমা হয়নি।',
    adjustChargesToggle: 'শুধু এই মাসের বিল পরিবর্তন করুন (যেমন: বিদ্যুৎ)',
    adjustedTag: 'এই মাসের জন্য পরিবর্তিত',
    adjustmentNoteLabel: 'পরিবর্তনের কারণ (ঐচ্ছিক)',
    saveAdjustedCharges: 'এই মাসের বিল সেভ করুন',
    resetAdjustedCharges: 'স্বাভাবিক মাসিক বিলে ফিরুন',
    confirmDeletePayment: '{amount} টাকার এই জমাটি মুছে ফেলবেন?',

    dashboardTitle: 'মাসিক সারসংক্ষেপ',
    collectionProgress: 'এই মাসে আদায়',
    totalPending: 'এখনো বাকি',
    totalPreviousDuesAll: 'সকল ইউনিটের আগের বকেয়া',
    ytdCollected: 'এই বছরে মোট আদায়',
    unitStatusBreakdown: 'ইউনিটের অবস্থা',
    unpaidUnitsHeading: 'যে ইউনিটগুলোতে এখনো টাকা বাকি',
    allPaidMessage: 'এই মাসের সব ভাড়া সম্পূর্ণ পরিশোধ হয়েছে।',
    tapToRecord: 'টাকা জমা নিতে ইউনিটে চাপ দিন',

    languageDisplaySection: 'ভাষা ও পর্দার ধরন',
    themeModeLabel: 'রঙের ধরন (থিম)',
    themeLight: 'হালকা (ক্রিম)',
    themeDark: 'ডার্ক (কালো)',
    themeSystem: 'ফোনের সেটিংস অনুযায়ী',
    highContrastToggle: 'হাই-কনট্রাস্ট মোড (গাঢ় বর্ডার ও স্পষ্ট লেখা)',
    securitySection: 'অ্যাপ লক ও গোপনীয়তা',
    pinLockStatusOn: '৪ সংখ্যার পিন লক চালু আছে',
    pinLockStatusOff: 'অ্যাপ লক বন্ধ আছে',
    setPinBtn: '৪ সংখ্যার পিন সেট করুন',
    changePinBtn: 'পিন পরিবর্তন করুন',
    removePinBtn: 'পিন লক বন্ধ করুন',
    enterNewPin: 'নতুন ৪ সংখ্যার পিন লিখুন',
    confirmNewPin: 'আবার একই ৪ সংখ্যার পিন লিখুন',
    pinMismatch: 'পিন দুটি মেলেনি। আবার চেষ্টা করুন।',
    pinSaved: '৪ সংখ্যার পিন সংরক্ষিত হয়েছে।',
    autoLockLabel: 'অ্যাপ থেকে বের হলে কতক্ষণ পর লক হবে',
    autoLockImmediate: 'সাথে সাথে',
    autoLock1Min: '১ মিনিট পর',
    autoLock5Min: '৫ মিনিট পর',
    autoLock15Min: '১৫ মিনিট পর',
    autoLockNever: 'কখনো না',
    fingerprintStatusUnsupported: 'এই ব্রাউজারে ফিঙ্গারপ্রিন্ট লক সুবিধা নেই। আপনার ৪ সংখ্যার পিন সবসময় কাজ করবে।',
    fingerprintRegisterBtn: 'ফিঙ্গারপ্রিন্ট / ফেস লক চালু করুন',
    fingerprintDisableBtn: 'ফিঙ্গারপ্রিন্ট লক বন্ধ করুন',

    backupSection: 'ব্যাকআপ ও নিরাপত্তা',
    lastBackupFileLabel: 'সর্বশেষ ব্যাকআপ ফাইল সংরক্ষণ',
    neverSaved: 'এখনো সংরক্ষণ করা হয়নি',
    saveBackupFileBtn: 'ব্যাকআপ ফাইল সেভ করুন',
    restoreBackupFileBtn: 'ব্যাকআপ ফাইল থেকে ফিরিয়ে আনুন',
    weeklyBackupReminderTitle: 'আপনার হিসাবের একটি কপি নিরাপদে রাখুন',
    weeklyBackupReminderBody: 'সব তথ্য আপনার ফোনেই থাকে। কোনো তথ্য যেন না হারায় তাই সপ্তাহে একবার ব্যাকআপ ফাইল সেভ করুন।',
    restoreDailyTitle: 'আগের দিনের কপি ফিরিয়ে আনুন',
    restoreDailyHint: 'অ্যাপ প্রতিদিন একটি করে কপি (শেষ ৭ দিন) এবং কোনো কিছু মোছার আগে স্বয়ংক্রিয় কপি রাখে।',
    restoreThisCopyBtn: 'এই কপিটি ফিরিয়ে আনুন',
    confirmRestoreBackup: 'বর্তমান হিসাবের বদলে এই ব্যাকআপটি বসাবেন? তার আগে বর্তমান তথ্যের একটি কপি সেভ রাখা হবে।',
    backupSavedSuccess: 'ব্যাকআপ ফাইল ডাউনলোড হয়েছে।',
    backupRestoredSuccess: 'তথ্য সফলভাবে ফিরে এসেছে।',
    invalidBackupFile: 'এটি সঠিক আমার বাড়ি ব্যাকআপ ফাইল নয়।',

    driveSectionTitle: 'গুগল ড্রাইভ ব্যাকআপ (ঐচ্ছিক)',
    drivePrivacyNote: 'ব্যাকআপটি শুধু আপনার নিজের গুগল ড্রাইভে এই অ্যাপের গোপন ফোল্ডারে থাকে। আপনার ড্রাইভের অন্য কোনো ফাইল অ্যাপ দেখতে পায় না।',
    lastDriveBackupLabel: 'সর্বশেষ গুগল ড্রাইভ ব্যাকআপ',
    signInWithGoogle: 'Sign in with Google',
    signingInWithGoogle: 'সাইন ইন হচ্ছে...',
    signedInAs: 'সাইন ইন করা আছে',
    signOutGoogleBtn: 'সাইন আউট',
    backupToDriveBtn: 'এখনই গুগল ড্রাইভে ব্যাকআপ রাখুন',
    backingUpToDrive: 'গুগল ড্রাইভে সেভ হচ্ছে...',
    driveBackupSuccess: 'গুগল ড্রাইভে নিরাপদে ব্যাকআপ সেভ হয়েছে।',
    driveBackupsListTitle: 'গুগল ড্রাইভে থাকা ব্যাকআপসমূহ',
    refreshDriveListBtn: 'তালিকা রিফ্রেশ করুন',
    loadingDriveBackups: 'গুগল ড্রাইভ দেখা হচ্ছে...',
    noDriveBackupsYet: 'এই গুগল ড্রাইভে এখনো কোনো আমার বাড়ি ব্যাকআপ নেই।',
    restoreFromDriveBtn: 'ফিরিয়ে আনুন',
    deleteDriveBackupBtn: 'মুছুন',
    confirmDeleteDriveBackup: 'আপনার গুগল ড্রাইভ থেকে "{name}" ব্যাকআপটি মুছে ফেলবেন? এটি আর ফেরানো যাবে না।',
    driveDeleteSuccess: 'গুগল ড্রাইভ থেকে ব্যাকআপ মুছে ফেলা হয়েছে।',
    driveOfflineNotice: 'গুগল ড্রাইভ ব্যাকআপ ব্যবহার করতে ইন্টারনেট সংযোগ চালু করুন।',
    driveSessionExpired: 'চালিয়ে যেতে অনুগ্রহ করে আবার গুগল দিয়ে সাইন ইন করুন।',
    driveApiDisabledError: 'এই অ্যাপ প্রজেক্টের জন্য Google Drive API এখনো চালু করা হয়নি। Google Cloud Console → APIs & Services → Library থেকে "Google Drive API" চালু করুন।',
    drivePermissionMissingError: 'গুগল ড্রাইভের অনুমতি দেওয়া হয়নি। অনুগ্রহ করে আবার সাইন ইন করে গুগল ড্রাইভের টিক বক্সে টিক দিন।',
    driveErrorGeneric: 'এই মুহূর্তে গুগল ড্রাইভের সাথে সংযোগ করা যাচ্ছে না। আবার চেষ্টা করুন।',
    driveSetupRestoreTitle: 'অথবা গুগল ড্রাইভ থেকে ফিরিয়ে আনুন',
    driveSetupRestoreHint: 'আগে গুগল ড্রাইভে ব্যাকআপ রেখে থাকলে সাইন ইন করে সব তথ্য ফিরিয়ে আনুন।',

    buildingsSectionTitle: 'আমার বাড়িসমূহ',
    buildingsSectionHint: 'একাধিক বাড়ি যোগ করুন এবং যেকোনো সময় এক বাড়ি থেকে অন্য বাড়িতে যান।',
    switchBuildingLabel: 'বাড়ি বদলান',
    activeBuildingTag: 'চালু আছে',
    switchToBuildingBtn: 'এটি দেখুন',
    addBuildingBtn: 'নতুন বাড়ি যোগ করুন',
    saveBuildingBtn: 'বাড়ি সংরক্ষণ করুন',
    initialUnitsCountLabel: 'শুরুতে কয়টি ইউনিট থাকবে? (পরে যোগ করতে চাইলে ০ দিন)',
    unitsCountTag: 'টি ইউনিট',
    deleteBuildingBtn: 'মুছুন',
    confirmDeleteBuilding: '"{name}" বাড়িটি এবং এর সব ইউনিট ও জমার হিসাব মুছে ফেলবেন? তার আগে একটি নিরাপত্তা কপি সেভ থাকবে।',
    buildingAddedSuccess: 'নতুন বাড়ি যোগ ও চালু করা হয়েছে।',
    buildingUpdatedSuccess: 'বাড়ির তথ্য আপডেট হয়েছে।',
    buildingDeletedSuccess: 'বাড়িটি মুছে ফেলা হয়েছে।',

    sampleAndResetSection: 'পরীক্ষা ও রিসেট',
    loadSampleBtn: '৬ ইউনিটের নমুনা বাড়ি চালু করুন',
    confirmLoadSample: 'বর্তমান তথ্য বাদ দিয়ে ৬ ইউনিটের নমুনা বাড়ি দিয়ে পরীক্ষা করবেন?',
    resetAppBtn: 'সব তথ্য মুছে নতুন করে শুরু করুন',
    confirmResetApp: 'সব বাড়ি, ইউনিট, ভাড়াটিয়া এবং জমার হিসাব মুছে ফেলবেন? এটি আর ফেরানো যাবে না।',

    privacyTitle: 'গোপনীয়তা প্রতিশ্রুতি',
    privacyBody: 'সব ভাড়াটিয়ার নাম, জাতীয় পরিচয়পত্র নম্বর, ঠিকানা এবং জমার হিসাব শুধুমাত্র আপনার ফোনেই থাকে। কোনো সার্ভারে পাঠানো হয় না এবং ভাড়াটিয়াদের কাছে স্বয়ংক্রিয়ভাবে কোনো বার্তা যায় না।',
    privacyPolicyLink: 'গোপনীয়তা নীতি (Privacy Policy)',
    appOverviewShort: 'আমার বাড়ি বাংলাদেশের বাড়িওয়ালাদের জন্য একটি সহজ অফলাইন ভাড়া, ইউটিলিটি ও ভাড়াটিয়া হিসাব রাখার অ্যাপ। সব তথ্য আপনার ফোনেই থাকে এবং চাইলে নিজের গুগল ড্রাইভে ব্যাকআপ রাখতে পারেন।',

    lockTitle: 'আমার বাড়ি লক করা আছে',
    lockSubtitle: 'খুলতে আপনার ৪ সংখ্যার পিন দিন',
    wrongPin: 'ভুল পিন। আবার চেষ্টা করুন।',
    pinCooldownWait: 'ভুল পিন। আবার চেষ্টা করতে {seconds} সেকেন্ড অপেক্ষা করুন।',
    pinLockoutWait: 'অনেকবার ভুল পিন দেওয়া হয়েছে। {seconds} সেকেন্ড পর আবার চেষ্টা করুন।',
    pinCredentialMalformed: 'সংরক্ষিত পিন তথ্যটি সঠিক নয় এবং যাচাই করা যাচ্ছে না।',
    pinVerifying: 'পিন যাচাই করা হচ্ছে...',
    pinCryptoUnsupported: 'পিন লক ব্যবহার করতে নিরাপদ ব্রাউজার সংযোগ (HTTPS) প্রয়োজন।',
    unlockWithFingerprint: 'ফিঙ্গারপ্রিন্ট / ফেস দিয়ে খুলুন',
    clearPin: 'মুছুন',
    backspace: 'পিছনে',

    save: 'সংরক্ষণ করুন',
    cancel: 'বাতিল',
    confirm: 'নিশ্চিত করুন',
    close: 'বন্ধ করুন',
    undo: 'আগের অবস্থায় ফিরুন (Undo)',
    deletedNotice: 'মুছে ফেলা হয়েছে।',
    requiredField: 'অনুগ্রহ করে এটি পূরণ করুন',
    optional: 'ঐচ্ছিক',
    goBack: 'পিছনে',
    saveAndContinue: 'সংরক্ষণ ও পরবর্তী',
    edit: 'পরিবর্তন',
    viewDetails: 'বিস্তারিত দেখুন',

    tenantPhoto: 'ভাড়াটিয়ার ছবি',
    receiptPhotos: 'রসিদের ছবি',
    takePhoto: 'ছবি তুলুন',
    chooseFromGallery: 'গ্যালারি থেকে নিন',
    removePhoto: 'ছবি মুছুন',
    photoPrivacyHint: 'এখানে চাপ দিলেই কেবল ক্যামেরা বা গ্যালারি খোলা হবে। ছবি ছোট করে আপনার ফোনেই রাখা হয়।',
    compressingPhoto: 'ছবি ছোট করা হচ্ছে...',
    viewPhoto: 'ছবি দেখুন',

    callTenant: 'কল',
    whatsappTenant: 'হোয়াটসঅ্যাপ',
    smsTenant: 'এসএমএস',

    closeLeaseBtn: 'ভাড়া শেষ করুন',
    closeLeaseTitle: 'ভাড়া সমাপ্ত ও বাসা ছাড়া',
    closeLeaseExplain: 'ভাড়া শেষ করলে ইউনিটটি খালি হবে এবং ভাড়াটিয়ার সব হিসাব "পুরনো ভাড়াটিয়া" তালিকায় নিরাপদে থাকবে (শুধু দেখার জন্য)।',
    moveOutDateLabel: 'বাসা ছাড়ার তারিখ',
    depositSettlementLabel: 'জামানত ফেরতের হিসাব',
    depositHeld: 'ফেরত দেওয়া হয়নি',
    depositReturned: 'সম্পূর্ণ ফেরত দেওয়া হয়েছে',
    depositPartial: 'কিছু কেটে বাকি ফেরত দেওয়া হয়েছে',
    depositReturnedAmount: 'ফেরত দেওয়া টাকা (৳)',
    depositReturnDate: 'ফেরতের তারিখ',
    depositNoteLabel: 'সংক্ষিপ্ত নোট (ঐচ্ছিক)',
    depositNotePlaceholder: 'যেমন: রঙের জন্য ২,০০০ টাকা কাটা হয়েছে',
    confirmCloseLease: '"{name}" ইউনিটের ভাড়া শেষ করে খালি হিসেবে চিহ্নিত করবেন?',
    pastTenantsBtn: 'পুরনো ভাড়াটিয়া',
    pastTenantsTitle: 'পুরনো ভাড়াটিয়াদের ইতিহাস',
    noPastTenants: 'এই ইউনিটে এখনো কোনো পুরনো ভাড়াটিয়ার রেকর্ড নেই।',
    readOnlyNotice: 'পুরনো রেকর্ড (পরিবর্তনযোগ্য নয়)',
    paymentHistoryTitle: 'জমা দেওয়ার ইতিহাস',

    receiptBtn: 'রসিদ',
    receiptTitle: 'বাড়ি ভাড়ার মানি রসিদ',
    billBreakdownTitle: 'বিলের বিবরণ',
    shareReceiptBtn: 'রসিদের ছবি পাঠান (হোয়াটসঅ্যাপ / অ্যাপ)',
    downloadReceiptBtn: 'রসিদ ছবি সেভ করুন',
    printPdfBtn: 'পিডিএফ সেভ / প্রিন্ট',
    sendReceiptTextWhatsapp: 'হোয়াটসঅ্যাপে লেখা পাঠান',
    sendToTenantWhatsapp: 'সরাসরি {name}-এর হোয়াটসঅ্যাপে পাঠান',
    sendWhatsappPickContact: 'হোয়াটসঅ্যাপে পাঠান (নম্বর বেছে নিন)',
    addPhoneForDirectWhatsapp: 'সরাসরি ভাড়াটিয়ার হোয়াটসঅ্যাপ খুলতে মোবাইল নম্বর যোগ করুন।',
    receiptsLogTitle: 'টাকা আদায়ের রসিদ খাতা',
    noReceiptsThisMonth: 'এই মাসে এখনো কোনো টাকা আদায় হয়নি।',
    reportsExportTitle: 'রিপোর্ট ও ডাউনলোড',
    exportMonthlyCsv: 'মাসিক এক্সেল (CSV)',
    exportMonthlyPdf: 'মাসিক রিপোর্ট (PDF)',
    exportYearlyCsv: 'বার্ষিক এক্সেল (CSV)',
    exportYearlyPdf: 'বার্ষিক রিপোর্ট (PDF)',
    yearlySummaryTitle: 'বার্ষিক সারসংক্ষেপ রিপোর্ট',
    monthlySummaryTitle: 'মাসিক সারসংক্ষেপ রিপোর্ট',
    photosCountLabel: 'টি ছবি',
  },
} as const;

export type TranslationKeys = keyof typeof STRINGS.en;

export function t(lang: Language, key: TranslationKeys): string {
  return STRINGS[lang][key] || STRINGS.en[key];
}
