import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { WishesService } from './wishes.service';
import { WishesController } from './wishes.controller';
import { Wish, WishSchema } from './schemas/wish.schema';
import { Gift, GiftSchema } from '../gifts/schemas/gift.schema';
import { Tree, TreeSchema } from '../trees/schemas/tree.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Wish.name, schema: WishSchema },
      { name: Gift.name, schema: GiftSchema },
      { name: Tree.name, schema: TreeSchema },
    ]),
  ],
  controllers: [WishesController],
  providers: [WishesService],
  exports: [WishesService],
})
export class WishesModule {}