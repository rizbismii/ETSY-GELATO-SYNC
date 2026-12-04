import { PrintsClient } from "@/app/prints/prints-client";
import { getCredentials } from "@/lib/credentials";
import { resetOlderDeskDesigns } from "@/lib/print-row";

export const dynamic = "force-dynamic";

export default async function PrintsPage() {
  await resetOlderDeskDesigns();
  const creds = await getCredentials();
  return <PrintsClient pollinationsKeySet={Boolean(creds.pollinationsApiKey)} />;
}
