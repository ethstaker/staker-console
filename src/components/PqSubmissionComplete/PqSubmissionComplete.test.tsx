import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PqSubmissionComplete } from "./PqSubmissionComplete";

const render = (
  props: Partial<Parameters<typeof PqSubmissionComplete>[0]> = {},
) =>
  renderToStaticMarkup(
    <PqSubmissionComplete
      hasConsolidations
      hasRegistrations
      onLeave={() => {}}
      onSubmitAnother={() => {}}
      role="validator"
      {...props}
    />,
  );

describe("PqSubmissionComplete", () => {
  it("explains what happens next", () => {
    const html = render();
    expect(html).toContain("what happens next");
    expect(html).toContain("Consolidated validators are exited");
  });

  it("shows how to check each role on a beacon node", () => {
    expect(render()).toContain("validator_pq_registrations");
    expect(render({ role: "builder", hasConsolidations: false })).toContain(
      "builder_pq_registrations",
    );
  });

  it("leaves out steps that do not apply", () => {
    expect(render({ hasConsolidations: false })).not.toContain("Consolidated");
    expect(render({ hasRegistrations: false })).not.toContain("new keys");
  });
});
