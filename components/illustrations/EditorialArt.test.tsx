import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EditorialArt, type EditorialMotif } from "./EditorialArt";

describe("EditorialArt spot illustrations", () => {
  it.each<EditorialMotif>(["desk", "folio", "shelf", "bundle", "passage"])(
    "renders decorative inline SVG for %s motif without /artwork/ assets or external links",
    (motif) => {
      const markup = renderToStaticMarkup(
        <EditorialArt motif={motif} tone={motif === "desk" ? "dark" : undefined} />,
      );

      expect(markup).toContain(`data-motif="${motif}"`);
      expect(markup).toContain("editorial-art-window");
      expect(markup).toContain('aria-hidden="true"');
      expect(markup).toContain("<svg");
      expect(markup).not.toContain("/artwork/");
      expect(markup).not.toContain("<a ");
    },
  );
});
