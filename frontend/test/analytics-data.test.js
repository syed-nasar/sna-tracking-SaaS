import assert from "node:assert/strict";
import { test } from "node:test";
import { countDistribution, countPercent } from "../src/components/analytics-data.js";

const entries = [["a","A","blue"],["b","B","violet"]];

test("dashboard distributions preserve zero and reject missing, negative and inconsistent counts",()=>{
  assert.deepEqual(countDistribution({a:0,b:0},entries,0),{data:[
    {key:"a",name:"A",color:"blue",value:0},{key:"b",name:"B",color:"violet",value:0}
  ],total:0});
  assert.equal(countDistribution({a:1},entries,1),null);
  assert.equal(countDistribution({a:-1,b:2},entries,1),null);
  assert.equal(countDistribution({a:4,b:2},entries,5),null);
  assert.equal(countDistribution({a:4,b:2},entries,null),null);
});

test("dashboard percentages are based on actual valid denominators",()=>{
  assert.equal(countPercent(1980,2460),80.5);
  assert.equal(countPercent(812,1248),65.1);
  assert.equal(countPercent(0,4),0);
  assert.equal(countPercent(0,0),null);
  assert.equal(countPercent(5,4),null);
});
