function isHttpOrigin(value) {
  const url = URL.parse(value);
  return url?.origin === value && ['http:', 'https:'].includes(url.protocol);
}

export function loadConfig(env = process.env) {
  const {
    MONGO_DB_URI: mongoUri,
    PORT: rawPort = '3001',
    NODE_ENV: nodeEnv = 'development',
    JWT_ACCESS_SECRET: accessSecret,
    ADMIN_ENROLLMENT_SECRET: adminEnrollmentSecret,
    MONITORING_AGENT_TOKEN: monitoringAgentToken,
    MARKETGUARD_API_URL: marketguardUrl,
    MARKETGUARD_API_KEY: marketguardKey,
    CORS_ORIGINS: rawOrigins = 'http://localhost:5173,http://localhost:5174',
  } = env;

  const port = Number(rawPort);
  const corsOrigins = typeof rawOrigins === 'string'
    ? rawOrigins.split(',').map((item) => item.trim()).filter(Boolean)
    : [];
  const invalid = [];

  if (typeof mongoUri !== 'string' || !/^mongodb(?:\+srv)?:\/\//.test(mongoUri)) invalid.push('MONGO_DB_URI');
  if (!Number.isInteger(port) || port < 1 || port > 65535) invalid.push('PORT');
  if (!['development', 'test', 'production'].includes(nodeEnv)) invalid.push('NODE_ENV');
  if (typeof accessSecret !== 'string' || accessSecret.length < 32) invalid.push('JWT_ACCESS_SECRET');
  if (adminEnrollmentSecret !== undefined
    && (typeof adminEnrollmentSecret !== 'string' || adminEnrollmentSecret.length < 32)) {
    invalid.push('ADMIN_ENROLLMENT_SECRET');
  }
  if (typeof rawOrigins !== 'string' || !corsOrigins.every(isHttpOrigin)) invalid.push('CORS_ORIGINS');
  if (monitoringAgentToken !== undefined && (typeof monitoringAgentToken !== 'string' || monitoringAgentToken.length < 32)) {
    invalid.push('MONITORING_AGENT_TOKEN');
  }
  if (marketguardUrl || marketguardKey) {
    if (!isHttpOrigin(marketguardUrl)) invalid.push('MARKETGUARD_API_URL');
    if (typeof marketguardKey !== 'string' || marketguardKey.length < 32) invalid.push('MARKETGUARD_API_KEY');
  }
  if (invalid.length) {
    throw new Error('Missing or invalid environment settings: ' + invalid.join(', '));
  }

  return {
    mongoUri,
    port,
    secureCookies: nodeEnv === 'production',
    accessSecret: new TextEncoder().encode(accessSecret),
    adminEnrollmentSecret,
    monitoringAgentToken,
    marketguard: marketguardUrl && marketguardKey ? { url: marketguardUrl, key: marketguardKey } : undefined,
    corsOrigins,
  };
}
