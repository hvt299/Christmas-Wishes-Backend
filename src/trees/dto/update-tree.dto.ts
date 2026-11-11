import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, Matches } from 'class-validator';

export class UpdateTreeDto {
    @ApiPropertyOptional({ example: 'Cây Giáng Sinh của tôi', maxLength: 100 })
    @IsOptional()
    @IsString()
    @MaxLength(100)
    @Matches(/\S/, { message: 'Tên cây không được chỉ chứa khoảng trắng.' })
    name?: string;

    @ApiPropertyOptional({ example: 'winter', maxLength: 50 })
    @IsOptional()
    @IsString()
    @MaxLength(50)
    theme?: string;
}