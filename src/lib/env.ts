export class ConfigError extends Error {}

export function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new ConfigError(`${name} is not set`);
  return v;
}

export const supabaseEnv = () => ({ url: requireEnv("SUPABASE_URL"), serviceKey: requireEnv("SUPABASE_SERVICE_ROLE_KEY") });
export const vapidEnv = () => ({
  publicKey: requireEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY"),
  privateKey: requireEnv("VAPID_PRIVATE_KEY"),
  subject: requireEnv("VAPID_SUBJECT"),
});
