import { Controller, Headers, Post, RawBodyRequest, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { SettlementService } from './settlement.service';

@Controller('webhooks')
export class WebhooksController {
  constructor(private settlement: SettlementService) {}

  @Post('payment-gateway')
  @Throttle({ default: { limit: 300, ttl: 60000 } })
  async handlePaymentGatewayWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature: string,
  ) {
    const rawBody = req.rawBody || JSON.stringify(req.body ?? {});
    return this.settlement.handleGatewayWebhook(rawBody, signature);
  }
}
