import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type WishDocument = HydratedDocument<Wish>;

@Schema({ timestamps: true, collection: 'xmas_wishes' })
export class Wish {
    @Prop({
        type: Types.ObjectId,
        ref: 'Gift',
        required: true,
    })
    giftId: Types.ObjectId;

    @Prop({ required: true, trim: true })
    message: string;

    @Prop({ default: 'star' })
    decorationType: string;

    @Prop({
        type: Types.ObjectId,
        ref: 'User',
        default: null,
    })
    userId: Types.ObjectId | null;
}

export const WishSchema = SchemaFactory.createForClass(Wish);

// Mỗi hộp quà chỉ có một lời ước.
WishSchema.index({ giftId: 1 }, { unique: true });

// Hỗ trợ truy vấn lời ước theo người dùng.
WishSchema.index({ userId: 1, createdAt: -1 });