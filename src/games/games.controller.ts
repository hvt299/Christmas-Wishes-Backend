import {
    Controller, Get, Post, Body, Query, Req, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GamesService } from './games.service';
import {
    SnowflakeFinishDto,
    CardFlipFlipDto,
    GiftGuessStartDto,
    GiftGuessOpenDto,
    LuckyWheelSpinDto,
} from './dto/games.dto';

@ApiTags('games')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('games')
export class GamesController {
    constructor(private readonly gamesService: GamesService) {}

    // ---- Status ----
    @Get('status')
    getStatus(@Req() req: { user: { userId: string } }) {
        return this.gamesService.getStatus(req.user.userId);
    }

    // ---- Săn Bông Tuyết ----
    @Post('snowflake/start')
    snowflakeStart(@Req() req: { user: { userId: string } }) {
        return this.gamesService.snowflakeStart(req.user.userId);
    }

    @Post('snowflake/finish')
    snowflakeFinish(
        @Req() req: { user: { userId: string } },
        @Body() dto: SnowflakeFinishDto,
    ) {
        return this.gamesService.snowflakeFinish(req.user.userId, dto.sessionId, dto.catchLog);
    }

    // ---- Lật thẻ ----
    @Get('card-flip/active')
    cardFlipActive(@Req() req: { user: { userId: string } }) {
        return this.gamesService.cardFlipActive(req.user.userId);
    }

    @Post('card-flip/start')
    cardFlipStart(@Req() req: { user: { userId: string } }) {
        return this.gamesService.cardFlipStart(req.user.userId);
    }

    @Post('card-flip/flip')
    cardFlipFlip(
        @Req() req: { user: { userId: string } },
        @Body() dto: CardFlipFlipDto,
    ) {
        return this.gamesService.cardFlipFlip(req.user.userId, dto.sessionId, dto.cardIndex);
    }

    // ---- Đoán quà ----
    @Post('gift-guess/start')
    giftGuessStart(
        @Req() req: { user: { userId: string } },
        @Body() dto: GiftGuessStartDto,
    ) {
        return this.gamesService.giftGuessStart(req.user.userId, dto.mode);
    }

    @Post('gift-guess/open')
    giftGuessOpen(
        @Req() req: { user: { userId: string } },
        @Body() dto: GiftGuessOpenDto,
    ) {
        return this.gamesService.giftGuessOpen(req.user.userId, dto.sessionId, dto.boxIndex);
    }

    // ---- Quay may mắn ----
    @Post('lucky-wheel/spin')
    luckyWheelSpin(
        @Req() req: { user: { userId: string } },
        @Body() dto: LuckyWheelSpinDto,
    ) {
        return this.gamesService.luckyWheelSpin(req.user.userId, dto.mode);
    }

    // ---- Sổ cái ----
    @Get('ledger')
    getLedger(
        @Req() req: { user: { userId: string } },
        @Query('game') game?: string,
        @Query('type') type?: 'earn' | 'spend',
        @Query('cursor') cursor?: string,
        @Query('limit') limit?: string,
    ) {
        return this.gamesService.getLedger(
            req.user.userId,
            game as any,
            type,
            cursor,
            limit ? parseInt(limit) : 20,
        );
    }
}
