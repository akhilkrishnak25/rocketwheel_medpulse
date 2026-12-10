import http from 'http';
import dns from 'dns';
import dotenv from 'dotenv';
import { io as ioc, Socket } from 'socket.io-client';

dotenv.config();

async function ensureNeonDnsResolved() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl || !dbUrl.includes('neon.tech')) return;
  const parsed = new URL(dbUrl);
  const host = parsed.hostname;
  try {
    await dns.promises.lookup(host);
  } catch {
    const resolver = new dns.promises.Resolver();
    resolver.setServers(['8.8.8.8', '1.1.1.1']);
    const ips = await resolver.resolve4(host);
    if (ips.length > 0) {
      const endpointId = host.split('.')[0].replace(/-pooler$/, '');
      parsed.hostname = ips[0];
      parsed.searchParams.set('options', `endpoint=${endpointId}`);
      process.env.DATABASE_URL = parsed.toString();
      console.log(`ℹ️ Local OS DNS failed for ${host}; resolved via 8.8.8.8 -> ${ips[0]}`);
    }
  }
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function assertThrows(fn: () => Promise<any>, expectedSubstr: string, label: string) {
  try {
    await fn();
    throw new Error(`Expected error containing "${expectedSubstr}" for [${label}], but succeeded.`);
  } catch (err: any) {
    const m = String(err?.message || '');
    if (!m.toLowerCase().includes(expectedSubstr.toLowerCase())) {
      throw new Error(`Unexpected error for [${label}]: got "${m}", expected "${expectedSubstr}"`);
    }
    console.log(`  ✓ [${label}] threw expected message: "${m}"`);
  }
}

async function main() {
  await ensureNeonDnsResolved();
  const { default: prisma } = await import('../config/prisma');
  const { default: app } = await import('../app');
  const { initSocket } = await import('../config/socket');
  const { PublicUserService } = await import('../services/publicUser.service');
  const { BloodRequestService } = await import('../services/bloodRequest.service');

  console.log('====================================================');
  console.log('VERIFYING FIRST-TIME PROFILE & EMERGENCY BLOOD SYSTEM');
  console.log('====================================================\n');

  const createdUserIds: string[] = [];
  const createdBloodRequestIds: string[] = [];
  let server: http.Server | null = null;
  let socketDonorMatch: Socket | null = null;
  let socketFallbackUser: Socket | null = null;

  try {
    // 1. First-Time Profile Setup & Retrieval
    console.log('1. Testing First-Time User Profile Setup, Retrieval & Editing...');
    const mob1 = `999${Math.floor(1000000 + Math.random() * 8999999)}`;
    const mob2 = `988${Math.floor(1000000 + Math.random() * 8999999)}`;
    const mob3 = `977${Math.floor(1000000 + Math.random() * 8999999)}`;

    const u1Res = await PublicUserService.registerOrRetrieveProfile({
      fullName: 'Ravi Kumar',
      mobileNumber: mob1,
      bloodGroup: 'A+',
      location: 'Hyderabad',
    });
    assert(!u1Res.isReturning, 'User 1 should be newly created');
    createdUserIds.push(u1Res.user.id);

    // Priority Donor (matches O+ & Vizag)
    const u2Res = await PublicUserService.registerOrRetrieveProfile({
      fullName: 'Sita Donor',
      mobileNumber: mob2,
      bloodGroup: 'O+',
      location: 'Vizag',
    });
    createdUserIds.push(u2Res.user.id);

    // Fallback User (different blood group & city)
    const u3Res = await PublicUserService.registerOrRetrieveProfile({
      fullName: 'Arjun Fallback',
      mobileNumber: mob3,
      bloodGroup: 'B-',
      location: 'Chennai',
    });
    createdUserIds.push(u3Res.user.id);

    // Subsequent visit retrieval by ID & re-register with same mobile
    const retrieved = await PublicUserService.getProfileById(u1Res.user.id);
    assert(retrieved?.fullName === 'Ravi Kumar', 'Profile retrieval by ID failed');

    const returning = await PublicUserService.registerOrRetrieveProfile({
      fullName: 'Ravi Kumar',
      mobileNumber: mob1,
    });
    assert(returning.isReturning && returning.user.id === u1Res.user.id, 'Returning user match failed');

    // Profile editing (Name & Mobile)
    const editedMob1 = `966${Math.floor(1000000 + Math.random() * 8999999)}`;
    const updated = await PublicUserService.updateProfile(u1Res.user.id, {
      fullName: 'Ravi Kumar Updated',
      mobileNumber: editedMob1,
    });
    assert(
      updated.fullName === 'Ravi Kumar Updated' && updated.mobileNumber === editedMob1,
      'Profile update failed'
    );
    console.log(`  ✓ Registered 3 users, verified subsequent retrieval & profile editing.\n`);

    // 2. Spin up local HTTP + Socket.IO server to verify real-time Socket.IO delivery
    console.log('2. Starting Socket.IO server & connecting test donor/fallback clients...');
    server = http.createServer(app);
    initSocket(server);
    await new Promise<void>((resolve) => server!.listen(0, resolve));
    const addr: any = server.address();
    const port = addr.port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const receivedDonorEvents: any[] = [];
    const receivedFallbackEvents: any[] = [];

    socketDonorMatch = ioc(baseUrl, { auth: { userId: u2Res.user.id }, transports: ['websocket'] });
    socketFallbackUser = ioc(baseUrl, { auth: { userId: u3Res.user.id }, transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((res) => socketDonorMatch!.on('connect', () => res())),
      new Promise<void>((res) => socketFallbackUser!.on('connect', () => res())),
    ]);

    socketDonorMatch.on('blood_request:notification', (payload: any) => receivedDonorEvents.push(payload));
    socketFallbackUser.on('blood_request:notification', (payload: any) => receivedFallbackEvents.push(payload));
    console.log(`  ✓ Connected 2 Socket.IO clients on port ${port}.\n`);

    // 3. Raise Emergency Blood Request & Verify Priority Matching + Fallback + Real-Time Delivery
    console.log('3. Raising Emergency Blood Request & verifying prioritized Socket.IO notifications...');
    const contactNum = '9876543210';
    const createdReq = await BloodRequestService.createBloodRequest({
      requesterId: u1Res.user.id,
      patientName: 'Ravi Kumar',
      bloodGroup: 'O+',
      hospitalLocation: 'KIMS Hospital, Vizag',
      contactPhone: contactNum,
      unitsRequired: 2,
      description: 'Urgent cardiac surgery requirement',
      urgency: 'URGENT',
    });
    createdBloodRequestIds.push(createdReq.bloodRequest.id);

    // Wait briefly for socket event dispatch
    await new Promise((r) => setTimeout(r, 400));

    assert(createdReq.broadcastStats.priorityBothCount >= 1, 'Expected at least 1 PRIORITY_1_BOTH match');
    assert(createdReq.broadcastStats.fallbackCount >= 1, 'Expected fallback users notified');
    assert(receivedDonorEvents.length === 1, `Donor socket should receive 1 notification, got ${receivedDonorEvents.length}`);
    assert(receivedFallbackEvents.length === 1, `Fallback socket should receive 1 notification, got ${receivedFallbackEvents.length}`);

    const donorNotif = receivedDonorEvents[0].notification;
    assert(donorNotif.priorityTier === 'PRIORITY_1_BOTH', `Expected PRIORITY_1_BOTH, got ${donorNotif.priorityTier}`);
    assert(donorNotif.payload.patientName === 'Ravi Kumar', 'Notification missing patientName');
    assert(donorNotif.payload.bloodGroup === 'O+', 'Notification missing bloodGroup');
    assert(donorNotif.payload.hospitalLocation === 'KIMS Hospital, Vizag', 'Notification missing hospitalLocation');
    assert(donorNotif.payload.unitsRequired === 2, 'Notification missing unitsRequired');
    assert(donorNotif.payload.contactPhone === contactNum, 'Notification missing contactPhone');
    console.log(`  ✓ Real-time Socket.IO notifications received with complete details & priority tier (${donorNotif.priorityTier}).\n`);

    // 4. Duplicate & Spam Prevention
    console.log('4. Testing Duplicate & Spam Request Prevention...');
    await assertThrows(
      () =>
        BloodRequestService.createBloodRequest({
          requesterId: u1Res.user.id,
          patientName: 'Ravi Kumar',
          bloodGroup: 'O+',
          hospitalLocation: 'KIMS Hospital, Vizag',
          contactPhone: contactNum,
          unitsRequired: 2,
        }),
      'Duplicate alert prevented',
      'Duplicate Active Blood Request'
    );

    await assertThrows(
      () =>
        BloodRequestService.createBloodRequest({
          requesterId: u1Res.user.id,
          patientName: 'Another Patient',
          bloodGroup: 'B+',
          hospitalLocation: 'Apollo Vizag',
          contactPhone: contactNum,
          unitsRequired: 1,
        }),
      'wait at least 1 minute',
      'Cooldown Spam Protection'
    );
    console.log('');

    // 5. Notification History & Mark as Read
    console.log('5. Testing Notification History & Mark as Read...');
    const histBefore = await BloodRequestService.getUserNotifications(u2Res.user.id);
    assert(histBefore.unreadCount >= 1, 'Expected unread notification in DB history');

    await BloodRequestService.markNotificationRead(donorNotif.id, u2Res.user.id);
    const histAfterSingle = await BloodRequestService.getUserNotifications(u2Res.user.id);
    assert(histAfterSingle.unreadCount === histBefore.unreadCount - 1, 'Unread count should decrement by 1');

    await BloodRequestService.markAllNotificationsRead(u3Res.user.id);
    const histFallback = await BloodRequestService.getUserNotifications(u3Res.user.id);
    assert(histFallback.unreadCount === 0, 'Mark all read should reset unreadCount to 0');
    console.log('  ✓ Notification history, single mark-read, and mark-all-read verified.\n');

    // 6. Status Update to FULFILLED + Automatic User Notification
    console.log('6. Marking Request as FULFILLED & verifying automatic real-time notification...');
    await BloodRequestService.updateBloodRequestStatus(
      createdReq.bloodRequest.id,
      'FULFILLED',
      { requesterId: u1Res.user.id }
    );

    await new Promise((r) => setTimeout(r, 400));

    assert(receivedDonorEvents.length === 2, 'Expected 2nd real-time event when request is FULFILLED');
    assert(
      receivedDonorEvents[1].notification.type === 'BLOOD_REQUEST_FULFILLED',
      'Expected BLOOD_REQUEST_FULFILLED notification type'
    );
    const updatedReq = await BloodRequestService.getBloodRequestById(createdReq.bloodRequest.id);
    assert(updatedReq.status === 'FULFILLED', 'BloodRequest status should be FULFILLED');
    console.log('  ✓ Fulfilled status saved & automatic Socket.IO fulfilled alert verified.\n');

    // 7. Super Admin Registered Users Management (Search, Sort by Date, Total Count, Details)
    console.log('7. Testing Super Admin Registered Users Listing, Search, Sort & Details...');
    const allUsersDesc = await PublicUserService.listRegisteredUsers({ sortOrder: 'desc' });
    assert(allUsersDesc.totalCount >= 3, `Expected totalCount >= 3, got ${allUsersDesc.totalCount}`);
    assert(
      new Date(allUsersDesc.users[0].createdAt).getTime() >=
        new Date(allUsersDesc.users[allUsersDesc.users.length - 1].createdAt).getTime(),
      'Expected descending registration date order'
    );

    const allUsersAsc = await PublicUserService.listRegisteredUsers({ sortOrder: 'asc' });
    assert(
      new Date(allUsersAsc.users[0].createdAt).getTime() <=
        new Date(allUsersAsc.users[allUsersAsc.users.length - 1].createdAt).getTime(),
      'Expected ascending registration date order'
    );

    const byName = await PublicUserService.listRegisteredUsers({ search: 'ravi kumar updated' });
    assert(
      byName.users.some((u) => u.id === u1Res.user.id),
      'Case-insensitive name search should find registered user'
    );

    const byMobile = await PublicUserService.listRegisteredUsers({ search: u2Res.user.mobileNumber });
    assert(
      byMobile.users.some((u) => u.id === u2Res.user.id),
      'Mobile number search should find registered user'
    );

    const userDetail = await PublicUserService.getRegisteredUserDetails(u1Res.user.id);
    assert(Boolean(userDetail), 'Expected individual registered user details');
    assert(
      (userDetail?.bloodRequests || []).some((r) => r.id === createdReq.bloodRequest.id),
      'Expected user details to include submitted blood request'
    );
    console.log(`  ✓ Super Admin Users list verified (totalCount=${allUsersDesc.totalCount}, search, date sort, details).\n`);

    console.log('====================================================');
    console.log('ALL PROFILE & EMERGENCY BLOOD TESTS PASSED! ✓');
    console.log('====================================================');
  } finally {
    const { default: prisma } = await import('../config/prisma');
    if (socketDonorMatch) socketDonorMatch.disconnect();
    if (socketFallbackUser) socketFallbackUser.disconnect();
    if (server) {
      await new Promise<void>((res) => server!.close(() => res()));
    }
    if (createdBloodRequestIds.length > 0) {
      await prisma.userNotification.deleteMany({
        where: { bloodRequestId: { in: createdBloodRequestIds } },
      });
      await prisma.bloodRequest.deleteMany({
        where: { id: { in: createdBloodRequestIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.userNotification.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.registeredUser.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error('\n✗ VERIFICATION FAILED:', e);
  process.exit(1);
});
