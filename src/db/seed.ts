import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { announcements, paymentMethods, serviceCategories, services, siteSettings } from './schema.ts';

interface SeedCategory {
  name: string;
  platform: string;
  sortOrder: number;
  services: Array<{
    name: string;
    description: string;
    ratePer1000: string;
    minQty: number;
    maxQty: number;
    avgTime: string;
    refillAvailable: boolean;
    cancelAvailable: boolean;
    serviceType?: string;
  }>;
}

const SEED_CATEGORIES: SeedCategory[] = [
  {
    name: 'Instagram Followers',
    platform: 'Instagram',
    sortOrder: 1,
    services: [
      {
        name: 'Instagram Followers — Real Mix [30 Days Refill]',
        description: 'High-retention mix accounts with profile pictures and posts. Gradual natural start within 15 minutes. No password needed; keep account public.',
        ratePer1000: '65.0000',
        minQty: 50,
        maxQty: 100000,
        avgTime: '45 mins',
        refillAvailable: true,
        cancelAvailable: true,
      },
      {
        name: 'Instagram Followers — PH & SEA Targeted [Non-Drop]',
        description: 'Optimized for Filipino and Southeast Asian creator profiles, online shops, and brand pages. Includes 60-day refill protection.',
        ratePer1000: '185.0000',
        minQty: 100,
        maxQty: 50000,
        avgTime: '2 hours',
        refillAvailable: true,
        cancelAvailable: false,
      },
      {
        name: 'Instagram Followers — Fast Server [No Refill]',
        description: 'Economical option for quick social proof on campaign launch pages. Instant queue processing.',
        ratePer1000: '38.5000',
        minQty: 100,
        maxQty: 250000,
        avgTime: '20 mins',
        refillAvailable: false,
        cancelAvailable: true,
      },
    ],
  },
  {
    name: 'Instagram Likes & Reels',
    platform: 'Instagram',
    sortOrder: 2,
    services: [
      {
        name: 'Instagram Post Likes — Instant Delivery',
        description: 'Works on photo posts, carousels, and Reels. Starts in under 5 minutes with natural delivery curve.',
        ratePer1000: '18.0000',
        minQty: 50,
        maxQty: 100000,
        avgTime: '12 mins',
        refillAvailable: true,
        cancelAvailable: true,
      },
      {
        name: 'Instagram Reels Views — High Speed',
        description: 'Boost Reel reach and discovery metrics with fast, reliable video views.',
        ratePer1000: '6.5000',
        minQty: 100,
        maxQty: 5000000,
        avgTime: '10 mins',
        refillAvailable: false,
        cancelAvailable: true,
      },
      {
        name: 'Instagram Custom Comments — Targeted',
        description: 'Provide your own custom comment text (one per line). Suitable for product launches and giveaways.',
        ratePer1000: '240.0000',
        minQty: 10,
        maxQty: 5000,
        avgTime: '30 mins',
        refillAvailable: false,
        cancelAvailable: false,
        serviceType: 'Custom Comments',
      },
    ],
  },
  {
    name: 'TikTok Growth',
    platform: 'TikTok',
    sortOrder: 3,
    services: [
      {
        name: 'TikTok Followers — Real Active Quality [30 Days Refill]',
        description: 'Ideal for unlocking TikTok Live and TikTok Shop affiliate requirements. Public profile link required.',
        ratePer1000: '145.0000',
        minQty: 50,
        maxQty: 100000,
        avgTime: '1 hour',
        refillAvailable: true,
        cancelAvailable: true,
      },
      {
        name: 'TikTok Video Views — Ultra Fast',
        description: 'High-throughput video views with instant start. Compatible with standard videos and TikTok Shop promos.',
        ratePer1000: '4.2000',
        minQty: 500,
        maxQty: 10000000,
        avgTime: '8 mins',
        refillAvailable: false,
        cancelAvailable: true,
      },
      {
        name: 'TikTok Video Likes — Stable Server',
        description: 'Smooth engagement pacing to support viral momentum on newly uploaded clips.',
        ratePer1000: '24.0000',
        minQty: 50,
        maxQty: 250000,
        avgTime: '15 mins',
        refillAvailable: true,
        cancelAvailable: true,
      },
      {
        name: 'TikTok Video Shares & Saves Bundle',
        description: 'Strong algorithmic signal booster for creator clips and brand ads.',
        ratePer1000: '32.0000',
        minQty: 100,
        maxQty: 200000,
        avgTime: '25 mins',
        refillAvailable: false,
        cancelAvailable: false,
      },
    ],
  },
  {
    name: 'YouTube Channels & Views',
    platform: 'YouTube',
    sortOrder: 4,
    services: [
      {
        name: 'YouTube Subscribers — Non-Drop [30 Days Refill]',
        description: 'Gradual daily speed designed for long-term channel authority and monetization milestones.',
        ratePer1000: '980.0000',
        minQty: 50,
        maxQty: 20000,
        avgTime: '6 hours',
        refillAvailable: true,
        cancelAvailable: false,
      },
      {
        name: 'YouTube High-Retention Views — 30+ Seconds',
        description: 'Steady watch duration with natural referrer mix. Supports Shorts and long-form videos.',
        ratePer1000: '95.0000',
        minQty: 100,
        maxQty: 1000000,
        avgTime: '2 hours',
        refillAvailable: true,
        cancelAvailable: true,
      },
      {
        name: 'YouTube Watch Time Hours — Monetization Friendly',
        description: '4000-hour threshold package. Video must be at least 15 minutes long and publicly accessible.',
        ratePer1000: '640.0000',
        minQty: 50,
        maxQty: 4000,
        avgTime: '12 hours',
        refillAvailable: true,
        cancelAvailable: false,
      },
      {
        name: 'YouTube Video Likes — Fast Non-Drop',
        description: 'Clean likes delivered rapidly for premieres, vlogs, and music releases.',
        ratePer1000: '52.0000',
        minQty: 50,
        maxQty: 100000,
        avgTime: '30 mins',
        refillAvailable: true,
        cancelAvailable: true,
      },
    ],
  },
  {
    name: 'Facebook Pages & Posts',
    platform: 'Facebook',
    sortOrder: 5,
    services: [
      {
        name: 'Facebook Page Likes + Followers [30 Days Refill]',
        description: 'Trusted by Philippine online sellers and local businesses. Adds both page likes and follower counts.',
        ratePer1000: '112.0000',
        minQty: 100,
        maxQty: 100000,
        avgTime: '1 hour',
        refillAvailable: true,
        cancelAvailable: true,
      },
      {
        name: 'Facebook Profile Followers — Professional Mode',
        description: 'Works for personal profiles with Follow turned on or Professional Mode enabled.',
        ratePer1000: '88.0000',
        minQty: 100,
        maxQty: 150000,
        avgTime: '50 mins',
        refillAvailable: true,
        cancelAvailable: true,
      },
      {
        name: 'Facebook Post Reactions — Like & Love Mix',
        description: 'Natural positive reactions for product posts, announcements, and community updates.',
        ratePer1000: '29.0000',
        minQty: 50,
        maxQty: 50000,
        avgTime: '18 mins',
        refillAvailable: false,
        cancelAvailable: true,
      },
    ],
  },
  {
    name: 'Twitter / X Engagement',
    platform: 'Twitter/X',
    sortOrder: 6,
    services: [
      {
        name: 'Twitter / X Followers — Clean Quality [30 Days Refill]',
        description: 'Gradual follower additions for creator accounts, Web3 projects, and brand handles.',
        ratePer1000: '165.0000',
        minQty: 50,
        maxQty: 50000,
        avgTime: '2 hours',
        refillAvailable: true,
        cancelAvailable: false,
      },
      {
        name: 'Twitter / X Post Likes — Fast Start',
        description: 'Boost tweet credibility and thread visibility quickly.',
        ratePer1000: '42.0000',
        minQty: 50,
        maxQty: 50000,
        avgTime: '20 mins',
        refillAvailable: true,
        cancelAvailable: true,
      },
      {
        name: 'Twitter / X Reposts (Retweets)',
        description: 'Expand campaign reach across timelines and quote loops.',
        ratePer1000: '55.0000',
        minQty: 50,
        maxQty: 25000,
        avgTime: '35 mins',
        refillAvailable: false,
        cancelAvailable: true,
      },
    ],
  },
  {
    name: 'Telegram Channels & Views',
    platform: 'Telegram',
    sortOrder: 7,
    services: [
      {
        name: 'Telegram Channel Members — Low Drop [30 Days Refill]',
        description: 'Supports public channels and supergroups. Reliable retention for community hubs.',
        ratePer1000: '78.0000',
        minQty: 100,
        maxQty: 200000,
        avgTime: '40 mins',
        refillAvailable: true,
        cancelAvailable: true,
      },
      {
        name: 'Telegram Post Views — Last 5 Posts Auto',
        description: 'Instant eye-count delivery for announcements and promotional broadcasts.',
        ratePer1000: '9.5000',
        minQty: 100,
        maxQty: 500000,
        avgTime: '5 mins',
        refillAvailable: false,
        cancelAvailable: true,
      },
    ],
  },
  {
    name: 'Shopee & Spotify',
    platform: 'Shopee',
    sortOrder: 8,
    services: [
      {
        name: 'Shopee PH Store Followers — Growth Pack',
        description: 'Build immediate buyer trust for new Shopee Philippines merchant storefronts.',
        ratePer1000: '155.0000',
        minQty: 100,
        maxQty: 50000,
        avgTime: '3 hours',
        refillAvailable: true,
        cancelAvailable: false,
      },
      {
        name: 'Spotify Track Plays — Royalty Safe Mix',
        description: 'Gradual listener playback pacing suitable for independent music artists and labels.',
        ratePer1000: '48.0000',
        minQty: 500,
        maxQty: 500000,
        avgTime: '4 hours',
        refillAvailable: true,
        cancelAvailable: true,
      },
    ],
  },
];

const SEED_ANNOUNCEMENTS = [
  {
    title: 'GCash & Maya Manual Reference Verification Live',
    body: 'Submit your GCash or Maya reference number directly inside Add Funds. Verified deposits credit your PHP wallet automatically once approved by billing.',
    category: 'Payments',
  },
  {
    title: 'PH & SEA Targeted Instagram Followers Upgraded',
    body: 'Improved completion speeds and 60-day refill coverage are now active on Service ID #2 for local creators and e-commerce brands.',
    category: 'Service Update',
  },
  {
    title: 'Reseller API v2 & Android APK Sync Ready',
    body: 'Connect external panels, custom scripts, or the Capacitor Android app to the same /api/v2 endpoint using your hashed API key.',
    category: 'API Update',
  },
];

const SEED_PAYMENT_METHODS = [
  {
    name: 'GCash',
    accountName: 'PROBOOSTPH Billing',
    accountDetails: '09XX-XXX-XXXX',
    instructions: 'Send exact PHP amount via GCash Express Send and paste the 13-digit Reference No.',
    minAmount: '20.00',
    maxAmount: '100000.00',
    sortOrder: 1,
  },
  {
    name: 'Maya',
    accountName: 'PROBOOSTPH Billing',
    accountDetails: '09XX-XXX-XXXX',
    instructions: 'Transfer via Maya Wallet or QRPH and enter your receipt Reference No.',
    minAmount: '20.00',
    maxAmount: '100000.00',
    sortOrder: 2,
  },
  {
    name: 'BPI Bank Transfer',
    accountName: 'PROBOOSTPH Operations',
    accountDetails: 'InstaPay / BPI Savings (update in Admin)',
    instructions: 'Send via InstaPay or BPI online banking and attach the confirmation code.',
    minAmount: '100.00',
    maxAmount: '250000.00',
    sortOrder: 3,
  },
  {
    name: 'BDO Bank Transfer',
    accountName: 'PROBOOSTPH Operations',
    accountDetails: 'InstaPay / BDO Unibank (update in Admin)',
    instructions: 'Send via BDO Online / InstaPay and enter your reference number.',
    minAmount: '100.00',
    maxAmount: '250000.00',
    sortOrder: 4,
  },
  {
    name: 'PayPal',
    accountName: 'PROBOOSTPH',
    accountDetails: 'payments@proboostph.shop',
    instructions: 'Send PHP equivalent and provide the PayPal Transaction ID.',
    minAmount: '100.00',
    maxAmount: '150000.00',
    sortOrder: 5,
  },
  {
    name: 'USDT (TRC20)',
    accountName: 'PROBOOSTPH Treasury',
    accountDetails: 'Set TRC20 wallet address in Admin Settings',
    instructions: 'TRC20 network only. Paste the blockchain TX hash as your reference number.',
    minAmount: '200.00',
    maxAmount: '250000.00',
    sortOrder: 6,
  },
];

let seededInProcess = false;

export async function ensureCatalogSeeded(): Promise<void> {
  if (seededInProcess) return;
  try {
    const existing = await db.select({ id: serviceCategories.id }).from(serviceCategories).limit(1);
    if (existing.length === 0) {
      for (const cat of SEED_CATEGORIES) {
        const [insertedCat] = await db
          .insert(serviceCategories)
          .values({
            name: cat.name,
            platform: cat.platform,
            sortOrder: cat.sortOrder,
            isActive: true,
          })
          .onConflictDoNothing()
          .returning();

        let categoryId = insertedCat?.id;
        if (!categoryId) {
          const [found] = await db
            .select({ id: serviceCategories.id })
            .from(serviceCategories)
            .where(eq(serviceCategories.name, cat.name))
            .limit(1);
          categoryId = found?.id;
        }
        if (!categoryId) continue;

        for (const svc of cat.services) {
          await db.insert(services).values({
            categoryId,
            name: svc.name,
            platform: cat.platform,
            description: svc.description,
            ratePer1000: svc.ratePer1000,
            minQty: svc.minQty,
            maxQty: svc.maxQty,
            avgTime: svc.avgTime,
            refillAvailable: svc.refillAvailable,
            cancelAvailable: svc.cancelAvailable,
            serviceType: svc.serviceType ?? 'Default',
            providerName: 'Direct',
            isActive: true,
          });
        }
      }
    }

    const existingAnnouncements = await db.select({ id: announcements.id }).from(announcements).limit(1);
    if (existingAnnouncements.length === 0) {
      for (const ann of SEED_ANNOUNCEMENTS) {
        await db.insert(announcements).values({
          title: ann.title,
          body: ann.body,
          category: ann.category,
          isPublished: true,
        });
      }
    }

    const existingPayments = await db.select({ id: paymentMethods.id }).from(paymentMethods).limit(1);
    if (existingPayments.length === 0) {
      for (const pm of SEED_PAYMENT_METHODS) {
        await db.insert(paymentMethods).values({
          name: pm.name,
          accountName: pm.accountName,
          accountDetails: pm.accountDetails,
          instructions: pm.instructions,
          minAmount: pm.minAmount,
          maxAmount: pm.maxAmount,
          sortOrder: pm.sortOrder,
          isActive: true,
        }).onConflictDoNothing();
      }
    }

    const existingSettings = await db
      .select({ id: siteSettings.id })
      .from(siteSettings)
      .where(eq(siteSettings.id, 1))
      .limit(1);
    if (existingSettings.length === 0) {
      await db
        .insert(siteSettings)
        .values({
          id: 1,
          siteName: 'PROBOOSTPH',
          siteTagline: 'Social Media Marketing Panel',
          supportEmail: 'support@proboostph.shop',
          allowRegistration: true,
        })
        .onConflictDoNothing();
    }

    seededInProcess = true;
  } catch (error) {
    console.error('Catalog seed failed:', error);
  }
}
