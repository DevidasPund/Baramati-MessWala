/**
 * Password Policy Enforcement Helper for MessMate
 * Rules:
 * - Minimum 6 characters
 * - Reject common sequential/repeated patterns (123456, 000000, 111111, etc.)
 * - Reject passwords that contain or equal the customer's 10-digit mobile number
 * - Reject passwords that contain the last 4 digits of the mobile number
 */
export const validatePasswordPolicy = (password, { phone = '', email = '' } = {}) => {
  if (!password || typeof password !== 'string') {
    return {
      isValid: false,
      message: 'पासवर्ड प्रविष्ट करणे आवश्यक आहे. (Password is required.)',
    };
  }

  const trimmed = password.trim();

  // 1. Minimum 6 characters
  if (trimmed.length < 6) {
    return {
      isValid: false,
      message: 'नवीन पासवर्ड किमान ६ अक्षरे किंवा अंकांचा असावा. (Password must be at least 6 characters long.)',
    };
  }

  // 2. Reject trivial/weak patterns
  const weakPatterns = [
    '123456',
    '000000',
    '111111',
    '222222',
    '333333',
    '444444',
    '555555',
    '666666',
    '777777',
    '888888',
    '999999',
    '654321',
    'password',
    'pass123',
    'qwerty',
    'admin123',
  ];

  if (weakPatterns.includes(trimmed.toLowerCase())) {
    return {
      isValid: false,
      message: 'सुरक्षेसाठी अत्यंत सोपा पासवर्ड (उदा. 123456, 000000) वापरू नका. (Password cannot be a simple sequence like 123456 or 000000.)',
    };
  }

  // 3. Mobile number validation (cannot equal or contain full 10-digit phone or its last 4 digits)
  const cleanPhone = (phone || '').replace(/\D/g, '').slice(-10);
  if (cleanPhone && cleanPhone.length === 10) {
    if (trimmed.includes(cleanPhone)) {
      return {
        isValid: false,
        message: 'पासवर्डमध्ये आपला १०-अंकी मोबाईल नंबर वापरू नका. (Password cannot contain your mobile number.)',
      };
    }

    const last4 = cleanPhone.slice(-4);
    if (last4 && trimmed.includes(last4)) {
      return {
        isValid: false,
        message: 'पासवर्डमध्ये मोबाईल नंबरचे शेवटचे ४ अंक वापरू नका. (Password cannot contain the last 4 digits of your phone number.)',
      };
    }
  }

  return { isValid: true };
};
