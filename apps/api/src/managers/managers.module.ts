import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ManagerAccountsService } from './manager-accounts.service.js';
import { ManagersController } from './managers.controller.js';

/** The «Менеджеры» section: accounts and roles, for administrators. */
@Module({
  imports: [AuthModule],
  controllers: [ManagersController],
  providers: [ManagerAccountsService],
})
export class ManagersModule {}
