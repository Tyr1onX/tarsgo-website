// Real login UI, persistent WebGL world, real referee and MariaDB.
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {ROBOT_APPEARANCE_ASSETS} from "../../internal/frontend/app/lib/rmuc-infantry-appearance-assets.ts";
export async function testRMUCWorld({origin,command,evaluate,until,screenshot,checkpoint}){
  const arena="/pixel-jijia/arena",endpoint="/api/rmuc-academy/progress";
  const expected={courseId:"guided-territory",version:1,completed:true,position:1};
  const basicExpected={courseId:"basic-control",version:1,completed:true,position:1};
  const resourceExpected={courseId:"resource-cycle",version:1,completed:true,position:1};
  const selector="main[data-world-mode]";
  const state=()=>evaluate('({...document.querySelector("main[data-world-mode]")?.dataset})');
  async function wait(expression,label,ms=30000){
    const started=performance.now();
    try{return await until(async()=>{try{return await evaluate(expression);}catch(error){if(/context.*(destroyed|not found)|Cannot find context/i.test(String(error)))return false;throw error;}},label,ms);}
    finally{const elapsed=performance.now()-started;if(elapsed>=1000)console.log("RMUC wait",JSON.stringify({label,ms:Math.round(elapsed)}));}
  }
  const loadTimings='({measures:performance.getEntriesByType("measure").filter(e=>e.name.startsWith("arena:")).map(e=>({name:e.name,ms:e.duration,start:e.startTime})),assets:performance.getEntriesByType("resource").filter(e=>e.name.includes(".glb.gz")).map(e=>({name:new URL(e.name).pathname,ms:e.duration,start:e.startTime,transfer:e.transferSize,encoded:e.encodedBodySize,decoded:e.decodedBodySize}))})';
  async function ready(measure=false){
    const result=await wait('document.querySelector(".rmul3d-canvas")?.dataset.ready==="true"&&document.querySelector("main[data-world-mode]")?.dataset.worldMode==="explore"&&!!document.querySelector("canvas")'+(measure?"&&"+loadTimings:""),"first-person world",90000);
    if(measure)console.log("RMUC load",JSON.stringify(result));
    return result;
  }
  async function click(selector,text=null){
    // A visible target needs no scroll. In the sticky textbook column,
    // centering it unnecessarily moves the viewport before CDP mouse input.
    const box=await wait(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>!e.disabled&&e.getClientRects().length&&(${JSON.stringify(text)}===null||e.innerText.includes(${JSON.stringify(text)})));if(!el)return null;const point=()=>{const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return el.contains(document.elementFromPoint(x,y))?{x,y}:null};const before=window.scrollY;let box=point();if(!box){el.scrollIntoView({behavior:"instant",block:"center",inline:"nearest"});box=point();}if(box)window.__qaRecordPointer({type:"sample",selector:${JSON.stringify(selector)},command:el.dataset.worldCommand??null,...box,before});return box})()`,"click "+(text??selector));
    for(const type of ["mousePressed","mouseReleased"])await command("Input.dispatchMouseEvent",{type,...box,button:"left",clickCount:1});
  }
  async function fill(selector,value){
    await click(selector);
    for(const type of ["keyDown","keyUp"])await command("Input.dispatchKeyEvent",{type,key:"a",code:"KeyA",modifiers:2,windowsVirtualKeyCode:65});
    await command("Input.insertText",{text:value});
    await wait(`document.querySelector(${JSON.stringify(selector)})?.value===${JSON.stringify(value)}`,"field ready");
  }
  const targets='(()=>{const canvas=document.querySelector("canvas"),r=canvas.getBoundingClientRect(),result=JSON.parse(canvas.dataset.worldTargets||"{}");for(const b of document.querySelectorAll("button[data-world-command]:not(:disabled)")){const q=b.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2;if(q.width&&q.height&&b.contains(document.elementFromPoint(x,y)))result[b.dataset.worldCommand]=[(x-r.x)/r.width,(y-r.y)/r.height];}return result})()';
  async function targetPoint(id){
    return wait(`(()=>{const pt=${targets}[${JSON.stringify(id)}];if(!pt)return null;const r=document.querySelector("canvas").getBoundingClientRect();return {x:r.x+r.width*pt[0],y:r.y+r.height*pt[1]}})()`,"visible entity "+id);
  }
  async function hit(id){
    const point=await targetPoint(id);
    for(const type of ["mousePressed","mouseReleased"])await command("Input.dispatchMouseEvent",{type,...point,button:"left",clickCount:1});
  }
  async function key(k,type="keyDown"){await command("Input.dispatchKeyEvent",{type,key:k,code:k==="Escape"?"Escape":"Key"+k.toUpperCase(),windowsVirtualKeyCode:k==="Escape"?27:k.toUpperCase().charCodeAt(0),timestamp:Date.now()/1000});}
  async function press(k){await key(k);await key(k,"keyUp");}
  const traceExpression='JSON.parse(document.querySelector("canvas").dataset.territoryTrace)';
  const trace=()=>evaluate(traceExpression);
  // A real player moves in short bursts, then checks position. Sending keyup
  // independently of a DOM progress poll prevents a slow frame extending a hold.
  async function moveToward(goalName,arrived,label){
    const deadline=Date.now()+30000;
    for(let i=0;i<16&&Date.now()<deadline;i++){
      const before=await trace();
      if(arrived(before))return;
      const goal=before[goalName],p=before.red.p,yaw=before.look.yaw;
      const projection=(goal[0]-p[0])*(-Math.sin(yaw))+(goal[2]-p[2])*(-Math.cos(yaw));
      const k=projection>=0?"w":"s",serial=before.lastKey?.serial??0;
      const down=key(k);
      await delay(Math.min(350,Math.max(180,Math.abs(projection)/2.6*1000)));
      await Promise.all([down,key(k,"keyUp")]);
      const after=await wait(`(()=>{const q=${traceExpression};return q.lastKey?.serial>${serial}&&!q.lastKey.pressed&&q.lastKey.key===${JSON.stringify("Key"+k.toUpperCase())}&&!q.pendingInput.length&&q.red.speed===0?q:null})()`,"released "+label,Math.max(1,deadline-Date.now()));
      console.log("RMUC input",label,JSON.stringify({before:before.red.p,after:after.red.p,key:after.lastKey,elapsed:after.elapsed,debt:after.debt,zones:after.red.zones}));
      if(arrived(after))return;
    }
    throw Error("Timed out: "+label+" "+JSON.stringify(await trace()));
  }
  const rememberWorld=()=>evaluate('window.__qaCanvas=document.querySelector("canvas");window.__qaGL=__qaCanvas.getContext("webgl2");window.__qaRenderer=__qaCanvas.__qaRenderer;true');
  async function sameWorld(){
    // All identity and resource assertions describe one browser observation.
    // Avoid seven sequential CDP round trips while the real renderer is busy.
    const sample=await evaluate('(()=>{const canvas=document.querySelector("canvas"),measures=performance.getEntriesByType("measure"),trace=JSON.parse(canvas.dataset.simTrace||"{}");return {same:!!(window.__qaRenderer&&window.__qaRenderer===canvas.__qaRenderer&&window.__qaCanvas===canvas&&window.__qaGL===canvas.getContext("webgl2")&&document.querySelectorAll("canvas").length===1),initializations:performance.getEntriesByName("arena:initialize").length,parses:measures.filter(e=>e.name.startsWith("arena:parse:")).length,requests:performance.getEntriesByType("resource").filter(e=>e.name.includes(".glb.gz")).length,instances:canvas.dataset.cadInfantryInstances,infantry:["03","04"].map(id=>measures.filter(e=>e.name.startsWith("arena:parse:infantry-"+id+"-")).length),rendering:{frames:trace.frames,frameMs:trace.frameMs,drawCalls:canvas.dataset.drawCalls}}})()');
    assert.equal(sample.same,true);
    assert.equal(sample.initializations,1);
    assert.equal(sample.parses,4+ROBOT_APPEARANCE_ASSETS.length);
    assert.equal(sample.requests,4+ROBOT_APPEARANCE_ASSETS.length);
    assert.equal(sample.instances,"4");
    for(const parses of sample.infantry)assert.equal(parses,1);
    console.log("RMUC rendering",JSON.stringify(sample.rendering));
  }
  const account=()=>evaluate('fetch("/api/me",{cache:"no-store"}).then(async r=>({status:r.status,user:r.ok?(await r.json()).data?.user:null}))');
  const read=()=>evaluate(`fetch(${JSON.stringify(endpoint)},{cache:"no-store"}).then(async r=>({status:r.status,rows:r.ok?(await r.json()).data:null}))`);
  async function rows(){
    const response=await read();assert.equal(response.status,200,"authenticated progress GET");
    assert.ok(Array.isArray(response.rows));
    return response.rows.map(({courseId,version,completed,position})=>({courseId,version,completed,position})).sort((a,b)=>a.courseId.localeCompare(b.courseId));
  }
  async function login(email,password){
    checkpoint("login-ui");
    await command("Page.navigate",{url:origin+"/login?redirect="+encodeURIComponent(arena)});
    await wait('location.pathname==="/login"&&document.readyState==="complete"&&!!document.querySelector("form.auth-form #password")',"real login form");
    await fill("#email",email);
    await fill("#password",password);
    await click('form.auth-form button[type="submit"]');
    await wait(`location.pathname===${JSON.stringify(arena)}`,"login redirect to arena");
    const session=await account();
    assert.equal(session.status,200);
    assert.equal(session.user.email,email);
    assert.ok(session.user.id);
    checkpoint("login-arena-ready");
    await ready(true);
    checkpoint("authenticated");
    return session.user.id;
  }
  async function logout(){
    checkpoint("logout");
    // The full-screen arena has no account menu. Use the public site's actual logout control.
    await command("Page.navigate",{url:origin+"/"});
    await wait('document.querySelector("#hero")?.dataset.phase==="home"',"returning member enters homepage without intro");
    assert.equal(await evaluate('document.querySelectorAll(".imprint-scroll,.imprint-skip").length'),0);
    await click(".navbar-profile-button");
    // Wait for the real menu to finish initializing. Activate its DOM button
    // rather than relying on synthetic coordinate/keyboard timing during layout.
    await wait('!!document.querySelector(".navbar-user-menu .account-session-choices__add")',"account menu initialized");
    assert.equal(await evaluate(`(()=>{const button=document.querySelector(".navbar-user-menu button.account-menu-action--logout");if(!button||button.disabled||!button.getClientRects().length)return false;let activated=false;button.addEventListener("click",()=>{activated=true;},{once:true});button.click();return activated;})()`),true,"actual logout button click dispatched");
    console.log("RMUC: actual logout button click dispatched.");
    await wait('location.pathname==="/login"&&!!document.querySelector("form.auth-form")',"logout returns to login");
    assert.equal((await read()).status,401,"server rejected logged-out progress read");
  }
  try{
    await command("Page.addScriptToEvaluateOnNewDocument",{source:`window.__rmucQA=true;
      window.__qaPointerTrace=[];
      window.__qaRecordPointer=entry=>{
        const trace=window.__qaPointerTrace;
        trace.push({...entry,scroll:window.scrollY,time:performance.now()});
        if(trace.length>48)trace.shift();
      };
      for(const type of ["pointerdown","pointerup","click"])document.addEventListener(type,event=>{
        const target=event.target;
        window.__qaRecordPointer({type,command:target.closest?.("[data-world-command]")?.dataset.worldCommand??null,target:target.tagName,x:event.clientX,y:event.clientY});
      },true);
      const nativeRAF=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=callback=>nativeRAF(function present(time){
        if(window.__qaHoldWorldFrame){nativeRAF(present);return;}
        callback(time);
      });`});
    const passwordA=process.env.TARSGO_TEST_USER_PASSWORD,passwordB=process.env.TARSGO_TEST_ADMIN_PASSWORD;
    assert.ok(passwordA&&passwordB,"synthetic acceptance accounts required");
    const suite=process.env.TARSGO_RMUC_SUITE;
    assert.ok(["core","territory","resource"].includes(suite),"explicit RMUC acceptance suite required");
    console.log("RMUC suite",suite);
    const userA=await login("test-user@tarsgo.test",passwordA);
    if(suite==="resource"){
      checkpoint("resource-initialization");
      // The preceding core and territory suites completed the real practices.
      // Their persistent progress must remain intact in a fresh browser.
      assert.deepEqual(await rows(),[basicExpected,expected]);
      await rememberWorld();
      await hit("territory");await click('button[data-chapter="3"]');
      const expression='JSON.parse(document.querySelector("canvas").dataset.basicTrace)',sample=()=>evaluate(expression);
      const topics=["resource-health","resource-supply","resource-revive","resource-coins","resource-ammo","resource-heat","resource-power","resource-xp","resource-performance"];
      for(const topic of topics){
        checkpoint(topic);
        if(topic!==topics[0])await click('button[data-topic="'+topic+'"]');
        await wait('document.querySelector("main").dataset.teachingTopic==='+JSON.stringify(topic),"resource page "+topic);
        await sameWorld();
        await click('button[data-world-command="resume"]');
        await wait('document.querySelector("main").dataset.teachingFinished==="true"',"resource demo "+topic,120000);
        assert.equal(await evaluate('document.querySelector(".rmuc-textbook-practice").innerText'),"演示结束");
        const d=await sample(),r=d.resources,bot=r.robot;
        if(topic==="resource-health"){assert.equal(bot.hp,0);assert.equal(r.received,50);}
        if(topic==="resource-supply"){assert.ok(r.healed>0);assert.equal(bot.hp,80+r.healed);assert.equal(r.logistics,.75);assert.equal(r.supply,false);}
        if(topic==="resource-revive"){assert.equal(bot.paidRevives,1);assert.equal(bot.hp,bot.maxHp);assert.ok(r.healed>0);assert.ok(await evaluate('document.querySelector("canvas").__qaEvents.filter(e=>e.type==="robot-revived"&&e.robot==="red-2027-infantry-03").length>=2'));}
        if(topic==="resource-coins"){assert.equal(r.coins,750);assert.equal(r.credited,100);}
        if(topic==="resource-ammo"){assert.equal(r.credited,110);assert.equal(bot.ammo,109);assert.equal(r.coins,640);assert.ok(d.hit>0);}
        if(topic==="resource-heat"){assert.ok(r.history.some(p=>p.heat>p.limit));assert.equal(bot.heat,0);assert.equal(bot.thermalLock,false);assert.ok(bot.ammo<30);}
        if(topic==="resource-power"){assert.ok(await evaluate('document.querySelector("canvas").__qaEvents.some(e=>e.type==="power-off"&&e.robot==="red-2027-infantry-03")'));assert.ok(bot.powerLockUntil>0&&bot.powerLockUntil<d.elapsed);}
        if(topic==="resource-xp"){assert.ok(d.hit>0&&bot.xp>=550&&bot.maxHp>200);}
        if(topic==="resource-performance"){assert.equal(r.cap,5);assert.equal(r.profiles.length,2);assert.equal(r.profiles[0].hp,200);assert.equal(r.profiles[1].hp,150);}
        await screenshot(topic);
      }
      assert.deepEqual(await rows(),[basicExpected,expected],"demonstrations never save completion");
      checkpoint("resource-practice");
      await click('button[data-topic="resource-practice"]');await click('button[data-world-command="basicTry"]');await click('button[data-world-command="take"]');
      await wait(expression+'.driving==="red-2027-infantry-03"',"resource takeover");
      const rect=await evaluate('(()=>{const e=document.querySelector("canvas");e.scrollIntoView({block:"center",behavior:"instant"});const r=e.getBoundingClientRect();return {x:r.x+r.width*.63,y:r.y+r.height*.4}})()');
      const before=await sample(),aim=await evaluate('document.querySelector("canvas").__qaBasicAim');assert.ok(aim);
      const dx=Math.round(Math.atan2(Math.sin(before.look.yaw-aim.yaw),Math.cos(before.look.yaw-aim.yaw))/.0035),dy=Math.round((before.look.pitch-aim.pitch)/.0035);
      await command("Input.dispatchMouseEvent",{type:"mouseMoved",...rect});
      await command("Input.dispatchMouseEvent",{type:"mousePressed",...rect,button:"left",clickCount:1,buttons:1});
      // A slow unlocked drag must not expend the initial practice ammunition.
      // Wait on real simulation time, not a guessed wall-clock delay.
      await wait(expression+".elapsed>="+(before.elapsed+1.5),"unlocked aim hold");
      assert.equal((await sample()).resources.robot.ammo,before.resources.robot.ammo,"unlocked mouse hold never fires");
      await command("Input.dispatchMouseEvent",{type:"mouseMoved",x:rect.x+dx,y:rect.y+dy,button:"left",buttons:1});
      await command("Input.dispatchMouseEvent",{type:"mouseReleased",x:rect.x+dx,y:rect.y+dy,button:"left",buttons:0,clickCount:1});
      await wait(`Math.abs(${expression}.look.pitch-(${aim.pitch}))<.01&&Math.abs(Math.atan2(Math.sin(${expression}.look.yaw-(${aim.yaw})),Math.cos(${expression}.look.yaw-(${aim.yaw}))))<.01&&document.querySelector("canvas").__qaBasicAim?.settled===true`,"resource aim");
      assert.equal((await sample()).resources.robot.ammo,before.resources.robot.ammo,"unlocked drag never fires");
      for(let i=0;i<5&&(await sample()).hit===0;i++){
        await command("Input.dispatchKeyEvent",{type:"keyDown",key:" ",code:"Space",windowsVirtualKeyCode:32});await delay(180);
        await command("Input.dispatchKeyEvent",{type:"keyUp",key:" ",code:"Space",windowsVirtualKeyCode:32});await delay(500);
      }
      await wait(expression+".hit>0","resource real attack");await screenshot("resource-practice-hit");
      assert.deepEqual(await rows(),[basicExpected,expected],"attack alone is not completion");
      for(let i=0;i<12;i++){
        const d=await sample();if(d.resources.contact)break;
        const serial=d.lastKey?.serial??0,down=key("s");await delay(180);await Promise.all([down,key("s","keyUp")]);
        await wait(`(()=>{const d=${expression};return d.lastKey?.serial>${serial}&&!d.lastKey.pressed&&!d.pendingInput.length&&d.speed===0})()`,"resource movement released");
      }
      await wait(expression+".resources.contact&&"+expression+".resources.supply&&"+expression+".resources.healed>0","resource real supply");
      await screenshot("resource-practice-heal");
      assert.deepEqual(await rows(),[basicExpected,expected],"recovery alone is not completion");
      await click('button[data-world-command="ammo"]');
      await wait('document.querySelector("main").dataset.teachingDone==="true"&&document.querySelector("main").dataset.resourceCompleted==="true"',"resource saved");
      const result=await sample(),r=result.resources;
      assert.ok(result.hit>0&&r.healed>0&&r.credited>=10&&r.robot.hp>=r.robot.maxHp*.8&&r.robot.ammo>0&&!r.robot.thermalLock);
      assert.deepEqual(await rows(),[basicExpected,expected,resourceExpected]);await sameWorld();await screenshot("resource-practice-completed");
      await logout();assert.equal(await login("test-user@tarsgo.test",passwordA),userA);
      await wait('document.querySelector("main").dataset.resourceCompleted==="true"',"resource restored");
      assert.deepEqual(await rows(),[basicExpected,expected,resourceExpected]);await screenshot("resource-restored");
      await logout();assert.notEqual(await login("test-admin@tarsgo.test",passwordB),userA);
      assert.deepEqual(await rows(),[]);assert.equal((await state()).resourceCompleted,"false");await logout();
      console.log("RMUC RESOURCE BROWSER ACCEPTANCE PASSED");return;
    }
    if(suite==="core"){
      checkpoint("world-exploration");
      assert.deepEqual(await rows(),[]);
      assert.equal((await state()).worldView,"first");
      await rememberWorld();
      await sameWorld();await screenshot("01-world-explore");
      assert.deepEqual((await evaluate(`Object.keys(${targets}).sort()`)),["exit","free","match","robots","settings","territory"]);
      const matchPoint=await targetPoint("match");
      await command("Input.dispatchMouseEvent",{type:"mouseMoved",...matchPoint});
      await wait('(()=>{const t=document.querySelector(".rmul3d-world-tooltip");return t&&!t.hidden&&t.textContent.includes("420秒")&&document.querySelector("canvas").style.cursor==="pointer"})()',"match hover");
      await screenshot("01a-world-hover");
      await command("Input.dispatchMouseEvent",{type:"mouseMoved",x:2,y:2});
      await wait('document.querySelector(".rmul3d-world-tooltip")?.hidden&&document.querySelector("canvas").style.cursor!=="pointer"',"clear hover");
      await hit("free");
      await wait(`!!${targets}.explore&&!${targets}.territory&&!${targets}.settings`,"field exploration without control-zone menus");
      await hit("explore");await wait(`!!${targets}.territory`,"control zone returned");await sameWorld();
      await hit("robots");await wait(`!!${targets}.red&&!!${targets}.blue`,"team choice");
      await hit("red");await hit("robot-red-2027-sentry-07");
      await wait(`JSON.parse(document.querySelector("canvas").dataset.worldFrame||"null")?.view==="follow"&&!!${targets}.explore&&!${targets}.take`,"automatic sentry cannot be taken");
      await hit("explore");await ready();await wait(`!!${targets}.robots`,"return from sentry");
      await hit("robots");await hit("red");await hit("robot-red-2027-infantry-03");
      await wait(`(()=>{const frame=JSON.parse(document.querySelector("canvas").dataset.worldFrame||"null");return frame?.view==="follow"&&!frame.driving&&frame.panel===null&&!!${targets}.take})()`,"selected robot follow frame presented");
      // Reproduce the actual transition race: logical driving state changes
      // before the next frame. The still-visible return button must remain usable.
      await evaluate("window.__qaHoldWorldFrame=true");
      try{
        await hit("take");
        await wait(`!!document.querySelector('[data-world-driving="true"]')&&JSON.parse(document.querySelector("canvas").dataset.worldFrame||"null")?.view==="follow"`,"takeover before next frame");
        await hit("explore");await ready();
      }finally{await evaluate("window.__qaHoldWorldFrame=false");}
      await wait(`!!${targets}.territory`,"control zone presented after rapid return");await sameWorld();
      // The usual flow must also read targets from the new driving frame,
      // not the old follow frame after the status notification.
      await hit("robots");await hit("red");await hit("robot-red-2027-infantry-03");await hit("take");
      await wait(`(()=>{const frame=JSON.parse(document.querySelector("canvas").dataset.worldFrame||"null");return !!document.querySelector('[data-world-driving="true"]')&&frame?.driving&&frame.view==="first"&&!!${targets}.explore&&!${targets}.take})()`,"robot takeover rendered");
      await hit("explore");await ready();await wait(`!!${targets}.territory`,"return from selected robot");await sameWorld();
      await hit("territory");
      await wait('document.querySelector(".rmuc-catalog")?.innerText.includes("完整实战")',"eight-chapter catalog");
      assert.equal(await evaluate('document.querySelectorAll(".rmuc-catalog li").length'),8);
      assert.equal(await evaluate('document.querySelectorAll(".rmuc-catalog li button").length'),4);
      await screenshot("01b-world-catalog");
      await click('button[data-chapter="1"]');
      for(const topic of ["intro-lineup","intro-field","intro-flow","intro-outcome"]){
        checkpoint(topic);
        if(topic!=="intro-lineup")await click('button[data-topic="'+topic+'"]');
        await wait('document.querySelector("main").dataset.teachingTopic==='+JSON.stringify(topic),"intro "+topic);
        assert.equal(await evaluate('document.querySelectorAll(".rmuc-textbook-article section:not(.rmuc-rule-source) h2").length'),6);
        await sameWorld();await screenshot("textbook-"+topic);
        await click('button[data-world-command="resume"]');
        if(topic==="intro-flow"){
          await wait('document.querySelector(".rmuc-textbook-metrics")?.innerText.includes("虚拟倒计时")',"actual start countdown");
          // Use the same registered keyboard pause as a learner; verify both
          // the countdown and the authoritative referee clock stay frozen.
          await press("p");
          await wait('document.querySelector("main").dataset.teachingPaused==="true"&&document.querySelector(".rmuc-textbook-metrics")?.innerText.includes("虚拟倒计时")',"paused countdown");
          const frozen=await evaluate('document.querySelector(".rmuc-textbook-metrics").innerText');
          await delay(1200);
          assert.equal(await evaluate('document.querySelector(".rmuc-textbook-metrics").innerText'),frozen,"countdown frozen during pause");
          assert.equal(await evaluate('JSON.parse(document.querySelector("canvas").dataset.simTrace).elapsed'),0);
          await click('button[data-world-command="resume"]');
          await wait('document.querySelector("main").dataset.teachingFinished==="true"',"countdown resumed and match running",120000);
          await click('button[data-world-command="replay"]');
          await wait('document.querySelector(".rmuc-textbook-metrics")?.innerText.includes("虚拟倒计时")',"countdown replayed");
        }
        await wait('document.querySelector("main").dataset.teachingFinished==="true"',"finished "+topic,120000);
        if(topic==="intro-outcome")assert.ok(await evaluate('document.querySelector(".rmuc-textbook-metrics").innerText.includes("红方胜利")'));
        assert.deepEqual(await rows(),[]);
      }
      checkpoint("basic-demonstration");
      // Basic lesson playback cannot save completion. Use the real ballistic
      // demonstration and then independently aim from the learner’s actual stopping position.
      await click(".rmuc-textbook-chapter","基础操控");
      await wait('document.querySelector("main").dataset.teachingTopic==="basic-explore"',"basic chapter");
      assert.equal(await evaluate('document.querySelectorAll(".rmuc-textbook-nav button[data-topic]").length'),8);
      await click('button[data-topic="basic-fire"]');
      await click('button[data-world-command="resume"]');
      const basicExpression='JSON.parse(document.querySelector("canvas").dataset.basicTrace)';
      const basicTrace=()=>evaluate(basicExpression);
      await wait('document.querySelector("main").dataset.teachingFinished==="true"',"real ballistic demonstration",120000);
      const demonstration=await basicTrace();
      assert.ok(demonstration.hit>0,"real projectile damages target");
      assert.deepEqual(await rows(),[],"watching is not practice completion");
      checkpoint("basic-practice");
      await click('button[data-topic="basic-practice"]');
      await click('button[data-world-command="basicTry"]');
      await click('button[data-world-command="robots"]');
      await click('button[data-world-command="red"]');
      await click('button[data-world-command="robot-red-2027-sentry-07"]');
      await wait(`document.querySelector('button[data-world-command="take"]')?.disabled===true`,"automatic sentry cannot be taken in lesson");
      await click('button[data-world-command="robots"]');
      await click('button[data-world-command="red"]');
      await click('button[data-world-command="robot-red-2027-infantry-03"]');
      await wait(basicExpression+'.step===1',"observed specified infantry");
      await click('button[data-world-command="take"]');
      await wait(basicExpression+'.step===2',"actual basic takeover");
      const deadline=Date.now()+30000;
      let arrived=await basicTrace();
      for(let i=0;i<20&&Date.now()<deadline;i++){
        if(arrived.step===3&&Math.hypot(arrived.red[0]-arrived.goal[0],arrived.red[2]-arrived.goal[2])<.55)break;
        const {red,goal,look,lastKey}=arrived;
        const remaining=(goal[0]-red[0])*(-Math.sin(look.yaw))+(goal[2]-red[2])*(-Math.cos(look.yaw));
        const k=remaining>=0?"w":"s",serial=lastKey?.serial??0;
        // From rest the chassis spends ~160 ms of a full-speed hold on
        // acceleration. Use the clear approach instead of repeatedly stopping
        // after 240 ms and paying for another CDP round trip and acceleration.
        const down=key(k);
        await delay(Math.min(850,Math.max(100,Math.abs(remaining)/2.6*1000+160)));
        await Promise.all([down,key(k,"keyUp")]);
        arrived=await wait(`(()=>{const q=${basicExpression};return q.lastKey?.serial>${serial}&&!q.lastKey.pressed&&!q.pendingInput.length&&q.speed===0?q:null})()`,"released basic drive input",Math.max(1,deadline-Date.now()));
        console.log("RMUC basic drive",JSON.stringify({before:red,after:arrived.red,goal,step:arrived.step}));
      }
      await wait(basicExpression+'.step===3',"actual target area");
      arrived=await basicTrace();
      assert.ok(Math.hypot(arrived.red[0]-arrived.goal[0],arrived.red[2]-arrived.goal[2])<.55);
      const releaseOffset=()=>evaluate('(()=>{const button=document.querySelector(\'button[data-world-command="interact"]\'),stage=document.querySelector(".rmul3d-stage"),hud=document.querySelector(".rmuc-basic-hud");return {offset:button.getBoundingClientRect().top-stage.getBoundingClientRect().top,beforeHud:!!(button.compareDocumentPosition(hud)&Node.DOCUMENT_POSITION_FOLLOWING)}})()');
      const releaseBefore=await releaseOffset();
      assert.equal(releaseBefore.beforeHud,true,"live HUD follows textbook controls");
      await screenshot("basic-practice-arrived");
      const rect=await evaluate('(()=>{const e=document.querySelector("canvas");e.scrollIntoView({block:"center",behavior:"instant"});const r=e.getBoundingClientRect();return {x:r.x+r.width*.63,y:r.y+r.height*.4}})()');
      await wait(`document.elementFromPoint(${rect.x},${rect.y})===document.querySelector("canvas")`,"visible aim canvas");
      const aim=await evaluate('document.querySelector("canvas").__qaBasicAim');
      assert.ok(aim&&Number.isFinite(aim.yaw)&&Number.isFinite(aim.pitch),"visible target from actual stopping position");
      const dx=Math.round((arrived.look.yaw-aim.yaw)/.0035),dy=Math.round((arrived.look.pitch-aim.pitch)/.0035);
      await command("Input.dispatchMouseEvent",{type:"mouseMoved",...rect});
      await command("Input.dispatchMouseEvent",{type:"mousePressed",...rect,button:"left",buttons:1,clickCount:1});
      await command("Input.dispatchMouseEvent",{type:"mouseMoved",x:rect.x+dx,y:rect.y+dy,button:"left",buttons:1});
      await command("Input.dispatchMouseEvent",{type:"mouseReleased",x:rect.x+dx,y:rect.y+dy,button:"left",buttons:0,clickCount:1});
      await wait(`Math.abs(${basicExpression}.look.pitch-(${aim.pitch}))<.01&&Math.abs(${basicExpression}.look.yaw-(${aim.yaw}))<.01&&document.querySelector("canvas").__qaBasicAim?.settled===true`,"mouse aiming applied");
      // The existing keyboard trigger, not a referee damage shortcut.
      for(let i=0;i<5&&(await basicTrace()).hit===0;i++){
        await command("Input.dispatchKeyEvent",{type:"keyDown",key:" ",code:"Space",windowsVirtualKeyCode:32});
        await delay(180);
        await command("Input.dispatchKeyEvent",{type:"keyUp",key:" ",code:"Space",windowsVirtualKeyCode:32});
        await delay(500);
      }
      await wait(basicExpression+'.step===4',"actual projectile hit in practice");
      assert.ok((await basicTrace()).hit>0);
      assert.ok(await evaluate('document.querySelector(".rmuc-telemetry")?.innerText.includes("热量")'));
      await screenshot("basic-practice-hit");
      const releaseAfter=await releaseOffset();
      assert.ok(Math.abs(releaseAfter.offset-releaseBefore.offset)<1,"live damage and heat do not shift the control row");
      await click('button[data-world-command="interact"]');
      await wait(basicExpression+'.step===5',"actual basic release");
      assert.deepEqual(await rows(),[],"cannot finish before returning");
      await click('button[data-world-command="returnControl"]');
      await wait('document.querySelector("main").dataset.teachingDone==="true"&&document.querySelector("main").dataset.basicCompleted==="true"',"basic progress saved");
      assert.deepEqual(await rows(),[basicExpected]);
      await sameWorld();await screenshot("basic-practice-completed");
      // Preserve the original cross-chapter scene continuity in one session,
      // including all four published chapters, before starting a new browser.
      checkpoint("cross-chapter-continuity");
      await click(".rmuc-textbook-chapter","阵地争夺");
      await wait('document.querySelector("main")?.dataset.teachingTopic==="field"&&!!document.querySelector(".rmuc-textbook h1")',"textbook page",15000);
      await sameWorld();
      await click(".rmuc-textbook-chapter","生存与资源");
      await wait('document.querySelector("main")?.dataset.teachingTopic==="resource-health"',"resource chapter");
      await sameWorld();
      assert.deepEqual(await rows(),[basicExpected],"chapter navigation never saves completion");
      console.log("RMUC CORE BROWSER ACCEPTANCE PASSED");
      return;
    }
    checkpoint("territory-initialization");
    // A fresh browser must read the basic practice's real database progress.
    assert.deepEqual(await rows(),[basicExpected]);
    await wait('document.querySelector("main").dataset.basicCompleted==="true"',"basic practice restored before territory");
    await rememberWorld();
    await sameWorld();
    await hit("territory");await click('button[data-chapter="4"]');
    await wait('document.querySelector("main")?.dataset.teachingTopic==="field"&&!!document.querySelector(".rmuc-textbook h1")',"textbook page",15000);
    const topics=["field","activation","benefit","capture","contest","recovery","building","practice"];
    for(const topic of topics){
      checkpoint("territory-"+topic);
      if(topic!=="field")await click('button[data-topic="'+topic+'"]');
      await wait('document.querySelector("main")?.dataset.teachingTopic==='+JSON.stringify(topic),"textbook "+topic);
      assert.equal(await evaluate('document.querySelectorAll(".rmuc-textbook-article section:not(.rmuc-rule-source) h2").length'),6);
      assert.equal(await evaluate('document.querySelectorAll(".rmuc-textbook-nav button[aria-current=page]").length'),1);
      assert.ok(await evaluate('document.querySelector(".rmuc-textbook h1")?.innerText.startsWith("4.")'));
      assert.equal(await evaluate('!!document.querySelector(".rmuc-lesson")'),false);
      await sameWorld();await screenshot("textbook-"+topic);
      if(topic==="practice")break;
      await click('button[data-world-command="resume"]');
      if(topic==="contest"){
        await wait('document.querySelector("main").dataset.worldContested==="true"',"referee contest",120000);
        await click('button[data-world-command="pause"]');
        const paused=await state();await delay(1000);
        assert.equal((await state()).worldProgress,paused.worldProgress);
        assert.equal((await state()).worldSeconds,paused.worldSeconds);
        assert.ok(await evaluate('document.querySelector(".rmuc-textbook-metrics")?.innerText.includes("红方、蓝方")'));
        await screenshot("textbook-contest-paused");
        await click('button[data-world-command="resume"]');
      }
      await wait('document.querySelector("main").dataset.teachingFinished==="true"',"finished "+topic,120000);
      const end=await state();
      if(topic==="capture"){assert.equal(end.worldController,"red");assert.equal(end.worldFull,"false");assert.equal(end.worldOutpost,"1000");}
      if(topic==="recovery"){assert.equal(end.worldController,"blue");assert.equal(end.worldFull,"true");}
      if(topic==="building"){assert.equal(end.worldController,"red");assert.equal(end.worldOutpost,"500");assert.equal(end.worldFull,"true");}
      assert.deepEqual(await rows(),[basicExpected],"viewing an example is not practice completion");
    }
    await click(".rmuc-textbook-pagination button","上一节");await wait('document.querySelector("main").dataset.teachingTopic==="building"',"previous page");
    await click(".rmuc-textbook-pagination button","下一节");await wait('document.querySelector("main").dataset.teachingTopic==="practice"',"next page");
    assert.equal((await state()).worldController,"blue");assert.equal((await state()).worldOutpost,"1000");
    await click('button[data-world-command="take"]');await wait(`!!document.querySelector('[data-world-driving="true"]')`,"actual robot takeover");
    // Exercise the registered blur handler with a pending or applied movement
    // input in the real world. Headless focus changes are not deterministic,
    // so dispatch the lifecycle event explicitly, without replacing the handler.
    const beforeBlur=await trace();
    await key("w");
    await wait(`(()=>{const q=${traceExpression};return q.pendingInput.length>0||q.lastKey?.serial>${beforeBlur.lastKey?.serial??0}&&q.keys.includes("KeyW")})()`,"movement input received before blur");
    await evaluate('window.dispatchEvent(new Event("blur"));true');
    await wait(`(()=>{const q=${traceExpression};return !q.keys.length&&!q.pendingInput.length&&(q.red.speed??0)===0})()`,"blur clears active and queued movement");
    // The held key must not start driving again as accumulated ticks run.
    const stopped=await trace();
    await wait(`(()=>{const q=${traceExpression};return q.elapsed>=${stopped.elapsed+.25}&&q})()`,"simulation continues after blur");
    const afterBlur=await trace();
    assert.ok(!afterBlur.keys.length&&!afterBlur.pendingInput.length,"cleared input does not reappear during catch-up");
    assert.ok(Math.hypot(afterBlur.red.p[0]-stopped.red.p[0],afterBlur.red.p[2]-stopped.red.p[2])<.01,"robot stays stopped without keyup");
    await key("w","keyUp");
    const practiceAt=(await trace()).elapsed;
    await moveToward("redGoal",q=>q.red.zones.includes("blue-central")&&Math.hypot(q.red.p[0]-q.redGoal[0],q.red.p[2]-q.redGoal[2])<.36,"entered legal area");
    // The referee resets progress to zero on capture. A slow CDP poll may
    // observe the completed capture rather than any intermediate value.
    await wait('(()=>{const d=document.querySelector("main[data-world-mode]").dataset;return Number(d.worldProgress)>=3||d.teachingCaptured==="true"&&d.worldController==="red"&&d.worldFull==="false"})()',"actual capture progress");
    await wait(`!!document.querySelector('[data-teaching-captured="true"]')`,"referee temporary control",90000);
    const capturedAt=await evaluate(`document.querySelector("canvas").__qaEvents.find(e=>e.type==="territory"&&e.location==="blue"&&e.structure==="outpost"&&e.team==="red"&&!e.full&&e.at>=${practiceAt})?.at??null`);
    assert.ok(capturedAt!==null,"actual practice referee emitted red temporary control");
    assert.ok(await evaluate('document.querySelector(".rmuc-textbook-metrics")?.innerText.includes("红方临时控制")&&document.querySelector(".rmuc-textbook-metrics")?.innerText.includes("蓝方拥有 · 1000 HP")'));
    await screenshot("03-world-capture");
    await moveToward("redStart",q=>!q.red.zones.some(z=>z==="blue-central"||z==="blue-outpost"),"withdrawal");
    await wait('(()=>{const d=document.querySelector("main[data-world-mode]").dataset;return Number(d.worldProgress)>0||d.teachingDone==="true"&&d.worldController==="blue"&&d.worldFull==="true"})()',"withdrawal and defense progress");
    await wait(`!!document.querySelector('[data-teaching-done="true"]')`,"referee full recovery",90000);
    assert.equal(await evaluate(`document.querySelector("canvas").__qaEvents.some(e=>e.type==="territory"&&e.location==="blue"&&e.structure==="outpost"&&e.team==="blue"&&e.full&&e.at>${capturedAt})`),true,"actual practice referee emitted blue full recovery");
    await wait(`!!document.querySelector('[data-territory-completed="true"]')`,"real saved progress",15000);
    assert.ok(await evaluate('document.querySelector(".rmuc-textbook-practice")?.innerText.includes("练习完成")&&document.querySelector(".rmuc-textbook-metrics")?.innerText.includes("蓝方完全控制")'));
    assert.deepEqual(await rows(),[basicExpected,expected]);await sameWorld();await screenshot("04-world-completed");
    checkpoint("normal-match");
    await click(".rmuc-textbook-pagination button","返回控制区");await ready();await sameWorld();
    assert.equal((await state()).worldSeconds,"420");
    await hit("match");
    await wait(`!!document.querySelector('[data-world-mode="match"]')`,"normal match start");
    await wait('Number(document.querySelector("main[data-world-mode]").dataset.worldSeconds)<420',"normal referee running",60000);
    await sameWorld();assert.ok(!(await evaluate(`!!${targets}.settings||!!${targets}.territory||!!${targets}.robots`)),"field menus absent during match");await screenshot("05-world-match");
    const hud=await evaluate(`(()=>{const h=document.querySelector(".rmuc-match-hud");if(!h)return null;const seconds=Number(document.querySelector("main[data-world-mode]").dataset.worldSeconds),time=String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");return {phase:h.dataset.phase,time:h.querySelector('[aria-label="比赛剩余时间"]')?.textContent,expectedTime:time,sides:["red","blue"].map(team=>{const s=h.querySelector('[data-team="'+team+'"]');if(!s)return null;const meter=el=>el&&{value:el.value,max:el.max,label:el.getAttribute("aria-label")};return {team,base:meter(s.querySelector(".rmuc-hud-base meter")),outpost:meter(s.querySelector(".rmuc-hud-structure:not(.rmuc-hud-base) meter")),coins:[...s.querySelectorAll(".rmuc-hud-resource")].find(e=>e.firstElementChild?.textContent==="金币")?.lastElementChild?.textContent,robots:[...s.querySelectorAll(".rmuc-hud-robot")].map(r=>({number:r.querySelector(".rmuc-hud-robot-id strong")?.textContent,hp:meter(r.querySelector("meter"))}))}})}})()`);
    assert.ok(hud,"referee HUD visible during normal match");
    assert.equal(hud.phase,"running");assert.equal(hud.time,hud.expectedTime);
    for(const side of hud.sides){
      assert.ok(side&&side.base?.label.includes("基地生命值")&&side.outpost?.label.includes("前哨站生命值"));
      assert.equal(side.base.max,10000);assert.equal(side.outpost.max,1000);
      assert.ok(side.base.value>=0&&side.base.value<=side.base.max&&side.outpost.value>=0&&side.outpost.value<=side.outpost.max);
      assert.match(side.coins,/^\d+$/,"spectator sees the referee coin balance");
      assert.deepEqual(side.robots.map(r=>r.number),["01","03","04","07"]);
      assert.ok(side.robots.every(r=>r.hp?.max>0&&r.hp.value>=0&&r.hp.value<=r.hp.max));
    }
    await hit("pause");await wait(`!!${targets}.resume&&JSON.parse(document.querySelector("canvas").dataset.simTrace).paused`,"match paused");
    const pausedMatch=await evaluate('JSON.parse(document.querySelector("canvas").dataset.simTrace).elapsed');await delay(1000);
    assert.equal(await evaluate('JSON.parse(document.querySelector("canvas").dataset.simTrace).elapsed'),pausedMatch,"paused match does not advance");
    await hit("resume");await wait(`!!${targets}.pause&&JSON.parse(document.querySelector("canvas").dataset.simTrace).elapsed>${pausedMatch}`,"match resumed");
    await hit("explore");await ready();
    await wait('!!JSON.parse(document.querySelector("canvas").dataset.worldTargets||"{}").territory',"exploration controller rendered");
    checkpoint("world-disposal-reentry");
    await sameWorld();await hit("exit");
    await wait('location.pathname==="/"&&!window.__qaCanvas.isConnected&&window.__qaGL.isContextLost()',"actual exit and context release");
    const disposedTrace=await evaluate('window.__qaCanvas.dataset.simTrace');
    await delay(1000);
    assert.equal(await evaluate('window.__qaCanvas.dataset.simTrace'),disposedTrace,"disposed world cannot keep publishing");
    await evaluate('history.back();true');await ready(true);
    assert.equal(await evaluate('document.querySelectorAll("main[data-world-mode] canvas").length===1&&window.__qaCanvas!==document.querySelector("main[data-world-mode] canvas")&&window.__qaRenderer!==document.querySelector("main[data-world-mode] canvas").__qaRenderer&&window.__qaGL.isContextLost()'),true,"reentry creates one new world");
    assert.equal(await evaluate('performance.getEntriesByName("arena:initialize").length'),2);
    await screenshot("05b-world-reentered");
    await logout();
    assert.equal(await login("test-user@tarsgo.test",passwordA),userA);
    checkpoint("account-progress-restored");
    await wait('document.querySelector("main").dataset.territoryCompleted==="true"&&document.querySelector("main").dataset.basicCompleted==="true"',"saved completion restored");
    assert.deepEqual(await rows(),[basicExpected,expected]);await screenshot("06-world-restored");
    await logout();
    const userB=await login("test-admin@tarsgo.test",passwordB);
    checkpoint("account-isolation");
    assert.notEqual(userB,userA);assert.deepEqual(await rows(),[]);
    assert.equal((await state()).territoryCompleted,"false");assert.equal((await state()).basicCompleted,"false");
    await screenshot("07-world-isolation");
    await logout();
    console.log("RMUC TERRITORY BROWSER ACCEPTANCE PASSED");
  }catch(error){
    console.error("RMUC world acceptance failed:",error.message);
    try{console.log("RMUC world failure",await state(),await evaluate('JSON.stringify(document.querySelector("canvas")?.dataset)'));console.log("RMUC pointer evidence",JSON.stringify(await evaluate("window.__qaPointerTrace")));await screenshot("failure");}catch{}
    throw error;
  }
}
