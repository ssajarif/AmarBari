import { isStorageQuotaError } from '../db/indexedDb';
import type { Language } from '../types/ledger';
import {
  BackupValidationError,
  type BackupRecordCounts,
  type BackupValidationErrorCode,
} from '../utils/backupValidation';
import {
  PhotoProcessingError,
  type PhotoErrorCode,
} from '../utils/photoCompression';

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

export function formatBytesLabel(
  bytesInput: number | string | undefined | null,
  banglaNumerals: boolean
): string {
  const bytes = Number(bytesInput || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${formatNumber(Math.round(bytes), banglaNumerals)} B`;
  const kb = Math.round(bytes / 1024);
  if (kb < 1024) return `${formatNumber(kb, banglaNumerals)} KB`;
  const mb = (bytes / (1024 * 1024)).toFixed(1);
  return `${formatNumber(mb, banglaNumerals)} MB`;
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
    optionalPinHeading: 'Protect your ledger (Required)',
    optionalPinHint: 'All tenant records, NID details, photos, and rent accounts are encrypted with AES-256-GCM on your device. Set a PIN or passphrase before continuing.',
    lockTypePin4Label: '4-digit PIN (Quick)',
    lockTypePassphraseLabel: 'Passphrase (10+ chars, Stronger)',
    pin4RiskNotice: 'Security note: A 4-digit PIN only has 10,000 combinations. It stops casual snooping, but someone who copies your phone\'s browser data could guess it offline. For stronger protection, choose a Passphrase.',
    pinPlaceholder: 'Enter 4-digit PIN',
    confirmPinPlaceholder: 'Confirm 4-digit PIN',
    passphrasePlaceholder: 'Enter a passphrase (10+ characters)',
    confirmPassphrasePlaceholder: 'Confirm passphrase',
    showSecret: 'Show',
    hideSecret: 'Hide',
    invalidPin4Msg: 'Please enter a 4-digit PIN (numbers only).',
    invalidPassphraseMsg: 'Please enter a passphrase of at least 10 characters.',
    encryptionInitFailed: 'Could not initialize device encryption. Sensitive data entry remains blocked until encryption is set up. Please retry.',
    retryBtn: 'Retry',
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
    importBackupHint: 'Restore your building, units, tenants, and payment records from a saved encrypted (or plain) .json backup.',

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
    securitySection: 'App Lock & Encryption',
    pinLockStatusOn: 'AES-256-GCM encryption & app lock are ON',
    pinLockStatusOff: 'App lock is OFF',
    lockModeCurrentLabel: 'Current lock type',
    lockAppNowBtn: 'Lock App Now',
    setPinBtn: 'Set 4-digit PIN',
    changePinBtn: 'Change PIN / Passphrase',
    removePinBtn: 'Turn off PIN lock',
    currentSecretLabel: 'Current PIN or Passphrase',
    currentSecretWrong: 'Current PIN or passphrase is incorrect.',
    enterNewPin: 'New 4-digit PIN or Passphrase',
    confirmNewPin: 'Confirm new PIN or Passphrase',
    pinMismatch: 'Entered values did not match. Please try again.',
    pinSaved: 'Lock secret updated. Existing records remain encrypted.',
    pinRecoveryTitle: 'If you forget your PIN / Passphrase',
    pinRecoveryBody: 'Amar Bari has no account recovery or hidden master key—if you forget your PIN or passphrase, locked local records cannot be unlocked without wiping this device. Save an encrypted backup using a separate Backup Password or Recovery Key kept safely offline (if a backup uses the same forgotten App PIN, it cannot be decrypted either).',
    autoLockLabel: 'Lock automatically after leaving app',
    autoLockImmediate: 'Immediately',
    autoLock1Min: 'After 1 minute',
    autoLock5Min: 'After 5 minutes',
    autoLock15Min: 'After 15 minutes',
    autoLockNever: 'Never',
    fingerprintStatusUnsupported: 'Fingerprint / Passkey unlock is unavailable in this browser context. Your PIN or passphrase protects and decrypts your records.',
    fingerprintStatusOn: 'Fingerprint / Face (WebAuthn PRF) unlock is ON',
    fingerprintStatusReady: 'Optional: link your device fingerprint, Face ID, or passkey (requires WebAuthn PRF support) to unwrap your encryption key locally. PIN/passphrase fallback is always kept.',
    fingerprintClientBoundary: 'Static-app security note: WebAuthn assertions and PRF key unwrapping are verified locally in this browser without an external verification server.',
    fingerprintConfirmPinHint: 'Enter your current PIN or passphrase to authorize linking biometric unlock:',
    fingerprintRegisterBtn: 'Turn on fingerprint / face unlock',
    fingerprintDisableBtn: 'Turn off fingerprint unlock',
    fingerprintRegisteringBtn: 'Waiting for device sensor...',
    fingerprintSaved: 'Fingerprint / Passkey unlock linked cleanly.',
    fingerprintDisabled: 'Biometric unlock removed. Your PIN or passphrase still protects your ledger.',
    fingerprintPrfUnsupported: 'This browser or device sensor does not support the WebAuthn PRF key-derivation extension. Without PRF, Amar Bari keeps biometrics disabled rather than storing unencrypted keys.',
    fingerprintCancelled: 'Biometric prompt was cancelled or timed out. Use your PIN or passphrase below, or try again.',
    fingerprintFailed: 'Could not verify biometric credential or unwrap the encryption key. Please unlock using your PIN or passphrase.',
    fingerprintOrUsePin: 'Or unlock with your PIN / Passphrase',

    backupSection: 'Encrypted Backup & Safety',
    lastBackupFileLabel: 'Last saved backup file',
    neverSaved: 'Not saved yet',
    saveBackupFileBtn: 'Save encrypted backup',
    restoreBackupFileBtn: 'Restore from backup file',
    weeklyBackupReminderTitle: 'Keep an encrypted copy of your records',
    weeklyBackupReminderBody: 'Your records are encrypted on this phone. Save an encrypted backup with a backup password or recovery key once a week.',
    restoreDailyTitle: 'Restore from a previous day',
    restoreDailyHint: 'Automatically saves an encrypted daily copy (last 7 days) and pre-action safety copies in your browser without photos to save storage space. Clearing browser data deletes these copies too.',
    restoreThisCopyBtn: 'Restore this copy',
    confirmRestoreBackup: 'Replace current records with this backup? A safety copy of your current data will be saved first.',
    backupSavedSuccess: 'Encrypted backup file downloaded safely.',
    unencryptedBackupSavedSuccess: 'Unencrypted plain JSON backup downloaded.',
    backupRestoredSuccess: 'Records restored and encrypted on this device.',
    invalidBackupFile: 'This file is not a valid Amar Bari backup.',

    // Backup Encryption Modal
    encryptedBackupExportTitle: 'Save Encrypted Backup',
    encryptedDriveBackupTitle: 'Encrypt Backup for Google Drive',
    backupAuthModeAppPin: 'App PIN',
    backupAuthModeAppPassphrase: 'App Passphrase',
    backupAuthModePassword: 'New Password',
    backupAuthModeRecoveryKey: 'Recovery Key',
    backupAppPinLabel: 'Enter your current 4-digit app PIN',
    backupAppPassphraseLabel: 'Enter your current app passphrase',
    backupAppPinPlaceholder: '4-digit PIN',
    backupAppPinNote: 'Easy to remember — uses your current 4-digit PIN. Note: a 4-digit PIN is easier to guess than a 10+ character password if someone gets this file, and you will need this same PIN to restore.',
    backupAppPassphraseNote: 'Encrypts this backup with your current app passphrase so you do not need to remember a separate password.',
    backupPasswordHint: 'Encrypt with your current app PIN (no extra password to remember), a separate password (10+ chars), or a Recovery Key.',
    backupPasswordPlaceholder: 'New password (10+ chars)',
    confirmBackupPasswordPlaceholder: 'Confirm password',
    backupPasswordTooShort: 'Please enter at least 10 characters.',
    backupPasswordMismatch: 'Backup passwords did not match.',
    generatedRecoveryKeyLabel: 'Generated Recovery Key (write it down or copy safely)',
    copyRecoveryKeyBtn: 'Copy Key',
    recoveryKeyCopied: 'Copied!',
    regenerateRecoveryKeyBtn: 'New key',
    recoveryKeySavedAck: 'I saved this Recovery Key or password safely. Without it, this backup cannot be decrypted.',
    encryptAndDownloadBtn: 'Encrypt & Download',
    encryptAndUploadDriveBtn: 'Encrypt & Upload to Drive',
    unencryptedExportLink: 'Download unencrypted JSON instead (not recommended)',
    unencryptedExportConfirmTitle: 'Download Unencrypted Plaintext File?',
    unencryptedExportConfirmBody: 'WARNING: An unencrypted JSON file contains tenant names, phone numbers, National ID (NID) numbers, tenant photos, identity documents, and financial transactions in readable plain text. Anyone who obtains this file can read all sensitive tenant data.',
    unencryptedExportConfirmBtn: 'Download Unencrypted File',
    decryptBackupTitle: 'Unlock Encrypted Backup',
    decryptBackupHint: 'Enter the App PIN, Backup Password, or 24-character Recovery Key used to encrypt this backup.',
    backupSecretInputLabel: 'PIN, Backup Password, or Recovery Key',
    decryptAndRestoreBtn: 'Decrypt & Restore',
    wrongBackupSecret: 'Wrong PIN, backup password, or recovery key, or the backup file was modified.',
    includePhotosBackupToggle: 'Include tenant & receipt photos in this backup',
    includePhotosBackupStatus: '{count} photos ({size})',
    excludePhotosBackupWarning: 'Photos are excluded to keep this backup small. Restoring it later will NOT include tenant or receipt photos.',
    backupDateLabel: 'Backup date',
    backupSizeLabel: 'Size',
    backupVersionLabel: 'Format version',
    backupPhotosLabel: 'Photos',
    backupPhotosIncluded: 'Included',
    backupPhotosIncludedCount: 'Included ({count})',
    backupPhotosExcluded: 'Not included (ledger only)',
    backupPhotosLegacyUnknown: 'Unknown (legacy encrypted format)',
    backupEncryptedBadge: 'AES-256-GCM Encrypted',
    restoreKeepExistingPhotosNotice: 'This backup does not contain photos. Your {count} existing photos on this device will be kept safely unless you choose to delete them below.',
    restoreDeleteExistingPhotosCheckbox: 'Also delete existing photos stored on this device',
    restorePhotosWillReplaceNotice: 'This backup contains {incoming} photos, which will replace the {existing} existing photos on this device.',
    backupContentsSummaryLabel: 'Will restore from backup',
    deviceWillBeReplacedLabel: 'Currently on device (will be replaced)',
    backupSummaryLine: '{properties} buildings · {units} units · {tenants} tenants · {leases} leases · {payments} payments · {photos} photos',
    restoreFailedError: 'Could not restore this backup. Your previous local data was kept unchanged.',
    backupErrFileTooLarge: 'This backup file is too large (maximum allowed size is 25 MB).',
    backupErrInvalidJson: 'This file is not readable JSON or is corrupted.',
    backupErrInvalidFormat: 'This file is not a valid Amar Bari backup format.',
    backupErrUnsupportedVersion: 'This backup version is not supported by this app.',
    backupErrMissingSection: 'This backup is incomplete (missing required building, unit, or ledger records).',
    backupErrTooManyRecords: 'This backup contains more records than allowed.',
    backupErrDuplicateId: 'This backup contains duplicate record IDs and cannot be restored safely.',
    backupErrInvalidRecord: 'One or more records in this backup have missing or invalid fields.',
    backupErrInvalidDate: 'This backup contains an invalid calendar date or month.',
    backupErrInvalidAmount: 'This backup contains an invalid or negative payment or bill amount.',
    backupErrInvalidReference: 'This backup has broken links between buildings, units, tenants, leases, payments, or photos.',
    backupErrInvalidPhoto: 'A photo in this backup has an unsupported or invalid image format.',
    backupErrPhotoTooLarge: 'A photo in this backup exceeds the 2 MB single-photo size limit.',
    storageQuotaRestoreError: 'Device storage is full and could not save this backup. Your previous data was kept safe. Free up space or try restoring a backup without photos.',

    // Incomplete / Corrupt Encryption State
    incompleteDbTitle: 'Device Encryption Not Complete',
    incompleteDbBody: 'Existing local records were found without valid encryption setup. To protect tenant NID, photos, and financial data, Amar Bari refuses to open unencrypted storage.',
    eraseAndStartFreshBtn: 'Erase local storage & start fresh',

    // Phase 3: Google Drive Backup
    driveSectionTitle: 'Encrypted Google Drive Backup (Optional)',
    drivePrivacyNote: 'Encrypted on your device with AES-256-GCM BEFORE uploading to your private Google Drive appDataFolder. Amar Bari cannot see your other Drive files.',
    driveAppFolderNotE2eeNote: 'Note: Google Drive\'s hidden app folder (appDataFolder) only hides files from your normal Drive list—Google still hosts the file. Your tenant records are protected by the AES-256-GCM encryption applied on your phone before upload. Non-sensitive file metadata (filename, size, upload time, and whether photos are included) and your signed-in Google email remain visible to Google.',
    lastDriveBackupLabel: 'Last Google Drive backup',
    signInWithGoogle: 'Sign in with Google',
    signingInWithGoogle: 'Signing in...',
    signedInAs: 'Signed in as',
    signOutGoogleBtn: 'Sign out',
    backupToDriveBtn: 'Encrypt & back up to Drive now',
    backingUpToDrive: 'Encrypting & saving to Google Drive...',
    driveBackupSuccess: 'Encrypted backup saved safely to your Google Drive.',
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
    driveNetworkError: 'Network connection interrupted while contacting Google Drive. Local records were not changed.',
    driveTimeoutError: 'Google Drive request timed out. Check your internet speed and try again.',
    driveInvalidPayloadError: 'The Drive backup download was incomplete or corrupted. Local records were not changed.',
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
    privacyBody: 'All buildings, tenant names, National ID (NID) numbers, compressed photos, and payment records are encrypted with AES-256-GCM on your own phone (only display settings and lock verification metadata stay unencrypted so the lock screen can open). Nothing is sent to an Amar Bari server, and tenants are never contacted automatically.',
    privacyXssLimitation: 'What the lock protects: Your PIN or passphrase keeps stored records encrypted while the app is locked. Once unlocked in this browser, someone holding your unlocked phone—or a harmful browser extension/script—could read open data. A 10+ character passphrase protects much better than a 4-digit PIN.',
    browserStorageNotice: 'Browser storage limits: Your data stays only in this browser on this phone (it does not auto-sync to other devices) and uses browser storage quotas. Clearing browser site data or uninstalling the browser permanently erases all local records and daily snapshots—keep an exported file or Drive backup.',
    networkServicesNotice: 'Network requests: Amar Bari has no ledger server or analytics. Opening the web app requests app files from GitHub Pages and fonts from Google Fonts until cached offline; Google Sign-In and Drive APIs are contacted only if you use Google Drive Backup.',
    privacyPolicyLink: 'Privacy Policy',
    appOverviewShort: 'Amar Bari is an offline-first rent, utility, and tenant ledger for landlords in Bangladesh. Records are encrypted locally with optional encrypted Google Drive backup.',

    // Lock Screen
    lockTitle: 'Amar Bari is Locked',
    lockSubtitle: 'Enter your 4-digit PIN to decrypt & open',
    lockSubtitlePassphrase: 'Enter your passphrase to decrypt & open',
    wrongPin: 'Wrong PIN. Please try again.',
    wrongPassphrase: 'Wrong passphrase. Please try again.',
    pinCooldownWait: 'Wrong attempt. Wait {seconds}s before trying again.',
    pinLockoutWait: 'Too many wrong attempts. Locked for {seconds}s.',
    pinCredentialMalformed: 'Saved lock credential is invalid and cannot be verified.',
    pinVerifying: 'Unlocking & decrypting...',
    pinCryptoUnsupported: 'Device encryption requires a secure browser connection (HTTPS).',
    unlockWithFingerprint: 'Unlock with Fingerprint / Face',
    unlockBtn: 'Unlock',
    clearPin: 'Clear',
    backspace: 'Back',
    forgotPinResetBtn: 'Forgot PIN / Passphrase? Erase local data & restore backup',
    forgotPinResetTitle: 'Erase Local Data & Reset PIN?',
    forgotPinResetConfirmBody: 'Because Amar Bari has no hidden master key, a forgotten PIN or passphrase cannot unlock local records. Erasing local storage lets you set a new PIN and restore your saved encrypted backup. All unbacked-up data on this device will be permanently lost.',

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
    photoErrEmpty: 'The selected photo file is empty.',
    photoErrTooLarge: 'This photo is too large (maximum source size is 15 MB).',
    photoErrUnsupportedType: 'Please choose a standard photo (JPG, PNG, WebP, GIF, or HEIC). SVG and non-image files are blocked.',
    photoErrCorrupted: 'This photo file could not be opened or appears corrupted. Your existing records were not changed.',
    photoErrDimensionsTooLarge: 'This photo resolution is too large to process safely on this device.',
    photoErrOutputTooLarge: 'Compressed photo is still larger than the 2 MB storage limit.',
    photoErrQuotaExceeded: 'Device storage is full and cannot save more photos. Free up browser/phone storage or delete unused data first.',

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
    upcomingMonthTag: 'Upcoming',
    noMonthsRecordedYet: 'No months due or collected for this year yet.',
    totalPaidThisMonthLabel: 'Total Paid This Month',
    closedLeaseReadOnlyNotice: 'This lease is closed (past tenant). Balances are shown for record view only.',
    invalidEndDateBeforeStart: 'Lease end date cannot be earlier than start date.',
    invalidMoveOutBeforeStart: 'Move-out date cannot be earlier than lease start date.',
    depositReturnedExceedsDeposit: 'Returned amount cannot exceed the collected security deposit.',
    depositSettledNote: 'Note: Deposit settlement is recorded separately from monthly rent income.',
    duplicateActiveLeaseError: 'This unit already has an active tenant lease. Close the active lease first.',

    // Tutorials & Help
    tutorialsSectionTitle: 'Help & Tutorials',
    tutorialsSectionHint: 'View a quick 6-step tour of where things are, or read the full chapter-by-chapter manual anytime.',
    restartQuickGuideBtn: 'Restart Quick Startup Guide',
    openDetailedGuideBtn: 'Open Detailed User Guide',
    quickGuideStatusCompleted: 'Quick Guide: Completed',
    quickGuideStatusSkipped: 'Quick Guide: Skipped',
    quickGuideStatusInProgress: 'Quick Guide: Step {step} of {total} in progress',
    quickGuideStatusNotStarted: 'Quick Guide: Ready to start',
    detailedGuideLastChapterNote: 'Detailed Guide saved at Chapter {chapter} of {total}',

    quickGuideTitle: 'Quick Startup Guide',
    quickGuideStepOf: 'Step {step} of {total}',
    quickGuidePrevious: 'Previous',
    quickGuideNext: 'Next',
    quickGuideSkip: 'Skip',
    quickGuideFinish: 'Finish',
    quickGuideOpenDetailedCta: 'Open Detailed User Guide',
    quickGuideWhereLabel: 'Where to find it',
    quickGuideSwipeHint: 'Tip: You can swipe left or right, or use the buttons below.',

    detailedGuideTitle: 'Detailed User Guide',
    detailedGuideSubtitle: 'Step-by-step reference for every Amar Bari screen',
    detailedGuideTocTitle: 'Chapters',
    detailedGuideShowToc: 'Show Chapters',
    detailedGuideHideToc: 'Hide Chapters',
    detailedGuideChapterOf: 'Chapter {chapter} of {total}',
    detailedGuidePrevious: 'Previous',
    detailedGuideNext: 'Next',
    detailedGuideRestart: 'Restart Guide',
    detailedGuidePreviewLabel: 'Screen Preview & Highlighted Controls',
    detailedGuideStepsLabel: 'Step-by-Step Instructions',

    // Unit Custom Fields
    addFieldAllUnitsBtn: 'Add field to all units',
    addFieldAllUnitsTitle: 'Add field to all units',
    addFieldUnitOnlyBtn: 'Add custom field to this unit only',
    addFieldUnitOnlyTitle: 'Add custom field to this unit',
    customFieldNameLabel: 'Field name',
    customFieldPlaceholder: 'e.g., Electricity Meter No.',
    addFieldConfirmBtn: 'Add field',
    customInfoSectionTitle: 'Custom Information',
    customInfoSectionHint:
      'Utility meter numbers, account IDs, and unit notes stay with this unit even when tenants change.',
    customInfoEmpty: 'No custom fields added yet.',
    customFieldScopeAllUnits: 'All units',
    customFieldScopeThisUnit: 'This unit only',
    customFieldsBtn: 'Custom fields',
    customFieldValuePlaceholder: 'Enter value...',
    customFieldEmptyValue: 'Not set',
    renameCustomFieldTitle: 'Rename custom field',
    deleteCustomFieldBtn: 'Delete',
    deleteCustomFieldTitle: 'Delete custom field',
    confirmDeleteGlobalField:
      'Delete global field "{name}"? This will permanently delete this field and all of its saved values across ALL units.',
    confirmDeleteUnitField:
      'Delete custom field "{name}" from unit "{unit}"? Only this unit\'s saved value will be removed.',
    customFieldErrEmpty: 'Please enter a field name.',
    customFieldErrTooLong: 'Field name is too long (maximum 80 characters).',
    customFieldErrDuplicateGlobal:
      'A global field named "{name}" already exists for all units.',
    customFieldErrDuplicateUnit:
      'This unit already has a custom field named "{name}".',
    customFieldErrConflictsGlobal:
      '"{name}" already exists as a global field and is already available in this unit.',
    customFieldGlobalHint:
      'Available on every existing and future unit with an independent value per unit.',
    customFieldUnitHint: 'Applies only to unit "{unit}".',
    backupCustomFieldsLabel: 'Unit Custom Fields',
    backupCustomFieldsSummary: '{defs} fields · {vals} saved values',
    restoreKeepExistingCustomFieldsNotice:
      'This older backup does not contain unit custom fields. Matching unit custom fields and values ({count} records) currently on this device will stay preserved unless you opt in below.',
    restoreDeleteExistingCustomFieldsCheckbox:
      'Also delete existing unit custom fields on this device',
    backupErrIncompleteCustomFields:
      'This backup has an incomplete unit custom-field section (both definitions and saved values must be present together).',
    verifyGlobalFieldDeleteTitle: 'Verify to Delete Global Field',
    verifyGlobalFieldDeletePinBody:
      'Enter your 4-digit app PIN to permanently delete "{name}" and all of its saved values from every unit.',
    verifyGlobalFieldDeletePassphraseBody:
      'Enter your app passphrase to permanently delete "{name}" and all of its saved values from every unit.',
    verifyDeletePinLabel: 'App PIN',
    verifyDeletePassphraseLabel: 'App Passphrase',
    verifyDeleteEnterPin: 'Please enter your 4-digit app PIN.',
    verifyDeleteEnterPassphrase: 'Please enter your app passphrase.',
    verifyDeleteConfirmBtn: 'Verify & Delete',
    verifyDeleteCheckingBtn: 'Verifying...',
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
    optionalPinHeading: 'হিসাব সুরক্ষিত করুন (আবশ্যক)',
    optionalPinHint: 'ভাড়াটিয়ার তথ্য, NID, ছবি ও লেনদেনের হিসাব আপনার ফোনে AES-256-GCM দিয়ে এনক্রিপ্ট করে রাখা হয়। এগিয়ে যেতে একটি পিন বা পাসফ্রেজ সেট করুন।',
    lockTypePin4Label: '৪ সংখ্যার পিন (সহজ)',
    lockTypePassphraseLabel: 'পাসফ্রেজ (১০+ অক্ষর, বেশি নিরাপদ)',
    pin4RiskNotice: 'নিরাপত্তা তথ্য: ৪ সংখ্যার পিনে মাত্র ১০,০০০টি কম্বিনেশন থাকে—দৈনন্দিন ব্যবহারে সহজ হলেও কেউ আপনার ব্রাউজারের ডেটা কপি করলে অফলাইনে অনুমান করতে পারে। বেশি নিরাপত্তার জন্য পাসফ্রেজ বেছে নিন।',
    pinPlaceholder: '৪ সংখ্যার পিন লিখুন',
    confirmPinPlaceholder: 'আবার ৪ সংখ্যার পিন লিখুন',
    passphrasePlaceholder: 'পাসফ্রেজ লিখুন (কমপক্ষে ১০ অক্ষর)',
    confirmPassphrasePlaceholder: 'পাসফ্রেজ আবার লিখুন',
    showSecret: 'দেখুন',
    hideSecret: 'লুকান',
    invalidPin4Msg: 'অনুগ্রহ করে ঠিক ৪ সংখ্যার পিন দিন (শুধু সংখ্যা)।',
    invalidPassphraseMsg: 'অনুগ্রহ করে কমপক্ষে ১০ অক্ষরের পাসফ্রেজ লিখুন।',
    encryptionInitFailed: 'ডিভাইস এনক্রিপশন চালু করা যায়নি। এনক্রিপশন চালু না হওয়া পর্যন্ত সংবেদনশীল তথ্য সংরক্ষণ বন্ধ থাকবে। আবার চেষ্টা করুন।',
    retryBtn: 'আবার চেষ্টা করুন',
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
    importBackupHint: 'আগে সেভ করা এনক্রিপ্টেড (বা সাধারণ) .json ব্যাকআপ ফাইল থেকে বাড়ি, ইউনিট, ভাড়াটিয়া ও হিসাব ফিরিয়ে আনুন।',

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
    securitySection: 'অ্যাপ লক ও এনক্রিপশন',
    pinLockStatusOn: 'AES-256-GCM এনক্রিপশন ও অ্যাপ লক চালু আছে',
    pinLockStatusOff: 'অ্যাপ লক বন্ধ আছে',
    lockModeCurrentLabel: 'বর্তমান লকের ধরন',
    lockAppNowBtn: 'এখনই অ্যাপ লক করুন',
    setPinBtn: '৪ সংখ্যার পিন সেট করুন',
    changePinBtn: 'পিন / পাসফ্রেজ পরিবর্তন করুন',
    removePinBtn: 'পিন লক বন্ধ করুন',
    currentSecretLabel: 'বর্তমান পিন বা পাসফ্রেজ',
    currentSecretWrong: 'বর্তমান পিন বা পাসফ্রেজ সঠিক নয়।',
    enterNewPin: 'নতুন ৪ সংখ্যার পিন বা পাসফ্রেজ',
    confirmNewPin: 'আবার একই পিন বা পাসফ্রেজ লিখুন',
    pinMismatch: 'লেখা দুটি মেলেনি। আবার চেষ্টা করুন।',
    pinSaved: 'লক পরিবর্তন হয়েছে। আগের সব তথ্য নিরাপদে এনক্রিপ্ট করা আছে।',
    pinRecoveryTitle: 'পিন বা পাসফ্রেজ ভুলে গেলে কী করবেন?',
    pinRecoveryBody: 'আমার বাড়িতে কোনো অ্যাকাউন্ট রিকভারি বা গোপন মাস্টার কী নেই—পিন বা পাসফ্রেজ ভুলে গেলে ফোনের তথ্য না মুছে তা খোলা সম্ভব নয়। নিরাপদ থাকতে আলাদা ব্যাকআপ পাসওয়ার্ড বা রিকভারি কী দিয়ে ব্যাকআপ সেভ করে রাখুন (ব্যাকআপেও যদি ভুলে যাওয়া অ্যাপ পিন ব্যবহার করেন, তবে সেটিও খোলা যাবে না)।',
    autoLockLabel: 'অ্যাপ থেকে বের হলে কতক্ষণ পর লক হবে',
    autoLockImmediate: 'সাথে সাথে',
    autoLock1Min: '১ মিনিট পর',
    autoLock5Min: '৫ মিনিট পর',
    autoLock15Min: '১৫ মিনিট পর',
    autoLockNever: 'কখনো না',
    fingerprintStatusUnsupported: 'এই ব্রাউজারে ফিঙ্গারপ্রিন্ট / পাসকী আনলক ব্যবহারযোগ্য নয়। আপনার পিন বা পাসফ্রেজ দিয়েই তথ্য সুরক্ষিত ও ডিক্রিপ্ট হয়।',
    fingerprintStatusOn: 'ফিঙ্গারপ্রিন্ট / ফেস (WebAuthn PRF) আনলক চালু আছে',
    fingerprintStatusReady: 'ঐচ্ছিক: ফোনের ফিঙ্গারপ্রিন্ট, ফেস আনলক বা পাসকী যুক্ত করুন (WebAuthn PRF সমর্থন প্রয়োজন) যাতে এনক্রিপশন কী লোকালি খোলা যায়। পিন/পাসফ্রেজ ব্যাকআপ সবসময় চালু থাকবে।',
    fingerprintClientBoundary: 'নিরাপত্তা সীমাবদ্ধতা: কোনো সার্ভার ছাড়া স্ট্যাটিক ওয়েব অ্যাপ হওয়ায় WebAuthn যাচাই ও PRF কী আনলক কেবল এই ব্রাউজারেই লোকালি সম্পন্ন হয়।',
    fingerprintConfirmPinHint: 'বায়োমেট্রিক আনলক যুক্ত করতে আপনার বর্তমান পিন বা পাসফ্রেজ দিন:',
    fingerprintRegisterBtn: 'ফিঙ্গারপ্রিন্ট / ফেস লক চালু করুন',
    fingerprintDisableBtn: 'ফিঙ্গারপ্রিন্ট লক বন্ধ করুন',
    fingerprintRegisteringBtn: 'ডিভাইস সেন্সরের জন্য অপেক্ষা করা হচ্ছে...',
    fingerprintSaved: 'ফিঙ্গারপ্রিন্ট / পাসকী আনলক সফলভাবে যুক্ত হয়েছে।',
    fingerprintDisabled: 'বায়োমেট্রিক আনলক বন্ধ করা হয়েছে। আপনার পিন বা পাসফ্রেজ দিয়ে হিসাব সুরক্ষিত আছে।',
    fingerprintPrfUnsupported: 'এই ব্রাউজার বা ডিভাইস সেন্সর WebAuthn PRF কী-সুরক্ষা এক্সটেনশন সমর্থন করে না। তাই কী অনিরাপদভাবে সংরক্ষণ না করে বায়োমেট্রিক লক বন্ধ রাখা হয়েছে।',
    fingerprintCancelled: 'বায়োমেট্রিক যাচাই বাতিল হয়েছে বা সময় শেষ হয়েছে। নিচের পিন বা পাসফ্রেজ দিয়ে খুলুন, অথবা আবার চেষ্টা করুন।',
    fingerprintFailed: 'বায়োমেট্রিক পরিচয়পত্র যাচাই বা এনক্রিপশন কী খোলা যায়নি। অনুগ্রহ করে পিন বা পাসফ্রেজ দিয়ে খুলুন।',
    fingerprintOrUsePin: 'অথবা পিন / পাসফ্রেজ দিয়ে খুলুন',

    backupSection: 'এনক্রিপ্টেড ব্যাকআপ ও নিরাপত্তা',
    lastBackupFileLabel: 'সর্বশেষ ব্যাকআপ ফাইল সংরক্ষণ',
    neverSaved: 'এখনো সংরক্ষণ করা হয়নি',
    saveBackupFileBtn: 'এনক্রিপ্টেড ব্যাকআপ সেভ করুন',
    restoreBackupFileBtn: 'ব্যাকআপ ফাইল থেকে ফিরিয়ে আনুন',
    weeklyBackupReminderTitle: 'আপনার হিসাবের একটি এনক্রিপ্টেড কপি রাখুন',
    weeklyBackupReminderBody: 'সব তথ্য আপনার ফোনে এনক্রিপ্টেড থাকে। কোনো তথ্য যেন না হারায় তাই সপ্তাহে একবার ব্যাকআপ পাসওয়ার্ড বা রিকভারি কী দিয়ে ব্যাকআপ সেভ করুন।',
    restoreDailyTitle: 'আগের দিনের কপি ফিরিয়ে আনুন',
    restoreDailyHint: 'ব্রাউজারের জায়গা বাঁচাতে অ্যাপ প্রতিদিন ছবি ছাড়া একটি এনক্রিপ্টেড কপি (শেষ ৭ দিন) এবং বড় কোনো মোছার আগে নিরাপত্তা কপি সংরক্ষণ করে। ব্রাউজারের ডেটা মুছলে এই কপিগুলোও মুছে যাবে।',
    restoreThisCopyBtn: 'এই কপিটি ফিরিয়ে আনুন',
    confirmRestoreBackup: 'বর্তমান হিসাবের বদলে এই ব্যাকআপটি বসাবেন? তার আগে বর্তমান তথ্যের একটি কপি সেভ রাখা হবে।',
    backupSavedSuccess: 'এনক্রিপ্টেড ব্যাকআপ ফাইল ডাউনলোড হয়েছে।',
    unencryptedBackupSavedSuccess: 'আনএনক্রিপ্টেড সাধারণ JSON ব্যাকআপ ডাউনলোড হয়েছে।',
    backupRestoredSuccess: 'তথ্য সফলভাবে ফিরে এসেছে এবং ফোনে এনক্রিপ্ট হয়েছে।',
    invalidBackupFile: 'এটি সঠিক আমার বাড়ি ব্যাকআপ ফাইল নয়।',

    encryptedBackupExportTitle: 'এনক্রিপ্টেড ব্যাকআপ সেভ করুন',
    encryptedDriveBackupTitle: 'গুগল ড্রাইভের জন্য ব্যাকআপ এনক্রিপ্ট করুন',
    backupAuthModeAppPin: 'অ্যাপ পিন',
    backupAuthModeAppPassphrase: 'অ্যাপ পাসফ্রেজ',
    backupAuthModePassword: 'নতুন পাসওয়ার্ড',
    backupAuthModeRecoveryKey: 'রিকভারি কী',
    backupAppPinLabel: 'আপনার বর্তমান ৪ সংখ্যার পিন দিন',
    backupAppPassphraseLabel: 'আপনার বর্তমান অ্যাপ পাসফ্রেজ দিন',
    backupAppPinPlaceholder: '৪ সংখ্যার পিন',
    backupAppPinNote: 'মনে রাখা সহজ — আপনার বর্তমান ৪ সংখ্যার পিন দিয়েই ব্যাকআপ এনক্রিপ্ট হবে। সতর্কতা: কেউ এই ফাইল পেলে ৪ সংখ্যার পিন অনুমান করা তুলনামূলক সহজ, এবং রিস্টোর করতে এই একই পিন লাগবে।',
    backupAppPassphraseNote: 'আপনার বর্তমান অ্যাপ পাসফ্রেজ দিয়েই ব্যাকআপ এনক্রিপ্ট হবে, আলাদা পাসওয়ার্ড মনে রাখতে হবে না।',
    backupPasswordHint: 'আপনার বর্তমান অ্যাপ পিন (আলাদা পিন মনে রাখতে হবে না), নতুন পাসওয়ার্ড (১০+ অক্ষর) অথবা রিকভারি কী দিয়ে ব্যাকআপ এনক্রিপ্ট করুন।',
    backupPasswordPlaceholder: 'নতুন পাসওয়ার্ড (১০+ অক্ষর)',
    confirmBackupPasswordPlaceholder: 'আবার পাসওয়ার্ড লিখুন',
    backupPasswordTooShort: 'কমপক্ষে ১০ অক্ষর লিখুন।',
    backupPasswordMismatch: 'ব্যাকআপ পাসওয়ার্ড দুটি মেলেনি।',
    generatedRecoveryKeyLabel: 'তৈরি করা রিকভারি কী (নিরাপদ জায়গায় লিখে বা কপি করে রাখুন)',
    copyRecoveryKeyBtn: 'কপি করুন',
    recoveryKeyCopied: 'কপি হয়েছে!',
    regenerateRecoveryKeyBtn: 'নতুন কী',
    recoveryKeySavedAck: 'আমি এই রিকভারি কী বা পাসওয়ার্ড নিরাপদ জায়গায় সংরক্ষণ করেছি। এটি ছাড়া ব্যাকআপ খোলা যাবে না।',
    encryptAndDownloadBtn: 'এনক্রিপ্ট ও ডাউনলোড করুন',
    encryptAndUploadDriveBtn: 'এনক্রিপ্ট ও ড্রাইভে সেভ করুন',
    unencryptedExportLink: 'এনক্রিপশন ছাড়া সাধারণ JSON ডাউনলোড করুন (সুপারিশকৃত নয়)',
    unencryptedExportConfirmTitle: 'এনক্রিপশন ছাড়া ফাইল ডাউনলোড করবেন?',
    unencryptedExportConfirmBody: 'সতর্কতা: আনএনক্রিপ্টেড JSON ফাইলে ভাড়াটিয়ার নাম, ফোন নম্বর, জাতীয় পরিচয়পত্র (NID) নম্বর, ছবি, কাগজপত্র এবং সব আর্থিক লেনদেন সরাসরি পড়া যায় এমন অবস্থায় থাকবে। এই ফাইল অন্য কারো হাতে গেলে সব সংবেদনশীল তথ্য দেখতে পারবে।',
    unencryptedExportConfirmBtn: 'ঝুঁকি বুঝেছি, ডাউনলোড করুন',
    decryptBackupTitle: 'এনক্রিপ্টেড ব্যাকআপ খুলুন',
    decryptBackupHint: 'এই ব্যাকআপ তৈরির সময় ব্যবহৃত অ্যাপ পিন, ব্যাকআপ পাসওয়ার্ড বা ২৪-অক্ষরের রিকভারি কী লিখুন।',
    backupSecretInputLabel: 'পিন, পাসওয়ার্ড বা রিকভারি কী',
    decryptAndRestoreBtn: 'ডিক্রিপ্ট ও রিস্টোর করুন',
    wrongBackupSecret: 'পিন, ব্যাকআপ পাসওয়ার্ড বা রিকভারি কী ভুল হয়েছে, অথবা ফাইলটি পরিবর্তিত হয়েছে।',
    includePhotosBackupToggle: 'ভাড়াটিয়া ও রসিদের ছবি এই ব্যাকআপে রাখুন',
    includePhotosBackupStatus: '{count}টি ছবি ({size})',
    excludePhotosBackupWarning: 'ফাইল ছোট রাখতে ছবি বাদ দেওয়া হয়েছে। পরে এই ব্যাকআপ থেকে রিস্টোর করলে ভাড়াটিয়া বা রসিদের ছবি থাকবে না।',
    backupDateLabel: 'ব্যাকআপের তারিখ',
    backupSizeLabel: 'আকার',
    backupVersionLabel: 'ফরম্যাট সংস্করণ',
    backupPhotosLabel: 'ছবি',
    backupPhotosIncluded: 'ছবি সহ',
    backupPhotosIncludedCount: 'ছবি সহ ({count}টি)',
    backupPhotosExcluded: 'ছবি ছাড়া (শুধু হিসাব)',
    backupPhotosLegacyUnknown: 'অজানা (পুরনো এনক্রিপ্টেড ফরম্যাট)',
    backupEncryptedBadge: 'AES-256-GCM এনক্রিপ্টেড',
    restoreKeepExistingPhotosNotice: 'এই ব্যাকআপে কোনো ছবি নেই। নিচে আলাদাভাবে নির্বাচন না করলে আপনার ফোনে থাকা বর্তমান {count}টি ছবি নিরাপদে রাখা হবে।',
    restoreDeleteExistingPhotosCheckbox: 'এই ডিভাইসে থাকা পুরনো ছবিগুলোও মুছে ফেলুন',
    restorePhotosWillReplaceNotice: 'এই ব্যাকআপে {incoming}টি ছবি আছে, যা আপনার ফোনে থাকা বর্তমান {existing}টি ছবির বদলে বসবে।',
    backupContentsSummaryLabel: 'ব্যাকআপ থেকে যা ফিরিয়ে আনা হবে',
    deviceWillBeReplacedLabel: 'ডিভাইসে বর্তমানে যা আছে (বদলে যাবে)',
    backupSummaryLine: '{properties}টি বাড়ি · {units}টি ইউনিট · {tenants}জন ভাড়াটিয়া · {leases}টি চুক্তি · {payments}টি জমা · {photos}টি ছবি',
    restoreFailedError: 'এই ব্যাকআপটি রিস্টোর করা যায়নি। আপনার ফোনের আগের তথ্য অপরিবর্তিত রাখা হয়েছে।',
    backupErrFileTooLarge: 'এই ব্যাকআপ ফাইলটি অনেক বড় (সর্বোচ্চ ২৫ MB অনুমোদিত)।',
    backupErrInvalidJson: 'এই ফাইলটি সঠিক JSON নয় বা নষ্ট হয়ে গেছে।',
    backupErrInvalidFormat: 'এই ফাইলটি সঠিক আমার বাড়ি ব্যাকআপ ফরম্যাটে নেই।',
    backupErrUnsupportedVersion: 'এই ব্যাকআপ সংস্করণটি এই অ্যাপে সমর্থিত নয়।',
    backupErrMissingSection: 'এই ব্যাকআপটি অসম্পূর্ণ (বাড়ি, ইউনিট বা হিসাবের প্রয়োজনীয় অংশ নেই)।',
    backupErrTooManyRecords: 'এই ব্যাকআপে অনুমোদিত সীমার চেয়ে বেশি রেকর্ড রয়েছে।',
    backupErrDuplicateId: 'এই ব্যাকআপে একই আইডির একাধিক রেকর্ড থাকায় নিরাপদে রিস্টোর করা যাচ্ছে না।',
    backupErrInvalidRecord: 'এই ব্যাকআপে এক বা একাধিক রেকর্ডের তথ্য অসম্পূর্ণ বা ভুল।',
    backupErrInvalidDate: 'এই ব্যাকআপে একটি ভুল তারিখ বা মাস রয়েছে।',
    backupErrInvalidAmount: 'এই ব্যাকআপে ভুল বা ঋণাত্মক টাকার পরিমাণ রয়েছে।',
    backupErrInvalidReference: 'এই ব্যাকআপে বাড়ি, ইউনিট, ভাড়াটিয়া, পেমেন্ট বা ছবির সংযোগে অসঙ্গতি রয়েছে।',
    backupErrInvalidPhoto: 'এই ব্যাকআপের একটি ছবি সমর্থিত বা সঠিক ইমেজ ফরম্যাটে নেই।',
    backupErrPhotoTooLarge: 'এই ব্যাকআপের একটি ছবি সর্বোচ্চ ২ MB সীমা ছাড়িয়ে গেছে।',
    storageQuotaRestoreError: 'ফোনের স্টোরেজ পূর্ণ থাকায় এই ব্যাকআপ সেভ করা যায়নি। আপনার আগের তথ্য নিরাপদ আছে। জায়গা খালি করুন অথবা ছবি ছাড়া ব্যাকআপ ফিরিয়ে আনুন।',

    incompleteDbTitle: 'ডিভাইস এনক্রিপশন সম্পন্ন হয়নি',
    incompleteDbBody: 'সঠিক এনক্রিপশন সেটআপ ছাড়া আগের তথ্য পাওয়া গেছে। ভাড়াটিয়ার NID, ছবি ও আর্থিক তথ্য সুরক্ষিত রাখতে অ্যাপ আনএনক্রিপ্টেড তথ্য খুলবে না।',
    eraseAndStartFreshBtn: 'অসম্পূর্ণ তথ্য মুছে নতুন করে শুরু করুন',

    driveSectionTitle: 'গুগল ড্রাইভ এনক্রিপ্টেড ব্যাকআপ (ঐচ্ছিক)',
    drivePrivacyNote: 'আপনার গুগল ড্রাইভের গোপন appDataFolder-এ পাঠানোর আগেই ফোনে AES-256-GCM দিয়ে ব্যাকআপ এনক্রিপ্ট করা হয়। আপনার ড্রাইভের অন্য কোনো ফাইল অ্যাপ দেখতে পায় না।',
    driveAppFolderNotE2eeNote: 'নোট: গুগল ড্রাইভের গোপন ফোল্ডার (appDataFolder) কেবল ড্রাইভের সাধারণ তালিকায় ফাইল লুকিয়ে রাখে। আপনার ভাড়াটিয়ার তথ্য সুরক্ষিত রাখে ফোনেই আপলোডের আগে করা AES-256-GCM এনক্রিপশন। ফাইলের নাম, আকার, সময়, ছবি আছে কি না এবং সাইন-ইন করা ইমেইল গুগল দেখতে পারে।',
    lastDriveBackupLabel: 'সর্বশেষ গুগল ড্রাইভ ব্যাকআপ',
    signInWithGoogle: 'Sign in with Google',
    signingInWithGoogle: 'সাইন ইন হচ্ছে...',
    signedInAs: 'সাইন ইন করা আছে',
    signOutGoogleBtn: 'সাইন আউট',
    backupToDriveBtn: 'এনক্রিপ্ট করে গুগল ড্রাইভে ব্যাকআপ রাখুন',
    backingUpToDrive: 'এনক্রিপ্ট ও গুগল ড্রাইভে সেভ হচ্ছে...',
    driveBackupSuccess: 'গুগল ড্রাইভে এনক্রিপ্টেড ব্যাকআপ নিরাপদে সেভ হয়েছে।',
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
    driveNetworkError: 'গুগল ড্রাইভের সাথে যোগাযোগের সময় ইন্টারনেট সংযোগ বিচ্ছিন্ন হয়েছে। ফোনের তথ্য অপরিবর্তিত আছে।',
    driveTimeoutError: 'গুগল ড্রাইভ থেকে সাড়া পেতে বেশি সময় লাগছে। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
    driveInvalidPayloadError: 'ড্রাইভ থেকে ডাউনলোড করা ব্যাকআপ অসম্পূর্ণ বা নষ্ট হয়েছে। ফোনের তথ্য অপরিবর্তিত আছে।',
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
    privacyBody: 'সব বাড়ি, ভাড়াটিয়ার নাম, জাতীয় পরিচয়পত্র (NID) নম্বর, ছোট করা ছবি এবং জমার হিসাব আপনার ফোনে AES-256-GCM দিয়ে এনক্রিপ্টেড থাকে (শুধু ভাষা, থিম ও লক স্ক্রিন দেখানোর সাধারণ তথ্য আনএনক্রিপ্টেড থাকে)। আমার বাড়ির কোনো সার্ভারে তথ্য পাঠানো হয় না এবং ভাড়াটিয়াদের স্বয়ংক্রিয়ভাবে মেসেজ পাঠানো হয় না।',
    privacyXssLimitation: 'লক কী সুরক্ষিত রাখে: অ্যাপ লক থাকা অবস্থায় আপনার পিন বা পাসফ্রেজ সংরক্ষিত তথ্য এনক্রিপ্টেড রাখে। অ্যাপ খোলা অবস্থায় কারও হাতে আনলক করা ফোন থাকলে বা ব্রাউজারে ক্ষতিকর স্ক্রিপ্ট/এক্সটেনশন চললে খোলা তথ্য পড়তে পারে। ৪ সংখ্যার পিনের চেয়ে ১০+ অক্ষরের পাসফ্রেজ অনেক বেশি নিরাপদ।',
    browserStorageNotice: 'ব্রাউজার স্টোরেজের সীমাবদ্ধতা: সব তথ্য কেবল এই ডিভাইসের এই ব্রাউজারেই থাকে (অন্য ফোনে স্বয়ংক্রিয়ভাবে যায় না) এবং ব্রাউজারের স্টোরেজ সীমার মধ্যে কাজ করে। ব্রাউজারের সাইট ডেটা মুছলে বা ব্রাউজার আনইনস্টল করলে ফোনের সব তথ্য ও দৈনিক কপি চিরতরে মুছে যাবে—তাই নিয়মিত ফাইল বা গুগল ড্রাইভে ব্যাকআপ রাখুন।',
    networkServicesNotice: 'নেটওয়ার্ক ব্যবহার: আমার বাড়ির নিজস্ব কোনো সার্ভার বা বিজ্ঞাপন ট্র্যাকার নেই। প্রথমবার খোলার সময় GitHub Pages থেকে অ্যাপ ফাইল এবং অফলাইন ক্যাশ না হওয়া পর্যন্ত Google Fonts থেকে ফন্ট লোড হয়; গুগল ড্রাইভ ব্যাকআপ ব্যবহার করলেই কেবল গুগল সাইন-ইন ও ড্রাইভের সাথে যোগাযোগ হয়।',
    privacyPolicyLink: 'গোপনীয়তা নীতি (Privacy Policy)',
    appOverviewShort: 'আমার বাড়ি বাংলাদেশের বাড়িওয়ালাদের জন্য একটি অফলাইন ভাড়া, ইউটিলিটি ও ভাড়াটিয়া হিসাব রাখার অ্যাপ। সব তথ্য আপনার ফোনে এনক্রিপ্টেড থাকে এবং চাইলে এনক্রিপ্টেড গুগল ড্রাইভ ব্যাকআপ রাখতে পারেন।',

    lockTitle: 'আমার বাড়ি লক করা আছে',
    lockSubtitle: 'তথ্য ডিক্রিপ্ট করে খুলতে ৪ সংখ্যার পিন দিন',
    lockSubtitlePassphrase: 'তথ্য ডিক্রিপ্ট করে খুলতে পাসফ্রেজ দিন',
    wrongPin: 'ভুল পিন। আবার চেষ্টা করুন।',
    wrongPassphrase: 'ভুল পাসফ্রেজ। আবার চেষ্টা করুন।',
    pinCooldownWait: 'ভুল চেষ্টা। আবার চেষ্টা করতে {seconds} সেকেন্ড অপেক্ষা করুন।',
    pinLockoutWait: 'অনেকবার ভুল চেষ্টা করা হয়েছে। {seconds} সেকেন্ড পর আবার চেষ্টা করুন।',
    pinCredentialMalformed: 'সংরক্ষিত লক তথ্যটি সঠিক নয় এবং যাচাই করা যাচ্ছে না।',
    pinVerifying: 'যাচাই ও ডিক্রিপ্ট করা হচ্ছে...',
    pinCryptoUnsupported: 'ডিভাইস এনক্রিপশনের জন্য নিরাপদ ব্রাউজার সংযোগ (HTTPS) প্রয়োজন।',
    unlockWithFingerprint: 'ফিঙ্গারপ্রিন্ট / ফেস দিয়ে খুলুন',
    unlockBtn: 'খুলুন',
    clearPin: 'মুছুন',
    backspace: 'পিছনে',
    forgotPinResetBtn: 'পিন বা পাসফ্রেজ ভুলে গেছেন? ফোনের তথ্য মুছে ব্যাকআপ ফিরিয়ে আনুন',
    forgotPinResetTitle: 'ফোনের তথ্য মুছে নতুন পিন দেবেন?',
    forgotPinResetConfirmBody: 'আমার বাড়িতে কোনো গোপন মাস্টার কী নেই, তাই ভুলে যাওয়া পিন বা পাসফ্রেজ ছাড়া সংরক্ষিত তথ্য খোলা যায় না। ফোনের তথ্য মুছে ফেললে আপনি নতুন পিন দিয়ে আপনার সেভ করা এনক্রিপ্টেড ব্যাকআপ ফিরিয়ে আনতে পারবেন। ব্যাকআপ না থাকলে এই ডিভাইসের তথ্য চিরতরে মুছে যাবে।',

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
    photoErrEmpty: 'নির্বাচিত ছবির ফাইলটি খালি।',
    photoErrTooLarge: 'এই ছবিটি অনেক বড় (সর্বোচ্চ ১৫ MB অনুমোদিত)।',
    photoErrUnsupportedType: 'অনুগ্রহ করে সাধারণ ছবি দিন (JPG, PNG, WebP, GIF বা HEIC)। SVG বা অন্য ফাইল গ্রহণযোগ্য নয়।',
    photoErrCorrupted: 'ছবিটি খোলা যাচ্ছে না বা নষ্ট হয়ে গেছে। আপনার আগের তথ্য অপরিবর্তিত রয়েছে।',
    photoErrDimensionsTooLarge: 'এই ছবির রেজোলিউশন অনেক বেশি হওয়ায় ডিভাইসে নিরাপদে প্রসেস করা যাচ্ছে না।',
    photoErrOutputTooLarge: 'ছোট করার পরও ছবিটি ২ MB সীমার চেয়ে বড় রয়ে গেছে।',
    photoErrQuotaExceeded: 'ডিভাইসের স্টোরেজ পূর্ণ হয়ে গেছে। আরও ছবি যোগ করতে ফোনের জায়গা খালি করুন বা অপ্রয়োজনীয় তথ্য মুছুন।',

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
    upcomingMonthTag: 'আসন্ন',
    noMonthsRecordedYet: 'এই বছরের জন্য এখনো কোনো মাসিক হিসাব বা আদায় নেই।',
    totalPaidThisMonthLabel: 'এই মাসে মোট জমা',
    closedLeaseReadOnlyNotice: 'এই ভাড়ার চুক্তিটি সমাপ্ত (পুরনো ভাড়াটিয়া)। তথ্য শুধু দেখার জন্য।',
    invalidEndDateBeforeStart: 'চুক্তি শেষের তারিখ শুরুর তারিখের আগে হতে পারবে না।',
    invalidMoveOutBeforeStart: 'বাসা ছাড়ার তারিখ ভাড়া শুরুর তারিখের আগে হতে পারবে না।',
    depositReturnedExceedsDeposit: 'ফেরত দেওয়া টাকা জমা নেওয়া জামানতের চেয়ে বেশি হতে পারবে না।',
    depositSettledNote: 'নোট: জামানতের হিসাব মাসিক ভাড়ার আয় থেকে আলাদাভাবে সংরক্ষিত হয়।',
    duplicateActiveLeaseError: 'এই ইউনিটে ইতিমধ্যেই একজন বর্তমান ভাড়াটিয়া আছেন। নতুন ভাড়াটিয়া যোগ করার আগে বর্তমান চুক্তিটি সমাপ্ত করুন।',

    // Tutorials & Help
    tutorialsSectionTitle: 'সহায়তা ও টিউটোরিয়াল',
    tutorialsSectionHint: 'অ্যাপের কোথায় কী আছে তা দ্রুত ৬ ধাপে দেখে নিন, অথবা যেকোনো সময় অধ্যায়ভিত্তিক বিস্তারিত গাইড পড়ুন।',
    restartQuickGuideBtn: 'দ্রুত শুরু গাইড আবার চালু করুন',
    openDetailedGuideBtn: 'বিস্তারিত ব্যবহার গাইড খুলুন',
    quickGuideStatusCompleted: 'দ্রুত গাইড: সম্পন্ন হয়েছে',
    quickGuideStatusSkipped: 'দ্রুত গাইড: এড়িয়ে যাওয়া হয়েছে',
    quickGuideStatusInProgress: 'দ্রুত গাইড: ধাপ {step}/{total} চলছে',
    quickGuideStatusNotStarted: 'দ্রুত গাইড: শুরু করার জন্য প্রস্তুত',
    detailedGuideLastChapterNote: 'বিস্তারিত গাইড অধ্যায় {chapter}/{total}-এ সংরক্ষিত আছে',

    quickGuideTitle: 'দ্রুত শুরু গাইড',
    quickGuideStepOf: 'ধাপ {step} / {total}',
    quickGuidePrevious: 'আগের ধাপ',
    quickGuideNext: 'পরবর্তী',
    quickGuideSkip: 'এড়িয়ে যান',
    quickGuideFinish: 'শেষ করুন',
    quickGuideOpenDetailedCta: 'বিস্তারিত গাইড খুলুন',
    quickGuideWhereLabel: 'কোথায় পাবেন',
    quickGuideSwipeHint: 'টিপস: ডানে/বামে সোয়াইপ করে বা নিচের বাটন দিয়ে ধাপ বদলাতে পারেন।',

    detailedGuideTitle: 'বিস্তারিত ব্যবহার গাইড',
    detailedGuideSubtitle: 'আমার বাড়ির প্রতিটি অংশের ধাপে ধাপে নির্দেশিকা',
    detailedGuideTocTitle: 'অধ্যায়সমূহ',
    detailedGuideShowToc: 'অধ্যায় তালিকা দেখুন',
    detailedGuideHideToc: 'তালিকা লুকান',
    detailedGuideChapterOf: 'অধ্যায় {chapter} / {total}',
    detailedGuidePrevious: 'আগের অধ্যায়',
    detailedGuideNext: 'পরবর্তী অধ্যায়',
    detailedGuideRestart: 'শুরু থেকে পড়ুন',
    detailedGuidePreviewLabel: 'স্ক্রিন প্রিভিউ ও চিহ্নিত বাটন',
    detailedGuideStepsLabel: 'ধাপে ধাপে নির্দেশনা',

    // Unit Custom Fields
    addFieldAllUnitsBtn: 'সব ইউনিটে ফিল্ড যোগ করুন',
    addFieldAllUnitsTitle: 'সব ইউনিটে ফিল্ড যোগ করুন',
    addFieldUnitOnlyBtn: 'শুধু এই ইউনিটে কাস্টম ফিল্ড যোগ করুন',
    addFieldUnitOnlyTitle: 'এই ইউনিটে কাস্টম ফিল্ড যোগ করুন',
    customFieldNameLabel: 'ফিল্ডের নাম',
    customFieldPlaceholder: 'যেমন: বিদ্যুৎ মিটার নম্বর',
    addFieldConfirmBtn: 'ফিল্ড যোগ করুন',
    customInfoSectionTitle: 'ইউনিটের অতিরিক্ত তথ্য',
    customInfoSectionHint:
      'বিদ্যুৎ মিটার, অ্যাকাউন্ট নম্বর এবং ইউনিট সংক্রান্ত তথ্য ভাড়াটিয়া পরিবর্তন হলেও ইউনিটের সাথেই সংরক্ষিত থাকে।',
    customInfoEmpty: 'এখনও কোনো কাস্টম ফিল্ড যোগ করা হয়নি।',
    customFieldScopeAllUnits: 'সব ইউনিট',
    customFieldScopeThisUnit: 'শুধু এই ইউনিট',
    customFieldsBtn: 'কাস্টম তথ্য',
    customFieldValuePlaceholder: 'মান লিখুন...',
    customFieldEmptyValue: 'দেওয়া হয়নি',
    renameCustomFieldTitle: 'ফিল্ডের নাম পরিবর্তন করুন',
    deleteCustomFieldBtn: 'মুছুন',
    deleteCustomFieldTitle: 'কাস্টম ফিল্ড মুছুন',
    confirmDeleteGlobalField:
      '"{name}" গ্লোবাল ফিল্ডটি মুছে ফেলবেন? এর ফলে সব ইউনিটে সংরক্ষিত এই ফিল্ডের সব তথ্য স্থায়ীভাবে মুছে যাবে।',
    confirmDeleteUnitField:
      'ইউনিট "{unit}" থেকে "{name}" ফিল্ডটি মুছে ফেলবেন? শুধু এই ইউনিটের সংরক্ষিত মান মুছে যাবে।',
    customFieldErrEmpty: 'অনুগ্রহ করে ফিল্ডের নাম লিখুন।',
    customFieldErrTooLong: 'ফিল্ডের নাম অনেক বড় (সর্বোচ্চ ৮০ অক্ষর)।',
    customFieldErrDuplicateGlobal:
      '"{name}" নামে একটি গ্লোবাল ফিল্ড ইতিমধ্যেই সব ইউনিটের জন্য তৈরি আছে।',
    customFieldErrDuplicateUnit:
      'এই ইউনিটে "{name}" নামে একটি কাস্টম ফিল্ড ইতিমধ্যেই আছে।',
    customFieldErrConflictsGlobal:
      '"{name}" ইতিমধ্যেই একটি গ্লোবাল ফিল্ড হিসেবে আছে এবং এই ইউনিটেও পাওয়া যাচ্ছে।',
    customFieldGlobalHint:
      'বর্তমান ও ভবিষ্যতের সব ইউনিটে যুক্ত হবে এবং প্রতিটি ইউনিটে আলাদা মান রাখা যাবে।',
    customFieldUnitHint: 'শুধু "{unit}" ইউনিটের জন্য প্রযোজ্য হবে।',
    backupCustomFieldsLabel: 'ইউনিট কাস্টম তথ্য',
    backupCustomFieldsSummary: '{defs}টি ফিল্ড · {vals}টি সংরক্ষিত মান',
    restoreKeepExistingCustomFieldsNotice:
      'এই পুরোনো ব্যাকআপে ইউনিটের কাস্টম তথ্য নেই। নিচে মুছে ফেলার অপশন চালু না করলে এই ডিভাইসে থাকা মিলে যাওয়া ইউনিটের কাস্টম ফিল্ড ও মান ({count}টি রেকর্ড) নিরাপদে সংরক্ষিত থাকবে।',
    restoreDeleteExistingCustomFieldsCheckbox:
      'এই ডিভাইসে থাকা ইউনিটের কাস্টম ফিল্ড ও মানও মুছে ফেলুন',
    backupErrIncompleteCustomFields:
      'এই ব্যাকআপের ইউনিট কাস্টম তথ্য অংশটি অসম্পূর্ণ (ফিল্ড তালিকা এবং সংরক্ষিত মান দুটিই একসাথে থাকতে হবে)।',
    verifyGlobalFieldDeleteTitle: 'গ্লোবাল ফিল্ড মুছতে যাচাই করুন',
    verifyGlobalFieldDeletePinBody:
      'সব ইউনিট থেকে "{name}" এবং এর সংরক্ষিত সব মান স্থায়ীভাবে মুছে ফেলতে আপনার ৪ সংখ্যার অ্যাপ পিন দিন।',
    verifyGlobalFieldDeletePassphraseBody:
      'সব ইউনিট থেকে "{name}" এবং এর সংরক্ষিত সব মান স্থায়ীভাবে মুছে ফেলতে আপনার অ্যাপ পাসফ্রেজ দিন।',
    verifyDeletePinLabel: 'অ্যাপ পিন',
    verifyDeletePassphraseLabel: 'অ্যাপ পাসফ্রেজ',
    verifyDeleteEnterPin: 'অনুগ্রহ করে আপনার ৪ সংখ্যার অ্যাপ পিন লিখুন।',
    verifyDeleteEnterPassphrase: 'অনুগ্রহ করে আপনার অ্যাপ পাসফ্রেজ লিখুন।',
    verifyDeleteConfirmBtn: 'যাচাই ও মুছুন',
    verifyDeleteCheckingBtn: 'যাচাই হচ্ছে...',
  },
} as const;

export type TranslationKeys = keyof typeof STRINGS.en;

export function t(lang: Language, key: TranslationKeys): string {
  return STRINGS[lang][key] || STRINGS.en[key];
}

const VALIDATION_CODE_TO_KEY: Record<BackupValidationErrorCode, TranslationKeys> = {
  file_too_large: 'backupErrFileTooLarge',
  invalid_json: 'backupErrInvalidJson',
  invalid_format: 'backupErrInvalidFormat',
  unsupported_version: 'backupErrUnsupportedVersion',
  missing_required_section: 'backupErrMissingSection',
  too_many_records: 'backupErrTooManyRecords',
  duplicate_id: 'backupErrDuplicateId',
  invalid_record: 'backupErrInvalidRecord',
  invalid_date: 'backupErrInvalidDate',
  invalid_amount: 'backupErrInvalidAmount',
  invalid_reference: 'backupErrInvalidReference',
  invalid_photo: 'backupErrInvalidPhoto',
  photo_too_large: 'backupErrPhotoTooLarge',
};

const PHOTO_ERROR_TO_KEY: Record<PhotoErrorCode, TranslationKeys> = {
  empty_file: 'photoErrEmpty',
  file_too_large: 'photoErrTooLarge',
  unsupported_type: 'photoErrUnsupportedType',
  corrupted_image: 'photoErrCorrupted',
  dimensions_too_large: 'photoErrDimensionsTooLarge',
  output_too_large: 'photoErrOutputTooLarge',
  compression_failed: 'photoErrCorrupted',
};

export function formatPhotoError(err: unknown, lang: Language): string {
  if (isStorageQuotaError(err)) {
    return t(lang, 'photoErrQuotaExceeded');
  }
  if (err instanceof PhotoProcessingError) {
    return t(lang, PHOTO_ERROR_TO_KEY[err.code] || 'photoErrCorrupted');
  }
  return t(lang, 'photoErrCorrupted');
}

export function formatBackupValidationError(
  err: unknown,
  lang: Language,
  fallbackKey: TranslationKeys = 'invalidBackupFile'
): string {
  if (isStorageQuotaError(err)) {
    return t(lang, 'storageQuotaRestoreError');
  }
  if (err instanceof BackupValidationError) {
    if (
      err.code === 'missing_required_section' &&
      (err.store === 'unitFieldDefinitions' || err.store === 'unitFieldValues')
    ) {
      return `${t(lang, 'backupErrIncompleteCustomFields')} (${err.store})`;
    }
    const base = t(lang, VALIDATION_CODE_TO_KEY[err.code] || fallbackKey);
    const context = err.store
      ? ` (${err.store}${err.recordId ? ` #${err.recordId}` : ''})`
      : '';
    return `${base}${context}`;
  }
  if (err instanceof SyntaxError) {
    return t(lang, 'backupErrInvalidJson');
  }
  return t(lang, fallbackKey);
}

export function formatBackupCountsSummary(
  counts: BackupRecordCounts,
  lang: Language,
  banglaNumerals: boolean
): string {
  return t(lang, 'backupSummaryLine')
    .replace('{properties}', formatNumber(counts.properties, banglaNumerals))
    .replace('{units}', formatNumber(counts.units, banglaNumerals))
    .replace('{tenants}', formatNumber(counts.tenants, banglaNumerals))
    .replace('{leases}', formatNumber(counts.leases, banglaNumerals))
    .replace('{payments}', formatNumber(counts.payments, banglaNumerals))
    .replace('{photos}', formatNumber(counts.photos, banglaNumerals));
}
