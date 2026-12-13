const DEFAULT_LOTS=[];
const clone=x=>JSON.parse(JSON.stringify(x)); const fail=m=>{throw new Error(m)};
function newState(code){return {code,version:0,phase:'lobby',teams:Array.from({length:4},(_,i)=>({id:'t'+(i+1),name:(i+1)+'팀',balance:10000})),budget:10000,increment:500,start:500,lots:clone(DEFAULT_LOTS),index:-1,hints:0,bids:[],results:[],deadline:null,events:[]};}
function event(s,text){s.events.unshift({text,at:Date.now()});s.events=s.events.slice(0,60);}
function finishLot(s){const b=s.bids.at(-1);if(b){const t=s.teams.find(t=>t.id===b.teamId);t.balance-=b.amount;}s.results.push({index:s.index,teamId:b?.teamId||null,amount:b?.amount||0});s.deadline=null;s.phase='sold';event(s,b?`${s.teams.find(t=>t.id===b.teamId).name} · ${b.amount.toLocaleString('ko-KR')} 낙찰`:'유찰 · 상품 공개');}
function tick(s,now=Date.now()){if(s.phase==='bidding'&&s.deadline&&now>=s.deadline){finishLot(s);s.version++;return true;}return false;}
function minBid(s){return s.bids.length?s.bids.at(-1).amount+s.increment:s.start;}
function apply(s,role,teamId,action,p={},now=Date.now()){
 tick(s,now);const host=()=>{if(role!=='host')fail('진행자만 사용할 수 있습니다.')};const phase=x=>{if(s.phase!==x)fail('현재 진행 단계에서는 사용할 수 없습니다.')};
 switch(action){
 case 'configure':{host();phase('lobby');const names=p.names;const budget=Number(p.budget),inc=Number(p.increment),start=Number(p.start);if(!Array.isArray(names)||names.length<2||names.length>12||names.some(n=>typeof n!=='string'||!n.trim()||n.length>24)||new Set(names.map(n=>n.trim())).size!==names.length)fail('서로 다른 팀 이름 2~12개를 입력하세요.');if(![budget,inc,start].every(n=>Number.isSafeInteger(n)&&n>0&&n<=10000000)||start>budget||inc>budget)fail('예산, 시작가, 입찰 단위를 확인하세요.');if(!Array.isArray(p.lots)||p.lots.length!==5||p.lots.some(l=>!l||!['title','intro','prize','punch','terms'].every(k=>typeof l[k]==='string'&&l[k].trim()&&l[k].length<=500)||!Array.isArray(l.hints)||l.hints.length!==3||l.hints.some(h=>typeof h!=='string'||!h.trim()||h.length>500)))fail('5개 상품의 모든 정보를 입력하세요.');s.teams=names.map((n,i)=>({id:'t'+(i+1),name:n.trim(),balance:budget}));s.budget=budget;s.increment=inc;s.start=start;s.lots=clone(p.lots);event(s,'경매 설정 저장');break;}
 case 'start':host();phase('lobby');s.index=0;s.phase='bidding';s.hints=0;s.bids=[];s.deadline=null;event(s,'LOT 01 경매 시작');break;
 case 'bid':{phase('bidding');const id=role==='host'?p.teamId:teamId;const t=s.teams.find(t=>t.id===id);if(!t)fail('팀을 확인하세요.');const high=s.bids.at(-1);const amount=Number(p.amount);if(high?.teamId===id)fail('이미 최고 입찰 팀입니다.');if(!Number.isSafeInteger(amount)||amount<minBid(s)||(amount-s.start)%s.increment!==0)fail(`최소 ${minBid(s).toLocaleString('ko-KR')}부터 입찰 단위에 맞게 입력하세요.`);if(amount>t.balance)fail('팀 잔액을 초과했습니다.');s.bids.push({teamId:id,amount,at:now});if(s.deadline)s.deadline=now+10000;event(s,`${t.name} · ${amount.toLocaleString('ko-KR')} 입찰`);break;}
 case 'hint':host();phase('bidding');if(s.hints>=3)fail('모든 힌트가 공개되었습니다.');s.hints++;event(s,`힌트 ${s.hints} 공개`);break;
 case 'undo':host();phase('bidding');if(!s.bids.length)fail('취소할 입찰이 없습니다.');s.bids.pop();s.deadline=null;event(s,'직전 입찰 취소');break;
 case 'countdown':host();phase('bidding');s.deadline=now+10000;event(s,'10초 마감 카운트 시작');break;
 case 'cancelCountdown':host();phase('bidding');s.deadline=null;event(s,'마감 카운트 취소');break;
 case 'close':host();phase('bidding');finishLot(s);break;
 case 'next':host();phase('sold');if(s.index===s.lots.length-1){s.phase='finished';event(s,'경매 종료');}else{s.index++;s.phase='bidding';s.hints=0;s.bids=[];s.deadline=null;event(s,`LOT ${String(s.index+1).padStart(2,'0')} 경매 시작`);}break;
 default:fail('알 수 없는 동작입니다.');}
 s.version++;return s;
}
function view(s,role,teamId){const host=role==='host';const out=clone(s);out.role=role;out.teamId=teamId||null;if(!host){out.lots=out.lots.map((l,i)=>{const result=s.results.find(r=>r.index===i);if(result)return l;if(i===s.index&&s.phase==='bidding')return {title:l.title,intro:l.intro,hints:l.hints.slice(0,s.hints)};return null;});}return out;}
export {newState,apply,tick,view,minBid};
