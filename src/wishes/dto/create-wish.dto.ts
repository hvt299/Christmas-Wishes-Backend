import {
    IsNotEmpty,
    IsOptional,
    IsString,
    IsMongoId,
    MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateWishDto {
    @ApiProperty({
        example: '65a1b2c3d4e5f6a7b8c9d0e1',
        description: 'ID hộp quà chứa lời ước',
    })
    @IsMongoId({ message: 'ID hộp quà không hợp lệ!' })
    giftId: string;

    @ApiProperty({
        example: 'Chúc mọi người một mùa Giáng Sinh an lành! ❄️',
        description: 'Nội dung điều ước',
    })
    @IsString()
    @IsNotEmpty({ message: 'Lời chúc không được để trống!' })
    @MaxLength(2000)
    message: string;

    @ApiPropertyOptional({
        example: 'star',
        description: 'Loại đồ trang trí',
        default: 'star',
    })
    @IsString()
    @IsOptional()
    @MaxLength(50)
    decorationType?: string;
}