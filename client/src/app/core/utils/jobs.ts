import { JobApplication, JobStatus } from '../models/life';
import { validDate } from './dates';

export const JOB_STATUSES: JobStatus[] = [
  'Wishlist',
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
];

export function normalizeJob(job: JobApplication, today: string): JobApplication {
  return {
    ...job,
    company: typeof job.company === 'string' ? job.company.trim() : job.company,
    position: typeof job.position === 'string' ? job.position.trim() : job.position,
    date: job.date === '' || job.date == null ? today : job.date,
    link: job.link == null ? '' : typeof job.link === 'string' ? job.link.trim() : job.link,
    status: job.status ?? 'Applied',
    notes: job.notes ?? '',
    salary: job.salary ?? '',
    location: job.location ?? '',
    interview: job.interview ?? '',
  };
}

export function validateJob(job: JobApplication, today: string) {
  const name = (value: unknown) =>
    typeof value === 'string' && value.trim().length > 0 && value.length <= 120;
  if (!name(job.company)) throw new Error('Enter a company name of up to 120 characters.');
  if (!name(job.position)) throw new Error('Enter a job title of up to 120 characters.');
  if (!validDate(job.date) || job.date > today)
    throw new Error('Application date must be today or earlier.');
  if (typeof job.link !== 'string' || job.link.length > 2000)
    throw new Error('Job URL must be at most 2,000 characters.');
  if (job.link) {
    try {
      const link = new URL(job.link);
      if (!/^https?:\/\/[^\s]+$/i.test(job.link) || !link.hostname) throw new Error();
    } catch {
      throw new Error('Enter a complete job URL starting with https:// or http://.');
    }
  }
  if (!JOB_STATUSES.includes(job.status)) throw new Error('Choose a valid application status.');
  if (typeof job.notes !== 'string' || job.notes.length > 5000)
    throw new Error('Application notes must be at most 5,000 characters.');
  if (job.arrangement !== undefined && !['remote', 'hybrid', 'on-site'].includes(job.arrangement))
    throw new Error('Choose a valid work arrangement.');
  for (const [caption, value, limit] of [
    ['Employment type', job.employment, 80],
    ['Application platform', job.platform, 80],
    ['Job description', job.description, 5000],
    ['Contact', job.contact, 500],
  ] as const)
    if (value !== undefined && (typeof value !== 'string' || value.length > limit))
      throw new Error(caption + ' must be at most ' + limit + ' characters.');
  if (
    job.tags !== undefined &&
    (!Array.isArray(job.tags) ||
      job.tags.length > 20 ||
      !job.tags.every((tag) => typeof tag === 'string' && tag.trim() && tag.length <= 40))
  )
    throw new Error('Use up to 20 tags of 40 characters each.');
  if (job.interviewDate && !validDate(job.interviewDate))
    throw new Error('Choose a valid interview date.');
}
