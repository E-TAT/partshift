import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

export interface AuthUser {
  userId: string;
  phone: string;
  role: 'WORKER' | 'BUSINESS' | 'ADMIN';
  sessionId?: string;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const req = ctx.switchToHttp().getRequest();
    return req.user;
  },
);

export const JWT_SECRET = process.env.JWT_SECRET || 'partshift_dev_jwt_secret_key';
export const JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'partshift_dev_refresh_secret_key';

if (process.env.NODE_ENV === 'production') {
  const placeholderJwt = new Set([
    'partshift_dev_jwt_secret_key',
    'partshift_dev_refresh_secret_key',
    'dev_jwt_secret_change_in_prod_32chars_min',
    'dev_refresh_secret_change_in_prod_32chars',
  ]);
  if (
    !process.env.JWT_SECRET ||
    process.env.JWT_SECRET.length < 32 ||
    process.env.JWT_SECRET.includes('replace_with') ||
    placeholderJwt.has(process.env.JWT_SECRET.trim())
  ) {
    throw new Error('JWT_SECRET must be configured securely in production');
  }
  if (
    !process.env.JWT_REFRESH_SECRET ||
    process.env.JWT_REFRESH_SECRET.length < 32 ||
    process.env.JWT_REFRESH_SECRET.includes('replace_with') ||
    placeholderJwt.has(process.env.JWT_REFRESH_SECRET.trim())
  ) {
    throw new Error('JWT_REFRESH_SECRET must be configured securely in production');
  }
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header = req.headers['authorization'] as string | undefined;
    const cookieToken = req.cookies?.ps_access as string | undefined;

    const token =
      header && header.startsWith('Bearer ') ? header.slice(7).trim() : cookieToken?.trim();

    if (!token) {
      throw new UnauthorizedException('Missing authentication token');
    }

    try {
      const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as AuthUser;

      if (payload.sessionId) {
        const session = await this.prisma.session.findUnique({
          where: { id: payload.sessionId },
          include: { user: { select: { id: true, role: true, status: true } } },
        });
        if (!session || session.userId !== payload.userId || session.expiresAt.getTime() < Date.now()) {
          throw new UnauthorizedException('Session expired or revoked');
        }
        if (session.user.status === 'BANNED' || session.user.status === 'SUSPENDED') {
          throw new ForbiddenException(`Account is ${session.user.status.toLowerCase()}`);
        }
        if (session.user.role !== payload.role) {
          throw new UnauthorizedException('Session role is no longer valid');
        }
      } else {
        const dbUser = await this.prisma.user.findUnique({
          where: { id: payload.userId },
          select: { role: true, status: true },
        });
        if (!dbUser || dbUser.role !== payload.role) {
          throw new UnauthorizedException('Invalid session user');
        }
        if (dbUser.status === 'BANNED' || dbUser.status === 'SUSPENDED') {
          throw new ForbiddenException(`Account is ${dbUser.status.toLowerCase()}`);
        }
      }

      req.user = payload;

      const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(payload.role)) {
        throw new ForbiddenException(`Requires role: ${requiredRoles.join(', ')}`);
      }
      return true;
    } catch (err) {
      if (err instanceof ForbiddenException || err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}
