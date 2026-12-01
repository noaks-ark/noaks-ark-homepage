import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Item, Menu, MenuScope, Peek, PeekPaneContext, Screen, Typed, linkLabel, type PeekImage } from "../terminal";

export const Route = createFileRoute("/about")({ component: About });

/** Long paragraphs type faster than headings and menu rows. */
const SPEED = 14;

/** Hover pictures, compressed from the untracked /images folder. */
const IMG = {
  hyperIsland: { src: "/images/about/hyper_island.jpg", width: 1200, height: 780 },
  dept: { src: "/images/about/dept.jpg", width: 734, height: 925 },
  lofoten1: { src: "/images/about/lofoten_1.jpg", width: 1157, height: 1200 },
  lofoten2: { src: "/images/about/lofoten_2.jpg", width: 1200, height: 896 },
  asia: { src: "/images/about/asia.jpg", width: 900, height: 1200 },
  japan: { src: "/images/about/japan.jpg", width: 1200, height: 871 },
} satisfies Record<string, PeekImage>;

/** Nerd Font image glyph, the same one that ends each hover word. */
const ICON = "\uf03e";

function fileName(src: string) {
  return src.slice(src.lastIndexOf("/") + 1);
}

function About() {
  const [shown, setShown] = useState<{ image: PeekImage; href?: string }>();
  const show = useCallback((image: PeekImage, href?: string) => setShown({ image, href }), []);

  // Fetch the pictures up front so the first hover shows one at once.
  useEffect(() => {
    for (const { src } of Object.values(IMG)) new Image().src = src;
  }, []);

  return (
    <PeekPaneContext.Provider value={show}>
      <Screen className="about">
        {/* One selection for the hover words and the Back row. It starts on Back. */}
        <MenuScope defaultValue="back">
          <div className="about-text">
            <Typed as="h1">About</Typed>
            <Typed speed={SPEED}>
              My name is Noah, a creative developer out of Stockholm currently working at{" "}
              <a href="https://www.pigello.se/">Pigello</a>.
            </Typed>
            <Typed speed={SPEED}>
              I've had a long history of programming ever since high-school in 2012. I graduated from{" "}
              <Peek img={IMG.hyperIsland}>Hyper Island in 2023</Peek> & subsequently went on to work at{" "}
              <Peek img={IMG.dept} href="https://www.deptagency.com/">
                DEPT Amsterdam
              </Peek>{" "}
              for two years, and have been at Pigello since 2025.
            </Typed>

            <Typed as="h2">Trivia</Typed>
            <Typed className="item" speed={SPEED}>
              - I'm an avid traveller since childhood & during my adult life I've spent{" "}
              <Peek img={IMG.lofoten1}>two summers</Peek> <Peek img={IMG.lofoten2}>working in Lofoten</Peek>,
              backpacked through <Peek img={IMG.asia}>Southeast Asia</Peek> and{" "}
              <Peek img={IMG.japan}>Japan</Peek>.
            </Typed>
            <Typed className="item" speed={SPEED}>
              - I started playing drums when I was 8 years old & have played in{" "}
              <a href="https://www.youtube.com/watch?v=DGb9t2NK4FU">2 bands since</a>, now I mostly play my
              Cajun & the piano.
            </Typed>
            <Typed className="item" speed={SPEED}>
              - Other interests consist of Muay Thai, video games, nature, sci-fi books & drawing.
            </Typed>

            <Menu>
              <Item value="back" to="/">
                Back
              </Item>
            </Menu>
          </div>

          {/* Shows the picture of the hovered word. Hidden on narrow screens (theme.css). */}
          <aside className="preview peek-pane">
            {shown ? (
              <>
                <div className="preview-media">
                  <img
                    key={shown.image.src}
                    src={shown.image.src}
                    width={shown.image.width}
                    height={shown.image.height}
                    alt=""
                  />
                </div>
                {/* On touch a tap on a link word only shows its picture, so the caption is the link. */}
                <p className="preview-caption">
                  <span className={shown.href ? "keys-only" : undefined}>{fileName(shown.image.src)}</span>
                  {shown.href && (
                    <a className="touch-only" href={shown.href} target="_blank" rel="noopener">
                      {linkLabel(shown.href)}
                    </a>
                  )}
                </p>
              </>
            ) : (
              <p className="preview-caption">{ICON} ↑/↓ or hover a marked word</p>
            )}
          </aside>
        </MenuScope>
      </Screen>
    </PeekPaneContext.Provider>
  );
}
