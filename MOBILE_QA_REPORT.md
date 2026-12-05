# MessMate – Mobile QA Report (`320px – 430px`)

**Project:** Baramati MessWala – MessMate  
**Branch:** `upgrade-v2`  
**Tested Mobile Widths:** `320px`, `360px`, `375px`, `390px`, `412px`, `430px` (+ `667x375` Landscape)

---

## 1. Customer Mobile Dashboard (Reference Recreation Verification)

| Section Verified | Mobile Check (`320px` & `375px`) | Result |
|---|---|---|
| Top Header (`BM` yellow badge + `बारामती मेसवाला` + live IST time + `मराठी / EN` switcher) | Rendered cleanly on one row without truncation overlap or wrapping into controls | **PASS** |
| Welcome Prompt (`घरी केव्हा येणार?` + dynamic `शुभ संध्या, राहुल`) | Uses logged-in customer record (`data.customer.name`), zero hardcoded demo data | **PASS** |
| Meal Preparation Status Card (`#205D48` -> `#123F30`, `तयार`, 4 stages) | Horizontal 4-stage indicator (`तयार होत आहे`, `पॅकिंग`, `वाटेत आहे`, `पोहोचले`) reflects real DB delivery/skip status | **PASS** |
| Summary Cards Row (`पुढील जेवण तयार होईल` + Skip Toggle & `हजेरी` SVG Ring) | Side-by-side equal-height 2-column row down to `320px`; switch triggers `POST /api/customer/skip` | **PASS** |
| Billing & Deposit Row (`बाकी बिल` + `UPI ने भरा` & `डिपॉझिट`) | Side-by-side equal-height 2-column row; reads real `pendingBalance`, `advanceBalance`, `invoices`, `payments` | **PASS** |
| Today's Menu (`आजचा मेनू` + `उत्तम आहार` + Lunch & Dinner + Skip/Extra) | Reads real `todayMeals` from API; modal triggers `POST /api/customer/extra` | **PASS** |
| Weekly Attendance (`या आठवड्यात` `सोम मंगळ बुध गुरु शुक्र शनि रवि`) | Maps current IST week against `monthCalendar.days`; Saturday/today highlighted; taps open Day Detail bottom sheet | **PASS** |
| QR Pass & Feedback (`तुमचा QR पास` + 5 stars + `मेसशी संपर्क`) | Renders scannable SVG QR (`#dashboard-qr-svg`), opens fullscreen `230px` QR modal, 5-star feedback posts to `/customer/feedback` | **PASS** |
| Fixed 4-Tab Bottom Navigation (`होम`, `अटेंडन्स`, `बिल`, `प्रोफाइल`) | `position: fixed`, bottom `0px`, forest-green active state (`#205D48`), `pb-24` prevents content overlap on all customer routes | **PASS** |
| Language Switch (`मराठी` <-> `EN`) | Immediately switches dashboard & bottom nav tabs between Marathi and English without reload | **PASS** |

---

## 2. Mobile Sub-Portals & Admin / Staff Summary

| Portal | Mobile Widths Verified | Key Mobile Findings Fixed | Status |
|---|---|---|---|
| **Public Website** (8 routes) | `320px`, `360px`, `375px`, `390px`, `412px`, `430px` | Hamburger drawer synced to `lg:hidden` outside blurred header; zero overflow across all 8 pages | **PASS** |
| **Customer Portal** (11 routes) | `320px`–`430px` (`84` sweeps) | Fixed `403` on `/customer/attendance`, fixed `404` on `/customer/notifications`, fixed subscription lookup on `/customer/subscription`, replaced token query links on `/customer/bills`, added horizontal KPI scrolling | **PASS** |
| **Staff Terminal** (4 routes) | `320px`, `375px`, `430px` (`24` sweeps) | Mounted `/staff/*` routes, fixed `/staff/search` endpoint & IST date filter, verified QR scan token marking & bottom nav | **PASS** |
| **Admin Dashboard** (19 routes) | `320px`, `375px`, `430px` | Horizontal snap-scrolling KPI cards (`heightDiff: 0`, next card peek), responsive drawer lock, added `/admin/staff` management route, fixed `/notifications/announcements` | **PASS** |

> **Hardware Limitation Note:** Physical device webcam hardware streams (`Html5Qrcode` camera permission dialog on physical Android/iOS Chrome) are **NOT TESTED** in headless Chromium; manual token entry and backend QR scan verification APIs (`POST /api/attendance/scan-customer-qr`) were verified **PASS**.
