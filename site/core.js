import * as E from './engine.js';
export const arr=x=>Array.isArray(x)?x.filter(v=>v!=null):Object.values(x||{});
export function normalize(s){if(!s)return null;for(const k of ['teams','lots','bids','results','events'])s[k]=arr(s[k]);return s;}
export function projection(s,old={}){
 const pub={...E.view(s,'team'),lots:{},receipts:old.receipts||{},round:s.round}; delete pub.role;delete pub.teamId;
 for(let i=0;i<s.lots.length;i++){const l=s.lots[i];if(s.results.some(r=>r.index===i))pub.lots[i]=l;else if(i===s.index&&s.phase==='bidding')pub.lots[i]={title:l.title,intro:l.intro,hints:l.hints.slice(0,s.hints)};}
 return pub;
}
export function createRoom(config,pins,now,old){const s=E.newState('CNUCCC');E.apply(s,'host',null,'configure',config,now);s.round=Math.max(now,(old?.private?.state?.round||0)+1);return {private:{state:s,pins,members:{}},public:projection(s)};}
export function advance(room,now,command){if(!room?.private?.state)return undefined;const p=room.private,s=normalize(p.state);p.members||={};const receipts=room.public?.receipts||{};let changed=E.tick(s,now);
 const receipt=(uid,x)=>{receipts[uid]={...receipts[uid],...x,at:now};changed=true;};
 for(const [uid,r] of Object.entries(room.joinRequests||{})){const id=p.members[uid]||Object.keys(p.pins||{}).find(k=>p.pins[k]===r.code);if(id){p.members[uid]=id;receipt(uid,{teamId:id,message:'팀 입장 완료',ok:true});}else receipt(uid,{message:'팀 입장 코드가 올바르지 않습니다.',ok:false});delete room.joinRequests[uid];changed=true;}
 for(const [uid,r] of Object.entries(room.bidRequests||{})){try{if(r.round!==s.round)throw Error('이미 종료된 상품의 입찰입니다.');const id=p.members[uid];if(!id)throw Error('팀 입장이 필요합니다.');E.apply(s,'team',id,'bid',{amount:r.amount},now);receipt(uid,{teamId:id,message:`${r.amount.toLocaleString('ko-KR')} 입찰 반영`,ok:true});}catch(e){receipt(uid,{message:e.message,ok:false});}delete room.bidRequests[uid];changed=true;}
 if(command){try{E.apply(s,'host',null,command.action,command.payload||{},now);if(command.action==='start'||command.action==='next')s.round++;changed=true;room.private.command={id:command.id,ok:true};}catch(e){room.private.command={id:command.id,ok:false,message:e.message};changed=true;}}
 if(!changed)return undefined;room.public=projection(s,{receipts});return room;
}
