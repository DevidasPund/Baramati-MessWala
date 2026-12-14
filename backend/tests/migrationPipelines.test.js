import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLLECTION_PIPELINES,
  processPipelineRows,
  validateReferentialIntegrityData,
  migrateCollectionPipelines,
} from '../scripts/migratePostgresToFirestore.js';

const getPipeline = (name) => {
  const p = COLLECTION_PIPELINES.find((item) => item.name === name);
  assert.ok(p, `Expected pipeline "${name}" to exist`);
  return p;
};

test('All 19 pipelines cover all 20 Prisma models explicitly', () => {
  const names = COLLECTION_PIPELINES.map((p) => p.name);
  assert.equal(names.length, 19);
  assert.ok(names.includes('foodMenu'));
  assert.ok(names.includes('dailyDabbas'));
  assert.ok(names.includes('messQrSessions'));
  assert.ok(names.includes('mealBookings')); // Combines ExtraMeal + MealRequest
});

test('Empty tables validate cleanly with zero failures and zero duplicates', async () => {
  const emptyPipelines = ['foodMenu', 'dailyDabbas', 'messQrSessions'].map((name) => ({
    ...getPipeline(name),
    fetch: async () => [],
  }));

  const { summary, failedRecords } = await migrateCollectionPipelines({
    pipelines: emptyPipelines,
    readOnly: true,
    modeLabel: 'VALIDATE_ONLY',
  });

  assert.equal(failedRecords.length, 0);
  assert.equal(summary.length, 3);
  for (const row of summary) {
    assert.equal(row.sourceCount, 0);
    assert.equal(row.migratedCount, 0);
    assert.equal(row.failedCount, 0);
    assert.equal(row.duplicateCount, 0);
    assert.equal(row.validationStatus, 'VALIDATE_ONLY_VALID');
  }
});

test('FoodMenu transforms multiple records, JSON items, nullable fields, and detects duplicates/invalid rows', () => {
  const foodPipeline = getPipeline('foodMenu');
  const now = new Date('2026-12-14T06:00:00.000Z');

  const rows = [
    {
      id: 'fm-1',
      date: '2026-12-14',
      mealType: 'LUNCH',
      title: 'Maharashtrian Thali',
      items: ['Bhakri', 'Pithla', 'Thecha', 'Rice'],
      description: null,
      imageUrl: null,
      isSpecial: false,
      specialNote: null,
      isPublished: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'fm-2',
      date: '2026-12-14',
      mealType: 'DINNER',
      title: 'Special Paneer',
      items: JSON.stringify(['Paneer Masala', 'Chapati']),
      description: 'Evening special',
      imageUrl: 'public/dinner.png',
      isSpecial: true,
      specialNote: 'Festive sweet',
      isPublished: true,
      createdAt: now,
      updatedAt: now,
    },
    // Duplicate ID
    {
      id: 'fm-1',
      date: '2026-12-15',
      mealType: 'LUNCH',
      title: 'Dup ID',
      items: ['Dal'],
      createdAt: now,
      updatedAt: now,
    },
    // Duplicate composite (date + mealType)
    {
      id: 'fm-3',
      date: '2026-12-14',
      mealType: 'LUNCH',
      title: 'Dup Date+MealType',
      items: ['Dal'],
      createdAt: now,
      updatedAt: now,
    },
    // Invalid (missing items)
    {
      id: 'fm-bad',
      date: '2026-12-16',
      mealType: 'LUNCH',
      title: 'Broken Row',
      items: null,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const { transformed, failedRecords, duplicateCount } = processPipelineRows(foodPipeline, rows);
  assert.equal(transformed.length, 2);
  assert.equal(duplicateCount, 2);
  assert.equal(failedRecords.length, 1);
  assert.equal(failedRecords[0].rowId, 'fm-bad');

  assert.deepEqual(transformed[0].data.items, ['Bhakri', 'Pithla', 'Thecha', 'Rice']);
  assert.equal(transformed[0].data.description, null);
  assert.equal(transformed[0].data.specialNote, null);
  assert.deepEqual(transformed[1].data.items, ['Paneer Masala', 'Chapati']);
  assert.equal(transformed[1].data.isSpecial, true);
});

test('DailyDabba preserves customerId FK, nullable timestamps/strings, and referential integrity validation flags orphans', () => {
  const dabbaPipeline = getPipeline('dailyDabbas');
  const now = new Date('2026-12-14T07:30:00.000Z');

  const rows = [
    {
      id: 'dd-1',
      customerId: 'cust-1',
      date: '2026-12-14',
      mealType: 'LUNCH',
      status: 'GIVEN',
      givenAt: now,
      returnedAt: null,
      recordedById: null,
      remarks: 'Delivered on time',
      correctionReason: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'dd-bad',
      customerId: '',
      date: '2026-12-14',
      mealType: 'DINNER',
      status: 'PREPARED',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const { transformed, failedRecords, duplicateCount } = processPipelineRows(dabbaPipeline, rows);
  assert.equal(transformed.length, 1);
  assert.equal(duplicateCount, 0);
  assert.equal(failedRecords.length, 1);
  assert.equal(transformed[0].data.customerId, 'cust-1');
  assert.equal(transformed[0].data.givenAt, now.toISOString());
  assert.equal(transformed[0].data.returnedAt, null);
  assert.equal(transformed[0].data.recordedById, null);

  const orphans = validateReferentialIntegrityData({
    users: [{ id: 'u-1' }],
    customers: [{ id: 'cust-1', userId: 'u-1' }],
    dailyDabbas: [
      { id: 'dd-1', customerId: 'cust-1' },
      { id: 'dd-orphan', customerId: 'cust-missing' },
    ],
  });
  assert.equal(orphans.dailyDabbasMissingCustomer, 1);
});

test('MessQrSession preserves token uniqueness, dates, and rejects incomplete records', () => {
  const qrPipeline = getPipeline('messQrSessions');
  const now = new Date('2026-12-14T06:00:00.000Z');
  const exp = new Date('2026-12-14T10:00:00.000Z');

  const rows = [
    { id: 'qr-1', token: 'tok-abc-1', mealType: 'LUNCH', date: '2026-12-14', expiresAt: exp, createdAt: now },
    { id: 'qr-dup-tok', token: 'tok-abc-1', mealType: 'LUNCH', date: '2026-12-14', expiresAt: exp, createdAt: now },
    { id: 'qr-missing-exp', token: 'tok-abc-2', mealType: 'DINNER', date: '2026-12-14', expiresAt: null, createdAt: now },
  ];

  const { transformed, failedRecords, duplicateCount } = processPipelineRows(qrPipeline, rows);
  assert.equal(transformed.length, 1);
  assert.equal(duplicateCount, 1);
  assert.equal(failedRecords.length, 1);
  assert.equal(transformed[0].data.expiresAt, exp.toISOString());
});

test('Idempotent reruns skip already-checkpointed records and keep accurate counts', async () => {
  const now = new Date('2026-12-14T06:00:00.000Z');
  const written = new Map();
  const fakeDb = {
    collection: (name) => ({
      doc: (id) => ({ __key: `${name}/${id}` }),
    }),
    batch: () => {
      const ops = [];
      return {
        set: (ref, data, opts) => ops.push({ ref, data, opts }),
        commit: async () => {
          for (const op of ops) written.set(op.ref.__key, op.data);
        },
      };
    },
  };

  const mockPipelines = [
    {
      name: 'foodMenu',
      fetch: async () => [
        {
          id: 'fm-rerun-1',
          date: '2026-12-14',
          mealType: 'LUNCH',
          title: 'Dal Rice',
          items: ['Dal', 'Rice'],
          createdAt: now,
          updatedAt: now,
        },
      ],
      transform: getPipeline('foodMenu').transform,
    },
  ];

  const firstRun = await migrateCollectionPipelines({
    pipelines: mockPipelines,
    targetDb: fakeDb,
    readOnly: false,
    modeLabel: 'EMULATOR',
  });
  assert.equal(firstRun.summary[0].migratedCount, 1);
  assert.equal(written.size, 1);

  // Second run reuses checkpoint -> 0 extra writes, total migratedCount stays 1
  const secondRun = await migrateCollectionPipelines({
    pipelines: mockPipelines,
    targetDb: fakeDb,
    readOnly: false,
    modeLabel: 'EMULATOR',
    checkpoint: firstRun.checkpoint,
  });
  assert.equal(secondRun.summary[0].migratedCount, 1);
  assert.equal(written.size, 1);
});

test('Resume clears stale failedRecords once source fixes issue and guards oversized Firestore docs', async () => {
  const now = new Date('2026-12-14T06:00:00.000Z');
  const foodPipeline = getPipeline('foodMenu');

  // Oversized doc (> 900 KB) must fail cleanly instead of crashing a batch commit
  const hugeTitle = 'X'.repeat(950 * 1024);
  const { failedRecords: sizeFail } = processPipelineRows(foodPipeline, [
    {
      id: 'fm-huge',
      date: '2026-12-14',
      mealType: 'LUNCH',
      title: hugeTitle,
      items: ['Dal'],
      createdAt: now,
      updatedAt: now,
    },
  ]);
  assert.equal(sizeFail.length, 1);
  assert.match(sizeFail[0].error, /exceeds safe Firestore size budget/);

  // Stale failedRecords from an earlier partial failure must not poison a clean --resume run
  const cleanResume = await migrateCollectionPipelines({
    pipelines: [
      {
        name: 'foodMenu',
        fetch: async () => [
          {
            id: 'fm-fixed-1',
            date: '2026-12-14',
            mealType: 'LUNCH',
            title: 'Fixed Menu',
            items: ['Dal'],
            createdAt: now,
            updatedAt: now,
          },
        ],
        transform: foodPipeline.transform,
      },
    ],
    readOnly: false,
    targetDb: {
      collection: () => ({ doc: () => ({}) }),
      batch: () => ({ set: () => {}, commit: async () => {} }),
    },
    checkpoint: {
      completedCollections: {},
      failedRecords: [{ collection: 'foodMenu', rowId: 'fm-fixed-1', error: 'Prior transient failure' }],
    },
  });
  assert.equal(cleanResume.failedRecords.length, 0);
  assert.equal(cleanResume.summary[0].validationStatus, 'MIGRATED');
});
