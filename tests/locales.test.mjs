import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { defineTranslations } from "@getpaseo/plugin/client";

const languages=["en","ja","ko","zh-CN","fr","es","pt-BR","ru","ar"];

test("all nine reader locales include every message and preserve Paseo placeholders",async()=>{
  const resources={};
  for(const locale of languages){
    const path=new URL(`../client/locales/${locale}.json`,import.meta.url);
    resources[locale]=JSON.parse(await readFile(path,"utf8"));
  }
  // Paseo rejects unknown keys and mismatched interpolation variables, but
  // deliberately falls back to English for missing translations.
  defineTranslations({resources});
  function keys(object,locale,prefix=""){
    return Object.entries(object).flatMap(([key,value])=>{
      const name=prefix+key;
      if(typeof value!=="string")return keys(value,locale,name+".");
      assert.ok(value.trim(),`${locale} has empty text for ${name}`);
      return [name];
    }).sort();
  }
  const expected=keys(resources.en,"en");
  for(const locale of languages){
    assert.deepEqual(keys(resources[locale],locale),expected,`${locale} has missing translation keys`);
  }
});
