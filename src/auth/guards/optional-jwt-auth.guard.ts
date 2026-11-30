import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
    handleRequest<TUser = any>(
        err: any,
        user: TUser | false | null,
        info: any,
    ): TUser | null {
        if (err) {
            throw err;
        }

        if (user) {
            return user;
        }

        // Không có thông tin xác thực: tiếp tục với tư cách khách.
        // Nếu có token nhưng không hợp lệ, Passport thường cung cấp info.
        if (info?.name === 'JsonWebTokenError' || info?.name === 'TokenExpiredError') {
            throw err ?? info;
        }

        return null;
    }
}