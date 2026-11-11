import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Delete,
  Req,
  UseGuards,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiTags,
  ApiOperation,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';

import { WishesService } from './wishes.service';
import { CreateWishDto } from './dto/create-wish.dto';
import { UpdateWishDto } from './dto/update-wish.dto';

interface AuthenticatedRequest extends Request {
  user: {
    userId?: string;
    sub?: string;
    role?: string;
  };
}

@ApiTags('Wishes')
@Controller('wishes')
export class WishesController {
  constructor(
    private readonly wishesService: WishesService,
  ) { }

  @Post()
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tạo lời ước cho hộp quà (Bắt buộc đăng nhập)' })
  create(
    @Body() dto: CreateWishDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const userId = req.user?.userId ?? req.user?.sub;

    if (!userId) {
      throw new UnauthorizedException('Không tìm thấy user ID trong JWT');
    }

    return this.wishesService.create(dto, userId);
  }

  @Get()
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Lấy danh sách điều ước (Cần đăng nhập)',
  })
  findAll(@Req() req: AuthenticatedRequest) {
    if (req.user?.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập API này',
      );
    }

    return this.wishesService.findAll();
  }


  @Get(':id')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Chủ cây xem điều ước; nội dung tuân theo thời điểm công khai',
  })
  @ApiParam({
    name: 'id',
    description: 'MongoDB ObjectId của điều ước',
  })
  findOne(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const userId = req.user?.userId ?? req.user?.sub;

    if (!userId) {
      throw new UnauthorizedException(
        'Không tìm thấy user ID trong JWT',
      );
    }

    return this.wishesService.findOne(id, userId);
  }

  @Patch(':id')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  update(
    @Param('id') id: string,
    @Body() dto: UpdateWishDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const userId = req.user?.userId ?? req.user?.sub;

    if (!userId) {
      throw new UnauthorizedException('Không tìm thấy user ID trong JWT');
    }

    return this.wishesService.update(
      id,
      userId,
      req.user.role,
      dto,
    );
  }

  @Delete(':id')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  remove(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const userId = req.user?.userId ?? req.user?.sub;

    if (!userId) {
      throw new UnauthorizedException('Không tìm thấy user ID trong JWT');
    }

    return this.wishesService.remove(
      id,
      userId,
      req.user.role,
    );
  }
}