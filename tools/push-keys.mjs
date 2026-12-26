// Makes the pair of keys that signs our notifications, as "<public>.<private>".
import { generateKeyPairSync } from 'node:crypto';

const { x, y, d } = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
const point = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]);
process.stdout.write(`${point.toString('base64url')}.${d}`);
