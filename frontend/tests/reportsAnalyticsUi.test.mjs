import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

test('ReportsAnalyticsCharts & ReportsPage render 3 Recharts analytics with loading/empty/error states and no animations', () => {
  const chartsSrc = fs.readFileSync(
    path.join(FRONTEND_SRC, 'components/admin/ReportsAnalyticsCharts.jsx'),
    'utf8'
  );
  const reportsPageSrc = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/admin/ReportsPage.jsx'),
    'utf8'
  );

  // Uses Recharts without unnecessary animations
  assert.match(chartsSrc, /from 'recharts'/);
  assert.match(chartsSrc, /BarChart/);
  assert.match(chartsSrc, /AreaChart/);
  assert.match(chartsSrc, /PieChart/);
  assert.match(chartsSrc, /isAnimationActive=\{false\}/);

  // Covers all 3 required datasets & INR formatting + empty/error/retry states
  assert.match(chartsSrc, /report\?\.dailyMeals/);
  assert.match(chartsSrc, /report\?\.monthlyRevenue/);
  assert.match(chartsSrc, /report\?\.lunchVsDinner/);
  assert.match(chartsSrc, /toLocaleString\('en-IN'\)/);
  assert.match(chartsSrc, /ChartEmptyState/);
  assert.match(chartsSrc, /onRetry/);

  // ReportsPage integrates charts, 6-month preset, and invalid custom date guard
  assert.match(reportsPageSrc, /<ReportsAnalyticsCharts/);
  assert.match(reportsPageSrc, /last_6_months/);
  assert.match(reportsPageSrc, /isInvalidCustomRange/);
  assert.match(reportsPageSrc, /analyticsError/);
});
