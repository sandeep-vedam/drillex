import { Module } from '@nestjs/common';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { ReportsModule } from '../reports/reports.module';
import { CronController } from './cron.controller';

@Module({ imports: [MaintenanceModule, ReportsModule], controllers: [CronController] })
export class CronModule {}
