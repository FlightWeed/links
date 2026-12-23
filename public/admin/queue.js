const q$=id=>document.getElementById(id);
let queueState={items:[],currentId:null,selectedId:null,lifetimeCompleted:0};
function qNotice(message,error=false){const el=q$("queue-status");el.textContent=message||"";el.style.color=error?"#b91c1c":"#166534";}
async function qRequest(action,extra={}){
 let r;
 try{r=await fetch("/.netlify/functions/discord-queue",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"content-type":"application/json"},body:JSON.stringify({action,...extra})});}
 catch(e){throw new Error("Could not reach the queue function. Check your connection and whether the latest Netlify deploy is published.");}
 let d={};try{d=await r.json()}catch{}
 if(!r.ok)throw new Error(d.error||("Queue request failed (HTTP "+r.status+")."));
 return d;
}
function qRender(){
 const items=queueState.items||[],remaining=items.filter(x=>x.status!=="done").length,done=items.length-remaining;
 q$("queue-remaining").textContent=remaining;q$("queue-done").textContent=done;q$("queue-total").textContent=items.length;q$("queue-lifetime").textContent=queueState.lifetimeCompleted||0;
 const current=items.find(x=>x.id===queueState.currentId),selected=items.find(x=>x.id===queueState.selectedId);
 q$("queue-current").textContent=selected?"Selected invite: "+selected.url:(current?"Current invite: "+current.url:"No current invite selected.");
 const root=q$("queue-list");root.replaceChildren();
 items.forEach((item,index)=>{
  const row=document.createElement("div");
  row.className="queue-item"+(item.status==="done"?" done":"")+(item.id===queueState.currentId?" current":"")+(item.id===queueState.selectedId?" selected":"");
  const left=document.createElement("button");left.type="button";left.className="queue-link-select";left.textContent=(index+1)+". "+item.url;left.disabled=item.status==="done";left.title="Select this invite as current";
  left.addEventListener("click",async()=>{left.disabled=true;try{const d=await qRequest("select",{id:item.id});queueState=d.queue;queueState.lifetimeCompleted=Number(d.lifetimeCompleted??queueState.lifetimeCompleted??0);qRender();qNotice("Selected invite "+(index+1)+".")}catch(e){qNotice(e.message,true)}finally{left.disabled=item.status==="done"}});
  const right=document.createElement("div");right.className="queue-row-actions";
  const status=document.createElement("small");status.textContent=item.status==="done"?"COMPLETED":item.id===queueState.currentId?"CURRENT":item.id===queueState.selectedId?"SELECTED":"WAITING";
  const send=document.createElement("button");send.type="button";send.className="queue-send-one";send.textContent="Send";send.disabled=item.status==="done";
  send.addEventListener("click",async()=>{send.disabled=true;try{const d=await qRequest("send-next",{id:item.id});queueState=d.queue;queueState.lifetimeCompleted=Number(d.lifetimeCompleted??queueState.lifetimeCompleted??0);qRender();qNotice(d.sent?"Sent selected invite to Discord.":(d.message||"Could not send selected invite."),!d.sent)}catch(e){qNotice(e.message,true)}finally{send.disabled=item.status==="done"}});
  const del=document.createElement("button");del.type="button";del.className="secondary queue-delete";del.textContent="Delete";
  del.addEventListener("click",async()=>{if(!confirm("Delete this queue item?"))return;try{const d=await qRequest("delete",{id:item.id});queueState=d.queue;queueState.lifetimeCompleted=Number(d.lifetimeCompleted??queueState.lifetimeCompleted??0);qRender();qNotice("Queue item deleted.")}catch(e){qNotice(e.message,true)}});
  right.append(status,send,del);row.append(left,right);root.append(row);
 });
}
async function qLoad(){try{const d=await qRequest("list");queueState=d.queue||{items:[],currentId:null};queueState.lifetimeCompleted=Number(d.lifetimeCompleted||0);qRender()}catch(e){qNotice(e.message,true)}}
q$("queue-add").addEventListener("click",async()=>{const raw=q$("queue-input").value;const urls=[...raw.matchAll(/https:\/\/[^\s<>]+/g)].map(m=>m[0].replace(/[),.;!?]+$/,""));if(!urls.length)return qNotice("Paste at least one HTTPS invite URL.",true);if(urls.some(x=>{try{return new URL(x).protocol!=="https:"}catch{return true}}))return qNotice("Every queue entry must be a valid HTTPS URL.",true);try{const d=await qRequest("add",{urls});q$("queue-input").value="";queueState=d.queue;queueState.lifetimeCompleted=Number(d.lifetimeCompleted??queueState.lifetimeCompleted??0);qRender();qNotice("Added "+urls.length+" invite link(s).")}catch(e){qNotice(e.message,true)}});
q$("queue-send").addEventListener("click",async()=>{const b=q$("queue-send");b.disabled=true;try{const d=await qRequest("send-next");queueState=d.queue;queueState.lifetimeCompleted=Number(d.lifetimeCompleted??queueState.lifetimeCompleted??0);qRender();qNotice(d.sent?"Sent the selected/next invite to Discord.":(d.message||"No links are waiting."),!d.sent)}catch(e){qNotice(e.message,true)}finally{b.disabled=false}});
q$("queue-done-btn").addEventListener("click",async()=>{try{const d=await qRequest("done");queueState=d.queue;queueState.lifetimeCompleted=Number(d.lifetimeCompleted??queueState.lifetimeCompleted??0);qRender();qNotice(d.updated?"Current invite marked completed.":"There is no current invite to complete.",!d.updated)}catch(e){qNotice(e.message,true)}});
q$("queue-refresh").addEventListener("click",qLoad);
qLoad();
