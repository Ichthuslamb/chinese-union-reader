// SPDX-License-Identifier: GPL-3.0-only
// Public-domain CUV and TSK, and OpenBible.info (CC BY 4.0). See NOTICE.md.
async function unpack(key){
 const binary=atob(packed[key])
 const bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0))
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
 return new Response(stream).json()
}
function validateLocal(input,lib){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('需要 JSON 对象')
 const out={verses:{},refs:{}}
 const address=key=>{
  if(typeof key==='string'&&!/^\d+$/.test(key)){
   const ids=lib.parse(key)
   if(ids?.length===1&&lib.label(ids[0])===key)return ids[0]
   throw Error('请使用完整书名及章、节 '+key)
  }
  const id=Number(key)
  if(!['number','string'].includes(typeof key)||!lib.rows[id]||String(id)!==String(key)||joined[id]!==undefined)throw Error('经节编号无效 '+key)
  return id
 }
 let count=0
 for(const type of ['verses','refs']){
  const items=input[type]??{}
  if(typeof items!=='object'||Array.isArray(items))throw Error('格式错误')
  for(const [key,value] of Object.entries(items)){
   const id=address(key)
   if(type==='verses'){
    if(typeof value!=='string'||!value.trim()||value.length>5000)throw Error('经文格式错误')
    out.verses[id]=value
   }else{
    if(!Array.isArray(value)||!value.length||value.some(i=>address(i)===id))throw Error('串珠编号无效 '+key)
    out.refs[id]=[...new Set(value.map(address))]
   }
   count++
  }
 }
 if(!count)throw Error('没有找到经文或串珠')
 return out
}
const {Plugin,ItemView,Menu,HoverPopover,SearchComponent,Modal,Notice,MarkdownView,PluginSettingTab,Setting,setIcon,Platform}=require('obsidian')
const TAB_ICON='book-open'
const typography=[['p','专名下划线'],['a','译文补字点线'],['i','译者括注斜体']]
const palette={number:['节序号','#8064ca'],link:['串珠图标','#8064ca'],person:['专名线','#ff7070'],dots:['补字点线','#888888'],selection:['选中经文下划线','#8064ca'],hit:['定位高亮背景','#dbd1ff']}
function colors(p,mode){
 const stored=p.pref('colors-'+mode,{})
 return Object.fromEntries(Object.keys(palette).filter(k=>/^#[0-9a-f]{6}$/i.test(stored[k])).map(k=>[k,stored[k]]))
}
function applyTypography(p,body){
 for(const mode of ['light','dark']){
  const values=colors(p,mode)
  for(const k of Object.keys(palette))body.style.setProperty('--cur-'+mode+'-'+k,values[k]||'')
 }
 for(const [k] of typography)body.classList.toggle('cur-show-'+k,p.pref(k,true))
}
// Split only at actual style boundaries, including overlapping additions and names.
function styledText(parent,text,ranges,start,end){
 if(start>=end)return
 if(!ranges)return parent.appendText(text.slice(start,end))
 while(start<end){
  let next=end,cls=''
  for(const [a,b,type] of ranges){
   if(a>=next)break
   if(a>start){next=a;break}
   if(b>start){next=Math.min(next,b);cls+=' cur-ink-'+type}
  }
  const part=text.slice(start,next)
  if(cls)parent.createSpan({cls:cls.trim(),text:part})
  else parent.appendText(part)
  start=next
 }
}
const READ='chinese-union-reader',SEARCH='chinese-union-reader-search'
const names=' 创世记 出埃及记 利未记 民数记 申命记 约书亚记 士师记 路得记 撒母耳记上 撒母耳记下 列王纪上 列王纪下 历代志上 历代志下 以斯拉记 尼希米记 以斯帖记 约伯记 诗篇 箴言 传道书 雅歌 以赛亚书 耶利米书 耶利米哀歌 以西结书 但以理书 何西阿书 约珥书 阿摩司书 俄巴底亚书 约拿书 弥迦书 那鸿书 哈巴谷书 西番雅书 哈该书 撒迦利亚书 玛拉基书 马太福音 马可福音 路加福音 约翰福音 使徒行传 罗马书 哥林多前书 哥林多后书 加拉太书 以弗所书 腓立比书 歌罗西书 帖撒罗尼迦前书 帖撒罗尼迦后书 提摩太前书 提摩太后书 提多书 腓利门书 希伯来书 雅各书 彼得前书 彼得后书 约翰一书 约翰二书 约翰三书 犹大书 启示录'.split(' ')
const short=' 创 出 利 民 申 书 士 得 撒上 撒下 王上 王下 代上 代下 拉 尼 斯 伯 诗 箴 传 歌 赛 耶 哀 结 但 何 珥 摩 俄 拿 弥 鸿 哈 番 该 亚 玛 太 可 路 约 徒 罗 林前 林后 加 弗 腓 西 帖前 帖后 提前 提后 多 门 来 雅 彼前 彼后 约一 约二 约三 犹 启'.split(' ')
const aliases=[...names,...short].filter(Boolean).sort((a,b)=>b.length-a.length)
// Bare references require a full book name to avoid matching ordinary words and times.
const noteRef=new RegExp(String.raw`【[^【】\n]{2,35}】|(?:${names.slice(1).join('|')})[ \t　]*\d+[:：]\d+(?:[–—~-]\d+)?(?:[,，、][ \t　]*\d+(?:[–—~-]\d+)?)*(?![\d:：–—~-]|[,，、][ \t　]*\d)`,'g')
const hasNoteRef=new RegExp(noteRef.source)
function tick(){
 return new Promise(done=>{
  const c=new MessageChannel()
  c.port1.onmessage=()=>{c.port1.close();c.port2.close();done()}
  c.port2.postMessage(null)
 })
}
const CROSS_PATH='M1 4h3c5 0 7 11 11 11v-3l5 4-5 4v-3C9 17 7 6 4 6H1zM1 15h3c2 0 3-2 4-3l1 2c-2 2-3 3-5 3H1zM11 7c1-2 2-3 4-3V1l5 4-5 4V6c-1 0-2 2-3 3z'
const crossMask='url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="'+CROSS_PATH+'"/></svg>')+'")'
const crossIcons=new WeakMap()
function crossIcon(host){
 const template=crossIcons.get(host.ownerDocument)
 if(template){host.replaceChildren(template.cloneNode(true));return}
 const svg=host.ownerDocument.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('viewBox','0 0 20 20')
 svg.setAttribute('width','1em');svg.setAttribute('height','1em');svg.setAttribute('aria-hidden','true')
 for(const [fill,d] of [['none','M0 0h20v20H0z'],['currentColor',CROSS_PATH]]){
  const path=host.ownerDocument.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('fill',fill);path.setAttribute('d',d);svg.append(path)
 }
 crossIcons.set(host.ownerDocument,svg.cloneNode(true))
 host.replaceChildren(svg)
}
function actionIcon(host,kind){
 if(kind==='tsk')return crossIcon(host)
 const doc=host.ownerDocument,ns='http://www.w3.org/2000/svg'
 const node=(parent,name,attrs)=>{
  const el=doc.createElementNS(ns,name)
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
  parent.append(el);return el
 }
 const svg=node(host,'svg',{viewBox:'0 0 24 24',width:'1em',height:'1em','aria-hidden':'true',fill:'none'})
 const stroke={stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':1.8}
 const g=node(svg,'g',stroke)
 node(g,'rect',{x:8,y:8,width:13,height:13,rx:2.5})
 node(g,'path',{d:'M15.5 5V4.8A2.3 2.3 0 0 0 13.2 2.5H5A2.5 2.5 0 0 0 2.5 5v8.2A2.3 2.3 0 0 0 4.8 15.5H5'})
 if(kind==='insert')node(g,'path',{d:'M11.6 14.5h5.8M14.5 11.6v5.8'})
}
function chapterName(c){return '第 '+String(c).padStart(2,'0')+' 章'}
function button(el,label,fn,icon){
 const b=el.createEl('button',{text:label,attr:{'aria-label':label,type:'button'}})
 if(icon){b.empty();if(['tsk','copy','insert'].includes(icon))actionIcon(b,icon);else setIcon(b,icon);b.addClass('clickable-icon')}
 b.onclick=()=>Promise.resolve(fn()).catch(fail)
 return b
}
function fail(err){console.error('Bible Reader',err);new Notice('圣经阅读器操作失败，请检查数据文件和权限')}
function ranges(v){
 const r=[]
 for(let i=0;i<v.length;i++){
  const a=v[i]
  while(v[i+1]===v[i]+1)i++
  r.push(a===v[i]?a:a+'–'+v[i])
 }
 return r.join(', ')
}
const linkSources=['TSK','OpenBible','本地串珠']
function sourceLabel(mask){return linkSources.filter((_,i)=>mask&(1<<i)).join(' · ')}
class Library{
 constructor(index,read){
  this.read=read;this.index=index;this.cache=new Map();this.links=new Map();this.other=new Map();this.rows=[];this.start=[null]
  index.forEach((cs,i)=>{
   const starts=[null];this.start.push(starts)
   cs.forEach((n,j)=>{
    starts.push(this.rows.length)
    for(let v=1;v<=n;v++)this.rows.push([i+1,j+1,v])
   })
  })
 }
 id(b,c,v=1){return Number.isInteger(v)&&v>0&&v<=this.index[b-1]?.[c-1]?this.start[b][c]+v-1:null}
 parse(input){
  if(input.length>500||/[:：,，、]$/.test(input.trim()))return []
  let s=input.trim().replace(/[【】\s节]/g,'').replace(/(\d)[章篇]/g,'$1:').replace(/：/g,':').replace(/[，、]/g,',').replace(/[–—~～]/g,'-').replace(/:$/,'')
  const name=aliases.find(n=>s.startsWith(n)&&/^\d/.test(s.slice(n.length)))
  if(!name)return null
  const b=Math.max(names.indexOf(name),short.indexOf(name))
  s=s.slice(name.length)
  if(this.index[b-1].length===1&&!s.includes(':')&&!/[章篇]/.test(input))s='1:'+s
  if(!/^\d+(:\d+(-\d+)?(,\d+(-\d+)?)*)?$/.test(s))return []
  const [c,vs='1']=s.split(':'),ids=new Set()
  for(const group of vs.split(',')){
   const [a,z=a]=group.split('-').map(Number)
   if(this.id(b,+c,a)==null||this.id(b,+c,z)==null||a>z)return []
   for(let v=a;v<=z;v++){const i=this.id(b,+c,v);ids.add(joined[i]??i)}
  }
  return [...ids].sort((a,b)=>a-b)
 }
 label(i){i=joined[i]??i;const [b,c,v]=this.rows[i];return names[b]+' '+c+':'+this.number(i,v)}
 lastJoined(i){let j=i;while(joined[j+1]===i)j++;return j}
 number(i,v){const end=this.lastJoined(i);return end>i?v+'–'+(v+end-i):String(v)}
 expand(ids){return [...new Set(ids.flatMap(id=>{id=joined[id]??id;return Array.from({length:this.lastJoined(id)-id+1},(_,j)=>id+j)}))].sort((a,b)=>a-b)}
 cached(map,key,limit,name){
  let pending=map.get(key)
  if(pending)map.delete(key)
  else{
   if(map.size>=limit)map.delete(map.keys().next().value)
   pending=this.read(name).catch(e=>{
    if(map.get(key)===pending)map.delete(key)
    throw e
   })
  }
  map.set(key,pending)
  return pending
 }
 book(b){return this.cached(this.cache,b,8,'b'+b)}
 linkBook(b){return this.cached(this.links,b,3,'t'+b)}
 async crossChapter(b,c,mask){
  const ts={}
  if(!mask)return ts
  const [t,o]=await Promise.all([mask&3?this.linkBook(b):{},mask&2?this.cached(this.other,b,3,'o'+b):{}])
  for(let i=this.id(b,c),end=i+this.index[b-1][c-1];i<end;i++){
   const groups=[]
   if((mask&1)&&t[i])groups.push(['',t[i],1])
   if(o[i])groups.push(['',o[i].map(v=>v<0?t[i][-v-1]:v),2])
   if(mask&4&&this.local?.refs[i])groups.push(['',this.local.refs[i],4])
   if(groups.length)ts[i]=groups
  }
  return ts
 }
 async verse(i){const [b,c,v]=this.rows[i];if(this.full){const texts=await this.full;if(texts)return texts[i]}return (await this.book(b))[c-1][v-1][0]}
 syncFormat(ids){
  const groups=new Map()
  for(const id of this.expand(ids)){
   const [b,c,v]=this.rows[id],key=names[b]+' '+c+':'
   if(!groups.has(key))groups.set(key,{vs:[],text:''})
   const group=groups.get(key)
   group.vs.push(v);group.text+=this.fullText[id]
  }
  return [...groups].map(([key,g])=>key+ranges(g.vs)+' '+g.text).join('\n')
 }
 async format(ids){
  if(this.fullText)return this.syncFormat(ids)
  const parts=[]
  for(const id of this.expand(ids)){
   const [b,c,v]=this.rows[id],prefix=names[b]+' '+c+':'
   if(parts.at(-1)?.prefix!==prefix)parts.push({prefix,vs:[],text:''})
   const p=parts.at(-1);p.vs.push(v);p.text+=await this.verse(id)
  }
  return parts.map(p=>p.prefix+ranges(p.vs)+' '+p.text).join('\n')
 }
 async search(q,scope,current,live,progress,sensitive=false){
  const terms=q.match(/-?"[^"]+"|\S+/g)||[]
  const ignoreCase=!sensitive&&/[^\u3400-\u9fff\s"0-9-]/.test(q)
  const fold=t=>ignoreCase?t.toLowerCase():t
  const match=terms.map(t=>[t.startsWith('-'),t.replace(/^-/,'').replace(/^"|"$/g,'')])
  for(const pair of match)pair[1]=fold(pair[1])
  const ids=[],allowed=scopeTest(this,scope,current)
  if(scope==='全书'&&!this.full){
   this.full=this.read('text').catch(e=>{this.full=null;throw e})
  }
  const texts=this.full?await this.full:null
  if(texts)this.fullText=texts
  let last=performance.now()
  for(let b=1;b<=66;b++){
   if(!allowed(b))continue
   if(!live())return
   const cs=texts?this.index[b-1]:await this.book(b)
   for(let c=1;c<=cs.length;c++){
    if(!allowed(b,c))continue
    const first=this.start[b][c]
    for(let j=0;j<this.index[b-1][c-1];j++){
     const t=texts?texts[first+j]:cs[c-1][j][0]
     if(joined[first+j]!==undefined||!allowed(b,c,first+j))continue
     const value=fold(t)
     if(match.length===1?value.includes(match[0][1])!==match[0][0]:match.every(([neg,w])=>value.includes(w)!==neg))ids.push(first+j)
    }
   }
   if(performance.now()-last>12){if(live())progress(ids,false);await tick();last=performance.now()}
  }
  if(live())progress(ids,true)
 }
}
async function copyText(el,text){
  const win=el.ownerDocument.defaultView
  if(Platform.isMobile){
   const doc=el.ownerDocument,field=doc.createElement('textarea')
   field.readOnly=true;field.value=text
   field.style.cssText='position:fixed;left:0;top:0;opacity:0;width:2px;height:2px'
   el.append(field)
   let copied=false
   try{
    field.focus({preventScroll:true});field.select();field.setSelectionRange(0,field.value.length)
    copied=doc.execCommand('copy')
   }finally{field.remove()}
   if(!copied)await win.navigator.clipboard.writeText(text)
  }else await win.navigator.clipboard.writeText(text)
  new Notice('经文已复制')
}
function selection(el,owner,action){
 const bar=el.createDiv('cur-float')
 let anchor,parts
 owner.place=()=>{
  if(!owner.selected.size||!owner.nav.hidden||owner.dialog){if(!bar.hidden)bar.hidden=true;return}
  const id=owner.selected.has(owner.last)?owner.last:[...owner.selected].at(-1)
  const root=el.getBoundingClientRect(),vp=owner.body.getBoundingClientRect()
  const bottom=vp.bottom-(Platform.isMobile?80:0)
  if(anchor!==id||!parts?.[0]?.isConnected){
   anchor=id
   parts=[...owner.body.querySelectorAll('[data-br="'+id+'"]')]
  }
  const rects=parts.flatMap(n=>[...n.getClientRects()])
  const line=rects.find(r=>r.bottom>vp.top&&r.top<bottom)
  if(!line){if(!bar.hidden)bar.hidden=true;return}
  if(bar.hidden)bar.hidden=false
  const h=bar.offsetHeight,w=bar.offsetWidth
  const above=line.top-h-8
  const after=rects.at(-1).bottom+8
  const right=vp.right-w-9
  const x=Math.max(vp.left+5,Math.min(right,line.right+8))
  const side=rects.every(r=>r.right+5<=x||r.bottom<vp.top||r.top>vp.top+h+12)
  const y=above>=vp.top?above:side?vp.top+4:after+h<=bottom?after:Math.max(root.top,vp.top-h)
  const transform='translate('+Math.round(x-root.left)+'px,'+Math.round(y-root.top)+'px)'
  if(bar.style.transform!==transform)bar.style.transform=transform
 }
 let prepared,revision=0
 owner.selected=new Set()
 owner.update=()=>{
  if(!owner.selected.size){anchor=null;parts=null}
  const current=++revision
  prepared=null
  if(Platform.isMobile&&owner.selected.size){
   owner.lib.format(owner.selected).then(value=>{if(current===revision)prepared=value}).catch(fail)
  }
  bar.setAttribute('aria-label','已选 '+owner.selected.size+' 节')
  for(const node of owner.verseNodes||[])node.classList.toggle('cur-selected',owner.selected.has(+node.dataset.br))
  owner.place()
 }
 owner.clear=()=>{owner.selected.clear();owner.last=null;owner.update()}
 owner.pick=(id,shift)=>{
  if(shift&&owner.last!=null){
   const list=owner.ids,a=list.indexOf(owner.last),b=list.indexOf(id)
   if(a>=0&&b>=0)for(const i of list.slice(Math.min(a,b),Math.max(a,b)+1))owner.selected.add(i)
  }else if(owner.selected.has(id))owner.selected.delete(id)
  else owner.selected.add(id)
  owner.last=id;owner.update()
 }
 owner.copy=async()=>{
  if(!owner.selected.size)return
  if(Platform.isMobile&&!prepared){new Notice('正在整理经文，请稍后再点复制');return}
  const rev=revision
  await copyText(el,prepared||await owner.lib.format(owner.selected))
  if(rev===revision)owner.clear()
 }
 button(bar,'复制',owner.copy,'copy')
 if(action)button(bar,'插入',()=>action(owner.selected),'insert')
 button(bar,'取消',owner.clear,'x')
 owner.update()
}
// The browser drives the overlay from scroll progress. Only layout changes need measuring.
const nativeOverlay=new WeakMap()
function overlay(el){
 const win=el.ownerDocument.defaultView
 if(Platform.isMobile||!win?.ScrollTimeline)return ()=>{}
 // Measure a forced scrollbar once per window, including the current theme.
 if(!nativeOverlay.has(win)){
  const probe=win.document.body.createDiv('cur-scroll-probe')
  nativeOverlay.set(win,probe.clientWidth>0&&probe.offsetWidth===probe.clientWidth)
  probe.remove()
 }
 if(nativeOverlay.get(win))return ()=>{}
 el.addClass('cur-overlay')
 const thumb=el.parentElement.createDiv({cls:'cur-scroll-thumb',attr:{'aria-hidden':'true'}})
 const timeline=new win.ScrollTimeline({source:el,axis:'block'})
 let frame,animation,travel,drag
 function measure(){
  frame=0
  const h=el.clientHeight,total=el.scrollHeight
  thumb.hidden=!h||total<=h
  if(thumb.hidden)return
  const size=Math.min(h,Math.max(22,Math.round(h*h/total)))
  thumb.style.height=size+'px'
  thumb.style.top=el.offsetTop+'px'
  thumb.style.left=(el.offsetLeft+el.clientWidth-9)+'px'
  if(travel===h-size)return
  travel=h-size
  animation?.cancel()
  animation=thumb.animate([{transform:'translateY(0)'},{transform:'translateY('+travel+'px)'}],{timeline,fill:'both'})
 }
 const schedule=()=>{if(!frame)frame=win.requestAnimationFrame(measure)}
 const resize=new win.ResizeObserver(schedule),changes=new win.MutationObserver(schedule)
 resize.observe(el)
 changes.observe(el,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','class']})
 thumb.onpointerdown=e=>{
  if(e.button!==0)return
  e.preventDefault();e.stopPropagation();thumb.setPointerCapture(e.pointerId)
  drag={top:el.scrollTop,y:e.clientY,id:e.pointerId}
 }
 thumb.onpointermove=e=>{
  if(drag?.id===e.pointerId&&travel>0)el.scrollTop=drag.top+(e.clientY-drag.y)*(el.scrollHeight-el.clientHeight)/travel
 }
 thumb.onlostpointercapture=()=>{drag=null}
 thumb.onclick=e=>e.stopPropagation()
 thumb.onwheel=e=>{
  if(e.ctrlKey)return
  e.preventDefault()
  el.scrollTop+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?el.clientHeight:1)
 }
 measure()
 return ()=>{
  resize.disconnect();changes.disconnect();animation?.cancel()
  if(frame)win.cancelAnimationFrame(frame)
  thumb.remove();el.removeClass('cur-overlay')
 }
}
function grid(host,lib,go,b,c,p,current,start){
 host.empty()
 let book=b,chapter=c,stage=0,exact=p.pref('toVerse',false)
 const header=host.createDiv('cur-index-head'),tab=header.createDiv('cur-segments')
 const tabs=['书卷','章','节'].map((label,i)=>button(tab,label,()=>draw(i)))
 const toggle=button(header,'选择到节',()=>{
  exact=!exact;p.save('toVerse',exact)
  draw(exact?stage:Math.min(stage,1))
 })
 toggle.addClass('cur-exact');toggle.setAttribute('role','switch')
 const list=host.createDiv('cur-index-list')
 function draw(i){
  toggle.setAttribute('aria-checked',String(exact))
  toggle.toggleClass('is-active',exact)
  stage=i;list.empty();list.scrollTop=0
  tab.style.setProperty('--parts',exact?3:2)
  tab.style.setProperty('--step',i)
  tabs[2].hidden=!exact
  tabs[1].setText(short[book]+' · 章')
  tabs[2].setText(chapter+' · 节')
  tabs.forEach((t,j)=>{t.toggleClass('is-active',i===j);t.setAttribute('aria-pressed',String(i===j))})
  if(i===0){
   const recent=p.pref('recentBooks',[b])
   for(const [label,ids] of [['最近记录',recent],['旧约',Array.from({length:39},(_,j)=>j+1)],['新约',Array.from({length:27},(_,j)=>j+40)]]){
    const group=list.createEl('details');group.open=true
    const summary=group.createEl('summary')
    setIcon(summary.createSpan(),'chevron-right');summary.appendText(label)
    const cells=group.createDiv('cur-grid')
    for(const k of ids){
     const cell=button(cells,names[k],()=>{book=k;chapter=k===b?c:1;draw(1)})
     cell.empty();cell.createEl('b',{text:short[k]});cell.createEl('small',{text:names[k]})
     cell.toggleClass('is-active',k===book)
    }
   }
  }else{
   const cells=list.createDiv('cur-grid cur-numbers')
   const n=i===1?lib.index[book-1].length:lib.index[book-1][chapter-1]
   for(let j=1;j<=n;j++){
    const cell=button(cells,String(j),()=>{
     if(i===1){chapter=j;if(exact)return draw(2)}
     return go(lib.id(book,chapter,i===2?j:1),i===2)
    })
    cell.toggleClass('is-active',i===1?j===chapter:lib.id(book,chapter,j)===current)
   }
  }
 }
 draw(start)
 if(start===1){
  const cell=list.querySelector('.is-active')
  if(cell)list.scrollTop=cell.getBoundingClientRect().top-list.getBoundingClientRect().top-(list.clientHeight-cell.offsetHeight)/2
 }
 return overlay(list)
}
class Reader extends ItemView{
 constructor(leaf,p){super(leaf);this.p=p;this.icon=TAB_ICON;this.navigation=true;this.back=[];this.next=[];this.seq=0}
 getViewType(){return READ}
 getDisplayText(){
  if(!this.lib||this.at==null)return '圣经'
  const [b,c]=this.lib.rows[this.at]
  return names[b]+' '+chapterName(c)
 }
 getState(){return this.pos||this.initial||{}}
 async setState(s,r){if(Number.isInteger(s?.id)){this.initial=s;if(this.lib)await this.go(s.id,false,s.offset)}await super.setState(s,r)}
 onOpen(){return this.ready=this.initialize()}
 async initialize(){
  const root=this.contentEl;root.empty();root.addClass('cur-root');root.tabIndex=0;root.addClass('cur-reader')
  const top=root.createDiv('cur-bar'),wrap=root.createDiv('cur-wrap')
  const nav=this.nav=wrap.createDiv('cur-nav');nav.hidden=true
  const body=this.body=wrap.createDiv('cur-page')
  body.style.setProperty('--cur-cross',crossMask)
  applyTypography(this.p,body)
  this.register(overlay(body))
  this.setNav=entry=>{
   this.navEntry=entry
   nav.hidden=entry==null
   nav.toggleClass('cur-by-chapter',entry===1)
   this.titleBtn.setAttribute('aria-expanded',String(entry===0))
   this.chapterBtn.setAttribute('aria-expanded',String(entry===1))
   if(!nav.hidden)this.showNav?.()
   else{this.dropNav?.();this.dropNav=null}
   this.place()
  }
  const toggle=entry=>this.setNav(entry===this.navEntry?null:entry)
  this.registerDomEvent(root.ownerDocument,'pointerdown',e=>{
   if(!nav.hidden&&!nav.contains(e.target)&&!this.titleBtn.contains(e.target)&&!this.chapterBtn.contains(e.target)){
    this.dismiss=body.contains(e.target);this.setNav(null)
   }else this.dismiss=false
  },true)
  this.titleBtn=button(top,'圣经',()=>toggle(0))
  this.titleBtn.addClass('cur-name');this.titleBtn.setAttribute('aria-expanded','false')
  this.prevRef=button(top,'返回上一处经文',()=>this.history(this.back,this.next),'undo-2')
  this.nextRef=button(top,'前往下一处经文',()=>this.history(this.next,this.back),'redo-2')
  button(top,'上一章',()=>this.step(-1),'chevron-left')
  this.chapterBtn=button(top,'章',()=>toggle(1))
  this.chapterBtn.addClass('cur-chapter');this.chapterBtn.setAttribute('aria-expanded','false')
  button(top,'下一章',()=>this.step(1),'chevron-right')
  button(top,'查找经文',()=>this.p.find(this),'search')
  this.chain=button(top,'显示或隐藏串珠',()=>this.p.setLinks(!this.p.pref('links',true)),'tsk')
  selection(root,this,ids=>this.p.insert(ids))
  root.onclick=e=>{
   if(!e.target.closest('.cur-page,.cur-nav,.cur-float,button,input,select')&&root.ownerDocument.getSelection().isCollapsed)clearBlank()
  }
  const clearBlank=()=>{
   if(this.hits?.length){
    this.hits=[]
    for(const node of body.querySelectorAll('.cur-hit'))node.removeClass('cur-hit')
   }
   if(this.selected.size)this.clear()
  }
  let point
  body.onpointerdown=e=>{point=[e.clientX,e.clientY,body.scrollTop,e.pointerType];if(e.pointerType==='mouse')root.focus({preventScroll:true})}
  const activate=e=>{
   if(this.dismiss){this.dismiss=false;if(!e.target.closest('[data-br],[data-link]'))clearBlank();return}
   const tag=e.target.closest('[data-link]'),verse=e.target.matches('.cur-prefix')?null:e.target.closest('[data-br]')
   if(tag)this.links(+tag.dataset.link,+tag.dataset.group)
   else if(verse)this.pick(+verse.dataset.br,e.shiftKey)
   else if(!e.target.closest('button,input,select'))clearBlank()
  }
  let touch,handled=0
  if(Platform.isMobile){
   body.ontouchstart=e=>{
    const t=e.touches[0]
    touch=e.touches.length===1?[t.clientX,t.clientY,body.scrollTop,Date.now()]:null
   }
   body.ontouchcancel=()=>{touch=null}
   body.addEventListener('touchend',e=>{
    const start=touch,t=e.changedTouches[0];touch=null
    if(!start||!t||Date.now()-start[3]>450||Math.hypot(t.clientX-start[0],t.clientY-start[1])>9||
       Math.abs(body.scrollTop-start[2])>5||(!this.selected.size&&!e.target.closest('[data-br],[data-link]')))return
    if(!body.ownerDocument.getSelection().isCollapsed)return
    if(e.cancelable)e.preventDefault()
    handled=Date.now();activate(e)
   },{passive:false})
  }
  body.onclick=e=>{
   if(Date.now()-handled<500||!body.ownerDocument.getSelection().isCollapsed||point&&(Math.abs(body.scrollTop-point[2])>6||point[3]==='mouse'&&Math.hypot(e.clientX-point[0],e.clientY-point[1])>6))return
   activate(e)
  }
  root.onkeydown=e=>{
   if(e.key==='Enter'&&e.target.matches('[data-link]'))this.links(+e.target.dataset.link,+e.target.dataset.group)
   if(e.key==='Escape'){if(!nav.hidden)this.setNav(null);else this.clear()}
   if((e.metaKey||e.ctrlKey)&&e.key==='f'){e.preventDefault();this.p.find(this)}
  }
  this.scope?.register(['Mod'],'f',()=>{this.p.find(this).catch(fail);return false})
  body.onscroll=()=>{
   clearTimeout(this.scrollTimer)
   this.scrollTimer=setTimeout(()=>this.remember(),120)
   if(this.selected.size&&!this.frame)this.frame=body.ownerDocument.defaultView.requestAnimationFrame(()=>{this.frame=0;this.place()})
  }
  this.registerDomEvent(body.ownerDocument,'visibilitychange',()=>{if(body.ownerDocument.hidden&&this.scrollTimer)this.remember()})
  const lib=await this.p.library()
  if(this.dead)return
  this.lib=lib
  const s=this.initial||this.p.pref('pos',{})
  await this.go(Number.isInteger(s.id)&&lib.rows[s.id]?s.id:0,false,s.offset)
 }
 remember(){
  clearTimeout(this.scrollTimer);this.scrollTimer=null
  if(!this.ids||!this.body.clientHeight||this.busy||this.dead)return
  const top=this.body.getBoundingClientRect().top
  const nodes=this.verseNodes
  let lo=0,hi=nodes.length
  while(lo<hi){
   const mid=(lo+hi)>>>1
   if(nodes[mid].getBoundingClientRect().bottom>top+1)hi=mid
   else lo=mid+1
  }
  // align() anchors to the first line even when a verse spans multiple paragraphs.
  while(lo>0&&nodes[lo]&&nodes[lo-1].dataset.br===nodes[lo].dataset.br)lo--
  const node=nodes[lo]
  if(!node)return
  const id=+node.dataset.br,offset=node.getBoundingClientRect().top-top
  if(this.pos?.id===id&&this.pos.offset===offset)return
  this.pos={id,offset}
  if(this.leaf.parent)this.app.workspace.requestSaveLayout?.()
  if(this.app.workspace.activeLeaf===this.leaf)this.p.save('pos',this.pos)
 }
 onResize(){
  if(this.scrollTimer)return
  if(this.pos&&this.body?.clientHeight&&!this.busy&&(this.pos.id!==this.ids[0]||this.pos.offset!==12))this.align(this.pos)
  this.place?.()
 }
 align({id,offset=12}){
  const x=this.body.querySelector('[data-br="'+id+'"]')
  if(x)this.body.scrollTop+=x.getBoundingClientRect().top-this.body.getBoundingClientRect().top-offset
 }
 step(dir){
  const i=dir<0?this.ids[0]-1:this.lib.lastJoined(this.ids.at(-1))+1
  if(this.lib.rows[i]){const [b,c]=this.lib.rows[i];return this.go(this.lib.id(b,c))}
 }
 history(src,dst){if(this.scrollTimer)this.remember();if(src.length){dst.push(this.pos);const s=src.pop();return this.go(s.id,false,s.offset)}}
 async go(id,track=true,offset=12,hits=[]){
  id=joined[id]??id
  hits=hits.map(k=>joined[k]??k)
  const lib=this.lib||await this.p.library()
  if(!Number.isInteger(id)||!lib.rows[id]||this.dead)return
  if(!Number.isFinite(offset))offset=12
  this.lib=lib
  const seq=++this.seq,[b,c]=lib.rows[id],links=this.p.pref('links',true)?this.p.sourceMask():0
  const same=this.at!=null&&lib.rows[this.at][0]===b&&lib.rows[this.at][1]===c
  const reuse=same&&links===this.hasLinks&&this.verseNodes?.length
  const [book,ts]=reuse?[null,this.ts]:await Promise.all([lib.book(b),lib.crossChapter(b,c,links)])
  if(this.dead||seq!==this.seq)return
  if(links!==(this.p.pref('links',true)?this.p.sourceMask():0))return this.go(id,track,offset,hits)
  if(this.scrollTimer)this.remember()
  if(track&&this.pos){this.back.push(this.pos);if(this.back.length>100)this.back.shift();this.next=[]}
  const previous=same?[...this.selected]:[]
  this.busy=true;this.at=id;this.pos={id,offset};this.ts=ts
  const recent=this.p.pref('recentBooks',[])
  if(recent[0]!==b)this.p.save('recentBooks',[b,...recent.filter(k=>k!==b)].slice(0,6))
  this.hasLinks=links;this.hits=hits;this.displayLinks(!!links)
  this.prevRef.disabled=!this.back.length;this.nextRef.disabled=!this.next.length

  if(reuse){
   const marked=new Set(hits)
   for(const n of this.verseNodes)n.classList.toggle('cur-hit',marked.has(+n.dataset.br))
  }else{
   if(this.selected.size)this.clear()
   this.renderChapter(lib,b,c,book,ts,hits,previous)
  }
  if(id===this.ids[0]&&offset===12)this.body.scrollTop=0
  else this.align(this.pos)
  this.busy=false
  if(this.selected.size)this.place()
  if(this.app.workspace.activeLeaf===this.leaf){this.p.reader=this;this.p.save('pos',this.pos)}
  if(track)this.app.workspace.requestSaveLayout?.()
 }
 renderChapter(lib,b,c,book,ts,hits,previous){
  this.titleBtn.empty()
  setIcon(this.titleBtn.createSpan({cls:'cur-menu'}),'menu')
  this.titleBtn.createSpan({cls:'cur-full',text:names[b]})
  this.titleBtn.createSpan({cls:'cur-short',text:short[b]})
  this.titleBtn.setAttribute('aria-label','选择书卷 · '+names[b])
  this.chapterBtn.setText(String(c).padStart(2,'0'))
  this.chapterBtn.setAttribute('aria-label','选择章节 · '+this.getDisplayText())
  this.leaf.tabHeaderEl?.addClass('cur-tab')
  if(this.lastTitle!==this.getDisplayText()){this.lastTitle=this.getDisplayText();this.leaf.updateHeader?.()}
  this.showNav=()=>{this.dropNav?.();this.dropNav=grid(this.nav,lib,(i,exact)=>{
   this.setNav(null);return this.go(i,true,12,exact?[i]:[])
  },b,c,this.p,this.pos.id,this.navEntry??0)}
  if(!this.nav.hidden)this.showNav()
  this.ids=[]
  const page=this.body.ownerDocument.createElement('div'),hit=new Set(hits)
  let para
  page.className='cur-text'
  book[c-1].forEach(([text,title,style,cuts,ranges],j)=>{
   const i=lib.id(b,c,j+1);if(joined[i]!==undefined)return;this.ids.push(i)
   if(title)page.createEl('h3',{text:title})
   if(!para||title||style)para=page.createDiv('cur-line '+(style.includes('q')?'cur-poem':'')+(style.includes('b')?' cur-gap':''))
   function link(node,g){
    const x=node.createEl('span',{cls:'cur-link',attr:{role:'button',tabindex:'0','aria-label':g<0?'本节串珠':'短语串珠'}})
    x.dataset.link=i;x.dataset.group=g;x.title=g<0?'本节串珠':'短语串珠 · '+ts[i][g][0]
   }
   let from=0
   for(const [to,ty] of [...cuts,[text.length,'']]){
    const s=para.createSpan({cls:hit.has(i)?'cur-hit':''});s.dataset.br=i
    const first=para.firstChild===s
    const prefix=first?s.createSpan({cls:'cur-prefix'}).createSpan({cls:'cur-leading'}):s
    if(!from)prefix.createEl('sup',{text:lib.number(i,j+1)})
    let pos=from
    if(first){
     while(pos<to&&'“‘「『（《【〈'.includes(text[pos]))prefix.appendText(text[pos++])
    }
    if(first&&!prefix.hasChildNodes())prefix.parentElement.addClass('cur-empty-prefix')
    styledText(s,text,ranges,pos,to)
    if(ty)para=page.createDiv('cur-line '+(ty==='q'?'cur-poem':''))
    from=to
   }
   if(ts[i])link(para,-1)
  })
  this.verseNodes=page.querySelectorAll('[data-br]')
  this.body.replaceChildren(page);if(previous.length){this.selected=new Set(previous);this.update()}
 }
 displayLinks(show){
  this.chain.toggleClass('is-active',show)
  this.chain.setAttribute('aria-pressed',String(show))
  this.chain.setAttribute('aria-label',show?'隐藏串珠':'显示串珠')
  this.body.toggleClass('cur-hide-links',!show)
 }
 async toggleLinks(show){
  if(!this.pos)return
  this.remember()
  if(show&&this.hasLinks!==this.p.sourceMask())return this.go(this.pos.id,false,this.pos.offset,this.hits)
  this.displayLinks(show&&!!this.hasLinks)
  this.align(this.pos);this.place()
 }
 links(id,g){this.dialog?.close();this.dialog=new References(this,id,this.ts[id],g);this.place();this.dialog.open()}
 async onClose(){
  this.dropNav?.();this.body.onscroll=null
  this.leaf.tabHeaderEl?.removeClass('cur-tab');this.p.forget(this);this.dialog?.close();this.remember();if(this.p.reader===this)this.p.reader=null;for(const leaf of this.app.workspace.getLeavesOfType(SEARCH))if(leaf.view.target===this)leaf.view.target=null;this.dead=true;this.seq++
  this.verseNodes=null
  if(this.frame)this.body.ownerDocument.defaultView.cancelAnimationFrame(this.frame)
  if(this.p.reader===this)this.p.reader=null
  this.contentEl.empty();this.p.release(this)
 }
}
async function results(owner,host,items,words,jump){
 host.empty();host.scrollTop=0
 const collapsed=owner.p?.pref('collapse',false),context=owner.p?.pref('context',false)
 let cursor=0,book,chapter,lastBook,lastChapter
 // Group adjacent hits so cross-reference order and chapter groups stay intact.
 function branch(parent,label,count){
  const section=parent.createEl('details',{cls:'cur-branch'})
  section.open=!collapsed
  const summary=section.createEl('summary')
  setIcon(summary.createSpan(),'chevron-right')
  summary.createSpan({text:label})
  summary.createSpan({cls:'cur-total',text:String(count)})
  section.ontoggle=()=>{
   if(!section.open&&owner.ids===items&&host.scrollHeight<=host.clientHeight+400)append().catch(fail)
  }
  return section.createDiv('cur-children')
 }
 function lengthAt(i,level){
  const [b,c]=owner.lib.rows[items[i]]
  let n=0
  while(i+n<items.length){
   const r=owner.lib.rows[items[i+n]]
   if(r[0]!==b||level===2&&r[1]!==c)break
   n++
  }
  return n
 }
 function renderRow(chapter,id,text,b,c,v){
  const row=chapter.createDiv('cur-result');row.dataset.br=id
  const head=row.createDiv('cur-row')
  const ref=button(head,'第 '+owner.lib.number(id,v)+' 节',()=>jump(id));ref.setAttribute('aria-label',owner.lib.label(id));ref.title=owner.lib.label(id)
  const actions=head.createDiv('cur-actions')
  if(owner.origins)actions.createSpan({cls:'cur-origin',text:sourceLabel(owner.origins.get(id))})
  button(actions,'复制本节',()=>copyText(host,owner.lib.label(id)+' '+text),'copy')
  button(actions,'插入本节',()=> (owner.p||owner.reader.p).insert([id]),'insert')
  row.onclick=e=>{
   if(!e.target.closest('button')&&host.ownerDocument.getSelection().isCollapsed)ref.click()
  }
  const para=row.createDiv('cur-summary')

  if(context){
   for(const adjacent of [id-1,id+1]){
    const loc=owner.lib.rows[adjacent]
    if(joined[adjacent]!==undefined||!loc||loc[0]!==b||loc[1]!==c)continue
    const ctx=row.createDiv('cur-context')
    if(adjacent<id)row.insertBefore(ctx,para)
    owner.lib.verse(adjacent).then(t=>{if(owner.ids===items)ctx.setText(loc[2]+' '+t)}).catch(fail)
   }
  }
  if(Array.isArray(words))para.setText(text)
  else{
   let pos=0
   for(const m of text.matchAll(words)){para.appendText(text.slice(pos,m.index));para.createEl('mark',{cls:'search-result-file-matched-text',text:m[0]});pos=m.index+m[0].length}
   para.appendText(text.slice(pos))
  }
 }
 // For folded searches, create only book summaries until the user expands them.
 if(collapsed){
  host.onscroll=null
  for(let i=0;i<items.length;){
   const n=lengthAt(i,1),end=i+n,first=i
   const group=branch(host,names[owner.lib.rows[i][0]],n)
   group.parentElement.ontoggle=()=>{
    if(!group.parentElement.open||group.childElementCount||owner.ids!==items)return
    for(let j=first;j<end;){
     const count=lengthAt(j,2),ids=items.slice(j,j+count)
     const rows=branch(group,chapterName(owner.lib.rows[j][1]),count)
     let pending=false
     rows.parentElement.ontoggle=async()=>{
      if(!rows.parentElement.open||rows.childElementCount||pending||owner.ids!==items)return
      pending=true
      try{
       const texts=await Promise.all(ids.map(id=>owner.lib.verse(id)))
       if(owner.ids===items)ids.forEach((id,k)=>renderRow(rows,id,texts[k],...owner.lib.rows[id]))
      }catch(e){fail(e)}finally{pending=false}
     }
     j+=count
    }
   }
   i=end
  }
  return
 }
 const append=async()=>{
  if(owner.loading)return
  owner.loading=true
  try{
   while(cursor<items.length){
    const end=Math.min(cursor+20,items.length)
    const batch=await Promise.all(items.slice(cursor,end).map(async id=>[id,await owner.lib.verse(id)]))
    if(owner.ids!==items)return
    let index=cursor
    for(const [id,text] of batch){
     const [b,c,v]=owner.lib.rows[id]
     if(lastBook!==b){
      book=branch(host,names[b],lengthAt(index,1));lastBook=b;lastChapter=null
     }
     if(lastChapter!==c){
      chapter=branch(book,chapterName(c),lengthAt(index,2));lastChapter=c
     }
     index++
     renderRow(chapter,id,text,b,c,v)
    }
    cursor=end
    if(!host.clientHeight||host.scrollHeight>host.clientHeight+400)break
   }
  }finally{if(owner.ids===items)owner.loading=false}
 }
 owner.loading=false
 host.onscroll=()=>{if(host.scrollHeight-host.scrollTop-host.clientHeight<400)append().catch(fail)}
 return append()
}
class References extends Modal{
 constructor(reader,id,groups,g){super(reader.app);Object.assign(this,{reader,id,groups,g,lib:reader.lib})}
 onOpen(){
  this.modalEl.addClass('cur-modal')
  this.setTitle(this.lib.label(this.id)+' · 串珠')
  const el=this.contentEl;el.addClass('cur-root')
  const select=el.createEl('select'),host=el.createDiv('cur-list')
  this.dropList=overlay(host)
  select.setAttribute('aria-label','筛选串珠来源或分组')
  this.origins=new Map()
  for(const [,ids,mask] of this.groups)for(const id of ids)this.origins.set(id,(this.origins.get(id)||0)|mask)
  const options=new Map()
  const add=(key,label,ids)=>{
   options.set(key,ids)
   select.createEl('option',{text:label+' · '+ids.length+' 节',value:key})
  }
  const all=[...this.origins.keys()]
  add('-1','全部',all)
  for(const [index,label] of linkSources.entries()){
   const from=all.filter(id=>this.origins.get(id)&(1<<index))
   if(from.length)add('source'+index,label,from)
  }
  select.value='-1'
  select.onchange=()=>{
   this.ids=options.get(select.value)
   results(this,host,this.ids,[],id=>{this.close();return this.reader.go(id,true,12,[id])}).catch(fail)
  }
  select.onchange()
 }
 onClose(){this.dropList?.();if(this.reader.dialog===this){this.reader.dialog=null;this.reader.place()}this.ids=null;this.contentEl.empty()}
}
function scopeTest(lib,value,current){
 const [book,ch]=lib.rows[current]||lib.rows[0]
 if(value.startsWith('range:')){
  const [start,end]=value.slice(6).split('-').map(Number)
  const [lo,lc]=lib.rows[start],[hi,hc]=lib.rows[end]
  return (b,c,id)=>b>=lo&&b<=hi&&(c==null||(b!==lo||c>=lc)&&(b!==hi||c<=hc))&&(id==null||id>=start&&id<=end)
 }
 if(value==='本章')return (b,c)=>b===book&&(c==null||c===ch)
 if(value==='旧约')return b=>b<=39
 if(value==='新约')return b=>b>39
 if(value==='全书')return ()=>true
 const books=new Set(value.split(',').map(Number))
 return b=>books.has(b)
}
function scopeName(lib,value){
 if(value.startsWith('range:')){
  if(!lib)return '自定范围'
  return value.slice(6).split('-').map(id=>{
   const [b,c,v]=lib.rows[id];return short[b]+c+':'+v
  }).join('–')
 }
 if(!/^\d/.test(value))return value
 const ids=value.split(',')
 return ids.length===1?names[ids[0]]:ids.length<=3?ids.map(i=>short[i]).join('、'):ids.length+' 卷'
}
class ScopePicker{
 constructor(panel){this.panel=panel}
 open(){
  const owner=this.panel
  owner.contentEl.addClass('cur-picking')
  this.contentEl=owner.contentEl.createDiv('cur-picker')
  owner.scopeEl.setAttribute('aria-expanded','true')
  this.contentEl.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();this.close();owner.scopeEl.focus()}}
  const panel=this.panel,lib=panel.lib,root=this.contentEl,initial=panel.scopeEl.value
  root.setAttribute('role','group');root.setAttribute('aria-label','搜索范围')
  const presets=root.createDiv('cur-presets')
  const apply=value=>{
   panel.setScope(value);panel.p.save('scope',value);this.close();panel.schedule()
  }
  for(const label of ['全书','旧约','新约','本章'])button(presets,label,()=>apply(label)).toggleClass('is-active',initial===label)
  const tabs=root.createDiv('cur-presets')
  let range=initial.startsWith('range:')
  const books=new Set(/^\d/.test(initial)?initial.split(',').map(Number):[])
  const list=root.createDiv('cur-books'),bounds=root.createDiv('cur-bounds')
  this.dropPicker=overlay(root);this.dropBooks=overlay(list)
  const footer=root.createDiv('cur-footer'),info=footer.createSpan()
  const ends=range?initial.slice(6).split('-').map(Number):[0,lib.rows.length-1]
  const update=()=>{
   list.hidden=range;bounds.hidden=!range
   byBook.toggleClass('is-active',!range);byRange.toggleClass('is-active',range)
   confirm.disabled=range?ends[0]>ends[1]:!books.size
   clear.hidden=range
   info.setText(range?(confirm.disabled?'起点不能晚于终点':(ends[1]-ends[0]+1)+' 节'):'已选 '+books.size+' 卷')
  }
  const byBook=button(tabs,'任选书卷',()=>{range=false;update()})
  const byRange=button(tabs,'连续范围',()=>{range=true;update()})
  const clear=button(footer,'清空',()=>{
   books.clear();for(const n of list.querySelectorAll('button')){n.removeClass('is-active');n.setAttribute('aria-pressed','false')}update()
  })
  const confirm=button(footer,'应用',()=>apply(range?'range:'+ends.join('-'):[...books].sort((a,b)=>a-b).join(',')))
  for(let b=1;b<=66;b++){
   if(b===1||b===40)list.createEl('strong',{text:b===1?'旧约':'新约'})
   const btn=button(list,names[b],()=>{
    if(books.has(b))books.delete(b);else books.add(b)
    mark();update()
   })
   const mark=()=>{btn.toggleClass('is-active',books.has(b));btn.setAttribute('aria-pressed',String(books.has(b)))}
   mark()
  }
  for(const i of [0,1]){
   const row=bounds.createDiv('cur-bound'),name=i?'至':'从'
   row.createSpan({text:name})
   const [b,c,v]=lib.rows[ends[i]]
   const [book,chapter,verse]=['卷','章','节'].map(label=>row.createEl('select',{attr:{'aria-label':name+label}}))
   const fill=(select,labels,n)=>{
    select.empty();labels.forEach((label,j)=>select.createEl('option',{text:label,value:String(j+1)}))
    select.value=String(n??(i?labels.length:1))
   }
   const chapters=n=>fill(chapter,lib.index[+book.value-1].map((_,j)=>j+1+' 章'),n)
   const verses=n=>fill(verse,Array.from({length:lib.index[+book.value-1][+chapter.value-1]},(_,j)=>j+1+' 节'),n)
   fill(book,names.slice(1),b);chapters(c);verses(v)
   const sync=()=>{ends[i]=lib.id(+book.value,+chapter.value,+verse.value);update()}
   book.onchange=()=>{chapters();verses();sync()}
   chapter.onchange=()=>{verses();sync()}
   verse.onchange=sync
  }
  update()
 }
 close(){this.panel.contentEl.removeClass('cur-picking');this.dropBooks();this.dropPicker();this.panel.dialog=null;this.panel.scopeEl.setAttribute('aria-expanded','false');this.contentEl.remove()}
}

class BibleSearch{
 constructor(el,p){this.p=p;this.contentEl=el;this.seq=0}
 async onOpen(){
  const el=this.contentEl;el.empty();el.addClass('cur-root','cur-finder')
  // Keep the row at the same level as vault search, outside reader button styles.
  const row=this.row=el.parentElement.createDiv('search-row cur-query')
  el.before(row)
  const search=this.input=new SearchComponent(row)
  search.setPlaceholder('搜索…')
  const container=search.inputEl.parentElement
  container.addClass('global-search-input-container')
  container.querySelector('.search-input-clear-button')?.setAttribute('aria-label','清除搜索')
  const control=(parent,cls,label,icon,fn)=>{
   const node=parent.createDiv({cls:cls+' clickable-icon',attr:{role:'button','aria-label':label,tabindex:'0'}})
   setIcon(node,icon);node.onclick=fn
   node.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();node.click()}}
   return node
  }
  this.sensitive=this.p.pref('case',false)
  const aa=control(container,'input-right-decorator','区分大小写','uppercase-lowercase-a',()=>{
   this.sensitive=!this.sensitive;this.p.save('case',this.sensitive);syncCase();this.schedule()
  })
  const syncCase=()=>{aa.toggleClass('is-active',this.sensitive);aa.setAttribute('aria-pressed',String(this.sensitive))}
  syncCase()
  const more=control(row,'nav-action-button','更多选项','ellipsis',()=>{
   const menu=new Menu()
   this.p.addOpenItem(menu)
   menu.addSeparator()
   for(const [key,label] of [['explain','解释搜索词'],['collapse','折叠搜索结果'],['context','显示更多上下文']]){
    menu.addItem(i=>i.setTitle(label).setChecked(this.p.pref(key,false)).onClick(()=>{
     this.p.save(key,!this.p.pref(key,false));this.schedule()
    }))
   }
   const r=more.getBoundingClientRect();menu.showAtPosition({x:r.left,y:r.bottom})
  })
  this.explanation=el.createDiv('cur-explanation');this.explanation.hidden=true
  const tools=el.createDiv('cur-row cur-tools')
  const scope=this.scopeEl=button(tools,'全书',()=>{if(this.dialog)return this.dialog.close();if(this.lib){this.dialog=new ScopePicker(this);this.dialog.open()}})
  scope.addClass('cur-scope');scope.setAttribute('aria-expanded','false')
  this.setScope(this.p.pref('scope','全书'))
  this.stat=tools.createSpan({attr:{'aria-live':'polite'}});this.list=el.createDiv('cur-list');this.dropList=overlay(this.list)
  this.lib=await this.p.library()
  if(this.dead)return
  this.setScope(scope.value)
  const input=search.inputEl
  let composing=false
  input.oncompositionstart=()=>{clearTimeout(this.timer);composing=true;this.seq++}
  input.oncompositionend=()=>{composing=false;this.schedule()}
  search.onChange(()=>{this.dialog?.close();if(!composing)this.schedule()})

  input.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Escape')this.dialog?.close();if(e.key==='Enter'){this.dialog?.close();this.run(true).catch(fail)}}
  const prev=this.p.pref('lastSearch',null)
  if(typeof prev?.q==='string'){this.setScope(prev.scope);search.setValue(prev.q);this.schedule()}else this.showHistory()
 }
 setScope(value){
  const scope=this.scopeEl
  if(typeof value!=='string')value=''
  const range=/^range:(\d+)-(\d+)$/.exec(value)
  const valid=range?+range[1]<=+range[2]&&(!this.lib||+range[2]<this.lib.rows.length):
   ['全书','本章','旧约','新约'].includes(value)||value.split(',').every(x=>/^[1-9]\d?$/.test(x)&&+x<=66)
  scope.value=valid?value:'全书'
  const label=scopeName(this.lib,scope.value)
  scope.setText(label);scope.title=label;scope.setAttribute('aria-label','搜索范围 · '+label)
 }
 showHistory(){
  clearTimeout(this.timer);this.seq++;this.list.empty();this.stat.setText('');this.explanation.hidden=true;this.ids=[]
  this.list.onscroll=null
  const history=this.list.createDiv('cur-history')
  const recent=this.p.pref('history',[])
  if(!recent.length)return
  const head=history.createDiv('cur-history-head');head.createSpan({text:'搜索历史'})
  button(head,'清除搜索历史',()=>{this.p.save('lastSearch',null);this.p.save('history',[]);this.list.empty()},'x')
  for(const q of recent)button(history,q,()=>{this.input.setValue(q);this.schedule()})
 }
 schedule(){this.seq++;clearTimeout(this.timer);this.timer=setTimeout(()=>this.run(false).catch(fail),90)}
 async run(open){
  clearTimeout(this.timer)
  const token=++this.seq,q=this.input.getValue().trim()
  this.ids=[];this.list.onscroll=null;this.list.empty();this.list.scrollTop=0
  if(!q){this.p.save('lastSearch',null);return this.showHistory()}
  const current=this.target?.at??this.p.reader?.at??this.p.pref('pos',{}).id
  const allows=scopeTest(this.lib,this.scopeEl.value,current)
  const parsed=this.lib.parse(q)
  const refs=parsed?.filter(id=>allows(...this.lib.rows[id].slice(0,2),id))
  this.explanation.hidden=!this.p.pref('explain',false)
  this.explanation.setText((refs?'经文出处':'匹配文本')+' · '+q+' · '+this.scopeEl.title)
  if(parsed?.length&&!refs.length){this.p.save('lastSearch',{q,scope:this.scopeEl.value});this.stat.setText('0 节');this.list.createDiv({text:'出处不在所选范围内'});return}
  if(refs&&!refs.length){this.p.save('lastSearch',null);this.stat.setText('经文范围无效');return}
  const words=(q.match(/-?"[^"]+"|\S+/g)||[]).filter(x=>!x.startsWith('-')).map(x=>x.replaceAll('"','')).filter(Boolean)
  const pattern=words.length&&!refs&&q.length<=500?new RegExp(words.map(w=>Array.from(w,c=>'\\u{'+c.codePointAt(0).toString(16)+'}').join('')).join('|'),this.sensitive?'gu':'giu'):[]
  const jump=(id,targets=[id])=>{
   if(this.p.fallback?.panel===this)this.p.fallback.close()
   return this.p.jump(targets,this.target)
  }
  const progress=(ids,done)=>{
   this.stat.setText((done?'':'搜索中 · ')+ids.length+' 节')
   if(done){
    this.p.save('lastSearch',{q,scope:this.scopeEl.value})
    this.p.save('history',[q,...this.p.pref('history',[]).filter(x=>x!==q)].slice(0,15))
    if(open&&refs?.length)jump(ids[0],refs).catch(fail)
   }
   if(done||!this.ids.length&&ids.length){
    this.ids=ids.slice()
    results(this,this.list,this.ids,pattern,jump).catch(fail)
   }
  }
  if(refs)return progress(refs,true)
  this.stat.setText('搜索中…')
  await this.lib.search(q,this.scopeEl.value,current,()=>token===this.seq,progress,this.sensitive)
 }
 async onClose(){this.dropList?.();this.row?.remove();this.dialog?.close();this.dead=true;clearTimeout(this.timer);this.seq++;this.ids=null;this.contentEl.empty();this.p.release(this)}
}
// Old workspaces may restore this ID. It never owns a second search UI.
class Finder extends ItemView{
 constructor(leaf,p){super(leaf);this.p=p;this.icon='search'}
 getViewType(){return SEARCH}
 getDisplayText(){return '搜索'}
 onOpen(){
  this.app.workspace.onLayoutReady(()=>setTimeout(()=>{
   if(!this.p.stopped&&this.leaf.view===this)this.p.migrateSearch().catch(fail)
  },0))
 }
}
class Prefs extends PluginSettingTab{
 constructor(app,p){super(app,p);this.plugin=p;}
 display(){
  const p=this.plugin;this.containerEl.empty()
  new Setting(this.containerEl).setName('显示串珠').setDesc('同一节指向同一经节时合并显示，并保留所有启用来源。')
   .addToggle(t=>t.setValue(p.pref('links',true)).onChange(v=>p.setLinks(v).catch(fail)))
  new Setting(this.containerEl).setName('本地数据').setDesc('导入 JSON 将替换已有本地数据。仅保存在此资料库的插件目录，重新启用后生效。')
   .addButton(btn=>btn.setButtonText('导入').onClick(()=>{
    const input=this.containerEl.ownerDocument.createElement('input')
    input.type='file';input.accept='.json'
    input.onchange=async()=>{
     const file=input.files?.[0]
     if(!file)return
     try{
      if(file.size>24000000)throw Error('文件超过 24 MB')
      const data=validateLocal(JSON.parse(await file.text()),await p.library())
      await p.saveData(data)
      new Notice('已导入，请重新启用插件，按需开启本地串珠')
     }catch(e){new Notice('导入失败 '+e.message)}
    }
    input.click()
   }))
   .addButton(btn=>btn.setButtonText('恢复内置数据').onClick(async()=>{
    const modal=new Modal(p.app)
    modal.setTitle('清除已导入的本地经文和串珠？')
    new Setting(modal.contentEl)
     .addButton(b=>b.setButtonText('取消').onClick(()=>modal.close()))
     .addButton(b=>b.setButtonText('清除').setWarning().onClick(async()=>{
      await p.saveData({});p.save('sources',3);modal.close();new Notice('请重新启用插件')
     }))
    modal.open()
   }))
  for(const [i,label] of linkSources.entries()){
   const entry=new Setting(this.containerEl).setName(label)
   if(i===2)entry.setDesc('需先导入自有串珠。')
   if(i===1){
    const desc=this.containerEl.ownerDocument.createDocumentFragment()
    desc.createEl('a',{text:'OpenBible.info',href:'https://www.openbible.info/labs/cross-references/'})
    desc.appendText(' · ')
    desc.createEl('a',{text:'CC BY 4.0',href:'https://creativecommons.org/licenses/by/4.0/'})
    desc.appendText(' · 2026-12-21，已转换节号、筛选及去重。')
    entry.setDesc(desc)
   }
   entry.addToggle(t=>t.setValue(!!(p.sourceMask()&(1<<i))).onChange(v=>{
    const next=v?p.sourceMask()|(1<<i):p.sourceMask()&~(1<<i)
    if(!next){t.setValue(true);new Notice('请保留一个来源，或关闭「显示串珠」');return}
    p.save('sources',next)
    p.refreshSources().catch(fail)
   }))
  }
  for(const [key,label] of [...typography,['preview','笔记经文预览（重新打开笔记生效）']]){
   new Setting(this.containerEl).setName(label).addToggle(t=>t.setValue(p.pref(key,true)).onChange(v=>{
    p.save(key,v)
    if(key!=='preview')for(const {view} of p.app.workspace.getLeavesOfType(READ))if(view.body)applyTypography(p,view.body)
   }))
  }
  const mode=this.mode||=document.body.classList.contains('theme-dark')?'dark':'light'
  new Setting(this.containerEl).setName('阅读配色').setDesc('分别设置浅色与深色模式。重置后跟随主题或插件默认值。')
   .addDropdown(d=>d.addOption('light','浅色').addOption('dark','深色').setValue(mode).onChange(v=>{this.mode=v;this.display()}))
  const values=colors(p,mode)
  for(const [key,[label,initial]] of Object.entries(palette)){
   const row=new Setting(this.containerEl).setName(label).setDesc(values[key]||'默认')
   const update=v=>{
    if(v)values[key]=v
    else delete values[key]
    p.save('colors-'+mode,values)
    row.setDesc(v||'默认')
    for(const {view} of p.app.workspace.getLeavesOfType(READ))if(view.body)applyTypography(p,view.body)
   }
   let picker
   row.addColorPicker(c=>{picker=c;c.setValue(values[key]||initial).onChange(update)})
    .addExtraButton(b=>b.setIcon('reset').setTooltip('恢复默认').onClick(()=>{picker.setValue(initial);update(null)}))
  }
 }
}
class VersePreview extends HoverPopover{
 constructor(plugin,anchor,lib,ids){
  super(plugin,anchor,200)
  this.plugin=plugin;this.anchor=anchor;this.lib=lib;this.ids=ids
  this.hoverEl.addClass('cur-verse-preview');this.content=this.hoverEl.createDiv({cls:'markdown-rendered',text:anchor.textContent})
 }
 async onload(){
  const text=await this.lib.format(this.ids).catch(fail)
  if(!text||this.closed||this.plugin.stopped||!this.anchor.isConnected)return
  this.content.textContent=text
  this.register(overlay(this.content))
 }
 onHide(){
  this.closed=true
  if(this.plugin.versePreview===this)this.plugin.versePreview=null
  super.onHide()
 }
}
module.exports=class BiblePlugin extends Plugin{
 pref(key,def){
  const value=this.app.loadLocalStorage('chinese-union-reader:1:'+key)
  if(typeof def==='boolean')return typeof value?.flag==='boolean'?value.flag:typeof value==='boolean'?value:def
  if(key==='recentBooks')return Array.isArray(value)?value.filter(b=>Number.isInteger(b)&&b>=1&&b<=66).slice(0,6):def
  if(key==='history')return Array.isArray(value)?value.filter(q=>typeof q==='string').slice(0,15):def
  return value??def
 }
 save(key,value){this.app.saveLocalStorage('chinese-union-reader:1:'+key,typeof value==='boolean'?{flag:value}:value)}
 sourceMask(){
  const mask=this.pref('sources',3)
  return Number.isInteger(mask)&&mask>0&&mask<8?mask:3
 }
 async refreshSources(){
  await Promise.all(this.app.workspace.getLeavesOfType(READ).map(({view})=>{
   view.dialog?.close()
   if(!view.pos||!this.pref('links',true))return
   view.remember()
   return view.go(view.pos.id,false,view.pos.offset,view.hits)
  }))
 }
 async setLinks(show){
  this.save('links',show)
  await Promise.all(this.app.workspace.getLeavesOfType(READ).map(l=>l.view.toggleLinks?.(show)))
 }
 async makeLibrary(){
  const lib=new Library(chapterSizes,async name=>{
   if(name==='text'){
    const texts=[]
    for(let b=1;b<=66;b++){
     for(const chapter of await lib.book(b))for(const row of chapter)texts.push(row[0])
    }
    return texts
   }
   const data=await unpack(name)
   if(name.startsWith('b')&&lib.local){
    let i=lib.id(Number(name.slice(1)),1)
    for(const chapter of data)for(const row of chapter){
     const replacement=lib.local.verses[i++]
     if(replacement){row[0]=replacement;row[3]=[];row[4]=[]}
    }
   }
   return data
  })
  try{
   const input=await this.loadData()
   if(input&&Object.keys(input).length)lib.local=validateLocal(input,lib)
  }catch{new Notice('本地数据无法读取，已使用内置经文')}
  return lib
 }
 library(){return this.pending??=this.makeLibrary().catch(e=>{this.pending=null;throw e})}
 release(view){
  if(![...this.mounts.values()].some(x=>x.panel&&x.panel!==view)&&![READ,SEARCH].some(t=>this.app.workspace.getLeavesOfType(t).some(l=>l.view!==view)))this.pending=null
 }
 addOpenItem(menu){
  menu.addItem(item=>item.setTitle('打开圣经').setIcon('book-open').onClick(()=>this.open().catch(fail)))
 }
 async open(fresh=false){
  const w=this.app.workspace
  const current=fresh?null:w.getLeaf(false)
  const pinned=current?.getViewState().pinned&&current.getViewState().type!==READ
  const l=current&&!pinned?current:w.getLeaf('tab')
  if(l.getViewState().type!==READ){
   this.rememberNote(l.view)
   const note=this.note?.view===l.view?this.note:null
   await l.setViewState({type:READ,active:true})
   if(note&&l.view instanceof Reader)l.view.insertTarget=note
  }
  await w.revealLeaf(l)
  if(Platform.isMobile)w.leftSplit?.collapse?.()
  await l.view.ready
  this.reader=l.view
  return l.view
 }
 async jump(ids,target){
  const w=this.app.workspace
  const r=target&&!target.dead?target:await this.open()
  await w.revealLeaf(r.leaf)
  if(Platform.isMobile)w.leftSplit?.collapse?.()
  await r.ready
  await r.go(ids[0],true,12,ids)
 }
 forget(reader){
  for(const item of this.mounts.values())if(item.panel?.target===reader)item.panel.target=null
 }
 unmount(item){
  this.mounts.delete(item.leaf)
  item.panel?.onClose()
  item.tabs.remove();item.el?.remove()
  item.host.removeClass('cur-native','cur-mode')
 }
 searchHost(leaf){
  const view=leaf.view
  return view.containerEl?.querySelector(':scope > .search-row:not(.cur-query)')?view.containerEl:view.contentEl
 }
 syncSearch(){
  if(this.stopped)return
  const enabled=this.app.internalPlugins?.getPluginById('global-search')?.enabled
  const leaves=enabled===false?[]:this.app.workspace.getLeavesOfType('search')
  if(leaves.length||enabled)this.fallback?.close()
  for(const item of this.mounts.values())if(!leaves.includes(item.leaf)||item.host!==this.searchHost(item.leaf)||!item.host.contains(item.tabs))this.unmount(item)
  for(const leaf of leaves){
   const host=this.searchHost(leaf)
   if(!host||this.mounts.has(leaf)||leaf.isDeferred||leaf.view.getViewType()!=='search')continue
   const tabs=host.createDiv('cur-switch cur-root')
   host.prepend(tabs);host.addClass('cur-native')
   const item={host,tabs,leaf}
   this.mounts.set(leaf,item)
   const mode=async (bible,focus=true)=>{
    host.toggleClass('cur-mode',bible)
    for(const [i,node] of [...tabs.children].entries()){
     node.toggleClass('is-active',i===Number(bible))
     node.setAttribute('aria-pressed',String(i===Number(bible)))
    }
    if(bible&&!item.panel){
     item.el=host.createDiv('cur-embedded')
     item.panel=new BibleSearch(item.el,this)
     item.ready=item.panel.onOpen()
    }
    if(bible){await item.ready;if(item.panel.dead)return}
    if(focus&&host.hasClass('cur-mode')===bible)(bible?item.panel.input.inputEl:host.querySelector('.search-row input, .global-search-input-container input, input[type=search]'))?.focus()
   }
   item.mode=mode
   button(tabs,'笔记',()=>mode(false))
   button(tabs,'圣经',()=>mode(true))
   mode(false,false)
  }
 }
 async migrateSearch(){
  const w=this.app.workspace,old=w.getLeavesOfType(SEARCH)
  if(!old.length||this.migrating||this.stopped)return
  this.migrating=true
  try{
   let native=w.getLeavesOfType('search')[0]
   if(!native&&this.app.internalPlugins?.getPluginById('global-search')?.enabled){
    native=old.shift()
    await native.setViewState({type:'search',active:false})
   }
   if(!native||this.stopped)return
   const drawer=w.getLayout?.().left
   const selected=drawer?.children?.[drawer.currentTab]?.state?.type===SEARCH||old.some(l=>l===w.activeLeaf||l.parent?.children?.[l.parent.currentTab]===l)
   if(selected){
    if(Platform.isMobile&&w.leftSplit?.collapsed){
     await native.loadIfDeferred?.()
     this.syncSearch()
     await this.mounts.get(native)?.mode(true,false)
    }else await this.find(this.reader,false)
   }
   for(const leaf of old)if(!this.stopped&&leaf.getViewState().type===SEARCH)leaf.detach()
   this.syncSearch()
  }finally{this.migrating=false}
 }
 async find(reader,focus=true){
  const w=this.app.workspace
  this.rememberNote(w.activeLeaf?.view)
  const enabled=this.app.internalPlugins?.getPluginById('global-search')?.enabled
  let l=enabled===false?null:w.getLeavesOfType('search')[0]
  if(!l&&enabled){
   l=w.getLeftLeaf(false)
   if(l)await l.setViewState({type:'search',active:false})
  }
  if(!l){
   if(enabled!==false){
    new Notice('原生搜索页尚未就绪，请重新打开搜索');return
   }
   this.syncSearch()
   if(!this.fallback){
    const modal=this.fallback=new Modal(this.app)
    modal.setTitle('搜索经文')
    modal.modalEl.addClass('cur-offline-search')
    const panel=modal.panel=new BibleSearch(modal.contentEl.createDiv(),this)
    modal.onClose=()=>{this.fallback=null;panel.onClose().catch(fail)}
    modal.open()
    if(this.fallback!==modal)return
    modal.ready=panel.onOpen().catch(e=>{modal.close();throw e})
   }
   const modal=this.fallback
   modal.panel.target=reader||this.reader
   await modal.ready
   if(modal.panel.dead)return
   if(focus)modal.panel.input.inputEl.focus()
   return modal.panel
  }
  if(l.isDeferred)await l.loadIfDeferred?.()
  this.syncSearch()
  let item=this.mounts.get(l)
  if(item)await item.mode(true,false)
  await w.revealLeaf(l)
  // On mobile the drawer may not construct its native input until revealed.
  for(let i=0;i<30&&!this.stopped;i++){
   this.syncSearch()
   item=this.mounts.get(l)
   if(item){
    await item.mode(true,focus)
    if(!item.panel.dead){item.panel.target=reader||this.reader;return item.panel}
   }
   await new Promise(resolve=>setTimeout(resolve,40))
  }
  if(!this.stopped)new Notice('原生搜索页尚未就绪，请重新打开搜索')
 }
 async insert(ids){
  this.rememberNote(this.app.workspace.activeLeaf?.view)
  const t=this.note,lib=await this.library(),text=await lib.format(ids)
  if(this.stopped||this.note!==t)return
  // Reopen only the exact editor displaced by this reader, through native Back.
  const leaf=t?.view?.leaf
  if(leaf&&leaf.view?.insertTarget===t&&typeof leaf.history?.back==="function"&&leaf.history.backHistory?.at?.(-1)?.state?.state?.file===t.file.path){
   await leaf.history.back()
   if(this.stopped)return
   const view=leaf.view
   if(view instanceof MarkdownView&&view.file===t.file&&view.getMode()==='source'){
    t.view=view;t.editor=view.editor
   }
  }
  if(!t||t!==this.note||!text||!this.app.workspace.getLeavesOfType('markdown').some(l=>l.view===t.view)||t.view.leaf.view!==t.view||t.view.file!==t.file||t.view.getMode()!=='source'||t.view.editor!==t.editor||t.editor.getValue()!==t.before||t.editor.posToOffset(t.editor.getCursor())!==t.off){
   new Notice('请先在目标笔记中确定插入位置');return
  }
  t.editor.replaceRange(text,t.cursor);this.note=null;this.fallback?.close();new Notice('已插入 '+t.file.name)
 }
 rememberNote(view){
  if(view instanceof MarkdownView&&view.getMode()==='source'&&view.file){
   const editor=view.editor,cursor=editor.getCursor()
   this.note={view,editor,file:view.file,cursor,off:editor.posToOffset(cursor),before:editor.getValue()}
  }
 }
 onload(){
  const w=this.app.workspace
  this.stopped=false;this.mounts=new Map()
  w.onLayoutReady(()=>{if(!this.stopped){this.syncSearch();this.migrateSearch().catch(fail)}})
  this.registerEvent(w.on('layout-change',()=>this.syncSearch()))
  this.registerEvent(w.on('active-leaf-change',l=>{if(l?.view?.getViewType()==='search')this.syncSearch()}))
  this.registerView(READ,l=>new Reader(l,this));this.registerView(SEARCH,l=>new Finder(l,this))
  this.registerEvent(w.on('file-menu',(menu,file,source)=>{
   if(source==='more-options'&&file?.extension==='md')this.addOpenItem(menu)
  }))
  this.addRibbonIcon('book-open','圣经阅读器',()=>this.open().catch(fail))
  for(const [id,name,fn] of [['open','打开圣经',()=>this.open()],['tab','在新标签打开圣经',()=>this.open(true)],['find','圣经搜索',()=>this.find(w.getActiveViewOfType(Reader))]]){
   this.addCommand({id,name,callback:()=>fn().catch(fail)})
  }
  let last=w.activeLeaf?.view
  this.registerEvent(w.on('active-leaf-change',leaf=>{
   if(last!==leaf?.view&&last instanceof Reader&&last.scrollTimer)last.remember()
   if(last!==leaf?.view&&last instanceof MarkdownView&&leaf?.view instanceof ItemView)this.rememberNote(last)
   last=leaf?.view
   if(last instanceof Reader){this.reader=last;for(const m of this.mounts.values())if(m.panel)m.panel.target=last}
  }))
  this.registerDomEvent(document,'copy',e=>{
   const view=w.activeLeaf?.view
   if(!(view instanceof Reader)||!view.selected?.size||!document.getSelection().isCollapsed||!view.contentEl.contains(e.target)&&e.target!==document.body||e.target.closest('input,textarea,[contenteditable=true]'))return
   if(e.clipboardData&&view.lib.fullText){
    e.preventDefault();e.clipboardData.setData('text/plain',view.lib.syncFormat(view.selected))
   }else{e.preventDefault();view.copy().catch(fail)}
  })
  this.addSettingTab(new Prefs(this.app,this))
  this.registerMarkdownPostProcessor(async root=>{
   if(!this.pref('preview',true)||!hasNoteRef.test(root.textContent))return
   const lib=await this.library(),walk=root.ownerDocument.createTreeWalker(root,4),nodes=[]
   if(this.stopped)return
   while(walk.nextNode())if(hasNoteRef.test(walk.currentNode.nodeValue)&&!walk.currentNode.parentElement.closest('code,pre,a,button,.cur-ref,math,mjx-container'))nodes.push(walk.currentNode)
   for(const node of nodes){
    const s=node.nodeValue,frag=root.ownerDocument.createDocumentFragment()
    let offset=0
    for(const m of s.matchAll(noteRef)){
     const ids=lib.parse(m[0]);if(!ids?.length)continue
     frag.append(s.slice(offset,m.index))
     const a=root.ownerDocument.createElement('a');a.className='cur-ref internal-link';a.textContent=m[0];a.tabIndex=0
     if(!Platform.isMobile)a.onmouseenter=()=>{
      if(this.stopped||this.versePreview?.anchor===a)return
      this.versePreview?.hide()
      this.versePreview=new VersePreview(this,a,lib,ids)
     }
     a.onclick=e=>{e.preventDefault();e.stopPropagation();if(this.stopped)return;this.versePreview?.hide();if(Platform.isMobile){const pop=new Modal(this.app);pop.modalEl.addClass('cur-note-preview');pop.setTitle(lib.label(ids[0]));lib.format(ids).then(t=>pop.contentEl.createEl('p',{text:t})).catch(fail);button(pop.contentEl,'阅读上下文',()=>{pop.close();return this.jump(ids)});pop.open()}else this.jump(ids).catch(fail)}
     a.onkeydown=e=>{if(e.key==='Enter')a.click()}
     frag.append(a);offset=m.index+m[0].length
    }
    if(offset){frag.append(s.slice(offset));node.replaceWith(frag)}
   }
  })
 }
 onunload(){this.stopped=true;this.fallback?.close();this.versePreview?.hide();for(const a of document.querySelectorAll('a.cur-ref'))a.replaceWith(a.textContent);for(const item of this.mounts.values())this.unmount(item);this.pending=null;this.note=null;this.reader=null}
}
module.exports.Library=Library
module.exports.noteRef=noteRef
