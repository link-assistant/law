import { readLawData } from './data.js';
import { fromLino } from './lino.js';

export const vocabulary = fromLino(await readLawData('vocabulary.lino'), {
  listKeys: ['jurisdictions', 'formats', 'convertible', 'listKeys', 'kinds'],
});
export const ONTOLOGY = vocabulary.ontology;
