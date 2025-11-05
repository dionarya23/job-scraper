import puppeteer from 'puppeteer';
import { ID, Query } from 'node-appwrite';
import databases  from './db/appwrite';

const DATABASE_ID = process.env.DATABASE_ID!;
const COLLECTION_ID = process.env.COLLECTION_ID!;

interface Job {
  title: string;
  company: string;
  location: string;
  link: string;
  details?: {
    description?: string;
    requirements?: string;
    seniority?: string;
    employmentType?: string;
    industry?: string;
    postedDate?: string;
  };
}

async function saveJobToAppwrite(job: Job) {
  try {
    const existing = await databases.listDocuments(
      DATABASE_ID,
      COLLECTION_ID,
      [Query.equal('link', job.link)]
    );
    
    if (existing.documents.length > 0) {
      console.log(`Job already exists, skipping...`);
      return existing.documents[0];
    }
    
    const document = await databases.createDocument(
      DATABASE_ID,
      COLLECTION_ID,
      ID.unique(),
      {
        title: job.title,
        company: job.company,
        location: job.location,
        link: job.link,
        description: job.details?.description || '',
        seniority: job.details?.seniority || '',
        employmentType: job.details?.employmentType || '',
        industry: job.details?.industry || '',
        postedDate: job.details?.postedDate || '',
        scrapedAt: new Date().toISOString(),
      }
    );
    
    console.log(`Saved to Appwrite`);
    return document;
  } catch (error: any) {
    console.error(`Failed: ${error.message}`);
    return null;
  }
}

async function scrapeLinkedInJobs(keyword: string, location: string) {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });
    
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );

    const searchUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(keyword)}&location=${encodeURIComponent(location)}`;

    console.log('Opening LinkedIn Jobs...');
    await page.goto(searchUrl, { waitUntil: 'networkidle2' });

    await page.waitForSelector('.job-search-card', { timeout: 10000 });
    await autoScroll(page);

    const jobs = await page.evaluate(() => {
      const jobList: any[] = [];

      document.querySelectorAll('.job-search-card').forEach(card => {
        const titleEl = card.querySelector('.base-search-card__title');
        const companyEl = card.querySelector('.base-search-card__subtitle');
        const locationEl = card.querySelector('.job-search-card__location');
        const linkEl = card.querySelector('a.base-card__full-link');

        if (titleEl && companyEl && linkEl) {
          jobList.push({
            title: titleEl.textContent?.trim(),
            company: companyEl.textContent?.trim(),
            location: locationEl?.textContent?.trim(),
            link: linkEl.getAttribute('href'),
          });
        }
      });

      return jobList;
    });

    console.log(`Found ${jobs.length} jobs. Now scraping details and saving...\n`);

    const savedJobs = [];
    let successCount = 0;
    let skipCount = 0;
    let errorCount = 0;
    
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      console.log(`[${i + 1}/${jobs.length}] Processing: ${job.title} at ${job.company}`);

      try {
        const details = await scrapeJobDetail(page, job.link);
        const jobWithDetails = {
          ...job,
          details
        };
        
        const result = await saveJobToAppwrite(jobWithDetails);
        
        if (result) {
          if (result.$id) {
            successCount++;
            savedJobs.push(jobWithDetails);
          } else {
            skipCount++;
          }
        } else {
          errorCount++;
        }
        
        await delay(1000 + Math.random() * 1000);
      } catch (error: any) {
        console.error(`   Error: ${error.message}`);
        errorCount++;
      }
    }

    console.log(`\n=== Summary ===`);
    console.log(`✓ Saved: ${successCount}`);
    console.log(`⚠ Skipped (duplicates): ${skipCount}`);
    console.log(`✗ Errors: ${errorCount}`);
    
    return savedJobs;

  } finally {
    await browser.close();
  }
}

async function scrapeJobDetail(page: any, jobUrl: string) {
  try {
    await page.goto(jobUrl, { 
      waitUntil: 'networkidle2',
      timeout: 15000 
    });

    await page.waitForSelector('.show-more-less-html__markup', { 
      timeout: 5000 
    }).catch(() => {
      console.log('   Description not found');
    });

    const details = await page.evaluate(() => {
      const result: any = {};

      const descEl = document.querySelector('.show-more-less-html__markup');
      if (descEl) {
        result.description = descEl.textContent?.trim();
      }

      const criteriaItems = document.querySelectorAll('.description__job-criteria-item');
      criteriaItems.forEach((item: any) => {
        const label = item.querySelector('.description__job-criteria-subheader')?.textContent?.trim().toLowerCase();
        const value = item.querySelector('.description__job-criteria-text')?.textContent?.trim();

        if (label && value) {
          if (label.includes('seniority')) {
            result.seniority = value;
          } else if (label.includes('employment type')) {
            result.employmentType = value;
          } else if (label.includes('industry')) {
            result.industry = value;
          }
        }
      });

      const postedEl = document.querySelector('.posted-time-ago__text');
      if (postedEl) {
        result.postedDate = postedEl.textContent?.trim();
      }

      return result;
    });

    return details;

  } catch (error) {
    console.error(`   Error scraping detail: ${error}`);
    return {};
  }
}

async function autoScroll(page: any) {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      let totalHeight = 0;
      const distance = 100;
      const timer = setInterval(() => {
        const scrollHeight = document.body.scrollHeight;
        window.scrollBy(0, distance);
        totalHeight += distance;

        if (totalHeight >= scrollHeight) {
          clearInterval(timer);
          resolve();
        }
      }, 100);
    });
  });
}

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

console.log('Starting job scraper...\n');
const jobs = await scrapeLinkedInJobs('software engineer', 'Jakarta');

console.log(`\n=== Completed! ===`);
console.log(`Total jobs saved: ${jobs.length}`);