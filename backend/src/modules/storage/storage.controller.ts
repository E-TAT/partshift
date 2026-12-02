import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Body,
  Res,
  UseGuards,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { Response } from 'express';
import { v4 as uuid } from 'uuid';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../../common/auth.guard';

const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads', 'kyc');

@Controller('storage')
@UseGuards(JwtAuthGuard)
export class StorageController {
  private ensureDir(dir: string) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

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
    if (!body.base64Data) {
      throw new BadRequestException('base64Data is required');
    }

    const match = body.base64Data.match(/^data:([^;]+);base64,(.+)$/);
    const mime = match ? match[1] : body.mimeType || 'image/jpeg';
    const rawB64 = match ? match[2] : body.base64Data;
    const buffer = Buffer.from(rawB64, 'base64');

    if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
      throw new BadRequestException('Image must be between 1 byte and 6 MB');
    }

    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    const safeSide = (body.side || 'front').replace(/[^a-z]/gi, '');
    const fileName = `${safeSide}_${uuid().slice(0, 10)}.${ext}`;
    const userDir = path.join(UPLOAD_ROOT, user.userId);
    this.ensureDir(userDir);
    fs.writeFileSync(path.join(userDir, fileName), buffer);

    return {
      ok: true,
      fileUrl: `/api/v1/storage/kyc/${user.userId}/${fileName}`,
      sizeBytes: buffer.length,
      mimeType: mime,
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
    const safeName = path.basename(fileName);
    const fullPath = path.join(UPLOAD_ROOT, ownerId, safeName);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException('KYC file not found');
    }
    return res.sendFile(fullPath);
  }
}
