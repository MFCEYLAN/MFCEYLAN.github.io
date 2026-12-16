import test from "node:test";
import assert from "node:assert/strict";
import { prepare } from "../scripts/sheets-publications.mjs";

const record = {title:"Örnek", year:2026, type:"Conference paper", authors:["A. B."],
  visibility:"Website + CV", url:"https://example.org/paper", notes:"internal"};
const data = (...publications) => ({schema:1, publications});

test("split CV, website and featured; allow URL without DOI; omit extra fields", () => {
  const {cv, web} = prepare(data(record, {...record, title:"2", visibility:"CV only"},
    {...record, title:"3", visibility:"Featured + CV", type:"Journal article"}));
  assert.equal(cv.length,3);
  assert.deepEqual(web.map(p => [p.type,p.selected]), [["conference",false],["journal",true]]);
  assert.equal(web[0].url,record.url);
  assert.equal("notes" in cv[0],false);
});

test("fail closed on bad exports", () => {
  for (const bad of [{visibility:"Private"}, {visibility:""}, {url:"javascript:alert()"},
      {authors:[]}, {year:"2026"}, {type:"typo"}, {doi:"bad"}]) {
    assert.throws(() => prepare(data({...record,...bad})));
  }
  assert.throws(() => prepare(data()));
  assert.throws(() => prepare(data(record),2));
  assert.throws(() => prepare(data(record,{...record,title:"Örnek!"})));
  assert.throws(() => prepare(data({...record,doi:"10.1234/abc"},
    {...record,title:"Different",doi:"https://doi.org/10.1234/ABC"})));
});
