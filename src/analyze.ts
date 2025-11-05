import { Ollama } from "ollama";
import { Query } from 'node-appwrite';
import 'dotenv/config';
import profileApplicant from "./data/profile";
import databases from "./db/appwrite";

const ollama = new Ollama({ host: process.env.OLLAMA_BASE_URL });
const DATABASE_ID = process.env.DATABASE_ID!;
const COLLECTION_ID = process.env.COLLECTION_ID!;

async function fetchJobList() {
    const jobsListing = await databases.listDocuments(
        DATABASE_ID,
        COLLECTION_ID,
        [Query.isNotNull('description')]
    );
    return jobsListing.documents;
}

function formatListingJob(job: any) {
    return `
Job Title: ${job.title}
Company: ${job.company}
Job Type: ${job.employmentType}
Location: ${job.location}
Description: ${job.description}
  `.trim();
}

async function sendToLLM(formattedJobListing: string, applicantProfileSummary: string) {
    const prompt = `
You are an AI job match evaluator. Your role is to assess whether an applicant is suitable for a specific job based on the information provided.

You will receive two inputs:
1. An applicant's profile summary
2. A job listing detail

Your task is to analyze these inputs and determine if the applicant is a good match for the job. Consider factors such as skills, experience, qualifications, and any other relevant information provided in both the applicant's profile and the job listing.

After your analysis, you must respond with ONLY one of the following:
- "true" if you determine the applicant is suitable for the job
- "false" if you determine the applicant is not suitable for the job

Do not provide any explanation or additional information. Your response should consist of only the word "true" or "false".

--- Start Applicant's Profile Summary ---
${applicantProfileSummary}
--- End Applicant's Profile Summary ---

--- Start Job Listing Detail ---
${formattedJobListing}
--- End Job Listing Detail ---
  `;

    const response = await ollama.chat({
        model: process.env.OLLAMA_MODEL_NAME || 'llama3',
        messages: [
            { role: 'user', content: prompt },
        ],
    });

    return response.message.content;
}

async function updateJobListing(jobListingId: string, isSuitable: boolean) {
    try {
        await databases.updateDocument(
            DATABASE_ID,
            COLLECTION_ID,
            jobListingId,
            { isSuitable }
        );
        console.log(`  ✓ Updated job ${jobListingId}: ${isSuitable}`);
    } catch (error: any) {
        console.error(`  ✗ Update failed for ${jobListingId}:`, error.message);
    }
}

function delay(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function processJobListings() {
    const jobListings = await fetchJobList();
    console.log(`\nTotal jobs to analyze: ${jobListings.length}\n`);

    const chunkSize = 10;
    let processed = 0;
    let suitable = 0;
    let notSuitable = 0;

    for (let i = 0; i < jobListings.length; i += chunkSize) {
        const chunk = jobListings.slice(i, i + chunkSize);
        console.log(`Processing batch ${Math.floor(i / chunkSize) + 1}/${Math.ceil(jobListings.length / chunkSize)}...`);

        await Promise.all(chunk.map(async (jobListing) => {
            try {
                const formattedJobListing = formatListingJob(jobListing);
                console.log(`\n[${processed + 1}/${jobListings.length}] Analyzing: ${jobListing.title} at ${jobListing.company}`);

                const suitabilityAnalysis = await sendToLLM(formattedJobListing, profileApplicant);
                const isSuitable = suitabilityAnalysis.toLowerCase().trim() === 'true';

                console.log(`  Result: ${isSuitable ? '✓ Suitable' : '✗ Not suitable'}`);

                await updateJobListing(jobListing.$id, isSuitable);

                processed++;
                if (isSuitable) suitable++;
                else notSuitable++;

            } catch (error: any) {
                console.error(`  Error processing job: ${error.message}`);
                processed++;
            }
        }));

        if (i + chunkSize < jobListings.length) {
            await delay(2000);
        }
    }

    console.log(`\n=== Analysis Complete ===`);
    console.log(`Total processed: ${processed}`);
    console.log(`✓ Suitable: ${suitable}`);
    console.log(`✗ Not suitable: ${notSuitable}`);
}

processJobListings().catch(console.error);