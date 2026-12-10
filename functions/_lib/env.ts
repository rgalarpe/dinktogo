export interface PagesEnv {
  GOOGLE_CLIENT_ID: string;
  COOKIE_SIGNING_SECRET: string;
  ORDS_BASE_URL: string;
  ORDS_CLIENT_ID: string;
  ORDS_CLIENT_SECRET: string;
  APP_ORIGIN: string;
}

const REQUIRED_ENV_KEYS: readonly (keyof PagesEnv)[] = [
  'GOOGLE_CLIENT_ID',
  'COOKIE_SIGNING_SECRET',
  'ORDS_BASE_URL',
  'ORDS_CLIENT_ID',
  'ORDS_CLIENT_SECRET',
  'APP_ORIGIN',
];

export function assertPagesEnv(env: Partial<PagesEnv>): PagesEnv {
  const missing = REQUIRED_ENV_KEYS.filter((key) => {
    const val = env[key];
    return typeof val !== 'string' || val.trim().length === 0;
  });

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  return env as PagesEnv;
}
