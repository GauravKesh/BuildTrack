import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FormattedMessage } from "@/components/assistant/FormattedMessage";

describe("FormattedMessage markdown rendering", () => {
  it("renders bold, inline code, headings, and lists without raw markdown symbols", () => {
    const sample = [
      "### Site Safety Summary",
      "Check **Zone A** sensor `GAS-001`.",
      "- Alert: **55 ppm** detected",
      "- Action: Check PPE compliance",
    ].join("\n");

    const html = renderToStaticMarkup(<FormattedMessage content={sample} />);

    expect(html).toContain("Site Safety Summary");
    expect(html).toContain("<strong");
    expect(html).toContain("Zone A</strong>");
    expect(html).toContain("<code");
    expect(html).toContain("GAS-001</code>");
    expect(html).toContain("55 ppm</strong>");
    expect(html).toContain("<ul");
    expect(html).toContain("<li>");
    expect(html).not.toContain("**");
    expect(html).not.toContain("###");
  });

  it("renders fenced code blocks cleanly", () => {
    const sample = "Run:\n```bash\n./start.sh --no-frontend\n```";
    const html = renderToStaticMarkup(<FormattedMessage content={sample} />);
    expect(html).toContain("<pre");
    expect(html).toContain("<code>./start.sh --no-frontend</code>");
  });
});
