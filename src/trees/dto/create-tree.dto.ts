import {
    IsInt,
    IsOptional,
    IsString,
    MaxLength,
    Min,
    Max,
    MinLength,
    Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTreeDto {
    @ApiProperty({
        example: 'Cây thông Giáng sinh của tôi',
        maxLength: 100,
    })
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    @Matches(/\S/, {
        message: 'Tên cây không được chỉ chứa khoảng trắng',
    })
    name: string;

    @ApiPropertyOptional({
        example: 'classic',
        maxLength: 50,
        default: 'classic',
    })
    @IsOptional()
    @IsString()
    @MaxLength(50)
    theme?: string;

    @ApiPropertyOptional({
        example: 2026,
        minimum: 2000,
    })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(2000)
    @Max(9999)
    year?: number;
}