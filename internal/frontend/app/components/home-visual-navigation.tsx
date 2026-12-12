import { Link } from "react-router";

const projects = [
  { title: "战场模拟", detail: "进入 RMUC 2027 三维赛场", href: "/pixel-jijia/arena" },
  { title: "像素吉甲", detail: "漫游吉甲小镇", href: "/pixel-jijia" },
  { title: "设计实验室", detail: "探索战队的视觉设计", href: "/design-lab" },
  { title: "吉甲社区", detail: "与队员交流", href: "/dashboard" },
  { title: "校内赛", detail: "组队参赛", href: "/campus-competition" },
  { title: "AI 沙龙", detail: "一起动手做项目", href: "/programs/ai-salon" },
  {
    title: "低空微专业",
    detail: "低空智能感知与控制",
    href: "/micro-specialties/low-altitude-intelligent-sensing-control",
  },
];

function StoryLink({ to, children }: { to: string; children: string }) {
  return (
    <Link className="story-link" to={to} prefetch="intent">
      {children}
      <span aria-hidden="true">↗</span>
    </Link>
  );
}

export function HomeVisualNavigation() {
  return (
    <main id="home-navigation" className="home-story">
      <section className="story-work">
        <div className="public-home-container">
          <div className="story-copy">
            <h2>
              一台步兵的
              <br />
              诞生
            </h2>
            <p>
              在吉林大学，机械组为底盘留出走线的空间，电控组接上电机，视觉和 AI
              组一起调试感知与决策。等到整车第一次跑起来，运营组的镜头也已经架好。
            </p>
            <StoryLink to="/robots">机器人展示</StoryLink>
          </div>
          <figure>
            <svg aria-hidden="true" viewBox="-400 -210 800 420">
              <defs>
                <path
                  id="lake-rim"
                  d="M-330 0C-313 -94 -164 -74 -69 -127S100 -162 162 -122S366 -76 333 13S250 92 114 124S-86 186 -180 107S-344 87 -330 0Z"
                />
              </defs>
              {Array.from({ length: 32 }, (_, i) => (
                <use
                  key={i}
                  href="#lake-rim"
                  transform={`rotate(${i * 0.9 - 16}) scale(${1.28 - i * 0.023})`}
                />
              ))}
            </svg>
            <img
              loading="lazy"
              decoding="async"
              alt="吉甲大师 2026 赛季 04 号步兵机器人"
              src="/assets/images/Robot/2026/infantry-04-1440.webp"
              srcSet="/assets/images/Robot/2026/infantry-04-720.webp 720w, /assets/images/Robot/2026/infantry-04-1440.webp 1440w, /assets/images/Robot/2026/infantry-04-2400.webp 2400w"
              sizes="(max-width: 700px) 100vw, 55vw"
            />
            <figcaption>
              04 号步兵 <span>2026</span>
            </figcaption>
          </figure>
        </div>
      </section>
      <section className="story-people public-home-container">
        <div>
          <figure className="story-photo">
            <img
              loading="lazy"
              decoding="async"
              src="/assets/images/ContestMoment/contest-moment-04.webp"
              alt="赛场旁，队员围在 03 号步兵机器人两侧调试"
            />
          </figure>
          <div className="story-copy">
            <h2>把后背交给队友</h2>
            <p>
              操作手戴上耳机，场边的队员俯身做最后一次检查。从工作台到操作间，一台机器人把所有人连在了一起。
            </p>
            <StoryLink to="/about">认识吉甲</StoryLink>
          </div>
        </div>
        <figure className="story-photo">
          <img
            loading="lazy"
            decoding="async"
            src="/assets/images/ContestMoment/contest-moment-08.webp"
            alt="戴着耳机的队员专注于操作台前的屏幕"
          />
        </figure>
      </section>
      <section className="story-record">
        <div className="public-home-container">
          <div className="story-copy">
            <h2>从长春出发</h2>
            <p>
              2018 年底，吉甲大师在吉林大学组队。次年，队员带着机器人前往蒙特利尔，参加 ICRA RoboMaster
              人工智能挑战赛。
            </p>
            <StoryLink to="/team-history">团队历程</StoryLink>
          </div>
          <div className="story-results">
            <p>
              <time>2024</time>首次进入 RoboMaster 全国总决赛
            </p>
            <p>
              <time>2025</time>RoboMaster 全国二等奖
            </p>
            <p>
              <time>2025</time>步兵机器人组竞技奖二等奖
            </p>
            <StoryLink to="/events-and-honors">赛事与荣誉</StoryLink>
          </div>
        </div>
        <figure className="story-photo">
          <img
            loading="lazy"
            decoding="async"
            src="/assets/images/Milestone/2024-national-competition.webp"
            alt="2024 年 RoboMaster 赛场上，吉甲大师队员与机器人合影"
          />
        </figure>
      </section>
      <section className="story-explore public-home-container">
        <header>
          <h2>赛场之外</h2>
          <figure className="story-photo">
            <img
              loading="lazy"
              decoding="async"
              src="/assets/images/Daily/daily-02.webp"
              alt="队员俯身在图纸旁讨论方案"
            />
          </figure>
        </header>
        <nav aria-label="吉甲专题导航">
          {projects.map(({ href, title, detail }) => (
            <Link key={href} to={href} prefetch="intent">
              <strong>{title}</strong>
              <span>{detail}</span>
              <span aria-hidden="true">↗</span>
            </Link>
          ))}
        </nav>
      </section>
      <section className="story-join">
        <figure className="story-photo">
          <img
            loading="lazy"
            decoding="async"
            src="/assets/images/Daily/daily-07.webp"
            alt="队员们围坐在工作台前，交流机器人装配细节"
          />
        </figure>
        <div className="public-home-container">
          <div className="story-copy">
            <p>源于自然，成于规律，归于创造。</p>
            <h2>
              下一台，
              <br />
              一起造。
            </h2>
            <p>
              从第一次组内训练，到和队友一起上场。
              <br />
              机械、电控、视觉、AI、运营，选一个方向，从这里开始。
            </p>
            <StoryLink to="/join">加入吉甲</StoryLink>
          </div>
        </div>
      </section>
    </main>
  );
}
