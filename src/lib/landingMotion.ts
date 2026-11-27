/* The landing page's motion: one load-in sequence, a slider that shows itself off once, and a few scenes that
   play as you scroll to them. GSAP and Lenis load only here, so the signed-in app doesn't carry them. */

export interface LandingMotion { stop: () => void }

export async function startLandingMotion(root: HTMLElement, hooks: { cancelled: () => boolean; deal: () => void; setPay: (cents: number) => void; restPay: number }): Promise<LandingMotion> {
  const [{ gsap }, { ScrollTrigger }, { SplitText }, { default: Lenis }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger"), import("gsap/SplitText"), import("lenis")]);
  gsap.registerPlugin(ScrollTrigger, SplitText);
  await document.fonts.ready;
  if (hooks.cancelled()) return { stop() {} };
  // The page has been waiting hidden. Un-hide it in the same breath as the tweens take over, so each tween
  // records "visible" as where it's heading and nothing flashes in between.
  root.classList.remove("pre");

  // smooth scrolling, driven by GSAP's clock so scroll scenes and scrolling stay in step
  const lenis = new Lenis({ lerp: 0.11 });
  lenis.on("scroll", ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  let hint: gsap.core.Tween | null = null;
  const slider = root.querySelector<HTMLInputElement>("#try-pay");
  const stopHint = () => { hint?.kill(); hint = null; };
  const events = ["pointerdown", "keydown", "touchstart"] as const;
  events.forEach((e) => slider?.addEventListener(e, stopHint, { passive: true }));

  const ctx = gsap.context(() => {
    const split = SplitText.create(".hero h1", { type: "lines", mask: "lines", linesClass: "hl" });
    const tilt = [-5, 4, -3, 5, -4];
    gsap.set(".try .env", { transformOrigin: "50% 100%" });

    gsap.timeline({ defaults: { ease: "power3.out" } })
      .from(".land-nav", { autoAlpha: 0, y: -12, duration: 0.6 })
      .from(split.lines, { yPercent: 112, duration: 1, ease: "power4.out", stagger: 0.1 }, 0.05)
      .from(".hero-sub", { autoAlpha: 0, y: 16, duration: 0.7 }, 0.45)
      .from(".hero .actions > *", { autoAlpha: 0, y: 14, duration: 0.6, stagger: 0.08 }, 0.58)
      .from(".try", { autoAlpha: 0, y: 48, scale: 0.975, duration: 0.9 }, 0.62)
      .from(".try .stub", { autoAlpha: 0, y: 18, duration: 0.6 }, 0.9)
      // the envelopes are dealt onto the table one by one, and fill as they land
      .from(".try .env", { autoAlpha: 0, y: 56, rotation: (i) => tilt[i % tilt.length], duration: 0.8, ease: "back.out(1.5)", stagger: 0.075 }, 1.0)
      .call(hooks.deal, [], 1.15)
      .from(".try-story", { autoAlpha: 0, y: 10, duration: 0.5 }, 1.75)
      // then the slider drags itself down to a tight paycheque and back, once, to show what it's for
      .call(() => {
        const state = { pay: hooks.restPay };
        hint = gsap.to(state, {
          keyframes: [{ pay: 52000, duration: 1.7, ease: "power2.inOut" }, { pay: 52000, duration: 0.55 }, { pay: hooks.restPay, duration: 1.5, ease: "power2.inOut" }],
          onUpdate: () => hooks.setPay(Math.round(state.pay / 500) * 500),
        });
      }, [], 2.9);

    // scroll scenes: each plays once, when its part of the page comes into view
    gsap.utils.toArray<HTMLElement>(".points article").forEach((article, i) => {
      const tl = gsap.timeline({ scrollTrigger: { trigger: article, start: "top 82%", once: true }, defaults: { ease: "power3.out" }, delay: (i % 3) * 0.08 });
      tl.from(article.querySelectorAll(":scope > h2, :scope > p"), { autoAlpha: 0, y: 22, duration: 0.7, stagger: 0.08 });
      const rows = article.querySelectorAll(".rows > li, .tx > li");
      if (rows.length) tl.from(rows, { autoAlpha: 0, x: -18, duration: 0.55, stagger: 0.09 }, 0.25);
      const tags = article.querySelectorAll(".tx .tag");
      if (tags.length) tl.from(tags, { scale: 0.4, autoAlpha: 0, duration: 0.45, ease: "back.out(2.2)", stagger: 0.12 }, 0.6);
      const owed = article.querySelector(".point-owed");
      if (owed) {
        tl.from(owed, { autoAlpha: 0, y: 20, duration: 0.6 }, 0.25);
        tl.from(owed.querySelector(".meter > i"), { width: 0, duration: 1.1, ease: "power2.out" }, 0.5);
      }
    });
    gsap.timeline({ scrollTrigger: { trigger: ".built", start: "top 80%", once: true }, defaults: { ease: "power3.out" } })
      .from(".built", { y: 40, autoAlpha: 0, scale: 0.98, duration: 0.8 })
      .from(".built > h2, .built > p", { autoAlpha: 0, y: 16, duration: 0.6, stagger: 0.08 }, 0.2)
      .from(".built dl > div", { autoAlpha: 0, y: 14, duration: 0.5, stagger: 0.07 }, 0.4);
  }, root);

  return {
    stop() {
      stopHint();
      events.forEach((e) => slider?.removeEventListener(e, stopHint));
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    },
  };
}
