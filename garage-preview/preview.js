
function draw(win){
document.querySelector('article').style.display=win?'flex':'none'
document.querySelector('section small').textContent=win?'RESULT':'LANE'
document.querySelector('footer').innerHTML=win?'<strong>QUALIFIED</strong> 이서연 결승 진출':'<strong>NEXT</strong> 준결승 2조'
rows.innerHTML=(win?[1,0,2]:[0,1,2]).map((i,p)=>'<div class="row" style="--c:'+['#ed153b','#ffce13','#1657ed'][i]+'"><b style="color:'+(i===1?'#07142b':'white')+'">'+(win?'P'+(p+1):i+1)+'</b><span>'+['김민준','이서연','박지훈'][i]+'</span><i>'+(win?['+0.380','20.510','DNF']:['썬더','A팀','B팀'])[i]+'</i></div>').join('')
}
let win=true
const skins=[
['f1','F1 레이싱','FORMULA 4WD','#e10a21','#fff'],
['mini','타미야 레이싱','MINI 4WD','#155cff','#fc2040'],
['cyber','사이버 레이싱','CYBER // 04','#12ecff','#f05cff'],
['fire','스피드 배틀','SPEED BATTLE','#e53508','#ffce26'],
['retro','레트로 아케이드','1UP • 4WD','#bf0080','#55ffe9'],
['gold','챔피언십','CHAMPIONSHIP','#d7af59','#ffe4a1'],
['cup','재팬 컵','JAPAN CUP','#fff','#ea1538'],
['manga','열혈 미니카','FULL POWER!','#ffdc00','#ff373f']]
const main=document.querySelector('main')
const control=document.querySelector('#controls'),choices=document.querySelector('#choices')
function pick(i){
 const [c,n,h,a,b]=skins[i]
 main.className=c;main.style.setProperty('--a',a);main.style.setProperty('--b',b)
 main.querySelector('header').innerHTML=i===1?'MINI<em>4WD</em>':h
 Array.from(choices.children).forEach((el,j)=>el.setAttribute('aria-pressed',i===j))
}
function switchView(v){
 draw(win=v)
 Array.from(control.children).forEach((el,j)=>el.setAttribute('aria-pressed',Number(v)===j))
}
skins.forEach(([c,n,h,a,b],i)=>{
 const el=document.createElement('button');el.textContent=n;el.style.cssText='--a:'+a+';--b:'+b;el.onclick=()=>pick(i);choices.append(el)
})
function resize(){main.style.transform='scale('+document.querySelector('#screen').clientWidth/1920+')'}
onresize=resize;resize();pick(1);const $=id=>document.getElementById(id)
const cars=[],fallback=document.querySelector('article img').src,sample=$('photo').src
let car,scene=2
function renderScene(s){
 scene=s
 const url=car.ok?car.img:fallback
 draw(s===2)
 document.querySelector('article').style.display=s===1?'none':'flex'
 document.querySelector('article b').textContent=s===2?'P1':'02'
 document.querySelector('article small').textContent=s===2?'WINNER':'STARTING GRID'
 document.querySelector('#driver').textContent=car.nick.length>6?car.nick.slice(0,5)+"…":car.nick
 document.querySelector('article span').textContent=s===2?'20.510 s':''
 document.querySelector('article u').textContent=car.chassis ? car.chassis+' 섀시' : ''
 document.querySelector('article img').src=url
 const el=document.querySelectorAll('.row span')[s===2?0:1]
 el.textContent=car.nick.length>5?car.nick.slice(0,4)+"…":car.nick
 const img=new Image();img.src=url;el.append(img)
 if(s===2)document.querySelector('footer').lastChild.textContent=' '+car.nick+' 결승 진출'
 Array.from(control.children).forEach((b,i)=>b.setAttribute('aria-pressed',s===i))
 $('approval').textContent=car.ok?'승인 취소':'승인 체험'
 $('flag').textContent=car.ok?'승인 완료 · 선택한 사진 표시':'승인 대기 · 기본 이미지 표시'
 resize()
}
function show(c){
 car=c;$('pit').hidden=true;$('air').hidden=false;renderScene(2);scrollTo(0,0)
}
function back(){
 $('air').hidden=true;$('pit').hidden=false;$('box').hidden=false;$('list').replaceChildren()
 cars.forEach((c,i)=>{const b=document.createElement('button'),im=new Image(),txt=document.createElement('span');im.src=c.img;txt.textContent='#'+(i+1)+(c.chassis?' · '+c.chassis+' 섀시':'')+' · '+(c.ok?'승인 완료':'대기 중');b.append(im,txt);b.onclick=()=>show(c);b.setAttribute('aria-pressed',c===car);$('list').append(b)})
 $('box').scrollIntoView()
}
$('garage').onsubmit=e=>{
 e.preventDefault()
 const vals=['nick','chassis'].map(id=>$(id).value.trim())
 if(!vals[0])return $('note').textContent='닉네임을 입력하세요.'
 const [nick,chassis]=vals
 const c={nick,chassis,img:$('photo').src,ok:$('photo').src===sample}
 cars.push(c);show(c);$('photo').src=sample;$('chassis').value='';$('note').textContent='다른 머신 사진을 선택하거나 예시 사진을 사용하세요.'
}
for(const id of ['camera','album'])$(id).onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 const url=URL.createObjectURL(file),im=new Image()
 $('save').disabled=true
 try{
 im.src=url;await im.decode()
 const canvas=document.createElement('canvas'),scale=Math.min(1,1280/Math.max(im.width,im.height))
 canvas.width=Math.max(1,Math.round(im.width*scale));canvas.height=Math.max(1,Math.round(im.height*scale))
 canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height)
 $('photo').src=canvas.toDataURL('image/webp',.9);$('note').textContent='사진 준비 완료 · 등록 후 승인 체험을 눌러 보세요.'
 }catch{$('note').textContent='사진을 읽지 못했습니다. JPG 또는 PNG를 선택하세요.'}
 finally{URL.revokeObjectURL(url);$('save').disabled=false;e.target.value=''}
}
