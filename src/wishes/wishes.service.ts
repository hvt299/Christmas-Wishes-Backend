import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { CreateWishDto } from './dto/create-wish.dto';
import { UpdateWishDto } from './dto/update-wish.dto';
import { Wish, WishDocument } from './schemas/wish.schema';
import { Gift, GiftDocument } from '../gifts/schemas/gift.schema';
import {
  Tree,
  TreeDocument,
} from '../trees/schemas/tree.schema';

@Injectable()
export class WishesService {
  constructor(
    @InjectModel(Wish.name)
    private readonly wishModel: Model<WishDocument>,

    @InjectModel(Gift.name)
    private readonly giftModel: Model<GiftDocument>,

    @InjectModel(Tree.name)
    private readonly treeModel: Model<TreeDocument>,
  ) { }

  private checkValidObjectId(id: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID không hợp lệ!');
    }
  }

  private canRevealContents(year: number): boolean {
    const unlockAt = new Date(
      `${year}-12-25T00:00:00+07:00`,
    );

    return Date.now() >= unlockAt.getTime();
  }

  private serializeWish(wish: any, year: number) {
    const result =
      typeof wish.toObject === 'function'
        ? wish.toObject()
        : { ...wish };

    const contentsUnlocked = this.canRevealContents(year);

    if (!contentsUnlocked) {
      delete result.message;
    }

    return {
      ...result,
      treeYear: year,
      contentsUnlocked,
    };
  }

  /**
   * Tạo lời ước cho một hộp quà.
   * userId lấy từ JWT; truyền null nếu hỗ trợ khách ẩn danh.
   */
  async create(createWishDto: CreateWishDto, userId: string) {
    this.checkValidObjectId(userId);
    this.checkValidObjectId(createWishDto.giftId);

    const gift = await this.giftModel
      .findById(createWishDto.giftId)
      .exec();

    if (!gift) {
      throw new NotFoundException('Hộp quà không tồn tại!');
    }

    // Chỉ người tạo hộp quà mới được gửi lời ước cho hộp đó.
    if (!gift.senderId || gift.senderId.toString() !== userId) {
      throw new ForbiddenException(
        'Chỉ người tạo hộp quà mới được gửi lời ước!',
      );
    }

    try {
      return await this.wishModel.create({
        giftId: gift._id,
        message: createWishDto.message,
        decorationType:
          createWishDto.decorationType?.trim() || 'star',
        userId: new Types.ObjectId(userId),
      });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          'Hộp quà này đã có lời ước!',
        );
      }

      throw error;
    }
  }

  /**
   * Chỉ nên gọi từ API quản trị đã được phân quyền.
   */
  async findAll() {
    const wishes = await this.wishModel
      .find()
      .populate('userId', 'fullName avatar')
      .populate({
        path: 'giftId',
        populate: {
          path: 'treeId',
          select: 'year name theme status',
        },
      })
      .sort({ createdAt: -1 })
      .exec();

    return wishes.map((wish) => {
      const gift = wish.giftId as any;
      const tree = gift?.treeId;

      if (!tree || typeof tree.year !== 'number') {
        return null;
      }

      return this.serializeWish(wish, tree.year);
    }).filter(Boolean);
  }


  async findOne(id: string, viewerId: string) {
    this.checkValidObjectId(id);
    this.checkValidObjectId(viewerId);

    const wish = await this.wishModel
      .findById(id)
      .populate('userId', 'fullName avatar')
      .populate({
        path: 'giftId',
        populate: {
          path: 'treeId',
          select: 'ownerId year name theme status',
        },
      })
      .exec();

    if (!wish) {
      throw new NotFoundException('Không tìm thấy điều ước này!');
    }

    const gift = wish.giftId as any;
    const tree = gift?.treeId;

    if (!tree || typeof tree.year !== 'number') {
      throw new NotFoundException(
        'Không tìm thấy cây Giáng sinh của điều ước!',
      );
    }

    if (!tree.ownerId || tree.ownerId.toString() !== viewerId) {
      throw new ForbiddenException(
        'Chỉ chủ cây Giáng sinh mới được xem điều ước!',
      );
    }

    return this.serializeWish(wish, tree.year);
  }

  async update(
    id: string,
    userId: string,
    role: string | undefined,
    updateWishDto: UpdateWishDto,
  ) {
    this.checkValidObjectId(id);
    this.checkValidObjectId(userId);

    const wish = await this.wishModel.findById(id).exec();

    if (!wish) {
      throw new NotFoundException('Không tìm thấy điều ước!');
    }

    // ADMIN được phép quản lý mọi lời ước.
    if (
      role !== 'ADMIN' &&
      wish.userId?.toString() !== userId
    ) {
      throw new ForbiddenException(
        'Bạn không có quyền sửa điều ước này!',
      );
    }

    const updatedWish = await this.wishModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            ...(updateWishDto.message !== undefined && {
              message: updateWishDto.message,
            }),
            ...(updateWishDto.decorationType !== undefined && {
              decorationType: updateWishDto.decorationType,
            }),
          },
        },
        { new: true, runValidators: true },
      )
      .exec();

    return updatedWish;
  }

  async remove(
    id: string,
    userId: string,
    role: string | undefined,
  ) {
    this.checkValidObjectId(id);
    this.checkValidObjectId(userId);

    const wish = await this.wishModel.findById(id).exec();

    if (!wish) {
      throw new NotFoundException('Không tìm thấy điều ước!');
    }

    if (
      role !== 'ADMIN' &&
      wish.userId?.toString() !== userId
    ) {
      throw new ForbiddenException(
        'Bạn không có quyền xóa điều ước này!',
      );
    }

    await this.wishModel.findByIdAndDelete(id).exec();

    return { message: 'Đã xóa điều ước thành công' };
  }
}