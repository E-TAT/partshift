import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const college = process.env.PARTSHIFT_COLLEGE_DB;
    if (college && (process.env.NODE_ENV !== 'development' || process.env.TESTING !== 'false')) {
      throw new Error('College data requires development mode with test logins disabled');
    }
    super(college ? { datasourceUrl: college } : {});
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
