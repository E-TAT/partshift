import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

/**
 * Prevents raw database/stack details from leaking in unhandled 500 responses.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'object' && body !== null) {
        return res.status(status).json(body);
      }
      return res.status(status).json({
        statusCode: status,
        message: body,
        timestamp: new Date().toISOString(),
      });
    }

    const errMsg = exception instanceof Error ? exception.message : 'Unknown error';
    this.logger.error(
      `Unhandled error on ${req.method} ${req.originalUrl}: ${errMsg}`,
      process.env.NODE_ENV === 'production' || !(exception instanceof Error)
        ? undefined
        : exception.stack,
    );

    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
      timestamp: new Date().toISOString(),
    });
  }
}
