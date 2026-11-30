import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { GamesController } from './games.controller';
import { GamesService } from './games.service';
import { SnowflakeLedger, SnowflakeLedgerSchema } from './schemas/snowflake-ledger.schema';
import { GameSession, GameSessionSchema } from './schemas/game-session.schema';
import { DailyQuota, DailyQuotaSchema } from './schemas/daily-quota.schema';
import { User, UserSchema } from '../users/schemas/user.schema';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: SnowflakeLedger.name, schema: SnowflakeLedgerSchema },
            { name: GameSession.name,     schema: GameSessionSchema     },
            { name: DailyQuota.name,      schema: DailyQuotaSchema      },
            { name: User.name,            schema: UserSchema             },
        ]),
    ],
    controllers: [GamesController],
    providers: [GamesService],
    exports: [GamesService],
})
export class GamesModule {}
