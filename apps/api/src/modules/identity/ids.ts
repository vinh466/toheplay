// A profile id is a UUIDv4 the client generates (identity spec §3.2).
export const UUID_V4_PATTERN = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$';
const UUID_V4 = new RegExp(UUID_V4_PATTERN);

export function isUuidV4(value: string): boolean {
  return UUID_V4.test(value);
}
