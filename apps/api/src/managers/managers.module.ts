import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ManagerAccountsService } from './manager-accounts.service.js';

/** The «Менеджеры» section: accounts and roles, for administrators. */
@Module({
  imports: [AuthModule],
  providers: [ManagerAccountsService],
})
export class ManagersModule {}
