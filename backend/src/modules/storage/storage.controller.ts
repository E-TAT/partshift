import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpStatus,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import * as path from 'path';
import { Response } from 'express';
import { v4 as uuid } from 'uuid';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { VaultService } from './vault.service';

const ALLOWED_KYC_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

function matchesMagicBytes(mime: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (mime === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mime === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

@Controller('storage')
@UseGuards(JwtAuthGuard)
export class StorageController {
  private readonly vault = new VaultService();

  @Post('kyc-upload')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async uploadKycImage(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      side: 'front' | 'back' | 'selfie' | 'gst';
      mimeType?: string;
      base64Data: string;
    },
  ) {
    if (!body?.base64Data) {
      throw new BadRequestException('base64Data is required');
    }

    const match = body.base64Data.match(/^data:([^;]+);base64,(.+)$/);
    const mime = (match ? match[1] : body.mimeType || 'image/jpeg').trim().toLowerCase();
    if (!ALLOWED_KYC_MIMES.has(mime)) {
      throw new BadRequestException('Unsupported file type. Allowed: JPEG, PNG, WEBP, PDF');
    }

    const rawB64 = match ? match[2] : body.base64Data;
    const buffer = Buffer.from(rawB64, 'base64');

    if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
      throw new BadRequestException('Image must be between 1 byte and 6 MB');
    }
    if (!matchesMagicBytes(mime, buffer)) {
      throw new BadRequestException('File contents do not match declared MIME type');
    }

    const ext = mime.includes('png')
      ? 'png'
      : mime.includes('webp')
        ? 'webp'
        : mime.includes('pdf')
          ? 'pdf'
          : 'jpg';
    const safeSide = (body.side || 'front').replace(/[^a-z]/gi, '') || 'front';
    const fileName = `${safeSide}_${uuid().slice(0, 10)}.${ext}`;

    const stored = await this.vault.putEncryptedObject(
      user.userId,
      fileName,
      buffer,
      mime,
    );

    return {
      ok: true,
      fileUrl: `/api/v1/storage/kyc/${user.userId}/${fileName}`,
      sizeBytes: buffer.length,
      mimeType: mime,
      encrypted: true,
      provider: stored.provider,
    };
  }

  @Get('kyc/:ownerId/:fileName')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async getKycImage(
    @CurrentUser() user: AuthUser,
    @Param('ownerId') ownerId: string,
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ) {
    if (user.role !== 'ADMIN' && user.userId !== ownerId) {
      throw new ForbiddenException('Not authorized to access this KYC document');
    }

    if (
      !ownerId ||
      ownerId === '.' ||
      ownerId === '..' ||
      ownerId.includes('/') ||
      ownerId.includes('\\') ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(ownerId)
    ) {
      throw new BadRequestException('Invalid ownerId');
    }

    const safeName = path.basename(fileName);
    if (!/^[a-zA-Z0-9._-]{1,120}$/.test(safeName)) {
      throw new BadRequestException('Invalid fileName');
    }
    const result = await this.vault.getDecryptedObject(ownerId, safeName);
    if (!result) {
      return res.status(HttpStatus.GONE).json({
        statusCode: HttpStatus.GONE,
        code: 'LEGACY_REUPLOAD_REQUIRED',
        evidenceStatus: 'LEGACY_REUPLOAD_REQUIRED',
        message: 'KYC document is unavailable or stored in legacy format; user re-upload is required.',
      });
    }

    const mimeType = result.mimeType || this.inferMimeType(safeName);
    const safeMime = ALLOWED_KYC_MIMES.has(mimeType.toLowerCase())
      ? mimeType
      : 'application/octet-stream';
    res.setHeader('Content-Type', safeMime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    return res.status(200).send(result.buffer);
  }

  private inferMimeType(fileName: string): string {
    const ext = path.extname(fileName).toLowerCase();
    if (ext === '.png') return 'image/png';
    if (ext === '.webp') return 'image/webp';
    if (ext === '.pdf') return 'application/pdf';
    if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
    return 'application/octet-stream';
  }
}
