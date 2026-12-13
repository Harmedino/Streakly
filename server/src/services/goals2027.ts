import { mapGoals2027 } from '../../../client/src/app/core/utils/goals2027';
import { prepare } from './workspace';
export function preview2027(...args: Parameters<typeof mapGoals2027>) {
  const result = mapGoals2027(...args);
  const validated = prepare(result.data, args[1]);
  if (Buffer.byteLength(JSON.stringify(validated)) > 8 * 1024 * 1024)
    throw Error('Workspace too large');
  return result;
}
