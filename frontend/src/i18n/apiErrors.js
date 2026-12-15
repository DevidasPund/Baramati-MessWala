/**
 * Maps known backend API error codes and HTTP status codes to localized EN/MR messages.
 * Unknown errors safely fall back to the server-provided message or a localized generic fallback.
 */

export const API_ERROR_TRANSLATIONS = {
  ACCOUNT_NOT_FOUND: {
    mr: 'या मोबाइल नंबरवर खाते आढळले नाही. कृपया प्रथम नवीन नोंदणी करा.',
    en: 'No account found for this mobile number. Please register first.',
  },
  INVALID_PASSWORD: {
    mr: 'प्रविष्ट केलेला पासवर्ड चुकीचा आहे. कृपया अचूक पासवर्ड टाका.',
    en: 'Incorrect password. Please enter the correct password.',
  },
  INVALID_MOBILE_FORMAT: {
    mr: 'कृपया ६, ७, ८ किंवा ९ ने सुरू होणारा वैध १०-अंकी भारतीय मोबाइल नंबर प्रविष्ट करा.',
    en: 'Please enter a valid 10-digit Indian mobile number starting with 6-9.',
  },
  PENDING_APPROVAL: {
    mr: 'आपली नोंदणी यशस्वीरीत्या प्राप्त झाली आहे. मेस मालकाच्या मंजुरीनंतर आपले खाते सुरू केले जाईल.',
    en: 'Your registration was received successfully. Your account will be activated after the mess owner approves it.',
  },
  ACCOUNT_DISABLED: {
    mr: 'आपले खाते निष्क्रिय किंवा स्थगित आहे. कृपया व्यवस्थापकाशी संपर्क साधा.',
    en: 'Your account is disabled or suspended. Please contact management.',
  },
  ACCOUNT_INACTIVE: {
    mr: 'आपले खाते सध्या सक्रिय नाही. कृपया व्यवस्थापकाशी संपर्क साधा.',
    en: 'Your account is currently inactive. Please contact management.',
  },
  STAFF_DISABLED: {
    mr: 'आपले कर्मचारी खाते निष्क्रिय केले आहे. कृपया मालकाशी संपर्क साधा.',
    en: 'Your staff account is disabled. Please contact the owner.',
  },
  ORPHANED_ACCOUNT: {
    mr: 'खात्याचा तपशील अपूर्ण आहे. कृपया मेस व्यवस्थापकाशी संपर्क साधा.',
    en: 'Account profile is incomplete. Please contact mess management.',
  },
  PASSWORD_CHANGE_REQUIRED: {
    mr: 'पुढे जाण्यापूर्वी कृपया आपला पासवर्ड बदला.',
    en: 'Please change your password before continuing.',
  },
  DUPLICATE_MOBILE: {
    mr: 'या मोबाइल नंबरवर आधीच खाते नोंदणीकृत आहे.',
    en: 'An account with this mobile number is already registered.',
  },
  DUPLICATE_EMAIL: {
    mr: 'हा ईमेल पत्ता आधीच नोंदणीकृत आहे.',
    en: 'This email address is already registered.',
  },
  DUPLICATE_TRANSACTION_REF: {
    mr: 'हा UPI UTR / व्यवहार क्रमांक आधीच नोंदवला गेला आहे.',
    en: 'This UPI UTR / transaction reference has already been submitted.',
  },
  INVALID_TRANSACTION_REF: {
    mr: 'कृपया वैध १२-अंकी UPI UTR क्रमांक प्रविष्ट करा.',
    en: 'Please enter a valid 12-digit UPI UTR reference number.',
  },
  INVALID_AMOUNT: {
    mr: 'प्रविष्ट केलेली रक्कम अवैध आहे.',
    en: 'The entered amount is invalid.',
  },
  NO_DUE_BALANCE: {
    mr: 'या बिलावर कोणतीही थकबाकी शिल्लक नाही.',
    en: 'There is no pending balance due on this invoice.',
  },
  INVOICE_NOT_FOUND: {
    mr: 'संबंधित बिल आढळले नाही.',
    en: 'Invoice not found.',
  },
  INVOICE_CUSTOMER_MISMATCH: {
    mr: 'हे बिल निवडलेल्या ग्राहकाशी संबंधित नाही.',
    en: 'This invoice does not belong to the selected customer.',
  },
  UPI_NOT_CONFIGURED: {
    mr: 'मेसचा UPI आयडी अद्याप कॉन्फिगर केलेला नाही. कृपया व्यवस्थापकाशी संपर्क साधा.',
    en: 'Mess UPI ID is not configured yet. Please contact management.',
  },
  CUSTOMER_NOT_FOUND: {
    mr: 'ग्राहक नोंद आढळली नाही.',
    en: 'Customer record not found.',
  },
  CUSTOMER_PENDING_APPROVAL: {
    mr: 'ग्राहक नोंदणी अद्याप मंजुरीच्या प्रतीक्षेत आहे.',
    en: 'Customer registration is still pending approval.',
  },
  CUSTOMER_INACTIVE: {
    mr: 'ग्राहक खाते सक्रिय नाही.',
    en: 'Customer account is inactive.',
  },
  CUSTOMER_NOT_ACTIVE: {
    mr: 'ग्राहक खाते सक्रिय नाही.',
    en: 'Customer account is not active.',
  },
  CUSTOMER_SUSPENDED: {
    mr: 'ग्राहक खाते तात्पुरते स्थगित केले आहे.',
    en: 'Customer account is suspended.',
  },
  CUSTOMER_REJECTED: {
    mr: 'ग्राहक नोंदणी नाकारली गेली आहे.',
    en: 'Customer registration was rejected.',
  },
  SUBSCRIPTION_NOT_FOUND: {
    mr: 'ग्राहकाचे सक्रिय सबस्क्रिप्शन आढळले नाही.',
    en: 'No active subscription found for this customer.',
  },
  SUBSCRIPTION_NOT_STARTED: {
    mr: 'ग्राहकाचे सबस्क्रिप्शन अद्याप सुरू झालेले नाही. कृपया प्रारंभ तारीख तपासा.',
    en: 'Customer subscription has not started yet. Please check the start date.',
  },
  SUBSCRIPTION_EXPIRED: {
    mr: 'ग्राहकाचे सबस्क्रिप्शन संपले आहे. कृपया योजना नूतनीकरण करा.',
    en: 'Customer subscription has expired. Please renew the plan.',
  },
  SUBSCRIPTION_PAUSED: {
    mr: 'ग्राहकाचे सबस्क्रिप्शन तात्पुरते थांबवलेले (Paused) आहे.',
    en: 'Customer subscription is currently paused.',
  },
  SUBSCRIPTION_CANCELLED: {
    mr: 'ग्राहकाचे सबस्क्रिप्शन रद्द केले गेले आहे.',
    en: 'Customer subscription has been cancelled.',
  },
  SUBSCRIPTION_PENDING: {
    mr: 'सबस्क्रिप्शन अद्याप मंजुरीच्या प्रतीक्षेत आहे.',
    en: 'Subscription is pending approval.',
  },
  INACTIVE_SUBSCRIPTION: {
    mr: 'सक्रिय सबस्क्रिप्शन उपलब्ध नाही.',
    en: 'No active subscription available.',
  },
  ALREADY_ATTENDED: {
    mr: 'या जेवणाची हजेरी आज आधीच नोंदवली गेली आहे.',
    en: 'Attendance for this meal has already been marked today.',
  },
  ALREADY_MARKED: {
    mr: 'या जेवणाची हजेरी आज आधीच नोंदवली गेली आहे.',
    en: 'Attendance for this meal has already been marked today.',
  },
  MEAL_NOT_INCLUDED: {
    mr: 'हे जेवण आपल्या सध्याच्या योजनेत समाविष्ट नाही.',
    en: 'This meal is not included in your current plan.',
  },
  MEAL_SKIPPED: {
    mr: 'हे जेवण स्किप केले असल्यामुळे हजेरी नोंदवता येत नाही.',
    en: 'Attendance cannot be marked because this meal was skipped.',
  },
  INVALID_QR: {
    mr: 'अवैध QR कोड. कृपया वैध QR कोड स्कॅन करा.',
    en: 'Invalid QR code. Please scan a valid QR code.',
  },
  EXPIRED_QR: {
    mr: 'QR कोडची मुदत संपली आहे. कृपया नवीन QR कोड रिफ्रेश करा.',
    en: 'QR code has expired. Please refresh for a new QR code.',
  },
  REVOKED_QR: {
    mr: 'हा QR कोड रद्द केला गेला आहे.',
    en: 'This QR code has been revoked.',
  },
  TAMPERED_QR: {
    mr: 'QR कोड पडताळणी अयशस्वी झाली (अवैध स्वाक्षरी).',
    en: 'QR code verification failed (invalid signature).',
  },
  CUTOFF_PASSED: {
    mr: 'आजच्या जेवण स्किप करण्याची कटऑफ वेळ निघून गेली आहे.',
    en: 'The cutoff time for skipping today’s meal has passed.',
  },
  DUPLICATE_MEAL_SKIP: {
    mr: 'या जेवणासाठी स्किप विनंती आधीच नोंदवली आहे.',
    en: 'A meal skip has already been recorded for this meal.',
  },
  MONTHLY_EXTENSION_LIMIT_REACHED: {
    mr: 'या महिन्याची कमाल मुदतवाढ मर्यादा पूर्ण झाली आहे.',
    en: 'Monthly subscription extension limit has been reached.',
  },
  NOTICE_PERIOD_INSUFFICIENT: {
    mr: 'भविष्यातील जेवण स्किप करण्यासाठी किमान २४ तास आधी विनंती आवश्यक आहे.',
    en: 'At least 24 hours advance notice is required to skip a future meal.',
  },
  DATE_OUTSIDE_SUBSCRIPTION: {
    mr: 'निवडलेली तारीख आपल्या सबस्क्रिप्शन कालावधीबाहेर आहे.',
    en: 'Selected date is outside your subscription period.',
  },
  PAST_DATE_NOT_ALLOWED: {
    mr: 'मागील तारखेसाठी ही कृती करता येत नाही.',
    en: 'This action is not allowed for past dates.',
  },
  RATE_LIMITED: {
    mr: 'खूप जास्त विनंत्या पाठवल्या आहेत. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.',
    en: 'Too many requests. Please wait a moment and try again.',
  },
  FORBIDDEN: {
    mr: 'प्रवेश नाकारला: ही कृती करण्यासाठी आपल्याकडे अधिकार नाहीत.',
    en: 'Access denied: you do not have permission for this action.',
  },
  ADMIN_ROLE_REQUIRED: {
    mr: 'या कृतीसाठी व्यवस्थापक (Admin) अधिकार आवश्यक आहेत.',
    en: 'Administrator privileges are required for this action.',
  },
  DATABASE_UNAVAILABLE: {
    mr: 'डेटाबेस सर्व्हर तात्पुरता उपलब्ध नाही. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.',
    en: 'Database service is temporarily unavailable. Please try again shortly.',
  },
  SERVICE_CONFIGURATION_ERROR: {
    mr: 'सर्व्हर कॉन्फिगरेशनमध्ये तात्पुरती अडचण आहे. कृपया प्रशासनाशी संपर्क साधा.',
    en: 'Temporary server configuration issue. Please contact support.',
  },
  AUTH_SERVICE_MISCONFIGURED: {
    mr: 'प्रमाणीकरण सेवा तात्पुरती अनुपलब्ध आहे. कृपया प्रशासनाशी संपर्क साधा.',
    en: 'Authentication service is temporarily unavailable. Please contact support.',
  },
  SERVER_TEMPORARY: {
    mr: 'सर्व्हर तात्पुरता उपलब्ध नाही. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.',
    en: 'Service temporarily unavailable. Please try again shortly.',
  },
};

export const STATUS_LABEL_TRANSLATIONS = {
  ACTIVE: { mr: 'सक्रिय', en: 'Active' },
  UPCOMING: { mr: 'येणारे', en: 'Upcoming' },
  PENDING: { mr: 'प्रलंबित', en: 'Pending' },
  PENDING_APPROVAL: { mr: 'मंजुरीच्या प्रतीक्षेत', en: 'Pending Approval' },
  APPROVED: { mr: 'मंजूर', en: 'Approved' },
  VERIFIED: { mr: 'प्रमाणित', en: 'Verified' },
  REJECTED: { mr: 'नाकारले', en: 'Rejected' },
  PAID: { mr: 'पूर्ण भरले', en: 'Paid' },
  PARTIALLY_PAID: { mr: 'अंशतः बाकी', en: 'Partially Paid' },
  UNPAID: { mr: 'बाकी', en: 'Unpaid' },
  OVERDUE: { mr: 'थकबाकी', en: 'Overdue' },
  PAUSED: { mr: 'थांबवलेले', en: 'Paused' },
  EXPIRED: { mr: 'मुदत संपलेले', en: 'Expired' },
  CANCELLED: { mr: 'रद्द केलेले', en: 'Cancelled' },
  RESOLVED: { mr: 'निवारण झाले', en: 'Resolved' },
  OPEN: { mr: 'प्रलंबित', en: 'Open' },
};

export function mapApiErrorMessage({ code, status, rawMessage, lang = 'mr' }) {
  const targetLang = lang === 'en' ? 'en' : 'mr';
  if (code && API_ERROR_TRANSLATIONS[code]) {
    return API_ERROR_TRANSLATIONS[code][targetLang];
  }
  if (status === 403) {
    return API_ERROR_TRANSLATIONS.FORBIDDEN[targetLang];
  }
  if (status === 429) {
    return API_ERROR_TRANSLATIONS.RATE_LIMITED[targetLang];
  }
  if (status >= 500) {
    return API_ERROR_TRANSLATIONS.SERVER_TEMPORARY[targetLang];
  }
  return rawMessage || null;
}

export function translateStatusLabel(status, lang = 'mr') {
  const targetLang = lang === 'en' ? 'en' : 'mr';
  const normalized = String(status || '').toUpperCase().trim();
  if (normalized && STATUS_LABEL_TRANSLATIONS[normalized]) {
    return STATUS_LABEL_TRANSLATIONS[normalized][targetLang];
  }
  return status || '';
}
