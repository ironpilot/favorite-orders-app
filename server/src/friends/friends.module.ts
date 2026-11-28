import { Module } from '@nestjs/common';
import { SharingModule } from '../sharing/sharing.module';
import { FriendsController } from './friends.controller';

@Module({
  imports: [SharingModule],
  controllers: [FriendsController],
})
export class FriendsModule {}
