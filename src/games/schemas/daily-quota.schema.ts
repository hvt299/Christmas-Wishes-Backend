import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type DailyQuotaDocument = HydratedDocument<DailyQuota>;

@Schema({ timestamps: true, collection: 'xmas_daily_quota' })
export class DailyQuota {
    @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
    userId: Types.ObjectId;

    @Prop({ required: true })
    game: string;

    /** "YYYY-MM-DD" theo GMT+7 */
    @Prop({ required: true })
    dayKey: string;

    @Prop({ required: true, default: 0, min: 0 })
    usedCount: number;

    createdAt: Date;
    updatedAt: Date;
}

export const DailyQuotaSchema = SchemaFactory.createForClass(DailyQuota);
DailyQuotaSchema.index({ userId: 1, game: 1, dayKey: 1 }, { unique: true });
