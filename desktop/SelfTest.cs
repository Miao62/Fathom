using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace HengCe {
    internal sealed partial class Workspace {
        private int stage;

        private async Task Check(string label, string script) {
            var result = await core.ExecuteScriptAsync(
                "(()=>{const q=s=>document.querySelector(s),click=s=>q(s).click(),plot=q('#plot');try{" +
                script + "}catch(e){return String(e)}})()");
            if (result != "true") throw new Exception(label + " " + result);
            Program.Log("OK " + label);
        }

        private async Task CaptureWindow(string name) {
            await Task.Delay(300);
            using (var file = new FileStream(Path.Combine(Program.Home,name+".png"),FileMode.CreateNew)) {
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
            }
        }

        private async Task CheckExport(string button, string ext, string marker) {
            await Check("request " + ext, "click('[data-do=export]');click('[data-do="+button+"]');return true;");
            string file = Path.Combine(Program.Home, "output." + ext);
            for (int i=0; i<50 && (!File.Exists(file) || !File.ReadAllText(file).Contains(marker)); i++) await Task.Delay(70);
            if (!File.Exists(file) || !File.ReadAllText(file).Contains(marker))
                throw new Exception("Invalid export " + ext);
            Program.Log("OK native file " + ext + " " + new FileInfo(file).Length);
        }

        private async Task LiveBatch(bool full) {
            await Check(full ? "start full sync" : "start periodic tick", (full ?
                "click('#sourceStatus');click('#refreshMarket');" : "window.hengceTestTick();") +
                "return q('#sourceStatus').dataset.status==='loading';");
            string status="loading";
            for(int i=0;i<480;i++) {
                await Task.Delay(200);
                status=await core.ExecuteScriptAsync("document.querySelector('#sourceStatus').dataset.status");
                if(status!="\"loading\"")break;
            }
            Program.Log(await core.ExecuteScriptAsync(
                "JSON.stringify([document.querySelector('#sourceStatus').dataset,document.querySelector('#sourceStatus').title,document.querySelector('#quoteTape').innerText])"));
            await Check(full ? "complete historical sync and IndexedDB transaction" : "incremental sync and cache",
                "const d=q('#sourceStatus').dataset;return d.status==='ready' && d.saved==='true' && d.received==='" +
                (full?"8":"4") + "' && d.batch==='" + (full?"full":"quick") + "' && !q('#refreshMarket').disabled;");
        }

        private async Task ResearchIdle(string label) {
            string status = "";
            for(int i=0;i<350;i++){
                await Task.Delay(50);
                status=await core.ExecuteScriptAsync("document.querySelector('#research').dataset.status");
                if(status=="\"complete\"")break;
                if(status=="\"failed\""||status=="\"stopped\"")break;
            }
            if(status!="\"complete\""){
                var error = await core.ExecuteScriptAsync(
                    "JSON.stringify([document.querySelector('#labError').innerText,document.querySelector('#labStatus').innerText,document.querySelector('#labResults').innerText.slice(-300)])");
                throw new Exception(label+" "+status+" "+error);
            }
            Program.Log("OK "+label+" "+await core.ExecuteScriptAsync(
                "JSON.stringify([document.querySelector('#labStatus').innerText,document.querySelector('#labTiming').innerText])"));
        }

        private async Task ExpectResearch(string expression, string label) {
            for(int i=0;i<120;i++){
                if((await core.ExecuteScriptAsync("Boolean("+expression+")"))=="true"){
                    Program.Log("OK "+label);
                    return;
                }
                await Task.Delay(50);
            }
            throw new Exception("Timeout: "+label);
        }

        private async Task CheckResearch() {
            await Check("native research panel, 96 candidates and CPU control", @"
                click('#openResearch');click('#lrPreset');
                return q('#research').open && q('#labSummary').textContent.includes('96 组') &&
                q('#labThreads').options.length>=2 && QLPool.maximum>=1;");
            await CaptureWindow("research");
            await Check("pause and pending-work exit warning", @"
                click('#labStart');click('#labPause');
                const paused=q('#research').dataset.status==='paused' && window.hengceUnsaved();
                click('#labCheckpoint');return paused;");
            await ExpectResearch("document.querySelector('#labCheckpoint').textContent==='已保存'", "native checkpoint to IndexedDB");
            await Check("continue after save","click('#labPause');return true;");
            await ResearchIdle("parameter search and validation");
            await Check("ranking, heatmap and selected formula", @"
                if(!q('[data-result]')||!q('#labSummary').textContent.includes('样本外')||window.hengceUnsaved())return false;
                click('[data-lview=heat]');
                if(document.querySelectorAll('.lrTile').length!==96)return false;
                click('#lrDetail');
                const ok=QLRules.compile(q('#modalBody .formula').textContent).length===1;
                click('[data-do=closeModal]');return ok;");
            await CaptureWindow("heatmap");
            await Check("rank view and native study CSV", "click('[data-lview=rank]');click('#lrCSV');return true;");
            string csv=Path.Combine(Program.Home,"output.csv");
            for(int i=0;i<60 && !File.Exists(csv);i++)await Task.Delay(50);
            if(!File.Exists(csv)||!File.ReadAllText(csv).Contains("训练名次"))throw new Exception("study CSV missing");
            Program.Log("OK study CSV " + new FileInfo(csv).Length);
            await CaptureWindow("rank");
            await Check("combinations", "click('[data-lmode=combo]');click('#labStart');return true;");
            await ResearchIdle("combination search");
            await Check("roll forward", "click('[data-lmode=walk]');click('#labStart');return true;");
            await ResearchIdle("rolling validation");
            await Check("out of sample table","return document.querySelectorAll('[data-fold]').length===4;");
            await CaptureWindow("walk");
            await Check("Monte Carlo", "click('[data-lmode=mc]');click('[data-paths=\"100000\"]');click('#labStart');return true;");
            await ResearchIdle("100,000 paths");
            await Check("simulation bands", @"
                return q('#research').dataset.done==='100000' && !!q('#labResults svg') &&
                q('#labResults').textContent.includes('最大回撤') && !window.hengceUnsaved();");
            await CaptureWindow("monte");
            await Check("return to workspace", "click('#labHide');return !q('#research').open;");
        }

        // The integration benchmark uses the production UI scheduler and the complete BTC history.
        private async Task CheckThroughput() {
            await Check("BTC hourly, independent 32 x 16 jobs", @"
                click('[data-years=""0""]');
                click('#openResearch');click('[data-lmode=grid]');
                const code=q('#lrCode'), fast=Array.from({length:32},(_,i)=>5+i),slow=Array.from({length:16},(_,i)=>40+10*i);
                code.value='快期=['+fast+']\n慢期=['+slow+']\n快线=MA(快期)\n慢线=MA(慢期)\n买入:快线>慢线 且 RSI(14)<70\n卖出:快线<慢线 或 TRAIL<=-8%';
                code.dispatchEvent(new Event('input',{bubbles:true}));q('#lrHoldout').value='0';
                return q('#labContext').textContent.includes('BTC') && q('#labContext').textContent.includes('小时');");
            string score=null;
            string logical=await core.ExecuteScriptAsync("String(QLPool.maximum)");
            Program.Log("Reported CPUs "+logical);
            foreach (string width in new string[]{"1","8"}){
                if(width=="8" && (await core.ExecuteScriptAsync("QLPool.maximum>=8"))!="true") continue;
                for(int run=0;run<3;run++){
                    await Check("launch " +width+ " workers",
                        "q('#labThreads').value='"+width+"';click('#labStart');return q('#research').dataset.status==='running';");
                    await ResearchIdle("desktop "+width+" workers, trial "+(run+1));
                    string signature=await core.ExecuteScriptAsync(
                        "document.querySelector('#research').dataset.done==='512' && document.querySelector('#research').dataset.threads==='"+
                        width+"' && Array.from(document.querySelectorAll('#labResults [data-result]')).map(r=>[r.dataset.result,r.textContent])");
                    if(signature=="false"||signature=="[]"||signature=="null"||(score!=null && score!=signature))
                        throw new Exception("Inconsistent ranking at width "+width);
                    score=signature;
                }
            }
            Program.Log("OK all desktop benchmark rankings match");
            await Check("close study","click('#labHide');return true;");
        }

        private async Task CheckAppearance(bool dark) {
            await Check((dark ? "ink" : "paper") + " palette, single action and numeric typography", @"
                const root=getComputedStyle(q('html')),top=getComputedStyle(q('body'),'::before');
                const style=s=>getComputedStyle(q(s)), tone=k=>root.getPropertyValue(k).trim().toLowerCase();
                const dark=q('html').dataset.theme==='dark';
                const values=dark?['#0e1319','#131a22','#52ba9c','#d9635d']:['#f4f2ec','#faf9f5','#0e6f60','#c44943'];
                return q('.brand strong').textContent==='Fathom' && !!q('.brand svg circle') &&
                  ['--bg','--paper','--green','--red'].every((k,i)=>tone(k)===values[i]) &&
                  top.pointerEvents==='none' && top.height==='160px' &&
                  document.querySelectorAll('main .btn.primary').length===1 &&
                  style('.btn.run').backgroundImage.includes('linear-gradient') &&
                  style('#composeStrategy').backgroundImage==='none' &&
                  ['.perfMoney b','.perfTotal b','.tickerQuote strong'].every(s=>
                    style(s).fontWeight==='500' && style(s).fontVariantNumeric.includes('tabular-nums'));");
            await Check((dark ? "ink" : "paper") + " embedded Han, tabular numerals, aligned signs and chart text", @"
                const family=getComputedStyle(q('.perfDD b')).fontFamily;
                const faces=[...document.fonts].filter(f=>f.status==='loaded');
                if(!['Fathom Figures','Fathom Han'].every(name=>family.includes(name) &&
                    faces.some(f=>f.family.includes(name)) && plot.getContext('2d').font.includes(name)))return false;
                const probe=document.createElement('b');
                probe.style.cssText='position:fixed;left:0;top:0;visibility:hidden;width:max-content;white-space:pre';
                q('.perfDD').append(probe);
                try {
                    const widths=['+111.11%','-888.88%','−777.77%'].map(s=>{
                        probe.textContent=s;return probe.getBoundingClientRect().width;
                    });
                    return Math.max(...widths)-Math.min(...widths)<.03 &&
                        q('#fontNotices').content.querySelectorAll('pre').length===2;
                } finally {probe.remove();}");
        }

        // Exercise the installed Canvas, including the real tooltip hit test.
        private async Task CheckTradeMarkers() {
            await Check("QQQ crossover, equity only and no position tint", @"
                click('[data-focus=""g3.0""]');
                const w=plot.width,h=Math.floor(plot.height*.67);
                const p=plot.getContext('2d').getImageData(0,0,w,h).data;
                let tint=0;
                for(let i=3;i<p.length;i+=4)if(p[i]===18)tint++;
                return tint<w*h*.002 && q('#markToggle').title.includes('B 买入') &&
                  q('#markToggle').title.includes('S 卖出') && q('.strat.focus .stratMain').dataset.focus==='g3.0';");
            await CaptureWindow("signals-day");
            await Check("weekly trade marks without changing results", @"
                const before=q('#table').innerText;click('[data-period=week]');
                return plot.dataset.stride==='1' && before===q('#table').innerText;");
            await CaptureWindow("signals-week");
            await Check("B/S text drawn, hidden, restored and selectable on Canvas", @"
                const proto=CanvasRenderingContext2D.prototype, draw=proto.fillText, labels=[];
                const before=plot.toDataURL();
                try {
                    proto.fillText=function(s,x,y,...args){
                        if(s==='B'||s==='S') labels.push({s,x,y});
                        return draw.call(this,s,x,y,...args);
                    };
                    click('#markToggle');
                    if(labels.length!==0 || q('#markToggle').getAttribute('aria-pressed')!=='false'
                        || before===plot.toDataURL())return false;
                    click('#markToggle');
                    if(before!==plot.toDataURL())return false;
                } finally {proto.fillText=draw;}
                const r=plot.getBoundingClientRect();
                return ['S','B'].every(side=>{
                    const tag=labels.find(t=>t.s===side);
                    if(!tag)return false;
                    plot.dispatchEvent(new PointerEvent('pointermove',
                        {clientX:r.left+tag.x,clientY:r.top+tag.y-4,bubbles:true}));
                    return q('#tip .fillInfo.targeted .dot')?.innerText===side
                        && q('#tip').innerText.includes(side==='B'?'买入':'卖出');
                });");
            await CaptureWindow("signals-hover");
            await Check("B/S light theme", @"
                plot.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
                click('#theme');return q('#tip').hidden && q('html').dataset.theme==='light';");
            await CaptureWindow("signals-paper");
            await Check("restore daily strategy", @"
                click('#theme');click('[data-period=day]');click('[data-focus=""g1.0""]');
                return q('html').dataset.theme==='dark' && q('#periodButtons .active').textContent==='日'
                    && q('#markToggle').getAttribute('aria-pressed')==='true' && !window.hengceUnsaved();");
        }

        private async Task CheckWorkbench() {
            await Check("three rows, compact quotes and visible 60 percent chart", @"
                const r=s=>q(s).getBoundingClientRect();
                return r('#quoteTape').height <= 32 && r('#quoteTape').right <= r('#sourceStatus').left+1 &&
                  document.querySelectorAll('.ticker').length===4 && !q('#quoteTape svg') &&
                  q('[data-quote=BTC]').title.includes('UTC') && !q('#chartStrategy') &&
                  r('#chartHeading').top >= r('#plot').top && r('#chartCard').bottom<=innerHeight+1 &&
                  Math.abs(r('.chartTitle').bottom-r('#plot').top)<2 &&
                  plot.clientHeight-35>=innerHeight*.6 && q('#chartHeading').innerText.includes('日收盘') &&
                  document.querySelectorAll('.benchTrack').length===2 &&
                  document.querySelectorAll('.riskPoint').length===4 &&
                  document.querySelectorAll('.miniTrace').length===4 &&
                  document.querySelectorAll('.miniTrace > *').length===4 &&
                  Array.from(document.querySelectorAll('.miniTrace')).every(el=>
                    el.querySelector('path[stroke]') && getComputedStyle(el.firstElementChild).fill==='none');");
            Program.Log(await core.ExecuteScriptAsync(
                "JSON.stringify({width:innerWidth,height:innerHeight,candlesAndVolume:document.querySelector('#plot').clientHeight-35})"));
            await CheckTradeMarkers();
            await Check("market controls and source times", @"
                click('#sourceStatus');
                return q('#marketPanel').matches(':popover-open') && q('#autoMarket').value==='5'
                  && !!q('#autoMarket').offsetWidth && !!q('#refreshMarket').offsetWidth &&
                  document.querySelectorAll('#marketSummary .quoteTimes div').length===4;");
            await CaptureWindow("market");
            await Check("date and capital flyout", @"
                click('#sourceStatus');click('#configButton');
                return q('#setup').matches(':popover-open') && !q('#marketPanel').matches(':popover-open')
                  && q('#periods .active').dataset.years==='5' && q('#capital').value==='10000'
                  && q('#configButton').title.includes(q('#start').value);");
            await CaptureWindow("settings");
            await Check("new strategy menu", @"
                click('#configButton');click('#strategyMenu');
                return q('#newStrategy').matches(':popover-open') && !!q('#create').offsetWidth &&
                  !!q('#composeStrategy').offsetWidth && !!q('#newStrategy [data-do=templates]').offsetWidth;");
            await CaptureWindow("new-strategy");
            await Check("risk selection and backtest context", @"
                click('#strategyMenu');
                const first=q('.perfTotal b').textContent;
                click('[data-risk-point=hold]');
                if(q('.strat.focus .stratMain').dataset.focus!=='hold')return false;
                click('[data-risk-point=""g1.0""]');
                if(q('.perfTotal b').textContent!==first)return false;
                click('[data-symbol=BTC]');click('[data-do=fit]');return true;");
            await ExpectResearch("Number(document.querySelector('#plot').dataset.stride)>1","grouped BTC display");
            await Check("BTC comparison, consolidated period and native close", @"
                return q('#periodButtons .active').textContent.includes('×'+plot.dataset.stride+' 合成')
                  && q('#chartHeading').innerText.includes('日收盘') && !q('.quoteDetails')
                  && q('#markToggle').getAttribute('aria-pressed')==='true';");
            await CaptureWindow("btc-daily");
            await Check("OHLC crosshair with actual dates", @"
                plot.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
                return !q('#tip').hidden && document.querySelectorAll('.priceValue').length===4 &&
                  q('.quoteDetails').textContent.includes('成交量') && q('.candleDate').textContent.includes('根');");
            await Check("restore legend and indicator settings", @"
                plot.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
                click('#indicatorButton');
                return q('#tip').hidden && q('#indicatorPanel').matches(':popover-open') &&
                  q('#overlay').value==='none' && q('#subchart').value==='VOL' && !!q('#colorToggle').offsetWidth;");
            await CaptureWindow("chart-settings");
            await Check("retain chart controls, switch back to QQQ", @"
                click('#indicatorButton');click('[data-view=return]');
                if(plot.dataset.kind!=='return'||plot.clientHeight<300)return false;
                click('[data-view=price]');click('[data-symbol=QQQ]');
                return plot.dataset.stride==='1' && !q('.flyout:popover-open') &&
                  q('#periodButtons .active').textContent==='日' && !window.hengceUnsaved();");
        }

        private async Task CheckUsability() {
            await CheckAppearance(true);
            await Check("dark theme, selected ticker and performance overview", @"
                return q('html').dataset.theme==='dark' && q('#quoteTape .active').dataset.quote==='QQQ'
                    && q('#chosenRule').textContent.includes('收盘价') && q('.perfMoney').textContent.includes('$')
                    && q('.chartCard').scrollWidth<=q('.chartCard').clientWidth+1;");
            await Check("light theme and retained model", @"
                const before=q('#table').innerText;
                click('#theme');return q('html').dataset.theme==='light' && q('#table').innerText===before;");
            await CheckAppearance(false);
            await CaptureWindow("light");
            await Check("light composer and preview", @"
                click('#strategyMenu');click('#composeStrategy');return q('#composer').open && !!q('.vReport') && !window.hengceUnsaved();");
            await CaptureWindow("composer-light");
            await Check("light research panel", @"
                click('#composeCancel');click('#openResearch');
                return !q('#composer').open && q('#research').open && !!q('#labStart');");
            await CaptureWindow("research-light");
            await Check("close light research panel","click('#labHide');return !q('#research').open;");
            await Check("Ctrl+N, default composer, indicator search", @"
                click('#theme');
                document.dispatchEvent(new KeyboardEvent('keydown',{key:'n',ctrlKey:true,cancelable:true}));
                return q('#composer').open&&!window.hengceUnsaved();");
            await CaptureWindow("composer");
            await Check("visible rule summary, action and indicator search", @"
                const rect=s=>q(s).getBoundingClientRect();
                if(rect('.vReport').bottom+10>rect('#composer .dialogFoot').top ||
                  rect('#composeRun').bottom+8>rect('#composer').bottom)return false;
                click('[data-pick-operand=""buy.0.left""]');
                const t=q('#operandSearch');t.value='均线';t.dispatchEvent(new Event('input',{bubbles:true}));
                return q('#operandPicker').open && !!q('[data-operand=MA]');");
            await CaptureWindow("indicators");
            await Check("presets, paired periods and unsaved prompt", @"
                click('#operandClose');click('[data-example=trend]');
                const v=q('[data-value=""buy.0.right.1""]');v.value='150';v.dispatchEvent(new Event('input',{bubbles:true}));
                if(!window.hengceUnsaved() || q('[data-value=""sell.0.right.1""]').value!=='150')return false;
                click('#composeCancel');const shown=q('#modal').open && !!q('[data-do=discardConditions]');
                click('#modalFoot [data-do=closeModal]');return shown && q('#composer').open;");
            await CaptureWindow("conditions");
            await Check("preview and committed results match", @"
                const before=q('[data-metric=total]').innerText,amount=q('[data-metric=end]').innerText;
                if(!q('#composeCode').textContent.includes('PNL <= -8%'))return false;
                click('#composeRun');
                return !q('#composer').open && !window.hengceUnsaved() &&
                 before===q('.perfTotal b').innerText && amount===q('.perfMoney b').innerText &&
                 document.querySelectorAll('#table tbody tr').length===5;");
            await Check("edit and remove isolated scratch strategy", @"
                click('.strat.focus [data-edit]');
                if(!q('#composer').open || q('[data-value=""sell.1.right.0""]').value!=='8')return false;
                click('#composeRemove');click('[data-do=confirmDelete]');
                click('.stratMain[data-focus=""g1.0""]');
                return document.querySelectorAll('#table tbody tr').length===4 && !q('#composer').open &&
                 !window.hengceUnsaved() && q('html').dataset.theme==='dark';");
            await Check("visual parameter list without typing code", @"
                click('#strategyMenu');click('#composeStrategy');click('#compareParams');
                click('[data-sweep-add=""100""]');click('[data-sweep-add=""150""]');
                return q('#composeCode').textContent.includes('对比周期 = [200, 100, 150]');");
            await Task.Delay(220);
            await Check("choose second preview", @"
                if(document.querySelectorAll('[data-trial]').length!==3)return false;
                click('[data-trial=""1""]');return q('[data-trial=""1""]').getAttribute('aria-pressed')==='true';");
            await CaptureWindow("compare");
            await Check("submit, reopen chosen parameter, remove all scratch variants", @"
                const amount=q('[data-metric=end]').innerText;
                click('#composeRun');
                if(q('.perfMoney b').innerText!==amount||document.querySelectorAll('#strats .strat').length!==7)return false;
                click('.strat.focus [data-edit]');
                if(!q('#composer').open || q('[data-trial=""1""]').getAttribute('aria-pressed')!=='true')return false;
                click('#composeRemove');click('[data-do=confirmDelete]');click('.stratMain[data-focus=""g1.0""]');
                return !window.hengceUnsaved() && document.querySelectorAll('#table tbody tr').length===4;");
            var lastSize = ClientSize;
            ClientSize = new System.Drawing.Size((int)(lastSize.Width*840.0/1440),(int)(lastSize.Height*585.0/942));
            await ExpectResearch("document.querySelector('#toast').hidden", "strategy notice has cleared");
            await CaptureWindow("compact");
            await Check("compact desktop fits the available width", @"
                const fits=s=>q(s).scrollWidth<=q(s).clientWidth+2;
                return plot.clientHeight-35>=innerHeight*.6 && document.body.scrollWidth<=innerWidth && ['#setup','.topbar','#performance','#chartCard','#quoteTape'].every(fits);");
            ClientSize = lastSize;
            await Task.Delay(180);
        }

        // This path is only called for the explicit --self-test flag, in a new private data directory.
        private async Task RunChecks() {
            if (stage == 1) {
                await Check("appearance restored after reload","return q('html').dataset.theme==='dark' && localStorage.getItem('hengce.theme.1')==='dark';");
                await Check("workspace persistence after reload",
                    "return document.querySelectorAll('#table tbody tr').length===6 && q('#strats').textContent.includes('自测均线') && !window.hengceUnsaved();");
                if (Program.OnlineTest) await Check("market cache restored from disk",
                    "return q('#sourceStatus').dataset.status==='cache' && document.querySelectorAll('[data-quote]').length===4;");
                await Check("restore research after reload", "click('#openResearch');return true;");
                await ExpectResearch("document.querySelector('#lrLoadPoint')", "restore saved progress control");
                await Check("read snapshot", "click('#lrLoadPoint');click('#lrReadPoint');return true;");
                await ExpectResearch("document.querySelector('#research').dataset.status==='paused'", "preserved task loaded, waiting for user");
                await Check("resume frozen QQQ test",
                    "click('#labPause');return q('#labContext').textContent.includes('QQQ');");
                await ResearchIdle("resume after WebView reload");
                await Check("saved grid, untouched 6-strategy workspace",
                    "const ok=q('#labStatus').textContent.includes('96 组')&&!!q('[data-result]');click('#labHide');return ok&&document.querySelectorAll('#table tbody tr').length===6;");
                Program.Log("PASS");
                Program.ExitCode = 0;
                closing = true;
                deadline.Stop();
                BeginInvoke(new Action(Close));
                return;
            }
            await Check("desktop origin + QQQ + 4 strategies", @"
                return location.origin==='https://hengce.localhost' && q('html.desktop')!==null
                && q('#chartHeading').textContent.includes('QQQ') && document.querySelectorAll('#table tbody tr').length===4
                && plot.dataset.kind==='price' && Number(plot.dataset.count)>=20 && plot.dataset.stride==='1';");
            await Check("solid candle body pixels", @"
                const ctx=plot.getContext('2d'),w=plot.width,h=Math.floor(plot.height*.71),p=ctx.getImageData(0,0,w,h).data;
                let up=0,down=0;
                for(let y=0;y<h-2;y++)for(let x=0;x<w-2;x++){
                  const k=4*(x+y*w);
                  if(!((p[k]===82&&p[k+1]===186&&p[k+2]===156)||(p[k]===217&&p[k+1]===99&&p[k+2]===93)))continue;
                  if([4,8,4*w,4*w+8,8*w,8*w+8].every(d=>p[k]===p[k+d]&&p[k+1]===p[k+d+1]&&p[k+2]===p[k+d+2])){
                    if(p[k]===82)up++;else down++;
                  }
                }
                return up>5 && down>5 || [up,down,w,h];");
            if(Program.OnlineTest){
                await LiveBatch(true);
                await LiveBatch(false);
                await ExpectResearch("document.querySelector('#toast').hidden", "market update notice has cleared");
            }
            await CaptureWindow("startup");
            await CheckWorkbench();
            await CheckUsability();
            await CheckResearch();
            await Check("hourly interval + 90 days + ET bar clock", @"
                click('[data-period=hour]');
                return q('#frequency').value==='hour' && q('[data-years=""90""]').classList.contains('active') &&
                 q('#runContext').textContent.includes('小时线') && q('#visibleRange').textContent.includes('小时') &&
                 q('#hourNote').textContent.includes('纽约') && !q('#hourNote').hidden;");
            await CaptureWindow("hourly");
            await Check("BTC and VOO intraday strategy runs", @"
                click('[data-symbol=VOO]');if(!q('#chartHeading').textContent.includes('VOO'))return false;
                click('[data-symbol=BTC]');if(!q('#chartHeading').textContent.includes('BTC'))return false;
                return q('#frequency').value==='hour' && q('#hourNote').textContent.includes('UTC')&&
                 document.querySelectorAll('#table tbody tr').length===4;");
            await CaptureWindow("btc");
            await CheckThroughput();
            await Check("back to original daily period", @"
                click('[data-symbol=QQQ]');click('[data-period=day]');
                return q('#frequency').value==='day' && q('[data-years=""5""]').classList.contains('active');");
            await Check("week/month, VOO and BTC", @"
                click('[data-period=week]');if(!q('#visibleRange').textContent.includes('周 K'))return false;
                click('[data-period=month]');if(!q('#visibleRange').textContent.includes('月 K'))return false;
                click('[data-period=day]');
                for(const id of ['VOO','BTC','QQQ']){
                    click('[data-symbol='+id+']');
                    if(!q('#chartHeading').textContent.includes(id)||plot.dataset.kind!=='price')return id;
                }
                return true;");
            await Check("dual parameter rule and unsaved flag", @"
                click('#strategyMenu');click('#create');q('#ruleName').value='自测均线';
                const box=q('#ruleCode'); box.value='N = [50, 100]\n买入: CLOSE > MA(N)\n卖出: CLOSE < MA(N)';
                box.dispatchEvent(new Event('input',{bubbles:true}));
                return window.hengceUnsaved() && q('#catalogCount').textContent*1>40;");
            await CaptureWindow("rule");
            await Check("run and compare", @"
                click('#saveRule');
                if(document.querySelectorAll('#table tbody tr').length!==6 || window.hengceUnsaved())return q('#check').textContent;
                click('[data-view=return]');if(document.querySelectorAll('.legend').length!==6)return false;
                click('[data-view=draw]');if(plot.dataset.kind!=='draw')return false;
                click('[data-view=price]');return plot.dataset.kind==='price';");
            await CheckExport("saveConfig", "json", "自测均线");
            await CheckExport("csv", "csv", "自测均线");
            if (IsValidExport("../file.json")||IsValidExport("Fathom_bad.exe")||IsValidExport("Fathom_..\\bad.csv"))
                throw new Exception("Save path validation");
            Program.Log("OK export path restrictions");
            stage = 1;
            core.Reload();
        }
    }
}
