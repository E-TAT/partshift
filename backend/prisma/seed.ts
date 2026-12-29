import { PrismaClient } from '@prisma/client';
import * as crypto from 'crypto';

const prisma = new PrismaClient();

function hashDoc(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

async function main() {
  if (process.env.NODE_ENV === 'production' || process.env.TESTING !== 'true') {
    throw new Error('Demo seeding requires an isolated non-production database with TESTING=true');
  }
  console.log('Seeding PartShift database...');

  const blr = await prisma.city.upsert({
    where: { name: 'Bengaluru' },
    update: {},
    create: { name: 'Bengaluru', state: 'Karnataka', lat: 12.9716, lng: 77.5946, isActive: true },
  });

  const mum = await prisma.city.upsert({
    where: { name: 'Mumbai' },
    update: {},
    create: { name: 'Mumbai', state: 'Maharashtra', lat: 19.076, lng: 72.8777, isActive: true },
  });

  const del = await prisma.city.upsert({
    where: { name: 'Delhi NCR' },
    update: {},
    create: { name: 'Delhi NCR', state: 'Delhi', lat: 28.6139, lng: 77.209, isActive: true },
  });

  const catering = await prisma.category.upsert({
    where: { slug: 'catering-service' },
    update: {},
    create: {
      slug: 'catering-service',
      name: 'Catering Service',
      minHourlyWage: 140,
      defaultDress: 'Black Formal Trousers, Crisp White Shirt, Black Shoes',
      isActive: true,
    },
  });

  const events = await prisma.category.upsert({
    where: { slug: 'event-setup' },
    update: {},
    create: {
      slug: 'event-setup',
      name: 'Event Setup & Crew',
      minHourlyWage: 135,
      defaultDress: 'Dark T-Shirt, Cargo/Jeans, Closed-Toe Sneakers',
      isActive: true,
    },
  });

  const retail = await prisma.category.upsert({
    where: { slug: 'retail-billing' },
    update: {},
    create: {
      slug: 'retail-billing',
      name: 'Retail & Billing',
      minHourlyWage: 130,
      defaultDress: 'Smart Casual Collared Shirt, Dark Trousers',
      isActive: true,
    },
  });

  const delivery = await prisma.category.upsert({
    where: { slug: 'warehouse-delivery' },
    update: {},
    create: {
      slug: 'warehouse-delivery',
      name: 'Warehouse & Delivery',
      minHourlyWage: 130,
      defaultDress: 'Comfortable Workwear, Closed Shoes',
      isActive: true,
    },
  });

  // Commission Rules
  const existingRules = await prisma.commissionRule.count();
  if (existingRules === 0) {
    await prisma.commissionRule.createMany({
      data: [
        {
          name: 'Standard Platform Success Fee',
          cityId: blr.id,
          categoryId: catering.id,
          isSurge: false,
          feePercent: 10,
          minWageFloor: 140,
          zeroFeeTrialDays: 14,
        },
        {
          name: 'Weekend Surge Hospitality Fee',
          cityId: blr.id,
          categoryId: events.id,
          isSurge: true,
          feePercent: 12.5,
          minWageFloor: 150,
          zeroFeeTrialDays: 0,
        },
        {
          name: 'Default Pan-India Fee',
          isSurge: false,
          feePercent: 10,
          minWageFloor: 120,
          zeroFeeTrialDays: 7,
        },
      ],
    });
  }

  // Ledger Platform Account
  await prisma.ledgerAccount.upsert({
    where: { code: 'PLATFORM_REVENUE' },
    update: {},
    create: { code: 'PLATFORM_REVENUE', type: 'REVENUE', balance: 0 },
  });
  await prisma.ledgerAccount.upsert({
    where: { code: 'GST_PAYABLE' },
    update: {},
    create: { code: 'GST_PAYABLE', type: 'LIABILITY', balance: 0 },
  });

  // Admin User
  await prisma.user.upsert({
    where: { phone: '+919000000001' },
    update: {},
    create: { phone: '+919000000001', role: 'ADMIN', status: 'ACTIVE' },
  });

  // Demo Business User
  const bizUser = await prisma.user.upsert({
    where: { phone: '+919888800001' },
    update: {},
    create: { phone: '+919888800001', role: 'BUSINESS', status: 'ACTIVE' },
  });

  const bizProfile = await prisma.businessProfile.upsert({
    where: { userId: bizUser.id },
    update: {},
    create: {
      userId: bizUser.id,
      companyName: 'Royal Orchid Banquets & Catering',
      gstin: '29AABCR1234F1Z5',
      businessType: 'CATERING_EVENTS',
      kycStatus: 'VERIFIED',
      proTier: true,
      avgRating: 4.8,
    },
  });

  let venue1 = await prisma.venue.findFirst({ where: { businessId: bizProfile.id } });
  if (!venue1) {
    venue1 = await prisma.venue.create({
      data: {
        businessId: bizProfile.id,
        name: 'Koramangala Grand Convention Hall',
        address: '80 Feet Road, 4th Block, Koramangala, Bengaluru 560034',
        cityId: blr.id,
        lat: 12.9352,
        lng: 77.6245,
        geofenceRadiusM: 100,
      },
    });
    await prisma.venue.create({
      data: {
        businessId: bizProfile.id,
        name: 'Indiranagar Pavilion Lawn',
        address: '100 Feet Road, Indiranagar, Bengaluru 560038',
        cityId: blr.id,
        lat: 12.9784,
        lng: 77.6408,
        geofenceRadiusM: 120,
      },
    });
  }

  // Demo Verified Worker 1
  const worker1User = await prisma.user.upsert({
    where: { phone: '+919777700001' },
    update: {},
    create: { phone: '+919777700001', role: 'WORKER', status: 'ACTIVE' },
  });

  const worker1 = await prisma.workerProfile.upsert({
    where: { userId: worker1User.id },
    update: {},
    create: {
      userId: worker1User.id,
      fullName: 'Aarav Sharma',
      dob: '2002-05-14',
      workStatus: 'STUDENT',
      skillsJson: JSON.stringify(['Catering Service', 'Event Setup', 'VIP Hospitality']),
      languagesJson: JSON.stringify(['English', 'Hindi', 'Kannada']),
      bio: 'B.Com student with 18+ completed banquet & corporate event shifts.',
      availabilityJson: JSON.stringify({
        mon: ['17:00-23:00'],
        fri: ['16:00-23:30'],
        sat: ['08:00-23:30'],
        sun: ['08:00-23:30'],
      }),
      homeLat: 12.938,
      homeLng: 77.621,
      kycStatus: 'VERIFIED',
      verifiedBadge: true,
      reliabilityScore: 94.5,
      tier: 'GOLD',
      completedShifts: 18,
      avgRating: 4.9,
      upiVpa: 'aarav.sharma@okaxis',
      payoutVerified: true,
    },
  });

  // Demo Pending KYC Worker 2
  const worker2User = await prisma.user.upsert({
    where: { phone: '+919777700002' },
    update: {},
    create: { phone: '+919777700002', role: 'WORKER', status: 'ACTIVE' },
  });

  await prisma.workerProfile.upsert({
    where: { userId: worker2User.id },
    update: {},
    create: {
      userId: worker2User.id,
      fullName: 'Priya Nair',
      dob: '1999-11-22',
      workStatus: 'JOB_SEEKER',
      skillsJson: JSON.stringify(['Retail & Billing', 'Guest Registration']),
      languagesJson: JSON.stringify(['English', 'Hindi', 'Malayalam']),
      bio: 'Experienced POS cashier & registration desk executive.',
      homeLat: 12.9716,
      homeLng: 77.5946,
      kycStatus: 'PENDING_REVIEW',
      verifiedBadge: false,
      reliabilityScore: 86.0,
      tier: 'STANDARD',
      upiVpa: 'priya.nair@ybl',
      payoutVerified: true,
    },
  });

  const existingKyc = await prisma.kycSubmission.count({ where: { userId: worker2User.id } });
  if (existingKyc === 0) {
    await prisma.kycSubmission.create({
      data: {
        userId: worker2User.id,
        subjectType: 'WORKER',
        docType: 'AADHAAR',
        maskedNumber: 'XXXX-XXXX-4821',
        docHash: hashDoc('123456784821'),
        frontImageUrl: 'https://sandbox-storage.partshift.local/kyc/priya-aadhaar-front.jpg',
        backImageUrl: 'https://sandbox-storage.partshift.local/kyc/priya-aadhaar-back.jpg',
        selfieImageUrl: 'https://sandbox-storage.partshift.local/kyc/priya-selfie.jpg',
        ocrPayloadJson: JSON.stringify({ name: 'Priya Nair', dob: '1999-11-22', ageVerified18Plus: true }),
        livenessScore: 0.96,
        faceMatchScore: 0.93,
        status: 'PENDING_REVIEW',
      },
    });
  }

  // Open Shifts
  const shiftCount = await prisma.shift.count();
  if (shiftCount === 0) {
    const now = new Date();
    const tomorrowStart = new Date(now.getTime() + 18 * 3600 * 1000);
    const tomorrowEnd = new Date(tomorrowStart.getTime() + 6 * 3600 * 1000);
    const sundayStart = new Date(now.getTime() + 42 * 3600 * 1000);
    const sundayEnd = new Date(sundayStart.getTime() + 8 * 3600 * 1000);

    const s1 = await prisma.shift.create({
      data: {
        businessId: bizProfile.id,
        venueId: venue1.id,
        cityId: blr.id,
        categoryId: catering.id,
        title: 'Wedding Banquet Catering Steward (15 Staff)',
        roleName: 'Catering Service Steward',
        description:
          'Buffet service, table hospitality, and VIP guest beverage service for evening wedding reception. Meals provided on site.',
        dressCode: 'Black Formal Trousers, Crisp White Shirt, Black Shoes',
        requiredHeadcount: 15,
        filledHeadcount: 1,
        startAt: tomorrowStart,
        endAt: tomorrowEnd,
        timezone: 'Asia/Kolkata',
        payType: 'HOURLY',
        payRate: 220,
        instantBook: true,
        isSurge: true,
        status: 'OPEN',
        moderationStatus: 'APPROVED',
      },
    });

    await prisma.shift.create({
      data: {
        businessId: bizProfile.id,
        venueId: venue1.id,
        cityId: blr.id,
        categoryId: events.id,
        title: 'Tech Summit Registration & Stage Setup Crew',
        roleName: 'Event Setup & Registration',
        description:
          'Assist with delegate badge scanning, stage backdrop coordination, and hall ushering.',
        dressCode: 'Dark Polo T-Shirt, Black Jeans, Sneakers',
        requiredHeadcount: 8,
        filledHeadcount: 0,
        startAt: sundayStart,
        endAt: sundayEnd,
        timezone: 'Asia/Kolkata',
        payType: 'HOURLY',
        payRate: 200,
        instantBook: false,
        isSurge: false,
        status: 'OPEN',
        moderationStatus: 'APPROVED',
      },
    });

    await prisma.shift.create({
      data: {
        businessId: bizProfile.id,
        venueId: venue1.id,
        cityId: blr.id,
        categoryId: retail.id,
        title: 'Weekend Pop-Up Store Billing & Inventory Assistant',
        roleName: 'POS Billing Assistant',
        description: 'Handle UPI/card POS checkout counter and restock display shelves.',
        dressCode: 'Smart Casual Shirt, Dark Trousers',
        requiredHeadcount: 4,
        filledHeadcount: 0,
        startAt: new Date(now.getTime() + 26 * 3600 * 1000),
        endAt: new Date(now.getTime() + 34 * 3600 * 1000),
        timezone: 'Asia/Kolkata',
        payType: 'HOURLY',
        payRate: 185,
        instantBook: true,
        isSurge: false,
        status: 'OPEN',
        moderationStatus: 'APPROVED',
      },
    });

    // Pre-confirm Aarav on shift 1 so live roster has an active worker right away
    await prisma.shiftApplication.create({
      data: {
        shiftId: s1.id,
        workerId: worker1.id,
        status: 'CONFIRMED',
        matchScore: 95.2,
        noShowRisk: 0.04,
        lockInConfirmedAt: new Date(),
      },
    });

    // Multi-city pilot venues & shifts (Mumbai & Delhi NCR)
    const mumVenue = await prisma.venue.create({
      data: {
        businessId: bizProfile.id,
        name: 'Bandra West Hospitality Studio',
        address: 'Linking Road, Bandra West, Mumbai 400050',
        cityId: mum.id,
        lat: 19.0596,
        lng: 72.8295,
        geofenceRadiusM: 120,
      },
    });
    const delVenue = await prisma.venue.create({
      data: {
        businessId: bizProfile.id,
        name: 'Connaught Place Corporate Lounge',
        address: 'Block B, Connaught Place, New Delhi 110001',
        cityId: del.id,
        lat: 28.6315,
        lng: 77.2167,
        geofenceRadiusM: 120,
      },
    });

    await prisma.shift.create({
      data: {
        businessId: bizProfile.id,
        venueId: mumVenue.id,
        cityId: mum.id,
        categoryId: catering.id,
        title: 'Bandra Evening Lounge Hospitality Crew',
        roleName: 'Hospitality Steward',
        description: 'Evening guest seating, welcome beverage service, and lounge floor support.',
        dressCode: 'Black Trousers, White Shirt, Formal Shoes',
        requiredHeadcount: 6,
        filledHeadcount: 0,
        startAt: new Date(now.getTime() + 30 * 3600 * 1000),
        endAt: new Date(now.getTime() + 36 * 3600 * 1000),
        timezone: 'Asia/Kolkata',
        payType: 'HOURLY',
        payRate: 230,
        instantBook: true,
        isSurge: false,
        status: 'OPEN',
        moderationStatus: 'APPROVED',
      },
    });

    await prisma.shift.create({
      data: {
        businessId: bizProfile.id,
        venueId: delVenue.id,
        cityId: del.id,
        categoryId: events.id,
        title: 'Connaught Place Seminar Registration Desk',
        roleName: 'Event Registration Executive',
        description: 'Check-in desk badge printing and attendee seating coordination.',
        dressCode: 'Smart Casual Collared Shirt, Dark Trousers',
        requiredHeadcount: 5,
        filledHeadcount: 0,
        startAt: new Date(now.getTime() + 48 * 3600 * 1000),
        endAt: new Date(now.getTime() + 54 * 3600 * 1000),
        timezone: 'Asia/Kolkata',
        payType: 'HOURLY',
        payRate: 210,
        instantBook: false,
        isSurge: false,
        status: 'OPEN',
        moderationStatus: 'APPROVED',
      },
    });
  }

  console.log('Seed complete! Demo logins:');
  console.log('  Admin:    +919000000001');
  console.log('  Business: +919888800001');
  console.log('  Worker:   +919777700001 (Verified Gold) / +919777700002 (Pending KYC)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
