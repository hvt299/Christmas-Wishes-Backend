import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { CreateUserDto } from './dto/create-user.dto';
import { User, UserDocument } from './schemas/user.schema';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private jwtService: JwtService
  ) { }

  async create(createUserDto: CreateUserDto, isVerified = false): Promise<UserDocument> {
    const { username, email, password } = createUserDto;

    const existingUser = await this.userModel.findOne({
      $or: [{ username }, { email }],
    });

    if (existingUser) {
      throw new BadRequestException('Username hoặc Email đã tồn tại!');
    }

    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    const newUser = new this.userModel({
      ...createUserDto,
      password: hashedPassword,
      isVerified,
    });

    return newUser.save();
  }

  async findOrCreateGoogleUser(
    profile: Omit<CreateUserDto, 'username'>,
    legacyUsername: string
  ): Promise<UserDocument | null> {
    const baseUsername = profile.email.split('@')[0];
    let suffix = 0;

    while (true) {
      const user = await this.findByEmail(profile.email);
      if (user && (!user.isActive || user.username !== legacyUsername)) {
        return user;
      }

      const username = suffix === 0 ? baseUsername : `${baseUsername}_${suffix}`;
      if (user?.username === username) {
        return user;
      }

      if (await this.findByUsernameOrEmail(username)) {
        suffix++;
        continue;
      }

      try {
        if (user) {
          const updatedUser = await this.userModel.findOneAndUpdate(
            { _id: user._id, username: legacyUsername, isActive: true },
            { username },
            { new: true }
          ).exec();
          if (updatedUser) return updatedUser;
        } else {
          return await this.create({ ...profile, username }, true);
        }
      } catch (error) {
        // Both applications may attempt to register or rename a user concurrently.
        const duplicateKey = (error as { code?: number })?.code === 11000;
        if (!duplicateKey && !(error instanceof BadRequestException)) {
          throw error;
        }
      }
    }
  }

  async findByUsernameOrEmail(identifier: string): Promise<UserDocument | null> {
    return this.userModel.findOne({
      $or: [
        { username: identifier },
        { email: identifier }
      ]
    }).exec();
  }

  async findOne(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).select('-password').exec();
  }

  async activateUser(id: string): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(
      id,
      { isVerified: true },
      { new: true }
    ).exec();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email }).exec();
  }

  async findByValidResetToken(hashedToken: string): Promise<UserDocument | null> {
    return this.userModel.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: new Date() },
    }).exec();
  }

  async getProfile(userId: string) {
    const user = await this.userModel.findById(userId).select('-password -resetPasswordToken -resetPasswordExpires').exec();
    if (!user) throw new BadRequestException('Không tìm thấy người dùng');
    return user;
  }

  async updateProfile(userId: string, updateData: any) {
    const updatedUser = await this.userModel.findByIdAndUpdate(userId, updateData, { new: true })
      .select('-password -resetPasswordToken -resetPasswordExpires').exec();

    if (!updatedUser) throw new BadRequestException('Không tìm thấy người dùng');

    const payload = {
        username: updatedUser.username,
        sub: updatedUser._id,
        role: (updatedUser as any).role,
        fullName: updatedUser.fullName,
        avatar: updatedUser.avatar 
    };

    return {
        message: 'Cập nhật thông tin thành công!',
        access_token: this.jwtService.sign(payload),
        user: updatedUser
    };
  }

  async changePassword(userId: string, changePasswordDto: any) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new BadRequestException('Không tìm thấy người dùng');

    const isPasswordValid = await bcrypt.compare(changePasswordDto.oldPassword, user.password);
    if (!isPasswordValid) throw new BadRequestException('Mật khẩu cũ không chính xác!');

    const hashedPassword = await bcrypt.hash(changePasswordDto.newPassword, 10);
    user.password = hashedPassword;
    await user.save();

    return { message: 'Đổi mật khẩu thành công!' };
  }
}
