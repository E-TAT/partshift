import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';

export type SchedulerRedisMode = 'bullmq' | 'local_timer';

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private queueConnection: Redis | null = null;
  private workerConnection: Redis | null = null;
  private mode: SchedulerRedisMode = 'local_timer';

  isRedisConfigured(): boolean {
    return Boolean(process.env.REDIS_URL && process.env.REDIS_URL.trim().length > 0);
  }

  getMode(): SchedulerRedisMode {
    return this.mode;
  }

  /**
   * Registers and runs a repeatable BullMQ job on queue `partshift-scheduler`
   * only when `REDIS_URL` is explicitly configured and reachable.
   * Returns `true` if BullMQ is active, or `false` to signal fallback to local timer.
   */
  async startSchedulerQueue(
    intervalMs: number,
    processor: () => Promise<unknown>,
    queueName = 'partshift-scheduler',
  ): Promise<boolean> {
    const redisUrl = process.env.REDIS_URL?.trim();
    if (!redisUrl) {
      this.mode = 'local_timer';
      return false;
    }

    let queueConn: Redis | null = null;
    let workerConn: Redis | null = null;

    try {
      const createClient = (role: string) => {
        const client = new Redis(redisUrl, {
          maxRetriesPerRequest: null,
          enableReadyCheck: false,
          lazyConnect: true,
          connectTimeout: 3000,
          retryStrategy: (times: number) => {
            if (times > 3) return null;
            return Math.min(times * 500, 2000);
          },
        });
        client.on('error', (err: Error) => {
          this.logger.warn(`Redis (${role}) error: ${err.message}`);
        });
        return client;
      };

      queueConn = createClient('queue');
      workerConn = createClient('worker');

      await queueConn.connect();
      await workerConn.connect();

      const queue = new Queue(queueName, {
        connection: queueConn,
        defaultJobOptions: {
          removeOnComplete: true,
          removeOnFail: 20,
        },
      });
      queue.on('error', (err: Error) => {
        this.logger.warn(`BullMQ Queue error: ${err.message}`);
      });

      const worker = new Worker(
        queueName,
        async () => {
          await processor();
        },
        {
          connection: workerConn,
          concurrency: 1,
        },
      );
      worker.on('error', (err: Error) => {
        this.logger.warn(`BullMQ Worker error: ${err.message}`);
      });
      worker.on('failed', (_job, err: Error) => {
        this.logger.warn(`BullMQ job failed: ${err.message}`);
      });

      await queue.upsertJobScheduler(
        `${queueName}-cycle`,
        { every: intervalMs },
        {
          name: 'scheduler-cycle',
          data: {},
        },
      );

      this.queueConnection = queueConn;
      this.workerConnection = workerConn;
      this.queue = queue;
      this.worker = worker;
      this.mode = 'bullmq';
      this.logger.log(`BullMQ repeatable scheduler active on queue "${queueName}"`);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`BullMQ unavailable (${msg}); falling back to local_timer scheduler`);
      await this.safeDisconnect(queueConn);
      await this.safeDisconnect(workerConn);
      this.mode = 'local_timer';
      return false;
    }
  }

  private async safeDisconnect(client: Redis | null) {
    if (!client) return;
    try {
      client.disconnect();
    } catch {
      // Ignore disconnect errors on cleanup
    }
  }

  async onModuleDestroy() {
    if (this.worker) {
      try {
        await this.worker.close();
      } catch {
        // Ignore shutdown errors
      }
      this.worker = null;
    }
    if (this.queue) {
      try {
        await this.queue.close();
      } catch {
        // Ignore shutdown errors
      }
      this.queue = null;
    }
    await this.safeDisconnect(this.workerConnection);
    await this.safeDisconnect(this.queueConnection);
    this.workerConnection = null;
    this.queueConnection = null;
    this.mode = 'local_timer';
  }
}
