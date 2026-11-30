import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';

export type GameSessionDocument = HydratedDocument<GameSession>;

export type GameSessionStatus = 'pending' | 'finished' | 'expired';

@Schema({ timestamps: true, collection: 'xmas_game_sessions' })
export class GameSession {
    @Prop({ required: true, type: Types.ObjectId, ref: 'User', index: true })
    userId: Types.ObjectId;

    @Prop({ required: true })
    game: string;

    @Prop({ required: true })
    seed: string;

    @Prop({ required: true, enum: ['pending', 'finished', 'expired'], default: 'pending' })
    status: GameSessionStatus;

    /** "YYYY-MM-DD" theo GMT+7 */
    @Prop({ required: true })
    dayKey: string;

    /** Kết quả ván (lưu sau khi finish) */
    @Prop({ type: MongooseSchema.Types.Mixed })
    result?: Record<string, any>;

    /** Dữ liệu phụ (drop schedule, layout, boxes...) */
    @Prop({ type: MongooseSchema.Types.Mixed })
    gameData?: Record<string, any>;

    /** Hết hạn session (TTL index sẽ xóa tự động) */
    @Prop({ required: true, index: { expireAfterSeconds: 0 } })
    expiresAt: Date;

    createdAt: Date;
    updatedAt: Date;
}

export const GameSessionSchema = SchemaFactory.createForClass(GameSession);
GameSessionSchema.index({ userId: 1, game: 1, dayKey: 1, status: 1 });
