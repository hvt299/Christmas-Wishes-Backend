import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { GiftsService } from './gifts.service';
import { GiftsController } from './gifts.controller';

import { Gift, GiftSchema } from './schemas/gift.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { Tree, TreeSchema } from '../trees/schemas/tree.schema';
import { Wish, WishSchema } from '../wishes/schemas/wish.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Gift.name, schema: GiftSchema },
      { name: User.name, schema: UserSchema },
      { name: Tree.name, schema: TreeSchema },
      { name: Wish.name, schema: WishSchema },
    ]),
  ],
  controllers: [GiftsController],
  providers: [GiftsService],
  exports: [GiftsService],
})
export class GiftsModule {}
