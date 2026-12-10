import prisma from '../config/prisma';
import { AuditService } from '../utils/audit';

export const VALID_BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export class PublicUserService {
  static normalizeMobile(mobile: string): string {
    const digits = (mobile || '').replace(/\D/g, '');
    if (digits.length >= 10) {
      return digits.slice(-10);
    }
    return digits;
  }

  static normalizeBloodGroup(bg?: string | null): string | null {
    if (!bg) return null;
    const upper = bg.trim().toUpperCase();
    return (VALID_BLOOD_GROUPS as readonly string[]).includes(upper) ? upper : null;
  }

  /**
   * First-time registration OR returning user retrieval by mobile number.
   * Saves fullName, mobileNumber, and optional bloodGroup/location in PostgreSQL.
   */
  static async registerOrRetrieveProfile(data: {
    fullName: string;
    mobileNumber: string;
    bloodGroup?: string | null;
    location?: string | null;
  }) {
    const cleanName = (data.fullName || '').trim();
    const cleanMobile = this.normalizeMobile(data.mobileNumber);

    if (cleanName.length < 2) {
      throw new Error('Full Name is required (minimum 2 characters).');
    }
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      throw new Error('Please enter a valid 10-digit Indian mobile number.');
    }

    const normalizedBg = this.normalizeBloodGroup(data.bloodGroup);
    const cleanLocation = data.location?.trim() || null;

    const existing = await prisma.registeredUser.findUnique({
      where: { mobileNumber: cleanMobile },
    });

    if (existing) {
      const updated = await prisma.registeredUser.update({
        where: { id: existing.id },
        data: {
          fullName: cleanName,
          bloodGroup: normalizedBg ?? existing.bloodGroup,
          location: cleanLocation ?? existing.location,
          lastSeenAt: new Date(),
        },
      });
      return { user: updated, isReturning: true };
    }

    const created = await prisma.registeredUser.create({
      data: {
        fullName: cleanName,
        mobileNumber: cleanMobile,
        bloodGroup: normalizedBg,
        location: cleanLocation,
        lastSeenAt: new Date(),
      },
    });

    await AuditService.log({
      action: 'FIRST_TIME_USER_REGISTERED',
      entity: 'RegisteredUser',
      entityId: created.id,
      details: {
        fullName: created.fullName,
        mobileNumber: created.mobileNumber,
        bloodGroup: created.bloodGroup,
        location: created.location,
      },
    });

    return { user: created, isReturning: false };
  }

  /**
   * Retrieve saved profile on subsequent visits
   */
  static async getProfileById(id: string) {
    const user = await prisma.registeredUser.findUnique({
      where: { id },
    });
    if (!user) return null;

    // Touch lastSeenAt asynchronously
    prisma.registeredUser
      .update({
        where: { id },
        data: { lastSeenAt: new Date() },
      })
      .catch(() => {});

    return user;
  }

  /**
   * Allow users to edit their Full Name, Mobile Number, and optional Blood Group / Location
   */
  static async updateProfile(
    id: string,
    data: {
      fullName?: string;
      mobileNumber?: string;
      bloodGroup?: string | null;
      location?: string | null;
    }
  ) {
    const existing = await prisma.registeredUser.findUnique({ where: { id } });
    if (!existing) {
      throw new Error('User profile not found. Please complete initial setup.');
    }

    const nextName = data.fullName !== undefined ? data.fullName.trim() : existing.fullName;
    if (nextName.length < 2) {
      throw new Error('Full Name must be at least 2 characters.');
    }

    let nextMobile = existing.mobileNumber;
    if (data.mobileNumber !== undefined) {
      nextMobile = this.normalizeMobile(data.mobileNumber);
      if (!/^[6-9]\d{9}$/.test(nextMobile)) {
        throw new Error('Please enter a valid 10-digit mobile number.');
      }
      if (nextMobile !== existing.mobileNumber) {
        const collision = await prisma.registeredUser.findUnique({
          where: { mobileNumber: nextMobile },
        });
        if (collision && collision.id !== id) {
          throw new Error('This mobile number is already registered to another profile.');
        }
      }
    }

    const nextBg =
      data.bloodGroup !== undefined
        ? this.normalizeBloodGroup(data.bloodGroup)
        : existing.bloodGroup;
    const nextLocation =
      data.location !== undefined ? data.location?.trim() || null : existing.location;

    const updated = await prisma.registeredUser.update({
      where: { id },
      data: {
        fullName: nextName,
        mobileNumber: nextMobile,
        bloodGroup: nextBg,
        location: nextLocation,
        lastSeenAt: new Date(),
      },
    });

    await AuditService.log({
      action: 'UPDATE_PUBLIC_USER_PROFILE',
      entity: 'RegisteredUser',
      entityId: id,
      details: {
        fullName: updated.fullName,
        mobileNumber: updated.mobileNumber,
        bloodGroup: updated.bloodGroup,
        location: updated.location,
      },
    });

    return updated;
  }

  /**
   * Super Admin: list all registered website visitors/customers with search & date sort
   */
  static async listRegisteredUsers(params?: {
    search?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const cleanSearch = (params?.search || '').trim();
    const sortOrder: 'asc' | 'desc' = params?.sortOrder === 'asc' ? 'asc' : 'desc';

    const where = cleanSearch
      ? {
          OR: [
            { fullName: { contains: cleanSearch, mode: 'insensitive' as const } },
            { mobileNumber: { contains: cleanSearch, mode: 'insensitive' as const } },
            { id: { contains: cleanSearch, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [users, totalCount, todayCount] = await Promise.all([
      prisma.registeredUser.findMany({
        where,
        orderBy: { createdAt: sortOrder },
        include: {
          _count: {
            select: {
              bloodRequests: true,
              notifications: true,
            },
          },
        },
      }),
      prisma.registeredUser.count(),
      prisma.registeredUser.count({
        where: { createdAt: { gte: startOfToday } },
      }),
    ]);

    return {
      users,
      totalCount,
      filteredCount: users.length,
      todayCount,
    };
  }

  /**
   * Super Admin: view full individual registered user details
   */
  static async getRegisteredUserDetails(id: string) {
    return prisma.registeredUser.findUnique({
      where: { id },
      include: {
        bloodRequests: {
          orderBy: { createdAt: 'desc' },
          take: 25,
        },
        notifications: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          select: {
            id: true,
            type: true,
            title: true,
            isRead: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            bloodRequests: true,
            notifications: true,
          },
        },
      },
    });
  }
}
