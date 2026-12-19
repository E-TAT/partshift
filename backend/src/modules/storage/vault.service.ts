import { Injectable, Logger } from '@nestjs/common';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export type StorageProvider = 'r2' | 's3' | 'local';
export type EvidenceStatus = 'VAULT_READY' | 'LEGACY_REUPLOAD_REQUIRED' | 'MISSING';

const MAGIC_PREFIX = Buffer.from('PSENC1', 'utf8');
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const HEADER_LENGTH = MAGIC_PREFIX.length + IV_LENGTH + AUTH_TAG_LENGTH;
const DEV_FALLBACK_KEY = 'partshift-dev-kyc-vault-key-change-in-production';
const EXAMPLE_HEX_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
export const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads', 'kyc');

function isPlaceholderValue(val?: string | null): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  return (
    trimmed === DEV_FALLBACK_KEY ||
    trimmed.toLowerCase() === EXAMPLE_HEX_KEY ||
    trimmed === 'partshift_minio' ||
    trimmed === 'partshift_minio_secret' ||
    /replace_with|<[^>]+>|change_me|your-|dev_jwt/i.test(trimmed)
  );
}

@Injectable()
export class VaultService {
  private readonly logger = new Logger(VaultService.name);
  private readonly encryptionKey: Buffer;
  private readonly provider: StorageProvider;
  private readonly bucket: string | null;
  private readonly s3Client: S3Client | null;

  constructor() {
    const isProd = process.env.NODE_ENV === 'production';
    const rawKey = process.env.KYC_ENCRYPTION_KEY?.trim();

    if (isProd && isPlaceholderValue(rawKey)) {
      throw new Error(
        'FATAL: KYC_ENCRYPTION_KEY must be configured with a non-placeholder key in production',
      );
    }

    this.encryptionKey = crypto
      .createHash('sha256')
      .update(rawKey || DEV_FALLBACK_KEY, 'utf8')
      .digest();

    const requested = (process.env.STORAGE_PROVIDER || '').trim().toLowerCase();
    const bucket = (process.env.S3_BUCKET || '').trim();
    const accessKeyId = (process.env.S3_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY || '').trim();
    const secretAccessKey = (
      process.env.S3_SECRET_ACCESS_KEY ||
      process.env.S3_SECRET_KEY ||
      ''
    ).trim();
    const endpoint = (process.env.S3_ENDPOINT || '').trim();
    const region = (process.env.S3_REGION || '').trim();

    const wantsRemote = requested === 'r2' || requested === 's3';
    const hasRemoteCreds = Boolean(
      bucket &&
        !isPlaceholderValue(bucket) &&
        accessKeyId &&
        !isPlaceholderValue(accessKeyId) &&
        secretAccessKey &&
        !isPlaceholderValue(secretAccessKey) &&
        (requested !== 'r2' || (endpoint && !isPlaceholderValue(endpoint))),
    );

    if (isProd && (!wantsRemote || !hasRemoteCreds)) {
      throw new Error(
        'FATAL: Production requires STORAGE_PROVIDER=r2|s3 with valid S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, and S3_ENDPOINT credentials',
      );
    }

    if (wantsRemote && hasRemoteCreds) {
      this.provider = requested as 'r2' | 's3';
      this.bucket = bucket;
      this.s3Client = new S3Client({
        region: region || (this.provider === 'r2' ? 'auto' : 'us-east-1'),
        ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
    } else {
      if (wantsRemote && !hasRemoteCreds) {
        this.logger.warn(
          `STORAGE_PROVIDER=${requested} requested but S3/R2 credentials are incomplete; falling back to encrypted local disk`,
        );
      }
      this.provider = 'local';
      this.bucket = null;
      this.s3Client = null;
    }
  }

  getProvider(): StorageProvider {
    return this.provider;
  }

  static isLegacyUrl(url?: string | null): boolean {
    if (!url) return false;
    const trimmed = url.trim();
    return (
      trimmed.includes('sandbox-storage.partshift.local') ||
      (!trimmed.startsWith('/api/v1/storage/kyc/') && /^https?:\/\//i.test(trimmed))
    );
  }

  static getEvidenceStatus(url?: string | null): EvidenceStatus {
    if (!url || !url.trim()) return 'MISSING';
    if (VaultService.isLegacyUrl(url)) return 'LEGACY_REUPLOAD_REQUIRED';
    if (url.trim().startsWith('/api/v1/storage/kyc/')) return 'VAULT_READY';
    return 'LEGACY_REUPLOAD_REQUIRED';
  }

  isPsenc1Encrypted(payload: Buffer): boolean {
    return (
      payload.length >= HEADER_LENGTH &&
      payload.subarray(0, MAGIC_PREFIX.length).equals(MAGIC_PREFIX)
    );
  }

  encryptBuffer(plain: Buffer): Buffer {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([MAGIC_PREFIX, iv, authTag, ciphertext]);
  }

  decryptBuffer(payload: Buffer): Buffer {
    if (
      payload.length < MAGIC_PREFIX.length ||
      !payload.subarray(0, MAGIC_PREFIX.length).equals(MAGIC_PREFIX)
    ) {
      return payload;
    }

    if (payload.length < HEADER_LENGTH) {
      throw new Error('Corrupted encrypted KYC payload: truncated PSENC1 header');
    }

    const iv = payload.subarray(MAGIC_PREFIX.length, MAGIC_PREFIX.length + IV_LENGTH);
    const authTag = payload.subarray(
      MAGIC_PREFIX.length + IV_LENGTH,
      HEADER_LENGTH,
    );
    const ciphertext = payload.subarray(HEADER_LENGTH);

    const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  async putEncryptedObject(
    ownerId: string,
    fileName: string,
    plainBuffer: Buffer,
    mimeType: string,
  ): Promise<{ provider: StorageProvider; key: string; encryptedBytes: number }> {
    const safeOwner = this.sanitizeSegment(ownerId);
    const safeName = this.sanitizeSegment(path.basename(fileName));
    const encrypted = this.encryptBuffer(plainBuffer);
    const objectKey = `kyc/${safeOwner}/${safeName}`;

    if (this.s3Client && this.bucket) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
          Body: encrypted,
          ContentType: 'application/octet-stream',
          Metadata: {
            'original-mime-type': mimeType,
            encryption: 'PSENC1',
          },
        }),
      );
      return {
        provider: this.provider,
        key: objectKey,
        encryptedBytes: encrypted.length,
      };
    }

    const userDir = path.join(UPLOAD_ROOT, safeOwner);
    await fs.promises.mkdir(userDir, { recursive: true });
    await fs.promises.writeFile(path.join(userDir, safeName), encrypted);

    return {
      provider: 'local',
      key: objectKey,
      encryptedBytes: encrypted.length,
    };
  }

  async getDecryptedObject(
    ownerId: string,
    fileName: string,
  ): Promise<{ buffer: Buffer; mimeType?: string; provider: StorageProvider } | null> {
    const safeOwner = this.sanitizeSegment(ownerId);
    const safeName = this.sanitizeSegment(path.basename(fileName));
    const objectKey = `kyc/${safeOwner}/${safeName}`;

    if (this.s3Client && this.bucket) {
      try {
        const res = await this.s3Client.send(
          new GetObjectCommand({
            Bucket: this.bucket,
            Key: objectKey,
          }),
        );
        if (!res.Body) {
          return null;
        }
        const bytes = await res.Body.transformToByteArray();
        return {
          buffer: this.decryptBuffer(Buffer.from(bytes)),
          mimeType: res.Metadata?.['original-mime-type'],
          provider: this.provider,
        };
      } catch (err: unknown) {
        const awsErr = err as {
          name?: string;
          $metadata?: { httpStatusCode?: number };
        };
        if (awsErr?.name === 'NoSuchKey' || awsErr?.$metadata?.httpStatusCode === 404) {
          const fallback = await this.readLocalDecrypted(safeOwner, safeName);
          return fallback ? { buffer: fallback, provider: 'local' } : null;
        }
        throw err;
      }
    }

    const localBuffer = await this.readLocalDecrypted(safeOwner, safeName);
    return localBuffer ? { buffer: localBuffer, provider: 'local' } : null;
  }

  private async readLocalDecrypted(
    safeOwner: string,
    safeName: string,
  ): Promise<Buffer | null> {
    const fullPath = path.join(UPLOAD_ROOT, safeOwner, safeName);
    if (!fs.existsSync(fullPath)) {
      return null;
    }
    const raw = await fs.promises.readFile(fullPath);
    return this.decryptBuffer(raw);
  }

  private sanitizeSegment(value: string): string {
    if (
      !value ||
      value === '.' ||
      value === '..' ||
      value.includes('/') ||
      value.includes('\\')
    ) {
      throw new Error(`Invalid storage path segment: ${value}`);
    }
    return value;
  }
}
