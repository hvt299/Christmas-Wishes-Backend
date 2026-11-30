import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SnowflakeLedgerDocument = HydratedDocument<SnowflakeLedger>;

export type GameId = 'snowflake' | 'card-flip' | 'gift-guess' | 'lucky-wheel';
export type LedgerType = 'earn' | 'spend';

@Schema({ timestamps: true, collection: 'xmas_snowflake_ledger' })
export class SnowflakeLedger {
    @Prop({ required: true, type: Types.ObjectId, ref: 'User', index: true })
    userId: Types.ObjectId;

    @Prop({ required: true, enum: ['snowflake', 'card-flip', 'gift-guess', 'lucky-wheel'] })
    game: GameId;

    @Prop({ required: true, enum: ['earn', 'spend'] })
    type: LedgerType;

    /** Dương = cộng, âm = trừ */
    @Prop({ required: true })
    amount: number;

    @Prop({ required: true, min: 0 })
    balanceAfter: number;

    @Prop({ required: true })
    sessionId: string;

    /** "YYYY-MM-DD" theo GMT+7 */
    @Prop({ required: true, index: true })
    dayKey: string;

    createdAt: Date;
    updatedAt: Date;
}

export const SnowflakeLedgerSchema = SchemaFactory.createForClass(SnowflakeLedger);
SnowflakeLedgerSchema.index({ userId: 1, createdAt: -1 });
SnowflakeLedgerSchema.index({ userId: 1, game: 1, dayKey: 1 });
