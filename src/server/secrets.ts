const ALPHABET = 'abcdefghjkmnpqrstvwxyz0123456789'; // 32 characters, so every byte maps evenly

export function randomCode(length: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => ALPHABET[byte % 32]).join('');
}

/** Logins are stored only as hashes, so reading the database signs nobody in. */
export async function hash(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
