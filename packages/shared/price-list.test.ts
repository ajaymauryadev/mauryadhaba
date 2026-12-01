import {test} from "node:test";
import {strict as assert} from "node:assert";
import {publicPriceList,seedMenu,type Settings} from "./menu";

test("public price list uses order menu prices without sending photos by default",()=>{
  const settings:Settings={ordering:true,dineIn:true,parcel:false,tableRequired:false,publicUrl:"https://mauryadhaba.pages.dev/",retentionDays:30};
  const menu=structuredClone(seedMenu);
  menu[0].variants[1].price=5100;
  const result=publicPriceList(menu,settings);
  assert.equal(result.items[0].variants[1].price,5100);
  assert.equal("image" in result.items[0],false);
  assert.equal(JSON.stringify(result).includes("retentionDays"),false);
  assert.equal(result.settings.digitalMenu.orderingLink,true);
});
