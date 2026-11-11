
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type GiftDocument = HydratedDocument<Gift>;

export enum GiftOrnamentType {
    GIFT_BOX = 'gift_box',
    BAUBLE = 'bauble',
    BELL = 'bell',
    CANDY_CANE = 'candy_cane',
    SNOWFLAKE = 'snowflake',
    STOCKING = 'stocking',
    STAR = 'star',
    ENVELOPE = 'envelope',
}

@Schema({ timestamps: true, collection: 'xmas_gifts' })
export class Gift {
    @Prop({
        type: Types.ObjectId,
        ref: 'Tree',
        required: true,
    })
    treeId!: Types.ObjectId;

    @Prop({
        required: true,
        trim: true,
        maxlength: 2000,
    })
    content!: string;

    @Prop({
        type: Types.ObjectId,
        ref: 'User',
        required: true,
    })
    senderId!: Types.ObjectId;

    @Prop({
        type: Types.ObjectId,
        ref: 'User',
        required: true,
    })
    receiverId!: Types.ObjectId;

    @Prop({ type: Boolean, default: false })
    isOpened!: boolean;

    @Prop({
        type: String,
        default: 'red_box',
        trim: true,
        maxlength: 50,
    })
    theme!: string;

    @Prop({
        type: String,
        enum: GiftOrnamentType,
        default: GiftOrnamentType.GIFT_BOX,
        required: true,
    })
    ornamentType!: GiftOrnamentType;

    @Prop({ type: Date, default: null })
    openedAt!: Date | null;
}

export const GiftSchema = SchemaFactory.createForClass(Gift);

// Mỗi tài khoản chỉ gửi một vật phẩm cho mỗi cây.
GiftSchema.index(
    { treeId: 1, senderId: 1 },
    { unique: true },
);

GiftSchema.index({ treeId: 1, createdAt: -1 });
GiftSchema.index({ senderId: 1, createdAt: -1 });
GiftSchema.index({ receiverId: 1, createdAt: -1 });