# Geo catalog attribution

Country, state and city data in `geo_countries`, `geo_states` and `geo_cities` is derived from the `countries` dataset by `countries/countries` and is licensed under ODbL-1.0.

Source: https://github.com/countries/countries
Package: `@countrystatecity/countries@3.0.1`
Dataset export: `v5.2.0-export.1`

The generated SQL in `prisma/migrations/20261130001300_add_geo_address_catalog/migration.sql` can be regenerated with `node scripts/generate-geo-catalog.mjs <output.sql>`.
