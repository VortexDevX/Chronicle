import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoryScene } from "./StoryScene";

describe("StoryScene editorial manga spread", () => {
  it("renders original Paper & Dusk edition plates without external artwork or fabricated counts", () => {
    const markup = renderToStaticMarkup(<StoryScene />);

    expect(markup).toContain("Anime · Donghua");
    expect(markup).toContain("Manhwa · Novels");
    expect(markup).toContain("Paper &amp; Lilac");
    expect(markup).toContain("Dusk &amp; Lilac");
    expect(markup).toContain("Original Chronicle editorial plates");
    expect(markup).not.toContain("/artwork/");
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain("<a ");
  });
});
