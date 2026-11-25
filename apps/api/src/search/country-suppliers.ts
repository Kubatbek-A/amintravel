import { type CountrySuppliers, parseCountrySuppliers } from '@amin/contracts';
import { normalizeName } from './search-plan.js';

/*
 * The main supplier of a country of the AI's search (stage 10, part 31 — the agency, 2026-11-25:
 * «Тайланд компас», «Кристал только по Вьетнаму больше»; `search.countrySuppliers`). Pure functions.
 */

/**
 * The main supplier of `country` (the name of the request) by the setting: the supplier of its line
 * of the exceptions (the country compared by normalizeName), else `main`; undefined — none named:
 * every supplier is asked, as before.
 */
export function mainSupplierOf(rule: CountrySuppliers, country: string): string | undefined {
  const wanted = normalizeName(country);
  const own = parseCountrySuppliers(rule.countries).rules.find(
    (one) => normalizeName(one.country) === wanted,
  );
  const name = (own?.supplier ?? rule.main).trim();
  return name === '' ? undefined : name;
}

/** A name of a supplier compared: normalizeName without spaces, dots, dashes and underscores. */
const supplierKey = (text: string): string => normalizeName(text).replace(/[\s._-]+/gu, '');

/** Whether `named` names the supplier: by its name or its code («Crystal Bay», «crystalbay»). */
export function isSupplierNamed(supplier: { code: string; name: string }, named: string): boolean {
  const key = supplierKey(named);
  return key !== '' && (supplierKey(supplier.code) === key || supplierKey(supplier.name) === key);
}
