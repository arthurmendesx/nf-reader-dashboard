import type { Invoice } from "../entities/Invoices/index.js";
import type { PanelistProfile } from "../entities/Panelists/index.js";
import { inject } from "../injectors/index.js";
import { STATE_ABBREVIATION_MAP } from "../steps/routing.js";

import { assignMockOwners } from "./assignMockOwner.js";
import {
  FIRST_MOCK_ID,
  LEGACY_MOCK_IDS,
  RECEIPTS_PER_PANELIST,
  toMockProfile,
} from "./mockProfiles.js";

const toStoreUf = (accessKey: string) =>
  STATE_ABBREVIATION_MAP[accessKey.slice(0, 2)] ?? null;

const countBy = <T, K>(items: T[], key: (item: T) => K | null) => {
  const counts = new Map<K, number>();

  for (const item of items) {
    const value = key(item);

    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return counts;
};

// Profiles each UF should have for its receipts. Existing ones are kept; only the gap is added.
const toMissingProfiles = ({
  invoices,
  profiles,
  cityOf,
  updatedAt,
}: {
  invoices: Invoice[];
  profiles: PanelistProfile[];
  cityOf: (accessKey: string) => string | null;
  updatedAt: string;
}) => {
  const receiptsByUf = countBy(invoices, ({ accessKey }) =>
    toStoreUf(accessKey),
  );
  const profilesByUf = countBy(profiles, ({ residenceUf }) => residenceUf);
  let nextId =
    Math.max(
      FIRST_MOCK_ID - 1,
      ...profiles.map(({ panelistId }) => panelistId),
    ) + 1;

  return [...receiptsByUf]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([uf, receipts]) => {
      const wanted = Math.max(1, Math.round(receipts / RECEIPTS_PER_PANELIST));
      const missing = wanted - (profilesByUf.get(uf) ?? 0);
      const cities = [
        ...countBy(
          invoices.filter(({ accessKey }) => toStoreUf(accessKey) === uf),
          ({ accessKey }) => cityOf(accessKey),
        ),
      ];

      return Array.from({ length: Math.max(0, missing) }, () =>
        toMockProfile({
          panelistId: nextId++,
          residenceUf: uf,
          cities,
          updatedAt,
        }),
      );
    });
};

// The demo panel: adds the mock profiles the receipt volume needs, then gives every receipt
// still owned by a legacy ID a mock owner (90% same UF, 10% a trip). Owners outside the
// legacy IDs are never touched, so a real panelist's receipts stay theirs. Safe to rerun.
export const mockPanel = async ({ dryRun }: { dryRun: boolean }) => {
  const {
    InvoicesRepository,
    PanelistsRepository,
    PanelistProfilesRepository,
    SubmissionsRepository,
    CompaniesRepository,
  } = inject.provide(
    "InvoicesRepository",
    "PanelistsRepository",
    "PanelistProfilesRepository",
    "SubmissionsRepository",
    "CompaniesRepository",
  );

  const [invoices, profiles, companies] = await Promise.all([
    InvoicesRepository.listInvoices(),
    PanelistProfilesRepository.listProfiles(),
    CompaniesRepository.listCompanies(),
  ]);

  const cityByCnpj = new Map(companies.map(({ cnpj, city }) => [cnpj, city]));
  const updatedAt = new Date().toISOString();

  const newProfiles = toMissingProfiles({
    invoices,
    profiles,
    cityOf: (accessKey) => cityByCnpj.get(accessKey.slice(6, 20)) ?? null,
    updatedAt,
  });

  const allProfiles = [...profiles, ...newProfiles];
  const mockIds = new Set(allProfiles.map(({ panelistId }) => panelistId));
  const unassigned = invoices.filter(({ panelistId }) =>
    LEGACY_MOCK_IDS.includes(panelistId),
  );

  const owners = assignMockOwners({
    receipts: unassigned.map(({ accessKey }) => ({
      accessKey,
      storeUf: toStoreUf(accessKey),
    })),
    profiles: allProfiles,
    loads: countBy(
      invoices.filter(({ panelistId }) => mockIds.has(panelistId)),
      ({ panelistId }) => panelistId,
    ),
  });

  const summary = {
    invoices: invoices.length,
    profiles: profiles.length,
    newProfiles: newProfiles.length,
    reassigned: owners.size,
    trips: [...owners].filter(
      ([accessKey, owner]) =>
        allProfiles.find(({ panelistId }) => panelistId === owner)
          ?.residenceUf !== toStoreUf(accessKey),
    ).length,
  };

  if (dryRun) return summary;

  for (const profile of newProfiles)
    await PanelistProfilesRepository.saveProfile(profile);

  const submissions = await SubmissionsRepository.listSubmissions();

  for (const invoice of unassigned) {
    const panelistId = owners.get(invoice.accessKey);

    if (!panelistId) continue;

    const items = await PanelistsRepository.listInvoiceItems(invoice);

    // New items first and old ones last: a crash in between can leave copies under the new
    // owner (check the item counts), never an invoice whose owner has no items.
    for (const item of items)
      await PanelistsRepository.saveItem({ ...item, panelistId });

    await InvoicesRepository.setOwner({ ...invoice, panelistId });

    for (const { code } of items)
      await PanelistsRepository.deleteItem({
        panelistId: invoice.panelistId,
        accessKey: invoice.accessKey,
        code,
      });

    for (const { id } of submissions.filter(
      ({ accessKey }) => accessKey === invoice.accessKey,
    ))
      await SubmissionsRepository.updateSubmission(id, { panelistId });
  }

  return summary;
};
