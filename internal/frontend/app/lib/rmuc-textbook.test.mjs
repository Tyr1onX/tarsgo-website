import assert from "node:assert/strict";
import {test} from "node:test";
import {existsSync} from "node:fs";
import {OUTPOST_POINTS,TEXTBOOK_POINTS,INTRO_POINTS,BASIC_POINTS,RESOURCE_POINTS,isBasicTopic,TEXTBOOK_RULES,TEXTBOOK_FIGURES,TEXTBOOK_FAQ,rulePage,faqUrl} from "./rmuc-textbook.ts";

test("all textbook points use the same versioned official source index",()=>{
  assert.equal(OUTPOST_POINTS.length,8);
  assert.equal(INTRO_POINTS.length,4);
  assert.equal(BASIC_POINTS.length,8);
  assert.equal(RESOURCE_POINTS.length,10);
  assert.equal(TEXTBOOK_POINTS.length,30);
  for(const point of TEXTBOOK_POINTS){
    if(!isBasicTopic(point.id))assert.ok(point.rules.length>0,point.id);
    for(const id of point.rules){
      const rule=TEXTBOOK_RULES[id];
      assert.ok(rule.text&&rule.clause,point.id);
      assert.ok(rulePage(rule.page).endsWith("#page="+(rule.page+1)));
    }
    for(const id of point.faq)assert.ok(faqUrl(id).endsWith("applyId="+TEXTBOOK_FAQ[id]));
    for(const id of point.figures){
      assert.ok(TEXTBOOK_FIGURES[id]);
      assert.ok(existsSync(new URL("../../../../public/assets/images/arena/rmuc-rule-"+id+".png",import.meta.url)));
    }
  }
});
