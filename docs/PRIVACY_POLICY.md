# MessMate – Privacy Policy & Data Handling (`Baramati Messwala`)

**Application:** MessMate (`in.baramatimesswala.messmate`)  
**Business:** Baramati Messwala

## 1. Data Collected
- **Student / Customer Registration:** 10-digit mobile number, password (hashed via `bcryptjs`, never stored in plaintext), age, gender, and selected meal plan (`One Time` / `Two Times`).
- **Operational Records:** Meal attendance logs (QR scan timestamps), meal skip requests, extra meal bookings, monthly invoices, and UPI/cash payment proofs.
- **Device Permissions (Android APK):**
  - `INTERNET` & `ACCESS_NETWORK_STATE`: Communicating securely over HTTPS (`usesCleartextTraffic="false"`) with the MessMate API.
  - `CAMERA`: Used solely for scanning MessMate QR attendance codes when initiated by the user.
  - `POST_NOTIFICATIONS`: Used only when Firebase Cloud Messaging (FCM) notifications are enabled by the user.

## 2. Data Storage & Access Controls
- Customer records live in Supabase PostgreSQL (`kaiimhojwfgefbkiwzkm`) behind role-based JWT authentication.
- Payment screenshots and invoice PDFs are stored in private Supabase Storage buckets accessible only via authenticated signed URLs scoped to the owning customer or admin.
- Database backups (`database-backups`) are private and inaccessible to customers or public URLs.

## 3. Data Retention & Client Ownership
- Customers may contact Baramati Messwala management to update profile details or deactivate accounts.
- All business data, domain registration, and cloud accounts remain under Baramati Messwala ownership.
