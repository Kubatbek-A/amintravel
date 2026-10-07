import * as z from 'zod';
import type {
  SupplierCallOptions,
  SupplierCapability,
  SupplierDeparture,
  TravelSupplier,
} from '../travel-supplier.js';
import { samoInteger, samoList, samoOptional } from './samo-codecs.js';
import type { SamoTransport } from './samo-transport.js';

/**
 * `SearchTour_TOWNFROMS`: only the fields we use are required. The documentation shows two field
 * sets (`nameAlt`, `stateKey`, `selected` on the API page; `stateFromKey`, `stateFromName` on the
 * method page); both have `id` and `name`, and any other field is let through unread. By the
 * reference (section 2: towns, hotels, currencies; the JSON example of this method) `name` is
 * Latin and `nameAlt` Russian (`Moscow` / `Москва`); the method page has only `name`, in Russian.
 * So the Russian `nameAlt` is shown when it is there, `name` otherwise; part 7 confirms it on the
 * live answers.
 */
const TownFromsSchema = samoList(
  z.object({
    id: samoInteger,
    name: z.string().trim().min(1),
    nameAlt: samoOptional(z.string().trim()),
  }),
);

/**
 * The adapter for SAMO Online API, the same for every supplier on it (Kompas, Crystal Bay); a
 * supplier differs only in its transport (address, token, limits).
 */
export class SamoAdapter implements TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability> = new Set(['reference']);

  constructor(private readonly transport: SamoTransport) {}

  async listDepartures(options: SupplierCallOptions = {}): Promise<SupplierDeparture[]> {
    const towns = await this.transport.call('SearchTour_TOWNFROMS', TownFromsSchema, {}, options);
    return towns.map((town) =>
      town.nameAlt
        ? { externalId: String(town.id), name: town.nameAlt, latinName: town.name }
        : { externalId: String(town.id), name: town.name },
    );
  }
}
