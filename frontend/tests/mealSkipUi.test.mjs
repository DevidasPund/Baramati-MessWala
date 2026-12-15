import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

test('OneTapMealSkipCard & Admin ExtraMealsPage satisfy UI requirements without stale 24h-only copy', () => {
  const card = fs.readFileSync(
    path.join(FRONTEND_SRC, 'components/customer/OneTapMealSkipCard.jsx'),
    'utf8'
  );
  const subPage = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/customer/CustomerSubscriptionPage.jsx'),
    'utf8'
  );
  const dashPage = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/customer/CustomerDashboardPage.jsx'),
    'utf8'
  );
  const extraPage = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/customer/CustomerExtraMealsPage.jsx'),
    'utf8'
  );
  const adminExtraPage = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/admin/ExtraMealsPage.jsx'),
    'utf8'
  );

  // Customer UI wiring & required states
  assert.match(card, /\/customer\/skip-status/);
  assert.match(card, /api\.post\('\/customer\/skip'/);
  assert.match(card, /of \$\{monthly\.limit\} days used/);
  assert.match(card, /monthly\.limitReached/);
  assert.match(card, /includesDinner \?/);
  assert.match(card, /minFutureDateIST/);

  // Embedded cleanly on Dashboard, Subscription, and ExtraMeals pages
  assert.match(dashPage, /<OneTapMealSkipCard/);
  assert.match(subPage, /<OneTapMealSkipCard/);
  assert.match(extraPage, /<OneTapMealSkipCard/);

  // Conflicting static 24h copy replaced with clear same-day cutoff + future 24h rule
  assert.doesNotMatch(subPage, /किमान २४ तास आधी 'अतिरिक्त जेवण \/ रजा'/);
  assert.match(subPage, /कटऑफ वेळेपूर्वी/);
  assert.match(subPage, /पुढील तारखेचे जेवण स्किप/);

  // Admin approval integration for Meal Skip requests
  assert.match(adminExtraPage, /\/extra-meals\/requests/);
  assert.match(adminExtraPage, /\/extra-meals\/requests\/\$\{decisionModal\.id\}\/status/);
});
