using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace HengCe {
    internal sealed partial class Workspace {
        // The UI can ask for one of two refreshes, never a user-supplied URL or file.
        private static readonly Dictionary<string,string> Tickers = new Dictionary<string,string> {
            {"VOO","VOO"}, {"QQQ","QQQ"}, {"BTC","BTC-USD"}, {"VIX","%5EVIX"}
        };
        private static readonly HttpClient MarketClient = CreateMarketClient();
        private readonly SemaphoreSlim slots = new SemaphoreSlim(3);
        private bool syncing;
        private DateTime allowedSyncUtc = DateTime.MinValue;

        private static HttpClient CreateMarketClient() {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            var handler = new HttpClientHandler {
                AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate,
                AllowAutoRedirect = false, UseCookies = false
            };
            var client = new HttpClient(handler);
            client.Timeout = TimeSpan.FromSeconds(20);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Fathom/1.6");
            client.DefaultRequestHeaders.CacheControl = new System.Net.Http.Headers.CacheControlHeaderValue { NoCache=true };
            return client;
        }

        private static string MarketAddress(string symbol, bool daily, bool full) {
            if (daily && symbol == "VIX")
                return "https://cdn-api.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv";
            string range = daily ? "range=30y&interval=1d" :
                "range=" + (full ? "730d" : "5d") + "&interval=1h&includePrePost=false";
            return "https://query1.finance.yahoo.com/v8/finance/chart/" + Tickers[symbol] +
                "?" + range + "&events=div%2Csplits%2CcapitalGains";
        }

        private async Task RequestData(string symbol, bool daily, bool full) {
            string key = (daily ? "day/" : "hour/") + symbol;
            string payload;
            await slots.WaitAsync();
            try {
                if (closing || IsDisposed) return;
                using (var result = await MarketClient.GetAsync(MarketAddress(symbol,daily,full),
                        HttpCompletionOption.ResponseHeadersRead)) {
                    if (!result.IsSuccessStatusCode) {
                        payload = "error/" + key + "\nHTTP " + (int)result.StatusCode;
                    } else {
                        if (result.Content.Headers.ContentLength > 12000000)
                            throw new InvalidDataException("response too large");
                        using (var input = await result.Content.ReadAsStreamAsync())
                        using (var data = new MemoryStream())
                        using (var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(18)))
                        using (timeout.Token.Register(delegate { input.Dispose(); })) {
                            var buf = new byte[65536];
                            int count;
                            while ((count=await input.ReadAsync(buf,0,buf.Length,timeout.Token))>0) {
                                if (data.Length + count > 12000000) throw new InvalidDataException("response too large");
                                data.Write(buf,0,count);
                            }
                            payload = "part/" + key + "\n" + Encoding.UTF8.GetString(data.ToArray());
                            Program.Log(key+" "+data.Length+" bytes");
                        }
                    }
                }
            } catch (OperationCanceledException) { payload = "error/"+key+"\n请求超时"; }
              catch (Exception ex) {
                Program.Log("feed error " + key + " " + ex.GetBaseException().Message);
                payload = "error/"+key+"\n网络或数据不可用";
            } finally { slots.Release(); }
            if (!closing && !IsDisposed) Notify("feed/" + payload);
        }

        private async void Synchronize(bool full) {
            if (syncing || closing || IsDisposed) return;
            if (Program.Testing && !Program.OnlineTest) {
                Notify("feed/blocked\n离线自测");
                return;
            }
            if (!Program.Testing && DateTime.UtcNow<allowedSyncUtc) {
                int seconds = (int)Math.Ceiling((allowedSyncUtc-DateTime.UtcNow).TotalSeconds);
                Notify("feed/blocked\n请在 " + seconds + " 秒后再次刷新");
                return;
            }
            syncing=true;
            try {
                var tasks = new List<Task>();
                foreach (string ticker in Tickers.Keys) tasks.Add(RequestData(ticker,false,full));
                if (full) foreach (string ticker in Tickers.Keys) tasks.Add(RequestData(ticker,true,true));
                await Task.WhenAll(tasks);
                if(!closing && !IsDisposed) Notify("feed/done\n" + (full ? "full" : "quick"));
            } catch (Exception e) {
                Program.Log("feed failure " + e.GetBaseException().Message);
                if(!closing && !IsDisposed) Notify("feed/blocked\n行情同步失败，请稍后再试");
            } finally {
                syncing=false;
                allowedSyncUtc=DateTime.UtcNow.AddSeconds(12);
            }
        }
    }
}
