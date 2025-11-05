import { Query } from 'node-appwrite';
import 'dotenv/config';
import databases from './src/db/appwrite';

const DATABASE_ID = process.env.DATABASE_ID!;
const COLLECTION_ID = process.env.COLLECTION_ID!;

(async () => {
  try {
    console.log('\n Fetching suitable jobs...\n');
    
    const suitableJobs = await databases.listDocuments(
      DATABASE_ID,
      COLLECTION_ID,
      [Query.equal('isSuitable', true)]
    );
    
    console.log(`✓ Found ${suitableJobs.total} suitable jobs\n`);
    
    if (suitableJobs.total > 0) {
      console.log('=== Job Listings ===\n');
      
      suitableJobs.documents.forEach((job, index) => {
        console.log(`[${index + 1}] ${job.title}`);
        console.log(`    Company: ${job.company}`);
        console.log(`    Location: ${job.location}`);
        console.log(`    Type: ${job.employmentType || 'Not specified'}`);
        console.log(`    Link: ${job.link}`);
        console.log('');
      });
    } else {
      console.log('No suitable jobs found. Run analyze.ts first!\n');
    }
    
    const allJobs = await databases.listDocuments(
      DATABASE_ID,
      COLLECTION_ID,
      [Query.limit(1)]
    );
    
    console.log('=== Summary ===');
    console.log(`Total jobs in database: ${allJobs.total}`);
    console.log(`Suitable jobs: ${suitableJobs.total}`);
    console.log(`Match rate: ${allJobs.total > 0 ? ((suitableJobs.total / allJobs.total) * 100).toFixed(1) : 0}%`);
    
  } catch (error: any) {
    console.error('Error:', error.message);
  }
})();