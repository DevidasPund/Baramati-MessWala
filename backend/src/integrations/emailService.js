import axios from 'axios';

/**
 * HTTPS Email Service for MessMate - Baramaticha Dabewala
 * Sends transactional emails via HTTPS API (Resend or Brevo) without SMTP.
 */
export class EmailService {
  constructor() {
    this.provider = (process.env.EMAIL_PROVIDER || 'resend').toLowerCase().trim();
    this.apiKey = process.env.EMAIL_API_KEY ? process.env.EMAIL_API_KEY.trim() : '';
    this.from = process.env.EMAIL_FROM || 'Baramati Messwala <onboarding@resend.dev>';
    this.isEnabled = Boolean(this.apiKey && this.apiKey.length > 5);
  }

  /**
   * Send transactional email through HTTPS API
   */
  async sendEmail({ to, subject, html, text }) {
    if (!to || !to.includes('@')) {
      console.warn('[EmailService] Invalid recipient email:', to);
      return { status: 'SKIPPED', error: 'Invalid recipient email' };
    }

    // In dev/test or when API key is not configured, log to console
    if (!this.isEnabled || process.env.NODE_ENV === 'test') {
      console.log(`\n================== [MOCK EMAIL SERVICE] ==================`);
      console.log(`Provider: ${this.provider.toUpperCase()} (HTTPS API)`);
      console.log(`From:     ${this.from}`);
      console.log(`To:       ${to}`);
      console.log(`Subject:  ${subject}`);
      console.log(`--- Plain Text Preview ---\n${text}`);
      console.log(`==========================================================\n`);
      return { status: 'MOCKED', id: 'mock-mail-' + Date.now(), recipient: to };
    }

    try {
      if (this.provider === 'brevo') {
        // Brevo (Sendinblue) HTTPS API v3
        const senderMatch = this.from.match(/^(.*?)\s*<(.+)>$/);
        const senderName = senderMatch ? senderMatch[1].trim() : 'Baramati Messwala';
        const senderEmail = senderMatch ? senderMatch[2].trim() : this.from;

        const payload = {
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to }],
          subject,
          htmlContent: html,
          textContent: text,
        };

        const response = await axios.post('https://api.brevo.com/v3/smtp/email', payload, {
          headers: {
            'api-key': this.apiKey,
            'Content-Type': 'application/json',
          },
          timeout: 10000,
        });

        console.log(`[EmailService:Brevo] Email sent to ${to}. MessageId: ${response.data?.messageId}`);
        return { status: 'SENT', messageId: response.data?.messageId };
      } else {
        // Resend HTTPS API (default)
        const payload = {
          from: this.from,
          to: [to],
          subject,
          html,
          text,
        };

        const response = await axios.post('https://api.resend.com/emails', payload, {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 10000,
        });

        console.log(`[EmailService:Resend] Email sent to ${to}. ID: ${response.data?.id}`);
        return { status: 'SENT', id: response.data?.id };
      }
    } catch (error) {
      const errData = error.response?.data || error.message;
      console.error(`[EmailService Error] Failed to send email via ${this.provider}:`, errData);
      return { status: 'FAILED', error: errData };
    }
  }

  /**
   * Bilingual (Marathi + English) Password Reset Email
   */
  async sendPasswordResetEmail({ to, customerName = 'ग्राहक', resetUrl, expiresInMinutes = 15 }) {
    const subject = '🔐 पासवर्ड रीसेट लिंक (Password Reset Link) - Baramati Messwala (MessMate)';

    const text = `बारामती मेसवाला (Baramati Messwala) • MessMate - पासवर्ड रीसेट विनंती

नमस्कार ${customerName},

आपल्या बारामती मेसवाला (MessMate) खात्याचा पासवर्ड / पिन रीसेट करण्यासाठी खालील लिंकवर क्लिक करा:
${resetUrl}

(To reset your password/PIN for Baramati Messwala (MessMate), click the link above or paste it in your browser.)

⏰ वेळ मर्यादा: ही लिंक ${expiresInMinutes} मिनिटांसाठी वैध आहे.
सुरक्षेसाठी ही लिंक फक्त एकदाच वापरता येईल (Single-use only).
जर आपण ही विनंती केली नसेल, तर कृपया या ईमेलकडे दुर्लक्ष करा. आपले खाते सुरक्षित आहे.

- बारामती मेसवाला (Baramati Messwala) व्यवस्थापन
हेल्पलाइन: +91 9209184035`;

    const html = `<!DOCTYPE html>
<html lang="mr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>पासवर्ड रीसेट लिंक</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f6f3f0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f6f3f0; padding: 30px 15px;">
    <tr>
      <td align="center">
        <table width="100%" max-width="540" style="max-width: 540px; background-color: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 25px rgba(43, 18, 8, 0.08); border: 1px solid #e8ded8;">
          <!-- Brand Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #205D48 0%, #123F30 100%); padding: 32px 24px; text-align: center;">
              <div style="display: inline-block; width: 56px; height: 56px; line-height: 56px; border-radius: 50%; background-color: #FAF6ED; border: 3px solid #FFC94A; font-size: 20px; font-weight: 900; color: #123F30; margin-bottom: 12px;">
                BM
              </div>
              <h1 style="color: #ffffff; margin: 0 0 6px 0; font-size: 24px; font-weight: 900; letter-spacing: -0.5px;">
                बारामती मेसवाला • MessMate
              </h1>
              <p style="color: #FFC94A; margin: 0; font-size: 13px; font-weight: 600;">
                Baramati Messwala • स्वच्छ, ताजे आणि घरगुती जेवण
              </p>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding: 32px 28px; color: #2D312E; line-height: 1.6;">
              <h2 style="font-size: 19px; font-weight: 800; color: #123F30; margin: 0 0 16px 0;">
                पासवर्ड रीसेट विनंती (Password Reset Request)
              </h2>

              <p style="font-size: 14px; margin: 0 0 18px 0; color: #4B5563;">
                नमस्कार <strong>${customerName}</strong>,
              </p>

              <p style="font-size: 14px; margin: 0 0 24px 0; color: #4B5563;">
                आपल्या बारामती मेसवाला (MessMate) खात्याचा पासवर्ड किंवा पिन रीसेट करण्यासाठी खालील बटणावर क्लिक करा:
              </p>

              <!-- Action Button -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin: 28px 0;">
                <tr>
                  <td align="center">
                    <a href="${resetUrl}" target="_blank" style="display: inline-block; background-color: #205D48; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 12px; font-size: 15px; font-weight: 800; box-shadow: 0 4px 14px rgba(32, 93, 72, 0.3);">
                      नवीन पासवर्ड सेट करा (Reset Password) →
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Notice Box -->
              <div style="background-color: #FFFBEB; border: 1px solid #FDE68A; border-radius: 12px; padding: 14px 16px; margin: 24px 0; font-size: 13px; color: #92400E;">
                <div style="font-weight: 800; margin-bottom: 4px;">⏰ वेळ मर्यादा: ${expiresInMinutes} मिनिटे</div>
                <div>सुरक्षेसाठी ही लिंक फक्त एकदाच वापरता येईल. जर आपण ही विनंती केली नसेल, तर कृपया या संदेशाकडे दुर्लक्ष करा.</div>
              </div>

              <!-- Fallback Link -->
              <p style="font-size: 12px; color: #6B7280; margin: 24px 0 0 0; word-break: break-all;">
                बटण काम करत नसल्यास खालील लिंक कॉपी करून ब्राउझरमध्ये उघडा:<br>
                <a href="${resetUrl}" style="color: #D70D2E; text-decoration: underline;">${resetUrl}</a>
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #FAF6ED; padding: 20px 28px; border-top: 1px solid #E5E7EB; text-align: center; font-size: 12px; color: #556159;">
              <div>बारामती मेसवाला (Baramati Messwala) • MessMate • बारामती, महाराष्ट्र</div>
              <div style="margin-top: 4px;">हेल्पलाइन: +91 9209184035</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    return this.sendEmail({ to, subject, html, text });
  }
}

export const emailService = new EmailService();
export default emailService;
