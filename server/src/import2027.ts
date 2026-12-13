// From server/: node --env-file-if-exists=.env --import tsx src/import2027.ts plan.json email [parents.json] [--include-friday] [--apply=PREVIEW_HASH]
import mongoose from 'mongoose';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { User } from './models/index';
import { load, commit } from './services/workspace';
import { preview2027 } from './services/goals2027';

async function run() {
  const args = process.argv.slice(2);
  const [file, email, map] = args.filter((a) => !a.startsWith('--'));
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
  const plan = read(file),
    parents = map ? z.record(z.string(), z.string()).parse(read(map)) : {};
  const owner = z.email().parse(email).toLowerCase();
  const uri = process.env.MONGODB_URI;
  if (!uri) throw Error('Set MONGODB_URI explicitly.');
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  const user = await User.findOne({ email: owner }).orFail();
  const doc = await load(user.id);
  const friday = args.includes('--include-friday');
  const { data, counts } = preview2027(plan, doc.data, parents, friday);
  const token = createHash('sha256')
    .update(JSON.stringify([doc.id, doc.revision, plan, parents, friday, counts]))
    .digest('hex');
  console.log('Dry run', owner, counts);
  if (!counts.created && !counts.updated && !counts.tasksAdded) return;
  if (!args.includes('--apply=' + token)) {
    console.log('No changes written. Review and rerun with --apply=' + token);
    return;
  }
  await commit(user.id, doc.revision, data, 'before-goals-2027');
  console.log('Committed', counts);
}
run()
  .catch((e) => {
    console.error(
      e instanceof mongoose.Error
        ? 'Database operation failed. Check account and connection.'
        : e.message,
    );
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
