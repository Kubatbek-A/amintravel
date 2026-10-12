import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ChangeListener } from './change-listener.js';
import { RealtimeServer } from './realtime-server.js';

/**
 * The live updates of the admin panel, in the web role (stage 3, part 6): the changes the database
 * announces, passed on over WebSocket to every signed-in tab. Works with any number of web
 * processes: each listens to the database itself.
 */
@Module({
  imports: [AuthModule],
  providers: [ChangeListener, RealtimeServer],
  exports: [RealtimeServer],
})
export class RealtimeModule {}
