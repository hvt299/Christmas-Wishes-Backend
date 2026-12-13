import {
    Injectable,
    ForbiddenException,
    HttpException,
    HttpStatus,
    NotFoundException,
    GoneException,
    BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomBytes } from 'crypto';

import { SnowflakeLedger, SnowflakeLedgerDocument } from './schemas/snowflake-ledger.schema';
import { GameSession, GameSessionDocument } from './schemas/game-session.schema';
import { DailyQuota, DailyQuotaDocument } from './schemas/daily-quota.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

// ============================================================
// Hằng số (mirror từ frontend constants/games.ts)
// ============================================================

type GameId = 'snowflake' | 'card-flip' | 'gift-guess' | 'lucky-wheel';
type GiftMode = 'small' | 'medium' | 'large';
type WheelMode = 'free' | 'vip';

const GAME_WINDOWS: Record<GameId, { openMD: string; closeMD: string }> = {
    'snowflake':   { openMD: '12-01', closeMD: '12-26' },
    'card-flip':   { openMD: '12-01', closeMD: '12-26' },
    'gift-guess':  { openMD: '12-24', closeMD: '01-01' },
    'lucky-wheel': { openMD: '12-01', closeMD: '01-01' },
};

const DAILY_QUOTAS: Record<GameId, number | null> = {
    'snowflake':   1,
    'card-flip':   3,
    'gift-guess':  null,
    'lucky-wheel': 1, // vòng free
};

// Vật phẩm rơi Săn tuyết
const SNOWFLAKE_ITEMS = [
    { id: 'snow',    weight: 0.30, minV: 2,  maxV: 3,  fallMin: 3.6, fallMax: 4.6 },
    { id: 'candy',   weight: 0.14, minV: 3,  maxV: 5,  fallMin: 3.0, fallMax: 3.8 },
    { id: 'crystal', weight: 0.12, minV: 5,  maxV: 7,  fallMin: 2.5, fallMax: 3.3 },
    { id: 'bell',    weight: 0.07, minV: 7,  maxV: 10, fallMin: 2.2, fallMax: 2.8 },
    { id: 'gold',    weight: 0.05, minV: 10, maxV: 15, fallMin: 1.7, fallMax: 2.2 },
    { id: 'gift',    weight: 0.02, minV: 15, maxV: 22, fallMin: 1.4, fallMax: 1.8 },
    { id: 'coal',    weight: 0.17, minV: -3, maxV: -3, fallMin: 2.6, fallMax: 3.5 },
    { id: 'shadow',  weight: 0.13, minV: -4, maxV: -4, fallMin: 2.5, fallMax: 3.3 },
];

const SNOWFLAKE_DAY_MULT: Record<string, number> = { '12-24': 2, '12-25': 3 };
const SNOWFLAKE_DURATION = 60; // giây
const SNOWFLAKE_FLOOR = 0;     // sàn điểm ván sau khi nhân hệ số

// Lật thẻ
const CARD_MILESTONES = [
    { from: '12-01', to: '12-07', mult: 1, maxFlips: 7, trapCount: 5, previewSec: 4, dailyQuota: 3, perfectBonus: 8,  key: 'week1' },
    { from: '12-08', to: '12-14', mult: 1, maxFlips: 7, trapCount: 6, previewSec: 4, dailyQuota: 3, perfectBonus: 10, key: 'week2' },
    { from: '12-15', to: '12-21', mult: 1, maxFlips: 7, trapCount: 6, previewSec: 3, dailyQuota: 3, perfectBonus: 12, key: 'week3' },
    { from: '12-22', to: '12-23', mult: 1, maxFlips: 7, trapCount: 6, previewSec: 3, dailyQuota: 3, perfectBonus: 15, key: 'week4' },
    { from: '12-24', to: '12-24', mult: 2, maxFlips: 8, trapCount: 6, previewSec: 3, dailyQuota: 3, perfectBonus: 18, key: 'xmas_eve' },
    { from: '12-25', to: '12-25', mult: 3, maxFlips: 8, trapCount: 6, previewSec: 3, dailyQuota: 3, perfectBonus: 22, key: 'xmas_day' },
];
const CARD_FLOOR = 0;

// Đoán quà
const GIFT_CONFIGS: Record<GiftMode, { fee: number; boxCount: number; openLimit: number; c: number; jackpotWeight: number }> = {
    small:  { fee: 60,  boxCount: 6,  openLimit: 2, c: 30, jackpotWeight: 0.001 },
    medium: { fee: 160, boxCount: 9,  openLimit: 4, c: 40, jackpotWeight: 0.0014 },
    large:  { fee: 360, boxCount: 12, openLimit: 6, c: 60, jackpotWeight: 0.002 },
};
const GIFT_TIERS = [
    { id: 'coal',   mult: -0.3, weight: 0.10 },
    { id: 'empty',  mult:  0,   weight: 0.16 },
    { id: 'small',  mult:  0.6, weight: 0.32 },
    { id: 'medium', mult:  1.1, weight: 0.24 },
    { id: 'large',  mult:  2.1, weight: 0.14 },
    { id: 'super',  mult:  4.5, weight: 0.04 },
];
const GIFT_JACKPOT_VALUE = 2026;
const GIFT_TIER_EMOJIS: Record<string, string> = {
    coal: '🪨', empty: '📦', small: '🎁', medium: '🎀', large: '🎊', super: '🌟', jackpot: '🏆',
};
const GIFT_TIER_LABELS: Record<string, string> = {
    coal: 'Than đá', empty: 'Hộp rỗng', small: 'Quà nhỏ', medium: 'Quà vừa',
    large: 'Quà lớn', super: 'Quà siêu lớn', jackpot: 'Jackpot!',
};

// Quay may mắn
const WHEEL_FREE = [
    { value: 0, weight: 0.15 }, { value: 3, weight: 0.32 }, { value: 8, weight: 0.24 },
    { value: 15, weight: 0.16 }, { value: 25, weight: 0.09 }, { value: 60, weight: 0.032 }, { value: 120, weight: 0.008 },
];
const WHEEL_VIP = [
    { value: 0, weight: 0.070 }, { value: 20, weight: 0.440 }, { value: 40, weight: 0.330 },
    { value: 60, weight: 0.095 }, { value: 100, weight: 0.047 }, { value: 240, weight: 0.013 }, { value: 500, weight: 0.005 },
];
const WHEEL_VIP_FEE = 40;

// ============================================================

@Injectable()
export class GamesService {
    private readonly paidActionCooldown = new Map<string, number>();

    constructor(
        @InjectModel(SnowflakeLedger.name) private ledgerModel: Model<SnowflakeLedgerDocument>,
        @InjectModel(GameSession.name) private sessionModel: Model<GameSessionDocument>,
        @InjectModel(DailyQuota.name) private quotaModel: Model<DailyQuotaDocument>,
        @InjectModel(User.name) private userModel: Model<UserDocument>,
    ) {}

    private enforceCooldown(key: string, cooldownMs = 1000): void {
        const now = Date.now();
        const prev = this.paidActionCooldown.get(key) ?? 0;
        if (now - prev < cooldownMs) {
            throw new HttpException('Thao tác quá nhanh, vui lòng thử lại sau giây lát.', HttpStatus.TOO_MANY_REQUESTS);
        }
        this.paidActionCooldown.set(key, now);
    }

    // ----------------------------------------------------------
    // TIỆN ÍCH
    // ----------------------------------------------------------

    /** "YYYY-MM-DD" theo GMT+7 */
    private getVnDayKey(now = new Date()): string {
        return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);
    }

    /** "MM-DD" theo GMT+7 */
    private getVnMonthDay(now = new Date()): string {
        return this.getVnDayKey(now).slice(5);
    }

    /** Kiểm tra cửa sổ game, throw ForbiddenException nếu ngoài */
    private checkWindow(game: GameId, now = new Date()): void {
        const { openMD, closeMD } = GAME_WINDOWS[game];
        const md = this.getVnMonthDay(now);
        // Xử lý wrap năm: lucky-wheel và gift-guess đóng 01-01
        const isOpen = closeMD === '01-01'
            ? md >= openMD || md < closeMD
            : md >= openMD && md < closeMD;
        if (!isOpen) {
            throw new ForbiddenException(`Game "${game}" hiện không trong cửa sổ hoạt động.`);
        }
    }

    /** Kiểm tra và tăng quota, throw 429 nếu hết */
    private async checkAndIncrementQuota(
        userId: string,
        game: GameId,
        dayKey: string,
        max: number,
    ): Promise<void> {
        const uId = new Types.ObjectId(userId);
        const quota = await this.quotaModel.findOneAndUpdate(
            { userId: uId, game, dayKey },
            { $inc: { usedCount: 1 } },
            { upsert: true, new: true, setDefaultsOnInsert: true },
        );
        if (quota && quota.usedCount > max) {
            // Rollback tăng
            await this.quotaModel.updateOne({ userId: uId, game, dayKey }, { $inc: { usedCount: -1 } });
            throw new HttpException('Hết lượt chơi hôm nay.', HttpStatus.TOO_MANY_REQUESTS);
        }
    }

    /** Trừ tuyết nguyên tử, throw 402 nếu không đủ */
    private async atomicDeduct(userId: string, amount: number): Promise<number> {
        const updated = await this.userModel.findOneAndUpdate(
            { _id: new Types.ObjectId(userId), snowflakes: { $gte: amount } },
            { $inc: { snowflakes: -amount } },
            { new: true },
        );
        if (!updated) {
            throw new HttpException('Không đủ bông tuyết.', HttpStatus.PAYMENT_REQUIRED);
        }
        return updated.snowflakes;
    }

    /** Cộng tuyết vào tài khoản */
    private async credit(userId: string, amount: number): Promise<number> {
        const updated = await this.userModel.findByIdAndUpdate(
            new Types.ObjectId(userId),
            { $inc: { snowflakes: amount } },
            { new: true },
        );
        return updated?.snowflakes ?? 0;
    }

    /** Ghi sổ cái */
    private async writeLedger(params: {
        userId: string;
        game: GameId;
        amount: number;
        balanceAfter: number;
        sessionId: string;
        dayKey: string;
    }): Promise<void> {
        await this.ledgerModel.create({
            userId: new Types.ObjectId(params.userId),
            game: params.game,
            amount: params.amount,
            balanceAfter: params.balanceAfter,
            sessionId: params.sessionId,
            dayKey: params.dayKey,
            type: params.amount >= 0 ? 'earn' : 'spend',
        });
    }

    /** Sinh seed ngẫu nhiên */
    private generateSeed(): string {
        return randomBytes(16).toString('hex');
    }

    /** Seeded random [0, 1) với avalanche mixer để các index liên tiếp hoàn toàn độc lập */
    private seededRandom(seed: string, index: number): number {
        let h = 0x811c9dc5;
        const str = seed + ':' + index;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        h ^= h >>> 16;
        h = Math.imul(h, 0x85ebca6b);
        h ^= h >>> 13;
        h = Math.imul(h, 0xc2b2ae35);
        h ^= h >>> 16;
        return (h >>> 0) / 0x100000000;
    }

    /** Chọn từ bảng weight dùng seeded random (hỗ trợ tổng weight bất kỳ) */
    private weightedChoice<T extends { weight: number }>(
        items: T[],
        rnd: number,
    ): T {
        const total = items.reduce((sum, it) => sum + it.weight, 0);
        const target = rnd * total;
        let acc = 0;
        for (const item of items) {
            acc += item.weight;
            if (target < acc) return item;
        }
        return items[items.length - 1];
    }

    // ----------------------------------------------------------
    // GET /games/status
    // ----------------------------------------------------------
    async getStatus(userId: string) {
        const now = new Date();
        const dayKey = this.getVnDayKey(now);
        const md = this.getVnMonthDay(now);

        const games: GameId[] = ['snowflake', 'card-flip', 'gift-guess', 'lucky-wheel'];
        const isNewYearBonusPeriod = md >= '12-26' && md <= '12-31';
        const results = await Promise.all(
            games.map(async (game) => {
                const { openMD, closeMD } = GAME_WINDOWS[game];
                const wraps = closeMD < openMD;
                const isOpen = wraps
                    ? md >= openMD || md < closeMD
                    : md >= openMD && md < closeMD;
                const isBefore = wraps
                    ? md >= closeMD && md >= '02-01' && md < openMD
                    : md >= '02-01' && md < openMD;

                const maxQuota = game === 'card-flip'
                    ? (this.getCardMilestone(md)?.dailyQuota ?? 3)
                    : DAILY_QUOTAS[game];
                let quotaUsed = 0;
                if (userId && maxQuota !== null) {
                    const q = await this.quotaModel.findOne({
                        userId: new Types.ObjectId(userId),
                        game,
                        dayKey,
                    });
                    quotaUsed = q?.usedCount ?? 0;
                }

                let nyVipFreeAvailable = false;
                if (game === 'lucky-wheel' && isNewYearBonusPeriod && userId) {
                    const nyQ = await this.quotaModel.findOne({
                        userId: new Types.ObjectId(userId),
                        game: 'lucky-wheel-ny',
                        dayKey,
                    });
                    nyVipFreeAvailable = (nyQ?.usedCount ?? 0) < 1;
                }

                let status: string;
                if (!isOpen && isBefore) status = 'coming_soon';
                else if (!isOpen) status = 'closed';
                else if (maxQuota !== null && quotaUsed >= maxQuota) status = 'quota_reached';
                else status = 'open';

                return {
                    game,
                    status,
                    quotaUsed,
                    quotaMax: maxQuota,
                    ...(game === 'lucky-wheel' ? { nyVipFreeAvailable } : {}),
                };
            }),
        );
        return results;
    }

    // ----------------------------------------------------------
    // SĂN BÔNG TUYẾT
    // ----------------------------------------------------------

    async snowflakeStart(userId: string) {
        const now = new Date();
        this.checkWindow('snowflake', now);
        const dayKey = this.getVnDayKey(now);
        await this.checkAndIncrementQuota(userId, 'snowflake', dayKey, 1);

        const seed = this.generateSeed();
        const md = this.getVnMonthDay(now);
        const multiplier = SNOWFLAKE_DAY_MULT[md] ?? 1;

        // Sinh lịch rơi cân đối (~50-60 vật phẩm trong 60s), không spam, không lặp 2-3 lượt gần nhất
        const dropSchedule: Array<{ itemId: string; spawnAt: number; x: number; value: number }> = [];
        const LANES = [0.10, 0.23, 0.36, 0.50, 0.64, 0.77, 0.90];
        let spawnAt = 0.35;
        let idx = 0;
        const recentLanes: number[] = [];
        const recentItems: string[] = [];

        while (spawnAt < SNOWFLAKE_DURATION - 1.5) {
            const isMid = spawnAt >= 20 && spawnAt < 42;
            const isFrenzy = spawnAt >= 42;

            const rndWave = this.seededRandom(seed, idx++);
            const doubleChance = isFrenzy ? 0.35 : isMid ? 0.25 : 0.15;
            const waveCount = rndWave < doubleChance ? 2 : 1;

            const usedWaveLanes = new Set<number>();
            const usedWaveItems = new Set<string>();
            for (let w = 0; w < waveCount; w++) {
                const rndItem = this.seededRandom(seed, idx++);
                const rndLane = this.seededRandom(seed, idx++);
                const rndJitter = this.seededRandom(seed, idx++);
                const rndVal = this.seededRandom(seed, idx++);

                // Chọn làn tránh 2 làn gần nhất và tránh trùng trong cùng đợt
                const availableLanes = LANES.map((_, i) => i).filter(
                    (i) => !usedWaveLanes.has(i) && !recentLanes.includes(i),
                );
                const lanePool = availableLanes.length > 0
                    ? availableLanes
                    : LANES.map((_, i) => i).filter((i) => !usedWaveLanes.has(i));
                const lane = lanePool[Math.floor(rndLane * lanePool.length)];
                usedWaveLanes.add(lane);
                recentLanes.push(lane);
                if (recentLanes.length > 2) recentLanes.shift();

                const jitter = (rndJitter - 0.5) * 0.05;
                const x = parseFloat(Math.max(0.08, Math.min(0.92, LANES[lane] + jitter)).toFixed(4));

                // Tránh lặp lại 2 vật phẩm gần nhất và trùng trong cùng đợt
                const candidates = SNOWFLAKE_ITEMS.filter(
                    (it) => !recentItems.includes(it.id) && !usedWaveItems.has(it.id),
                );
                const item = this.weightedChoice(
                    candidates.length > 0 ? candidates : SNOWFLAKE_ITEMS,
                    rndItem,
                );
                recentItems.push(item.id);
                if (recentItems.length > 2) recentItems.shift();
                usedWaveItems.add(item.id);

                const value = item.minV === item.maxV
                    ? item.minV
                    : Math.floor(item.minV + rndVal * (item.maxV - item.minV + 1));

                const offset = w * 0.24;
                dropSchedule.push({
                    itemId: item.id,
                    spawnAt: parseFloat((spawnAt + offset).toFixed(2)),
                    x,
                    value,
                });
            }

            const rndGap = this.seededRandom(seed, idx++);
            const gap = isFrenzy
                ? 0.50 + rndGap * 0.35
                : isMid
                ? 0.70 + rndGap * 0.45
                : 0.95 + rndGap * 0.50;
            spawnAt += gap;
        }

        const session = await this.sessionModel.create({
            userId: new Types.ObjectId(userId),
            game: 'snowflake',
            seed,
            status: 'pending',
            dayKey,
            gameData: { dropSchedule, multiplier },
            expiresAt: new Date(Date.now() + (SNOWFLAKE_DURATION + 10) * 1000),
        });

        return { sessionId: session._id.toString(), seed, dayKey, multiplier, dropSchedule };
    }

    async snowflakeFinish(
        userId: string,
        sessionId: string,
        catchLog: Array<{ itemId: string; caughtAt: number }>,
    ) {
        const session = await this.sessionModel.findOne({
            _id: new Types.ObjectId(sessionId),
            userId: new Types.ObjectId(userId),
            game: 'snowflake',
            status: 'pending',
        });
        if (!session) throw new GoneException('Phiên không tồn tại hoặc đã hết hạn.');
        if (session.expiresAt < new Date()) {
            await this.sessionModel.updateOne(
                { _id: new Types.ObjectId(sessionId) },
                { status: 'expired' },
            );
            throw new GoneException('Phiên đã hết hạn.');
        }

        const gameData = session.gameData as {
            dropSchedule: Array<{ itemId: string; spawnAt: number; x: number; value: number }>;
            multiplier: number;
        };
        const { dropSchedule, multiplier } = gameData;
        const maxTime = SNOWFLAKE_DURATION + 5; // dung sai 5 giây

        // Xác minh catchLog (mỗi vật phẩm trong dropSchedule chỉ được tính tối đa 1 lần, kiểm tra cửa sổ thời gian & sàn 0)
        let rawScore = 0;
        const remainingDrops = [...dropSchedule];
        const sortedLog = [...catchLog].slice(0, dropSchedule.length).sort((a, b) => a.caughtAt - b.caughtAt);
        for (const entry of sortedLog) {
            if (typeof entry.caughtAt !== 'number' || entry.caughtAt < 0 || entry.caughtAt > maxTime) continue;
            const dropIdx = remainingDrops.findIndex((d) => {
                if (d.itemId !== entry.itemId) return false;
                const itemDef = SNOWFLAKE_ITEMS.find((it) => it.id === d.itemId);
                const maxFall = itemDef?.fallMax ?? 5;
                return entry.caughtAt >= Math.max(0, d.spawnAt - 0.5) && entry.caughtAt <= d.spawnAt + maxFall + 2.5;
            });
            if (dropIdx === -1) continue;
            rawScore = Math.max(SNOWFLAKE_FLOOR, rawScore + remainingDrops[dropIdx].value);
            remainingDrops.splice(dropIdx, 1);
        }

        // Nhân hệ số và áp sàn
        const finalScore = Math.max(SNOWFLAKE_FLOOR, Math.round(rawScore * multiplier));

        // Cập nhật số dư
        const user = await this.userModel.findById(new Types.ObjectId(userId));
        if (!user) throw new NotFoundException('Không tìm thấy người dùng.');

        const newBalance = Math.max(0, (user.snowflakes ?? 0) + finalScore);
        await this.userModel.updateOne(
            { _id: new Types.ObjectId(userId) },
            { snowflakes: newBalance },
        );

        // Kiểm tra kỷ lục ngày
        const dayKey = session.dayKey;
        const existing = await this.ledgerModel
            .find({
                userId: new Types.ObjectId(userId),
                game: 'snowflake',
                type: 'earn',
                dayKey: { $regex: dayKey.slice(0, 4) },
            })
            .sort({ amount: -1 })
            .limit(1);
        const record = existing[0]?.amount ?? 0;
        const isRecord = finalScore > record;

        // Ghi sổ cái (chỉ ghi nếu có thay đổi)
        if (finalScore !== 0) {
            await this.writeLedger({
                userId,
                game: 'snowflake',
                amount: finalScore,
                balanceAfter: newBalance,
                sessionId,
                dayKey,
            });
        }

        await this.sessionModel.updateOne(
            { _id: new Types.ObjectId(sessionId) },
            { status: 'finished', result: { score: finalScore, newBalance, isRecord } },
        );

        return { score: finalScore, newBalance, isRecord, record: isRecord ? finalScore : record };
    }

    // ----------------------------------------------------------
    // LẬT THẺ
    // ----------------------------------------------------------

    private getCardMilestone(md: string) {
        return CARD_MILESTONES.find((m) => md >= m.from && md <= m.to) ?? null;
    }

    private buildCardLayout(seed: string, milestone: typeof CARD_MILESTONES[0]): Array<{
        type: string; emoji?: string; rawScore: number;
    }> {
        const SYMBOLS = ['🔔', '🍬', '⭐', '🧦', '❄️'];

        // Xác định target cards theo mốc
        let targetCards: string[] = [];
        const r0 = this.seededRandom(seed, 0);
        if (milestone.key === 'week1') {
            const sym = SYMBOLS[Math.floor(r0 * SYMBOLS.length)];
            targetCards = [sym, sym, sym, sym];
        } else if (milestone.key === 'week2' || milestone.key === 'week3') {
            const s1 = SYMBOLS[Math.floor(r0 * SYMBOLS.length)];
            const s2 = SYMBOLS[Math.floor(this.seededRandom(seed, 1) * SYMBOLS.length)];
            targetCards = [s1, s1, s2, s2];
        } else if (milestone.key === 'week4') {
            const s1 = SYMBOLS[Math.floor(r0 * SYMBOLS.length)];
            const s2 = SYMBOLS[Math.floor(this.seededRandom(seed, 1) * SYMBOLS.length)];
            const s3 = SYMBOLS[Math.floor(this.seededRandom(seed, 2) * SYMBOLS.length)];
            targetCards = [s1, s1, s2, s3];
        } else if (milestone.key === 'xmas_eve') {
            targetCards = ['🌟', '🌟', '🌟', '🌟'];
        } else {
            targetCards = ['🎅', '🎅', '🎅', '🎅'];
        }

        // Điền 16 thẻ
        const slots: Array<{ type: string; emoji?: string; rawScore: number }> = [];
        // 4 target
        for (const t of targetCards) slots.push({ type: 'target', emoji: t, rawScore: 5 });
        // 2 bonus
        slots.push({ type: 'bonus', emoji: '🎁', rawScore: 3 });
        slots.push({ type: 'bonus', emoji: '🌙', rawScore: 3 });
        // 1 shield
        slots.push({ type: 'shield', rawScore: 0 });
        // traps
        for (let i = 0; i < milestone.trapCount; i++) slots.push({ type: 'trap', rawScore: -5 });
        // secret gift cho xmas
        if (milestone.key === 'xmas_eve') slots.push({ type: 'secret_gift', rawScore: 8 });
        if (milestone.key === 'xmas_day') slots.push({ type: 'big_gift', rawScore: 10 });
        // fill empty
        while (slots.length < 16) slots.push({ type: 'empty', rawScore: 0 });

        // Shuffle bằng seed
        for (let i = slots.length - 1; i > 0; i--) {
            const j = Math.floor(this.seededRandom(seed, 10 + i) * (i + 1));
            [slots[i], slots[j]] = [slots[j], slots[i]];
        }

        return slots.slice(0, 16);
    }

    async cardFlipActive(userId: string) {
        const session = await this.sessionModel
            .findOne({
                userId: new Types.ObjectId(userId),
                game: 'card-flip',
                status: 'pending',
                expiresAt: { $gt: new Date() },
            })
            .sort({ createdAt: -1 });

        if (!session) return { active: false };

        const gd = session.gameData as {
            layout: Array<{ type: string; emoji?: string; rawScore: number }>;
            flipsUsed: number; maxFlips: number; rawScore: number;
            shieldAvailable: boolean; flippedIndices: number[];
            targetFound: number; isDone: boolean; milestone: string;
            multiplier: number;
        };

        if (gd.isDone) return { active: false };

        const flippedSet = new Set(gd.flippedIndices);
        return {
            active: true,
            sessionId: session._id.toString(),
            milestone: gd.milestone,
            multiplier: gd.multiplier,
            maxFlips: gd.maxFlips,
            flipsLeft: Math.max(0, gd.maxFlips - gd.flipsUsed),
            rawScore: gd.rawScore,
            shieldActive: gd.shieldAvailable,
            targetCards: gd.layout.filter((c) => c.type === 'target').map((c) => c.emoji ?? ''),
            targetsFound: gd.targetFound,
            cards: gd.layout.map((card, index) => ({
                index,
                isFlipped: flippedSet.has(index),
                ...(flippedSet.has(index) ? { cardType: card.type, emoji: card.emoji } : {}),
            })),
        };
    }

    async cardFlipStart(userId: string) {
        const now = new Date();
        this.checkWindow('card-flip', now);
        const dayKey = this.getVnDayKey(now);
        const md = this.getVnMonthDay(now);
        const milestone = this.getCardMilestone(md);
        if (!milestone) throw new ForbiddenException('Không trong mốc lật thẻ.');

        await this.checkAndIncrementQuota(userId, 'card-flip', dayKey, milestone.dailyQuota);

        const seed = this.generateSeed();
        const layout = this.buildCardLayout(seed, milestone);

        const session = await this.sessionModel.create({
            userId: new Types.ObjectId(userId),
            game: 'card-flip',
            seed,
            status: 'pending',
            dayKey,
            gameData: {
                layout,
                milestone: milestone.key,
                multiplier: milestone.mult,
                maxFlips: milestone.maxFlips,
                flipsUsed: 0,
                rawScore: 0,
                shieldAvailable: true,
                flippedIndices: [],
                targetFound: 0,
                targetTotal: 4,
                isPerfect: true,
                isDone: false,
            },
            expiresAt: new Date(Date.now() + 125_000),
        });

        return {
            sessionId: session._id.toString(),
            milestone: milestone.key,
            multiplier: milestone.mult,
            previewDuration: milestone.previewSec,
            maxFlips: milestone.maxFlips,
            trapCount: milestone.trapCount,
            targetCards: layout.filter((c) => c.type === 'target').map((c) => c.emoji ?? ''),
            previewLayout: layout.map((card, index) => ({
                index,
                cardType: card.type,
                emoji: card.emoji,
            })),
        };
    }

    async cardFlipFlip(userId: string, sessionId: string, cardIndex: number) {
        const session = await this.sessionModel.findOne({
            _id: new Types.ObjectId(sessionId),
            userId: new Types.ObjectId(userId),
            game: 'card-flip',
            status: 'pending',
        });
        if (!session) throw new GoneException('Phiên không tồn tại hoặc đã hết hạn.');
        if (session.expiresAt < new Date()) {
            await this.sessionModel.updateOne(
                { _id: new Types.ObjectId(sessionId) },
                { status: 'expired' },
            );
            throw new GoneException('Phiên đã hết hạn.');
        }

        const gd = session.gameData as {
            layout: Array<{ type: string; emoji?: string; rawScore: number }>;
            flipsUsed: number; maxFlips: number; rawScore: number;
            shieldAvailable: boolean; flippedIndices: number[];
            targetFound: number; targetTotal: number;
            isPerfect: boolean; isDone: boolean; milestone: string;
            multiplier: number; lastFlipAt?: number;
        };

        if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= gd.layout.length) {
            throw new BadRequestException('Chỉ số thẻ không hợp lệ.');
        }
        const nowMs = Date.now();
        if (gd.lastFlipAt && nowMs - gd.lastFlipAt < 180) {
            throw new HttpException('Thao tác quá nhanh.', HttpStatus.TOO_MANY_REQUESTS);
        }
        gd.lastFlipAt = nowMs;

        if (gd.isDone) throw new BadRequestException('Ván đã kết thúc.');
        if (gd.flippedIndices.includes(cardIndex)) throw new BadRequestException('Thẻ này đã lật.');
        if (gd.flipsUsed >= gd.maxFlips) throw new BadRequestException('Hết lượt lật.');

        const card = gd.layout[cardIndex];
        let rawDelta = 0;
        let shieldUsed = false;

        if (card.type === 'trap') {
            if (gd.shieldAvailable) {
                shieldUsed = true;
                gd.shieldAvailable = false;
                // Khiên chặn → không mất điểm, nhưng vẫn tính là "đã gặp bẫy" cho perfect
                gd.isPerfect = false;
            } else {
                rawDelta = -5;
                gd.isPerfect = false;
            }
        } else if (card.type === 'shield') {
            // Nhặt khiên
        } else {
            rawDelta = card.rawScore;
            if (card.type === 'target') {
                gd.targetFound += 1;
            }
        }

        gd.rawScore += rawDelta;
        gd.flipsUsed += 1;
        gd.flippedIndices.push(cardIndex);

        const flipsLeft = gd.maxFlips - gd.flipsUsed;
        const isDone = gd.targetFound >= gd.targetTotal || flipsLeft <= 0;
        gd.isDone = isDone;

        await this.sessionModel.updateOne(
            { _id: new Types.ObjectId(sessionId) },
            { gameData: gd },
        );

        let summary = null;
        if (isDone) {
            summary = await this._cardFlipFinalize(userId, sessionId, session.dayKey, gd);
        }

        return {
            cardIndex,
            card: { type: card.type, emoji: card.emoji },
            rawScoreDelta: rawDelta,
            cumulativeRaw: gd.rawScore,
            flipsLeft,
            shieldActive: gd.shieldAvailable,
            shieldUsed,
            isDone,
            summary,
        };
    }

    private async _cardFlipFinalize(
        userId: string,
        sessionId: string,
        dayKey: string,
        gd: {
            rawScore: number; isPerfect: boolean; targetFound: number;
            targetTotal: number; milestone: string; multiplier: number;
        },
    ) {
        const milestoneObj = CARD_MILESTONES.find((m) => m.key === gd.milestone);
        const bonusAmt = milestoneObj?.perfectBonus ?? 8;
        const perfectBonus = gd.isPerfect && gd.targetFound >= gd.targetTotal ? bonusAmt : 0;
        const finalScore = Math.max(CARD_FLOOR, Math.round((gd.rawScore + perfectBonus) * gd.multiplier));

        const user = await this.userModel.findById(new Types.ObjectId(userId));
        const newBalance = Math.max(0, (user?.snowflakes ?? 0) + finalScore);
        await this.userModel.updateOne(
            { _id: new Types.ObjectId(userId) },
            { snowflakes: newBalance },
        );

        if (finalScore !== 0) {
            await this.writeLedger({
                userId, game: 'card-flip',
                amount: finalScore, balanceAfter: newBalance,
                sessionId, dayKey,
            });
        }

        await this.sessionModel.updateOne(
            { _id: new Types.ObjectId(sessionId) },
            { status: 'finished', result: { rawScore: gd.rawScore, finalScore, newBalance, isPerfect: gd.isPerfect } },
        );

        return { rawScore: gd.rawScore, finalScore, newBalance, isPerfect: gd.isPerfect, milestone: gd.milestone };
    }

    // ----------------------------------------------------------
    // ĐOÁN QUÀ
    // ----------------------------------------------------------

    async giftGuessStart(userId: string, mode: GiftMode) {
        this.enforceCooldown(`gift:${userId}`, 1000);
        const now = new Date();
        this.checkWindow('gift-guess', now);
        const dayKey = this.getVnDayKey(now);
        const cfg = GIFT_CONFIGS[mode];
        const md = this.getVnMonthDay(now);
        const dayMultiplier = md === '12-24' ? 2 : md === '12-25' ? 3 : 1;
        const effectiveFee = cfg.fee * dayMultiplier;
        const effectiveC = cfg.c * dayMultiplier;

        const newBalance = await this.atomicDeduct(userId, effectiveFee);

        await this.writeLedger({
            userId, game: 'gift-guess', amount: -effectiveFee,
            balanceAfter: newBalance, sessionId: 'pending', dayKey,
        });

        const seed = this.generateSeed();

        // Sinh bảng thưởng cho các hộp (cả phí lẫn thưởng đều nhân theo ngày lễ 24/12 & 25/12)
        const boxes = Array.from({ length: cfg.boxCount }, (_, i) => {
            const rnd = this.seededRandom(seed, i);
            const jackpotRnd = this.seededRandom(seed, cfg.boxCount + i);
            if (jackpotRnd < cfg.jackpotWeight) {
                return { tierId: 'jackpot', reward: GIFT_JACKPOT_VALUE * dayMultiplier };
            }
            const tier = this.weightedChoice(GIFT_TIERS, rnd);
            const reward = Math.round(tier.mult * effectiveC);
            return { tierId: tier.id, reward };
        });

        const effectiveCfg = { ...cfg, fee: effectiveFee, c: effectiveC };

        const session = await this.sessionModel.create({
            userId: new Types.ObjectId(userId),
            game: 'gift-guess',
            seed,
            status: 'pending',
            dayKey,
            gameData: { mode, cfg: effectiveCfg, boxes, openedCount: 0, runningTotal: 0, openedIndices: [] },
            expiresAt: new Date(Date.now() + 30 * 60 * 1000), // 30 phút
        });

        return {
            sessionId: session._id.toString(),
            mode,
            fee: effectiveFee,
            boxCount: cfg.boxCount,
            openLimit: cfg.openLimit,
            c: effectiveC,
        };
    }

    async giftGuessOpen(userId: string, sessionId: string, boxIndex: number) {
        const session = await this.sessionModel.findOne({
            _id: new Types.ObjectId(sessionId),
            userId: new Types.ObjectId(userId),
            game: 'gift-guess',
            status: 'pending',
        });
        if (!session) throw new GoneException('Phiên không tồn tại hoặc đã hết hạn.');

        const gd = session.gameData as {
            mode: GiftMode; cfg: typeof GIFT_CONFIGS['small'];
            boxes: Array<{ tierId: string; reward: number }>;
            openedCount: number; runningTotal: number; openedIndices: number[];
        };

        if (gd.openedIndices.includes(boxIndex)) throw new BadRequestException('Hộp đã mở.');
        if (gd.openedCount >= gd.cfg.openLimit) throw new BadRequestException('Đã hết lượt mở.');

        const box = gd.boxes[boxIndex];
        gd.openedCount += 1;
        gd.openedIndices.push(boxIndex);
        gd.runningTotal += box.reward;

        const isDone = gd.openedCount >= gd.cfg.openLimit;
        await this.sessionModel.updateOne(
            { _id: new Types.ObjectId(sessionId) },
            { gameData: gd },
        );

        let summary = null;
        if (isDone) {
            const user = await this.userModel.findById(new Types.ObjectId(userId));
            const totalEarned = Math.max(0, gd.runningTotal);
            const newBalance = Math.max(0, (user?.snowflakes ?? 0) + totalEarned);
            await this.userModel.updateOne(
                { _id: new Types.ObjectId(userId) },
                { snowflakes: newBalance },
            );

            const dayKey = session.dayKey;
            if (totalEarned > 0) {
                await this.writeLedger({
                    userId, game: 'gift-guess',
                    amount: totalEarned, balanceAfter: newBalance,
                    sessionId, dayKey,
                });
            }

            await this.sessionModel.updateOne(
                { _id: new Types.ObjectId(sessionId) },
                { status: 'finished', result: { totalEarned, newBalance } },
            );

            summary = {
                fee: gd.cfg.fee,
                totalEarned,
                netResult: totalEarned - gd.cfg.fee,
                isProfit: totalEarned > gd.cfg.fee,
                hasJackpot: gd.openedIndices.some((i) => gd.boxes[i].tierId === 'jackpot'),
                newBalance,
            };
        }

        return {
            boxIndex,
            tierId: box.tierId,
            tierEmoji: GIFT_TIER_EMOJIS[box.tierId] ?? '❓',
            tierLabel: GIFT_TIER_LABELS[box.tierId] ?? '',
            reward: box.reward,
            isJackpot: box.tierId === 'jackpot',
            openedCount: gd.openedCount,
            openLimit: gd.cfg.openLimit,
            runningTotal: gd.runningTotal,
            isDone,
            summary,
        };
    }

    // ----------------------------------------------------------
    // QUAY MAY MẮN
    // ----------------------------------------------------------

    async luckyWheelSpin(userId: string, mode: WheelMode) {
        this.enforceCooldown(`wheel:${userId}`, 1000);
        const now = new Date();
        this.checkWindow('lucky-wheel', now);
        const dayKey = this.getVnDayKey(now);
        const md = this.getVnMonthDay(now);
        const dayMultiplier = md === '12-24' ? 2 : md === '12-25' ? 3 : 1;
        let effectiveFee = mode === 'vip' ? WHEEL_VIP_FEE * dayMultiplier : 0;
        let isNewYearBonus = false;

        if (mode === 'free') {
            await this.checkAndIncrementQuota(userId, 'lucky-wheel', dayKey, 1);
        } else {
            // Lì xì Tân Niên (26–31/12): tặng 1 lượt VIP miễn phí mỗi ngày
            if (md >= '12-26' && md <= '12-31') {
                const uId = new Types.ObjectId(userId);
                const nyQuota = await this.quotaModel.findOneAndUpdate(
                    { userId: uId, game: 'lucky-wheel-ny', dayKey },
                    { $inc: { usedCount: 1 } },
                    { upsert: true, new: true, setDefaultsOnInsert: true },
                );
                if (nyQuota && nyQuota.usedCount <= 1) {
                    effectiveFee = 0;
                    isNewYearBonus = true;
                } else {
                    await this.quotaModel.updateOne({ userId: uId, game: 'lucky-wheel-ny', dayKey }, { $inc: { usedCount: -1 } });
                }
            }
            if (effectiveFee > 0) {
                await this.atomicDeduct(userId, effectiveFee);
            }
        }

        const slots = mode === 'free' ? WHEEL_FREE : WHEEL_VIP;
        const rnd = Math.random(); // 1 lần random, không cần seed phức tạp
        const chosen = this.weightedChoice(slots, rnd);
        const resultIndex = slots.findIndex((s) => s === chosen);

        const wonValue = chosen.value * dayMultiplier;

        const user = await this.userModel.findById(new Types.ObjectId(userId));
        const newBalance = Math.max(0, (user?.snowflakes ?? 0) + wonValue);
        await this.userModel.updateOne(
            { _id: new Types.ObjectId(userId) },
            { snowflakes: newBalance },
        );

        const sessionId = this.generateSeed();
        if (wonValue !== 0 || effectiveFee > 0) {
            const amount = mode === 'vip' ? wonValue - effectiveFee : wonValue;
            await this.writeLedger({
                userId, game: 'lucky-wheel',
                amount: amount !== 0 ? amount : wonValue,
                balanceAfter: newBalance,
                sessionId, dayKey,
            });
        }

        const label = wonValue === 0 ? 'Chúc bạn may mắn lần sau' : `+${wonValue} ❄️`;

        return { mode, value: wonValue, label, newBalance, resultIndex, multiplier: dayMultiplier, fee: effectiveFee, isNewYearBonus };
    }

    // ----------------------------------------------------------
    // SỔ CÁI
    // ----------------------------------------------------------
    async getLedger(
        userId: string,
        game?: GameId,
        type?: 'earn' | 'spend',
        cursor?: string,
        limit = 20,
    ) {
        const query: Record<string, unknown> = { userId: new Types.ObjectId(userId) };
        if (game) query.game = game;
        if (type) query.type = type;
        if (cursor) query.createdAt = { $lt: new Date(cursor) };

        const entries = await this.ledgerModel
            .find(query)
            .sort({ createdAt: -1 })
            .limit(limit + 1)
            .lean();

        const hasMore = entries.length > limit;
        const result = hasMore ? entries.slice(0, limit) : entries;
        const lastEntry = result.length > 0 ? (result[result.length - 1] as any) : null;
        const nextCursor = hasMore && lastEntry?.createdAt
            ? (lastEntry.createdAt instanceof Date ? lastEntry.createdAt.toISOString() : new Date(lastEntry.createdAt).toISOString())
            : null;

        return { entries: result, nextCursor };
    }
}
