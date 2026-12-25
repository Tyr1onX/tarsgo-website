import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router";
import { homeImagePreviews } from "../data/home-image-previews";

const responsiveHomeImage = (
  name: string,
  width640Hash: string,
  width1280Hash: string,
  cardSize: "standard" | "wide" = "standard",
) => ({
  imageSrcSet: `/assets/images/Home/Responsive/${name}-640-${width640Hash}.webp 640w, /assets/images/Home/Responsive/${name}-1280-${width1280Hash}.webp 1280w`,
  imageSizes:
    cardSize === "wide"
      ? "(min-width: 1920px) 40vw, (min-width: 1280px) 608px, (min-width: 1024px) 50vw, (min-width: 768px) 33vw, (min-width: 640px) 50vw, calc(100vw - 2rem)"
      : "(min-width: 1920px) 20vw, (min-width: 1280px) 300px, (min-width: 1024px) 25vw, (min-width: 768px) 33vw, (min-width: 640px) 50vw, calc(100vw - 2rem)",
});

const noResponsiveHomeImage = {
  imageSrcSet: undefined as string | undefined,
  imageSizes: undefined as string | undefined,
};

type HomeNavigationModule = {
  title: string;
  description: string;
  href: string;
  placement: string;
  image: string;
  experience?: boolean;
  preview?: string;
  imageSrcSet?: string;
  imageSizes?: string;
  alt?: string;
};

const homeNavigationModules: HomeNavigationModule[] = [
  {
    title: "认识吉甲",
    description: "从训练日常和团队文化，认识工程实践如何走进赛场。",
    href: "/about",
    image: "/assets/images/ContestMoment/contest-moment-04.webp",
    preview: homeImagePreviews.about,
    ...responsiveHomeImage("about", "381e0fa8", "8e5963df"),
    alt: "队员在比赛现场协作检查机器人。",
    placement: "home-visual-card--about",
  },
  {
    title: "机器人展示",
    description: "浏览五类机器人影像，了解真实的团队实践。",
    href: "/robots",
    image: "/assets/images/Robot/hero-robot-166a7390.webp",
    preview: homeImagePreviews.robots,
    // This image is also the hero video's poster; keep one shared request instead of downloading a second responsive copy.
    ...noResponsiveHomeImage,
    alt: "吉甲大师英雄机器人实物。",
    placement: "home-visual-card--robots",
  },
  {
    title: "加入吉甲",
    description: "从机械、电控、视觉、AI 与运营五个方向找到入口。",
    href: "/join",
    image: "/assets/images/Daily/daily-02.webp",
    preview: homeImagePreviews.join,
    ...noResponsiveHomeImage,
    alt: "队员围绕笔记本和工程模型交流。",
    placement: "home-visual-card--join",
  },
  {
    title: "像素吉甲",
    description: "漫游吉甲像素小镇。",
    href: "/pixel-jijia",
    image: "/assets/images/Home/pixel-experience-39b63f2c.webp",
    preview: homeImagePreviews.pixel,
    alt: "像素吉甲小镇的真实游戏画面",
    experience: true,
    placement: "home-visual-card--pixel",
  },
  {
    title: "战场模拟",
    description: "探索 RMUC 2027 三维赛场。",
    href: "/pixel-jijia/arena",
    image: "/assets/images/Home/arena-experience-a50fc737.webp",
    preview: homeImagePreviews.arena,
    alt: "RMUC 2027 三维赛场全景，展示双方基地、中央场地与看台",
    experience: true,
    placement: "home-visual-card--arena",
  },
  {
    title: "吉甲社区",
    description: "分享想法，交流经验，找到同行的人。",
    href: "/dashboard",
    image: "/assets/images/Home/community-experience-0df8a6c1.webp",
    preview: homeImagePreviews.community,
    alt: "吉甲社区讨论列表示意",
    experience: true,
    placement: "home-visual-card--community",
  },
  {
    title: "AI 沙龙",
    description: "从一个想法开始，一起做出作品。",
    href: "/programs/ai-salon",
    image: "/assets/images/Home/salon-experience-e34928e9.webp",
    preview: homeImagePreviews.salon,
    alt: "两位创作者共同设计和开发 AI 创意作品",
    experience: true,
    placement: "home-visual-card--salon",
  },
  {
    title: "赛事与荣誉",
    description: "回看真实赛事记录，浏览荣誉证书原图。",
    href: "/events-and-honors",
    image: "/assets/images/ContestMoment/contest-moment-02.webp",
    preview: homeImagePreviews.events,
    ...responsiveHomeImage("events", "a0240c86", "0a9ecfa8", "wide"),
    alt: "吉甲大师团队赛事现场记录。",
    placement: "home-visual-card--events",
  },
  {
    title: "团队历程",
    description: "沿着 2018—2026 年真实资料，回看战队与平台的接力。",
    href: "/team-history",
    image: "/assets/images/Milestone/2019-breakthrough.webp",
    preview: homeImagePreviews.history,
    ...noResponsiveHomeImage,
    alt: "TARS-Go 在 2019 ICRA RoboMaster 人工智能挑战赛的队伍合影。",
    placement: "home-visual-card--history",
  },
  {
    title: "低空微专业",
    description: "了解低空智能感知与控制的课程和实践内容。",
    href: "/micro-specialties/low-altitude-intelligent-sensing-control",
    image: "/assets/images/Robot/aerial-robots.webp",
    preview: homeImagePreviews.micro,
    ...responsiveHomeImage("micro", "9613d89c", "d641915f"),
    alt: "吉甲大师空中机器人。",
    placement: "home-visual-card--micro",
  },
];

const primaryTopics = new Set(["/about", "/robots", "/events-and-honors", "/team-history", "/join"]);
const primary = homeNavigationModules.filter(({ href }) => primaryTopics.has(href));
const more = homeNavigationModules.filter(({ href }) => !primaryTopics.has(href));

export function PublicLinks() {
  const panel = useRef<HTMLDivElement>(null);
  return (
    <div className="public-links">
      {primary.map(({ title, href }) => <NavLink key={href} to={href}>{title}</NavLink>)}
      <button type="button" popoverTarget="public-topics" aria-label="栏目导航">
        <span className="hidden xl:inline">更多</span>
        <span className="xl:hidden">菜单</span> ▾
      </button>
      <div id="public-topics" popover="auto" ref={panel}>
        {[...primary, ...more].map(({ title, href }) => (
          <NavLink key={href} to={href} className={primaryTopics.has(href) ? "xl:hidden" : undefined}
            onClick={() => panel.current?.hidePopover()}>
            {title}
          </NavLink>
        ))}
      </div>
    </div>
  );
}

function HomeVisualCard({ module }: { module: HomeNavigationModule }) {
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);

  useEffect(() => {
    const image = imageRef.current;
    setImageLoaded(Boolean(image?.complete && image.naturalWidth > 0));
  }, [module.image]);

  return (
    <Link
      to={module.href}
      prefetch={module.experience ? "intent" : "viewport"}
      className={`home-visual-card ${module.placement}`}
      aria-label={`${module.title}：${module.description}`}
      data-image-loaded={imageLoaded}
    >
      {module.preview ? (
        <span className="home-visual-card-preview" style={{ backgroundImage: `url("${module.preview}")` }} aria-hidden="true" />
      ) : null}
      <img
        ref={imageRef}
        src={module.image}
        srcSet={module.imageSrcSet}
        sizes={module.imageSizes}
        alt={module.alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setImageLoaded(true)}
        onError={() => setImageLoaded(false)}
      />
      <span className="home-visual-card-shade" aria-hidden="true" />
      <div className="home-visual-card-copy">
        <h3>{module.title}</h3>
        <p>{module.description}</p>
      </div>
      <svg className="home-visual-card-arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 12h14m-6-6 6 6-6 6" />
      </svg>
    </Link>
  );
}

export function HomeVisualNavigation() {
  return (
    <>
      <section
        className="home-mobile-navigation border-t border-[var(--theme-border-subtle)] py-8 sm:hidden"
        aria-labelledby="home-mobile-navigation-heading"
      >
        <div className="public-home-container">
          <h2 id="home-mobile-navigation-heading" className="mb-4 text-xl font-semibold tracking-tight text-fg-primary">
            探索吉甲
          </h2>
          <nav aria-label="吉甲手机端专题导航" className="home-mobile-grid">
            {homeNavigationModules
              .filter((module) => module.href !== "/about" && module.href !== "/join")
              .map((module) => {
                const kind = module.href === "/robots" ? "featured" : module.experience ? "experience" : "compact";
                return (
                  <Link
                    key={module.href}
                    to={module.href}
                    prefetch="intent"
                    className={`home-mobile-link home-mobile-link--${kind}`}
                    aria-label={`${module.title}：${module.description}`}
                  >
                    {kind !== "compact" ? (
                      <img src={module.image} alt={module.alt ?? ""} loading="lazy" decoding="async" />
                    ) : null}
                    <span className="home-mobile-link__copy">
                      <strong>{module.title}</strong>
                    </span>
                    <svg className="home-mobile-link__arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M5 12h14m-6-6 6 6-6 6" />
                    </svg>
                  </Link>
                );
              })}
          </nav>
        </div>
      </section>
      <section
        id="home-navigation"
        aria-labelledby="home-navigation-heading"
        className="hidden border-t border-[var(--theme-border-subtle)] py-14 sm:block sm:py-16 lg:py-20"
      >
        <div className="public-home-container">
          <div className="mx-auto mb-8 max-w-3xl sm:mb-10 lg:mx-0">
            <p className="mb-3 text-center text-[11px] font-semibold uppercase tracking-[0.2em] text-accent-primary sm:text-left">
              探索 TARSGO
            </p>
            <h2
              id="home-navigation-heading"
              className="text-center text-3xl font-semibold tracking-[-0.035em] text-fg-primary sm:text-left sm:text-4xl"
            >
              走进吉甲的工程现场
            </h2>
            <p className="mt-3 text-center text-sm leading-6 text-fg-muted sm:text-left sm:text-base">
              从团队、机器人、赛事到成长路径，选择一个入口继续了解。
            </p>
          </div>
          <nav aria-label="吉甲专题导航" className="home-visual-grid">
            {homeNavigationModules.map((module) => (
              <HomeVisualCard key={module.href} module={module} />
            ))}
          </nav>
        </div>
      </section>
    </>
  );
}
