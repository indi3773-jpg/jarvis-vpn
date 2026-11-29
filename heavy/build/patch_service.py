#!/usr/bin/env python3
import os

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)
SRC = os.path.join(PROJ, "src", "com.proxytune.service", "proxy_service.js")
DST = os.path.join(HERE, "src", "proxy_service.js")


def replace_once(text, old, new, label):
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"[FATAL] {label}: expected 1 occurrence, got {count}")
    return text.replace(old, new, 1)


NEW_FUNCTIONS = r'''function extractLinksFromText(text){var n=String(text||"").trim(),out=[],seen={};function add(link,name){link=String(link||"").trim().replace(/[\),.;\]]+$/,"");if(!link||seen[link])return;if(!/^(vless|trojan|vmess|ss|socks5):\/\//i.test(link)&&!(link.indexOf("[Interface]")>=0&&link.indexOf("[Peer]")>=0))return;if(!name){var p=link.indexOf("#");name="Сервер "+(out.length+1);if(p>=0)try{name=decodeURIComponent(link.substring(p+1))}catch(e){name=link.substring(p+1)}}seen[link]=1;out.push({name:name,link:link})}if(n.indexOf("[Interface]")>=0&&n.indexOf("[Peer]")>=0){add(n,"AmneziaWG Сервер");return out}if(n.charAt(0)==="{"||n.charAt(0)==="["){try{var a=JSON.parse(n);if(a&&Array.isArray(a.links)){a.links.forEach(function(x){if("string"==typeof x)add(x);else x&&x.link&&add(x.link,x.name)});if(out.length)return out}var f=expandJsonProfiles(a);f.forEach(function(p){var u=convertJsonToUri(p);if(u)add(u)});if(out.length)return out}catch(e){}}var re=/(vless|trojan|vmess|ss|socks5):\/\/[^\r\n"'<>\s]+/gi,m;while((m=re.exec(n)))add(m[0]);if(out.length)return out;if(n.indexOf("://")<0&&n.indexOf("{")<0&&n.length>20){var b=n.replace(/[\r\n\s]/g,"").replace(/-/g,"+").replace(/_/g,"/");while(b.length%4)b+="=";var d=decodeBase64(b);if(d&&d!==n)return extractLinksFromText(d)}return out}function extractSubscriptionUrls(text){var re=/https?:\/\/[^\s<>"']+/gi,out=[],seen={},m;while((m=re.exec(String(text||"")))){var u=m[0].replace(/[\),.;\]]+$/,"");u&&!seen[u]&&(seen[u]=1,out.push(u))}return out}function saveSubscription(url,links){if(!url)return;try{fs.writeFileSync(SUBSCRIPTION_FILE,JSON.stringify({url:url||"",links:links||[],updated:Date.now()},null,2))}catch(e){}}function downloadSubscription(url,cb){var done=false;function finish(e,b){if(done)return;done=true;cb(e,b)}var target=url;if(target.indexOf("hwid=")<0)target+=(target.indexOf("?")>=0?"&":"?")+"hwid="+encodeURIComponent(deviceHwid);execFile(MODERN_CURL,["-s","-L","-k","--connect-timeout","5","--max-time","15","-A","Happ/3.26.2","-H","X-HWID: "+deviceHwid,target],{timeout:20000,maxBuffer:5242880},function(err,out){if(!err&&out&&!/^\s*</.test(out))return finish(null,out);nativeDownload(target,finish)})}function nativeDownload(url,cb){var done=false;function finish(e,b){if(done)return;done=true;cb(e,b)}function get(u,depth,cookie){if(depth>8)return finish(new Error("Цикл перенаправлений"));var a=urlModule.parse(u),lib="https:"===a.protocol?https:http,headers={"User-Agent":"Happ/3.26.2",Accept:"application/json, text/plain, */*","Accept-Language":"ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7","Accept-Encoding":"gzip, deflate","X-HWID":deviceHwid,Host:a.hostname};cookie&&(headers.Cookie=cookie);var req=lib.request({hostname:a.hostname,port:a.port||("https:"===a.protocol?443:80),path:a.path,method:"GET",headers:headers,rejectUnauthorized:!1,servername:a.hostname},function(res){var c=cookie||"";if(res.headers["set-cookie"]){var sc=res.headers["set-cookie"];c=Array.isArray(sc)?sc.map(function(x){return x.split(";")[0]}).join("; "):sc.split(";")[0]}if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){var loc=res.headers.location;res.resume();if(0===loc.indexOf("happ://"))try{var q=urlModule.parse(loc,true);loc=q.query&&q.query.url?q.query.url:(loc.match(/https?:\/\/[^\s]+/i)||[loc])[0]}catch(e){}if(!/^https?:\/\//i.test(loc))loc=urlModule.resolve(u,loc);return get(loc,depth+1,c)}var stream=res;"gzip"===res.headers["content-encoding"]?stream=res.pipe(zlib.createGunzip()):"deflate"===res.headers["content-encoding"]&&(stream=res.pipe(zlib.createInflate()));var body="",tooBig=false;stream.on("data",function(d){if(tooBig)return;body+=d;if(body.length>1048576){tooBig=true;req.abort();finish(new Error("Ответ сервера слишком большой"))}});stream.on("error",function(e){finish(new Error("Ошибка чтения ответа: "+e.message))});stream.on("end",function(){if(tooBig)return;if(200!==res.statusCode)return finish(new Error("Ошибка HTTP "+res.statusCode));finish(null,body)})});req.on("error",function(e){finish(new Error("Сбой сети HTTP: "+e.message))});req.setTimeout(1e4,function(){req.abort();finish(new Error("Таймаут соединения"))});req.end()}get(url,0,"")}function probeLink(lnk,cb){var done=false;function finish(r){if(done)return;done=true;cb(r)}var r=UniversalParser(lnk);if(!r||!r.server)return finish({ok:false,error:"parse"});if("amneziawg"===r.type){var t0=Date.now(),s=net.connect(r.server_port||51820,r.server);return s.setTimeout(3000),s.on("connect",function(){s.destroy();finish({ok:true,latency:Date.now()-t0,probe:"tcp"})}),s.on("timeout",function(){s.destroy();finish({ok:false,error:"timeout"})}),void s.on("error",function(){finish({ok:false,error:"tcp"})})}dns.lookup(r.server,4,function(err,ip){if(err||!ip)return finish({ok:false,error:"dns"});r.server=ip;dns.lookup("www.gstatic.com",4,function(terr,tip){if(terr||!tip)return finish({ok:false,error:"dns-target"});var port=0;try{var srv=net.createServer();srv.on("error",function(){finish({ok:false,error:"port"})});srv.listen(0,"127.0.0.1",function(){port=srv.address().port;srv.close(function(){var file=RUNTIME_PATH+"/probe-"+process.pid+"-"+port+".json",child=null,ready=false,killed=false,started=Date.now();function cleanup(){if(killed)return;killed=true;try{child&&child.kill("SIGKILL")}catch(e){}try{fs.unlinkSync(file)}catch(e){}}function fail(x){cleanup();finish({ok:false,error:x})}try{fs.chmodSync(BIN_XRAY,493)}catch(e){}try{var cfg=generateXrayConfig(r,false);cfg.inbounds=[{tag:"socks-in",listen:"127.0.0.1",port:port,protocol:"socks",settings:{udp:false}}];cfg.routing={rules:[]};fs.writeFileSync(file,JSON.stringify(cfg));child=cp.spawn(BIN_XRAY,["run","-config",file],{stdio:["ignore","ignore","pipe"]})}catch(e){return fail("config")}child.stderr.on("data",function(){});child.on("error",function(){fail("spawn")});child.on("exit",function(){ready||fail("xray-exit")});var poll=setInterval(function(){var c=net.connect(port,"127.0.0.1");c.on("connect",function(){c.destroy();ready||(ready=true,clearInterval(poll),runCurl())});c.on("error",function(){Date.now()-started>3500&&(clearInterval(poll),fail("start-timeout"))});c.setTimeout(400,function(){c.destroy()})},150);setTimeout(function(){ready||fail("probe-timeout")},8000);function runCurl(){var args=["-sS","-k","--socks5","127.0.0.1:"+port,"--resolve","www.gstatic.com:443:"+tip,"--connect-timeout","4","--max-time","6","-o","/dev/null","-w","%{http_code}","https://www.gstatic.com/generate_204"];execFile(MODERN_CURL,args,{timeout:8000},function(e,out){var code=String(out||"").trim();cleanup();e?finish({ok:false,error:"curl"}):finish({ok:"204"===code,latency:Date.now()-started,error:"204"===code?null:"http-"+code})})}})})}catch(e){finish({ok:false,error:"exception"})}})})}function autoSelectBest(lnks,cb){var q=lnks.slice(0,12).map((function(x){return"string"==typeof x?x:x&&x.link})).filter(Boolean),results=[],index=0,active=0,best=null;if(!q.length)return cb(null,[]);function next(){while(active<3&&index<q.length){var link=q[index++];active++;probeLink(link,function(res){active--;var item={link:link,ok:!!(res&&res.ok),latency:res&&res.latency||0,error:res&&res.error||null};results.push(item);item.ok&&(!best||item.latency<best.latency)&&(best=item);if(index>=q.length&&0===active)return cb(best?best.link:null,results);next()})}}next()}function verifyVpn(cb){dns.lookup("www.gstatic.com",4,function(err,ip){if(err||!ip)return cb(false,{error:"dns"});execFile(MODERN_CURL,["-4","-sS","-k","-o","/dev/null","--connect-timeout","4","--max-time","8","--interface","tun0","--resolve","www.gstatic.com:443:"+ip,"-w","%{http_code}","https://www.gstatic.com/generate_204"],{timeout:10000},function(e,out){var code=String(out||"").trim();cb(!e&&"204"===code,{httpCode:code,error:e?e.message:null})})})}'''

VMESS_BRANCH = r'''if(0===e.indexOf("vmess://"))try{var vc=JSON.parse(decodeBase64(e.substring(8).trim())),vd={type:"vmess",server:vc.add||vc.address,server_port:parseInt(vc.port,10)||443,uuid:vc.id||vc.uuid,alterId:parseInt(vc.aid||vc.alterId||0,10)||0,security:vc.scy||vc.security||"auto"},vt=vc.net||vc.type||"tcp",vh=vc.host||vc.sni||vc.add;if("ws"===vt)vd.transport={type:"ws",path:vc.path||"/",headers:{Host:vc.host||vh}};else if("grpc"===vt)vd.transport={type:"grpc",service_name:vc.path||vc.serviceName||"",multi_mode:!1};else if("xhttp"===vt||"httpupgrade"===vt)vd.transport={type:vt,path:vc.path||"/",host:[vc.host||vh]};if("tls"===vc.tls||"tls"===vc.security)vd.tls={enabled:!0,server_name:vc.sni||vc.host||vc.add};return vd}catch(e){return null}'''

PARSE_SUB_HANDLER = r'''if("GET"===e.method&&"/subscription"===e.url){try{var sub=JSON.parse(fs.readFileSync(SUBSCRIPTION_FILE,"utf8"));return sendJson(t,200,{success:!0,url:sub.url||"",links:Array.isArray(sub.links)?sub.links:[]})}catch(e){return sendJson(t,200,{success:!0,url:"",links:[]})}}if("POST"===e.method&&"/parse-sub"===e.url){var s="";return e.on("data",(function(e){s+=e})),void e.on("end",(function(){var r;try{r=JSON.parse(s)}catch(e){return sendJson(t,400,{success:!1,error:"Некорректный JSON"})}function fail(msg){try{fs.writeFileSync(PARSE_ERROR_LOG,"TIME: "+(new Date).toISOString()+"\nERROR: "+msg+"\n")}catch(e){}sendJson(t,400,{success:!1,error:msg})}function finishLinks(links,subUrl){if(!links||!links.length)return fail("Серверы не найдены. Проверьте ключ или подписку.");saveSubscription(subUrl||"",links);autoSelectBest(links,(function(sel,results){if(sel&&findLinkIndex(sel)<0){if(linkHistory.length>=8)for(var i=linkHistory.length-1;i>=0;i--)if(!linkHistory[i].fav){linkHistory.splice(i,1);break}linkHistory.unshift({link:sel,fav:!1})}if(sel){currentLink=sel,hasLink=!0;try{fs.writeFileSync(LINK_FILE,currentLink),fs.writeFileSync(HISTORY_FILE,JSON.stringify(linkHistory))}catch(e){}}if(!r.autoStart)return sendJson(t,200,{success:!0,links:links,autoSelected:sel||null,results:results});if(!sel)return sendJson(t,200,{success:!1,started:!1,running:!1,links:links,autoSelected:null,results:results,error:"Не найдено рабочих узлов. Проверьте ключ или лимит устройств провайдера."});isBusy=!0,prepareStartScript(sel,(function(e,n){if(e)return isBusy=!1,sendJson(t,200,{success:!1,started:!1,running:!1,links:links,autoSelected:sel,results:results,error:e.message});execRoot(n,(function(e){if(isBusy=!1,e)return sendJson(t,200,{success:!1,started:!1,running:!1,links:links,autoSelected:sel,results:results,error:e.message});verifyVpn((function(e){sendJson(t,200,{success:e,started:!0,running:e,links:links,autoSelected:sel,results:results,error:e?null:"Ядро запущено, но проверка VPN не прошла. Откройте диагностику."})}))}))}))}))}var text=String(r.text||"").trim(),direct=extractLinksFromText(text),urls=extractSubscriptionUrls(text);if(!r.url&&urls.length&&(r.url=urls[0]),direct.length)finishLinks(direct,r.url||"");else if(r.url){if(!/^https?:\/\//i.test(r.url))return fail("Неверный формат ссылки подписки");downloadSubscription(r.url,(function(e,n){if(e)return fail(e);var links=extractLinksFromText(n);finishLinks(links,r.url)}))}else fail("Серверы не найдены. Вставьте ключ или ссылку подписки.")}))}'''


OLD_LUNA_AUTOSTART = r'''    /usr/bin/luna-send -n 1 -a "+APP_ID+" luna://"+SERVICE_ID+"/autostart '{}' > /dev/null 2>&1\n) &\n";'''

NEW_DIRECT_AUTOSTART = r'''    cd /media/developer/apps/usr/palm/services/com.proxytune.service || exit 0\n    if ! curl -fsS --max-time 1 http://127.0.0.1:8888/status >/dev/null 2>&1; then\n        nohup /usr/bin/node proxy_service.js >>/tmp/proxytune_service.log 2>&1 </dev/null &\n    fi\n    i=0\n    while [ $i -lt 10 ]; do\n        curl -fsS --max-time 1 http://127.0.0.1:8888/status >/dev/null 2>&1 && break\n        sleep 1\n        i=$((i+1))\n    done\n    if ! curl -fsS --max-time 2 http://127.0.0.1:8888/status 2>/dev/null | grep -q '\"running\":true'; then\n        curl -sS --max-time 30 -X POST http://127.0.0.1:8888/start-vpn >/dev/null 2>&1 || true\n    fi\n) &\n";'''


def main():
    with open(SRC, "r", encoding="utf-8") as f:
        src = f.read()

    src = replace_once(
        src,
        'MODE_FILE=SAVE_PATH+"/mode.txt",SPLIT_NETS=',
        'MODE_FILE=SAVE_PATH+"/mode.txt",SUBSCRIPTION_FILE=SAVE_PATH+"/subscription.json",SPLIT_NETS=',
        "subscription constant",
    )

    start = src.index("function probeLink(")
    end = src.index("function prepareStartScript(", start)
    src = src[:start] + NEW_FUNCTIONS + src[end:]

    src = replace_once(
        src,
        'if(0===e.indexOf("trojan://"))try{',
        VMESS_BRANCH + 'if(0===e.indexOf("trojan://"))try{',
        "vmess parser",
    )

    src = replace_once(
        src,
        '}else"trojan"===e.type?n.settings.servers=',
        '}else"vmess"===e.type?n.settings.vnext=[{address:e.server,port:e.server_port,users:[{id:e.uuid,alterId:e.alterId||0,security:e.security||"auto",level:8}]}]:"trojan"===e.type?n.settings.servers=',
        "vmess outbound",
    )

    start = src.index('if("POST"===e.method&&"/parse-sub"===e.url){')
    end = src.index('if("POST"===e.method&&"/send-link"===e.url){', start)
    src = src[:start] + PARSE_SUB_HANDLER + src[end:]

    src = replace_once(
        src,
        OLD_LUNA_AUTOSTART,
        NEW_DIRECT_AUTOSTART,
        "direct autostart",
    )

    src = replace_once(
        src,
        'try{var l=new(require("webos-service"))(SERVICE_ID);',
        'if(fs.existsSync(AUTOSTART_FLAG)&&hasLink&&!fs.existsSync(RUN_FLAG))prepareStartScript(currentLink,(function(e,t){!e&&t&&execRoot(t,(function(){}))}));try{var l=new(require("webos-service"))(SERVICE_ID);',
        "autostart vpn on service start",
    )

    src = replace_once(
        src,
        'if("GET"!==e.method||"/"!==e.url)if("GET"!==e.method||"/css/phone.css"!==e.url)if("GET"!==e.method||"/help.png"!==e.url)if("GET"!==e.method||"/status"!==e.url){',
        'if("GET"===e.method&&["/donation-qr.png","/donation.js","/feedback.js","/qrcode.min.js"].indexOf(e.url)>=0){var mime={"/donation-qr.png":"image/png","/donation.js":"application/javascript","/feedback.js":"application/javascript","/qrcode.min.js":"application/javascript"}[e.url];try{var asset=fs.readFileSync(BASE_PATH+e.url);t.writeHead(200,{"Content-Type":mime,"Cache-Control":"no-cache"});t.end(asset)}catch(assetError){t.writeHead(404);t.end("")}return}if("GET"!==e.method||"/"!==e.url)if("GET"!==e.method||"/css/phone.css"!==e.url)if("GET"!==e.method||"/help.png"!==e.url)if("GET"!==e.method||"/status"!==e.url){',
        "mobile support assets",
    )

    os.makedirs(os.path.dirname(DST), exist_ok=True)
    with open(DST, "w", encoding="utf-8") as f:
        f.write(src)
    print("OK:", DST, len(src))


if __name__ == "__main__":
    main()
