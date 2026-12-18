
  'use strict';
  const fs=require('node:fs'),path=require('node:path');
  const feed=require('../src/feed.js');
  const raw=process.argv[2];
  if(!raw)throw new Error('传入 Yahoo Finance 1h 原始历史文件所在目录');
  const series={};
  for(const s of feed.all){
    const id={BTC:'BTC-USD',VIX:'%5EVIX'}[s]||s;
    const data=fs.readFileSync(path.join(raw,id+'-1h.json'),'utf8');
    const result=feed.parseHour(s,data);
    if(result.bars.length<500)throw new Error('历史行情不足 '+s);
    series[s]=result;
    console.log(s,feed.bounds(series,s),result.bars.length,'bars,',result.missing.length,'missing',feed.clock(result.quote.t,s),result.quote.price);
  }
  const file=process.argv[3] || path.join(__dirname,'../data/intraday.json');
  fs.mkdirSync(path.dirname(file), {recursive:true});
  fs.writeFileSync(file+'.tmp',JSON.stringify(series));
  fs.renameSync(file+'.tmp',file);
