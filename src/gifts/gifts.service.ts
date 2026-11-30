import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { CreateGiftDto } from './dto/create-gift.dto';
import { UpdateGiftDto } from './dto/update-gift.dto';
import { Gift, GiftDocument, GiftOrnamentType } from './schemas/gift.schema';

import { User, UserDocument } from '../users/schemas/user.schema';
import {
  Tree,
  TreeDocument,
  TreeStatus,
} from '../trees/schemas/tree.schema';
import { Wish, WishDocument } from '../wishes/schemas/wish.schema';

@Injectable()
export class GiftsService {
  constructor(
    @InjectModel(Gift.name)
    private readonly giftModel: Model<GiftDocument>,

    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,

    @InjectModel(Tree.name)
    private readonly treeModel: Model<TreeDocument>,

    @InjectModel(Wish.name)
    private readonly wishModel: Model<WishDocument>,
  ) { }

  private checkValidObjectId(id: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID không hợp lệ!');
    }
  }

  /**
   * Nội dung quà được công khai lúc 00:00 ngày 25/12
   * của năm cây, theo múi giờ GMT+7.
   */
  private canRevealContents(year: number): boolean {
    const unlockAt = new Date(
      `${year}-12-25T00:00:00+07:00`,
    ).getTime();

    return Date.now() >= unlockAt;
  }

  /**
   * Không trả nội dung quà trước thời điểm công khai.
   */
  private serializeGift(gift: any, treeYear: number) {
    const result =
      typeof gift.toObject === 'function'
        ? gift.toObject()
        : { ...gift };

    const contentsUnlocked = this.canRevealContents(treeYear);

    if (!contentsUnlocked) {
      delete result.content;
    }

    return {
      ...result,
      treeYear,
      contentsUnlocked,
    };
  }

  /**
   * Xác minh tài khoản tồn tại và đang hoạt động.
   */
  private async validateActiveUser(userId: string) {
    this.checkValidObjectId(userId);

    const user = await this.userModel
      .findById(userId)
      .exec();

    if (!user) {
      throw new NotFoundException(
        'Không tìm thấy tài khoản người dùng!',
      );
    }

    if ((user as any).isActive === false) {
      throw new ForbiddenException(
        'Tài khoản đã bị vô hiệu hóa!',
      );
    }

    return user;
  }

  /**
   * Gửi quà cho một người dùng trên cây Giáng sinh.
   */
  async create(dto: CreateGiftDto, userId: string) {
    await this.validateActiveUser(userId);

    this.checkValidObjectId(dto.treeId);
    this.checkValidObjectId(dto.receiverId);

    const [tree, receiver] = await Promise.all([
      this.treeModel.findById(dto.treeId).exec(),
      this.userModel.findById(dto.receiverId).exec(),
    ]);

    if (!tree) {
      throw new NotFoundException(
        'Cây Giáng sinh không tồn tại!',
      );
    }

    if (!receiver) {
      throw new NotFoundException(
        'Tài khoản người nhận không tồn tại!',
      );
    }

    if ((receiver as any).isActive === false) {
      throw new ForbiddenException(
        'Tài khoản người nhận đã bị vô hiệu hóa!',
      );
    }

    if (tree.status !== TreeStatus.ACTIVE) {
      throw new ForbiddenException(
        'Cây Giáng sinh hiện không nhận quà!',
      );
    }

    if (tree.ownerId.toString() !== receiver._id.toString()) {
      throw new BadRequestException(
        'Người nhận quà phải là chủ sở hữu cây Giáng sinh!',
      );
    }

    if (tree.ownerId.toString() === userId) {
      throw new ForbiddenException(
        'Bạn không thể gửi quà cho chính cây của mình!',
      );
    }

    if (receiver._id.toString() === userId) {
      throw new BadRequestException(
        'Bạn không thể gửi quà cho chính mình!',
      );
    }

    try {
      const gift = await this.giftModel.create({
        treeId: tree._id,
        content: dto.content.trim(),
        senderId: new Types.ObjectId(userId),
        receiverId: receiver._id,
        theme: dto.theme?.trim() || 'red_box',
        ornamentType: dto.ornamentType ?? GiftOrnamentType.GIFT_BOX,
      });

      return this.serializeGift(gift, tree.year);
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          'Bạn đã gửi quà cho cây Giáng sinh này rồi!',
        );
      }

      throw error;
    }
  }

  /**
   * Tìm người dùng để chọn người nhận.
   */
  async searchUsers(query: string) {
    const keyword = query?.trim();

    if (!keyword) {
      return [];
    }

    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    return this.userModel
      .find({
        $and: [
          {
            $or: [
              { fullName: { $regex: escaped, $options: 'i' } },
              { email: { $regex: escaped, $options: 'i' } },
            ],
          },
          { isActive: { $ne: false } },
        ],
      })
      .select('_id fullName email avatar')
      .limit(5)
      .exec();
  }

  /**
   * Danh sách quà do người dùng hiện tại gửi.
   */
  async findMyGifts(userId: string): Promise<any[]> {
    this.checkValidObjectId(userId);

    const gifts = await this.giftModel
      .find({ senderId: new Types.ObjectId(userId) })
      .populate('senderId', 'fullName avatar')
      .populate('receiverId', 'fullName avatar')
      .populate('treeId', 'year name theme status')
      .sort({ createdAt: -1 })
      .exec();

    const giftIds = gifts.map((g) => g._id);
    const wishes = await this.wishModel
      .find({ giftId: { $in: giftIds } })
      .lean()
      .exec();
    const wishMap = new Map<string, any>();
    wishes.forEach((w) => {
      wishMap.set(w.giftId.toString(), w);
    });

    return gifts.flatMap((gift) => {
      const tree = gift.treeId as any;

      if (!tree || typeof tree.year !== 'number') {
        return [];
      }

      const raw =
        typeof gift.toObject === 'function'
          ? gift.toObject()
          : { ...gift };
      const contentsUnlocked = this.canRevealContents(tree.year);
      const canEdit = !contentsUnlocked;
      const wish = wishMap.get(gift._id.toString());

      return [
        {
          ...raw,
          treeYear: tree.year,
          contentsUnlocked,
          canEdit,
          wish: wish
            ? {
                _id: wish._id,
                message: wish.message,
                decorationType: wish.decorationType,
              }
            : null,
        },
      ];
    });
  }

  /**
   * Danh sách tất cả quà.
   * Controller phải bảo vệ endpoint này bằng quyền ADMIN.
   */
  async findAll() {
    const gifts = await this.giftModel
      .find()
      .populate('senderId', 'fullName avatar')
      .populate('receiverId', 'fullName avatar')
      .populate('treeId', 'year name theme status')
      .sort({ createdAt: -1 })
      .exec();

    return gifts.flatMap((gift) => {
      const tree = gift.treeId as any;

      if (!tree || typeof tree.year !== 'number') {
        return [];
      }

      return [this.serializeGift(gift, tree.year)];
    });
  }

  /**
   * Xem chi tiết hộp quà.
   * Chỉ đánh dấu đã mở sau thời điểm công khai.
   */

  async findOne(
    id: string,
    viewerId: string,
    shouldMarkOpen = true,
  ) {
    this.checkValidObjectId(id);
    this.checkValidObjectId(viewerId);

    const gift = await this.giftModel
      .findById(id)
      .populate('senderId', 'fullName avatar')
      .populate('receiverId', 'fullName avatar')
      .populate('treeId', 'ownerId year name theme status')
      .exec();

    if (!gift) {
      throw new NotFoundException('Hộp quà này không tồn tại!');
    }

    const tree = gift.treeId as any;

    if (!tree || typeof tree.year !== 'number') {
      throw new NotFoundException(
        'Không tìm thấy thông tin cây Giáng sinh!',
      );
    }

    if (tree.ownerId.toString() !== viewerId) {
      throw new ForbiddenException(
        'Chỉ chủ cây mới được xem chi tiết hộp quà!',
      );
    }

    const contentsUnlocked = this.canRevealContents(tree.year);
    const wish = await this.wishModel.findOne({ giftId: gift._id }).lean().exec();

    if (!contentsUnlocked) {
      const result = this.serializeGift(gift, tree.year);
      delete (result as any).content;
      return {
        ...result,
        wish: wish
          ? {
              decorationType: wish.decorationType,
            }
          : null,
      };
    }

    if (shouldMarkOpen && !gift.isOpened) {
      gift.isOpened = true;
      gift.openedAt = new Date();
      await gift.save();
    }

    const result = this.serializeGift(gift, tree.year);
    return {
      ...result,
      wish: wish
        ? {
            message: wish.message,
            decorationType: wish.decorationType,
          }
        : null,
    };
  }

  /**
   * Chỉ người gửi mới được sửa hộp quà.
   */
  async updateGift(
    userId: string,
    giftId: string,
    dto: UpdateGiftDto,
  ): Promise<any> {
    await this.validateActiveUser(userId);
    this.checkValidObjectId(giftId);

    const gift = await this.giftModel
      .findById(giftId)
      .exec();

    if (!gift) {
      throw new NotFoundException(
        'Không tìm thấy hộp quà!',
      );
    }

    if (gift.senderId.toString() !== userId) {
      throw new ForbiddenException(
        'Bạn không có quyền sửa quà của người khác!',
      );
    }

    const tree = await this.treeModel
      .findById(gift.treeId)
      .select('year')
      .exec();

    if (tree && typeof tree.year === 'number' && this.canRevealContents(tree.year)) {
      throw new BadRequestException(
        'Hộp quà đã được mở (sau ngày 25/12), không thể chỉnh sửa nữa!',
      );
    }

    const updateData: Record<string, unknown> = {};

    if (dto.content !== undefined) {
      updateData.content = dto.content.trim();
    }

    if (dto.theme !== undefined) {
      updateData.theme = dto.theme.trim() || 'red_box';
    }

    if (dto.ornamentType !== undefined) {
      updateData.ornamentType = dto.ornamentType;
    }

    if (dto.receiverId !== undefined) {
      this.checkValidObjectId(dto.receiverId);

      const receiver = await this.userModel
        .findById(dto.receiverId)
        .exec();

      if (!receiver) {
        throw new NotFoundException(
          'Tài khoản người nhận không tồn tại!',
        );
      }

      if ((receiver as any).isActive === false) {
        throw new ForbiddenException(
          'Tài khoản người nhận đã bị vô hiệu hóa!',
        );
      }

      if (receiver._id.toString() === userId) {
        throw new BadRequestException(
          'Bạn không thể gửi quà cho chính mình!',
        );
      }

      const treeOwner = await this.treeModel
        .findById(gift.treeId)
        .select('ownerId')
        .exec();

      if (!treeOwner || treeOwner.ownerId.toString() !== receiver._id.toString()) {
        throw new BadRequestException(
          'Người nhận quà phải là chủ sở hữu cây Giáng sinh!',
        );
      }

      updateData.receiverId = receiver._id;
    }

    const updated = await this.giftModel
      .findByIdAndUpdate(
        giftId,
        { $set: updateData },
        {
          new: true,
          runValidators: true,
        },
      )
      .populate('senderId', 'fullName avatar')
      .populate('receiverId', 'fullName avatar')
      .populate('treeId', 'year name theme status')
      .exec();

    if (!updated) {
      throw new NotFoundException(
        'Không tìm thấy hộp quà sau khi cập nhật!',
      );
    }

    // Đồng bộ lời chúc (Wish) nếu có thay đổi content hoặc ornamentType
    if (dto.content !== undefined || dto.ornamentType !== undefined) {
      const wishUpdate: Record<string, unknown> = {};
      if (dto.content !== undefined) {
        wishUpdate.message = dto.content.trim();
      }
      if (dto.ornamentType !== undefined) {
        wishUpdate.decorationType = dto.ornamentType;
      }
      await this.wishModel.findOneAndUpdate(
        { giftId: gift._id },
        { $set: wishUpdate },
      ).exec();
    }

    const updatedTree = updated.treeId as any;
    const treeYear = updatedTree?.year ?? tree?.year ?? new Date().getFullYear();
    const contentsUnlocked = this.canRevealContents(treeYear);
    const raw = typeof updated.toObject === 'function' ? updated.toObject() : { ...updated };

    return {
      ...raw,
      treeYear,
      contentsUnlocked,
      canEdit: !contentsUnlocked,
    };
  }

  /**
   * Chỉ người gửi mới được xóa hộp quà.
   */
  async deleteGift(userId: string, giftId: string) {
    await this.validateActiveUser(userId);
    this.checkValidObjectId(giftId);

    const gift = await this.giftModel
      .findById(giftId)
      .exec();

    if (!gift) {
      throw new NotFoundException(
        'Hộp quà không tồn tại hoặc đã bị xóa!',
      );
    }

    if (gift.senderId.toString() !== userId) {
      throw new ForbiddenException(
        'Bạn không có quyền xóa quà của người khác!',
      );
    }

    await this.giftModel
      .findByIdAndDelete(giftId)
      .exec();

    return {
      message: 'Đã xóa hộp quà thành công!',
    };
  }
}