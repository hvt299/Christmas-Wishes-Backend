import {
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsEnum,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { GiftOrnamentType } from '../schemas/gift.schema';

export class CreateGiftDto {
  @ApiProperty({
    example: '65a1b2c3d4e5f6a7b8c9d0e1',
    description: 'ID cây Giáng sinh nhận quà',
  })
  @IsMongoId({ message: 'ID cây Giáng sinh không hợp lệ!' })
  treeId!: string;

  @ApiProperty({
    example: 'Chúc bạn Giáng Sinh ấm áp nhé! 🎄',
    description: 'Nội dung ghi trên hộp quà',
    maxLength: 2000,
  })
  @IsString()
  @IsNotEmpty({ message: 'Nội dung quà không được để trống!' })
  @MaxLength(2000)
  content!: string;

  @ApiProperty({
    example: '65a1b2c3d4e5f6a7b8c9d0e2',
    description: 'ID tài khoản người nhận quà (bắt buộc)',
  })
  @IsMongoId({ message: 'ID tài khoản người nhận không hợp lệ!' })
  receiverId!: string;

  @ApiPropertyOptional({
    example: 'red_box',
    description: 'Màu sắc/phong cách hộp quà',
    default: 'red_box',
    maxLength: 50,
  })
  @IsString()
  @IsOptional()
  @MaxLength(50)
  theme?: string;

  @ApiPropertyOptional({
    enum: GiftOrnamentType,
    example: GiftOrnamentType.GIFT_BOX,
    description: 'Loại vật phẩm trang trí được gửi lên cây',
    default: GiftOrnamentType.GIFT_BOX,
  })
  @IsEnum(GiftOrnamentType, {
    message: 'Loại vật phẩm Giáng Sinh không hợp lệ!',
  })
  @IsOptional()
  ornamentType?: GiftOrnamentType;
}
