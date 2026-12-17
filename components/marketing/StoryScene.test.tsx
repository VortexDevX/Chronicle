import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoryScene } from "./StoryScene";

describe("StoryScene editorial manga spread", () => {
  it("renders tilted editorial manga panels and Chronicle folio stamp without theme names, external artwork, or fabricated counts", () => {
    const markup = renderToStaticMarkup(<StoryScene />);

    expect(markup).toContain("Anime · Donghua");
    expect(markup).toContain("Manhwa · Novels");
    expect(markup).toContain("Chronicle · Vol. I");
    expect(markup).toContain("theme-art-light");
    expect(markup).toContain("theme-art-dark");
    expect(markup).toContain("Original Chronicle editorial plates");
    expect(markup).not.toContain("Paper &amp; Lilac");
    expect(markup).not.toContain("Dusk &amp; Lilac");
    expect(markup).not.toContain("/artwork/");
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain("<a ");
  });
});
