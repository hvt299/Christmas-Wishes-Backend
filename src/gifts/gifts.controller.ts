import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
  Patch,
  UseGuards,
  Req,
  Query,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { Request } from 'express';

import { GiftsService } from './gifts.service';
import { CreateGiftDto } from './dto/create-gift.dto';
import { UpdateGiftDto } from './dto/update-gift.dto';

interface AuthenticatedRequest extends Request {
  user: {
    userId?: string;
    sub?: string;
    role?: string;
  };
}

@ApiTags('Gifts')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('gifts')
export class GiftsController {
  constructor(
    private readonly giftsService: GiftsService,
  ) { }

  private getUserId(
    req: AuthenticatedRequest,
  ): string {
    const userId =
      req.user?.userId ?? req.user?.sub;

    if (!userId) {
      throw new UnauthorizedException(
        'Không tìm thấy user ID trong JWT!',
      );
    }

    return userId;
  }

  @Post()
  @ApiOperation({
    summary: 'Gửi quà đến cây Giáng sinh',
  })
  create(
    @Body() dto: CreateGiftDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.giftsService.create(
      dto,
      this.getUserId(req),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Lấy danh sách quà đã gửi',
  })
  async findMyGifts(
    @Req() req: AuthenticatedRequest,
  ): Promise<{ data: any[] }> {
    const data = await this.giftsService.findMyGifts(
      this.getUserId(req),
    );
    return { data };
  }

  @Get('search-users')
  @ApiOperation({
    summary: 'Tìm người dùng để gửi quà',
  })
  @ApiQuery({
    name: 'q',
    required: true,
    description: 'Tên hoặc email người nhận',
  })
  searchUsers(
    @Query('q') query: string,
  ) {
    return this.giftsService.searchUsers(query);
  }

  @Get('admin/all')
  @ApiOperation({
    summary: 'Lấy tất cả quà (Admin)',
  })
  findAll(
    @Req() req: AuthenticatedRequest,
  ) {
    if (req.user?.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập!',
      );
    }

    return this.giftsService.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Xem chi tiết hộp quà',
  })
  @ApiParam({
    name: 'id',
    description: 'MongoDB ObjectId của hộp quà',
  })
  @ApiQuery({
    name: 'view',
    required: false,
    description:
      'Truyền edit để xem mà không đánh dấu đã mở',
  })
  findOne(
    @Param('id') id: string,
    @Query('view') view: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.giftsService.findOne(
      id,
      this.getUserId(req),
      view !== 'edit',
    );
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Sửa quà do mình gửi (PUT)',
  })
  updateGiftPut(
    @Param('id') id: string,
    @Body() dto: UpdateGiftDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<any> {
    return this.giftsService.updateGift(
      this.getUserId(req),
      id,
      dto,
    );
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Sửa quà do mình gửi (PATCH)',
  })
  updateGift(
    @Param('id') id: string,
    @Body() dto: UpdateGiftDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<any> {
    return this.giftsService.updateGift(
      this.getUserId(req),
      id,
      dto,
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Xóa quà do mình gửi',
  })
  deleteGift(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.giftsService.deleteGift(
      this.getUserId(req),
      id,
    );
  }
}