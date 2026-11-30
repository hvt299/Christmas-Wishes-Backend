import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import {
  Tree,
  TreeDocument,
  TreeStatus,
} from './schemas/tree.schema';
import { CreateTreeDto } from './dto/create-tree.dto';
import { UpdateTreeDto } from './dto/update-tree.dto';
import { Gift, GiftDocument, GiftOrnamentType } from '../gifts/schemas/gift.schema';
import { Wish, WishDocument } from '../wishes/schemas/wish.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

type GiftWithTimestamps = GiftDocument & {
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class TreesService {
  constructor(
    @InjectModel(Tree.name)
    private readonly treesModel: Model<TreeDocument>,
    @InjectModel(Gift.name)
    private readonly giftsModel: Model<GiftDocument>,
    @InjectModel(Wish.name)
    private readonly wishesModel: Model<WishDocument>,
    @InjectModel(User.name)
    private readonly usersModel: Model<UserDocument>,
  ) { }

  /**
   * Lấy ngày, tháng, năm hiện tại theo múi giờ Việt Nam.
   */
  private getVietnamDateParts(date: Date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);

    const get = (type: string): number => {
      const value = parts.find((part) => part.type === type)?.value;

      if (!value) {
        throw new BadRequestException(
          'Không thể xác định ngày hiện tại.',
        );
      }

      return Number(value);
    };

    return {
      year: get('year'),
      month: get('month'),
      day: get('day'),
    };
  }

  /**
   * Kiểm tra ObjectId hợp lệ.
   */
  private checkValidObjectId(
    id: string,
    fieldName: string,
  ): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(
        `${fieldName} không hợp lệ.`,
      );
    }
  }

  /**
   * Chỉ được tạo cây cho năm hiện tại.
   *
   * Thời gian cho phép:
   * 00:00 ngày 01/12 đến trước 00:00 ngày 25/12
   * theo múi giờ Việt Nam (GMT+7).
   */
  private assertCreationPeriod(year: number): void {
    const now = new Date();
    const current = this.getVietnamDateParts(now);

    if (!Number.isInteger(year) || year < 2000) {
      throw new BadRequestException(
        'Năm tạo cây không hợp lệ.',
      );
    }

    if (year !== current.year) {
      throw new ForbiddenException(
        'Chỉ được tạo cây Giáng sinh cho năm hiện tại.',
      );
    }

    const unlockAt = new Date(
      `${year}-12-01T00:00:00+07:00`,
    );

    const closeAt = new Date(
      `${year}-12-25T00:00:00+07:00`,
    );

    if (now < unlockAt || now >= closeAt) {
      throw new ForbiddenException(
        'Chỉ được tạo cây từ 00:00 ngày 01/12 đến trước 00:00 ngày 25/12 (GMT+7).',
      );
    }
  }

  /**
   * Tạo cây Giáng sinh.
   * ownerId phải được lấy từ người dùng đã xác thực JWT,
   * tuyệt đối không lấy ownerId từ DTO của client.
   */
  async create(
    ownerId: string,
    dto: CreateTreeDto,
  ): Promise<TreeDocument> {
    this.checkValidObjectId(ownerId, 'User ID');

    if (!dto.name?.trim()) {
      throw new BadRequestException(
        'Tên cây Giáng sinh không được để trống.',
      );
    }

    const current = this.getVietnamDateParts();
    const year = dto.year ?? current.year;

    this.assertCreationPeriod(year);

    const ownerObjectId = new Types.ObjectId(ownerId);

    const existingTree = await this.treesModel.exists({
      ownerId: ownerObjectId,
      year,
    });

    if (existingTree) {
      throw new ConflictException(
        `Bạn đã có cây Giáng sinh năm ${year}.`,
      );
    }

    try {
      return await this.treesModel.create({
        ownerId: ownerObjectId,
        year,
        name: dto.name.trim(),
        theme: dto.theme?.trim() || 'classic',
        status: TreeStatus.ACTIVE,
      });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          `Bạn đã có cây Giáng sinh năm ${year}.`,
        );
      }

      throw error;
    }
  }

  async update(
    ownerId: string,
    treeId: string,
    dto: UpdateTreeDto,
  ): Promise<TreeDocument> {
    this.checkValidObjectId(ownerId, 'User ID');
    this.checkValidObjectId(treeId, 'Tree ID');

    const updates: Partial<Pick<Tree, 'name' | 'theme'>> = {};

    if (dto.name !== undefined) {
      if (!dto.name.trim()) {
        throw new BadRequestException('Tên cây không được để trống.');
      }
      updates.name = dto.name.trim();
    }

    if (dto.theme !== undefined) {
      if (!dto.theme.trim()) {
        throw new BadRequestException('Giao diện cây không hợp lệ.');
      }
      updates.theme = dto.theme.trim();
    }

    if (Object.keys(updates).length === 0) {
      throw new BadRequestException('Vui lòng cung cấp thông tin cần cập nhật.');
    }

    const tree = await this.treesModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(treeId),
        ownerId: new Types.ObjectId(ownerId),
      },
      { $set: updates },
      { new: true, runValidators: true },
    ).exec();

    if (!tree) {
      throw new NotFoundException('Không tìm thấy cây hoặc bạn không có quyền chỉnh sửa.');
    }

    return tree;
  }

  /**
   * Lấy danh sách cây do một tài khoản sở hữu.
   */
  async findByOwner(
    ownerId: string,
  ): Promise<TreeDocument[]> {
    this.checkValidObjectId(ownerId, 'User ID');

    return this.treesModel
      .find({
        ownerId: new Types.ObjectId(ownerId),
      })
      .sort({ year: -1, createdAt: -1 })
      .exec();
  }

  /**
   * Lấy cây theo ID.
   */

  async findById(
    treeId: string,
    viewerId?: string,
  ): Promise<Record<string, unknown>> {
    this.checkValidObjectId(treeId, 'Tree ID');

    const tree = await this.treesModel.findById(treeId).lean().exec();

    if (!tree) {
      throw new NotFoundException('Không tìm thấy cây Giáng sinh.');
    }

    const isOwner =
      !!viewerId &&
      Types.ObjectId.isValid(viewerId) &&
      tree.ownerId.toString() === new Types.ObjectId(viewerId).toString();

    const now = Date.now();
    const unlockAt = new Date(
      `${tree.year}-12-25T00:00:00+07:00`,
    ).getTime();
    const contentsUnlocked = now >= unlockAt;

    const owner = await this.usersModel
      .findById(tree.ownerId)
      .select('fullName avatar')
      .lean()
      .exec();

    const gifts = await this.giftsModel
      .find({ treeId: tree._id })
      .select('senderId createdAt theme ornamentType isOpened openedAt')
      .sort({ createdAt: -1 })
      .lean<Pick<GiftWithTimestamps, '_id' | 'senderId' | 'createdAt' | 'theme' | 'ornamentType'>[]>()
      .exec();

    const hasSentGift =
      Boolean(viewerId &&
      Types.ObjectId.isValid(viewerId) &&
      gifts.some((gift) => gift.senderId.toString() === new Types.ObjectId(viewerId).toString()));

    const senderIds = [
      ...new Set(gifts.map((gift) => gift.senderId.toString())),
    ];

    const senders = await this.usersModel
      .find({ _id: { $in: senderIds } })
      .select('fullName avatar')
      .lean()
      .exec();

    const senderMap = new Map(
      senders.map((sender) => [
        sender._id.toString(),
        { fullName: sender.fullName, avatar: sender.avatar ?? null },
      ]),
    );

    const giftDetails = await Promise.all(
      gifts.map(async (gift) => {
        const sender = senderMap.get(gift.senderId.toString()) ?? null;
        const giftIdStr = gift._id.toString();

        if (!isOwner || !contentsUnlocked) {
          return {
            _id: giftIdStr,
            giftId: giftIdStr,
            sender,
            createdAt: gift.createdAt,
            theme: gift.theme,
            ornamentType: gift.ornamentType ?? GiftOrnamentType.GIFT_BOX,
            gift: {
              _id: giftIdStr,
              giftId: giftIdStr,
              theme: gift.theme,
              ornamentType: gift.ornamentType ?? GiftOrnamentType.GIFT_BOX,
            },
          };
        }

        const [fullGift, wish] = await Promise.all([
          this.giftsModel.findById(gift._id).lean().exec(),
          this.wishesModel.findOne({ giftId: gift._id }).lean().exec(),
        ]);

        return {
          _id: giftIdStr,
          giftId: giftIdStr,
          sender,
          createdAt: gift.createdAt,
          theme: gift.theme,
          ornamentType: gift.ornamentType ?? GiftOrnamentType.GIFT_BOX,
          gift: fullGift ? {
            _id: fullGift._id.toString(),
            giftId: fullGift._id.toString(),
            content: fullGift.content,
            theme: fullGift.theme,
            ornamentType: fullGift.ornamentType ?? GiftOrnamentType.GIFT_BOX,
            isOpened: fullGift.isOpened,
            openedAt: fullGift.openedAt,
          } : null,
          wish: wish
            ? {
              message: wish.message,
              decorationType: wish.decorationType,
            }
            : null,
        };
      }),
    );

    return {
      _id: tree._id,
      name: tree.name,
      year: tree.year,
      theme: tree.theme,
      status: tree.status,
      owner,
      gifts: giftDetails,
      contentsUnlocked,
      isOwner,
      hasSentGift,
    };
  }
}