import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { getCountries, getStatesOfCountry, getCitiesOfState } from '@countrystatecity/countries';

const CODES = ['VE', 'CO', 'AR', 'CL', 'PA', 'SV', 'ES'];

function deterministicUuid(key) {
  const hash = createHash('sha1').update(key).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function sql(value) {
  return value === null || value === undefined ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`;
}

function coordinate(value) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? String(parsed) : 'NULL';
}

async function main() {
  const countries = (await getCountries()).filter((country) => CODES.includes(country.iso2));
  const stateRows = [];
  const cityRows = [];
  const seenCityIds = new Set();

  for (const country of countries) {
    const states = await getStatesOfCountry(country.iso2);
    for (const state of states) {
      const stateCode = String(state.iso2 ?? state.id);
      const stateId = deterministicUuid(`geo-state:${country.iso2}:${stateCode}`);
      stateRows.push(
        `(${sql(stateId)}, ${sql(country.iso2)}, ${sql(stateCode)}, ${sql(state.name)}, ${sql(state.type)}, ${coordinate(state.latitude)}, ${coordinate(state.longitude)})`,
      );
      const cities = await getCitiesOfState(country.iso2, stateCode);
      for (const city of cities) {
        const cityId = deterministicUuid(`geo-city:${country.iso2}:${stateCode}:${city.name}`);
        if (seenCityIds.has(cityId)) continue;
        seenCityIds.add(cityId);
        cityRows.push(
          `(${sql(cityId)}, ${sql(country.iso2)}, ${sql(stateId)}, ${sql(city.name)}, ${coordinate(city.latitude)}, ${coordinate(city.longitude)})`,
        );
      }
    }
  }

  const countryRows = countries.map(
    (country) =>
      `(${sql(country.iso2)}, ${sql(country.name)}, ${sql(country.phonecode)}, ${sql(country.emoji)}, ${sql(country.currency)})`,
  );

  const output = [
    `INSERT INTO "geo_countries" ("iso2", "name", "phonecode", "emoji", "currency") VALUES`,
    `${countryRows.join(',\n')}`,
    `ON CONFLICT ("iso2") DO NOTHING;`,
    ``,
    `INSERT INTO "geo_states" ("id", "country_iso2", "code", "name", "type", "latitude", "longitude") VALUES`,
    `${stateRows.join(',\n')}`,
    `ON CONFLICT ("country_iso2", "code") DO NOTHING;`,
    ``,
    `INSERT INTO "geo_cities" ("id", "country_iso2", "state_id", "name", "latitude", "longitude") VALUES`,
    `${cityRows.join(',\n')}`,
    `ON CONFLICT ("id") DO NOTHING;`,
    ``,
  ].join('\n');

  writeFileSync(process.argv[2], output);
  console.log(
    `countries=${countryRows.length} states=${stateRows.length} cities=${cityRows.length}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
