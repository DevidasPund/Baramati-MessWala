import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('5000'),
  NODE_ENV: z.enum(['development', 'production', 'test', 'staging']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DIRECT_URL: z.string().optional(),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters long'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  FRONTEND_URL: z.string().optional(),
  CORS_ALLOWED_ORIGINS: z.string().optional(),
  EMAIL_PROVIDER: z.enum(['resend', 'brevo']).default('resend'),
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  FIREBASE_STORAGE_BUCKET: z.string().optional(),
  FIREBASE_DATABASE_URL: z.string().optional(),
  WHATSAPP_ENABLED: z.string().default('false'),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().optional(),
  WHATSAPP_API_VERSION: z.string().default('v21.0'),
  UPLOAD_DIR: z.string().default('uploads'),
});

export const validateEnv = () => {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error('❌ Environment Variable Validation Errors:');
    result.error.issues.forEach((issue) => {
      console.error(`   - ${issue.path.join('.')}: ${issue.message}`);
    });
    throw new Error('Invalid environment configuration. Check backend/.env');
  }

  const envData = result.data;

  // Refuse to start in production if FRONTEND_URL is missing
  if (envData.NODE_ENV === 'production' && (!process.env.FRONTEND_URL || !process.env.FRONTEND_URL.trim())) {
    console.error('\n❌ FATAL CONFIGURATION ERROR:');
    console.error('FRONTEND_URL is mandatory in production environment.');
    console.error('Refusing to start without a valid FRONTEND_URL environment variable.\n');
    throw new Error('FRONTEND_URL is required in production environment.');
  }

  // Enforce strong JWT_SECRET in production and staging
  const isStrictEnv = envData.NODE_ENV === 'production' || envData.NODE_ENV === 'staging' || process.env.APP_ENV === 'staging';
  if (isStrictEnv) {
    const jwtSecret = envData.JWT_SECRET || '';
    const weakPatterns = ['messmate_super_secret', 'changeme', 'change_me', 'your_secret', 'secret123'];
    const lowerSecret = jwtSecret.toLowerCase();
    if (jwtSecret.length < 32) {
      throw new Error('FATAL SECURITY ERROR: JWT_SECRET must be at least 32 characters in production/staging.');
    }
    if (weakPatterns.some((pattern) => lowerSecret.includes(pattern))) {
      throw new Error('FATAL SECURITY ERROR: JWT_SECRET contains a forbidden weak/default pattern.');
    }
  }

  if (envData.NODE_ENV === 'production' && (!envData.SUPABASE_URL || !envData.SUPABASE_SERVICE_ROLE_KEY)) {
    console.warn('WARNING: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing; uploaded images will be lost on restart.');
  }
  const isStaging = envData.NODE_ENV === 'staging' || process.env.APP_ENV === 'staging';
  if (isStaging && envData.DATABASE_URL) {
    let dbHost = '';
    try {
      const url = new URL(envData.DATABASE_URL.replace(/^postgresql:\/\//, 'http://'));
      dbHost = url.host;
    } catch {
      dbHost = envData.DATABASE_URL;
    }
    const isProductionHost = dbHost.includes('kaiimhojwfgefbkiwzkm.supabase.co');
    if (isProductionHost) {
      console.error('\n❌ FATAL SECURITY GUARD ABORT:');
      console.error(`NODE_ENV is set to 'staging', but DATABASE_URL points to the PRODUCTION database host (${dbHost})!`);
      console.error('Staging environment must point to an isolated staging database.');
      console.error('Refusing to start.\n');
      throw new Error('Staging environment cannot point to production database host');
    }
  }

  // Prevent staging and production Firebase project IDs from being mixed
  const fbProject = (envData.FIREBASE_PROJECT_ID || '').trim().toLowerCase();
  if (isStaging && (fbProject === 'baramati-messwala' || fbProject === '303461128503')) {
    throw new Error('FATAL SECURITY GUARD: Staging environment cannot use production Firebase project baramati-messwala.');
  }
  if (envData.NODE_ENV === 'production' && (fbProject === 'messmate-staging' || fbProject === 'demo-messmate-local' || fbProject === 'messmate-local')) {
    throw new Error(`FATAL SECURITY GUARD: Production environment cannot use staging/local Firebase project "${fbProject}".`);
  }

  return envData;
};

export default validateEnv;
