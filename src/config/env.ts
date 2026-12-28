import type { AppConfig, ServiceAccount, TelegramConfig } from './schema.js';
import { AppEnvSchema, ArchiveEnvSchema, TelegramEnvSchema } from './schema.js';

export function loadAppConfig(
  rawEnv: NodeJS.ProcessEnv = process.env,
): AppConfig {
  return AppEnvSchema.parse({
    BVK_URL: rawEnv.BVK_URL,
  });
}

export function loadTelegramConfig(
  rawEnv: NodeJS.ProcessEnv = process.env,
): TelegramConfig {
  return TelegramEnvSchema.parse({
    TELEGRAM_BOT_TOKEN: rawEnv.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: rawEnv.TELEGRAM_CHAT_ID,
    TELEGRAM_DRY_RUN: rawEnv.TELEGRAM_DRY_RUN,
  });
}

/** The key of the archive database, or null when the archive is not set up. */
export function loadServiceAccount(
  rawEnv: NodeJS.ProcessEnv = process.env,
): ServiceAccount | null {
  const { FIREBASE_SERVICE_ACCOUNT } = ArchiveEnvSchema.parse({
    FIREBASE_SERVICE_ACCOUNT: rawEnv.FIREBASE_SERVICE_ACCOUNT,
  });

  return FIREBASE_SERVICE_ACCOUNT ?? null;
}
