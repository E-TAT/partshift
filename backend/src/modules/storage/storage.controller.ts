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
import { AuthUser, CurrentUser, JwtAuthGuard } from '../../common/auth.guard';
import { VaultService } from './vault.service';

@Controller('storage')
@UseGuards(JwtAuthGuard)
export class StorageController {
  private readonly vault = new VaultService();

  @Post('kyc-upload')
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
    const mime = match ? match[1] : body.mimeType || 'image/jpeg';
    const rawB64 = match ? match[2] : body.base64Data;
    const buffer = Buffer.from(rawB64, 'base64');

    if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
      throw new BadRequestException('Image must be between 1 byte and 6 MB');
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
      ownerId.includes('\\')
    ) {
      throw new BadRequestException('Invalid ownerId');
    }

    const safeName = path.basename(fileName);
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
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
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
