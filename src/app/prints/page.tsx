import { PrintsClient } from "@/app/prints/prints-client";
import { loadPrintifyDesignTemplates } from "@/lib/design-templates-load";

export const dynamic = "force-dynamic";

export default async function PrintsPage() {
  const designTemplates = await loadPrintifyDesignTemplates();
  return <PrintsClient designTemplates={designTemplates} />;
}
