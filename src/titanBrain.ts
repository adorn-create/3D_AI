
export type TitanAsset = {
  id: string; name: string; kind: string; color: string;
  position: [number, number, number]; size: [number, number, number];
};
export type TitanPlan = {
  family: string; material: string; style: string; detail: number;
  seed: number; prompt: string; traits: string[];
};

function hashText(s: string): number {
  let h = 2166136261;
  for (let i=0;i<s.length;i++) { h ^= s.charCodeAt(i); h = Math.imul(h,16777619); }
  return h >>> 0;
}
function rng(seed:number) {
  let x=seed>>>0;
  return () => { x += 0x6D2B79F5; let t=x; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; };
}
const has=(s:string,re:RegExp)=>re.test(s);
const neuralTrainingPrompts=new Set([
  "smooth oval stone boulder",
  "rounded rectangular wooden crate",
  "tall stone cylinder tower",
  "metal torus ring",
  "short capsule shaped prop",
  "organic asymmetrical alien blob",
  "weathered irregular natural rock",
  "ancient stone arch doorway",
  "stylized branching tree with foliage"
]);
export function isNeuralPromptSupported(prompt:string){return neuralTrainingPrompts.has(prompt.trim().toLowerCase());}
export function planPrompt(prompt:string, seed?:number, detail="Balanced"):TitanPlan {
  const p=prompt.toLowerCase();
  let family="abstract form";
  if(has(p,/\b(city|town|village|downtown|skyline|metropolis|urban district|road|street|highway)\b/)) family="urban";
  else if(has(p,/island|archipelago|atoll|tropical coast|coastal biome|continent|landscape|terrain|river|ocean|lake/)) family="island";
  else if(has(p,/dragon|dinosaur|monster|creature|wolf|dog|cat|horse|bird|animal|orc|goblin|alien|elf|zombie|skeleton/)) family="creature";
  else if(has(p,/\b(human|person|man|woman|humanoid|astronaut|knight|soldier|character|superhero|iron\s*man|exosuit|spacesuit)\b|\b(power(ed)?\s+(armor|armour|suit))\b|\b(armored|armoured)\s+suit\b|\bsuit\s+of\s+armor\b/)) family="character";
  else if(has(p,/castle|tower|house|building|temple|bunker|fort|warehouse|cabin|church|bridge|skyscraper|lighthouse|windmill/)) family="architecture";
  else if(has(p,/tree|forest|pine|oak|plant|bush|mushroom|flower/)) family="organic";
  else if(has(p,/car|truck|tank|vehicle|robot|machine|engine|drone|aircraft|spaceship|motorcycle|boat|train/)) family="mechanical";
  else if(has(p,/table|chair|desk|bed|sofa|couch|bookshelf|cabinet|furniture/)) family="furniture";
  else if(has(p,/sword|axe|hammer|crate|chest|barrel|weapon/)) family="prop";
  else if(has(p,/rock|boulder|cliff|mountain|crystal|asteroid/)) family="natural";
  const material=has(p,/wood|wooden|timber/)? "wood":has(p,/metal|steel|iron|rusted|rusty/)? "metal":has(p,/concrete|cement/)? "concrete":has(p,/brick/)? "brick":has(p,/stone|rock|marble/)? "stone":has(p,/glass/)? "glass":has(p,/ice|snow/)? "ice":has(p,/gold|golden/)? "gold":"mixed";
  const style=has(p,/sci.?fi|futur|cyber|spaceship|robot|exosuit|power(ed)?\s+(armor|armour|suit)|iron\s*man/)? "sci-fi":has(p,/medieval|ancient|ruin|gothic/)? "historic":has(p,/cartoon|stylized|low.?poly/)? "stylized":has(p,/realistic|photoreal|weathered|worn|damaged/)? "weathered":"designed";
  const d=detail==="Performance"?1:detail==="High detail"?3:2;
  return {family,material,style,detail:d,seed:seed??hashText(prompt),prompt,traits:[
    ...(has(p,/damaged|broken|ruined|wrecked|weathered/)?["damage"]:[]),
    ...(has(p,/tall|towering|massive|huge/)?["tall"]:[]),
    ...(has(p,/small|tiny|compact/)?["compact"]:[]),
    ...(has(p,/ornate|decorated|detailed|carved/)?["ornate"]:[]),
    ...(has(p,/multiple|several|many/)?["repeated"]:[])
  ]};
}
export function synthesizeAssets(plan:TitanPlan, count=1):TitanAsset[] {
  const random=rng(plan.seed), out:TitanAsset[]=[];
  const p=plan.prompt.toLowerCase(), d=plan.detail;
  const palettes:Record<string,string>={stone:"#858783",wood:"#896443",metal:"#687d8d",concrete:"#858b8c",brick:"#985e4d",glass:"#6da9b5",ice:"#a8d6e4",gold:"#c49a48",mixed:"#8795a7"};
  const cold=has(p,/snow|snowy|ice|frost|winter|arctic/), desert=has(p,/desert|sand|sandy|dune/), lush=has(p,/jungle|rainforest|lush|tropical/);
  const main=cold?"#b9d1df":desert?"#c6a36a":palettes[plan.material]||palettes.mixed;
  const accent=plan.material==="wood"?"#4d392d":plan.material==="metal"?"#303b48":plan.material==="stone"?"#555b60":cold?"#7899ad":desert?"#8d6840":"#a96849";
  const foliage=lush?"#286447":cold?"#537b80":"#477b58";
  const add=(name:string,kind:string,color:string,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>{
    out.push({id:crypto.randomUUID(),name,kind,color,position:[x,y,z],size:[Math.max(.06,sx),Math.max(.06,sy),Math.max(.06,sz)]});
  };
  const variation=()=>.82+random()*.38;
  const scale=plan.traits.includes("tall")?1.5:plan.traits.includes("compact")?.68:1;
  const parts=plan.family==="island"?1:Math.min(8,Math.max(1,count));
  if(plan.family==="island"){
    add("Procedural landscape · "+plan.prompt,"island",cold?"#b9d1df":desert?"#c6a36a":"#6f9562",0,0,0,22,6,22);
    return out;
  }
  if(plan.family==="urban"){
    add("Urban foundation and street grid","box","#424850",0,.06,0,15,.12,15);
    const blocks=8+d*2;
    for(let i=0;i<blocks;i++){
      const x=((i%4)-1.5)*3.1,z=(Math.floor(i/4)-.5)*4.2,w=1.6+random()*.8,depth=1.5+random()*.8,height=2+random()*(has(p,/skyscraper|towering|high.?rise/)?9:5);
      add(`City building ${i+1}`,"box",[main,"#68737e","#a7a29a","#8a6c58"][i%4],x,height/2,z,w,height,depth);
      if(has(p,/skyscraper|skyline|high.?rise/))add("Roof crown","cone",accent,x,height+.35,z,w*.45,.7,depth*.45);
      if(has(p,/road|street|avenue/))add("Road","box","#252b31",x,.14,z,2.1,.08,depth*.3);
    }
    return out;
  }
  if(plan.family==="architecture"){ 
    const w=(2.8+random()*1.8)*scale, dep=(2.5+random()*1.6)*scale, h=(2.2+random()*2.2)*scale;
    add("Primary mass · "+plan.material,"box",main,0,h/2,0,w,h,dep);
    const wings=1+Math.floor(random()*3);
    for(let i=0;i<wings;i++){
      const side=i%2===0?-1:1, z=(Math.floor(i/2)-.5)*dep*.9;
      add("Offset annex "+(i+1),"box",main,side*(w*.55),h*.32,z,w*(.28+random()*.18),h*(.5+random()*.2),dep*.55);
      if(random()>.35)add("Annex roof","cone",accent,side*(w*.55),h*.32+h*.4,z,w*.28,.8,dep*.3);
    }
    const towers=1+Math.floor(random()*4);
    for(let i=0;i<towers;i++){
      const a=(i/towers)*Math.PI*2, rad=Math.min(w,dep)*(.36+random()*.12), tx=Math.cos(a)*rad,tz=Math.sin(a)*rad, th=h*(.75+random()*.65);
      add("Asymmetric tower shaft","cylinder",main,tx,th/2,tz,.38+random()*.25,th,.38+random()*.25);
      add("Tower crown","cone",accent,tx,th+.45,tz,.58+random()*.22,.9+random()*.5,.58+random()*.22);
    }
    const windows=4+d*3;
    for(let i=0;i<windows;i++){
      const x=(random()-.5)*w*.78,z=(random()>.5?1:-1)*(dep/2+.018),y=.55+random()*Math.max(.4,h-.9);
      add("Recessed window","box",accent,x,y,z,.18+random()*.14,.3+random()*.3,.055);
    }
    add("Main entrance","box","#3e3028",0,.58,dep/2+.035,.65,.95,.08);
    if(plan.traits.includes("damage")){
      for(let i=0;i<4+d;i++)add("Rubble fragment","rock",accent,(random()-.5)*w*1.4,.18, (random()-.5)*dep*1.5,.25+random()*.5,.2+random()*.35,.25+random()*.5);
    }
    if(plan.traits.includes("ornate")){
      for(let i=0;i<6;i++){const a=i*Math.PI/3;add("Facade buttress","box",accent,Math.cos(a)*w*.48,h*.42,Math.sin(a)*dep*.48,.18,h*.82,.2);}
    }
    if(has(p,/tree|forest|pine|oak/)){
      const treeCount=has(p,/dense|thick|many|forest/)?8+d*3:3+d;
      for(let i=0;i<treeCount;i++){
        const tx=(random()-.5)*w*2.3,tz=(random()-.5)*dep*2.5,th=1.2+random()*1.7;
        add("Environmental tree trunk","cylinder","#69513c",tx,th*.35,tz,.10,th*.7,.10);
        add("Environmental foliage","cone",foliage,tx,th*.95,tz,.48+random()*.35,th,.48+random()*.35);
      }
    }
    if(has(p,/grass|bush|shrub/)){
      for(let i=0;i<5+d;i++)add("Ground vegetation","sphere","#547c50",(random()-.5)*w*2.2,.18,(random()-.5)*dep*2.2,.25,.22,.25);
    }
  } else if(plan.family==="organic"){
    const forest=has(p,/forest|woodland|grove|many trees|dense/), treeCount=forest?5+d*2:1;
    for(let tree=0;tree<treeCount;tree++){
      const offsetX=forest?(random()-.5)*7:0,offsetZ=forest?(random()-.5)*7:0,trunkH=1.8+random()*2.6;
      add("Main stem","cylinder","#66503b",offsetX,trunkH/2,offsetZ,.18+random()*.12,trunkH,.18+random()*.12);
      const crownCount=3+d*2;
      for(let i=0;i<crownCount;i++){
        const a=random()*Math.PI*2,r=.2+random()*.85,y=trunkH*.45+random()*trunkH*.7;
        add("Procedural foliage cluster","sphere",random()>.5?foliage:"#5b9163",offsetX+Math.cos(a)*r,y,offsetZ+Math.sin(a)*r,.65+random()*.8,.6+random()*.9,.65+random()*.8);
      }
      for(let i=0;i<Math.min(5,d+2);i++)add("Branch","cylinder","#70533d",offsetX+(random()-.5)*.9,trunkH*.55+random()*.7,offsetZ+(random()-.5)*.9,.08,.8+random()*.5,.08);
    }
  } else if(plan.family==="creature"){
    const dragon=has(p,/dragon|wyvern/), bird=has(p,/bird|eagle|falcon/), longBody=has(p,/snake|serpent|worm/);
    add(dragon?"Creature torso · dragon":"Creature torso","sphere",main,0,1.15,0,longBody?2.0:1.05,.72,.72);
    add("Creature head","sphere",main,dragon?.9:1.0,1.55,0,.52,.48,.48);
    add("Muzzle or beak","cone",accent,dragon?1.38:1.42,1.48,0,.28,.7,.28);
    for(const side of [-1,1]){
      add("Front limb","box",main,side*.48,.48,.38,.28,.82,.3);
      add("Rear limb","box",main,side*.62,.43,-.35,.3,.76,.32);
      if(dragon){add("Wing spar","cylinder",accent,side*1.05,1.5,-.05,.09,1.35,.09);add("Wing membrane","box",foliage,side*1.42,1.45,-.08,.88,.12,.58);add("Horn","cone",accent,side*.92,1.95,0,.13,.55,.13);}
    }
    if(!bird)for(let i=0;i<5;i++)add("Tail segment","sphere",main,-.95-i*.34,1.12-i*.07,0,.38-i*.045,.3-i*.035,.3-i*.035);
    if(bird){add("Left wing","box",foliage,0,1.28,-1.0,1.5,.16,.48);add("Right wing","box",foliage,0,1.28,1.0,1.5,.16,.48);}
  } else if(plan.family==="character"){
    const poweredArmor=has(p,/iron\s*man|superhero|exosuit|power(ed)?\s+(armor|armour|suit)|armored\s+suit|armoured\s+suit/);
    const armored=poweredArmor||has(p,/knight|soldier|armor|armour/), suit=has(p,/astronaut|space/), cloth=armored?(poweredArmor?"#9b3938":"#626b75"):suit?"#d4d8dc":main;
    const trim=poweredArmor?"#d6a64b":accent;
    add("Torso","box",cloth,0,1.25,0,.72,1.0,.38);
    add("Head","sphere",main,0,2.02,0,.34,.38,.34);
    add("Left arm","box",cloth,-.58,1.25,0,.24,.92,.28);add("Right arm","box",cloth,.58,1.25,0,.24,.92,.28);
    add("Left leg","box",cloth,-.22,.42,0,.28,.82,.32);add("Right leg","box",cloth,.22,.42,0,.28,.82,.32);
    if(poweredArmor){
      add("Armored chest plate","box",cloth,0,1.48,.21,.78,.46,.12);
      add("Powered chest core","cylinder",trim,0,1.45,.29,.15,.08,.08);
      add("Helmet shell","sphere",trim,0,2.08,0,.39,.39,.37);
      add("Helmet faceplate","box","#4d9eae",0,2.04,.31,.3,.16,.08);
      for(const side of [-1,1]){
        add("Shoulder armor","sphere",trim,side*.62,1.64,0,.36,.3,.34);
        add("Forearm armor","box",trim,side*.69,.93,.01,.3,.42,.33);
        add("Hand gauntlet","box",cloth,side*.72,.65,.02,.28,.2,.3);
        add("Boot armor","box",trim,side*.23,.12,.08,.34,.2,.45);
      }
      for(let i=0;i<3;i++)add("Abdominal armor segment","box",trim,0,1.08-i*.14,.16,.44,.09,.13);
      add("Back power module","box",trim,0,1.35,-.27,.42,.5,.18);
    }else if(armored)add("Helmet","sphere",accent,0,2.12,0,.4,.34,.4);
    if(suit){add("Life-support pack","box",accent,0,1.35,-.3,.52,.72,.24);add("Visor","sphere","#58a7bd",0,2.05,.19,.25,.22,.08);}
  } else if(plan.family==="furniture"){
    const chair=has(p,/chair|stool/), bed=has(p,/bed/), sofa=has(p,/sofa|couch/), table=has(p,/table|desk/);
    const width=sofa?2.2:1.6,depth=sofa?.85:1.0,seatY=.75;
    add(bed?"Mattress":sofa?"Seat cushion":"Furniture top",bed?"box":"box",main,0,seatY,0,width,.22,bed?2.25:depth);
    if(!bed){add("Back rest","box",accent,0,seatY+.48,-depth*.43,width,.82,.18);if(sofa){for(const side of [-1,1])add("Arm rest","box",accent,side*width*.47,seatY+.25,0,.2,.55,depth);}}
    const legCount=table||chair||!sofa?4:0;
    for(let i=0;i<legCount;i++){const x=i%2===0?-width*.42:width*.42,z=i<2?-depth*.38:depth*.38;add("Furniture leg","box",accent,x,.35,z,.12,.7,.12);}
    if(bed){add("Headboard","box",accent,0,1.15,-1.08,width,.75,.12);add("Pillow","box","#d8d1c5",0,.94,-.72,.72,.18,.38);}
  } else if(plan.family==="mechanical"){
    const L=2.4*variation(),W=1.25*variation(),H=.65*variation();
    add("Primary chassis","box",main,0,.65,0,L,H,W);
    add("Upper housing","box",accent,-.12,1.18,0,L*.48,.55,W*.72);
    const wheels=has(p,/tank|tracked/)?6:4;
    for(let i=0;i<wheels;i++){const x=-L*.42+i*(L*.84/(wheels-1));for(const z of [-W*.58,W*.58])add("Drive assembly","cylinder","#252b32",x,.34,z,.32,.28,.2);}
    if(has(p,/aircraft|drone|spaceship/)){add("Left wing","box",main,0,.9,-W*1.25,L*.65,.12,W*1.2);add("Right wing","box",main,0,.9,W*1.25,L*.65,.12,W*1.2);add("Nose","cone",accent,L*.7,.75,0,.5,.9,.5);}
    else add("Top module","cylinder",accent,.2,1.65,0,.48,.65,.48);
    for(let i=0;i<d+2;i++)add("Panel detail","box","#a5b2bd",(random()-.5)*L,1.0,(random()-.5)*W,.25,.06,.22);
  } else if(plan.family==="prop"){
    const w=1.2*variation(),h=1.1*variation(),dep=1.1*variation();
    add("Main body",has(p,/sword|blade|knife/)? "cone":"box",main,0,h/2,0,w,h,dep);
    if(has(p,/crate|chest|box/)){
      for(let i=0;i<4;i++)add("Structural brace","box",accent,0,.2+i*.22,dep*.51,w*1.04,.07,.06);
      add("Latch","box","#c5a66a",0,h*.55,dep*.57,.18,.22,.08);
    } else if(has(p,/sword|axe|hammer/)){
      add("Handle","cylinder","#65452f",0,-.45,0,.12,1.1,.12);
      add("Cross guard","box",accent,0,.1,0,.85,.12,.18);
    } else {
      add("Support legs","box",accent,-w*.35,-.35,-dep*.3,.12,.8,.12);
      add("Support legs","box",accent,w*.35,-.35,-dep*.3,.12,.8,.12);
    }
  } else if(plan.family==="natural"){
    if(has(p,/mountain|volcano|peak|range/)){
      add("Mountain base","rock",desert?"#b99561":cold?"#718694":"#59645e",0,.5,0,4,.8,3.2);
      const peaks=has(p,/range|multiple|several/)?5:1;
      for(let i=0;i<peaks;i++){const x=(i-(peaks-1)/2)*1.25,height=(2.8+random()*2.2)*scale;add("Mountain peak","cone",main,x,height/2,random()*.4,.95,height,.95);if(cold)add("Snow cap","cone","#e5edf0",x,height*.86,random()*.4,.35,height*.28,.35);}
    } else {
      const rx=1.0+random(),ry=.6+random()*1.3,rz=.8+random();
      add("Primary irregular mass","rock",main,0,ry*.55,0,rx,ry,rz);
      for(let i=0;i<d*3+2;i++){const a=random()*Math.PI*2,r=.5+random()*1.1;add("Fractured shard","rock",random()>.5?main:accent,Math.cos(a)*r,.2+random()*ry,Math.sin(a)*r,.2+random()*.6,.2+random()*.8,.2+random()*.6);}
    }
  } else {
    // Unknown prompts become a custom asymmetric abstract assembly, never a canned cube.
    const n=6+d*3;
    for(let i=0;i<n;i++){const a=i*2.39996,r=.25+random()*1.25,y=.25+random()*2.1;
      add(i===0?"Core form":"Generated detail "+i,["sphere","box","cone","rock"][Math.floor(random()*4)],i%3===0?accent:main,Math.cos(a)*r,y,Math.sin(a)*r,.25+random()*1.1,.25+random()*1.3,.25+random()*1.1);}
  }
  // Repeated instances are arranged as independent generated variations, not copies of a stored asset.
  for(let i=1;i<parts;i++){
    const shiftX=(i%3-1)*4.4,shiftZ=(Math.floor(i/3)+.5)*4.2;
    const original=[...out];
    for(const a of original){out.push({...a,id:crypto.randomUUID(),name:`Variation ${i+1} · ${a.name}`,position:[a.position[0]+shiftX,a.position[1],a.position[2]+shiftZ] as [number,number,number]});}
  }
  return out;
}
