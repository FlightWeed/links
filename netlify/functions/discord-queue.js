const crypto = require("node:crypto");
const { getRedis, json, hasSession, requireSameOrigin, validHttpsUrl } = require("./_shared");
const KEY = "discord:invite_queue";
const LIFETIME_KEY = "discord:invite_queue:lifetime_completed";
function id(){return crypto.randomBytes(9).toString("hex");}
exports.handler=async event=>{
 if(!hasSession(event))return json(401,{error:"Please sign in again."});
 if(event.httpMethod!=="POST")return json(405,{error:"Method not allowed"},{allow:"POST"});
 if(!requireSameOrigin(event))return json(403,{error:"Origin rejected"});
 let body;try{body=JSON.parse(event.body||"{}")}catch{return json(400,{error:"Invalid JSON."})}
 try{
  const redis=getRedis();let queue=await redis.get(KEY)||{items:[],currentId:null};
  if(!Array.isArray(queue.items))queue={items:[],currentId:null};
  let lifetimeCompleted=await redis.get(LIFETIME_KEY);
  if(lifetimeCompleted===null||lifetimeCompleted===undefined){lifetimeCompleted=queue.items.filter(x=>x.status==="done").length;await redis.set(LIFETIME_KEY,lifetimeCompleted);}
  if(body.action==="list")return json(200,{queue,lifetimeCompleted:Number(await redis.get(LIFETIME_KEY)||0)});
  if(body.action==="add"){
   if(!Array.isArray(body.urls)||!body.urls.length)return json(400,{error:"Add at least one URL."});
   const urls=body.urls.map(x=>String(x).trim());
   if(urls.some(x=>!validHttpsUrl(x)))return json(400,{error:"Only valid HTTPS URLs can be queued."});
   for(const url of urls)queue.items.push({id:id(),url,status:"pending",createdAt:Date.now()});
  }else if(body.action==="delete"){
   const index=queue.items.findIndex(x=>x.id===body.id);if(index<0)return json(404,{error:"Queue item not found."});queue.items.splice(index,1);if(queue.currentId===body.id)queue.currentId=null;
  }else if(body.action==="send-next"){
   const webhook=process.env.DISCORD_QUEUE_WEBHOOK_URL;
   if(!webhook)return json(503,{error:"Discord webhook is not configured in Netlify environment variables."});
   let target=queue.items.find(x=>x.status==="pending");
   if(!target)return json(200,{queue,sent:false,message:"No links are waiting."});
   if(target.status==="done")return json(400,{error:"That invite is already completed. Select a waiting invite."});
   let parsed;try{parsed=new URL(webhook)}catch{return json(503,{error:"Discord webhook configuration is invalid."})}
   if(parsed.hostname!=="discord.com"&&parsed.hostname!=="discordapp.com")return json(503,{error:"Webhook must be a Discord webhook URL."});
   const embedDescription = [
"1️⃣ Download the app **TikTok Pro** from the App Store",
"",
"2️⃣ Create or Login to an account",
"",
"3️⃣ Click & Accept this invite to get roles and access to the channels CLICK HERE👇",
"",
"**"+target.url+" **",
"",
"4️⃣ You will be automatically redirected back to the discord and granted FULL ACCESS ‼️",
"",
"5️⃣ Enjoy 😉"
].join("\n");
   const postUrl=new URL(webhook);postUrl.searchParams.set("wait","true");
   const response=await fetch(postUrl.toString(),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({content:"**@everyone claim your Læks👇**",embeds:[{description:embedDescription,image:{url:"https://i.imgur.com/DTh3QtA.jpg"}}],allowed_mentions:{parse:["everyone"]}})});
   if(!response.ok)return json(502,{error:"Discord did not accept the message. The queue was not advanced."});
   let sentMessage;try{sentMessage=await response.json()}catch{return json(502,{error:"Discord sent the message but did not return its message ID. The previous message was left untouched."})}
   const previousMessageId=queue.lastDiscordMessageId;
   queue.lastDiscordMessageId=sentMessage.id||null;
   if(previousMessageId&&sentMessage.id){
    const deleteUrl=new URL(webhook);deleteUrl.pathname=deleteUrl.pathname+"/messages/"+encodeURIComponent(previousMessageId);deleteUrl.search="";
    const deletion=await fetch(deleteUrl.toString(),{method:"DELETE"});
    if(!deletion.ok)console.warn("Could not delete previous Discord queue message:",deletion.status);
   }
   const previousCurrent=queue.items.find(x=>x.id===queue.currentId);
   if(previousCurrent&&previousCurrent.status!=="done"){
    previousCurrent.status="done";previousCurrent.doneAt=Date.now();
    await redis.set(LIFETIME_KEY,Number(await redis.get(LIFETIME_KEY)||0)+1);
   }
   target.status="sent";target.sentAt=Date.now();queue.currentId=target.id;
  }else if(body.action==="reset"){
   queue.items.forEach(item=>{item.status="pending";delete item.sentAt;delete item.doneAt;});
   queue.currentId=null;
  }else if(body.action==="previous"){
   const previous=queue.items.filter(x=>x.status==="done").sort((a,b)=>(b.doneAt||b.sentAt||0)-(a.doneAt||a.sentAt||0))[0];
   if(!previous)return json(200,{queue,lifetimeCompleted:Number(await redis.get(LIFETIME_KEY)||0),found:false});
   queue.currentId=previous.id;
  }else if(body.action==="done"){
   const target=queue.items.find(x=>x.id===queue.currentId);
   if(!target)return json(200,{queue,updated:false});
   if(target.status!=="done")await redis.set(LIFETIME_KEY,Number(await redis.get(LIFETIME_KEY)||0)+1);
   target.status="done";target.doneAt=Date.now();queue.currentId=null;
  }else return json(400,{error:"Unknown queue action."});
  await redis.set(KEY,queue);return json(200,{queue,lifetimeCompleted:Number(await redis.get(LIFETIME_KEY)||0),sent:body.action==="send-next",updated:body.action==="done"});
 }catch(e){console.error("Discord queue error:",e.message);return json(503,{error:"Queue storage or Discord service unavailable."})}
};