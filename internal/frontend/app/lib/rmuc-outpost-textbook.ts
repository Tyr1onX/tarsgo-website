// The textbook owns the learning content; the scene owns all simulation state.
// Verified against RMUC 2027 Chinese rulebook V1.0.0 (2026-10-15).
export const RULEBOOK_VERSION="V1.0.0 · 2026-10-15";
const PDF="https://bbs-web-static.robomaster.com/451e5737ba5d4463909a3013456a4e551792055647969/RoboMaster%202027%20%E6%9C%BA%E7%94%B2%E5%A4%A7%E5%B8%88%E8%B6%85%E7%BA%A7%E5%AF%B9%E6%8A%97%E8%B5%9B%E6%AF%94%E8%B5%9B%E8%A7%84%E5%88%99%E6%89%8B%E5%86%8CV1.0.0%EF%BC%8820261015%EF%BC%89.pdf";
export const rulePage=(page:number)=>PDF+"#page="+(page+1);
export const OUTPOST_FIGURES={
  "figure-5-23":{name:"图5-23 · 战场增益点分布示意图",page:102},
  "table-5-20":{name:"表5-20 · 阵地与控制关系",page:96},
  "table-5-21":{name:"表5-21 · 阵地控制状态转化机制",page:96},
  "figure-4-34":{name:"图4-34 · 前哨站示意图",page:56},
} as const;
export const OUTPOST_RULES={
  structure:{clause:"§4.3.2.4",page:56,text:"前哨站放置于前哨站底座上，由前哨站主体、3块前哨站装甲模块、飞镖检测模块组成。飞镖检测模块示意图请参阅“图 4-13 飞镖检测模块示意图”。前哨站增益点位于前哨站四周，具体位置如下图所示。"},
  composition:{clause:"§5.6.2 表5-20",page:96,text:"双方各拥有两个阵地：前哨阵地与基地阵地，阵地的控制状态又分为临时控制与完全控制。"},
  initial:{clause:"§5.6.2",page:96,text:"比赛开始时，双方均完全控制己方的基地阵地与前哨阵地。"},
  detection:{clause:"§5.6.4.1",page:102,text:"战场增益点均铺设场地交互模块卡，场地交互模块卡可能存在死区，参赛队伍需自行调整适应。"},
  expiry:{clause:"§5.6.4.1",page:102,text:"场地交互模块的检测可能存在延迟，机器人的激活状态的失效均有2秒延迟。"},
  central:{clause:"§5.6.4.4",page:105,text:"重装、步兵、哨兵机器人均可激活中央高地增益点。不相连的中央高地增益点激活关系相互独立，且其场地交互模块卡铺设范围与两处地形跨越增益点（高地）的较高处一致。同一方的多台机器人可同时激活中央高地增益点。若一方机器人激活中央高地增益点，另一方机器人无法同时激活。"},
  outpost:{clause:"§5.6.4.6",page:106,text:"所有地面机器人均可激活前哨站增益点，双方的多台机器人可同时激活前哨站增益点。"},
  capture:{clause:"§5.6.2 表5-21",page:96,text:"将对方完全控制的阵地转化为己方临时控制的阵地\n己方连续激活构成该阵地的任一增益点5s"},
  rollback:{clause:"§5.6.2 表5-21",page:96,text:"若连续激活未满5s后不再激活，占领进度会均匀倒退（倒退的速度与增速一致），而不是归零；"},
  contest:{clause:"§5.6.2 表5-21",page:96,text:"当双方激活同一阵地内的增益点，占领进度的变化暂停，直到该阵地内增益点仅剩余一方机器人激活。"},
  recovery:{clause:"§5.6.2 表5-21",page:96,text:"将对方临时控制的阵地转化为己方完全控制的阵地\n对方机器人不激活构成阵地的任一增益点连续5s"},
  defense:{clause:"§5.6.4.4",page:105,text:"激活中央高地增益点的机器人获得25%防御增益。"},
  healing:{clause:"§5.6.4.6",page:106,text:"在己方完全控制的前哨阵地，激活前哨站增益点的己方机器人可以兑换允许发弹量、回血、解除“虚弱”及其对应的无敌状态。"},
  protection:{clause:"§5.6.1",page:94,text:"当红方前哨阵地被红方完全控制（蓝方同理），红方基地获得100%防御增益，否则基地失去该100%防御增益。"},
  hp:{clause:"§5.6.1",page:94,text:"基地血量为10000，前哨站血量为1000。"},
  rebuild:{clause:"§5.6.1",page:94,text:"当前哨阵地通过前哨站被击毁的方式由一方完全控制转化为另一方完全控制时，前哨站将被“重建”为另一方拥有的前哨站，恢复存活状态并具有500点血量。"},
  destroy:{clause:"§5.6.2 表5-21",page:96,text:"将对方完全控制的前哨阵地转化为对方临时控制的前哨阵地\n击毁阵地上的前哨站"},
  convert:{clause:"§5.6.2 表5-21",page:96,text:"将己方临时控制的前哨阵地转化为己方完全控制的前哨阵地\n击毁阵地上的前哨站"},
  rotation:{clause:"§5.6.1",page:96,text:"停止旋转后的前哨站装甲在当局不会再次旋转。"},
} as const;
export type OutpostRule=keyof typeof OUTPOST_RULES;
export const OUTPOST_FAQ={67:800986786,85:800986804,88:800986807,121:800986840,188:800986907,192:800986911,208:800986927,416:802369166,443:802769780} as const;
export const faqUrl=(id:keyof typeof OUTPOST_FAQ)=>"https://qingflow.com/appView/g79clgn1kk02/shareView/g79clh9dkk02?applyId="+OUTPOST_FAQ[id];

export const OUTPOST_SECTIONS = [
  { title:"认识前哨阵地", points:[
    {id:"field",title:"前哨站与中央高地",definition:"前哨阵地是一个逻辑控制单位，不是一座建筑。每方各有一处前哨阵地，由前哨站增益点和同侧中央高地增益点组成。两处地理位置分离，却共享同一套控制状态。开局红蓝双方分别完全控制自己的前哨阵地。",
      condition:"双方地面机器人可激活前哨站增益点；重装、步兵、哨兵可以激活中央高地增益点。是否有效以裁判检测为准。",
      effect:"在同一阵地的任意一个增益点发生有效激活，都可能参与该阵地的控制转换。",
      misconception:"前哨站建筑、前哨站增益点、前哨阵地并不是同一对象。无需同时踩住两处增益点才能占领。",
      observe:"识别场地中两处蓝色半透明区域及前哨站实体，观察两个步兵分别到达不同的增益点。",
      operation:"点击播放。观察红方进入中央高地、蓝方进入前哨站区域；对照下方有效激活与阵地状态。可暂停辨认位置。",
      rules:["composition","initial","structure","central","outpost"],faq:[121],figures:["table-5-20","figure-4-34","figure-5-23"]},
    {id:"activation",title:"有效激活与失效延迟",definition:"区域接触是位置进入检测范围；有效激活则是裁判确认机器人满足该增益点的激活条件。实赛由场地交互模块检测，仿真使用 CAD 几何区域近似。",
      condition:"机器人必须满足对应增益点的资格及检测要求。中央高地同一点不能由对立双方同时激活；前哨站增益点允许双方多台机器人同时激活。",
      effect:"离开检测范围后，已激活状态有 2 秒失效延迟。控制机制读取的是有效激活状态，不是简单的几何位置。",
      misconception:"离开边界不等于立即失去激活；实际交互卡可能有死区，进入视觉范围也不保证检测成功。",
      observe:"比较红方步兵的几何接触和有效激活：进入时两者变化，离开后有效激活仍短暂保留。",
      operation:"播放后观察红方驶入中央高地再离开。暂停在离开边界后的延迟期间，对比两个实时字段，继续播放直至失效。",
      rules:["detection","expiry","central","outpost"],faq:[],figures:["figure-5-23"]},
    {id:"benefit",title:"增益效果与控制资格",definition:"激活增益点、获得机器人增益以及拥有阵地控制权是不同的判定。前哨阵地完全控制方与前哨站建筑归属也不是同一个字段。",
      condition:"有效激活中央高地的机器人获得 25% 防御增益；激活己方完全控制阵地对应前哨站增益点的己方机器人可回血、兑换允许发弹量及解除虚弱。具体回血另受后勤系数等条件影响。",
      effect:"本演示蓝方步兵以受损血量开始，在己方完全控制的前哨站实际回血；红方步兵在中央高地获得防御增益。",
      misconception:"增益效果被禁用不代表区域无法有效激活或争夺。敌方踩上前哨站增益点，也不自动获得回血权限。",
      observe:"观察蓝方生命值实际变化及红方中央高地防御状态，与双方有效激活、当前控制权进行对比。",
      operation:"点击播放，等待双方到达各自目标点；对照实时状态。蓝方初始受损是演示预设，回血由裁判计算。",
      rules:["defense","healing"],faq:[188,208],figures:[]},
  ]},
  {title:"控制权的转换",points:[
    {id:"capture",title:"取得临时控制",definition:"临时控制是阵地的一种控制状态。进攻方无需先击毁前哨站，就能通过增益点改变对方完全控制的阵地。",
      condition:"在无对方有效激活干扰时，进攻方连续有效激活该阵地内任一增益点，累计满 5 秒。期间条件不满足时，按争夺与回退规则处理。",
      effect:"阵地从蓝方完全控制转为红方临时控制；蓝方不再完全控制自己的前哨阵地，其基地失去对应的 100% 防御增益。",
      misconception:"取得临时控制不意味着前哨站被摧毁，也不意味着前哨站属于红方。建筑可以仍然是蓝方、1000 HP。",
      observe:"关注 0–5 秒占领进度、阵地控制方及建筑归属。完成时进度归零是状态转换，不是失败。",
      operation:"播放红方单独进入中央高地的过程，等进度满 5 秒后比较控制状态和前哨站血量。",
      rules:["capture","protection"],faq:[67,85,121],figures:["table-5-21"]},
    {id:"contest",title:"双方争夺、暂停与回退",definition:"争夺发生在双方都有效激活同一阵地内的增益点时。它是阵地级别的判定，并不要求机器人进入同一个物理区域。",
      condition:"双方激活时进度暂停；未满 5 秒的占领在进攻方失去有效激活后，若条件不再满足，按原速回退。离开后仍有 2 秒激活失效延迟。",
      effect:"暂停保留已有进度；回退逐步减少进度，不直接清零。若争夺解除后进攻方仍有效激活，则可继续累积。",
      misconception:"发生交火不等于发生争夺，击中机器人也不会直接改变控制权；只看站位而忽略有效激活会误判计时。",
      observe:"红方先积累进度，蓝方进入另一处增益点后进度冻结，随后红方撤离，等待其激活失效后进度回退。",
      operation:"播放，在双方激活时暂停读取进度，再继续观察红方撤离后的等速回退。",
      rules:["capture","contest","expiry","rollback"],faq:[121],figures:["table-5-21"]},
    {id:"recovery",title:"恢复完全控制",definition:"临时控制并不是永久占领。临时控制方放弃对阵地的有效激活后，另一方可恢复完全控制。",
      condition:"临时控制方连续 5 秒不再激活该阵地内任一增益点。计时依据激活失效而非驶出视觉边界；恢复方不需要到场。",
      effect:"本例红方先取得临时控制，然后撤离；蓝方恢复完全控制，未击毁的前哨站始终归蓝方。",
      misconception:"不是必须由蓝方重新踩点才能恢复，也不是一离开就立即恢复。失效延迟与控制转换计时必须分开。",
      observe:"观察红方临时控制、红方有效激活失效、恢复进度增长以及蓝方完全控制四种状态。",
      operation:"播放完整恢复情境。蓝方不移动到增益点，验证不需要恢复方到场。",
      rules:["recovery","expiry"],faq:[],figures:["table-5-21"]},
  ]},
  {title:"建筑归属与综合实践",points:[
    {id:"building",title:"前哨站击毁与重建",definition:"前哨站是具有独立生命值与所有方的比赛建筑，初始血量为 1000。建筑归属不能由阵地的临时控制方推导。",
      condition:"完全控制阵地上的前哨站被击毁时，原控制方变为临时控制；若进攻方已经临时控制该阵地，击毁可直接转换为进攻方完全控制。被毁前哨站随阵地转为另一方完全控制而重建。",
      effect:"击毁后的前哨血量为 0；满足重建条件时以 500 HP 重建并改变建筑归属。本局首次被击毁后停止旋转，不再恢复旋转。",
      misconception:"击毁本身不必然立即重建；仅取得临时控制也不会改变建筑归属。重建血量不是初始的 1000。",
      observe:"比较建筑 1000→0→500 HP、原方临时控制到另一方完全控制，以及建筑所有方的变化。",
      operation:"播放。此例向现有虚拟裁判提交合格的前哨命中检测，演示规则结算，不模拟实际射击过程；等待原控制方不再激活后的重建。",
      rules:["hp","destroy","convert","rebuild","rotation"],faq:[88,192,416,443],figures:["table-5-21","figure-4-34"]},
    {id:"practice",title:"自主完成占领与恢复",definition:"将有效激活、临时控制、撤离与完全控制恢复组合成一次独立练习。学习目标是能解释控制状态为何改变，而不是只让机器人移动。",
      condition:"接管红方步兵，在中央高地保持有效激活直至取得临时控制，再撤离阵地并等待恢复。",
      effect:"完成由原裁判实际判定的红方临时控制与蓝方完全控制恢复，记录既有课程完成进度。",
      misconception:"无需开火，也不需要击毁前哨站。成功不代表完成了所有前哨规则学习。",
      observe:"分别读出有效激活方、控制方、控制进度和建筑归属；说明为何撤离后不会立即恢复。",
      operation:"点击接管练习，WASD 或触控摇杆移动，沿金色标记进入区域，完成占领后撤离。可暂停继续或重新练习。",
      rules:["capture","contest","rollback","expiry","recovery"],faq:[],figures:["table-5-21"]},
  ]},
] as const;
export type OutpostTopic = typeof OUTPOST_SECTIONS[number]["points"][number]["id"];
export const OUTPOST_POINTS = OUTPOST_SECTIONS.flatMap((section,index)=>section.points.map((point,i)=>({...point,section:section.title,number:`4.${index+1}.${i+1}`})));
