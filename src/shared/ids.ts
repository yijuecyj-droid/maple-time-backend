let _seq = 0;

/** Generate a unique, prefixed id, e.g. newId("u") -> "u_lz4k9_3". */
export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(_seq++).toString(36)}`;
}
