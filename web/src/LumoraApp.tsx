import { useEffect, useRef, useState, type FormEvent } from "react";
import { Menu, X } from "lucide-react";

const videos = [
  {
    label: "Golden Hour",
    src: "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260702_081127_0992a171-d3c6-4978-8213-0ec5df8b6d63.mp4",
  },
  {
    label: "Still Water",
    src: "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260702_092026_dd05b805-ea0f-40b2-8c52-332b88502592.mp4",
  },
  {
    label: "Deep Woods",
    src: "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260702_081042_df7202bf-bd80-4b2b-bbc6-1f09ba2870e9.mp4",
  },
  {
    label: "Quiet Dawn",
    src: "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260702_080959_4cac5234-3573-464e-a5b7-76b94b8a7d61.mp4",
  },
];

const navLinks = ["How It Works", "Features", "Pricing", "Community"];
const stats = [
  "60+ Deep Sessions",
  "12,000+ Creators",
  "4.8 User Satisfaction",
  "Intentional-First Design",
];

export default function App() {
  const [activeVideo, setActiveVideo] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const transitionTimer = useRef<number | null>(null);
  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);

  useEffect(() => {
    videoRefs.current.forEach((video, index) => {
      if (!video) return;
      if (index === activeVideo) {
        void video.play().catch(() => undefined);
      } else {
        video.pause();
      }
    });
  }, [activeVideo]);

  useEffect(() => {
    return () => {
      if (transitionTimer.current) window.clearTimeout(transitionTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const switchVideo = (index: number) => {
    if (index === activeVideo || isTransitioning) return;
    const nextVideo = videoRefs.current[index];
    if (nextVideo) void nextVideo.play().catch(() => undefined);
    setActiveVideo(index);
    setIsTransitioning(true);
    transitionTimer.current = window.setTimeout(() => {
      setIsTransitioning(false);
      transitionTimer.current = null;
    }, 1000);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
  };

  const isDeepWoods = activeVideo === 2;

  return (
    <section className="relative h-screen w-full overflow-hidden bg-black text-white">
      <div className="absolute inset-0 z-0">
        {videos.map((video, index) => (
          <video
            key={video.src}
            ref={(element) => {
              videoRefs.current[index] = element;
            }}
            src={video.src}
            autoPlay
            muted
            loop
            playsInline
            preload={index === 0 ? "auto" : "metadata"}
            aria-hidden="true"
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ease-in-out ${
              index === activeVideo ? "opacity-100" : "opacity-0"
            }`}
          />
        ))}
      </div>

      <img
        src="https://soft-zoom-63098134.figma.site/_assets/v11/0b4a435b2df2747593c43d7a1c9b4578f7d8d90c.png"
        alt=""
        aria-hidden="true"
        className="train-bob pointer-events-none absolute inset-0 z-[1] h-full w-full object-cover"
      />

      <div className="relative z-[2] flex h-full flex-col">
        <nav className="flex items-center justify-between px-5 py-5 sm:px-8 sm:py-6 lg:px-12">
          <a
            href="#"
            className="text-xl text-white transition-opacity hover:opacity-80 sm:text-2xl"
            style={{ fontFamily: "'Instrument Serif', serif" }}
            aria-label="Lumora home"
          >
            <span className="italic">Lumora</span>
          </a>

          <div className="liquid-glass hidden items-center gap-1 rounded-full p-1.5 pl-5 md:flex">
            <div className="flex items-center gap-5 pr-2" style={{ fontFamily: "system-ui, sans-serif" }}>
              {navLinks.map((link) => (
                <a
                  key={link}
                  href={`#${link.toLowerCase().replace(/ /g, "-")}`}
                  className="text-sm text-white/90 transition-colors hover:text-white"
                >
                  {link}
                </a>
              ))}
            </div>
            <a
              href="#get-early-access"
              className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#182c41] transition-transform hover:scale-[1.03] active:scale-[0.98]"
              style={{ fontFamily: "system-ui, sans-serif" }}
            >
              Get Started
            </a>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="liquid-glass relative flex h-11 w-11 items-center justify-center rounded-full text-white md:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
          >
            <Menu
              className={`absolute h-5 w-5 transition-all duration-300 ${
                menuOpen ? "rotate-90 scale-75 opacity-0" : "rotate-0 scale-100 opacity-100"
              }`}
            />
            <X
              className={`absolute h-5 w-5 transition-all duration-300 ${
                menuOpen ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-75 opacity-0"
              }`}
            />
          </button>
        </nav>

        <div className="flex flex-1 flex-col items-center justify-center px-5 pb-8 pt-16 text-center sm:px-8 sm:pb-10">
          <div
            className="flex w-full flex-col items-center transition-colors duration-700"
            style={{ color: isDeepWoods ? "#182C41" : "#ffffff" }}
          >
            <div className="liquid-glass mb-6 rounded-full px-4 py-2 text-[11px] font-medium text-current sm:mb-7 sm:text-xs" style={{ fontFamily: "system-ui, sans-serif" }}>
              Over 10,000 minds already finding their clarity
            </div>

            <h1
              className="max-w-4xl text-4xl leading-[1.1] tracking-[-0.02em] text-current sm:text-5xl md:text-7xl lg:text-[5.5rem]"
              style={{ fontFamily: "'Instrument Serif', serif" }}
            >
              Clarity in an Endlessly
              <br />
              Noisy Universe
            </h1>

            <p
              className="mt-6 max-w-xl text-sm leading-relaxed text-current opacity-70 sm:mt-7 sm:text-base"
              style={{ fontFamily: "system-ui, sans-serif" }}
            >
              Rise above the chaos of pings, infinite scrolling, and relentless demands. Discover how to protect your presence and create with intention.
            </p>

            <form
              id="get-early-access"
              onSubmit={handleSubmit}
              className="liquid-glass mt-8 flex w-full max-w-xs items-center rounded-full p-1.5 pl-5 sm:mt-9 sm:max-w-sm"
              style={{ fontFamily: "system-ui, sans-serif" }}
            >
              <input
                type="email"
                required
                placeholder="Your Best Email"
                aria-label="Your Best Email"
                className="min-w-0 flex-1 bg-transparent text-sm text-current outline-none placeholder:text-current placeholder:opacity-50"
              />
              <button
                type="submit"
                className="shrink-0 rounded-full bg-white px-4 py-2.5 text-xs font-semibold text-[#182c41] transition-transform hover:scale-[1.02] active:scale-[0.98] sm:text-sm"
              >
                Get Early Access
              </button>
            </form>

            <div
              className="mt-9 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 sm:mt-11 sm:gap-x-7"
              style={{ fontFamily: "system-ui, sans-serif" }}
              aria-label="Choose background video"
            >
              {videos.map((video, index) => (
                <button
                  key={video.label}
                  type="button"
                  onClick={() => switchVideo(index)}
                  aria-pressed={index === activeVideo}
                  className={`border-b-2 pb-1 text-[11px] transition-all duration-300 sm:text-xs ${
                    index === activeVideo
                      ? "border-current text-current opacity-100"
                      : "border-transparent text-current opacity-50 hover:opacity-80"
                  }`}
                >
                  {video.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-5 pb-6 text-center text-xs text-white/70 sm:gap-x-5 sm:px-8 sm:pb-8 sm:text-sm"
          style={{ fontFamily: "system-ui, sans-serif" }}
        >
          {stats.map((stat, index) => (
            <div key={stat} className="flex items-center gap-4 sm:gap-5">
              <span>{stat}</span>
              {index < stats.length - 1 && <span className="hidden text-white/20 sm:inline">|</span>}
            </div>
          ))}
        </div>
      </div>

      {menuOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-6 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
          />
          <div className="relative flex w-full max-w-sm flex-col items-center text-center">
            {navLinks.map((link, index) => (
              <a
                key={link}
                href={`#${link.toLowerCase().replace(/ /g, "-")}`}
                onClick={() => setMenuOpen(false)}
                className="mobile-menu-link py-3 text-3xl text-white"
                style={{ animationDelay: `${100 + index * 50}ms`, fontFamily: "'Instrument Serif', serif" }}
              >
                {link}
              </a>
            ))}
            <a
              href="#get-early-access"
              onClick={() => setMenuOpen(false)}
              className="mobile-menu-cta mt-7 rounded-full bg-white px-7 py-3 text-sm font-semibold text-[#182c41]"
              style={{ animationDelay: "300ms", fontFamily: "system-ui, sans-serif" }}
            >
              Get Started
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
