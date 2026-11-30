import {
    IsEnum,
    IsString,
    IsArray,
    IsNumber,
    ValidateNested,
    IsOptional,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

// ---- Snowflake ----

export class SnowflakeStartDto {}

export class CatchLogEntryDto {
    @ApiProperty() @IsString() itemId: string;
    @ApiProperty() @IsNumber() caughtAt: number;
}

export class SnowflakeFinishDto {
    @ApiProperty() @IsString() sessionId: string;
    @ApiProperty({ type: [CatchLogEntryDto] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => CatchLogEntryDto)
    catchLog: CatchLogEntryDto[];
}

// ---- Card Flip ----

export class CardFlipStartDto {}

export class CardFlipFlipDto {
    @ApiProperty() @IsString() sessionId: string;
    @ApiProperty() @IsNumber() cardIndex: number;
}

export class CardFlipFinishDto {
    @ApiProperty() @IsString() sessionId: string;
}

// ---- Gift Guess ----

export class GiftGuessStartDto {
    @ApiProperty({ enum: ['small', 'medium', 'large'] })
    @IsEnum(['small', 'medium', 'large'])
    mode: 'small' | 'medium' | 'large';
}

export class GiftGuessOpenDto {
    @ApiProperty() @IsString() sessionId: string;
    @ApiProperty() @IsNumber() boxIndex: number;
}

// ---- Lucky Wheel ----

export class LuckyWheelSpinDto {
    @ApiProperty({ enum: ['free', 'vip'] })
    @IsEnum(['free', 'vip'])
    mode: 'free' | 'vip';
}
