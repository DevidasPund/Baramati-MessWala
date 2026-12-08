import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { WhatsAppService } from '../src/integrations/whatsapp.js';
import prisma from '../src/config/db.js';

test('WhatsApp Safety: Test mode & missing credentials never call Meta API', async (t) => {
  const origPost = axios.post;
  const origCreate = prisma.notification.create;
  let metaApiCalled = false;
  let loggedStatus = null;

  axios.post = async () => {
    metaApiCalled = true;
    throw new Error('Meta API should NEVER be called in test mode!');
  };
  prisma.notification.create = async ({ data }) => {
    loggedStatus = data.deliveryStatus;
    return { id: 'mock-notif-1', ...data };
  };

  t.after(() => {
    axios.post = origPost;
    prisma.notification.create = origCreate;
  });

  await t.test('1. Test mode blocks live Meta API even when WHATSAPP_ENABLED=true and credentials exist', async () => {
    const origEnabled = process.env.WHATSAPP_ENABLED;
    const origToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const origPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const origQa = process.env.QA_TEST_MODE;

    process.env.WHATSAPP_ENABLED = 'true';
    process.env.WHATSAPP_ACCESS_TOKEN = 'fake_token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '123456';
    process.env.QA_TEST_MODE = 'true';

    const svc = new WhatsAppService();
    const res = await svc.sendNotification({
      customerId: 'cust-test-1',
      phone: '9999999999',
      templateType: 'WELCOME',
      data: { customerName: 'Test', customerCode: 'T-01' },
    });

    assert.equal(metaApiCalled, false);
    assert.equal(loggedStatus, 'MOCKED');
    assert.equal(res.deliveryStatus, 'MOCKED');

    process.env.WHATSAPP_ENABLED = origEnabled;
    process.env.WHATSAPP_ACCESS_TOKEN = origToken;
    process.env.WHATSAPP_PHONE_NUMBER_ID = origPhoneId;
    process.env.QA_TEST_MODE = origQa;
  });

  await t.test('2. Missing credentials do not call Meta API and record MOCKED', async () => {
    const svc = new WhatsAppService();
    svc.isEnabled = true;
    svc.accessToken = '';
    svc.phoneNumberId = '';

    const res = await svc.sendNotification({
      customerId: 'cust-test-2',
      phone: '9999999999',
      templateType: 'WELCOME',
      data: { customerName: 'Test 2', customerCode: 'T-02' },
    });

    assert.equal(metaApiCalled, false);
    assert.equal(res.deliveryStatus, 'MOCKED');
  });
});
