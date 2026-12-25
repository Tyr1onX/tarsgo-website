import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

const routes = await readFile(new URL("../routes.ts", import.meta.url), "utf8");
const home = await readFile(new URL("../routes/home.tsx", import.meta.url), "utf8");
const publicFooter = await readFile(new URL("../components/public-footer.tsx", import.meta.url), "utf8");
const salonShell = await readFile(new URL("../components/ai-salon-shared.tsx", import.meta.url), "utf8");
const hero = await readFile(new URL("../components/home-hero.tsx", import.meta.url), "utf8");
const heroStyles = await readFile(new URL("../components/home-hero.css", import.meta.url), "utf8");
const homeVisualNavigation = await readFile(new URL("../components/home-visual-navigation.tsx", import.meta.url), "utf8");
const aboutRoute = await readFile(new URL("../routes/about.tsx", import.meta.url), "utf8");
const robotsRoute = await readFile(new URL("../routes/robots.tsx", import.meta.url), "utf8");
const eventsRoute = await readFile(new URL("../routes/events-and-honors.tsx", import.meta.url), "utf8");
const historyRoute = await readFile(new URL("../routes/team-history.tsx", import.meta.url), "utf8");
const joinRoute = await readFile(new URL("../routes/join.tsx", import.meta.url), "utf8");
const basePage = await readFile(new URL("../routes/base.tsx", import.meta.url), "utf8");
const workbenchUpdatesRoute = await readFile(new URL("../routes/dashboard/updates.tsx", import.meta.url), "utf8");
const dashboardLayout = await readFile(new URL("../routes/dashboard/layout.tsx", import.meta.url), "utf8");
const dashboardNavigation = await readFile(new URL("./dashboard-navigation.ts", import.meta.url), "utf8");
const dashboardHome = await readFile(new URL("../routes/dashboard/index.tsx", import.meta.url), "utf8");
const navbar = await readFile(new URL("../components/navbar.tsx", import.meta.url), "utf8");
const styles = await readFile(new URL("../app.css", import.meta.url), "utf8");
const joinExperience = await readFile(new URL("../components/join-experience.tsx", import.meta.url), "utf8");
const joinStyles = await readFile(new URL("../components/join-experience.css", import.meta.url), "utf8");
const aboutPage = await readFile(new URL("../components/about-team-page.tsx", import.meta.url), "utf8");
const aboutStyles = await readFile(new URL("../components/about-team-page.css", import.meta.url), "utf8");
const microSpecialty = await readFile(new URL("../routes/micro-specialty-low-altitude.tsx", import.meta.url), "utf8");
const footerCoordinateSandTrace = await readFile(new URL("../components/footer-coordinate-sand-trace.tsx", import.meta.url), "utf8");
const footerCoordinateSandTraceStyles = await readFile(new URL("../components/footer-coordinate-sand-trace.css", import.meta.url), "utf8");
const joinGrowthData = await readFile(new URL("../data/join-growth.ts", import.meta.url), "utf8");
const aboutSources = await readFile(new URL("../../../../docs/reference/about-page-fact-sources.md", import.meta.url), "utf8");
const historyData = await readFile(new URL("../data/team-history.ts", import.meta.url), "utf8");
const historyArchive = await readFile(new URL("../components/team-history-archive.tsx", import.meta.url), "utf8");
const eventsArchive = await readFile(new URL("../components/events-and-honors-archive.tsx", import.meta.url), "utf8");
const eventsStyles = await readFile(new URL("../components/events-and-honors-archive.css", import.meta.url), "utf8");
const honorsData = await readFile(new URL("./events-and-honors-data.ts", import.meta.url), "utf8");

const pages = [
  ["about", "about"],
  ["robots", "robots"],
  ["events-and-honors", "events-and-honors"],
  ["team-history", "team-history"],
  ["join", "join"],
];

test("all five new public topic routes are directly registered and share the existing site sections", async () => {
  assert.match(home, /export function PublicHomePage\(/);
  assert.match(home, /export default function HomeRoute\(\)[\s\S]*?<PublicHomePage \/>/);
  for (const [path, page] of pages) {
    assert.match(routes, new RegExp(`route\\("${path}", "routes/${path}\\.tsx"\\)`));
    const wrapper = await readFile(new URL(`../routes/${path}.tsx`, import.meta.url), "utf8");
    assert.match(wrapper, /import \{ PublicHomePage/);
    assert.match(wrapper, new RegExp(`<PublicHomePage page="${page}"`));
  }
  assert.match(routes, /route\("micro-specialties\/low-altitude-intelligent-sensing-control"/);
  for (const [path, page] of pages) {
    assert.match(home, new RegExp(`"/${path}": "${page}"`));
  }
});

test("homepage groups sponsors and two partner links in one compact section", () => {
  const sponsorList = home.indexOf('className="home-sponsor-matrix"');
  const partnerLinks = home.indexOf('className="home-partner-links"');
  assert.ok(home.includes("合作与支持"));
  assert.ok(sponsorList >= 0 && sponsorList < partnerLinks, "partner cards follow sponsor logos");
  assert.match(home, /src="\/assets\/images\/Community\/jluai\.png"/);
  assert.match(home, /href="https:\/\/jluai\.cn\/"/);
  assert.match(home, /AI 交流社区，分享作品与实践经验，一起共创校园 AI 项目/);
  assert.match(home, /src="\/assets\/images\/Partners\/rightapi-f85e58d1\.webp"/);
  assert.match(home, /href="https:\/\/rightapi\.ai\/register\?aff=RIGHTCODE_JLU"/);
  assert.match(styles, /\.home-partner-links\s*\{[^}]*display:\s*grid;/);
  assert.match(styles, /@media \(min-width:\s*640px\)[\s\S]*?\.home-partner-links\s*\{[^}]*grid-template-columns:\s*repeat\(2,/);
});

test("Nasi sponsor logo shows an identifiable Chinese name next to the original mark", () => {
  assert.match(home, /name: "长春纳丝精密机械有限公司"[^}]*caption: "长春纳丝\\n精密机械"/);
  assert.match(home, /<span className="home-sponsor-caption">\{sponsor\.caption\}<\/span>/);
  assert.match(styles, /\.home-sponsor-logo--captioned img\s*\{[^}]*width:\s*2\.5rem;/);
  assert.match(styles, /\.home-sponsor-caption\s*\{[^}]*white-space:\s*pre-line;/);
});

test("featured sponsor logos load eagerly and mobile logo slots stay bounded", async () => {
  const featured = home.match(/<ul className="home-sponsor-featured-grid"[\s\S]*?<\/ul>/)?.[0] ?? "";
  assert.match(featured, /loading="eager"/);
  assert.doesNotMatch(featured, /loading="lazy"/);
  const other = home.match(/<ul className="home-sponsor-grid"[\s\S]*?<\/ul>/)?.[0] ?? "";
  assert.match(other, /<HomeSponsorImage src=\{sponsor\.image\} alt=\{sponsor\.name\} \/>/);
  assert.match(home, /function HomeSponsorImage\(\{ src, alt, loading = "lazy" \}/);
  assert.match(home, /decoding="async"/);

  const nasiLogo = await readFile(new URL("../../../../public/assets/images/Sponsors/nasi-precision.svg", import.meta.url), "utf8");
  assert.match(nasiLogo, /width="876" height="809" viewBox="214 264 876 809"/);

  const logoStyle = styles.match(/\.home-sponsor-logo img\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(logoStyle, /width:\s*100%;/);
  assert.match(logoStyle, /height:\s*2\.5rem;/);
  assert.match(logoStyle, /object-fit:\s*contain;/);
  assert.match(styles, /\.home-sponsor-logo\s*\{[^}]*overflow:\s*hidden;/);

  const mobile = styles.slice(styles.indexOf("@media (max-width: 639px) {"));
  assert.match(mobile, /\.home-sponsor-featured-grid,\s*\.home-sponsor-grid\s*\{\s*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.doesNotMatch(mobile.slice(0, mobile.indexOf(".home-partner-links")), /\.home-sponsor-matrix\s*\{[^}]*display:\s*flex;/);
});

test("the original home keeps its video and legacy anchors while archive content lives in its own component", () => {
  for (const anchor of ["hero", "about", "robots"]) {
    const anchorSource = anchor === "about" ? aboutPage : anchor === "robots" ? robotsRoute : hero;
    assert.ok(anchorSource.includes(`id="${anchor}"`), `missing legacy home anchor #${anchor}`);
  }
  assert.ok(historyArchive.includes('id="achievements"'), "missing legacy archive anchor #achievements");
  assert.ok(eventsArchive.includes('id="certificates"'), "missing archive anchor #certificates");
  assert.match(home, /"#certificates": "\/events-and-honors#certificates"/);
  assert.ok(joinExperience.includes("id=\"join\""), "missing legacy join anchor #join");
  assert.match(hero, /hero-showreel-[a-f0-9]{8}\.mp4/);
  assert.equal((hero.match(/<video\b/g) ?? []).length, 1);
  assert.doesNotMatch(hero, /autoPlay|\bloop\b|<iframe/);
  assert.match(historyRoute, /<TeamHistoryArchive \/>/);
  assert.match(historyData, /year: 2018,[\s\S]*?year: 2026,/);
  assert.match(historyArchive, /href=\{`#team-history-\$\{year\}`\}/);
  assert.match(honorsData, /Array\.from\(\{ length: 25 \}/);
  assert.match(eventsArchive, /getMaterialsForYear\(year\)\.map\(/);
  assert.doesNotMatch(home, /timelineMilestones|scrollToTimelineYear/);
  assert.match(robotsRoute, /<RobotPhotoGallery \/>/);
});

test("homepage hero and navigation share a compact fingerprinted poster", async () => {
  const posterPath = heroStyles.match(/url\("(\/assets\/images\/Robot\/hero-robot-[a-f0-9]{8}\.webp)"\)/)?.[1];
  assert.ok(posterPath, "hero poster must use a fingerprinted image");
  assert.ok(homeVisualNavigation.includes(`image: "${posterPath}"`), "navigation must reuse the same image");

  const poster = await readFile(new URL(`../../../../public${posterPath}`, import.meta.url));
  assert.equal(createHash("sha256").update(poster).digest("hex").slice(0, 8), posterPath.match(/-([a-f0-9]{8})\.webp$/)?.[1]);
  assert.ok(poster.byteLength <= 200_000, "poster must stay below the mobile byte budget");
});

test("team status is reachable only inside the authenticated workbench", () => {
  assert.doesNotMatch(navbar, /to="\/team-status"/);
  assert.doesNotMatch(routes, /route\("team-status",/);
  assert.match(routes, /route\("workbench\/operations", "routes\/dashboard\/operations-progress\.tsx"\)/);
  assert.doesNotMatch(aboutPage, /to="\/team-status"/);
  assert.doesNotMatch(homeVisualNavigation, /href: "\/team-status"/);
  assert.doesNotMatch(home, /team-status/);
});

test("topic content keeps the five group definitions, dedicated about page, and separate evidence-based archives", () => {
  assert.match(home, /export const groups = \[/);
  assert.match(home, /机械组/);
  assert.match(home, /电控组/);
  assert.match(home, /视觉组/);
  assert.match(home, /AI组/);
  assert.match(home, /运营组/);
  assert.match(aboutRoute, /<PublicHomePage page="about"><AboutTeamPage groups=\{groups\} \/><\/PublicHomePage>/);
  assert.doesNotMatch(home, /components\/(?:about-team-page|events-and-honors-archive|join-experience|robot-photo-gallery|team-history-archive)/);
  assert.match(home, /\{children\}/);
  assert.match(eventsRoute, /<EventsAndHonorsArchive \/>/);
  assert.match(historyRoute, /<TeamHistoryArchive \/>/);
  assert.match(robotsRoute, /<RobotPhotoGallery \/>/);
  assert.match(joinRoute, /<JoinExperience groups=\{groups\} \/>/);
  assert.match(aboutPage, /吉甲大师/);
  assert.match(aboutPage, /TARS-Go/);
  assert.match(eventsRoute, /<EventsAndHonorsArchive \/>/);
  assert.match(historyRoute, /<TeamHistoryArchive \/>/);
  assert.match(historyData, /sourceIds: \[/);
  assert.match(eventsArchive, /精选成果[\s\S]*?历年赛事[\s\S]*?荣誉证书/);
  assert.match(honorsData, /source\("RoboMaster 2025 全国赛获奖名单"/);
  assert.match(joinExperience, /memberGrowthStages\.map/);
});

test("public photo illustrations do not show redundant explanatory captions", async () => {
  const robotGallery = await readFile(new URL("../components/robot-photo-gallery.tsx", import.meta.url), "utf8");
  const historyStyles = await readFile(new URL("../components/team-history-archive.css", import.meta.url), "utf8");
  const robotStyles = await readFile(new URL("../app.css", import.meta.url), "utf8");

  for (const component of [joinExperience, aboutPage, historyArchive, eventsArchive]) {
    assert.doesNotMatch(component, /<figcaption/, "public illustrative photos should not display captions");
  }
  assert.doesNotMatch(joinExperience, /团队协作现场 · 通用团队影像|story\.caption|caption:/);
  assert.doesNotMatch(aboutPage, /photo\.caption|caption:/);
  assert.doesNotMatch(historyData, /caption:/);
  assert.doesNotMatch(joinStyles, /figcaption/);
  assert.doesNotMatch(aboutStyles, /figcaption/);
  assert.doesNotMatch(historyStyles, /figcaption/);
  assert.doesNotMatch(eventsStyles, /figcaption/);

  assert.match(homeVisualNavigation, /<h3>\{module\.title\}<\/h3>\s*<p>\{module\.description\}<\/p>/);
  assert.match(homeVisualNavigation, /<h3>\{module\.title\}<\/h3>/);
  assert.match(homeVisualNavigation, /alt=\{module\.alt\}/);
  assert.match(robotGallery, /<h2>\{robot\.name\}<\/h2>/);
  assert.doesNotMatch(robotGallery, /<p>\{robot\.category\}<\/p>/);
  assert.doesNotMatch(robotStyles, /\.robot-gallery__caption-copy p\s*\{/);
  assert.match(historyArchive, /image\.sourceIds\.map/);
});

test("the homepage keeps all ten active illustrated entries and preserves legacy navigation", () => {
  const modules = homeVisualNavigation.match(/const homeNavigationModules: HomeNavigationModule\[\] = \[([\s\S]*?)\n\];/)?.[1] ?? "";
  assert.deepEqual(Array.from(modules.matchAll(/title: "([^"]+)"/g), ([, title]) => title), [
    "认识吉甲", "机器人展示", "加入吉甲", "像素吉甲", "战场模拟", "吉甲社区", "AI 沙龙", "赛事与荣誉", "团队历程", "低空微专业",
  ]);
  assert.equal((modules.match(/image: /g) ?? []).length, 10);
  assert.doesNotMatch(modules, /href: "\/(?:campus-competition|design-lab)"/);
  assert.equal((modules.match(/experience: true/g) ?? []).length, 4);
  assert.equal((modules.match(/href: "\/dashboard"/g) ?? []).length, 1);
  assert.equal((modules.match(/href: "\/programs\/ai-salon"/g) ?? []).length, 1);
  assert.match(modules, /分享想法，交流经验，找到同行的人。/);
  assert.match(modules, /从一个想法开始，一起做出作品。/);
  assert.match(homeVisualNavigation, /prefetch=\{module\.experience \? "intent" : "viewport"\}/);
  assert.match(routes, /route\("programs\/ai-salon",/);
  assert.doesNotMatch(home, /25 张荣誉证书原图/);
  for (const path of ["/about", "/robots", "/join", "/events-and-honors", "/team-history", "/micro-specialties/low-altitude-intelligent-sensing-control"]) {
    assert.ok(modules.includes(`href: "${path}"`), `missing homepage route ${path}`);
  }
  for (const [anchor, destination] of [
    ["#about", "/about#about"],
    ["#achievements", "/team-history#achievements"],
    ["#robots", "/robots#robots"],
    ["#certificates", "/events-and-honors#certificates"],
    ["#join", "/join#join"],
  ]) {
    assert.ok(home.includes(`"${anchor}": "${destination}"`), `missing legacy mapping for ${anchor}`);
  }
  assert.match(home, /<HomeVisualNavigation \/>/);
  assert.doesNotMatch(home, /home-base-feature|to="\/base"|从每日通信开始/);
  assert.doesNotMatch(home, /home-space-entry--manage|个人工作台/);
  assert.doesNotMatch(navbar, /const navLinks|site-mobile-menu/);
  assert.match(styles, /\.home-visual-card:focus-visible/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.home-visual-card:hover > img[\s\S]*?transform: none;/);
});

test("large homepage photos use content-hashed responsive WebP candidates without replacing the original photos", async () => {
  const modules = homeVisualNavigation.match(/const homeNavigationModules: HomeNavigationModule\[\] = \[([\s\S]*?)\n\];/)?.[1] ?? "";
  const candidates = [
    ["about", "381e0fa8", "8e5963df"],
    ["events", "a0240c86", "0a9ecfa8"],
    ["micro", "9613d89c", "d641915f"],
  ];

  assert.match(homeVisualNavigation, /srcSet=\{module\.imageSrcSet\}/);
  assert.match(homeVisualNavigation, /sizes=\{module\.imageSizes\}/);
  for (const [name, hash640, hash1280] of candidates) {
    assert.match(
      modules,
      new RegExp(`responsiveHomeImage\\("${name}", "${hash640}", "${hash1280}"`),
      `missing responsive candidates for ${name}`,
    );
    for (const filename of [`${name}-640-${hash640}.webp`, `${name}-1280-${hash1280}.webp`]) {
      const image = await readFile(new URL(`../../../../public/assets/images/Home/Responsive/${filename}`, import.meta.url));
      assert.equal(image.toString("ascii", 0, 4), "RIFF", `${filename} is not a WebP container`);
      assert.equal(image.toString("ascii", 8, 12), "WEBP", `${filename} is not a WebP image`);
    }
  }
  assert.match(modules, /image: "\/assets\/images\/ContestMoment\/contest-moment-04\.webp"/);
  assert.match(modules, /image: "\/assets\/images\/Robot\/hero-robot-[a-f0-9]{8}\.webp"/);
  assert.match(modules, /href: "\/robots"[\s\S]*?image: "\/assets\/images\/Robot\/hero-robot-[a-f0-9]{8}\.webp"[\s\S]*?\.\.\.noResponsiveHomeImage/);
  assert.match(modules, /image: "\/assets\/images\/ContestMoment\/contest-moment-02\.webp"/);
  assert.match(modules, /image: "\/assets\/images\/Robot\/aerial-robots\.webp"/);
  assert.match(modules, /image: "\/assets\/images\/Daily\/daily-02\.webp"/);
  assert.match(modules, /image: "\/assets\/images\/Milestone\/2019-breakthrough\.webp"/);
});

test("旧公告深链直达现有工作手册，不保留重复说明组件", () => {
  assert.match(routes, /route\("updates", "routes\/dashboard\/updates\.tsx"\)/);
  assert.match(workbenchUpdatesRoute, /return redirect\("\/dashboard\/guide"\)/);
  assert.doesNotMatch(workbenchUpdatesRoute, /WorkbenchFeatureGuide|workbench-feature-announcement/);
});

test("公开基地入口已移除，旧链接只导向登录或统一工作台", () => {
  assert.match(routes, /route\("base", "routes\/base\.tsx"\)/);
  assert.doesNotMatch(navbar, /label: "吉甲基地", href: "\/base"|href: "\/base"/);
  assert.doesNotMatch(navbar, /pathname === "\/daily-signal"/);
  assert.doesNotMatch(home, /home-base-feature|to="\/base"|进入基地/);
  assert.doesNotMatch(home, /home-space-entry|个人工作台/);
  assert.match(basePage, /const dashboardPath = `\/dashboard\$\{location\.search\}\$\{location\.hash\}`/);
  assert.match(basePage, /const loginPath = `\/login\?redirect=\$\{encodeURIComponent\(dashboardPath\)\}`/);
  assert.match(basePage, /if \(currentUser\)/);
  assert.match(basePage, /if \(currentUser === null \|\| authError\)/);
  assert.match(basePage, /<Navigate to=\{dashboardPath\} replace \/>/);
  assert.match(basePage, /<Navigate to=\{loginPath\} replace \/>/);
  assert.doesNotMatch(basePage, /Navbar|PublicFooter|gijia-base|guest-welcome|<Link/);
  assert.doesNotMatch(styles, /home-base-feature|gijia-base__/);
  assert.doesNotMatch(home, /to="\/base"/);
  assert.doesNotMatch(routes, /route\("daily-signal",/);
  assert.doesNotMatch(routes, /route\("base", "routes\/dashboard\/base\.tsx"\)/);
  assert.match(dashboardLayout, /getDashboardSectionMenu\(currentUser\)/);
  assert.doesNotMatch(dashboardNavigation, /href: "\/dashboard\/base"/);
  assert.match(dashboardNavigation, /label: "社区", href: "\/dashboard"/);
  assert.match(dashboardNavigation, /key: "my-profile", label: "我的主页", href: `\/dashboard\/members\/\$\{currentUser\.id\}`, iconKey: "user"/);
  assert.match(dashboardLayout, /aria-label="主要入口"/);
  assert.match(dashboardLayout, /aria-label=\{sidebarOpen \? "收起侧边栏" : "展开侧边栏"\}/);
  assert.doesNotMatch(dashboardLayout, /cursor-col-resize/);
  assert.doesNotMatch(dashboardHome, /DailySignalWorkspace|daily-signal/);
  assert.doesNotMatch(dashboardHome, /快捷入口|dashboard-home__shortcuts/);
  assert.doesNotMatch(dashboardHome, /\/api\/daily-signals\?year=/);
  assert.match(home, /<HomeVisualNavigation \/>/);
  assert.doesNotMatch(styles, /\.home-space-layout|\.home-space-entry/);
  assert.doesNotMatch(basePage, /BASE<br \/>01|A PLACE FOR ORDINARY DAYS|TX \/ 01/);
});

test("the homepage preserves photo proportions with a single equal-width desktop experience row", () => {
  const desktopGrid = styles.match(/@media \(min-width: 1024px\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  const tabletGrid = styles.match(/@media \(min-width: 768px\) and \(max-width: 1023px\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(desktopGrid, /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(desktopGrid, /--home-photo-height: clamp\(17\.5rem, 21vw, 20rem\)/);
  assert.match(desktopGrid, /grid-template-rows: var\(--home-photo-height\) calc\(var\(--home-photo-height\) \* 0\.85\) var\(--home-photo-height\);/);
  assert.match(tabletGrid, /grid-template-rows: var\(--home-photo-height\) repeat\(2, calc\(var\(--home-photo-height\) \* 0\.7\)\) var\(--home-photo-height\);/);
  for (const [card, placement] of [
    ["about", /grid-column: 1; grid-row: 1;/],
    ["robots", /grid-column: 2; grid-row: 1;/],
    ["join", /grid-column: 3 \/ span 2; grid-row: 1;/],
    ["events", /grid-column: 1 \/ span 2; grid-row: 3;/],
    ["history", /grid-column: 3; grid-row: 3;/],
    ["micro", /grid-column: 4; grid-row: 3;/],
    ["pixel", /grid-column: 1; grid-row: 2;/],
    ["arena", /grid-column: 2; grid-row: 2;/],
    ["community", /grid-column: 3; grid-row: 2;/],
    ["salon", /grid-column: 4; grid-row: 2;/],
  ]) {
    assert.match(desktopGrid, new RegExp(`\\.home-visual-card--${card} \\{[^}]*${placement.source}[^}]*\\}`));
  }

  assert.match(tabletGrid, /grid-template-columns: repeat\(6, minmax\(0, 1fr\)\)/);
  assert.match(tabletGrid, /--home-photo-height: clamp\(17rem, 28vw, 19rem\)/);
  for (const [card, placement] of [
    ["about", /grid-column: 1 \/ span 2; grid-row: 1;/],
    ["robots", /grid-column: 3 \/ span 2; grid-row: 1;/],
    ["join", /grid-column: 5 \/ span 2; grid-row: 1;/],
    ["events", /grid-column: 1 \/ span 2; grid-row: 4;/],
    ["history", /grid-column: 3 \/ span 2; grid-row: 4;/],
    ["micro", /grid-column: 5 \/ span 2; grid-row: 4;/],
    ["pixel", /grid-column: 1 \/ span 3; grid-row: 2;/],
    ["arena", /grid-column: 4 \/ span 3; grid-row: 2;/],
    ["community", /grid-column: 1 \/ span 3; grid-row: 3;/],
    ["salon", /grid-column: 4 \/ span 3; grid-row: 3;/],
  ]) {
    assert.match(tabletGrid, new RegExp(`\\.home-visual-card--${card} \\{[^}]*${placement.source}[^}]*\\}`));
  }

  assert.match(styles, /@media \(min-width: 640px\) \{[\s\S]*?\.home-visual-grid \{\s*--home-photo-height: 18rem;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(styles, /@media \(min-width: 768px\) and \(max-width: 1023px\)/);
  assert.match(styles, /@media \(min-width: 1024px\) \{\s*\.home-visual-grid/);
  assert.match(styles, /--home-photo-height: 16rem;/);
  assert.doesNotMatch(styles, /\.home-visual-card \{\s*min-height: 16rem;/);
  for (const card of ["about", "robots", "join", "events", "history", "micro"]) {
    assert.match(styles, new RegExp(`\\.home-visual-card--${card} > img \\{ object-position: center \\d+%; \\}`));
  }
});

test("homepage gallery renders progressive images with no sand animation", () => {
  assert.doesNotMatch(routes, /experiments\/traces-sand-reveal/);
  assert.match(homeVisualNavigation, /loading="lazy"/);
  assert.match(homeVisualNavigation, /decoding="async"/);
  assert.match(homeVisualNavigation, /srcSet=\{module\.imageSrcSet\}/);
  assert.match(homeVisualNavigation, /className="home-visual-card-preview"/);
  assert.match(homeVisualNavigation, /data-image-loaded=\{imageLoaded/);
  assert.match(homeVisualNavigation, /prefetch=\{module\.experience \? "intent" : "viewport"\}/);
  assert.doesNotMatch(homeVisualNavigation, /HomeSandRevealLayer|playbackStatus|IntersectionObserver|data-sand-phase/);
  assert.doesNotMatch(styles, /home-sand-reveal-canvas|traces-sand-preview|data-sand-mode/);
  assert.match(home, /<HomeVisualNavigation \/>/);
});

test("RightAPI remains a disclosed alumni project in the compact partner links", async () => {
  const sponsorListEnd = home.indexOf("</ul>", home.indexOf('aria-label="其他合作品牌"'));
  const recommendationStart = home.indexOf("home-alumni-recommendation", sponsorListEnd);
  assert.ok(sponsorListEnd >= 0, "missing the existing sponsor list");
  assert.ok(recommendationStart > sponsorListEnd, "the alumni recommendation must follow the sponsor wall");
  assert.match(home, /const sponsorLogos = \[/);
  assert.match(home, /aria-label="现有赞助商"[\s\S]*?sponsorLogos\.slice\(2\)\.map/);
  assert.doesNotMatch(home.match(/const sponsorLogos = \[([\s\S]*?)\n\];/)?.[1] ?? "", /RightAPI/i);
  assert.match(home, /<div className="home-partner-links"/);
  assert.match(home, /合作与支持/);
  assert.match(home, /href="https:\/\/rightapi\.ai\/register\?aff=RIGHTCODE_JLU"/);
  assert.match(home, /target="_blank"/);
  assert.match(home, /rel="noopener noreferrer"/);
  assert.match(home, /src="\/assets\/images\/Partners\/rightapi-f85e58d1\.webp" alt="" loading="lazy" decoding="async"/);
  assert.match(home, /由吉甲学长运营，提供第三方 AI 模型 API 接入服务/);
  assert.match(home, /aria-label="访问 RightAPI"/);
  assert.doesNotMatch(home, /第三方服务推荐，链接包含邀请参数/);
  const logo = await readFile(new URL("../../../../public/assets/images/Partners/rightapi-f85e58d1.webp", import.meta.url));
  assert.ok(logo.length > 1_000 && logo.length <= 12_000, "the RightAPI logo should be compact");
  assert.equal(createHash("sha256").update(logo).digest("hex").slice(0, 8), "f85e58d1");
  assert.match(styles, /\.home-alumni-recommendation__card\s*\{[\s\S]*?background:\s*var\(--theme-card\)/);
  assert.match(styles, /\.home-alumni-recommendation__card:focus-visible/);
  assert.match(styles, /@media \(max-width: 359px\)[\s\S]*?\.home-alumni-recommendation__logo[\s\S]*?\.home-alumni-recommendation__description/);
  assert.match(styles, /@media \(hover: hover\) and \(prefers-reduced-motion: no-preference\)[\s\S]*?\.home-alumni-recommendation__card:hover/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.home-alumni-recommendation__card/);
});

test("the five uploaded groups keep matching black and white SVG geometry with square source canvases", async () => {
  const groups = ["mechanical", "electrical-control", "vision", "ai", "operations"];
  for (const group of groups) {
    const [black, white, structure] = await Promise.all([
      readFile(new URL(`../../../../public/assets/images/Groups/${group}-black.svg`, import.meta.url), "utf8"),
      readFile(new URL(`../../../../public/assets/images/Groups/${group}-white.svg`, import.meta.url), "utf8"),
      readFile(new URL(`../../../../public/assets/images/Groups/${group}-structure.svg`, import.meta.url), "utf8"),
    ]);
    const geometry = (svg) => ({
      viewBox: svg.match(/viewBox="([^"]+)"/)?.[1],
      transforms: [...svg.matchAll(/transform="([^"]+)"/g)].map((match) => match[1]),
      paths: [...svg.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].map((match) => match[1]),
    });

    assert.match(black, /width="1600"[^>]*height="1600"/);
    assert.match(white, /width="1600"[^>]*height="1600"/);
    assert.match(structure, /width="1600"[^>]*height="1600"/);
    assert.match(black, /#000000/i, `${group} black variant must stay black`);
    assert.doesNotMatch(black, /#FFFFFF/i, `${group} black variant must not contain white fills`);
    assert.match(white, /#FFFFFF/i, `${group} white variant must stay white`);
    assert.doesNotMatch(white, /#000000/i, `${group} white variant must not contain black fills`);
    assert.match(structure, /<path\b/);
    assert.deepEqual(geometry(white), geometry(black), `${group} color variants must preserve vector geometry`);
    for (const svg of [black, white, structure]) {
      assert.doesNotMatch(svg, /<script\b|<foreignObject\b|href="https?:/i);
    }
  }
});

test("the about page tells a sourced team story through real photos, group marks, and public records", async () => {
  assert.match(aboutPage, /2019 年，TARS-Go 前往加拿大蒙特利尔/);
  assert.match(aboutPage, /teamHistorySources\.jlu2020Origin/);
  assert.match(aboutPage, /teamHistorySources\.jlu2019Icra/);
  assert.match(aboutPage, /teamHistorySources\.rm2022Algorithm/);
  assert.match(aboutPage, /teamHistorySources\.rm2023Hero/);
  assert.match(aboutPage, /teamHistorySources\.rm2025OpenSource/);
  assert.match(aboutPage, /teamHistorySources\.rm2026Engineering/);
  assert.match(aboutPage, /about-groups-list/);
  assert.match(aboutPage, /group\.aboutSummary/);
  assert.match(aboutPage, /about-place-grid/);
  assert.match(aboutPage, /loading="lazy" decoding="async"/);
  assert.match(aboutPage, /alt=\{photo\.alt\}/);
  assert.doesNotMatch(aboutPage, /about-team-related|about-engineering-flow|about-growth-path/);
  assert.doesNotMatch(aboutPage, /吉甲大师是平台，TARS-Go 是战队/);
  assert.doesNotMatch(aboutPage, /CoordinateSandCode|coordinateCode|解读沙粒|WGS84|data-bit/);
  assert.doesNotMatch(aboutStyles, /about-coordinate-sand/);
  assert.doesNotMatch(aboutPage, /⌖/);
  assert.match(aboutSources, /用户提供的 WGS84 坐标/);
  assert.match(aboutSources, /preparation-01\.webp/);
  assert.match(aboutSources, /不把图像本身当作地址证明/);
  assert.match(aboutSources, /不能证明这张照片拍摄于坐标所指的具体房间/);
  assert.match(aboutStyles, /:root\[data-theme="dark"\] \.about-group-mark__light/);
  assert.match(aboutStyles, /:root\[data-theme="dark"\] \.about-group-mark__dark/);
  assert.match(aboutStyles, /@media \(max-width: 639px\)/);
  assert.match(aboutStyles, /grid-template-columns:\s*repeat\(12, minmax\(0, 1fr\)\)/);
  assert.match(joinGrowthData, /memberGrowthStages/);

  const operationsMark = await readFile(new URL("../../../../public/assets/images/Groups/operations-black.svg", import.meta.url));
  assert.equal(
    createHash("sha256").update(operationsMark).digest("hex"),
    "a62b6c62a94e6141669bc6de6602cca280eeacd2975302d2762615bcb3788bf8",
    "the site must keep the latest seven-piece Operations mark, not the withdrawn old O mark",
  );

  assert.match(joinExperience, /role="tablist"/);
  assert.match(joinExperience, /role="tab"/);
  assert.match(joinExperience, /aria-selected=\{isActive\}/);
  assert.match(joinExperience, /event\.key === "ArrowRight"/);
  assert.match(joinExperience, /event\.key === "ArrowLeft"/);
  assert.match(joinExperience, /event\.key === "Home"/);
  assert.match(joinExperience, /event\.key === "End"/);
  assert.match(joinExperience, /role="tabpanel"/);
  assert.match(joinExperience, /aria-live="polite"/);
  assert.match(joinExperience, /activeGroup\.directions\.map/);
  assert.match(joinExperience, /activeGroup\.collaboration/);
  assert.match(joinExperience, /import \{ memberGrowthStages \} from "\.\.\/data\/join-growth"/);
  assert.match(joinStyles, /:root\[data-theme="dark"\] \.join-group-mark__light/);
  assert.match(joinStyles, /:root\[data-theme="dark"\] \.join-group-mark__dark/);
  assert.match(joinStyles, /@media \(prefers-reduced-motion: reduce\)/);
});

test("the 8421 BCD coordinate code is a pair of quiet decorative traces in public footers only", () => {
  assert.match(publicFooter, /<FooterCoordinateSandTrace \/>/);
  assert.match(salonShell, /<PublicFooter \/>/);
  assert.match(microSpecialty, /<PublicFooter \/>/);
  assert.match(footerCoordinateSandTrace, /encodeCoordinateBcd\(gijiaBaseCoordinate\)/);
  assert.match(footerCoordinateSandTrace, /aria-hidden="true"/);
  assert.match(footerCoordinateSandTrace, /data-bit=\{bit\}/);
  assert.match(footerCoordinateSandTrace, /getCoordinateSandVariation\(index, row\)/);
  assert.match(footerCoordinateSandTrace, /particlePositions\[bit as "0" \| "1"\]/);
  assert.match(footerCoordinateSandTrace, /bits\.slice\(index \* coordinateBcdFormat\.bitsPerDigit/);
  assert.match(footerCoordinateSandTrace, /nibbleIndex === integerDigits/);
  assert.match(footerCoordinateSandTrace, /°\{hemisphere\}/);
  assert.match(footerCoordinateSandTrace, /decorativeGrains\.map/);
  assert.doesNotMatch(footerCoordinateSandTrace, /<button|<details|<summary|解读|WGS84|125\.2852|43\.8468/);
  assert.match(footerCoordinateSandTraceStyles, /var\(--theme-accent\)/);
  assert.match(footerCoordinateSandTraceStyles, /data-bit="0"\]\s*\{\s*width:\s*6\.5px/);
  assert.match(footerCoordinateSandTraceStyles, /data-bit="1"\]\s*\{\s*width:\s*12px/);
  assert.match(footerCoordinateSandTraceStyles, /data-bit="0"\]\s*\{\s*width:\s*5\.8px/);
  assert.match(footerCoordinateSandTraceStyles, /data-bit="1"\]\s*\{\s*width:\s*10\.4px/);
  assert.match(footerCoordinateSandTraceStyles, /__nibble\s*\{\s*gap:\s*3\.5px/);
  assert.match(footerCoordinateSandTraceStyles, /__nibble\s*\{\s*gap:\s*2\.5px/);
  assert.match(footerCoordinateSandTraceStyles, /__bit\[data-bit="1"\]\s+\.footer-coordinate-sand-trace__particle/);
  assert.match(footerCoordinateSandTraceStyles, /nibble--decimal-break/);
  assert.match(footerCoordinateSandTraceStyles, /@media \(max-width: 639px\)/);
  assert.doesNotMatch(footerCoordinateSandTraceStyles, /animation|transition/);
  assert.match(styles, /\.public-footer-signature/);
});

test("the join guide shows the verified cycle and separate permanent-interest registration", async () => {
  assert.match(joinExperience, /phase: "between-cycles"/);
  assert.match(joinExperience, /cycle: "2026 纳新"/);
  assert.match(joinExperience, /本轮结果通知已基本完成；下一轮安排尚未发布/);
  assert.doesNotMatch(joinExperience, /to="\/register"/);
  assert.match(joinExperience, /正式招新开放后/);
  assert.match(joinExperience, /to="\/dashboard\/users\/registrations"/);
  assert.ok(joinExperience.includes('to="/join/interest"'));
  const joinInterestPage = await readFile(new URL("../routes/join-interest.tsx", import.meta.url), "utf8");
  assert.ok(joinInterestPage.includes("throw redirect("));
  assert.ok(joinInterestPage.includes("/api/join-interest"));
  assert.ok(joinInterestPage.includes("required disabled={saving}"));
  assert.ok(joinInterestPage.includes('<option value="" disabled>请选择意向组别</option>'));
  assert.ok(!joinInterestPage.includes("暂未确定"));
  assert.ok(joinInterestPage.includes("/dashboard/users/registrations"));
  assert.match(joinExperience, /publicRecruitmentState\.phase === "open"/);
  assert.match(joinExperience, /材料初筛/);
  assert.match(joinExperience, /确认面试/);
  assert.match(joinExperience, /查看结果/);
  assert.match(joinExperience, /正式招新开放后，使用同一账号提交当届报名/);
  assert.match(joinStyles, /grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);
  assert.match(joinStyles, /@media \(min-width: 768px\) and \(max-width: 1023px\)[\s\S]*?\.join-growth-path\s*\{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
});

test("the join guide reuses shared group facts and references existing local photography", async () => {
  const imagePaths = [...joinExperience.matchAll(/(?:src=|image:)\s*"(\/assets\/images\/[^\"]+\.webp)"/g)].map((match) => match[1]);
  assert.ok(imagePaths.length >= 5, "the join guide should remain image-led");
  assert.equal(new Set(imagePaths).size, imagePaths.length, "the featured join photos should not repeat");
  for (const imagePath of imagePaths) {
    await readFile(new URL(`../../../../public${imagePath}`, import.meta.url));
  }
  assert.match(home, /collaboration:/);
  assert.match(joinExperience, /activeGroup\.collaboration/);
});

test("the dedicated join guide only renders on its join route", () => {
  assert.match(joinRoute, /<PublicHomePage page="join"><JoinExperience groups=\{groups\} \/><\/PublicHomePage>/);
});

test("Nasi Precision partner logo is publicly listed with a local, safe SVG asset", async () => {
  const company = "长春纳丝精密机械有限公司";
  const partnerEntry = `{ name: "${company}", image: "/assets/images/Sponsors/nasi-precision.svg", caption: "长春纳丝\\n精密机械" }`;
  const logo = await readFile(new URL("../../../../public/assets/images/Sponsors/nasi-precision.svg", import.meta.url), "utf8");

  assert.equal(home.split(partnerEntry).length - 1, 1, "partner should appear exactly once");
  assert.match(home, /sponsorLogos\.slice\(0, 2\)\.map\(\(sponsor\) =>/);
  assert.match(logo, /<svg\b[^>]*viewBox="/);
  assert.match(logo, /fill="#A2002A"/);
  assert.doesNotMatch(logo, /<(?:script|foreignObject)\b|\b(?:href|xlink:href)=|\bon\w+\s*=/i);
});

test("public footer stays shared across public content pages and keeps only its essentials", () => {
  assert.match(home, /import \{ PublicFooter \}/);
  assert.match(salonShell, /import \{ PublicFooter \}/);
  assert.match(microSpecialty, /import \{ PublicFooter \}/);
  assert.doesNotMatch(salonShell, /<FooterCoordinateSandTrace \/>/);
  assert.doesNotMatch(microSpecialty, /<footer\b/);
  const footer = publicFooter;
  assert.ok(footer.includes("public-footer-main flex flex-col gap-5"));
  assert.ok(footer.includes("sm:flex-row sm:items-center sm:justify-between"));
  assert.ok(footer.includes('aria-label="TARSGO 首页"'));
  assert.ok(footer.includes('aria-label="官方社交账号"'));
  assert.ok(footer.includes("https://www.douyin.com/user/"));
  assert.ok(footer.includes("https://space.bilibili.com/488284486"));
  assert.ok(footer.includes("<FooterCoordinateSandTrace />"));
  assert.ok(footer.includes("TARSGO 战队 · 吉林大学吉甲大师双创基地"));
  assert.doesNotMatch(footer, /快速入口|关于吉甲|联系方式|请通过官方社交账号|footer-link|footer-about-heading|footer-contact-heading/);
  assert.ok(!styles.includes(".footer-link"));
  assert.ok(!styles.includes("footer-about-heading"));
  assert.ok(!styles.includes("footer-quick-links-heading"));
});

test("homepage mobile view prioritizes navigation without duplicating the desktop gallery", () => {
  assert.match(hero, /className\s*=\s*["\']public-home-hero["\']/);
  assert.match(heroStyles, /\.public-home-hero\s*\{[^}]*height: 100dvh/);
  assert.match(home, /<PublicFooter compactMobile=\{routePage === "home"\} \/>/);
  assert.match(homeVisualNavigation, /className="home-mobile-navigation[^"]*sm:hidden"/);
  assert.match(homeVisualNavigation, /homeNavigationModules\s*\.filter\(\(module\) => module\.href !== "\/about" && module\.href !== "\/join"\)/);
  assert.match(homeVisualNavigation, /module\.href === "\/robots" \? "featured" : module\.experience \? "experience" : "compact"/);
  assert.match(homeVisualNavigation, /className="hidden border-t[^"]*sm:block/);
  assert.match(styles, /@media \(max-width: 639px\) \{[\s\S]*?\.home-mobile-grid\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.home-mobile-link--featured\s*\{[^}]*grid-column: 1 \/ -1/);
  assert.match(styles, /\.home-sponsor-matrix\s*\{[^}]*display: grid;/);
  assert.ok(styles.includes(".public-site-footer--compact .public-footer-main"));
});

test("opening leaves the public header available and offers a visible shortcut to both topic layouts", () => {
  assert.match(home, /<Navbar>\s*<PublicLinks \/>\s*<\/Navbar>/);
  assert.match(homeVisualNavigation, /popoverTarget="public-topics"/);
  assert.doesNotMatch(heroStyles, /:has\(\.imprint-skip\)[^{]*nav|\.imprint-skip:not\(:focus-visible\)/);
  assert.match(hero, /className="imprint-skip" onClick=\{skipToTopics\}/);
  assert.match(hero, /getElementById\("home-topics"\)[\s\S]*?scrollIntoView/);
  assert.match(home, /id="home-topics" tabIndex=\{-1\}>\s*<HomeVisualNavigation \/>/);
});
