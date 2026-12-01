import { Controller, ForbiddenException, Headers, HttpCode, Logger, NotFoundException, Param, Post } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { timingSafeEqual } from 'crypto';
import { Public } from '../auth/decorators';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { ReportsService } from '../reports/reports.service';

/**
 * The scheduled jobs as HTTP endpoints, for hosts that cannot keep a process running for in-process timers
 * (Hostinger managed Node.js hosting). An external scheduler (hPanel → Cron Jobs) calls:
 *   curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" https://api.example.com/api/v1/cron/<job>
 * Disabled (404) unless CRON_SECRET is set. Set CRON_MODE=external as well so the in-process timers stay off and a
 * job never runs twice. The job runs in the background and the call returns 202 straight away, so a long run (the
 * month-end reports) is not cut off by the host's request timeout; the result goes to the log and the audit log.
 */
@Public()
@SkipThrottle()
@Controller('cron')
export class CronController {
  private log = new Logger('Cron');
  private jobs: Record<string, () => Promise<unknown>>;

  constructor(maintenance: MaintenanceService, reports: ReportsService) {
    this.jobs = {
      'maintenance-reminders': () => maintenance.dailyReminders(), // daily 06:00
      'weekly-digest': () => maintenance.weeklyDigest(), // Mondays 07:00
      'month-end-reports': () => reports.monthEndCron(), // 1st of the month 02:00
      'report-retention': () => reports.purgeOldCron(), // daily 03:00 UTC
    };
  }

  @Post(':job')
  @HttpCode(202)
  run(@Param('job') job: string, @Headers('x-cron-secret') secret?: string) {
    const expected = process.env.CRON_SECRET;
    if (!expected) throw new NotFoundException();
    const a = Buffer.from(secret ?? ''), b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new ForbiddenException('Bad cron secret');
    const fn = this.jobs[job];
    if (!fn) throw new NotFoundException(`Unknown job ${job}. Jobs: ${Object.keys(this.jobs).join(', ')}`);
    const started = new Date();
    fn().then(
      () => this.log.log(`${job} finished in ${Date.now() - started.getTime()} ms`),
      (e) => this.log.error(`${job} failed: ${(e as Error).message}`),
    );
    return { job, started };
  }
}
