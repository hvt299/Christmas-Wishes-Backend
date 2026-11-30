import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
  UnauthorizedException,
  Patch,
} from '@nestjs/common';
import { Request } from 'express';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import { TreesService } from './trees.service';
import { CreateTreeDto } from './dto/create-tree.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UpdateTreeDto } from './dto/update-tree.dto';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';

interface AuthenticatedRequest extends Request {
  user: {
    userId?: string;
    sub?: string;
    username?: string;
    role?: string;
  };
}

@ApiTags('Trees')
@Controller('trees')
export class TreesController {
  constructor(
    private readonly treesService: TreesService,
  ) { }

  /**
   * Lấy ID người dùng từ JWT.
   * Không nhận ownerId từ request body.
   */
  private getOwnerId(
    req: AuthenticatedRequest,
  ): string {
    const ownerId = req.user?.userId ?? req.user?.sub;

    if (!ownerId) {
      throw new UnauthorizedException(
        'Không tìm thấy user ID trong JWT.',
      );
    }

    return ownerId;
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Tạo cây Giáng sinh',
    description:
      'Yêu cầu đăng nhập. Mỗi tài khoản chỉ có một cây mỗi năm.',
  })
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateTreeDto,
  ) {
    const data = await this.treesService.create(
      this.getOwnerId(req),
      dto,
    );

    return {
      message: 'Tạo cây Giáng sinh thành công.',
      data,
    };
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Chỉnh sửa cây Giáng sinh',
    description: 'Chỉ chủ sở hữu cây mới được đổi tên hoặc giao diện.',
  })
  @ApiParam({
    name: 'id',
    description: 'MongoDB ObjectId của cây',
  })
  async update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateTreeDto,
  ) {
    const data = await this.treesService.update(
      this.getOwnerId(req),
      id,
      dto,
    );

    return {
      message: 'Cập nhật cây Giáng sinh thành công.',
      data,
    };
  }

  @Get('my-trees')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Lấy danh sách cây của tôi',
  })
  async findMyTrees(
    @Req() req: AuthenticatedRequest,
  ) {
    const data = await this.treesService.findByOwner(
      this.getOwnerId(req),
    );

    return { data };
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Xem chi tiết cây Giáng sinh',
  })
  @ApiParam({
    name: 'id',
    description: 'MongoDB ObjectId của cây',
  })
  async findOne(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const viewerId = req.user?.userId;

    const data = await this.treesService.findById(id, viewerId);

    return { data };
  }
}