import { Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import { Redis } from 'ioredis';

const REDIS_THROTTLE_LUA = `
local hitKey = KEYS[1]
local blockKey = KEYS[2]
local ttlMs = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDurationMs = tonumber(ARGV[3])

local blockTtl = redis.call('PTTL', blockKey)
if blockTtl > 0 then
  local curHits = tonumber(redis.call('GET', hitKey) or limit)
  local hitTtl = redis.call('PTTL', hitKey)
  if hitTtl < 0 then hitTtl = ttlMs end
  return { curHits + 1, hitTtl, 1, blockTtl }
end

local hits = redis.call('INCR', hitKey)
if hits == 1 then
  redis.call('PEXPIRE', hitKey, ttlMs)
end
local hitTtl = redis.call('PTTL', hitKey)
if hitTtl < 0 then
  redis.call('PEXPIRE', hitKey, ttlMs)
  hitTtl = ttlMs
end

if hits > limit then
  if blockDurationMs > 0 then
    redis.call('SET', blockKey, '1', 'PX', blockDurationMs)
    return { hits, hitTtl, 1, blockDurationMs }
  end
  return { hits, hitTtl, 1, hitTtl }
end

return { hits, hitTtl, 0, 0 }
`;

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage, OnModuleDestroy {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly fallback = new ThrottlerStorageService();
  private client: Redis | null = null;
  private ready = false;

  constructor() {
    const url = process.env.REDIS_URL?.trim();
    if (!url) return;

    this.client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
      retryStrategy: (times: number) => Math.min(times * 500, 5000),
    });
    this.client.on('ready', () => {
      this.ready = true;
    });
    this.client.on('close', () => {
      this.ready = false;
    });
    this.client.on('error', (err: Error) => {
      this.ready = false;
      this.logger.warn(`Redis throttler unavailable (${err.message}); using in-memory fallback`);
    });
    void this.client.connect().catch(() => {
      this.ready = false;
    });
  }

  getMode(): 'redis' | 'memory' {
    return this.client && this.ready ? 'redis' : 'memory';
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    if (this.client && this.ready) {
      const redisKey = `partshift:throttle:${throttlerName}:${key}`;
      const blockKey = `${redisKey}:block`;
      try {
        const res = (await this.client.eval(
          REDIS_THROTTLE_LUA,
          2,
          redisKey,
          blockKey,
          String(Math.max(1000, ttl)),
          String(limit),
          String(Math.max(0, blockDuration)),
        )) as [number, number, number, number];

        const totalHits = Number(res[0] ?? 1);
        const timeToExpire = Math.max(1, Math.ceil(Number(res[1] ?? ttl) / 1000));
        const isBlocked = Number(res[2] ?? 0) === 1;
        const timeToBlockExpire = isBlocked
          ? Math.max(1, Math.ceil(Number(res[3] ?? ttl) / 1000))
          : 0;

        return { totalHits, timeToExpire, isBlocked, timeToBlockExpire };
      } catch (err: any) {
        this.logger.warn(`Redis throttler eval failed (${err?.message}); falling back to memory`);
      }
    }

    return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
  }

  async onModuleDestroy() {
    this.ready = false;
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      }
      this.client = null;
    }
    this.fallback.onApplicationShutdown?.();
  }
}

@Module({
  providers: [RedisThrottlerStorage],
  exports: [RedisThrottlerStorage],
})
export class RedisThrottlerModule {}
