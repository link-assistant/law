/** Profile rules are data; JavaScript supplies only reusable parsing operations. */
import { readLawData } from '../data.js';
import { fromLino } from '../lino.js';
import { parsers } from './profile-parsers.js';

export function compileProfile(record) {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => {
      if (key === 'rules') {
        return [key, Object.values(value).map(compileProfile)];
      }
      if (value?.expression !== undefined) {
        return [key, new RegExp(value.expression, value.flags ?? '')];
      }
      if (key === 'parse' || key === 'prepare') {
        if (!parsers[value]) {
          throw new Error(`Unknown profile operation: ${value}`);
        }
        return [key, parsers[value]];
      }
      return [key, key === 'maxLength' ? Number(value) : value];
    })
  );
}

const data = fromLino(await readLawData('profiles.lino'));
export const profiles = Object.fromEntries(
  Object.entries(data.profiles).map(([name, value]) => [
    name,
    compileProfile(value),
  ])
);

export function getProfile(name) {
  const profile = profiles[name];
  if (!profile) {
    throw new Error(`Unknown structure profile: ${name}`);
  }
  return profile;
}
