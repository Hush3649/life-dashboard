/** The two pieces of Node that supabase/functions/smart-home uses, so the checks need no extra package. */
declare module 'node:crypto' {
  interface Hash { update(s: string): Hash; digest(as: 'hex' | 'base64'): string }
  export const createHash: (kind: string) => Hash;
  export const createHmac: (kind: string, secret: string) => Hash;
  export const randomUUID: () => string;
}
