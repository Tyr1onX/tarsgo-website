import assert from "node:assert/strict";
import {test} from "node:test";
import {existsSync} from "node:fs";
import {OUTPOST_POINTS,OUTPOST_RULES,OUTPOST_FIGURES,OUTPOST_FAQ,rulePage,faqUrl} from "./rmuc-outpost-textbook.ts";

test("all eight textbook points use the same versioned official source index",()=>{
  assert.equal(OUTPOST_POINTS.length,8);
  for(const point of OUTPOST_POINTS){
    assert.ok(point.rules.length>0,point.id);
    for(const id of point.rules){
      const rule=OUTPOST_RULES[id];
      assert.ok(rule.text&&rule.clause,point.id);
      assert.ok(rulePage(rule.page).endsWith("#page="+(rule.page+1)));
    }
    for(const id of point.faq)assert.ok(faqUrl(id).endsWith("applyId="+OUTPOST_FAQ[id]));
    for(const id of point.figures){
      assert.ok(OUTPOST_FIGURES[id]);
      assert.ok(existsSync(new URL("../../../../public/assets/images/arena/rmuc-rule-"+id+".png",import.meta.url)));
    }
  }
});
